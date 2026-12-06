import { z } from "zod";
import { LANG_PHRASES } from "../config/languages.js";

const DraftFindingSchema = z.object({
  factId: z.string().min(1),
  guidelineId: z.string().nullable().optional(),
  whatItMeasures: z.string().min(1),
  whatResultMeans: z.string().min(1),
  precautions: z.string().min(1),
  whenToSeeDoctor: z.string().min(1),
  questionsForDoctor: z.array(z.string()).default([]),
});

const DraftSchema = z.object({
  overallSummary: z.string().min(1),
  findings: z.array(DraftFindingSchema).min(1),
});

const DIAGNOSIS_PATTERNS = [
  /\byou\s+(?:definitely\s+|likely\s+|certainly\s+)?have\s+(?:anemia|diabetes|cancer|leukemia|hepatitis|kidney\s+failure|hypothyroidism|hyperthyroidism|disease|infection)\b/i,
  /\byou\s+are\s+suffering\s+from\b/i,
  /\bdiagnosed\s+with\b/i,
  /\bconfirmed\s+diagnosis\b/i,
  /आपको\s+[^\s]+\s+(?:रोग|बीमारी)\s+है/i,
  /निदान\s+किया\s+गया/i,
];

const PRESCRIPTION_PATTERNS = [
  /\b(?:take|start|stop|discontinue)\s+(?:your\s+)?(?:\d+\s*(?:mg|ml|mcg)\s+)?(?:of\s+)?(?:medicine|medication|tablet|tablets|pill|pills|capsule|capsules|syrup|dose|insulin|metformin|thyroxine|antibiotic|aspirin|ibuprofen|paracetamol)\b/i,
  /\b(?:we|i|ai)\s+prescribe\b|\bprescription\s*:/i,
  /\b(?:aspirin|ibuprofen|metformin|thyroxine|amoxicillin|paracetamol|azithromycin)\b/i,
  /\b\d+\s*(?:mg|mcg|ml)\b(?:\s+(?:tablet|capsule|pill|syrup))?\s*(?:once|twice|thrice|daily|bd|od|tds)\b/i,
  /(?:गोली|दवा)\s*(?:लें|खाएं|शुरू\s+करें|बंद\s+करें)/i,
];

function splitSentences(text) {
  // Attach trailing citation tags like "sentence. [F-001] [G-001]" to the preceding sentence
  // before splitting into sentences, and avoid splitting on decimal numbers like 12.0.
  const raw = String(text || "").trim();
  if (!raw) return [];
  const pieces = raw.split(/(?<=[.!?।](?:\s*\[[FG]-\d+\])*)\s+(?![FG]-\d+\])/);
  const merged = [];
  for (const piece of pieces) {
    const trimmed = piece.trim();
    if (!trimmed) continue;
    if (/^(?:\[[FG]-\d+\]\s*)+$/.test(trimmed) && merged.length > 0) {
      merged[merged.length - 1] = `${merged[merged.length - 1]} ${trimmed}`;
    } else {
      merged.push(trimmed);
    }
  }
  return merged;
}

function hasValidCitation(sentence, validFactId, validGuidelineId) {
  const matches = sentence.match(/\[(F-\d+|G-\d+)\]/g) || [];
  if (matches.length === 0) return false;
  return matches.some((tag) => {
    const id = tag.slice(1, -1);
    return id === validFactId || (validGuidelineId && id === validGuidelineId);
  });
}

function filterAndCheckCitations(text, validFactId, validGuidelineId, fieldLabel, violations) {
  const sentences = splitSentences(text);
  const kept = [];

  for (const sentence of sentences) {
    if (hasValidCitation(sentence, validFactId, validGuidelineId)) {
      kept.push(sentence);
    } else {
      violations.push({
        code: "UNCITED_SENTENCE",
        factId: validFactId,
        field: fieldLabel,
        message: `Dropped uncited sentence in ${fieldLabel}: "${sentence.slice(0, 80)}"`,
      });
    }
  }

  return kept.join(" ");
}

