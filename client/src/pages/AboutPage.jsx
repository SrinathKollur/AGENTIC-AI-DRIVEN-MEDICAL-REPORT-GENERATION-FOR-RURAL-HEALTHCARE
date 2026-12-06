import { useEffect, useState } from "react";
import { Server, Shield, Cpu, Database, Lock, GitBranch } from "lucide-react";
import { useLanguage } from "../i18n/LanguageContext";
import { CapabilityBadge } from "../components/StatusBadge";

const CAPABILITY_ROWS = [
  { feature: "PDF Text Extraction (pdfjs-dist)", type: "RULE-BASED", detail: "Real client + server PDF parsing without AI." },
  { feature: "Image / Scan OCR", type: "REAL AI (Gemini)", detail: "Gemini multimodal vision via GEMINI_MODEL env; Demo Mode uses bundled sample data." },
  { feature: "Structured Lab Extraction", type: "REAL AI (Gemini)", detail: "JSON-schema constrained extraction with deterministic pipe/colon regex fallback." },
  { feature: "Guideline Retrieval (G-001 to G-018)", type: "RULE-BASED", detail: "Local versioned JSON store; returns 'no local reference found' on miss." },
  { feature: "Range Check & Red-Flag Rules", type: "RULE-BASED", detail: "100% deterministic numeric comparison; placeholder thresholds marked for clinician approval." },
  { feature: "Plain-Language Drafting (EN/HI)", type: "REAL AI (Gemini)", detail: "Separated patient facts & guidelines with bilingual template fallback." },
  { feature: "Safety Verification & Retry Gate", type: "RULE-BASED", detail: "Zod schema, citations [F-xxx]/[G-xxx], diagnosis/Rx blocklist, contradiction check." },
  { feature: "Bilingual PDF Export (jsPDF)", type: "RULE-BASED", detail: "Embedded NotoSansDevanagari TTF for Hindi + Helvetica for English/citations." },
  { feature: "Anonymized Persistence", type: "RULE-BASED", detail: "MongoDB Atlas with 7-day TTL index; runs in degraded stateless mode if DB unavailable." },
  { feature: "FHIR-like JSON Export & Samples", type: "SIMULATED/DEMO", detail: "Generic FHIR R4-shaped Bundle (NOT ABDM-conformant) & watermarked synthetic reports." },
];

const DECISION_MATRIX = [
  { approach: "Approach D: Multi-Agent + Clinician Review (Proposed)", safety: 5, grounding: 5, offline: 3, multilingual: 5, cost: 2, adaptability: 5, total: "4.40" },
  { approach: "Approach C: RAG Pipeline", safety: 3, grounding: 4, offline: 3, multilingual: 4, cost: 3, adaptability: 4, total: "3.50" },
  { approach: "Approach A: Template / Rule-Based", safety: 4, grounding: 3, offline: 5, multilingual: 1, cost: 5, adaptability: 1, total: "3.15" },
  { approach: "Approach B: Single-Pass LLM", safety: 2, grounding: 2, offline: 2, multilingual: 4, cost: 3, adaptability: 3, total: "2.55" },
];

export function AboutPage() {
  const { t } = useLanguage();
  const [health, setHealth] = useState(null);
  const [healthErr, setHealthErr] = useState("");

  useEffect(() => {
    const apiBase = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
    fetch(`${apiBase}/api/health`)
      .then((r) => r.json())
      .then((d) => setHealth(d))
      .catch(() => setHealthErr("Backend unreachable (Offline Demo Mode still works locally)."));
  }, []);

  return (
    <div className="space-y-8">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-2">
        <h1 className="text-2xl font-bold text-slate-900">{t.aboutTitle}</h1>
        <p className="text-sm text-slate-600">
          VGU Jaipur B.Tech CSE TDP Project — Mohit Silhare, Abhishek Mishra, Srinath Kollur, Aslam Ansari, Ishita Chugh · Guide: Mr. Shubham Sharma.
        </p>
      </div>

      {/* Live Backend Diagnostics */}
      <section className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-3">
        <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
          <Server className="h-5 w-5 text-teal-700" aria-hidden="true" />
          <span>Live System Runtime Status</span>
        </h2>
        {health ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <div className="text-xs text-slate-500">Backend API</div>
              <div className="font-bold text-emerald-700">Online (Stateless Express)</div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <div className="text-xs text-slate-500">Gemini API Status</div>
              <div className="font-bold text-slate-900">
                {health.geminiConfigured ? "Configured (Env Model)" : "Not Configured → Rule-Based Fallback Active"}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <div className="text-xs text-slate-500">MongoDB Atlas (7d TTL)</div>
              <div className="font-bold text-slate-900">
                {health.database?.connected ? "Connected" : `Degraded Mode (${health.database?.mode || "stateless"})`}
              </div>
            </div>
          </div>
        ) : (
          <p className="text-sm text-amber-800">{healthErr || "Checking backend status..."}</p>
        )}
      </section>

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
                <th className="py-2">Honest Implementation Detail</th>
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
          <span>Design Decision Matrix (From Project Report — Team Judgement Only)</span>
        </h2>
        <p className="text-xs text-slate-600">
          Weights: Clinical safety 25%, Factual grounding 20%, Offline/edge 15%, Multilingual 15%, Adaptability 15%, Cost 10%. Scores are team design judgements (1–5), NOT experimental clinical measurements.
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

      {/* Privacy & Honest Deviations */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
          <h3 className="font-bold text-slate-900 flex items-center gap-2">
            <Lock className="h-4 w-4 text-teal-700" aria-hidden="true" />
            <span>Privacy & DPDP Act 2023 Awareness</span>
          </h3>
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
            No raw uploaded PDFs or images are persisted to disk or database. When MongoDB Atlas is connected, only anonymized structured test summaries are stored with an automatic 7-day TTL expiry. Note: when online with Gemini API enabled, extracted report text/images are sent to Google Gemini (cloud) — unlike the paper's future on-device edge SLM goal. DPDP awareness is implemented via consent and data minimization, not claimed as legal certification.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
          <h3 className="font-bold text-slate-900 flex items-center gap-2">
            <Shield className="h-4 w-4 text-amber-700" aria-hidden="true" />
            <span>Honest Scope & Deviations from Paper</span>
          </h3>
          <ul className="list-disc pl-5 text-xs sm:text-sm text-slate-700 space-y-1">
            <li>Input pivoted from clinician voice encounters to uploaded lab reports for safe patient-facing explanation.</li>
            <li>Mandatory clinician sign-off replaced by mandatory user consent, disclaimer, and doctor-handoff summary (+ optional Reviewed-By note).</li>
            <li>Voice ASR is out of scope; browser-dependent Web Speech TTS read-aloud is provided.</li>
            <li>FHIR-like JSON export is structural only and NOT ABDM-conformant.</li>
          </ul>
        </div>
      </section>
    </div>
  );
}
