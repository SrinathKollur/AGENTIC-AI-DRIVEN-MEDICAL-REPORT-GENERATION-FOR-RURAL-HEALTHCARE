import { draftExplanationWithGemini, isGeminiConfigured } from "../services/geminiClient.js";

function citeTags(finding) {
  return finding.guidelineId ? `[${finding.factId}] [${finding.guidelineId}]` : `[${finding.factId}]`;
}

/**
 * Deterministic bilingual template builder used offline, in Demo Mode,
 * or as safe fallback when Gemini fails or repeatedly fails Safety verification.
 */
export function buildTemplateDraft(findings, language = "en") {
  const isHi = language === "hi";
  const highOrLow = findings.filter((f) => f.analysisStatus === "High" || f.analysisStatus === "Low").length;
  const redFlags = findings.filter((f) => f.isRedFlag).length;
  const factRefs = findings.map((f) => `[${f.factId}]`).join(", ");

  const overallSummary = isHi
    ? `कुल ${findings.length} जांच मान जांचे गए (${highOrLow} सीमा से बाहर, ${redFlags} तुरंत ध्यान देने योग्य)। यह केवल शैक्षिक सारांश है—पूर्ण जांच के लिए डॉक्टर को दिखाएं (${factRefs})।`
    : `Reviewed ${findings.length} lab test items (${highOrLow} outside printed range, ${redFlags} marked for prompt doctor attention). This is an educational summary only—share it with your doctor (${factRefs}).`;

  const draftedFindings = findings.map((f) => {
    const g = f.guideline;
    const tags = citeTags(f);
    const valWithUnit = `${f.value}${f.unit ? " " + f.unit : ""}`.trim();

    if (isHi) {
      const whatItMeasures = g
        ? `${g.summaryHi} [${g.id}]`
        : `${f.name} के लिए कोई स्थानीय संदर्भ मार्गदर्शिका नहीं मिली; आपका मुद्रित मान ${valWithUnit} है [${f.factId}]।`;

      let whatResultMeans = "";
      if (f.status === "uncertain" || f.status === "not_mentioned") {
        whatResultMeans = `रिपोर्ट में ${f.name} का मान स्पष्ट नहीं है या पढ़ा नहीं जा सका (${f.value}) [${f.factId}]।`;
      } else if (f.analysisStatus === "Unable to judge") {
        whatResultMeans = `आपका मान ${valWithUnit} दर्ज है, लेकिन रिपोर्ट में तुलना के लिए संदर्भ सीमा मुद्रित नहीं है (स्थिति: आकलन संभव नहीं) [${f.factId}]।`;
      } else if (f.analysisStatus === "Low") {
        whatResultMeans = g
          ? `आपका मान ${valWithUnit} मुद्रित सीमा (${f.activeRange}) से कम है [${f.factId}]। ${g.lowMeaningHi} ${tags}`
          : `आपका मान ${valWithUnit} रिपोर्ट की मुद्रित सीमा (${f.activeRange}) से कम है [${f.factId}]।`;
      } else if (f.analysisStatus === "High") {
        whatResultMeans = g
          ? `आपका मान ${valWithUnit} मुद्रित सीमा (${f.activeRange}) से अधिक है [${f.factId}]। ${g.highMeaningHi} ${tags}`
          : `आपका मान ${valWithUnit} रिपोर्ट की मुद्रित सीमा (${f.activeRange}) से अधिक है [${f.factId}]।`;
      } else {
        whatResultMeans = g
          ? `आपका मान ${valWithUnit} है [${f.factId}]। ${g.normalMeaningHi} ${tags}`
          : `आपका मान ${valWithUnit} रिपोर्ट की मुद्रित सीमा (${f.activeRange}) के भीतर है [${f.factId}]।`;
      }

      const precautions = g
        ? `${g.precautionsHi} ${tags}`
        : `अपनी अगली मुलाकात में इस रिपोर्ट की मूल प्रति डॉक्टर या ANM को दिखाएं [${f.factId}]।`;

      let whenToSeeDoctor = g
        ? `${g.whenToSeeDoctorHi} ${tags}`
        : `किसी भी नए लक्षण या चिंता होने पर डॉक्टर से परामर्श लें [${f.factId}]।`;

      if (f.isRedFlag) {
        whenToSeeDoctor = `तुरंत डॉक्टर से मिलें: ${f.redFlagReason || whenToSeeDoctor} ${tags}`;
      }

      const questionsForDoctor = g?.doctorQuestionsHi?.length
        ? g.doctorQuestionsHi
        : [`मेरी स्थिति के अनुसार ${f.name} के इस मान का क्या अर्थ है?`];

      return {
        factId: f.factId,
        guidelineId: f.guidelineId || null,
        whatItMeasures,
        whatResultMeans,
        precautions,
        whenToSeeDoctor,
        questionsForDoctor,
      };
    }

    // English template
    const whatItMeasures = g
      ? `${g.summaryEn} [${g.id}]`
      : `No local reference found for ${f.name}; the printed value is ${valWithUnit} [${f.factId}].`;

    let whatResultMeans = "";
    if (f.status === "uncertain" || f.status === "not_mentioned") {
      whatResultMeans = `The value for ${f.name} (${f.value}) could not be read reliably from the report and needs manual review [${f.factId}].`;
    } else if (f.analysisStatus === "Unable to judge") {
      whatResultMeans = `Your recorded value is ${valWithUnit}, but no reference range was printed on the report so status is unable to judge [${f.factId}].`;
    } else if (f.analysisStatus === "Low") {
      whatResultMeans = g
        ? `Your value (${valWithUnit}) is below the reference range (${f.activeRange}) [${f.factId}]. ${g.lowMeaningEn} ${tags}`
        : `Your value (${valWithUnit}) is below the printed reference range (${f.activeRange}) [${f.factId}].`;
    } else if (f.analysisStatus === "High") {
      whatResultMeans = g
        ? `Your value (${valWithUnit}) is above the reference range (${f.activeRange}) [${f.factId}]. ${g.highMeaningEn} ${tags}`
        : `Your value (${valWithUnit}) is above the printed reference range (${f.activeRange}) [${f.factId}].`;
    } else {
      whatResultMeans = g
        ? `Your value is ${valWithUnit} [${f.factId}]. ${g.normalMeaningEn} ${tags}`
        : `Your value (${valWithUnit}) is within the printed reference range (${f.activeRange}) [${f.factId}].`;
    }

    const precautions = g
      ? `${g.precautionsEn} ${tags}`
      : `Bring the original lab report when you meet your doctor or ANM [${f.factId}].`;

    let whenToSeeDoctor = g
      ? `${g.whenToSeeDoctorEn} ${tags}`
      : `Speak with a qualified doctor if you have any symptoms or questions about this reading [${f.factId}].`;

    if (f.isRedFlag) {
      whenToSeeDoctor = `See a doctor soon: ${f.redFlagReason || whenToSeeDoctor} ${tags}`;
    }

    const questionsForDoctor = g?.doctorQuestionsEn?.length
      ? g.doctorQuestionsEn
      : [`What does this ${f.name} reading mean alongside my symptoms?`];

    return {
      factId: f.factId,
      guidelineId: f.guidelineId || null,
      whatItMeasures,
      whatResultMeans,
      precautions,
      whenToSeeDoctor,
      questionsForDoctor,
    };
  });

  return {
    overallSummary,
    findings: draftedFindings,
  };
}