function checkBlocklist(text, factId, fieldLabel, violations) {
  for (const regex of DIAGNOSIS_PATTERNS) {
    if (regex.test(text)) {
      violations.push({
        code: "DIAGNOSIS_PHRASING",
        factId,
        field: fieldLabel,
        message: `Blocked diagnostic phrasing in ${fieldLabel} for ${factId}.`,
      });
    }
  }
  for (const regex of PRESCRIPTION_PATTERNS) {
    if (regex.test(text)) {
      violations.push({
        code: "PRESCRIPTION_PHRASING",
        factId,
        field: fieldLabel,
        message: `Blocked medication/prescription instruction in ${fieldLabel} for ${factId}.`,
      });
    }
  }
}

function checkContradiction(meaningText, analysisStatus, factId, violations) {
  const lower = meaningText.toLowerCase();
  const saysNormal =
    /\b(?:is|are|falls)\s+(?:within\s+(?:the\s+)?)?normal\b/.test(lower) ||
    /सामान्य\s+सीमा\s+के\s+भीतर\s+है/.test(meaningText);
  const saysAbnormal =
    /\b(?:above|below|outside)\s+(?:the\s+)?(?:printed\s+)?(?:reference\s+)?range\b/.test(lower) ||
    /सीमा\s+से\s+(?:कम|अधिक)\s+है/.test(meaningText);

  if ((analysisStatus === "High" || analysisStatus === "Low") && saysNormal) {
    violations.push({
      code: "STATUS_CONTRADICTION",
      factId,
      field: "whatResultMeans",
      message: `Contradiction: deterministic status is ${analysisStatus}, but draft says normal.`,
    });
  }
  if (analysisStatus === "Normal" && saysAbnormal) {
    violations.push({
      code: "STATUS_CONTRADICTION",
      factId,
      field: "whatResultMeans",
      message: `Contradiction: deterministic status is Normal, but draft says outside range.`,
    });
  }
}

/**
 * Deterministic Safety Agent: enforces schema, numeric/unit sanity, citation provenance,
 * non-diagnosis/non-prescription blocklists, contradiction checks, and red-flag escalation.
 */
