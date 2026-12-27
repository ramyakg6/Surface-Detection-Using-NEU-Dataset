import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { apiRequest } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";
import { useTranslation } from "../i18n/LanguageContext.jsx";

export default function LoginPage() {
  const { token, login } = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState("login"); // login | register | forgot
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("inspector");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [backendDown, setBackendDown] = useState(false);

  if (token) return <Navigate to="/inspect" replace />;

  async function submit(event) {
    event.preventDefault();
    setError("");
    setInfo("");
    setBackendDown(false);
    if (!username.trim() || !password) {
      setError(t("login.required"));
      return;
    }
    setBusy(true);
    try {
      if (mode === "login") {
        await login(username.trim(), password);
        navigate(location.state?.from?.pathname || "/inspect", { replace: true });
      } else if (mode === "register") {
        await apiRequest("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username: username.trim(), password, role }),
        });
        setInfo("Account created! You can now sign in.");
        setMode("login");
      } else {
        await apiRequest("/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: username.trim(),
            new_password: password,
            recovery_code: recoveryCode.trim(),
          }),
        });
        setInfo("Password reset successfully! Please sign in.");
        setMode("login");
      }
    } catch (requestError) {
      setError(requestError.message || t("common.requestFailed"));
      if (!requestError.status) setBackendDown(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-[75vh] max-w-7xl items-center justify-center px-4 py-10">
      <section className="w-full max-w-lg rounded-2xl border border-slate-700 bg-panel p-6 shadow-2xl sm:p-9">
        <div className="flex items-center justify-between">
          <p className="eyebrow">{t("login.eyebrow")}</p>
          <Link to="/" className="text-sm font-semibold text-accent hover:underline">Home</Link>
        </div>
        <h1 className="mt-3 text-3xl font-bold text-white">
          {mode === "login" ? t("login.title") : mode === "register" ? "Create Operator Account" : "Reset Password"}
        </h1>
        <p className="mt-2 text-base leading-7 text-slate-300">{t("login.subtitle")}</p>

        <div className="mt-5 grid grid-cols-3 gap-2 rounded-xl bg-navy p-1">
          {[
            { id: "login", label: "Sign In" },
            { id: "register", label: "Register" },
            { id: "forgot", label: "Forgot PW" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => { setMode(tab.id); setError(""); setInfo(""); }}
              className={`min-h-touch rounded-lg text-sm font-bold transition ${
                mode === tab.id ? "bg-accent text-navy" : "text-slate-300 hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {backendDown && <div className="mt-5 rounded-lg border border-amber-400 bg-amber-950/60 p-4 text-base text-amber-100" role="alert">{t("login.backendDown")}</div>}
        {error && !backendDown && <div className="mt-5 rounded-lg border border-red-300 bg-red-950/60 p-4 text-base text-red-100" role="alert">{error}</div>}
        {info && <div className="mt-5 rounded-lg border border-emerald-400 bg-emerald-950/60 p-4 text-base text-emerald-100" role="status">{info}</div>}

        <form className="mt-6 space-y-4" onSubmit={submit}>
          <label className="field-label" htmlFor="username">{t("login.username")}
            <input id="username" name="username" autoComplete="username" required value={username} onChange={(e) => setUsername(e.target.value)} className="field-input mt-2" />
          </label>
          <label className="field-label" htmlFor="password">{mode === "forgot" ? "New Password" : t("login.password")}
            <input id="password" name="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required value={password} onChange={(e) => setPassword(e.target.value)} className="field-input mt-2" />
          </label>
          {mode === "register" && (
            <label className="field-label" htmlFor="role">Role
              <select id="role" value={role} onChange={(e) => setRole(e.target.value)} className="field-input mt-2">
                <option value="inspector">Inspector</option>
                <option value="supervisor">Supervisor</option>
              </select>
            </label>
          )}
          {mode === "forgot" && (
            <label className="field-label" htmlFor="recovery">Plant Recovery Code
              <input id="recovery" placeholder="e.g. MILL-RESET" required value={recoveryCode} onChange={(e) => setRecoveryCode(e.target.value)} className="field-input mt-2" />
            </label>
          )}
          <button type="submit" className="button-primary w-full" disabled={busy}>
            {busy ? t("login.submitting") : mode === "login" ? t("login.submit") : mode === "register" ? "Create Account" : "Reset Password"}
          </button>
        </form>
      </section>
    </main>
  );
}
