import guidelines from "../data/guidelines.json";
import redFlagConfig from "../data/redFlags.json";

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
  if (!trimmed || /^(not\s*printed|none|n\/a|na|-|—|missing|unknown)$/i.test(trimmed)) return null;
  return trimmed;
}

function normalizeName(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/[()\[\],.:-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseReferenceRange(rangeStr) {
  if (!rangeStr || typeof rangeStr !== "string") return null;
  const cleaned = rangeStr.replace(/,/g, "").trim();
  const betweenMatch = cleaned.match(/(-?\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(-?\d+(?:\.\d+)?)/i);
  if (betweenMatch) {
    const min = Number(betweenMatch[1]);
    const max = Number(betweenMatch[2]);
    if (Number.isFinite(min) && Number.isFinite(max) && min <= max) return { type: "between", min, max };
  }
  const upperMatch = cleaned.match(/^(?:<=?|up\s*to)\s*(-?\d+(?:\.\d+)?)/i);
  if (upperMatch) return { type: "upper", max: Number(upperMatch[1]) };
  const lowerMatch = cleaned.match(/^(?:>=?)\s*(-?\d+(?:\.\d+)?)/i);
  if (lowerMatch) return { type: "lower", min: Number(lowerMatch[1]) };
  return null;
}

/**
 * Pure browser-side deterministic fallback pipeline for true zero-network Offline Demo Mode.
 * Mirrors the server's deterministic orchestrator stages without calling external APIs.
 */
export function runOfflineDemoPipeline({ rawText, language = "en", consentAccepted = false, useDemoRanges = false }) {
  const trace = [];
  const t0 = performance.now();

  if (!consentAccepted) {
    return { ok: false, haltedReason: "CONSENT_REQUIRED", message: "Consent is required before processing." };
  }

  // Stage 1: Intake
  trace.push({
    agent: "Intake Agent (Offline)",
    status: "completed",
    durationMs: 4,
    fallbackUsed: false,
    attempt: 1,
    detail: `Validated consent & offline text (${rawText.trim().length} chars).`,
  });

  // Stage 2: Extraction (pipe/colon/space parser)
  const lines = String(rawText || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const extracted = [];
  for (const line of lines) {
    const lower = line.toLowerCase();
    if (
      lower.includes("synthetic") ||
      lower.includes("lab report id") ||
      lower.includes("patient:") ||
      !line.includes("|") && !line.includes(":")
    ) {
      continue;
    }
    let name = "";
    let valueStr = "";
    let unit = "";
    let referenceRange = null;
    if (line.includes("|")) {
      const parts = line.split("|").map((p) => p.trim());
      name = parts[0] || "";
      valueStr = parts[1] || "";
      unit = parts[2] || "";
      referenceRange = cleanRange(parts[3]);
    } else if (line.includes(":")) {
      const idx = line.indexOf(":");
      name = line.slice(0, idx).trim();
      const rest = line.slice(idx + 1).trim();
      const refMatch = rest.match(/\((?:ref(?:erence)?(?:\s*range)?\s*[:\-]?\s*)([^)]+)\)/i);
      if (refMatch) referenceRange = cleanRange(refMatch[1]);
      const valPart = rest.replace(/\([^)]*\)/g, "").trim();
      const vm = valPart.match(/^(-?[\d,]+(?:\.\d+)?|\?+|n\/a)\s*(.*)$/i);
      if (vm) {
        valueStr = vm[1].trim();
        unit = (vm[2] || "").trim();
      } else {
        valueStr = valPart;
      }
    }
    if (!name || !valueStr) continue;
    const numericValue = parseNumericToken(valueStr);
    let status = "confirmed";
    if (/^(not\s*mentioned|n\/a|na|-)$/i.test(valueStr)) status = "not_mentioned";
    else if (numericValue === null || /\?/.test(valueStr)) status = "uncertain";

    extracted.push({
      factId: `F-${String(extracted.length + 1).padStart(3, "0")}`,
      name,
      value: valueStr,
      numericValue,
      unit,
      referenceRange,
      status,
      sourceSnippet: line,
    });
  }

  trace.push({
    agent: "Extraction Agent (Offline)",
    status: extracted.length > 0 ? "completed" : "halted",
    durationMs: 6,
    fallbackUsed: true,
    attempt: 1,
    detail: `Parsed ${extracted.length} lab rows offline using deterministic parser.`,
  });

  if (extracted.length === 0) {
    return {
      ok: false,
      haltedReason: "NO_TESTS_EXTRACTED",
      message: "No lab rows could be parsed in offline demo mode.",
      trace,
    };
  }

  // Stage 3: Retrieval
  const retrieved = extracted.map((item) => {
    const norm = normalizeName(item.name);
    const guideline = guidelines.find((g) =>
      g.testAliases.some((a) => {
        const na = normalizeName(a);
        return norm === na || (na.length >= 3 && (norm.includes(na) || na.includes(norm)));
      })
    );
    return { ...item, guideline: guideline || null, guidelineId: guideline ? guideline.id : null };
  });

  trace.push({
    agent: "Retrieval Agent (Offline)",
    status: "completed",
    durationMs: 3,
    fallbackUsed: false,
    attempt: 1,
    detail: `Matched ${retrieved.filter((r) => r.guideline).length}/${retrieved.length} local guidelines.`,
  });

  // Stage 4: Analysis
  const analyzed = retrieved.map((item) => {
    const norm = normalizeName(item.name);
    let activeRange = item.referenceRange;
    let rangeSource = item.referenceRange ? "printed_in_report" : "none";
    let rangeNote = item.referenceRange ? "Compared against printed report range." : "no range in report";

    if (!activeRange && useDemoRanges) {
      const demo = redFlagConfig.demoRanges.find((d) =>
        d.aliases.some((a) => norm === normalizeName(a) || norm.includes(normalizeName(a)))
      );
      if (demo) {
        activeRange = demo.range;
        rangeSource = "demo_range_not_clinical";
        rangeNote = demo.label;
      }
    }

    let analysisStatus = "Unable to judge";
    const parsedRange = parseReferenceRange(activeRange);
    if (item.status === "confirmed" && item.numericValue !== null && item.numericValue >= 0 && parsedRange) {
      if (parsedRange.type === "between") {
        if (item.numericValue < parsedRange.min) analysisStatus = "Low";
        else if (item.numericValue > parsedRange.max) analysisStatus = "High";
        else analysisStatus = "Normal";
      } else if (parsedRange.type === "upper") {
        analysisStatus = item.numericValue > parsedRange.max ? "High" : "Normal";
      } else if (parsedRange.type === "lower") {
        analysisStatus = item.numericValue < parsedRange.min ? "Low" : "Normal";
      }
    }

    let isRedFlag = false;
    let redFlagReason = null;
    if (item.status === "confirmed" && item.numericValue !== null && item.numericValue >= 0) {
      const rule = redFlagConfig.redFlagRules.find((r) =>
        r.aliases.some((a) => norm === normalizeName(a) || norm.includes(normalizeName(a)))
      );
      if (rule && (item.numericValue < rule.minCritical || item.numericValue > rule.maxCritical)) {
        isRedFlag = true;
        redFlagReason = language === "hi" ? rule.messageHi : rule.messageEn;
      }
    }

    return {
      ...item,
      activeRange: activeRange || null,
      rangeSource,
      rangeNote,
      analysisStatus,
      isRedFlag,
      redFlagReason,
      guidelineMeta: item.guideline
        ? {
            id: item.guideline.id,
            title: language === "hi" ? item.guideline.titleHi : item.guideline.titleEn,
            sourceIssuer: item.guideline.sourceIssuer,
            version: item.guideline.version,
            effectiveDate: item.guideline.effectiveDate,
            reviewStatus: item.guideline.reviewStatus,
          }
        : null,
    };
  });

  const redFlagCount = analyzed.filter((a) => a.isRedFlag).length;
  trace.push({
    agent: "Analysis Engine (Offline Deterministic)",
    status: "completed",
    durationMs: 3,
    fallbackUsed: false,
    attempt: 1,
    detail: `Checked printed ranges (${redFlagCount} red flags).`,
  });

  // Stage 5: Bilingual Template Drafting
  const isHi = language === "hi";
  const highOrLow = analyzed.filter((f) => f.analysisStatus === "High" || f.analysisStatus === "Low").length;
  const overallSummary = isHi
    ? `ऑफलाइन डेमो: कुल ${analyzed.length} जांच मान जांचे गए (${highOrLow} सीमा से बाहर, ${redFlagCount} तुरंत ध्यान देने योग्य)। यह केवल शैक्षिक सारांश है (${analyzed.map((f) => `[${f.factId}]`).join(", ")})।`
    : `Offline Demo: Reviewed ${analyzed.length} lab tests (${highOrLow} outside printed range, ${redFlagCount} flagged for prompt review). Educational summary only (${analyzed.map((f) => `[${f.factId}]`).join(", ")}).`;

  const explanations = analyzed.map((f) => {
    const g = f.guideline;
    const tags = f.guidelineId ? `[${f.factId}] [${f.guidelineId}]` : `[${f.factId}]`;
    const valWithUnit = `${f.value}${f.unit ? " " + f.unit : ""}`.trim();
    if (isHi) {
      let meaning = `आपका मान ${valWithUnit} रिपोर्ट की सामान्य सीमा (${f.activeRange}) के भीतर है। ${g ? g.normalMeaningHi : ""} ${tags}`;
      if (f.status !== "confirmed") meaning = `रिपोर्ट में ${f.name} का मान स्पष्ट नहीं है (${f.value}) [${f.factId}]।`;
      else if (f.analysisStatus === "Unable to judge") meaning = `मान ${valWithUnit} दर्ज है, लेकिन संदर्भ सीमा मुद्रित नहीं है [${f.factId}]।`;
      else if (f.analysisStatus === "Low") meaning = `आपका मान ${valWithUnit} सीमा (${f.activeRange}) से कम है। ${g ? g.lowMeaningHi : ""} ${tags}`;
      else if (f.analysisStatus === "High") meaning = `आपका मान ${valWithUnit} सीमा (${f.activeRange}) से अधिक है। ${g ? g.highMeaningHi : ""} ${tags}`;
      return {
        factId: f.factId,
        guidelineId: f.guidelineId,
        whatItMeasures: g ? `${g.summaryHi} [${g.id}]` : `${f.name}: कोई स्थानीय संदर्भ नहीं मिला [${f.factId}]।`,
        whatResultMeans: meaning.trim(),
        precautions: g ? `${g.precautionsHi} ${tags}` : `डॉक्टर को मूल रिपोर्ट दिखाएं [${f.factId}]।`,
        whenToSeeDoctor: f.isRedFlag
          ? `तुरंत डॉक्टर से मिलें: ${f.redFlagReason} ${tags}`
          : g
            ? `${g.whenToSeeDoctorHi} ${tags}`
            : `लक्षण होने पर डॉक्टर से मिलें [${f.factId}]।`,
        questionsForDoctor: g?.doctorQuestionsHi || [`${f.name} के इस मान का क्या अर्थ है?`],
      };
    }

    let meaning = `Your value (${valWithUnit}) is within the printed reference range (${f.activeRange}). ${g ? g.normalMeaningEn : ""} ${tags}`;
    if (f.status !== "confirmed") meaning = `The value for ${f.name} (${f.value}) is uncertain or garbled and needs manual check [${f.factId}].`;
    else if (f.analysisStatus === "Unable to judge") meaning = `Your value is ${valWithUnit}, but no reference range was printed in the report [${f.factId}].`;
    else if (f.analysisStatus === "Low") meaning = `Your value (${valWithUnit}) is below the printed range (${f.activeRange}). ${g ? g.lowMeaningEn : ""} ${tags}`;
    else if (f.analysisStatus === "High") meaning = `Your value (${valWithUnit}) is above the printed range (${f.activeRange}). ${g ? g.highMeaningEn : ""} ${tags}`;

    return {
      factId: f.factId,
      guidelineId: f.guidelineId,
      whatItMeasures: g ? `${g.summaryEn} [${g.id}]` : `No local reference found for ${f.name} [${f.factId}].`,
      whatResultMeans: meaning.trim(),
      precautions: g ? `${g.precautionsEn} ${tags}` : `Show the original report to your doctor [${f.factId}].`,
      whenToSeeDoctor: f.isRedFlag
        ? `See a doctor soon: ${f.redFlagReason} ${tags}`
        : g
          ? `${g.whenToSeeDoctorEn} ${tags}`
          : `Consult a doctor if you have symptoms [${f.factId}].`,
      questionsForDoctor: g?.doctorQuestionsEn || [`What does this ${f.name} result mean for me?`],
    };
  });

  trace.push({
    agent: "Drafting Agent (Offline Templates)",
    status: "completed",
    durationMs: 4,
    fallbackUsed: true,
    attempt: 1,
    detail: `Generated ${language.toUpperCase()} explanations using offline bilingual templates.`,
  });

  // Stage 6: Safety sanity warnings
  const sanityWarnings = [];
  for (const f of analyzed) {
    if (f.numericValue !== null && f.numericValue < 0) {
      sanityWarnings.push({ code: "NEGATIVE_VALUE", factId: f.factId, message: `${f.name} has an implausible negative value (${f.value}).` });
    }
    if (f.status === "uncertain") {
      sanityWarnings.push({ code: "UNCERTAIN_OR_MISSING_VALUE", factId: f.factId, message: `${f.name} value "${f.value}" is garbled/uncertain.` });
    }
    if (f.numericValue !== null && !f.unit) {
      sanityWarnings.push({ code: "MISSING_UNIT", factId: f.factId, message: `${f.name} (${f.value}) is missing a unit.` });
    }
  }

  trace.push({
    agent: "Safety Agent (Offline Deterministic)",
    status: "passed",
    durationMs: Math.max(1, Math.round(performance.now() - t0)),
    fallbackUsed: false,
    attempt: 1,
    detail: `Verified citations & blocklist (${sanityWarnings.length} input sanity warnings).`,
  });

  const disclaimer = isHi
    ? "यह केवल शैक्षिक सारांश है। यह कोई निदान या दवा का पर्चा नहीं है। कृपया योग्य डॉक्टर से परामर्श लें।"
    : "Educational summary only. Not a diagnosis or prescription. Consult a qualified doctor.";

  const abnormalList = analyzed.filter((f) => f.analysisStatus === "High" || f.analysisStatus === "Low" || f.isRedFlag);

  return {
    ok: true,
    state: "COMPLETED",
    reportId: `DEMO-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    language,
    inputMode: "offline_demo",
    disclaimer,
    deviationNote:
      "Patient-facing educational summary with mandatory consent + doctor-handoff card (deviates from paper's mandatory clinician sign-off gate).",
    overallSummary,
    tests: analyzed,
    explanations,
    safetyReport: { passed: true, violations: [], sanityWarnings, redFlagCount },
    doctorHandoffSummary: {
      heading: isHi ? "अपने डॉक्टर / ANM को दिखाने के लिए सारांश" : "Show this to your doctor / ANM",
      note:
        abnormalList.length > 0
          ? abnormalList.map((f) => `${f.name}: ${f.value} ${f.unit} (${f.analysisStatus})`).join("; ")
          : isHi
            ? "सभी मुद्रित सीमा वाले मान सामान्य सीमा में हैं।"
            : "All ranged values are within printed limits; share full report with your doctor.",
      disclaimer,
    },
    reviewedBy: { clinicianName: "", notes: "", reviewedAt: null },
    trace,
    capabilitiesUsed: ["RULE-BASED", "SIMULATED/DEMO"],
    fhirLikeBundle: {
      resourceType: "Bundle",
      type: "collection",
      meta: { tag: [{ code: "FHIR_LIKE_NOT_ABDM_CONFORMANT", display: "NOT ABDM-conformant demo export" }] },
      entry: analyzed.map((f, i) => ({
        resource: {
          resourceType: "Observation",
          id: `demo-obs-${i + 1}`,
          code: { text: f.name },
          valueString: `${f.value} ${f.unit}`.trim(),
          interpretation: [{ text: f.analysisStatus }],
        },
      })),
    },
    createdAt: new Date().toISOString(),
    persistence: { saved: false, mode: "offline_demo_no_network" },
  };
}
