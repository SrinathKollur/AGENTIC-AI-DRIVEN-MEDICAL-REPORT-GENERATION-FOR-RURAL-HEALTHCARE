import crypto from "crypto";
import { runIntakeAgent } from "../agents/intakeAgent.js";
import { runExtractionAgent } from "../agents/extractionAgent.js";
import { runRetrievalAgent } from "../agents/retrievalAgent.js";
import { runAnalysisAgent } from "../agents/analysisAgent.js";
import { runDraftingAgent } from "../agents/draftingAgent.js";
import { runSafetyAgent } from "../agents/safetyAgent.js";
import { ReportSummary } from "../models/ReportSummary.js";
import { getDatabaseStatus } from "../config/db.js";

export const PIPELINE_STATES = {
  INIT: "INIT",
  INTAKE: "INTAKE",
  EXTRACTION: "EXTRACTION",
  RETRIEVAL: "RETRIEVAL",
  ANALYSIS: "ANALYSIS",
  DRAFTING: "DRAFTING",
  SAFETY: "SAFETY",
  REVIEW_GATE: "REVIEW_GATE",
  COMPLETED: "COMPLETED",
  HALTED: "HALTED",
};

export const DISCLAIMERS = {
  en: "Educational summary only. Not a diagnosis or prescription. Consult a qualified doctor.",
  hi: "यह केवल शैक्षिक सारांश है। यह कोई निदान या दवा का पर्चा नहीं है। कृपया योग्य डॉक्टर से परामर्श लें।",
};

/**
 * Generates an anonymized, HL7 FHIR R4-shaped JSON Bundle (explicitly NOT ABDM-conformant).
 */
export function buildFhirLikeBundle(reportId, findings) {
  const timestamp = new Date().toISOString();
  const observations = findings.map((f, index) => ({
    fullUrl: `urn:uuid:${reportId}-obs-${index + 1}`,
    resource: {
      resourceType: "Observation",
      id: `${reportId}-obs-${index + 1}`,
      status: f.status === "confirmed" ? "final" : "preliminary",
      code: { text: f.name },
      valueQuantity:
        f.numericValue !== null
          ? { value: f.numericValue, unit: f.unit || undefined }
          : undefined,
      valueString: f.numericValue === null ? f.value : undefined,
      interpretation: [{ text: f.analysisStatus }],
      referenceRange: f.activeRange
        ? [{ text: `${f.activeRange} (${f.rangeSource})` }]
        : [],
    },
  }));

  return {
    resourceType: "Bundle",
    id: reportId,
    meta: {
      lastUpdated: timestamp,
      tag: [
        {
          system: "urn:example:rural-med-mvp",
          code: "FHIR_LIKE_NOT_ABDM_CONFORMANT",
          display: "Generic FHIR-like JSON for educational demo — NOT ABDM-conformant",
        },
      ],
    },
    type: "collection",
    entry: [
      {
        fullUrl: `urn:uuid:${reportId}-report`,
        resource: {
          resourceType: "DiagnosticReport",
          id: `${reportId}-report`,
          status: "preliminary",
          code: { text: "Laboratory Report Educational Summary" },
          issued: timestamp,
          result: observations.map((o) => ({ reference: o.fullUrl })),
          conclusion: DISCLAIMERS.en,
        },
      },
      ...observations,
    ],
  };
}

/**
 * Deterministic state-machine orchestrator.
 * An LLM never decides workflow transitions, retries, or stop conditions.
 */