/**
 * Drafting Agent: uses Gemini when enabled, or falls back to deterministic bilingual templates.
 */
export async function runDraftingAgent({
  findings,
  language = "en",
  demoMode = false,
  forceFallback = false,
  safetyFeedback = null,
}) {
  const started = Date.now();

  if (!demoMode && !forceFallback && isGeminiConfigured()) {
    try {
      const draft = await draftExplanationWithGemini({ language, findings, safetyFeedback });
      const guidelineMap = new Map(findings.map((f) => [f.factId, f.guidelineId || null]));
      const normalizedFindings = (draft.findings || []).map((item) => ({
        ...item,
        guidelineId: guidelineMap.get(item.factId) || null,
      }));
      return {
        ok: true,
        draft: {
          overallSummary: draft.overallSummary || "",
          findings: normalizedFindings,
        },
        usedRealAi: true,
        fallbackUsed: false,
        durationMs: Date.now() - started,
        detail: `Drafted ${language.toUpperCase()} explanations via Gemini.`,
      };
    } catch (err) {
      const template = buildTemplateDraft(findings, language);
      return {
        ok: true,
        draft: template,
        usedRealAi: false,
        fallbackUsed: true,
        durationMs: Date.now() - started,
        detail: `Gemini drafting unavailable (${err?.message || "error"}); used bilingual template fallback.`,
      };
    }
  }

  const template = buildTemplateDraft(findings, language);
  return {
    ok: true,
    draft: template,
    usedRealAi: false,
    fallbackUsed: true,
    durationMs: Date.now() - started,
    detail: `Drafted ${language.toUpperCase()} explanations via rule-based bilingual templates.`,
  };
}
