import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CheckCircle2, Loader2, XCircle, WifiOff, ArrowLeft } from "lucide-react";
import { useLanguage } from "../i18n/LanguageContext";
import { useReport } from "../context/ReportContext";
import { runOfflineDemoPipeline } from "../utils/offlinePipeline";

const STAGES = [
  { id: "intake", labelEn: "1. Intake Agent — Validating consent, file & extracting text", labelHi: "1. इनटेक एजेंट — सहमति और फ़ाइल जांच" },
  { id: "extraction", labelEn: "2. Extraction Agent — Structured lab values + Fact IDs", labelHi: "2. एक्सट्रैक्शन एजेंट — जांच मान और Fact ID" },
  { id: "retrieval", labelEn: "3. Retrieval Agent — Local versioned guideline lookup", labelHi: "3. रिट्रीवल एजेंट — स्थानीय संदर्भ खोज" },
  { id: "analysis", labelEn: "4. Analysis Engine — Deterministic range & red-flag check", labelHi: "4. विश्लेषण इंजन — निश्चित सीमा और रेड-फ्लैग जांच" },
  { id: "drafting", labelEn: "5. Drafting Agent — Plain-language bilingual summary", labelHi: "5. ड्राफ्टिंग एजेंट — सरल भाषा सारांश" },
  { id: "safety", labelEn: "6. Safety Agent — Citations, blocklist & contradiction gate", labelHi: "6. सुरक्षा एजेंट — प्रमाण और सुरक्षा जांच" },
];

export function ProcessingPage() {
  const { language, t } = useLanguage();
  const { lastRequestInput, setCurrentReport, setDemoMode } = useReport();
  const navigate = useNavigate();

  const [activeIndex, setActiveIndex] = useState(0);
  const [errorState, setErrorState] = useState(null);

  useEffect(() => {
    if (!lastRequestInput) {
      navigate("/", { replace: true });
      return;
    }

    let cancelled = false;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev < STAGES.length - 1 ? prev + 1 : prev));
    }, 320);

    async function execute() {
      // Pure Offline Demo Mode (no network calls)
      if (lastRequestInput.demoMode) {
        await new Promise((r) => setTimeout(r, 950));
        if (cancelled) return;
        const offlineRes = runOfflineDemoPipeline({
          rawText: lastRequestInput.rawText || lastRequestInput.clientExtractedText,
          language: lastRequestInput.language,
          consentAccepted: lastRequestInput.consentAccepted,
          useDemoRanges: lastRequestInput.useDemoRanges,
        });
        clearInterval(timer);
        if (!offlineRes.ok) {
          setErrorState({ message: offlineRes.message, canOfferDemo: false });
          return;
        }
        setActiveIndex(STAGES.length);
        setCurrentReport(offlineRes);
        navigate("/results", { replace: true });
        return;
      }

      // Live Backend API call
      try {
        const apiBase = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
        const formData = new FormData();
        if (lastRequestInput.file) formData.append("file", lastRequestInput.file);
        if (lastRequestInput.rawText) formData.append("rawText", lastRequestInput.rawText);
        if (lastRequestInput.clientExtractedText) {
          formData.append("clientExtractedText", lastRequestInput.clientExtractedText);
        }
        formData.append("language", lastRequestInput.language);
        formData.append("consentAccepted", String(lastRequestInput.consentAccepted));
        formData.append("demoMode", String(Boolean(lastRequestInput.demoMode)));
        formData.append("useDemoRanges", String(Boolean(lastRequestInput.useDemoRanges)));
        formData.append("forceAiFailure", String(Boolean(lastRequestInput.forceAiFailure)));

        const response = await fetch(`${apiBase}/api/reports/analyze`, {
          method: "POST",
          body: formData,
        });

        const data = await response.json();
        if (cancelled) return;
        clearInterval(timer);

        if (!response.ok || !data.ok) {
          setErrorState({
            message: data.message || "The pipeline halted due to invalid or unreadable input.",
            canOfferDemo: Boolean(lastRequestInput.rawText || lastRequestInput.clientExtractedText),
          });
          return;
        }

        setActiveIndex(STAGES.length);
        setCurrentReport(data);
        navigate("/results", { replace: true });
      } catch (err) {
        if (cancelled) return;
        clearInterval(timer);
        setErrorState({
          message: `Could not reach backend server (${err?.message || "Network error"}).`,
          canOfferDemo: Boolean(lastRequestInput.rawText || lastRequestInput.clientExtractedText),
        });
      }
    }

    execute();

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [lastRequestInput, navigate, setCurrentReport]);

  const handleFallbackToDemo = () => {
    setDemoMode(true);
    const offlineRes = runOfflineDemoPipeline({
      rawText: lastRequestInput.rawText || lastRequestInput.clientExtractedText,
      language: lastRequestInput.language,
      consentAccepted: lastRequestInput.consentAccepted,
      useDemoRanges: lastRequestInput.useDemoRanges,
    });
    if (offlineRes.ok) {
      setCurrentReport(offlineRes);
      navigate("/results", { replace: true });
    } else {
      setErrorState({ message: offlineRes.message, canOfferDemo: false });
    }
  };

  return (
    <div className="max-w-2xl mx-auto bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900">{t.processingTitle}</h1>
        <p className="text-sm text-slate-600 mt-1">{t.processingSubtitle}</p>
      </div>

      <ol className="space-y-3" aria-label="Agent pipeline progress">
        {STAGES.map((stage, idx) => {
          const done = idx < activeIndex && !errorState;
          const current = idx === activeIndex && !errorState;
          const failed = Boolean(errorState) && idx === activeIndex;

          return (
            <li
              key={stage.id}
              className={`flex items-center gap-3 rounded-xl border p-3.5 text-sm font-medium ${
                done
                  ? "bg-emerald-50 border-emerald-300 text-emerald-950"
                  : failed
                    ? "bg-rose-50 border-rose-300 text-rose-950"
                    : current
                      ? "bg-teal-50 border-teal-400 text-teal-950"
                      : "bg-slate-50 border-slate-200 text-slate-500"
              }`}
            >
              {done ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0" aria-hidden="true" />
              ) : failed ? (
                <XCircle className="h-5 w-5 text-rose-700 shrink-0" aria-hidden="true" />
              ) : current ? (
                <Loader2 className="h-5 w-5 text-teal-700 animate-spin shrink-0" aria-hidden="true" />
              ) : (
                <span className="h-5 w-5 rounded-full border-2 border-slate-300 shrink-0" aria-hidden="true" />
              )}
              <span>{language === "hi" ? stage.labelHi : stage.labelEn}</span>
            </li>
          );
        })}
      </ol>

      {errorState && (
        <div role="alert" className="rounded-xl bg-rose-50 border border-rose-300 p-4 space-y-3">
          <div className="font-semibold text-rose-900 text-sm">{errorState.message}</div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => navigate("/")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-slate-300 px-3.5 py-2 text-sm font-semibold text-slate-800 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back to Upload</span>
            </button>
            {errorState.canOfferDemo && (
              <button
                type="button"
                onClick={handleFallbackToDemo}
                className="inline-flex items-center gap-1.5 rounded-lg bg-purple-700 hover:bg-purple-800 text-white px-4 py-2 text-sm font-semibold cursor-pointer"
              >
                <WifiOff className="h-4 w-4" aria-hidden="true" />
                <span>Run in Offline Demo Mode</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