export async function runMedicalReportPipeline({
  file = null,
  rawText = "",
  clientExtractedText = "",
  language = "en",
  consentAccepted = false,
  demoMode = false,
  useDemoRanges = false,
  forceAiFailure = false,
}) {
  const reportId = `RPT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const trace = [];
  const capabilitiesUsed = new Set();

  // Immutable append-only blackboard state
  const blackboard = {
    state: PIPELINE_STATES.INIT,
    reportId,
    language,
    rawText: "",
    extractedTests: [],
    retrievedItems: [],
    analyzedFindings: [],
    draft: null,
    safetyReport: null,
  };

  // --- STATE 1: INTAKE ---
  blackboard.state = PIPELINE_STATES.INTAKE;
  const intakeResult = await runIntakeAgent({
    file,
    rawText,
    clientExtractedText,
    language,
    consentAccepted,
    demoMode,
  });

  trace.push({
    agent: "Intake Agent",
    status: intakeResult.ok ? "completed" : "halted",
    durationMs: intakeResult.durationMs,
    fallbackUsed: Boolean(intakeResult.fallbackUsed),
    attempt: 1,
    detail: intakeResult.ok ? intakeResult.detail : intakeResult.message,
  });

  if (!intakeResult.ok) {
    blackboard.state = PIPELINE_STATES.HALTED;
    return {
      ok: false,
      state: blackboard.state,
      haltedReason: intakeResult.haltedReason,
      message: intakeResult.message,
      trace,
    };
  }

  blackboard.rawText = intakeResult.extractedText;
  if (intakeResult.usedRealAi) capabilitiesUsed.add("REAL AI (Gemini)");
  else capabilitiesUsed.add("RULE-BASED");

  // --- STATE 2: EXTRACTION ---
  blackboard.state = PIPELINE_STATES.EXTRACTION;
  const extractionResult = await runExtractionAgent({
    extractedText: blackboard.rawText,
    visionTests: intakeResult.visionTests,
    demoMode,
    forceFallback: forceAiFailure,
  });

  trace.push({
    agent: "Extraction Agent",
    status: extractionResult.ok ? "completed" : "halted",
    durationMs: extractionResult.durationMs,
    fallbackUsed: extractionResult.fallbackUsed,
    attempt: 1,
    detail: extractionResult.detail,
  });

  if (!extractionResult.ok || extractionResult.tests.length === 0) {
    blackboard.state = PIPELINE_STATES.HALTED;
    return {
      ok: false,
      state: blackboard.state,
      haltedReason: "NO_TESTS_EXTRACTED",
      message:
        "No recognizable laboratory test values were found in the uploaded report. Please check the file or try a synthetic sample.",
      trace,
    };
  }

  blackboard.extractedTests = extractionResult.tests;
  if (extractionResult.usedRealAi) capabilitiesUsed.add("REAL AI (Gemini)");
  else capabilitiesUsed.add("RULE-BASED");

  // --- STATE 3: RETRIEVAL ---
  blackboard.state = PIPELINE_STATES.RETRIEVAL;
  const retrievalResult = runRetrievalAgent(blackboard.extractedTests);
  blackboard.retrievedItems = retrievalResult.items;

  trace.push({
    agent: "Retrieval Agent",
    status: "completed",
    durationMs: retrievalResult.durationMs,
    fallbackUsed: false,
    attempt: 1,
    detail: retrievalResult.detail,
  });
  capabilitiesUsed.add("RULE-BASED");

  // --- STATE 4: DETERMINISTIC ANALYSIS ---
  blackboard.state = PIPELINE_STATES.ANALYSIS;
  const analysisResult = runAnalysisAgent(blackboard.retrievedItems, {
    useDemoRanges,
    language,
  });
  blackboard.analyzedFindings = analysisResult.findings;

  trace.push({
    agent: "Analysis Engine (Deterministic)",
    status: "completed",
    durationMs: analysisResult.durationMs,
    fallbackUsed: false,
    attempt: 1,
    detail: analysisResult.detail,
  });
  capabilitiesUsed.add("RULE-BASED");

  // --- STATES 5 & 6: DRAFTING + SAFETY LOOP (max 1 Gemini retry, then deterministic template fallback) ---
  let finalDraft = null;
  let finalSafety = null;
  let safetyFeedback = null;
  let draftAttempt = 1;

  while (draftAttempt <= 2) {
    blackboard.state = PIPELINE_STATES.DRAFTING;
    const forceTemplate = forceAiFailure || demoMode || draftAttempt === 2 && safetyFeedback === "USE_TEMPLATE";
    const draftResult = await runDraftingAgent({
      findings: blackboard.analyzedFindings,
      language,
      demoMode,
      forceFallback: forceTemplate,
      safetyFeedback,
    });

    trace.push({
      agent: "Drafting Agent",
      status: "completed",
      durationMs: draftResult.durationMs,
      fallbackUsed: draftResult.fallbackUsed,
      attempt: draftAttempt,
      detail: draftResult.detail,
    });

    if (draftResult.usedRealAi) capabilitiesUsed.add("REAL AI (Gemini)");
    else capabilitiesUsed.add("RULE-BASED");

    blackboard.state = PIPELINE_STATES.SAFETY;
    const safetyResult = runSafetyAgent({
      draft: draftResult.draft,
      analyzedFindings: blackboard.analyzedFindings,
      language,
    });

    trace.push({
      agent: "Safety Agent (Deterministic)",
      status: safetyResult.passed ? "passed" : "failed_retry",
      durationMs: safetyResult.durationMs,
      fallbackUsed: false,
      attempt: draftAttempt,
      detail: safetyResult.detail,
    });

    if (safetyResult.passed) {
      finalDraft = safetyResult.sanitizedDraft;
      finalSafety = safetyResult;
      break;
    }

    // Failed safety check: if attempt 1 used AI, retry once with feedback; else force template
    if (draftAttempt === 1 && draftResult.usedRealAi) {
      safetyFeedback = safetyResult.violations.map((v) => v.message).join(" | ");
      draftAttempt += 1;
    } else {
      // Deterministic safe template fallback
      blackboard.state = PIPELINE_STATES.DRAFTING;
      const fallbackDraft = await runDraftingAgent({
        findings: blackboard.analyzedFindings,
        language,
        demoMode: true,
        forceFallback: true,
      });
      trace.push({
        agent: "Drafting Agent",
        status: "completed",
        durationMs: fallbackDraft.durationMs,
        fallbackUsed: true,
        attempt: draftAttempt + 1,
        detail: "Fell back to safe bilingual template after Safety Agent rejection.",
      });

      blackboard.state = PIPELINE_STATES.SAFETY;
      const fallbackSafety = runSafetyAgent({
        draft: fallbackDraft.draft,
        analyzedFindings: blackboard.analyzedFindings,
        language,
      });
      trace.push({
        agent: "Safety Agent (Deterministic)",
        status: fallbackSafety.passed ? "passed" : "flagged",
        durationMs: fallbackSafety.durationMs,
        fallbackUsed: true,
        attempt: draftAttempt + 1,
        detail: fallbackSafety.detail,
      });

      finalDraft = fallbackSafety.sanitizedDraft || fallbackDraft.draft;
      finalSafety = fallbackSafety;
      break;
    }
  }

  if (demoMode) {
    capabilitiesUsed.add("SIMULATED/DEMO");
  }

  // --- STATE 7: REVIEW GATE ---
  blackboard.state = PIPELINE_STATES.REVIEW_GATE;
  const disclaimer = DISCLAIMERS[language] || DISCLAIMERS.en;
  const abnormalList = blackboard.analyzedFindings.filter(
    (f) => f.analysisStatus === "High" || f.analysisStatus === "Low" || f.isRedFlag
  );

  const doctorHandoffSummary =
    language === "hi"
      ? {
          heading: "अपने डॉक्टर / ANM को दिखाने के लिए सारांश",
          note:
            abnormalList.length > 0
              ? `ध्यान देने योग्य मान: ${abnormalList
                  .map((f) => `${f.name}: ${f.value} ${f.unit} (${f.analysisStatus})`)
                  .join("; ")}`
              : "सभी मुद्रित सीमा वाले मान सामान्य सीमा में हैं; कृपया पूरी रिपोर्ट डॉक्टर को दिखाएं।",
          disclaimer,
        }
      : {
          heading: "Show this to your doctor / ANM",
          note:
            abnormalList.length > 0
              ? `Findings outside printed range or flagged: ${abnormalList
                  .map((f) => `${f.name}: ${f.value} ${f.unit} (${f.analysisStatus})`)
                  .join("; ")}`
              : "No values outside printed ranges; please review the complete report with your doctor.",
          disclaimer,
        };

  const payload = {
    ok: true,
    state: PIPELINE_STATES.COMPLETED,
    reportId,
    language,
    inputMode: intakeResult.inputMode,
    disclaimer,
    deviationNote:
      "Patient-facing educational summary with mandatory consent + doctor-handoff card (deviates from paper's mandatory clinician sign-off gate; optional Reviewed-By field provided).",
    overallSummary: finalDraft.overallSummary,
    tests: blackboard.analyzedFindings.map((f) => ({
      factId: f.factId,
      name: f.name,
      value: f.value,
      numericValue: f.numericValue,
      unit: f.unit,
      referenceRange: f.referenceRange,
      activeRange: f.activeRange,
      rangeSource: f.rangeSource,
      rangeNote: f.rangeNote,
      status: f.status,
      analysisStatus: f.analysisStatus,
      isRedFlag: f.isRedFlag,
      redFlagReason: f.redFlagReason,
      sourceSnippet: f.sourceSnippet,
      guidelineId: f.guidelineId,
      guidelineMeta: f.guideline
        ? {
            id: f.guideline.id,
            title: language === "hi" ? f.guideline.titleHi : f.guideline.titleEn,
            sourceIssuer: f.guideline.sourceIssuer,
            version: f.guideline.version,
            effectiveDate: f.guideline.effectiveDate,
            reviewStatus: f.guideline.reviewStatus,
          }
        : null,
    })),
    explanations: finalDraft.findings,
    safetyReport: {
      passed: finalSafety?.passed ?? true,
      violations: finalSafety?.violations || [],
      sanityWarnings: finalSafety?.sanityWarnings || [],
      redFlagCount: analysisResult.redFlagCount,
    },
    doctorHandoffSummary,
    reviewedBy: { clinicianName: "", notes: "", reviewedAt: null },
    trace,
    capabilitiesUsed: [...capabilitiesUsed],
    fhirLikeBundle: buildFhirLikeBundle(reportId, blackboard.analyzedFindings),
    createdAt: new Date().toISOString(),
    persistence: { saved: false, mode: getDatabaseStatus().mode },
  };

  // Save strictly anonymized structured summary to MongoDB Atlas (if connected)
  const dbStatus = getDatabaseStatus();
  if (dbStatus.connected) {
    try {
      await ReportSummary.create({
        reportId,
        language,
        inputMode: intakeResult.inputMode,
        consentAccepted,
        disclaimer,
        tests: payload.tests,
        explanations: payload.explanations,
        safetyReport: payload.safetyReport,
        trace: payload.trace,
        capabilitiesUsed: payload.capabilitiesUsed,
        reviewedBy: payload.reviewedBy,
      });
      payload.persistence = { saved: true, mode: "mongodb_atlas_ttl_7d" };
    } catch {
      payload.persistence = { saved: false, mode: "degraded_write_failed" };
    }
  }

  return payload;
}
