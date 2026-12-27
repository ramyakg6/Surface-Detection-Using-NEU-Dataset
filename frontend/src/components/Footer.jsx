import { useTranslation } from "../i18n/LanguageContext.jsx";

export default function Footer() {
  const { t } = useTranslation();
  return <footer className="border-t border-slate-700 bg-navy px-4 py-4 text-center text-sm text-slate-300">{t("app.footer")}</footer>;
}
