import {
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  HelpCircle,
  Sparkles,
  Cpu,
  FlaskConical,
  AlertTriangle,
} from "lucide-react";
import { useLanguage } from "../i18n/LanguageContext";

/**
 * Accessible status indicator: ALWAYS combines color + icon + text label (never color alone).
 */
export function StatusBadge({ status, isRedFlag = false }) {
  const { t } = useLanguage();

  const configs = {
    Low: {
      classes: "bg-amber-100 text-amber-900 border-amber-400",
      icon: ArrowDownCircle,
      label: t.statusLow,
    },
    Normal: {
      classes: "bg-emerald-100 text-emerald-900 border-emerald-400",
      icon: CheckCircle2,
      label: t.statusNormal,
    },
    High: {
      classes: "bg-rose-100 text-rose-900 border-rose-400",
      icon: ArrowUpCircle,
      label: t.statusHigh,
    },
    "Unable to judge": {
      classes: "bg-slate-200 text-slate-800 border-slate-400",
      icon: HelpCircle,
      label: t.statusUnable,
    },
  };

  const cfg = configs[status] || configs["Unable to judge"];
  const Icon = cfg.icon;

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-semibold ${cfg.classes}`}
        role="status"
        aria-label={`Result status: ${cfg.label}`}
      >
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{cfg.label}</span>
      </span>
      {isRedFlag && (
        <span className="inline-flex items-center gap-1 rounded-full border border-red-600 bg-red-600 px-2.5 py-1 text-xs font-bold text-white">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>RED FLAG</span>
        </span>
      )}
    </span>
  );
}

/**
 * Transparent capability provenance badge: REAL AI (Gemini) vs RULE-BASED vs SIMULATED/DEMO.
 */
export function CapabilityBadge({ label }) {
  let style = "bg-slate-100 text-slate-800 border-slate-300";
  let Icon = Cpu;

  if (label.includes("REAL AI")) {
    style = "bg-indigo-50 text-indigo-900 border-indigo-300";
    Icon = Sparkles;
  } else if (label.includes("SIMULATED")) {
    style = "bg-purple-50 text-purple-900 border-purple-300";
    Icon = FlaskConical;
  } else if (label.includes("RULE-BASED")) {
    style = "bg-teal-50 text-teal-900 border-teal-300";
    Icon = Cpu;
  }

  return (
    <span className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-0.5 text-xs font-semibold ${style}`}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
