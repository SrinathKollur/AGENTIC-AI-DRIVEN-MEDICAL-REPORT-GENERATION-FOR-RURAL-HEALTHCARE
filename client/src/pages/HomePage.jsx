import { useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
  UploadCloud,
  Camera,
  FileText,
  AlertCircle,
  WifiOff,
  Sparkles,
  CheckSquare,
  FlaskConical,
  ShieldCheck,
} from "lucide-react";
import { useLanguage } from "../i18n/LanguageContext";
import { useReport } from "../context/ReportContext";
import { SYNTHETIC_SAMPLES } from "../data/syntheticSamples";
import { extractPdfTextInBrowser } from "../utils/pdfReader";

const MAX_BYTES = 4 * 1024 * 1024;
const ALLOWED_TYPES = ["application/pdf", "image/jpeg", "image/png"];

export function HomePage() {
  const { language, t } = useLanguage();
  const { demoMode, setDemoMode, setLastRequestInput } = useReport();
  const navigate = useNavigate();

  const [selectedFile, setSelectedFile] = useState(null);
  const [clientExtractedText, setClientExtractedText] = useState("");
  const [rawText, setRawText] = useState("");
  const [selectedSampleId, setSelectedSampleId] = useState(null);
  const [showTextBox, setShowTextBox] = useState(false);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [useDemoRanges, setUseDemoRanges] = useState(false);
  const [forceAiFailure, setForceAiFailure] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  const handleFileChosen = async (file) => {
    setErrorMsg("");
    setSelectedSampleId(null);
    if (!file) return;

    if (file.size > MAX_BYTES) {
      setSelectedFile(null);
      setErrorMsg(
        language === "hi"
          ? `फ़ाइल 4 MB से बड़ी है (${(file.size / (1024 * 1024)).toFixed(2)} MB)। कृपया 4 MB से छोटी PDF, JPG या PNG चुनें।`
          : `File is too large (${(file.size / (1024 * 1024)).toFixed(2)} MB). Maximum allowed size is 4 MB.`
      );
      return;
    }

    const extOk = /\.(pdf|jpe?g|png)$/i.test(file.name);
    if (!ALLOWED_TYPES.includes(file.type) && !extOk) {
      setSelectedFile(null);
      setErrorMsg(
        language === "hi"
          ? "अमान्य फ़ाइल प्रकार। केवल PDF, JPG या PNG रिपोर्ट अपलोड करें।"
          : "Unsupported file type. Please upload a valid PDF, JPG, or PNG lab report."
      );
      return;
    }

    setSelectedFile(file);
    setRawText("");

    if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
      const extracted = await extractPdfTextInBrowser(file);
      setClientExtractedText(extracted);
    } else {
      setClientExtractedText("");
    }
  };

  const handleSelectSample = (sample) => {
    setErrorMsg("");
    setSelectedFile(null);
    setClientExtractedText("");
    setSelectedSampleId(sample.id);
    setRawText(sample.rawText);
    setShowTextBox(true);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setErrorMsg("");

    if (!consentAccepted) {
      setErrorMsg(
        language === "hi"
          ? "आगे बढ़ने से पहले कृपया सहमति बॉक्स पर टिक करें।"
          : "Please check the consent & medical disclaimer box before continuing."
      );
      return;
    }

    if (!selectedFile && !rawText.trim()) {
      setErrorMsg(
        language === "hi"
          ? "कृपया रिपोर्ट फ़ाइल अपलोड करें, टेक्स्ट पेस्ट करें या नीचे से एक डेमो सैंपल चुनें।"
          : "Please upload a PDF/image report, paste lab text, or select a synthetic sample below."
      );
      return;
    }

    setLastRequestInput({
      file: selectedFile,
      rawText: rawText.trim(),
      clientExtractedText,
      selectedSampleId,
      language,
      consentAccepted,
      demoMode,
      useDemoRanges,
      forceAiFailure,
    });

    navigate("/processing");
  };

  return (
    <div className="space-y-8">
      {/* Hero Section */}
      <section className="bg-gradient-to-br from-teal-900 via-teal-800 to-emerald-900 text-white rounded-2xl p-6 sm:p-8 shadow-md">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-teal-700/70 border border-teal-500/40 px-3 py-1 text-xs font-semibold text-teal-100">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>6-Stage Deterministic Agent Pipeline · Traceable & Safety-Gated</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight leading-snug">{t.heroTitle}</h1>
            <p className="text-teal-100 text-sm sm:text-base leading-relaxed">{t.heroSubtitle}</p>
          </div>

          {/* Offline Demo Mode Toggle Card */}
          <div className="bg-white/10 backdrop-blur border border-white/20 rounded-xl p-4 lg:w-72 shrink-0">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={demoMode}
                onChange={(e) => setDemoMode(e.target.checked)}
                className="mt-1 h-5 w-5 accent-emerald-400 rounded cursor-pointer"
                aria-label={t.demoModeLabel}
              />
              <div>
                <div className="font-semibold text-sm flex items-center gap-1.5">
                  <WifiOff className="h-4 w-4 text-purple-200" aria-hidden="true" />
                  <span>{t.demoModeLabel}</span>
                </div>
                <p className="text-xs text-teal-100 mt-1 leading-relaxed">{t.demoModeDesc}</p>
              </div>
            </label>
          </div>
        </div>
      </section>

      {/* Upload & Options Form */}
      <form noValidate onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-7 space-y-6">
        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 p-4 text-sm font-medium"
          >
            <AlertCircle className="h-5 w-5 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Drag and drop zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) handleFileChosen(dropped);
          }}
          className={`border-2 border-dashed rounded-xl p-6 sm:p-8 text-center transition ${
            isDragging ? "border-teal-600 bg-teal-50" : "border-slate-300 bg-slate-50/70 hover:border-teal-500"
          }`}
        >
          <UploadCloud className="h-10 w-10 text-teal-700 mx-auto mb-3" aria-hidden="true" />
          <h2 className="font-semibold text-slate-900 text-base sm:text-lg">{t.uploadZoneTitle}</h2>
          <p className="text-sm text-slate-600 mt-1">{t.uploadZoneHint}</p>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              onChange={(e) => handleFileChosen(e.target.files?.[0])}
              className="hidden"
              aria-label="Upload lab report file"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold px-4 py-2.5 text-sm shadow-sm cursor-pointer"
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
              <span>{t.chooseFile}</span>
            </button>

            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => handleFileChosen(e.target.files?.[0])}
              className="hidden"
              aria-label="Capture lab report photo using camera"
            />
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 font-semibold px-4 py-2.5 text-sm cursor-pointer"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              <span>{t.cameraCapture}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowTextBox((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg text-teal-800 hover:bg-teal-50 px-3 py-2.5 text-sm font-medium cursor-pointer"
            >
              <span>{t.orPasteText}</span>
            </button>
          </div>

          {selectedFile && (
            <div className="mt-4 inline-flex items-center gap-2 rounded-lg bg-emerald-50 border border-emerald-300 px-3 py-1.5 text-sm text-emerald-900 font-medium">
              <CheckSquare className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <span>
                {selectedFile.name} ({(selectedFile.size / 1024).toFixed(1)} KB)
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedFile(null);
                  setClientExtractedText("");
                }}
                className="ml-2 text-xs underline text-emerald-800 cursor-pointer"
              >
                Remove
              </button>
            </div>
          )}
        </div>

        {/* Direct Text / Synthetic Preview Box */}
        {showTextBox && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="lab-text-input" className="text-sm font-semibold text-slate-800">
                {t.orPasteText}
              </label>
              {selectedSampleId && (
                <span className="text-xs font-semibold px-2 py-0.5 rounded bg-purple-100 text-purple-900">
                  SYNTHETIC SAMPLE LOADED
                </span>
              )}
            </div>
            <textarea
              id="lab-text-input"
              rows={5}
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                setSelectedFile(null);
              }}
              placeholder={t.pastePlaceholder}
              className="w-full rounded-xl border border-slate-300 p-3 text-sm font-mono bg-slate-50 focus:bg-white"
            />
          </div>
        )}

        {/* Advanced Deterministic Options */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 rounded-xl p-4 border border-slate-200">
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={useDemoRanges}
              onChange={(e) => setUseDemoRanges(e.target.checked)}
              className="mt-1 h-4 w-4 accent-teal-700 cursor-pointer"
            />
            <span className="text-xs sm:text-sm text-slate-700">
              <strong className="block text-slate-900">{t.useDemoRangesLabel}</strong>
              {t.useDemoRangesHint}
            </span>
          </label>

          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={forceAiFailure}
              onChange={(e) => setForceAiFailure(e.target.checked)}
              className="mt-1 h-4 w-4 accent-teal-700 cursor-pointer"
            />
            <span className="text-xs sm:text-sm text-slate-700">
              <strong className="block text-slate-900">{t.simulateAiFailureLabel}</strong>
              Tests automatic fallback from Gemini to deterministic rules & templates.
            </span>
          </label>
        </div>

        {/* Mandatory Consent Gate */}
        <div className="rounded-xl border-2 border-amber-300 bg-amber-50/70 p-4">
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={consentAccepted}
              onChange={(e) => setConsentAccepted(e.target.checked)}
              className="mt-1 h-5 w-5 accent-teal-700 cursor-pointer"
              required
            />
            <span className="text-sm font-medium text-slate-900">{t.consentLabel}</span>
          </label>
        </div>

        <button
          type="submit"
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold px-6 py-3.5 text-base shadow-sm cursor-pointer transition"
        >
          <Sparkles className="h-5 w-5" aria-hidden="true" />
          <span>{t.analyzeButton}</span>
        </button>
      </form>

      {/* Synthetic Samples Gallery */}
      <section aria-labelledby="samples-heading" className="space-y-3">
        <div>
          <h2 id="samples-heading" className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <FlaskConical className="h-5 w-5 text-purple-700" aria-hidden="true" />
            <span>{t.samplesTitle}</span>
          </h2>
          <p className="text-sm text-slate-600">{t.samplesSubtitle}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {SYNTHETIC_SAMPLES.map((sample) => {
            const active = selectedSampleId === sample.id;
            return (
              <button
                key={sample.id}
                type="button"
                onClick={() => handleSelectSample(sample)}
                className={`text-left rounded-xl border p-4 transition cursor-pointer ${
                  active
                    ? "border-teal-700 bg-teal-50 ring-2 ring-teal-600/30"
                    : "border-slate-200 bg-white hover:border-teal-400"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5 min-w-0">
                  <span className="inline-block rounded-md bg-purple-100 text-purple-900 px-2 py-0.5 text-xs font-semibold">
                    {language === "hi" ? sample.badgeHi : sample.badge}
                  </span>
                  <span className="text-xs text-slate-500 font-mono break-all">{sample.fileLabel}</span>
                </div>
                <div className="font-semibold text-slate-900 text-sm sm:text-base">
                  {language === "hi" ? sample.titleHi : sample.title}
                </div>
                <p className="text-xs sm:text-sm text-slate-600 mt-1">
                  {language === "hi" ? sample.subtitleHi : sample.subtitle}
                </p>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
