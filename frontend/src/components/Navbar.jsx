import { useEffect, useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { apiRequest } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";
import { useTranslation } from "../i18n/LanguageContext.jsx";
import { useTheme } from "../theme/ThemeContext.jsx";
import ChangePasswordModal from "./ChangePasswordModal.jsx";

const baseLinks = [
  { to: "/inspect", labelKey: "nav.inspect", fallback: "Inspect" },
  { to: "/live", label: "Live Camera" },
  { to: "/batch", labelKey: "nav.batch", fallback: "Batch" },
  { to: "/history", labelKey: "nav.history", fallback: "History" },
  { to: "/coils", label: "Coil Tracking" },
  { to: "/dashboard", labelKey: "nav.dashboard", fallback: "Dashboard" },
  { to: "/reports", label: "Reports" },
  { to: "/guide", label: "Defect Guide" },
  { to: "/about", labelKey: "nav.about", fallback: "Model Info" },
];

export default function Navbar() {
  const { token, user, logout } = useAuth();
  const { language, setLanguage, t } = useTranslation();
  const { theme, preset, setPreset, toggleTheme, PRESETS } = useTheme();
  const navigate = useNavigate();
  const [showChangePw, setShowChangePw] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [alerts, setAlerts] = useState([]);
  const [showAlerts, setShowAlerts] = useState(false);

  const isAdmin = user?.role === "admin" || user?.role === "supervisor";
  const links = isAdmin ? [...baseLinks, { to: "/admin", label: "Admin" }] : baseLinks;

  useEffect(() => {
    if (!token) return;
    let active = true;
    apiRequest("/api/alerts", { token })
      .then((res) => res.json())
      .then((data) => {
        if (active) setAlerts(data.alerts || []);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [token]);

  function signOut() {
    logout();
    navigate("/login", { replace: true });
  }

  return (
    <>
      {/* Mobile / Tablet top bar */}
      <header className="no-print flex items-center justify-between border-b border-slate-700 bg-navy px-4 py-3 lg:hidden">
        <NavLink to="/inspect" className="flex min-h-touch items-center gap-2 font-bold text-white">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-accent font-bold text-navy">S</span>
          <span>{t("app.title")}</span>
        </NavLink>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAlerts((v) => !v)}
            className="button-quiet relative min-h-touch px-3"
            aria-label="Notifications"
          >
            🔔
            {alerts.length > 0 && (
              <span className="ml-1 rounded-full bg-red-600 px-1.5 py-0.5 text-xs font-bold text-white">
                {alerts.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="button-secondary min-h-touch px-3"
            aria-label="Toggle Menu"
          >
            {mobileOpen ? "✕" : "☰"}
          </button>
        </div>
      </header>

      {/* Dark Navy Sidebar */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col justify-between border-r border-slate-800 bg-navy p-4 text-white transition-transform lg:static lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div>
          <div className="flex items-center justify-between border-b border-slate-800 pb-4">
            <NavLink to="/inspect" onClick={() => setMobileOpen(false)} className="flex items-center gap-3 font-bold text-white">
              <span className="grid h-10 w-10 place-items-center rounded-lg bg-accent text-xl font-bold text-navy">S</span>
              <div>
                <p className="text-base leading-tight">{t("app.title")}</p>
                <p className="text-xs font-normal text-slate-400">
                  {user?.username} ({user?.role})
                </p>
              </div>
            </NavLink>
            <button
              type="button"
              onClick={() => setShowAlerts((v) => !v)}
              className="button-quiet relative hidden min-h-touch px-2 lg:inline-flex"
              aria-label="Alerts"
              title="System Alerts"
            >
              🔔
              {alerts.length > 0 && (
                <span className="ml-1 rounded-full bg-red-600 px-1.5 text-xs font-bold text-white">
                  {alerts.length}
                </span>
              )}
            </button>
          </div>

          {showAlerts && (
            <div className="mt-3 rounded-xl border border-slate-700 bg-panel p-3 text-xs">
              <div className="flex items-center justify-between font-bold text-white">
                <span>Alerts ({alerts.length})</span>
                <button type="button" onClick={() => setShowAlerts(false)} className="text-slate-400 hover:text-white">✕</button>
              </div>
              {alerts.length === 0 ? (
                <p className="mt-2 text-slate-400">No active alerts.</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {alerts.map((a) => (
                    <li key={a.id} className="rounded-lg border border-amber-500/40 bg-amber-950/40 p-2 text-amber-100">
                      <p className="font-bold">{a.title}</p>
                      <p className="mt-0.5 text-amber-200/90">{a.message}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <nav className="mt-4 flex flex-col gap-1" aria-label={t("nav.mainLabel")}>
            {links.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) => `nav-link w-full justify-start ${isActive ? "nav-link-active" : ""}`}
              >
                {link.labelKey ? t(link.labelKey) : link.label}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="mt-6 space-y-2 border-t border-slate-800 pt-4">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="language-select" className="text-xs text-slate-400">{t("nav.language")}</label>
            <select
              id="language-select"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="min-h-touch rounded-md border border-slate-700 bg-panel px-2 text-sm text-white"
            >
              <option value="en">{t("nav.languageEnglish")}</option>
              <option value="hi">{t("nav.languageHindi")}</option>
              <option value="kn">{t("nav.languageKannada")}</option>
            </select>
          </div>
          <div className="rounded-lg border border-slate-700/80 bg-panel/60 p-2 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Theme Palette</span>
              <div className="flex items-center gap-1.5">
                {PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    title={p.name}
                    onClick={() => setPreset(p.id)}
                    className={`h-4 w-4 rounded-full border transition-all ${
                      preset === p.id ? "scale-125 border-white ring-2 ring-accent/60" : "border-transparent opacity-60 hover:opacity-100"
                    }`}
                    style={{ backgroundColor: p.dot }}
                  />
                ))}
              </div>
            </div>
            <button type="button" onClick={toggleTheme} className="button-secondary w-full text-xs py-1.5 min-h-0">
              {theme === "light" ? "🌙 Switch to Dark" : "☀️ Switch to Light"}
            </button>
          </div>
          <button type="button" onClick={() => setShowChangePw(true)} className="button-quiet w-full justify-start text-sm">
            Change password
          </button>
          <button type="button" onClick={signOut} className="button-quiet w-full justify-start text-sm text-red-300 hover:text-red-200">
            {t("nav.logout")}
          </button>
        </div>
      </aside>

      <ChangePasswordModal open={showChangePw} onClose={() => setShowChangePw(false)} />
    </>
  );
}
