import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiRequest } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";
import { useToast } from "../components/Toast.jsx";
import { useTranslation } from "../i18n/LanguageContext.jsx";

const chartColors = ["#f28a36", "#70a7c7", "#9f86c0", "#55a78a", "#d5a85b", "#cf6f78"];

export default function DashboardPage() {
  const { token, user } = useAuth();
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [stats, setStats] = useState(null);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    load();
  }, []);

  async function load() {
    setLoading(true);
    try {
      const [statsRes, alertsRes] = await Promise.all([
        apiRequest("/api/stats", { token }),
        apiRequest("/api/alerts", { token }).catch(() => null),
      ]);
      setStats(await statsRes.json());
      if (alertsRes) setAlerts((await alertsRes.json()).alerts || []);
    } catch (error) {
      showToast(error.message || t("common.requestFailed"));
    } finally {
      setLoading(false);
    }
  }

  if (user?.role !== "supervisor" && user?.role !== "admin") {
    return (
      <main className="mx-auto max-w-7xl px-4 py-10">
        <h1 className="text-3xl font-bold">{t("dashboard.title")}</h1>
        <div className="mt-6 rounded-xl border border-amber-400 bg-panel p-6" role="alert">{t("dashboard.supervisorOnly")}</div>
      </main>
    );
  }

  if (loading) return <main className="mx-auto max-w-7xl px-4 py-10"><div className="rounded-xl border border-slate-700 bg-panel p-8 text-center" role="status">{t("dashboard.loading")}</div></main>;
  if (!stats) return null;

  const classData = Object.entries(stats.class_counts || {}).map(([name, count]) => ({ name: t(`defects.${name}.name`), count }));
  const dailyData = (stats.defects_per_day || []).map((item) => ({ date: item.date, count: item.count }));
  const shiftData = Object.entries(stats.shift_counts || {}).map(([shift, count]) => ({ shift, count }));
  const verdictData = Object.entries(stats.verdict_counts || {}).map(([name, count]) => ({ name: t(`inspect.verdict${name}`), value: count }));
  const commonName = stats.most_common_defect_this_week
    ? t(`defects.${stats.most_common_defect_this_week}.name`)
    : t("dashboard.none");

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:py-10">
      <p className="eyebrow">{t("dashboard.eyebrow")}</p>
      <h1 className="mt-2 text-3xl font-bold">{t("dashboard.title")}</h1>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="summary-card"><span>{t("dashboard.total")}</span><strong>{stats.total_inspected}</strong></div>
        <div className="summary-card"><span>{t("dashboard.defectRate")}</span><strong>{Math.round((stats.defect_rate || 0) * 100)}%</strong></div>
        <div className="summary-card"><span>{t("dashboard.averageConfidence")}</span><strong>{stats.average_confidence == null ? "—" : `${Math.round(stats.average_confidence * 100)}%`}</strong></div>
        <div className="summary-card"><span>{t("dashboard.commonWeek")}</span><strong className="text-xl">{commonName}</strong></div>
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="chart-card">
          <h2>{t("dashboard.byType")}</h2>
          {classData.length ? (
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={classData}>
                <CartesianGrid stroke="#53697b" strokeDasharray="3 3" />
                <XAxis dataKey="name" tick={{ fill: "#d9e3ea", fontSize: 12 }} interval={0} angle={-20} textAnchor="end" height={70} />
                <YAxis allowDecimals={false} tick={{ fill: "#d9e3ea" }} />
                <Tooltip contentStyle={{ background: "#101c29", border: "1px solid #647889" }} />
                <Legend />
                <Bar dataKey="count" name={t("dashboard.count")} fill="#f28a36" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : <p className="empty-chart">{t("dashboard.noData")}</p>}
        </section>
        <section className="chart-card">
          <h2>{t("dashboard.overTime")}</h2>
          {dailyData.length ? (
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={dailyData}>
                <CartesianGrid stroke="#53697b" strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fill: "#d9e3ea" }} />
                <YAxis allowDecimals={false} tick={{ fill: "#d9e3ea" }} />
                <Tooltip contentStyle={{ background: "#101c29", border: "1px solid #647889" }} />
                <Bar dataKey="count" name={t("dashboard.count")} fill="#70a7c7" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : <p className="empty-chart">{t("dashboard.noData")}</p>}
        </section>
        <section className="chart-card">
          <h2>Shift-wise Comparison</h2>
          {shiftData.length ? (
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={shiftData}>
                <CartesianGrid stroke="#53697b" strokeDasharray="3 3" />
                <XAxis dataKey="shift" tick={{ fill: "#d9e3ea" }} />
                <YAxis allowDecimals={false} tick={{ fill: "#d9e3ea" }} />
                <Tooltip contentStyle={{ background: "#101c29", border: "1px solid #647889" }} />
                <Bar dataKey="count" name="Inspections" fill="#55a78a" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : <p className="empty-chart">{t("dashboard.noData")}</p>}
        </section>
        <section className="chart-card">
          <h2>{t("dashboard.verdictSplit")}</h2>
          {verdictData.some((item) => item.value > 0) ? (
            <ResponsiveContainer width="100%" height={300}>
              <PieChart>
                <Pie data={verdictData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={100} label>
                  {verdictData.map((item, index) => <Cell key={item.name} fill={chartColors[index % chartColors.length]} />)}
                </Pie>
                <Tooltip contentStyle={{ background: "#101c29", border: "1px solid #647889" }} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          ) : <p className="empty-chart">{t("dashboard.noData")}</p>}
        </section>
        <section className="chart-card lg:col-span-2">
          <h2>Active Mill Alerts</h2>
          {alerts.length === 0 ? (
            <p className="mt-3 text-sm text-emerald-400">All quality thresholds are within normal limits.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {alerts.map((a) => (
                <li key={a.id} className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 text-sm text-amber-100">
                  <p className="font-bold">{a.title}</p>
                  <p className="mt-1 text-amber-200/90">{a.message}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
