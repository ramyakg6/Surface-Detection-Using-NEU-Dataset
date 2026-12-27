import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { apiRequest, downloadWithAuth } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";
import { useToast } from "../components/Toast.jsx";
import { useTranslation } from "../i18n/LanguageContext.jsx";
import ProtectedImage from "../components/ProtectedImage.jsx";
import VerdictPanel from "../components/VerdictPanel.jsx";

export default function InspectionDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { token } = useAuth();
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [item, setItem] = useState(null);
  const [loading, setLoading] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    load();
  }, [id]);

  async function load() {
    setLoading(true);
    try {
      const response = await apiRequest(`/api/inspections/${id}`, { token });
      setItem(await response.json());
    } catch (error) {
      showToast(error.message || t("common.requestFailed"));
    } finally {
      setLoading(false);
    }
  }

  async function download(path, filename) {
    try {
      await downloadWithAuth(path, token, filename);
    } catch (error) {
      showToast(error.message || t("inspect.downloadError"));
    }
  }

  async function deleteInspection() {
    setDeleting(true);
    try {
      await apiRequest(`/api/inspections/${id}`, { method: "DELETE", token });
      showToast(t("history.deleted"));
      navigate("/history");
    } catch (error) {
      showToast(error.message || t("history.deleteError"));
      setDeleting(false);
    }
  }

  if (loading) return <main className="mx-auto max-w-7xl px-4 py-10"><div className="rounded-xl border border-slate-700 bg-panel p-8 text-center" role="status">{t("history.loading")}</div></main>;
  if (!item) return (
    <main className="mx-auto max-w-7xl px-4 py-10">
      <h1 className="text-2xl font-bold">{t("history.notFound")}</h1>
      <Link className="button-secondary mt-5 inline-flex" to="/history">{t("history.back")}</Link>
    </main>
  );

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:py-10">
      <Link className="button-quiet border border-slate-600" to="/history">← {t("history.back")}</Link>
      <p className="eyebrow mt-6">{t("history.detailEyebrow")}</p>
      <h1 className="mt-2 text-3xl font-bold">{t(`defects.${item.predicted_class}.name`)}</h1>
      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.65fr)]">
        <section className="rounded-2xl border border-slate-700 bg-panel p-4 sm:p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <figure>
              <figcaption className="mb-2 font-semibold">{t("inspect.original")}</figcaption>
              <ProtectedImage src={item.image_url} alt={`${t("inspect.originalAlt")} ${item.id}`} className="result-image" />
            </figure>
            <figure>
              <figcaption className="mb-2 font-semibold">{t("inspect.annotated")}</figcaption>
              <ProtectedImage src={item.annotated_url} alt={`${t("inspect.annotatedAlt")} ${item.id}`} className="result-image" />
            </figure>
          </div>
          <dl className="mt-6 grid gap-4 sm:grid-cols-2">
            <div><dt className="text-sm text-slate-400">{t("history.date")}</dt><dd className="mt-1 text-base">{new Date(item.created_at).toLocaleString()}</dd></div>
            <div><dt className="text-sm text-slate-400">{t("history.inspector")}</dt><dd className="mt-1 text-base">{item.inspector}</dd></div>
            <div><dt className="text-sm text-slate-400">{t("history.batch")}</dt><dd className="mt-1 text-base">{item.coil_or_batch_id || "—"}</dd></div>
            <div><dt className="text-sm text-slate-400">{t("history.shift")}</dt><dd className="mt-1 text-base">{item.line_or_shift || "—"}</dd></div>
            <div><dt className="text-sm text-slate-400">{t("history.confidence")}</dt><dd className="mt-1 text-base">{Math.round(item.confidence * 100)}%</dd></div>
            <div><dt className="text-sm text-slate-400">{t("history.boxes")}</dt><dd className="mt-1 text-base">{item.num_boxes}</dd></div>
          </dl>
          {item.inspection_note && <div className="mt-5 rounded-lg border border-slate-600 p-4"><p className="text-sm text-slate-400">{t("inspect.noteLabel")}</p><p className="mt-1 text-base">{item.inspection_note}</p></div>}
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" className="button-secondary" onClick={() => download(`/api/inspections/${item.id}/report.pdf`, `inspection-${item.id}.pdf`)}>{t("inspect.downloadPdf")}</button>
            <button type="button" className="button-secondary" onClick={() => download(`/api/inspections/${item.id}/report.csv`, `inspection-${item.id}.csv`)}>{t("inspect.downloadCsv")}</button>
            <button type="button" className="button-secondary" onClick={() => download(item.annotated_url, `inspection-${item.id}-marked.png`)}>{t("inspect.downloadPng")}</button>
            {confirmDelete ? (
              <>
                <button
                  type="button"
                  className="button-primary border-rose-600 bg-rose-600 text-white hover:bg-rose-500"
                  disabled={deleting}
                  onClick={deleteInspection}
                >
                  {deleting ? t("history.deleting") : t("history.confirmDelete")}
                </button>
                <button
                  type="button"
                  className="button-quiet border border-slate-600"
                  disabled={deleting}
                  onClick={() => setConfirmDelete(false)}
                >
                  {t("history.cancelDelete")}
                </button>
              </>
            ) : (
              <button
                type="button"
                className="button-secondary border-rose-500/50 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20"
                onClick={() => setConfirmDelete(true)}
              >
                {t("history.delete")}
              </button>
            )}
          </div>
        </section>
        <VerdictPanel inspection={item} onUpdated={setItem} />
      </div>
    </main>
  );
}
