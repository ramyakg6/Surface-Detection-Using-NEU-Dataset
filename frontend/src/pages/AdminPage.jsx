import { useEffect, useState } from "react";
import { apiRequest } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";

export default function AdminPage() {
  const { token } = useAuth();
  const [users, setUsers] = useState([]);
  const [logs, setLogs] = useState([]);
  const [models, setModels] = useState({ classifiers: [], detectors: [] });
  const [settings, setSettings] = useState({ reject_rate_threshold: "0.15", detector_conf_threshold: "0.45", active_classifier: "classifier.pth", active_detector: "detector.pt" });
  const [newUser, setNewUser] = useState({ username: "", password: "", role: "inspector" });
  const [cleanupDays, setCleanupDays] = useState(90);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function loadAll() {
    setError("");
    try {
      const [uRes, lRes, sRes, mRes] = await Promise.all([
        apiRequest("/api/admin/users", { token }),
        apiRequest("/api/admin/audit-logs", { token }),
        apiRequest("/api/admin/settings", { token }),
        apiRequest("/api/admin/models", { token }),
      ]);
      setUsers((await uRes.json()).users || []);
      setLogs((await lRes.json()).logs || []);
      setSettings(await sRes.json());
      setModels(await mRes.json());
    } catch (err) {
      setError(err.message || "Admin access required.");
    }
  }

  useEffect(() => { loadAll(); }, [token]);

  async function createUser(e) {
    e.preventDefault();
    setMessage(""); setError("");
    try {
      await apiRequest("/api/admin/users", {
        method: "POST",
        token,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newUser),
      });
      setNewUser({ username: "", password: "", role: "inspector" });
      setMessage("User created.");
      loadAll();
    } catch (err) {
      setError(err.message || "Could not create user.");
    }
  }

  async function changeRole(userId, role) {
    await apiRequest(`/api/admin/users/${userId}/role`, {
      method: "PATCH",
      token,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    });
    setMessage("Role updated.");
    loadAll();
  }

  async function saveSettings(e) {
    e.preventDefault();
    await apiRequest("/api/admin/settings", {
      method: "PUT",
      token,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        reject_rate_threshold: Number(settings.reject_rate_threshold),
        detector_conf_threshold: Number(settings.detector_conf_threshold),
      }),
    });
    setMessage("Thresholds saved.");
    loadAll();
  }

  async function switchModels(e) {
    e.preventDefault();
    await apiRequest("/api/admin/model-switch", {
      method: "POST",
      token,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        classifier_filename: settings.active_classifier,
        detector_filename: settings.active_detector,
      }),
    });
    setMessage("Active model selection saved.");
    loadAll();
  }

  async function runCleanup() {
    const res = await apiRequest("/api/admin/cleanup", {
      method: "POST",
      token,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ older_than_days: Number(cleanupDays) }),
    });
    const data = await res.json();
    setMessage(`Cleanup removed ${data.deleted} old inspection(s).`);
    loadAll();
  }

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8">
      <div>
        <h1 className="text-3xl font-bold">Mill Admin Console</h1>
        <p className="mt-1 text-slate-300">User roles, alert thresholds, model weights, data cleanup, and audit log.</p>
      </div>

      {message && <div className="rounded-xl border border-emerald-400 bg-emerald-950/60 p-4 text-emerald-100">{message}</div>}
      {error && <div className="rounded-xl border border-red-400 bg-red-950/60 p-4 text-red-100">{error}</div>}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-700 bg-panel p-6 space-y-4">
          <h2 className="text-xl font-bold">User Management</h2>
          <form onSubmit={createUser} className="grid gap-3 sm:grid-cols-4">
            <input required placeholder="Username" className="field-input" value={newUser.username} onChange={(e) => setNewUser({ ...newUser, username: e.target.value })} />
            <input required type="password" placeholder="Password (8+)" className="field-input" value={newUser.password} onChange={(e) => setNewUser({ ...newUser, password: e.target.value })} />
            <select className="field-input" value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}>
              <option value="inspector">Inspector</option>
              <option value="supervisor">Supervisor</option>
              <option value="admin">Admin</option>
            </select>
            <button type="submit" className="button-primary">Add User</button>
          </form>
          <ul className="space-y-2 text-sm">
            {users.map((u) => (
              <li key={u.id} className="flex items-center justify-between rounded-xl border border-slate-700 bg-navy p-3">
                <span className="font-semibold">{u.username}</span>
                <select className="rounded-lg border border-slate-600 bg-panel px-2 py-1" value={u.role} onChange={(e) => changeRole(u.id, e.target.value)}>
                  <option value="inspector">inspector</option>
                  <option value="supervisor">supervisor</option>
                  <option value="admin">admin</option>
                </select>
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-6">
          <form onSubmit={saveSettings} className="rounded-2xl border border-slate-700 bg-panel p-6 space-y-4">
            <h2 className="text-xl font-bold">Alert & Detection Thresholds</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="field-label text-sm">Reject Rate Alert (0.01 - 1.0)
                <input type="number" step="0.01" min="0.01" max="1" className="field-input mt-1" value={settings.reject_rate_threshold} onChange={(e) => setSettings({ ...settings, reject_rate_threshold: e.target.value })} />
              </label>
              <label className="field-label text-sm">Detector Confidence (0.05 - 0.95)
                <input type="number" step="0.05" min="0.05" max="0.95" className="field-input mt-1" value={settings.detector_conf_threshold} onChange={(e) => setSettings({ ...settings, detector_conf_threshold: e.target.value })} />
              </label>
            </div>
            <button type="submit" className="button-primary">Save Thresholds</button>
          </form>

          <form onSubmit={switchModels} className="rounded-2xl border border-slate-700 bg-panel p-6 space-y-4">
            <h2 className="text-xl font-bold">Model Selection</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="field-label text-sm">Classifier (.pth)
                <select className="field-input mt-1" value={settings.active_classifier} onChange={(e) => setSettings({ ...settings, active_classifier: e.target.value })}>
                  {models.classifiers.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </label>
              <label className="field-label text-sm">Detector (.pt)
                <select className="field-input mt-1" value={settings.active_detector} onChange={(e) => setSettings({ ...settings, active_detector: e.target.value })}>
                  {models.detectors.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </label>
            </div>
            <button type="submit" className="button-secondary">Save Model Preference</button>
          </form>

          <div className="rounded-2xl border border-slate-700 bg-panel p-6 space-y-3">
            <h2 className="text-xl font-bold">Data Cleanup</h2>
            <div className="flex flex-wrap items-end gap-3">
              <label className="field-label text-sm">Delete records older than (days)
                <input type="number" min="1" className="field-input mt-1 w-32" value={cleanupDays} onChange={(e) => setCleanupDays(e.target.value)} />
              </label>
              <button type="button" onClick={runCleanup} className="button-secondary">Run Cleanup</button>
            </div>
          </div>
        </section>
      </div>

      <section className="rounded-2xl border border-slate-700 bg-panel p-6">
        <h2 className="text-xl font-bold">Audit Log</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-700 text-slate-400">
                <th className="py-2 pr-3">Time</th>
                <th className="py-2 pr-3">User</th>
                <th className="py-2 pr-3">Action</th>
                <th className="py-2 pr-3">Target</th>
                <th className="py-2">Details</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id} className="border-b border-slate-800">
                  <td className="py-2 pr-3">{new Date(l.created_at).toLocaleString()}</td>
                  <td className="py-2 pr-3 font-semibold">{l.username}</td>
                  <td className="py-2 pr-3">{l.action}</td>
                  <td className="py-2 pr-3">{l.target || "—"}</td>
                  <td className="py-2 text-slate-300">{l.details || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
