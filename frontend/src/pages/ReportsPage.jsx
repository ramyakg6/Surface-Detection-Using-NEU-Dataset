import { useEffect, useState } from "react";
import { apiRequest, downloadWithAuth } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";

export default function ReportsPage() {
  const { token } = useAuth();
  const [period, setPeriod] = useState("daily");
  const [dateFrom, setDateFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [summary, setSummary] = useState(null);
  const [recipient, setRecipient] = useState("");
  const [emailStatus, setEmailStatus] = useState("");

  useEffect(() => {
    const today = new Date();
    const toStr = today.toISOString().slice(0, 10);
    if (period === "daily") {
      setDateFrom(toStr);
      setDateTo(toStr);
    } else if (period === "weekly") {
      const prev = new Date(today.getTime() - 7 * 86400000).toISOString().slice(0, 10);
      setDateFrom(prev);
      setDateTo(toStr);
    }
  }, [period]);

  async function loadSummary() {
    const params = new URLSearchParams();
    if (dateFrom) params.set("date_from", dateFrom);
    if (dateTo) params.set("date_to", dateTo);
    const res = await apiRequest(`/api/reports/summary?${params.toString()}`, { token });
    setSummary(await res.json());
  }

  useEffect(() => {
    loadSummary().catch(() => {});
  }, [dateFrom, dateTo]);

  async function sendEmailReport(e) {
    e.preventDefault();
    setEmailStatus("");
    if (!recipient.trim()) return;
    await apiRequest("/api/reports/email", {
      method: "POST",
      token,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ recipient: recipient.trim(), period }),
    });
    setEmailStatus(`Report queued for ${recipient.trim()} and logged in audit trail.`);
  }

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8">
      <div className="no-print flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Mill Quality Reports</h1>
          <p className="mt-1 text-slate-300">Daily, weekly, and custom inspection summaries with CSV export, print layout, and email.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => downloadWithAuth(`/api/export.csv?date_from=${dateFrom}&date_to=${dateTo}`, token, `mill_report_${dateFrom}_${dateTo}.csv`)}
            className="button-secondary"
          >
            Download CSV
          </button>
          <button type="button" onClick={() => window.print()} className="button-primary">
            Print / Save PDF
          </button>
        </div>
      </div>

      <section className="no-print grid gap-4 rounded-2xl border border-slate-700 bg-panel p-5 sm:grid-cols-3">
        <label className="field-label text-sm">Period
          <select className="field-input mt-1" value={period} onChange={(e) => setPeriod(e.target.value)}>
            <option value="daily">Daily (Today)</option>
            <option value="weekly">Weekly (Last 7 Days)</option>
            <option value="custom">Custom Range</option>
          </select>
        </label>
        <label className="field-label text-sm">From Date
          <input type="date" className="field-input mt-1" value={dateFrom} onChange={(e) => { setPeriod("custom"); setDateFrom(e.target.value); }} />
        </label>
        <label className="field-label text-sm">To Date
          <input type="date" className="field-input mt-1" value={dateTo} onChange={(e) => { setPeriod("custom"); setDateTo(e.target.value); }} />
        </label>
      </section>

      {summary && (
        <section className="space-y-6 rounded-2xl border border-slate-700 bg-panel p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-700 pb-4">
            <div>
              <h2 className="text-2xl font-bold">Inspection Summary ({dateFrom} to {dateTo})</h2>
              <p className="text-sm text-slate-300">Total Inspections: {summary.total}</p>
            </div>
            <div className="flex flex-wrap gap-3 text-sm">
              <span className="rounded-lg border border-emerald-500 bg-emerald-600/20 px-3 py-1 font-bold text-emerald-400">
                Accepted: {summary.verdict_counts.Accepted}
              </span>
              <span className="rounded-lg border border-amber-500 bg-amber-600/20 px-3 py-1 font-bold text-amber-400">
                Rework: {summary.verdict_counts.Rework}
              </span>
              <span className="rounded-lg border border-red-500 bg-red-600/20 px-3 py-1 font-bold text-red-400">
                Rejected: {summary.verdict_counts.Rejected}
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-700 text-slate-400">
                  <th className="py-2 pr-3">ID</th>
                  <th className="py-2 pr-3">Coil ID</th>
                  <th className="py-2 pr-3">Line / Shift</th>
                  <th className="py-2 pr-3">Class</th>
                  <th className="py-2 pr-3">Confidence</th>
                  <th className="py-2">Verdict</th>
                </tr>
              </thead>
              <tbody>
                {summary.items.map((item) => (
                  <tr key={item.id} className="border-b border-slate-800">
                    <td className="py-2 pr-3">#{item.id}</td>
                    <td className="py-2 pr-3">{item.coil_or_batch_id || "—"}</td>
                    <td className="py-2 pr-3">{item.line_or_shift || "—"}</td>
                    <td className="py-2 pr-3 font-semibold">{item.predicted_class}</td>
                    <td className="py-2 pr-3">{(item.confidence * 100).toFixed(1)}%</td>
                    <td className="py-2">{item.verdict || "Pending"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <form onSubmit={sendEmailReport} className="no-print flex flex-wrap items-end gap-4 rounded-2xl border border-slate-700 bg-panel p-5">
        <label className="field-label flex-1 text-sm">Email Report to Mill Supervisor
          <input type="email" required value={recipient} onChange={(e) => setRecipient(e.target.value)} placeholder="qc-lead@mill.com" className="field-input mt-1" />
        </label>
        <button type="submit" className="button-secondary">Send Email Report</button>
        {emailStatus && <p className="w-full text-sm text-emerald-400">{emailStatus}</p>}
      </form>
    </main>
  );
}
