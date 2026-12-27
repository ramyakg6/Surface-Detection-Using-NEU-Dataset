import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { apiRequest } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";
import ProtectedImage from "../components/ProtectedImage.jsx";

export default function ComparePage() {
  const { token } = useAuth();
  const [params] = useSearchParams();
  const idA = params.get("a");
  const idB = params.get("b");
  const [left, setLeft] = useState(null);
  const [right, setRight] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!idA || !idB) return;
    Promise.all([
      apiRequest(`/api/inspections/${idA}`, { token }).then((r) => r.json()),
      apiRequest(`/api/inspections/${idB}`, { token }).then((r) => r.json()),
    ])
      .then(([a, b]) => { setLeft(a); setRight(b); })
      .catch((err) => setError(err.message || "Could not load inspections."));
  }, [idA, idB, token]);

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Compare Inspections</h1>
          <p className="mt-1 text-slate-300">Side-by-side comparison of inspection #{idA} vs #{idB}</p>
        </div>
        <Link to="/history" className="button-secondary">Back to History</Link>
      </div>

      {error && <div className="rounded-xl border border-red-400 bg-red-950/60 p-4 text-red-100">{error}</div>}

      <div className="grid gap-6 md:grid-cols-2">
        {[left, right].map((item, idx) => (
          <section key={idx} className="rounded-2xl border border-slate-700 bg-panel p-5 space-y-4">
            {!item ? (
              <p className="text-slate-300">Loading inspection...</p>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-bold">Inspection #{item.id}</h2>
                  <span className="text-sm text-slate-300">{new Date(item.created_at).toLocaleString()}</span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <p className="mb-1 text-xs uppercase text-slate-400">Annotated Boxes</p>
                    <ProtectedImage src={item.annotated_url} alt={`Annotated ${item.id}`} className="result-image rounded-xl" />
                  </div>
                  <div>
                    <p className="mb-1 text-xs uppercase text-slate-400">Grad-CAM</p>
                    <ProtectedImage src={item.gradcam_url} alt={`Grad-CAM ${item.id}`} className="result-image rounded-xl" />
                  </div>
                </div>
                <dl className="metric-list">
                  <div><dt>Predicted Class</dt><dd>{item.predicted_class}</dd></div>
                  <div><dt>Confidence</dt><dd>{(item.confidence * 100).toFixed(1)}%</dd></div>
                  <div><dt>Boxes</dt><dd>{item.num_boxes}</dd></div>
                  <div><dt>Coil / Batch</dt><dd>{item.coil_or_batch_id || "—"}</dd></div>
                  <div><dt>Shift</dt><dd>{item.line_or_shift || "—"}</dd></div>
                  <div><dt>Verdict</dt><dd>{item.verdict || "Pending"}</dd></div>
                </dl>
              </>
            )}
          </section>
        ))}
      </div>
    </main>
  );
}
