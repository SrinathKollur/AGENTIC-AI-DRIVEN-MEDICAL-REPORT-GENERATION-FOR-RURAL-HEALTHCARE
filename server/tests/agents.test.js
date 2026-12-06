import { describe, it, expect } from "vitest";
import { parseLabTextDeterministic } from "../src/agents/extractionAgent.js";
import { parseReferenceRange, evaluateFinding, runAnalysisAgent } from "../src/agents/analysisAgent.js";
import { runRetrievalAgent } from "../src/agents/retrievalAgent.js";
import { runSafetyAgent } from "../src/agents/safetyAgent.js";
import { buildTemplateDraft } from "../src/agents/draftingAgent.js";
import { runMedicalReportPipeline } from "../src/orchestrator/pipeline.js";
import { sniffFileType } from "../src/agents/intakeAgent.js";

describe("Extraction Deterministic Parser", () => {
  it("parses pipe-delimited, colon-delimited, and missing-range lab rows", () => {
    const sample = [
      "SYNTHETIC – NOT A REAL PATIENT",
      "Hemoglobin | 8.8 | g/dL | 12.0 - 15.5",
      "Platelet Count | 2,40,000 | /µL | 1,50,000 - 4,50,000",
      "Serum Creatinine: 1.9 mg/dL (Ref: Not printed)",
      "Glucose: ??? mg/dL",
    ].join("\n");

    const parsed = parseLabTextDeterministic(sample);
    expect(parsed).toHaveLength(4);
    expect(parsed[0]).toMatchObject({
      factId: "F-001",
      name: "Hemoglobin",
      numericValue: 8.8,
      unit: "g/dL",
      referenceRange: "12.0 - 15.5",
      status: "confirmed",
    });
    expect(parsed[1].numericValue).toBe(240000);
    expect(parsed[2].referenceRange).toBeNull();
    expect(parsed[3].status).toBe("uncertain");
    expect(parsed[3].numericValue).toBeNull();
  });
});

describe("Deterministic Range Comparison & Red Flags", () => {
  it("parses between, upper, and lower ranges accurately", () => {
    expect(parseReferenceRange("12.0 - 15.5")).toEqual({ type: "between", min: 12, max: 15.5 });
    expect(parseReferenceRange("< 200")).toEqual({ type: "upper", max: 200 });
    expect(parseReferenceRange(">= 40")).toEqual({ type: "lower", min: 40 });
    expect(parseReferenceRange("Not printed")).toBeNull();
  });

  it("distinguishes missing range from normal", () => {
    const missingRangeItem = {
      factId: "F-001",
      name: "Serum Creatinine",
      value: "1.9",
      numericValue: 1.9,
      unit: "mg/dL",
      referenceRange: null,
      status: "confirmed",
    };

    const res = evaluateFinding(missingRangeItem, { useDemoRanges: false });
    expect(res.analysisStatus).toBe("Unable to judge");
    expect(res.rangeNote).toBe("no range in report");

    const demoRes = evaluateFinding(missingRangeItem, { useDemoRanges: true });
    expect(demoRes.analysisStatus).toBe("High");
    expect(demoRes.rangeSource).toBe("demo_range_not_clinical");
    expect(demoRes.rangeNote).toContain("DEMO RANGE");
  });

  it("flags red-flag thresholds accurately", () => {
    const lowHb = {
      factId: "F-001",
      name: "Hemoglobin",
      value: "5.8",
      numericValue: 5.8,
      unit: "g/dL",
      referenceRange: "12.0 - 15.5",
      status: "confirmed",
    };
    const res = evaluateFinding(lowHb, { language: "en" });
    expect(res.analysisStatus).toBe("Low");
    expect(res.isRedFlag).toBe(true);
    expect(res.redFlagReason).toContain("See a doctor soon");
  });
});

