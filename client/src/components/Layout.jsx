import { Link, useLocation } from "react-router-dom";
import { ShieldAlert, Stethoscope, Languages, WifiOff } from "lucide-react";
import { useLanguage } from "../i18n/LanguageContext";
import { SUPPORTED_LANGUAGES } from "../i18n/languages";
import { useReport } from "../context/ReportContext";

export function Layout({ children }) {
  const { language, setLanguage, t } = useLanguage();
  const { demoMode, currentReport } = useReport();
  const location = useLocation();

  const navLinks = [
    { to: "/", label: t.navUpload },
    ...(currentReport ? [{ to: "/results", label: t.navResults }] : []),
    { to: "/about", label: t.navAbout },
  ];

  const regionGroups = [
    { label: "Global", items: SUPPORTED_LANGUAGES.filter((l) => l.region === "Global") },
    { label: "North India", items: SUPPORTED_LANGUAGES.filter((l) => l.region === "North") },
    { label: "South India", items: SUPPORTED_LANGUAGES.filter((l) => l.region === "South") },
    { label: "West India", items: SUPPORTED_LANGUAGES.filter((l) => l.region === "West") },
    { label: "East India", items: SUPPORTED_LANGUAGES.filter((l) => l.region === "East") },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Persistent Safety Disclaimer Banner */}
      <div
        role="region"
        aria-label="Medical disclaimer"
        className="bg-amber-50 border-b border-amber-300 text-amber-950 px-4 py-2 text-sm font-medium"
      >
        <div className="max-w-5xl mx-auto flex items-center justify-center gap-2 text-center">
          <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0" aria-hidden="true" />
          <span>{t.persistentBanner}</span>
        </div>
      </div>

      {/* Main Navigation Header */}
      <header className="bg-teal-900 text-white shadow-sm sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2.5 group">
            <div className="bg-teal-700 p-2 rounded-lg border border-teal-500/40">
              <Stethoscope className="h-5 w-5 text-teal-100" aria-hidden="true" />
            </div>
            <div className="font-bold text-base sm:text-lg leading-tight tracking-tight">
              {t.brandName}
            </div>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
            {demoMode && (
              <span className="inline-flex items-center gap-1 rounded-full bg-purple-700 px-2.5 py-1 text-xs font-semibold text-white">
                <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                DEMO
              </span>
            )}

            <nav aria-label="Primary navigation" className="flex items-center gap-1">
              {navLinks.map((item) => {
                const active = location.pathname === item.to;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`px-3 py-1.5 rounded-lg text-sm font-medium transition ${
                      active
                        ? "bg-white text-teal-900"
                        : "text-teal-100 hover:bg-teal-800"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <div className="inline-flex items-center gap-1.5 rounded-lg bg-teal-800 border border-teal-600 px-2.5 py-1.5 text-sm font-semibold text-white">
              <Languages className="h-4 w-4 text-teal-200 shrink-0" aria-hidden="true" />
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                aria-label="Select application language"
                className="bg-teal-800 text-white text-sm font-semibold focus:outline-none cursor-pointer pr-1"
              >
                {regionGroups.map((grp) => (
                  <optgroup key={grp.label} label={grp.label} className="bg-slate-900 text-white">
                    {grp.items.map((lang) => (
                      <option key={lang.code} value={lang.code} className="bg-white text-slate-900">
                        {lang.nativeName} ({lang.name})
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-6 sm:py-8">{children}</main>

      <footer className="border-t border-slate-200 bg-white text-slate-600 text-xs py-4 px-4">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row justify-between gap-2">
          <span>CareNote · Multilingual Rural Healthcare Report Assistant</span>
          <span>Educational summary only · Consult a qualified doctor</span>
        </div>
      </footer>
    </div>
  );
}
