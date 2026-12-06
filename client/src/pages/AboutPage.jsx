import { Shield, Cpu, Lock, GitBranch } from "lucide-react";
import { useLanguage } from "../i18n/LanguageContext";
import { CapabilityBadge } from "../components/StatusBadge";

const CAPABILITY_ROWS = [
  { feature: "PDF Text Extraction (pdfjs-dist)", type: "RULE-BASED", detail: "Client + server PDF parsing without AI." },
  { feature: "Image / Scan OCR", type: "REAL AI (Gemini)", detail: "Gemini multimodal vision; Offline Demo Mode uses bundled sample data." },
  { feature: "Structured Lab Extraction", type: "REAL AI (Gemini)", detail: "JSON-schema constrained extraction with deterministic pipe/colon regex fallback." },
  { feature: "Guideline Retrieval (G-001 to G-018)", type: "RULE-BASED", detail: "Local versioned JSON store; returns 'no local reference found' on miss." },
  { feature: "Range Check & Red-Flag Rules", type: "RULE-BASED", detail: "Deterministic numeric comparison against printed report ranges." },
  { feature: "Multilingual Drafting (12 Indian Languages)", type: "REAL AI (Gemini)", detail: "Separated patient facts & guidelines with multilingual template fallback." },
  { feature: "Safety Verification & Retry Gate", type: "RULE-BASED", detail: "Zod schema, citations [F-xxx]/[G-xxx], diagnosis/Rx blocklist, contradiction check." },
  { feature: "Multilingual PDF Export (jsPDF)", type: "RULE-BASED", detail: "Embedded NotoSansDevanagari TTF + browser font shaping for regional Indian scripts." },
  { feature: "FHIR-like JSON Export & Samples", type: "SIMULATED/DEMO", detail: "Generic FHIR R4-shaped Bundle (NOT ABDM-conformant) & synthetic reports." },
];

const DECISION_MATRIX = [
  { approach: "Approach D: Multi-Agent + Clinician Review (Proposed)", safety: 5, grounding: 5, offline: 3, multilingual: 5, cost: 2, adaptability: 5, total: "4.40" },
  { approach: "Approach C: RAG Pipeline", safety: 3, grounding: 4, offline: 3, multilingual: 4, cost: 3, adaptability: 4, total: "3.50" },
  { approach: "Approach A: Template / Rule-Based", safety: 4, grounding: 3, offline: 5, multilingual: 1, cost: 5, adaptability: 1, total: "3.15" },
  { approach: "Approach B: Single-Pass LLM", safety: 2, grounding: 2, offline: 2, multilingual: 4, cost: 3, adaptability: 3, total: "2.55" },
];

export function AboutPage() {
  const { t } = useLanguage();

  return (
    <div className="space-y-8">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-2">
        <h1 className="text-2xl font-bold text-slate-900">{t.aboutTitle}</h1>
        <p className="text-sm text-slate-600">
          Agentic AI-Driven Medical Report Generation for Rural Healthcare — 6-stage deterministic workflow with source traceability and safety verification.
        </p>
      </div>

      {/* Capability Matrix */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
          <Cpu className="h-5 w-5 text-teal-700" aria-hidden="true" />
          <span>Capability Matrix (Real vs. Rule-Based vs. Simulated)</span>
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-600">
                <th className="py-2 pr-4">Module</th>
                <th className="py-2 pr-4">Type</th>
                <th className="py-2">Implementation Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {CAPABILITY_ROWS.map((r) => (
                <tr key={r.feature}>
                  <td className="py-2.5 pr-4 font-semibold text-slate-900">{r.feature}</td>
                  <td className="py-2.5 pr-4">
                    <CapabilityBadge label={r.type} />
                  </td>
                  <td className="py-2.5 text-slate-700">{r.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Decision Matrix from Paper */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-3">
        <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
          <GitBranch className="h-5 w-5 text-teal-700" aria-hidden="true" />
          <span>Design Decision Matrix (Team Judgement Only)</span>
        </h2>
        <p className="text-xs text-slate-600">
          Weights: Clinical safety 25%, Factual grounding 20%, Offline/edge 15%, Multilingual 15%, Adaptability 15%, Cost 10%. Scores are team design judgements (1–5), not experimental clinical measurements.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-600">
                <th className="py-2 pr-3">Design Alternative</th>
                <th className="py-2 px-2">Safety</th>
                <th className="py-2 px-2">Grounding</th>
                <th className="py-2 px-2">Offline</th>
                <th className="py-2 px-2">Multilingual</th>
                <th className="py-2 px-2">Cost</th>
                <th className="py-2 px-2">Adapt.</th>
                <th className="py-2 pl-3">Weighted Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {DECISION_MATRIX.map((row, i) => (
                <tr key={row.approach} className={i === 0 ? "bg-teal-50/70 font-semibold" : ""}>
                  <td className="py-2 pr-3">{row.approach}</td>
                  <td className="py-2 px-2">{row.safety}</td>
                  <td className="py-2 px-2">{row.grounding}</td>
                  <td className="py-2 px-2">{row.offline}</td>
                  <td className="py-2 px-2">{row.multilingual}</td>
                  <td className="py-2 px-2">{row.cost}</td>
                  <td className="py-2 px-2">{row.adaptability}</td>
                  <td className="py-2 pl-3 font-bold text-teal-900">{row.total} / 5.00</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Privacy & Scope */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
          <h3 className="font-bold text-slate-900 flex items-center gap-2">
            <Lock className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <span>Privacy & DPDP Act 2023 Awareness</span>
          </h3>
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
            Uploaded reports are processed in memory without storing raw files on disk. When online with Gemini API enabled, extracted report text/images are processed via Google Gemini (cloud). DPDP awareness is addressed through explicit user consent and data minimization.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
          <h3 className="font-bold text-slate-900 flex items-center gap-2">
            <Shield className="h-4 w-4 text-amber-700" aria-hidden="true" />
            <span>Safety & Scope Boundaries</span>
          </h3>
          <ul className="list-disc pl-5 text-xs sm:text-sm text-slate-700 space-y-1">
            <li>Assists patient understanding with source-tagged educational summaries; never diagnoses or prescribes.</li>
            <li>Patient-facing consent + doctor-handoff card + optional clinician review note.</li>
            <li>Browser text-to-speech read-aloud depends on device regional voice packs.</li>
            <li>FHIR-like JSON export is structural only and not ABDM-conformant.</li>
          </ul>
        </div>
      </section>
    </div>
  );
}