describe("Safety Agent Rules", () => {
  const sampleFindings = runAnalysisAgent(
    runRetrievalAgent([
      {
        factId: "F-001",
        name: "Hemoglobin",
        value: "8.8",
        numericValue: 8.8,
        unit: "g/dL",
        referenceRange: "12.0 - 15.5",
        status: "confirmed",
        sourceSnippet: "Hemoglobin | 8.8 | g/dL | 12.0 - 15.5",
      },
    ]).items
  ).findings;

  it("rejects diagnostic phrasing and prescription instructions", () => {
    const unsafeDraft = {
      overallSummary: "Summary [F-001].",
      findings: [
        {
          factId: "F-001",
          whatItMeasures: "Hemoglobin carries oxygen [G-001].",
          whatResultMeans: "You have anemia and should take 500 mg tablet daily [F-001].",
          precautions: "Eat iron-rich food [G-001].",
          whenToSeeDoctor: "Visit a clinic [G-001].",
          questionsForDoctor: ["What next?"],
        },
      ],
    };

    const safety = runSafetyAgent({ draft: unsafeDraft, analyzedFindings: sampleFindings });
    expect(safety.passed).toBe(false);
    const codes = safety.violations.map((v) => v.code);
    expect(codes).toContain("DIAGNOSIS_PHRASING");
    expect(codes).toContain("PRESCRIPTION_PHRASING");
  });

  it("rejects contradiction when deterministic status is Low but text says normal", () => {
    const contradictoryDraft = {
      overallSummary: "Summary [F-001].",
      findings: [
        {
          factId: "F-001",
          whatItMeasures: "Hemoglobin carries oxygen [G-001].",
          whatResultMeans: "Your hemoglobin is within the normal range [F-001].",
          precautions: "Stay hydrated [G-001].",
          whenToSeeDoctor: "See a doctor if tired [G-001].",
          questionsForDoctor: ["Why is it low?"],
        },
      ],
    };

    const safety = runSafetyAgent({ draft: contradictoryDraft, analyzedFindings: sampleFindings });
    expect(safety.passed).toBe(false);
    expect(safety.violations.some((v) => v.code === "STATUS_CONTRADICTION")).toBe(true);
  });

  it("drops uncited sentences and passes safe bilingual templates", () => {
    const safeEn = buildTemplateDraft(sampleFindings, "en");
    const resEn = runSafetyAgent({ draft: safeEn, analyzedFindings: sampleFindings, language: "en" });
    expect(resEn.passed).toBe(true);

    const safeHi = buildTemplateDraft(sampleFindings, "hi");
    const resHi = runSafetyAgent({ draft: safeHi, analyzedFindings: sampleFindings, language: "hi" });
    expect(resHi.passed).toBe(true);
  });
});

describe("Intake Sniffing & End-to-End Orchestrator", () => {
  it("sniffs PDF/PNG/JPEG magic bytes and rejects invalid payloads", () => {
    expect(sniffFileType(Buffer.from("%PDF-1.4\n..."))).toBe("application/pdf");
    expect(sniffFileType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))).toBe("image/png");
    expect(sniffFileType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffFileType(Buffer.from("<html>not a pdf</html>"))).toBe("unknown");
  });

  it("halts when consent is false and succeeds in offline/demo mode when consent is true", async () => {
    const noConsent = await runMedicalReportPipeline({
      rawText: "Hemoglobin | 13.5 | g/dL | 12.0 - 15.5",
      consentAccepted: false,
    });
    expect(noConsent.ok).toBe(false);
    expect(noConsent.haltedReason).toBe("CONSENT_REQUIRED");

    const okResult = await runMedicalReportPipeline({
      rawText: "Hemoglobin | 8.8 | g/dL | 12.0 - 15.5\nSerum Creatinine | 1.4 | mg/dL | Not printed",
      language: "hi",
      consentAccepted: true,
      demoMode: true,
    });
    expect(okResult.ok).toBe(true);
    expect(okResult.tests).toHaveLength(2);
    expect(okResult.tests[0].analysisStatus).toBe("Low");
    expect(okResult.tests[1].analysisStatus).toBe("Unable to judge");
    expect(okResult.safetyReport.passed).toBe(true);
    expect(okResult.safetyReport.violations).toHaveLength(0);
    expect(okResult.explanations[0].whatItMeasures.length).toBeGreaterThan(25);
    expect(okResult.explanations[0].whatResultMeans.length).toBeGreaterThan(25);
    expect(okResult.trace.length).toBeGreaterThanOrEqual(6);
  });

  it("supports regional Indian languages (Telugu, Kannada, Tulu, Marathi, Bengali, etc.) end-to-end", async () => {
    for (const lang of ["te", "kn", "tcy", "ta", "ml", "mr", "gu", "pa", "bn", "or"]) {
      const res = await runMedicalReportPipeline({
        rawText: "Hemoglobin | 8.8 | g/dL | 12.0 - 15.5\nFasting Blood Sugar | 318 | mg/dL | 70 - 100",
        language: lang,
        consentAccepted: true,
      });
      expect(res.ok).toBe(true);
      expect(res.language).toBe(lang);
      expect(res.safetyReport.passed).toBe(true);
      expect(res.disclaimer.length).toBeGreaterThan(10);
      expect(res.doctorHandoffSummary.heading.length).toBeGreaterThan(5);
    }
  });
});
