import { GoogleGenAI } from "@google/genai";
import { env } from "../config/env.js";
import { getLanguageMeta, LANG_PHRASES } from "../config/languages.js";

/**
 * Checks whether both GEMINI_API_KEY and GEMINI_MODEL are configured in env.
 * Never falls back to a hardcoded model string.
 */
export function isGeminiConfigured() {
  return Boolean(env.geminiApiKey && env.geminiModel);
}

function createClient() {
  if (!isGeminiConfigured()) {
    throw new Error("Gemini API is not configured (GEMINI_API_KEY or GEMINI_MODEL missing).");
  }
  return new GoogleGenAI({ apiKey: env.geminiApiKey });
}

const EXTRACTION_JSON_SCHEMA = {
  type: "object",
  properties: {
    rawReadableSummary: { type: "string" },
    tests: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          value: { type: "string" },
          numericValue: { type: ["number", "null"] },
          unit: { type: "string" },
          referenceRange: { type: ["string", "null"] },
          status: { type: "string", enum: ["confirmed", "uncertain", "not_mentioned"] },
          sourceSnippet: { type: "string" },
        },
        required: ["name", "value", "numericValue", "unit", "referenceRange", "status", "sourceSnippet"],
      },
    },
  },
  required: ["rawReadableSummary", "tests"],
};

const DRAFT_JSON_SCHEMA = {
  type: "object",
  properties: {
    overallSummary: { type: "string" },
    findings: {
      type: "array",
      items: {
        type: "object",
        properties: {
          factId: { type: "string" },
          whatItMeasures: { type: "string" },
          whatResultMeans: { type: "string" },
          precautions: { type: "string" },
          whenToSeeDoctor: { type: "string" },
          questionsForDoctor: {
            type: "array",
            items: { type: "string" },
          },
        },
        required: [
          "factId",
          "whatItMeasures",
          "whatResultMeans",
          "precautions",
          "whenToSeeDoctor",
          "questionsForDoctor",
        ],
      },
    },
  },
  required: ["overallSummary", "findings"],
};

/**
 * Extracts raw text and structured lab rows from an uploaded report image using Gemini Vision.
 */
export async function extractFromImageWithGemini(buffer, mimeType) {
  const ai = createClient();
  const base64Data = buffer.toString("base64");

  const response = await ai.models.generateContent({
    model: env.geminiModel,
    contents: [
      {
        role: "user",
        parts: [
          {
            inlineData: {
              data: base64Data,
              mimeType,
            },
          },
          {
            text: [
              "You are a medical lab report intake & extraction parser.",
              "Extract ONLY the lab tests actually printed in this image.",
              "RULES:",
              "1. Do NOT invent or infer missing values, units, or reference ranges.",
              "2. If a reference range is not printed in the image, set referenceRange to null.",
              "3. Copy the exact line or phrase into sourceSnippet.",
              "4. Ignore patient names, phone numbers, or hospital IDs; put a brief anonymized readable summary in rawReadableSummary.",
              "5. If a value is smudged or unreadable, set status to 'uncertain' and numericValue to null.",
            ].join("\n"),
          },
        ],
      },
    ],
    config: {
      temperature: 0.1,
      responseMimeType: "application/json",
      responseJsonSchema: EXTRACTION_JSON_SCHEMA,
    },
  });

  return JSON.parse(response.text);
}

/**
 * Extracts structured lab rows from extracted report text using Gemini JSON-schema mode.
 */
