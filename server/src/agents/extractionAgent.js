import { z } from "zod";
import { extractFromTextWithGemini, isGeminiConfigured } from "../services/geminiClient.js";

export const ExtractedTestSchema = z.object({
  factId: z.string(),
  name: z.string().min(1),
  value: z.string(),
  numericValue: z.number().nullable(),
  unit: z.string(),
  referenceRange: z.string().nullable(),
  status: z.enum(["confirmed", "uncertain", "not_mentioned"]),
  sourceSnippet: z.string(),
});

const KNOWN_TEST_PATTERNS = [
  "hemoglobin", "haemoglobin", "hb", "wbc", "total leukocyte count", "tlc",
  "platelets", "platelet count", "plt", "rbc", "fasting blood sugar", "fasting glucose",
  "fbs", "postprandial glucose", "ppbs", "random blood sugar", "rbs", "hba1c",
  "total cholesterol", "cholesterol", "ldl", "hdl", "triglycerides", "creatinine",
  "serum creatinine", "blood urea", "urea", "bun", "sgpt", "alt", "sgot", "ast",
  "bilirubin", "total bilirubin", "tsh", "thyroid stimulating hormone", "vitamin d", "vitamin b12",
];

function parseNumericToken(valueStr) {
  if (!valueStr) return null;
  const cleaned = String(valueStr).replace(/,/g, "").trim();
  const match = cleaned.match(/^(-?\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isFinite(num) ? num : null;
}

function cleanRange(rangeStr) {
  if (!rangeStr) return null;
  const trimmed = String(rangeStr).trim();
  if (!trimmed || /^(not\s*printed|none|n\/a|na|-|—|missing|unknown)$/i.test(trimmed)) {
    return null;
  }
  return trimmed;
}

function isHeaderOrMetadataLine(line) {
  const lower = line.toLowerCase();
  return (
    lower.includes("synthetic") ||
    lower.includes("patient name") ||
    lower.includes("patient id") ||
    lower.includes("age /") ||
    lower.includes("sample date") ||
    lower.includes("report id") ||
    lower.includes("test name | value") ||
    lower.includes("test | value") ||
    /^[-=_|\s]+$/.test(line)
  );
}

/**
 * Deterministic fallback parser for pipe-separated, colon-separated, or space-aligned lab lines.
 * Never infers missing values or ranges.
 */
export function parseLabTextDeterministic(rawText) {
  const lines = String(rawText || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const parsed = [];
  const seenNames = new Set();

  for (const line of lines) {
    if (isHeaderOrMetadataLine(line)) continue;

    let name = "";
    let valueStr = "";
    let unit = "";
    let referenceRange = null;

    // Format 1: Pipe-delimited "Test | Value | Unit | Reference Range"
    if (line.includes("|")) {
      const parts = line.split("|").map((p) => p.trim());
      if (parts.length >= 2) {
        name = parts[0];
        valueStr = parts[1];
        unit = parts[2] || "";
        referenceRange = cleanRange(parts[3]);
      }
    } else if (line.includes(":")) {
      // Format 2: "Test Name: 8.8 g/dL (Ref: 12.0 - 15.5)" or "Test: ???"
      const idx = line.indexOf(":");
      name = line.slice(0, idx).trim();
      const rest = line.slice(idx + 1).trim();
      const refMatch = rest.match(/\((?:ref(?:erence)?(?:\s*range)?\s*[:\-]?\s*)([^)]+)\)/i);
      if (refMatch) {
        referenceRange = cleanRange(refMatch[1]);
      }
      const valuePart = rest.replace(/\([^)]*\)/g, "").trim();
      const valMatch = valuePart.match(/^(-?[\d,]+(?:\.\d+)?|\?+|n\/a|not\s*mentioned)\s*(.*)$/i);
      if (valMatch) {
        valueStr = valMatch[1].trim();
        unit = (valMatch[2] || "").trim();
      } else {
        valueStr = valuePart;
      }
    } else {
      // Format 3: Space-separated "Hemoglobin   8.8   g/dL   12.0 - 15.5"
      const match = line.match(
        /^([A-Za-z][A-Za-z0-9\s()\/.-]{1,40}?)\s{2,}(-?[\d,]+(?:\.\d+)?|\?+)\s*([A-Za-z%µ\/^0-9]+)?(?:\s{2,}(.+))?$/
      );
      if (match) {
        name = match[1].trim();
        valueStr = match[2].trim();
        unit = (match[3] || "").trim();
        referenceRange = cleanRange(match[4]);
      } else {
        // Check if a known test keyword appears with a simple value
        const lower = line.toLowerCase();
        const hasKnown = KNOWN_TEST_PATTERNS.some((k) => lower.includes(k));
        if (hasKnown) {
          const fallbackMatch = line.match(/^([A-Za-z][A-Za-z0-9\s()\/.-]{1,35}?)\s+(-?[\d,]+(?:\.\d+)?)\s*([A-Za-z%µ\/]+)?/);
          if (fallbackMatch) {
            name = fallbackMatch[1].trim();
            valueStr = fallbackMatch[2].trim();
            unit = (fallbackMatch[3] || "").trim();
          }
        }
      }
    }

    if (!name || !valueStr) continue;
    // Skip lines that look like dates or metadata
    if (/^(date|lab|doctor|ref|age|sex|gender|name|note|disclaimer)/i.test(name)) continue;

    const normKey = name.toLowerCase().replace(/\s+/g, " ");
    if (seenNames.has(normKey)) continue;
    seenNames.add(normKey);

    const numericValue = parseNumericToken(valueStr);
    let status = "confirmed";
    if (/^(not\s*mentioned|n\/a|na|-)$/i.test(valueStr)) {
      status = "not_mentioned";
    } else if (numericValue === null || /\?/.test(valueStr)) {
      status = "uncertain";
    }

    parsed.push({
      factId: `F-${String(parsed.length + 1).padStart(3, "0")}`,
      name,
      value: valueStr,
      numericValue,
      unit: unit === "-" || unit === "—" ? "" : unit,
      referenceRange,
      status,
      sourceSnippet: line,
    });
  }

  return parsed;
}

/**
 * Extraction Agent: uses Gemini schema-constrained output when enabled,
 * with deterministic regex/table parser fallback.
 */
export async function runExtractionAgent({ extractedText, visionTests, demoMode, forceFallback = false }) {
  const started = Date.now();

  if (Array.isArray(visionTests) && visionTests.length > 0) {
    const normalized = visionTests.map((t, idx) => ({
      factId: `F-${String(idx + 1).padStart(3, "0")}`,
      name: String(t.name || "Unknown Test").trim(),
      value: String(t.value ?? "").trim() || "Not printed",
      numericValue: typeof t.numericValue === "number" ? t.numericValue : parseNumericToken(t.value),
      unit: String(t.unit || "").trim(),
      referenceRange: cleanRange(t.referenceRange),
      status: ["confirmed", "uncertain", "not_mentioned"].includes(t.status) ? t.status : "uncertain",
      sourceSnippet: String(t.sourceSnippet || "").trim() || `${t.name}: ${t.value}`,
    }));

    return {
      ok: normalized.length > 0,
      tests: normalized,
      usedRealAi: true,
      fallbackUsed: false,
      durationMs: Date.now() - started,
      detail: `Normalized ${normalized.length} tests from Gemini Vision extraction.`,
    };
  }

  if (!demoMode && !forceFallback && isGeminiConfigured()) {
    try {
      const geminiResult = await extractFromTextWithGemini(extractedText);
      const rawTests = Array.isArray(geminiResult?.tests) ? geminiResult.tests : [];
      const normalized = rawTests.map((t, idx) => ({
        factId: `F-${String(idx + 1).padStart(3, "0")}`,
        name: String(t.name || "").trim(),
        value: String(t.value ?? "").trim() || "Not printed",
        numericValue: typeof t.numericValue === "number" ? t.numericValue : parseNumericToken(t.value),
        unit: String(t.unit || "").trim(),
        referenceRange: cleanRange(t.referenceRange),
        status: ["confirmed", "uncertain", "not_mentioned"].includes(t.status) ? t.status : "uncertain",
        sourceSnippet: String(t.sourceSnippet || "").trim() || `${t.name}: ${t.value}`,
      }));

      const validated = z.array(ExtractedTestSchema).safeParse(normalized);
      if (validated.success && validated.data.length > 0) {
        return {
          ok: true,
          tests: validated.data,
          usedRealAi: true,
          fallbackUsed: false,
          durationMs: Date.now() - started,
          detail: `Extracted ${validated.data.length} structured fields via Gemini JSON schema.`,
        };
      }
    } catch {
      // Fall through to deterministic regex/table parser
    }
  }

  const deterministicTests = parseLabTextDeterministic(extractedText);
  return {
    ok: deterministicTests.length > 0,
    tests: deterministicTests,
    usedRealAi: false,
    fallbackUsed: true,
    durationMs: Date.now() - started,
    detail:
      deterministicTests.length > 0
        ? `Extracted ${deterministicTests.length} fields using deterministic rule-based parser.`
        : "No structured lab test rows could be parsed from the input.",
  };
}
