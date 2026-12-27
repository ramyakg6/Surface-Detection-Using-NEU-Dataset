import defectInfo from "../data/defect_info.json";
import { useTranslation } from "../i18n/LanguageContext.jsx";

const EXTRA_GUIDE = {
  Crazing: {
    severity: "High",
    causes: "Thermal stress during cooling, excessive roll pressure, or worn work-roll surfaces.",
  },
  Inclusion: {
    severity: "High",
    causes: "Non-metallic slag or refractory particles trapped during continuous casting.",
  },
  Patches: {
    severity: "Medium",
    causes: "Residual acid stains, uneven pickling, or oil/emulsion contamination on rolls.",
  },
  "Pitted surface": {
    severity: "Medium",
    causes: "Localized corrosion, scale pitting before rolling, or damaged roll surface.",
  },
  "Rolled-in scale": {
    severity: "High",
    causes: "Primary or secondary iron oxide scale not cleared by high-pressure descaling nozzles.",
  },
  Scratches: {
    severity: "Medium",
    causes: "Mechanical abrasion from rough guide rollers, entry tables, or trapped debris.",
  },
};

export default function DefectGuidePage() {
  const { language } = useTranslation();
  const langKey = language === "hi" ? "hi" : "en";

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8">
      <div>
        <h1 className="text-3xl font-bold">Hot-Rolled Strip Defect Guide</h1>
        <p className="mt-1 text-slate-300">Root causes in hot rolling and recommended corrective actions for operators.</p>
      </div>

      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {Object.entries(defectInfo).map(([name, langs]) => {
          const info = langs[langKey] || langs.en;
          const extra = EXTRA_GUIDE[name] || {};
          return (
            <article key={name} className="rounded-2xl border border-slate-700 bg-panel p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xl font-bold text-accent">{name}</h2>
                {extra.severity && (
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    extra.severity === "High" ? "bg-red-600/20 text-red-400" : "bg-amber-600/20 text-amber-400"
                  }`}>
                    {extra.severity} Severity
                  </span>
                )}
              </div>
              <p className="mt-3 text-sm leading-6 text-slate-300">{info.description}</p>
              {extra.causes && (
                <div className="mt-4 rounded-xl bg-navy p-3 text-xs leading-5 text-slate-300">
                  <p className="font-bold text-white">Hot-Rolling Cause</p>
                  <p className="mt-1">{extra.causes}</p>
                </div>
              )}
              <div className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-950/30 p-3 text-xs leading-5 text-emerald-200">
                <p className="font-bold text-emerald-400">Corrective Action</p>
                <p className="mt-1">{info.tip}</p>
              </div>
            </article>
          );
        })}

        <article className="rounded-2xl border border-emerald-500/40 bg-panel p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xl font-bold text-emerald-400">No_Defect</h2>
            <span className="rounded-full bg-emerald-600/20 px-2.5 py-0.5 text-xs font-bold text-emerald-400">PASS</span>
          </div>
          <p className="mt-3 text-sm leading-6 text-slate-300">
            Clean hot-rolled steel surface with uniform grain and no visible cracks, scale, pits, or scratches.
          </p>
          <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-950/30 p-3 text-xs leading-5 text-emerald-200">
            <p className="font-bold text-emerald-400">Action</p>
            <p className="mt-1">Approve coil for downstream slitting, cold rolling, or dispatch.</p>
          </div>
        </article>
      </div>
    </main>
  );
}
