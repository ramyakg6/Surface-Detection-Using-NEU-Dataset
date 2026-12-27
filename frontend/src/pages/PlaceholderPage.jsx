import { useTranslation } from "../i18n/LanguageContext.jsx";

export default function PlaceholderPage({ titleKey }) {
  const { t } = useTranslation();
  return (
    <main className="mx-auto min-h-[70vh] max-w-7xl px-4 py-10">
      <p className="eyebrow">{t("app.title")}</p>
      <h1 className="mt-2 text-3xl font-bold text-white">{t(titleKey)}</h1>
      <div className="mt-8 rounded-xl border border-slate-700 bg-panel p-8 text-base text-slate-300" role="status">{t("placeholder.comingSoon")}</div>
    </main>
  );
}
