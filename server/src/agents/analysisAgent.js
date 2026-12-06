import { createRequire } from "module";

const require = createRequire(import.meta.url);
const redFlagConfig = require("../data/redFlags.json");

function normalizeName(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[()\[\],.:-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Parses printed reference ranges like "12.0 - 15.5", "4,000 - 11,000", "< 200", "> 40".
 */
export function parseReferenceRange(rangeStr) {
  if (!rangeStr || typeof rangeStr !== "string") return null;
  const cleaned = rangeStr.replace(/,/g, "").trim();

  // Pattern: min - max (supports en-dash, hyphen, "to")
  const betweenMatch = cleaned.match(/(-?\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(-?\d+(?:\.\d+)?)/i);
  if (betweenMatch) {
    const min = Number(betweenMatch[1]);
    const max = Number(betweenMatch[2]);
    if (Number.isFinite(min) && Number.isFinite(max) && min <= max) {
      return { type: "between", min, max };
    }
  }

  // Pattern: < max or <= max or "up to max"
  const upperMatch = cleaned.match(/^(?:<=?|up\s*to)\s*(-?\d+(?:\.\d+)?)/i);
  if (upperMatch) {
    const max = Number(upperMatch[1]);
    if (Number.isFinite(max)) return { type: "upper", max };
  }

  // Pattern: > min or >= min
  const lowerMatch = cleaned.match(/^(?:>=?)\s*(-?\d+(?:\.\d+)?)/i);
  if (lowerMatch) {
    const min = Number(lowerMatch[1]);
    if (Number.isFinite(min)) return { type: "lower", min };
  }

  return null;
}

function findDemoRange(testName) {
  const norm = normalizeName(testName);
  return redFlagConfig.demoRanges.find((entry) =>
    entry.aliases.some((alias) => norm === normalizeName(alias) || norm.includes(normalizeName(alias)))
  );
}

function findRedFlagRule(testName) {
  const norm = normalizeName(testName);
  return redFlagConfig.redFlagRules.find((rule) =>
    rule.aliases.some((alias) => norm === normalizeName(alias) || norm.includes(normalizeName(alias)))
  );
}

function isUnitScaleCompatible(unit, ruleHint) {
  if (!unit) return true;
  const u = unit.toLowerCase();
  // Avoid firing /µL platelet threshold if report uses lakh/mm3
  if (ruleHint === "/µL" && (u.includes("lakh") || u.includes("10^5"))) {
    return false;
  }
  return true;
}

/**
 * Evaluates a single test deterministically against printed range (or optional demo range)
 * and placeholder red-flag rules.
 */
export function evaluateFinding(item, { useDemoRanges = false, language = "en" } = {}) {
  const { numericValue, referenceRange, status, unit, name } = item;

  let activeRangeStr = referenceRange;
  let rangeSource = referenceRange ? "printed_in_report" : "none";
  let rangeNote = referenceRange ? "Compared against printed report range." : "no range in report";

  if (!activeRangeStr && useDemoRanges) {
    const demo = findDemoRange(name);
    if (demo) {
      activeRangeStr = demo.range;
      rangeSource = "demo_range_not_clinical";
      rangeNote = demo.label;
    }
  }

  let analysisStatus = "Unable to judge";
  const parsedRange = parseReferenceRange(activeRangeStr);

  if (status === "confirmed" && numericValue !== null && numericValue >= 0 && parsedRange) {
    if (parsedRange.type === "between") {
      if (numericValue < parsedRange.min) analysisStatus = "Low";
      else if (numericValue > parsedRange.max) analysisStatus = "High";
      else analysisStatus = "Normal";
    } else if (parsedRange.type === "upper") {
      analysisStatus = numericValue > parsedRange.max ? "High" : "Normal";
    } else if (parsedRange.type === "lower") {
      analysisStatus = numericValue < parsedRange.min ? "Low" : "Normal";
    }
  }

  // Deterministic Red-Flag evaluation (marked placeholder needing clinician approval)
  let isRedFlag = false;
  let redFlagReason = null;

  if (status === "confirmed" && numericValue !== null && numericValue >= 0) {
    const rule = findRedFlagRule(name);
    if (rule && isUnitScaleCompatible(unit, rule.unitHint)) {
      if (numericValue < rule.minCritical || numericValue > rule.maxCritical) {
        isRedFlag = true;
        redFlagReason = language === "hi" ? rule.messageHi : rule.messageEn;
      }
    }

    // Also check extreme percentage deviation outside printed range (>= 40% outside bounds)
    if (!isRedFlag && parsedRange) {
      const mult = redFlagConfig.extremeDeviationMultiplier || 0.4;
      if (parsedRange.type === "between") {
        if (numericValue < parsedRange.min * (1 - mult) || numericValue > parsedRange.max * (1 + mult)) {
          isRedFlag = true;
          redFlagReason =
            language === "hi"
              ? "यह मान रिपोर्ट की मुद्रित सीमा से काफी अधिक/कम है (डेमो अलर्ट नियम)। तुरंत डॉक्टर से मिलें।"
              : "Value is markedly outside the printed reference range (placeholder alert rule). See a doctor soon.";
        }
      } else if (parsedRange.type === "upper" && numericValue > parsedRange.max * (1 + mult)) {
        isRedFlag = true;
        redFlagReason =
          language === "hi"
            ? "यह मान रिपोर्ट की ऊपरी सीमा से काफी अधिक है (डेमो अलर्ट नियम)। तुरंत डॉक्टर से मिलें।"
            : "Value is markedly above the printed upper limit (placeholder alert rule). See a doctor soon.";
      }
    }
  }

  return {
    ...item,
    activeRange: activeRangeStr || null,
    rangeSource,
    rangeNote,
    analysisStatus,
    isRedFlag,
    redFlagReason,
  };
}

/**
 * Analysis Agent: 100% deterministic comparison and red-flag detection (no LLM).
 */
export function runAnalysisAgent(retrievedItems, options = {}) {
  const started = Date.now();
  const analyzed = retrievedItems.map((item) => evaluateFinding(item, options));
  const redFlagCount = analyzed.filter((a) => a.isRedFlag).length;
  const unableToJudgeCount = analyzed.filter((a) => a.analysisStatus === "Unable to judge").length;

  return {
    ok: true,
    findings: analyzed,
    redFlagCount,
    unableToJudgeCount,
    usedRealAi: false,
    fallbackUsed: false,
    durationMs: Date.now() - started,
    detail: `Deterministic range check complete (${redFlagCount} red flags, ${unableToJudgeCount} unable to judge).`,
  };
}