export async function extractFromTextWithGemini(rawText) {
  const ai = createClient();

  const response = await ai.models.generateContent({
    model: env.geminiModel,
    contents: [
      {
        role: "user",
        parts: [
          {
            text: [
              "Extract ONLY the laboratory test results explicitly printed in the text below.",
              "STRICT RULES:",
              "- Never guess or fill in missing values, units, or reference ranges.",
              "- referenceRange MUST be null if no reference range is printed for that test.",
              "- status must be 'confirmed' for clear printed numeric/string values, 'uncertain' for garbled/ambiguous entries, or 'not_mentioned' if a test is named with no result.",
              "- Include the exact printed line in sourceSnippet.",
              "",
              "REPORT_TEXT:",
              rawText.slice(0, 12000),
            ].join("\n"),
          },
        ],
      },
    ],
    config: {
      temperature: 0.1,
      responseMimeType: "application/json",
      responseJsonSchema: EXTRACTION_JSON_SCHEMA,
    },
  });

  return JSON.parse(response.text);
}

/**
 * Drafts patient-friendly bilingual explanations keeping patient facts and guidelines separated.
 */
export async function draftExplanationWithGemini({ language, findings, safetyFeedback = null }) {
  const ai = createClient();
  const langMeta = getLanguageMeta(language);
  const langLabel = langMeta.geminiName;
  const urgentHint = (LANG_PHRASES[language] || LANG_PHRASES.en).redFlagPrefix;

  const patientFacts = findings.map((f) => ({
    factId: f.factId,
    testName: f.name,
    value: f.value,
    unit: f.unit || "not printed",
    printedReferenceRange: f.referenceRange || "no range in report",
    deterministicAnalysisStatus: f.analysisStatus,
    isRedFlag: f.isRedFlag,
    redFlagNote: f.redFlagReason || null,
    inputConfidenceStatus: f.status,
  }));

  const guidelineSnippets = findings.map((f) => ({
    factId: f.factId,
    guidelineId: f.guideline?.id || "NONE",
    guidelineTitle: f.guideline ? (language === "hi" ? f.guideline.titleHi : f.guideline.titleEn) : "no local reference found",
    educationalSummary: f.guideline ? (language === "hi" ? f.guideline.summaryHi : f.guideline.summaryEn) : null,
    precautionReference: f.guideline ? (language === "hi" ? f.guideline.precautionsHi : f.guideline.precautionsEn) : null,
    whenToSeeDoctorReference: f.guideline ? (language === "hi" ? f.guideline.whenToSeeDoctorHi : f.guideline.whenToSeeDoctorEn) : null,
  }));

  const prompt = [
    `Write a patient-friendly educational explanation in ${langLabel}.`,
    "CRITICAL SAFETY & TRACEABILITY RULES:",
    "1. NEVER diagnose a disease (never say 'you have...', 'you are suffering from...', 'diagnosed with', or Hindi equivalents like 'आपको ... रोग है').",
    "2. NEVER prescribe medicines, dosages, or tell the user to start/stop any medicine.",
    "3. Keep patient facts and guideline education strictly grounded. Every single sentence in whatItMeasures, whatResultMeans, precautions, and whenToSeeDoctor MUST end with [F-xxx] and/or [G-xxx] citing the matching factId / guidelineId.",
    "4. Respect deterministicAnalysisStatus EXACTLY. If status is High, do NOT say it is normal. If status is 'Unable to judge', clearly say there is no printed range to judge or the value is unclear.",
    "5. If isRedFlag is true, include '" + urgentHint + "' (or 'See a doctor soon') in whenToSeeDoctor.",
    "6. Keep explanations concise (1–2 sentences per field).",
    safetyFeedback ? `\nPREVIOUS DRAFT FAILED SAFETY CHECK—FIX THESE ISSUES:\n${safetyFeedback}\n` : "",
    "=== PATIENT_FACTS (Do not confuse with general guidelines) ===",
    JSON.stringify(patientFacts, null, 2),
    "",
    "=== LOCAL_GUIDELINE_SNIPPETS (General educational text only) ===",
    JSON.stringify(guidelineSnippets, null, 2),
  ].join("\n");

  const response = await ai.models.generateContent({
    model: env.geminiModel,
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    config: {
      temperature: 0.2,
      responseMimeType: "application/json",
      responseJsonSchema: DRAFT_JSON_SCHEMA,
    },
  });

  return JSON.parse(response.text);
}
