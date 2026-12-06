import { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import {
  AlertTriangle,
  Volume2,
  Square,
  Download,
  FileJson,
  ChevronDown,
  ChevronUp,
  Stethoscope,
  ShieldCheck,
  FileSearch,
  BookOpen,
  RotateCcw,
  RefreshCw,
  CheckCircle,
} from "lucide-react";
import { useLanguage } from "../i18n/LanguageContext";
import { useReport } from "../context/ReportContext";
import { StatusBadge, CapabilityBadge } from "../components/StatusBadge";
import { exportReportToPdf } from "../utils/pdfExport";
import { runOfflineDemoPipeline } from "../utils/offlinePipeline";

export function ResultsPage() {
  const { language, t } = useLanguage();
  const { currentReport, setCurrentReport, lastRequestInput } = useReport();
  const navigate = useNavigate();

  const [isSpeaking, setIsSpeaking] = useState(false);
  const [traceOpen, setTraceOpen] = useState(true);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState("");
  const [clinicianName, setClinicianName] = useState(currentReport?.reviewedBy?.clinicianName || "");
  const [reviewNotes, setReviewNotes] = useState(currentReport?.reviewedBy?.notes || "");
  const [reviewSavedMsg, setReviewSavedMsg] = useState("");
  const [switchingLang, setSwitchingLang] = useState(false);

  useEffect(() => {
    return () => {
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    };
  }, []);

  if (!currentReport) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-4">
        <p className="text-slate-700 font-medium">No analyzed report loaded yet.</p>
        <Link
          to="/"
          className="inline-flex items-center gap-2 rounded-xl bg-teal-700 text-white px-5 py-2.5 text-sm font-semibold"
        >
          Go to Upload Page
        </Link>
      </div>
    );
  }

  const languageMismatch = currentReport.language !== language && Boolean(lastRequestInput);

  const handleRegenerateInCurrentLanguage = async () => {
    if (!lastRequestInput) return;
    setSwitchingLang(true);
    try {
      if (lastRequestInput.demoMode) {
        const res = runOfflineDemoPipeline({
          rawText: lastRequestInput.rawText || lastRequestInput.clientExtractedText,
          language,
          consentAccepted: true,
          useDemoRanges: lastRequestInput.useDemoRanges,
        });
        if (res.ok) setCurrentReport(res);
      } else {
        const apiBase = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
        const formData = new FormData();
        if (lastRequestInput.file) formData.append("file", lastRequestInput.file);
        if (lastRequestInput.rawText) formData.append("rawText", lastRequestInput.rawText);
        if (lastRequestInput.clientExtractedText) {
          formData.append("clientExtractedText", lastRequestInput.clientExtractedText);
        }
        formData.append("language", language);
        formData.append("consentAccepted", "true");
        formData.append("demoMode", String(Boolean(lastRequestInput.demoMode)));
        formData.append("useDemoRanges", String(Boolean(lastRequestInput.useDemoRanges)));
        formData.append("forceAiFailure", String(Boolean(lastRequestInput.forceAiFailure)));

        const resp = await fetch(`${apiBase}/api/reports/analyze`, { method: "POST", body: formData });
        const data = await resp.json();
        if (resp.ok && data.ok) setCurrentReport(data);
      }
    } finally {
      setSwitchingLang(false);
    }
  };

  const handleReadAloud = () => {
    if (!("speechSynthesis" in window)) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }

    const parts = [
      currentReport.disclaimer,
      currentReport.doctorHandoffSummary?.note,
      currentReport.overallSummary,
      ...(currentReport.tests || []).map((test) => {
        const exp = (currentReport.explanations || []).find((e) => e.factId === test.factId);
        return `${test.name}, ${test.value} ${test.unit}, ${test.analysisStatus}. ${exp?.whatResultMeans || ""}`;
      }),
    ].filter(Boolean);

    const utterance = new SpeechSynthesisUtterance(parts.join(". ").replace(/\[[FG]-\d+\]/g, ""));
    utterance.lang = currentReport.language === "hi" ? "hi-IN" : "en-IN";
    utterance.rate = 0.95;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);

    window.speechSynthesis.cancel();
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const handleDownloadPdf = async () => {
    setPdfBusy(true);
    setPdfError("");
    try {
      await exportReportToPdf(currentReport);
    } catch (err) {
      setPdfError(err?.message || "Failed to generate PDF.");
    } finally {
      setPdfBusy(false);
    }
  };

  const handleDownloadFhir = () => {
    const blob = new Blob([JSON.stringify(currentReport.fhirLikeBundle, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${currentReport.reportId}-fhir-like-demo.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveReview = async (e) => {
    e.preventDefault();
    setReviewSavedMsg("");
    const updatedReview = {
      clinicianName: clinicianName.trim(),
      notes: reviewNotes.trim(),
      reviewedAt: new Date().toISOString(),
    };

    try {
      if (currentReport.inputMode !== "offline_demo") {
        const apiBase = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
        await fetch(`${apiBase}/api/reports/${currentReport.reportId}/review`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(updatedReview),
        });
      }
      setCurrentReport({ ...currentReport, reviewedBy: updatedReview });
      setReviewSavedMsg("Saved to session summary.");
    } catch {
      setCurrentReport({ ...currentReport, reviewedBy: updatedReview });
      setReviewSavedMsg("Saved locally (server unreachable).");
    }
  };

  const redFlagTests = (currentReport.tests || []).filter((item) => item.isRedFlag);
  const sanityWarnings = currentReport.safetyReport?.sanityWarnings || [];

  return (
    <div className="space-y-6">
      {/* Top Action & Meta Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-mono bg-slate-100 text-slate-700 px-2.5 py-1 rounded-md border border-slate-200">
              {currentReport.reportId}
            </span>
            {(currentReport.capabilitiesUsed || []).map((cap) => (
              <CapabilityBadge key={cap} label={cap} />
            ))}
            <span className="text-xs text-slate-500">
              DB: {currentReport.persistence?.saved ? "MongoDB Atlas (7d TTL)" : currentReport.persistence?.mode || "Stateless"}
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">{t.resultsTitle}</h1>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleReadAloud}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 border border-slate-300 px-3.5 py-2 text-sm font-semibold cursor-pointer"
          >
            {isSpeaking ? <Square className="h-4 w-4 text-rose-700" /> : <Volume2 className="h-4 w-4 text-teal-700" />}
            <span>{isSpeaking ? t.stopReading : t.readAloud}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={pdfBusy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white px-3.5 py-2 text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>{pdfBusy ? "Generating..." : t.downloadPdf}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadFhir}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 px-3.5 py-2 text-sm font-medium cursor-pointer"
          >
            <FileJson className="h-4 w-4 text-indigo-700" aria-hidden="true" />
            <span className="hidden sm:inline">{t.downloadFhir}</span>
            <span className="sm:hidden">FHIR-like JSON</span>
          </button>

          <button
            type="button"
            onClick={() => navigate("/")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white hover:bg-slate-100 text-teal-800 border border-teal-300 px-3.5 py-2 text-sm font-semibold cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>{t.newReport}</span>
          </button>
        </div>
      </div>

      {/* Browser TTS Notice & Optional PDF error */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 px-1">
        <span>{t.ttsNotice}</span>
        {pdfError && <span className="text-rose-700 font-semibold">{pdfError}</span>}
      </div>

      {/* Language Switch Regeneration Prompt */}
      {languageMismatch && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-indigo-50 border border-indigo-300 p-4 text-sm text-indigo-950">
          <span>
            {language === "hi"
              ? "आपने भाषा हिंदी में बदल दी है। क्या इस रिपोर्ट का सारांश हिंदी में तैयार करें?"
              : "You switched language to English. Regenerate this report summary in English?"}
          </span>
          <button
            type="button"
            onClick={handleRegenerateInCurrentLanguage}
            disabled={switchingLang}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white px-4 py-1.5 text-sm font-semibold cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${switchingLang ? "animate-spin" : ""}`} />
            <span>{switchingLang ? "Updating..." : language === "hi" ? "हिंदी में बदलें" : "Switch to English"}</span>
          </button>
        </div>
      )}

      {/* Red Flag Escalation Banner */}
      {redFlagTests.length > 0 && (
        <div role="alert" className="rounded-2xl bg-red-50 border-2 border-red-500 p-5 space-y-2 shadow-sm">
          <div className="flex items-center gap-2 text-red-900 font-bold text-base sm:text-lg">
            <AlertTriangle className="h-6 w-6 text-red-700 shrink-0" aria-hidden="true" />
            <span>{t.redFlagBannerTitle}</span>
          </div>
          <ul className="list-disc pl-6 text-sm text-red-950 space-y-1">
            {redFlagTests.map((rf) => (
              <li key={rf.factId}>
                <strong>
                  [{rf.factId}] {rf.name} ({rf.value} {rf.unit}):
                </strong>{" "}
                {rf.redFlagReason}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Safety Sanity Warnings (e.g. Adversarial negative/garbled/missing units) */}
      {sanityWarnings.length > 0 && (
        <div role="status" className="rounded-xl bg-amber-50 border border-amber-400 p-4 space-y-1.5 text-sm text-amber-950">
          <div className="font-bold flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-amber-700" aria-hidden="true" />
            <span>Safety Agent Input Sanity Alerts ({sanityWarnings.length})</span>
          </div>
          <ul className="list-disc pl-6 space-y-0.5 text-xs sm:text-sm">
            {sanityWarnings.map((w, i) => (
              <li key={i}>
                [{w.factId}] {w.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Doctor / ANM Handoff Summary Card */}
      <section className="bg-teal-50 border border-teal-300 rounded-2xl p-5 space-y-2">
        <div className="flex items-center gap-2 text-teal-950 font-bold text-base sm:text-lg">
          <Stethoscope className="h-5 w-5 text-teal-800" aria-hidden="true" />
          <span>{currentReport.doctorHandoffSummary?.heading || t.doctorHandoffTitle}</span>
        </div>
        <p className="text-sm sm:text-base font-medium text-teal-950">{currentReport.doctorHandoffSummary?.note}</p>
        <p className="text-sm text-slate-700">{currentReport.overallSummary}</p>
        <p className="text-xs text-slate-600 pt-1 border-t border-teal-200">{currentReport.disclaimer}</p>
      </section>

      {/* Per-Test Cards */}
      <section aria-label="Lab test breakdown" className="space-y-4">
        {(currentReport.tests || []).map((test) => {
          const exp = (currentReport.explanations || []).find((e) => e.factId === test.factId);
          return (
            <article
              key={test.factId}
              className={`bg-white rounded-2xl border p-5 sm:p-6 shadow-sm space-y-4 ${
                test.isRedFlag ? "border-red-400 ring-1 ring-red-200" : "border-slate-200"
              }`}
            >
              {/* Card Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold bg-teal-100 text-teal-900 px-2 py-0.5 rounded">
                      {test.factId}
                    </span>
                    <h2 className="text-lg font-bold text-slate-900">{test.name}</h2>
                  </div>
                  <div className="text-sm text-slate-600 mt-1 flex flex-wrap gap-x-4 gap-y-1">
                    <span>
                      Result:{" "}
                      <strong className="text-slate-900 text-base">
                        {test.value} {test.unit}
                      </strong>
                    </span>
                    <span>
                      {t.printedRange}:{" "}
                      <strong className="text-slate-800">
                        {test.activeRange ? test.activeRange : t.noRangePrinted}
                      </strong>
                      {test.rangeSource === "demo_range_not_clinical" && (
                        <span className="ml-1.5 text-xs bg-purple-100 text-purple-900 px-1.5 py-0.5 rounded font-semibold">
                          DEMO RANGE – not clinical
                        </span>
                      )}
                    </span>
                  </div>
                </div>

                <StatusBadge status={test.analysisStatus} isRedFlag={test.isRedFlag} />
              </div>

              {/* Plain-Language Explanation */}
              {exp && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm sm:text-base">
                  <div className="space-y-1">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">{t.whatItMeasures}</h3>
                    <p className="text-slate-800">{exp.whatItMeasures}</p>
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">{t.whatResultMeans}</h3>
                    <p className="text-slate-900 font-medium">{exp.whatResultMeans}</p>
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">{t.precautions}</h3>
                    <p className="text-slate-800">{exp.precautions}</p>
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">{t.whenToSeeDoctor}</h3>
                    <p className={test.isRedFlag ? "text-red-800 font-semibold" : "text-slate-800"}>
                      {exp.whenToSeeDoctor}
                    </p>
                  </div>
                </div>
              )}

              {/* Questions to Ask Your Doctor */}
              {exp?.questionsForDoctor?.length > 0 && (
                <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200">
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600 mb-1.5">
                    {t.questionsForDoctor}
                  </h3>
                  <ul className="list-disc pl-5 text-sm text-slate-800 space-y-0.5">
                    {exp.questionsForDoctor.map((q, idx) => (
                      <li key={idx}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Source Traceability Box */}
              <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200 text-xs text-slate-700 space-y-1.5">
                <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                  <FileSearch className="h-4 w-4 text-teal-700" aria-hidden="true" />
                  <span>{t.sourceTraceability}</span>
                </div>
                <div>
                  <span className="font-mono font-bold text-teal-900">[{test.factId}]</span> Report line:{" "}
                  <code className="bg-white px-1.5 py-0.5 rounded border border-slate-200">{test.sourceSnippet}</code>{" "}
                  <span className="text-slate-500">(Extraction status: {test.status})</span>
                </div>
                <div className="flex items-start gap-1.5">
                  <BookOpen className="h-3.5 w-3.5 text-indigo-700 shrink-0 mt-0.5" aria-hidden="true" />
                  {test.guidelineMeta ? (
                    <span>
                      <strong className="font-mono text-indigo-900">[{test.guidelineMeta.id}]</strong>{" "}
                      {test.guidelineMeta.title} · {test.guidelineMeta.sourceIssuer} · v{test.guidelineMeta.version} (
                      {test.guidelineMeta.effectiveDate}) ·{" "}
                      <em className="text-amber-800 font-medium">{test.guidelineMeta.reviewStatus}</em>
                    </span>
                  ) : (
                    <span className="italic text-slate-500">No local reference found (not fabricated).</span>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </section>

      {/* Optional Clinician Review Field (Explicit MVP Deviation) */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h2 className="font-bold text-slate-900 text-base">{t.reviewedByTitle}</h2>
          <span className="text-xs bg-amber-100 text-amber-900 px-2 py-0.5 rounded font-semibold">
            MVP DEVIATION NOTE
          </span>
        </div>
        <p className="text-xs text-slate-600">{t.reviewedByHint}</p>
        <form onSubmit={handleSaveReview} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label htmlFor="clinician-name" className="block text-xs font-semibold text-slate-700 mb-1">
              Doctor / ANM Name (Optional)
            </label>
            <input
              id="clinician-name"
              type="text"
              value={clinicianName}
              onChange={(e) => setClinicianName(e.target.value)}
              placeholder="e.g., Dr. Sharma (PHC Demo)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="review-notes" className="block text-xs font-semibold text-slate-700 mb-1">
              Review Notes (Optional)
            </label>
            <input
              id="review-notes"
              type="text"
              value={reviewNotes}
              onChange={(e) => setReviewNotes(e.target.value)}
              placeholder="e.g., Repeat CBC in 2 weeks"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="rounded-lg bg-slate-800 hover:bg-slate-900 text-white px-4 py-2 text-sm font-semibold cursor-pointer"
            >
              {t.saveReview}
            </button>
            {reviewSavedMsg && (
              <span className="text-xs text-emerald-700 font-semibold flex items-center gap-1">
                <CheckCircle className="h-3.5 w-3.5" /> {reviewSavedMsg}
              </span>
            )}
          </div>
        </form>
      </section>

      {/* How This Was Made — Pipeline Trace Panel */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => setTraceOpen((v) => !v)}
          aria-expanded={traceOpen}
          className="w-full flex items-center justify-between p-5 text-left font-bold text-slate-900 hover:bg-slate-50 cursor-pointer"
        >
          <span>{t.howMadeTitle}</span>
          {traceOpen ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
        </button>

        {traceOpen && (
          <div className="px-5 pb-5 overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-600">
                  <th className="py-2 pr-3">Agent / Stage</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Duration</th>
                  <th className="py-2 pr-3">Attempt</th>
                  <th className="py-2 pr-3">Fallback</th>
                  <th className="py-2">Execution Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(currentReport.trace || []).map((row, idx) => (
                  <tr key={idx}>
                    <td className="py-2.5 pr-3 font-semibold text-slate-900">{row.agent}</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${
                          row.status === "passed" || row.status === "completed"
                            ? "bg-emerald-100 text-emerald-900"
                            : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono">{row.durationMs} ms</td>
                    <td className="py-2.5 pr-3 font-mono">#{row.attempt}</td>
                    <td className="py-2.5 pr-3">{row.fallbackUsed ? "Yes (Safe Fallback)" : "No"}</td>
                    <td className="py-2.5 text-slate-700">{row.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