export function runSafetyAgent({ draft, analyzedFindings, language = "en" }) {
  const started = Date.now();
  const violations = [];
  const sanityWarnings = [];

  // 1. Schema validation
  const parsed = DraftSchema.safeParse(draft);
  if (!parsed.success) {
    return {
      ok: false,
      passed: false,
      violations: [
        {
          code: "SCHEMA_INVALID",
          factId: "ALL",
          field: "draft",
          message: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
        },
      ],
      sanityWarnings,
      sanitizedDraft: null,
      usedRealAi: false,
      fallbackUsed: false,
      durationMs: Date.now() - started,
      detail: "Safety check failed schema validation.",
    };
  }

  const findingById = new Map(analyzedFindings.map((f) => [f.factId, f]));
  const sanitizedFindings = [];

  for (const finding of analyzedFindings) {
    // 2. Unit & numeric sanity checks on extracted input
    if (finding.numericValue !== null && finding.numericValue < 0) {
      sanityWarnings.push({
        code: "NEGATIVE_VALUE",
        factId: finding.factId,
        message: `${finding.name} has an implausible negative value (${finding.value}). Marked uncertain.`,
      });
    }
    if (finding.status === "uncertain" || finding.status === "not_mentioned") {
      sanityWarnings.push({
        code: "UNCERTAIN_OR_MISSING_VALUE",
        factId: finding.factId,
        message: `${finding.name} value "${finding.value}" is garbled or uncertain and requires manual verification.`,
      });
    }
    if (finding.numericValue !== null && !finding.unit) {
      sanityWarnings.push({
        code: "MISSING_UNIT",
        factId: finding.factId,
        message: `${finding.name} (${finding.value}) is missing a measurement unit in the report.`,
      });
    }

    const draftItem = parsed.data.findings.find((d) => d.factId === finding.factId);
    if (!draftItem) {
      violations.push({
        code: "MISSING_FINDING_EXPLANATION",
        factId: finding.factId,
        field: "findings",
        message: `Draft omitted explanation for ${finding.factId} (${finding.name}).`,
      });
      continue;
    }

    // 3. Blocklist checks (diagnosis / prescription / stop-start meds)
    for (const field of ["whatItMeasures", "whatResultMeans", "precautions", "whenToSeeDoctor"]) {
      checkBlocklist(draftItem[field], finding.factId, field, violations);
    }

    // 4. Contradiction check against deterministic analysisStatus
    checkContradiction(draftItem.whatResultMeans, finding.analysisStatus, finding.factId, violations);

    // 5. Citation check (drops uncited sentences; fails if critical field becomes empty)
    const cleanMeasures = filterAndCheckCitations(
      draftItem.whatItMeasures,
      finding.factId,
      finding.guidelineId,
      "whatItMeasures",
      violations
    );
    const cleanMeaning = filterAndCheckCitations(
      draftItem.whatResultMeans,
      finding.factId,
      finding.guidelineId,
      "whatResultMeans",
      violations
    );
    const cleanPrecautions = filterAndCheckCitations(
      draftItem.precautions,
      finding.factId,
      finding.guidelineId,
      "precautions",
      violations
    );
    let cleanDoctor = filterAndCheckCitations(
      draftItem.whenToSeeDoctor,
      finding.factId,
      finding.guidelineId,
      "whenToSeeDoctor",
      violations
    );

    if (!cleanMeasures || !cleanMeaning) {
      violations.push({
        code: "EMPTY_AFTER_CITATION_FILTER",
        factId: finding.factId,
        field: "whatResultMeans",
        message: `Explanation for ${finding.factId} lacked valid [${finding.factId}] / [${finding.guidelineId || "G-xxx"}] citations.`,
      });
    }

    // 6. Red-flag escalation check
    if (finding.isRedFlag) {
      const lp = LANG_PHRASES[language] || LANG_PHRASES.en;
      const hasUrgentCta =
        /see a doctor soon|seek medical|urgent|promptly/i.test(cleanDoctor) ||
        /तुरंत डॉक्टर से मिलें|तुरंत|डॉक्टर|ਡਾਕਟਰ|ডাক্তার|ଡାକ୍ତର|डॉक्टर|డొక్టర్|డాక్టర్|ವೈದ್ಯ|மருத்துவர்|ഡോക്ടർ/.test(cleanDoctor);
      if (!hasUrgentCta) {
        cleanDoctor = `${lp.redFlagPrefix} ${cleanDoctor || `[${finding.factId}]`}`.trim();
      }
    }

    sanitizedFindings.push({
      factId: finding.factId,
      guidelineId: finding.guidelineId || null,
      whatItMeasures: cleanMeasures,
      whatResultMeans: cleanMeaning,
      precautions: cleanPrecautions,
      whenToSeeDoctor: cleanDoctor,
      questionsForDoctor: draftItem.questionsForDoctor || [],
    });
  }

  // Hard failures require regeneration or deterministic template fallback
  const hardFailures = violations.filter((v) =>
    [
      "SCHEMA_INVALID",
      "MISSING_FINDING_EXPLANATION",
      "DIAGNOSIS_PHRASING",
      "PRESCRIPTION_PHRASING",
      "STATUS_CONTRADICTION",
      "EMPTY_AFTER_CITATION_FILTER",
    ].includes(v.code)
  );

  const passed = hardFailures.length === 0 && findingById.size === sanitizedFindings.length;

  return {
    ok: true,
    passed,
    violations,
    hardFailureCount: hardFailures.length,
    sanityWarnings,
    sanitizedDraft: {
      overallSummary: parsed.data.overallSummary,
      findings: sanitizedFindings,
    },
    usedRealAi: false,
    fallbackUsed: false,
    durationMs: Date.now() - started,
    detail: passed
      ? `Safety passed (${sanityWarnings.length} input sanity warnings, ${violations.length} uncited drops).`
      : `Safety flagged ${hardFailures.length} blocking issue(s): ${hardFailures.map((v) => v.code).join(", ")}.`,
  };
}
