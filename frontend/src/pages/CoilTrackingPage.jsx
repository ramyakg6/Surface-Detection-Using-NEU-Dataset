import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { apiRequest } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";

function CoilQrSvg({ value }) {
  // Deterministic 21x21 QR-style matrix with standard finder patterns for offline coil tagging
  const cells = useMemo(() => {
    const size = 21;
    const grid = Array.from({ length: size }, () => Array(size).fill(false));
    const drawFinder = (r0, c0) => {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 7; c++) {
          const border = r === 0 || r === 6 || c === 0 || c === 6;
          const inner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[r0 + r][c0 + c] = border || inner;
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);
    let seed = 2166136261;
    for (let i = 0; i < value.length; i++) {
      seed = (seed ^ value.charCodeAt(i)) * 16777619;
    }
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const inFinder = (r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8);
        if (!inFinder) {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          grid[r][c] = (seed & 1) === 1;
        }
      }
    }
    return grid;
  }, [value]);

  return (
    <svg viewBox="0 0 21 21" className="h-32 w-32 rounded-lg border border-slate-300 bg-white p-2" role="img" aria-label={`QR tag for ${value}`}>
      {cells.flatMap((row, r) =>
        row.map((on, c) => (on ? <rect key={`${r}-${c}`} x={c} y={r} width="1" height="1" fill="#0f172a" /> : null))
      )}
    </svg>
  );
}

const GRADE_STYLE = {
  PASS: "bg-emerald-600/20 text-emerald-400 border-emerald-500",
  CONDITIONAL: "bg-amber-600/20 text-amber-400 border-amber-500",
  REJECT: "bg-red-600/20 text-red-400 border-red-500",
};

export default function CoilTrackingPage() {
  const { token } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [coils, setCoils] = useState([]);
  const [selected, setSelected] = useState(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const activeCoil = searchParams.get("coil") || "";

  useEffect(() => {
    setLoading(true);
    apiRequest("/api/coils", { token })
      .then((res) => res.json())
      .then((data) => setCoils(data.coils || []))
      .finally(() => setLoading(false));
  }, [token]);

  useEffect(() => {
    if (!activeCoil) {
      setSelected(null);
      return;
    }
    apiRequest(`/api/coils/${encodeURIComponent(activeCoil)}`, { token })
      .then((res) => res.json())
      .then((data) => setSelected(data))
      .catch(() => setSelected(null));
  }, [activeCoil, token]);

  const filtered = coils.filter((c) => c.coil_id.toLowerCase().includes(search.toLowerCase()));

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Coil Tracking & QR Grading</h1>
          <p className="mt-1 text-slate-300">Inspect all strips rolled under a single coil ID with overall coil grade.</p>
        </div>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search Coil ID..."
          className="field-input max-w-xs"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-slate-700 bg-panel p-5">
          <h2 className="text-xl font-bold">Tracked Coils ({filtered.length})</h2>
          {loading ? (
            <p className="mt-4 text-slate-300">Loading coils...</p>
          ) : filtered.length === 0 ? (
            <p className="mt-4 text-slate-300">No coils recorded yet. Enter a Coil ID on the Inspect page.</p>
          ) : (
            <ul className="mt-4 space-y-2">
              {filtered.map((c) => (
                <li key={c.coil_id}>
                  <button
                    type="button"
                    onClick={() => setSearchParams({ coil: c.coil_id })}
                    className={`flex min-h-touch w-full items-center justify-between rounded-xl border p-3 text-left transition ${
                      activeCoil === c.coil_id
                        ? "border-accent bg-accent/15"
                        : "border-slate-700 bg-navy hover:border-slate-500"
                    }`}
                  >
                    <div>
                      <p className="font-bold">{c.coil_id}</p>
                      <p className="text-xs text-slate-300">{c.total_inspections} strip(s) · {c.defect_count} defect(s)</p>
                    </div>
                    <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${GRADE_STYLE[c.grade] || ""}`}>
                      {c.grade}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-slate-700 bg-panel p-6 lg:col-span-2">
          {!selected ? (
            <p className="text-slate-300">Select a coil on the left to view its inspection timeline, grade, and QR tag.</p>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-700 pb-5">
                <div>
                  <p className="text-xs uppercase text-slate-400">Coil Certificate</p>
                  <h2 className="text-2xl font-bold">{selected.coil_id}</h2>
                  <div className="mt-2 flex flex-wrap gap-3 text-sm">
                    <span className={`rounded-full border px-3 py-1 font-bold ${GRADE_STYLE[selected.grade] || ""}`}>
                      Grade: {selected.grade}
                    </span>
                    <span className="text-slate-300">Inspections: {selected.total_inspections}</span>
                    <span className="text-slate-300">Defects: {selected.defect_count}</span>
                  </div>
                </div>
                <div className="flex flex-col items-center gap-2">
                  <CoilQrSvg value={`${window.location.origin}/coils?coil=${encodeURIComponent(selected.coil_id)}`} />
                  <button type="button" onClick={() => window.print()} className="no-print button-secondary text-xs">
                    Print Coil Tag
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-700 text-slate-400">
                      <th className="py-2 pr-3">ID</th>
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Class</th>
                      <th className="py-2 pr-3">Confidence</th>
                      <th className="py-2 pr-3">Verdict</th>
                      <th className="py-2">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selected.items.map((item) => (
                      <tr key={item.id} className="border-b border-slate-800">
                        <td className="py-2 pr-3">#{item.id}</td>
                        <td className="py-2 pr-3">{new Date(item.created_at).toLocaleString()}</td>
                        <td className="py-2 pr-3 font-semibold">{item.predicted_class}</td>
                        <td className="py-2 pr-3">{(item.confidence * 100).toFixed(1)}%</td>
                        <td className="py-2 pr-3">{item.verdict || "Pending"}</td>
                        <td className="py-2">
                          <Link to={`/history/${item.id}`} className="text-accent hover:underline">View</Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
