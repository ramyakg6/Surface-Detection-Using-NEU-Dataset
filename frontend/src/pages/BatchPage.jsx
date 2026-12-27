import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";
import { useToast } from "../components/Toast.jsx";
import { useTranslation } from "../i18n/LanguageContext.jsx";
import ProtectedImage from "../components/ProtectedImage.jsx";
import VerdictPanel from "../components/VerdictPanel.jsx";

const SESSION_KEY = "batch-job-progress";

function readPersistedJob() {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
  } catch {
    return null;
  }
}

export default function BatchPage() {
  const { token } = useAuth();
  const { t } = useTranslation();
  const { showToast } = useToast();
  const fileRef = useRef(null);
  const folderRef = useRef(null);
  const zipRef = useRef(null);
  const [files, setFiles] = useState([]);
  const [zipFile, setZipFile] = useState(null);
  const [batchId, setBatchId] = useState("");
  const [shift, setShift] = useState("");
  const [job, setJob] = useState(readPersistedJob);
  const [busy, setBusy] = useState(false);

  // Persist job state across tab refreshes (cleared when the browser tab is closed).
  useEffect(() => {
    if (job) {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(job));
    } else {
      sessionStorage.removeItem(SESSION_KEY);
    }
  }, [job]);

  // Resume polling if we restored a job that was still in progress.
  useEffect(() => {
    if (job && (job.status === "queued" || job.status === "processing")) {
      setBusy(true);
      poll(job.job_id);
    }
    // Only run on mount — intentionally omit `job` and `poll` from deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function addFiles(selected) {
    const next = Array.from(selected || []).filter((file) => /\.(jpg|jpeg|png)$/i.test(file.name));
    if (next.length !== (selected?.length || 0)) showToast(t("batch.invalidFiles"));
    setFiles((current) => [...current, ...next].slice(0, 100));
  }

  async function submit(event) {
    event.preventDefault();
    if (!files.length && !zipFile) {
      showToast(t("batch.chooseFiles"));
      return;
    }
    const body = new FormData();
    files.forEach((file) => body.append("files", file));
    if (zipFile) body.append("zip_file", zipFile);
    if (batchId.trim()) body.append("batch_id", batchId.trim());
    if (shift) body.append("shift", shift);
    setBusy(true);
    setJob(null);
    sessionStorage.removeItem(SESSION_KEY);
    try {
      const response = await apiRequest("/api/inspect/batch", { method: "POST", token, body });
      const queued = await response.json();
      setJob({ job_id: queued.job_id, status: queued.status, total: queued.total, completed: 0, results: [], errors: [] });
      poll(queued.job_id);
    } catch (error) {
      showToast(error.message || t("common.requestFailed"));
      setBusy(false);
    }
  }

  async function poll(jobId) {
    const timer = window.setInterval(async () => {
      try {
        const response = await apiRequest(`/api/jobs/${jobId}`, { token });
        const next = await response.json();
        setJob(next);
        if (next.status === "completed" || next.status === "failed") {
          window.clearInterval(timer);
          setBusy(false);
        }
      } catch (error) {
        window.clearInterval(timer);
        setBusy(false);
        showToast(error.message || t("batch.statusError"));
      }
    }, 1000);
  }

  async function downloadCsv() {
    if (!job?.results?.length) return;
    const fields = ["id", "created_at", "inspector", "coil_or_batch_id", "line_or_shift", "predicted_class", "confidence", "num_boxes", "verdict", "reviewer_note"];
    const escapeCell = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
    const csvRows = [
      fields,
      ...job.results.map((item) => [
        item.id,
        item.created_at,
        item.inspector,
        item.coil_or_batch_id,
        item.line_or_shift,
        item.predicted_class,
        item.confidence,
        item.num_boxes,
        item.verdict,
        item.reviewer_note,
      ]),
    ];
    const blob = new Blob([csvRows.map((row) => row.map(escapeCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "batch-inspections.csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function updateResult(updated) {
    setJob((current) => ({
      ...current,
      results: current.results.map((item) => item.id === updated.id ? updated : item),
    }));
  }

  const progress = job?.total ? Math.round((job.completed / job.total) * 100) : 0;

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:py-10">
      <p className="eyebrow">{t("batch.eyebrow")}</p>
      <h1 className="mt-2 text-3xl font-bold text-white">{t("batch.title")}</h1>
      <p className="mt-3 max-w-3xl text-base leading-7 text-slate-300">{t("batch.subtitle")}</p>

      <form className="mt-6 rounded-2xl border border-slate-700 bg-panel p-4 sm:p-6" onSubmit={submit}>
        <input ref={fileRef} type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png" multiple className="sr-only" onChange={(event) => addFiles(event.target.files)} />
        <input ref={folderRef} type="file" webkitdirectory="" directory="" multiple className="sr-only" onChange={(event) => addFiles(event.target.files)} />
        <input ref={zipRef} type="file" accept=".zip,application/zip" className="sr-only" onChange={(event) => setZipFile(event.target.files?.[0] || null)} />
        <div className="grid gap-3 sm:grid-cols-3">
          <button type="button" className="drop-zone min-h-44" onClick={() => fileRef.current?.click()}>
            <span className="upload-icon" aria-hidden="true">＋</span>
            <strong className="mt-3 text-lg">{t("batch.chooseImages")}</strong>
            <span className="mt-1 text-base text-slate-300">{t("batch.imagesHint")}</span>
          </button>
          <button type="button" className="drop-zone min-h-44" onClick={() => folderRef.current?.click()}>
            <span className="upload-icon" aria-hidden="true">📁</span>
            <strong className="mt-3 text-lg">Upload Folder</strong>
            <span className="mt-1 text-base text-slate-300">Select a folder of strip images</span>
          </button>
          <button type="button" className="drop-zone min-h-44" onClick={() => zipRef.current?.click()}>
            <span className="upload-icon" aria-hidden="true">ZIP</span>
            <strong className="mt-3 text-lg">{t("batch.chooseZip")}</strong>
            <span className="mt-1 text-base text-slate-300">{t("batch.zipHint")}</span>
          </button>
        </div>
        {(files.length > 0 || zipFile) && (
          <div className="mt-4 rounded-lg border border-slate-600 bg-navy p-4 text-base">
            {zipFile ? <p>{zipFile.name}</p> : <p>{files.length} {t("batch.filesSelected")}</p>}
          </div>
        )}
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="field-label" htmlFor="batch-page-id">{t("batch.batchId")}
            <input id="batch-page-id" className="field-input mt-2" value={batchId} onChange={(event) => setBatchId(event.target.value)} placeholder={t("batch.batchPlaceholder")} />
          </label>
          <label className="field-label" htmlFor="batch-page-shift">{t("batch.shift")}
            <select id="batch-page-shift" className="field-input mt-2" value={shift} onChange={(event) => setShift(event.target.value)}>
              <option value="">{t("batch.chooseShift")}</option>
              <option value="Day">{t("inspect.shifts.day")}</option>
              <option value="Evening">{t("inspect.shifts.evening")}</option>
              <option value="Night">{t("inspect.shifts.night")}</option>
            </select>
          </label>
        </div>
        <button type="submit" className="button-primary mt-5 w-full" disabled={busy}>{busy ? t("batch.running") : t("batch.start")}</button>
      </form>

      {job && (
        <section className="mt-6 rounded-2xl border border-slate-700 bg-panel p-4 sm:p-6" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="eyebrow">{t("batch.progress")}</p>
              <h2 className="mt-2 text-xl font-bold">{job.completed} / {job.total}</h2>
            </div>
            {job.results?.length > 0 && <button type="button" className="button-secondary" onClick={downloadCsv}>{t("batch.downloadCsv")}</button>}
          </div>
          <div className="mt-4 h-4 overflow-hidden rounded-full bg-slate-700" role="progressbar" aria-valuenow={progress} aria-valuemin="0" aria-valuemax="100">
            <div className="h-full bg-accent transition-all" style={{ width: `${progress}%` }} />
          </div>
          {job.errors?.length > 0 && <p className="mt-3 text-base text-amber-200">{job.errors.length} {t("batch.errors")}</p>}
          {job.results?.length > 0 && (
            <div className="mt-5 overflow-x-auto">
              <table className="history-table">
                <thead><tr><th>{t("batch.image")}</th><th>{t("batch.result")}</th><th>{t("batch.confidence")}</th><th>{t("batch.boxes")}</th><th>{t("batch.reviewDecision")}</th></tr></thead>
                <tbody>
                  {job.results.map((item) => (
                    <tr key={item.id}>
                      <td><ProtectedImage src={item.annotated_url} alt={`${t("batch.image")} ${item.id}`} className="history-thumbnail" /></td>
                      <td>{t(`defects.${item.predicted_class}.name`)}</td>
                      <td>{Math.round(item.confidence * 100)}%</td>
                      <td>{item.num_boxes}</td>
                      <td>
                        <span className="verdict-badge">{item.verdict ? t(`inspect.verdict${item.verdict}`) : t("history.pending")}</span>
                        <details className="mt-2">
                          <summary className="cursor-pointer rounded-md px-2 py-2 text-base font-semibold text-accent focus-ring">{t("batch.reviewDecision")}</summary>
                          <div className="min-w-64">
                            <VerdictPanel inspection={item} onUpdated={updateResult} compact />
                          </div>
                        </details>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
