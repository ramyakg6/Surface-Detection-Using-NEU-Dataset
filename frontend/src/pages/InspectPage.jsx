import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import defectInfo from "../data/defect_info.json";
import { apiRequest, downloadWithAuth } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";
import { useTranslation } from "../i18n/LanguageContext.jsx";
import { useToast } from "../components/Toast.jsx";
import ProtectedImage from "../components/ProtectedImage.jsx";
import VerdictPanel from "../components/VerdictPanel.jsx";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ACCEPTED_TYPES = new Set(["image/jpeg", "image/png"]);
const ACCEPTED_EXTENSIONS = new Set([".jpg", ".jpeg", ".png"]);

const SAMPLE_PRESETS = [
  { id: "scratches", label: "Scratches", file: "/samples/scratches_1.jpg" },
  { id: "patches", label: "Patches", file: "/samples/patches_1.jpg" },
  { id: "pitted_surface", label: "Pitted", file: "/samples/pitted_surface_1.jpg" },
  { id: "inclusion", label: "Inclusion", file: "/samples/inclusion_1.jpg" },
  { id: "crazing", label: "Crazing", file: "/samples/crazing_1.jpg" },
  { id: "rolled-in_scale", label: "Rolled-in", file: "/samples/rolled-in_scale_1.jpg" },
];

function defectIcon(className) {
  if (className === "Scratches") return "〰";
  if (className === "Crazing") return "⌁";
  if (className === "Inclusion") return "◆";
  if (className === "Patches") return "▦";
  if (className === "Pitted surface") return "•••";
  return "◈";
}

function validateFile(file) {
  const extension = file.name.toLowerCase().slice(file.name.lastIndexOf("."));
  return ACCEPTED_EXTENSIONS.has(extension) && ACCEPTED_TYPES.has(file.type);
}

function useImagePreview(file) {
  const [previewUrl, setPreviewUrl] = useState("");
  useEffect(() => {
    if (!file) {
      setPreviewUrl("");
      return undefined;
    }
    const nextUrl = URL.createObjectURL(file);
    setPreviewUrl(nextUrl);
    return () => URL.revokeObjectURL(nextUrl);
  }, [file]);
  return previewUrl;
}

export default function InspectPage() {
  const { token } = useAuth();
  const { language, t } = useTranslation();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const browseRef = useRef(null);
  const cameraRef = useRef(null);
  const [file, setFile] = useState(null);
  const [batchId, setBatchId] = useState("");
  const [shift, setShift] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [backendDown, setBackendDown] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [heatmapOpacity, setHeatmapOpacity] = useState(55);
  const originalPreview = useImagePreview(file);

  function acceptFile(nextFile) {
    if (!nextFile) return;
    if (!validateFile(nextFile)) {
      showToast(t("inspect.validationType"));
      return;
    }
    if (nextFile.size > MAX_FILE_BYTES) {
      showToast(t("inspect.validationSize"));
      return;
    }
    setFile(nextFile);
    setResult(null);
    setBackendDown(false);
    setShowHeatmap(false);
  }

  async function loadSamplePreset(sample) {
    try {
      const response = await fetch(sample.file);
      if (!response.ok) throw new Error("Could not load sample file.");
      const blob = await response.blob();
      const sampleFile = new File([blob], `${sample.id}_sample.jpg`, { type: "image/jpeg" });
      acceptFile(sampleFile);
      showToast(`Loaded ${sample.label} sample. Click 'Run Surface Inspection' to evaluate.`);
    } catch (err) {
      showToast(err.message || "Failed to load sample.");
    }
  }

  useEffect(() => {
    const sampleParam = searchParams.get("sample");
    if (sampleParam) {
      const match = SAMPLE_PRESETS.find((p) => p.id === sampleParam);
      if (match) {
        loadSamplePreset(match);
      }
    }
  }, [searchParams]);

  async function inspect() {
    if (!file) {
      showToast(t("inspect.empty"));
      return;
    }
    const body = new FormData();
    body.append("file", file);
    if (batchId.trim()) body.append("batch_id", batchId.trim());
    if (shift) body.append("shift", shift);
    if (note.trim()) body.append("note", note.trim());
    setBusy(true);
    setBackendDown(false);
    setResult(null);
    try {
      const response = await apiRequest("/api/inspect", { method: "POST", token, body });
      setResult(await response.json());
    } catch (requestError) {
      if (!requestError.status) {
        setBackendDown(true);
      } else {
        showToast(requestError.message || t("common.requestFailed"));
      }
    } finally {
      setBusy(false);
    }
  }

  function handleDrop(event) {
    event.preventDefault();
    setDragging(false);
    acceptFile(event.dataTransfer.files?.[0]);
  }

  function handleZoneKeyDown(event) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      browseRef.current?.click();
    }
  }

  async function download(path, filename) {
    try {
      await downloadWithAuth(path, token, filename);
    } catch (error) {
      showToast(error.message || t("inspect.downloadError"));
    }
  }

  function reset() {
    setFile(null);
    setResult(null);
    setBatchId("");
    setShift("");
    setNote("");
    setBackendDown(false);
    setShowHeatmap(false);
    if (browseRef.current) browseRef.current.value = "";
    if (cameraRef.current) cameraRef.current.value = "";
  }

  const localizedDefect = result ? defectInfo[result.predicted_class] : null;
  const defectDescription = localizedDefect?.[language] || localizedDefect?.en;
  const needsManualCheck = result && (result.confidence < 0.6 || result.num_boxes === 0 || result.is_ambiguous);

  if (backendDown) {
    return (
      <main className="mx-auto flex min-h-[70vh] max-w-7xl items-center justify-center px-4 py-10">
        <section className="max-w-2xl rounded-2xl border border-amber-400 bg-panel p-8 text-center" role="alert">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-full border-2 border-amber-400 text-2xl text-amber-200" aria-hidden="true">!</div>
          <h1 className="mt-5 text-2xl font-bold text-white">{t("inspect.backendDown")}</h1>
          <p className="mt-3 text-base leading-7 text-slate-300">{t("inspect.backendHelp")}</p>
          <button type="button" onClick={() => { setBackendDown(false); if (file) inspect(); }} className="button-primary mt-6">{t("inspect.retry")}</button>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:py-10">
      <div className="max-w-3xl">
        <p className="eyebrow">{t("inspect.eyebrow")}</p>
        <h1 className="mt-2 text-3xl font-bold leading-tight text-white sm:text-4xl">{t("inspect.title")}</h1>
        <p className="mt-3 text-base leading-7 text-slate-300">{t("inspect.subtitle")}</p>
      </div>

      {/* Quick Test Defect Samples Bar */}
      <div className="mt-6 rounded-xl border border-slate-700 bg-panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-accent">Quick Test Samples:</span>
            <span className="text-xs text-slate-400 hidden sm:inline">(Click to load verified NEU-DET defect image)</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {SAMPLE_PRESETS.map((sample) => (
              <button
                key={sample.id}
                type="button"
                onClick={() => loadSamplePreset(sample)}
                className="rounded-lg border border-slate-600 bg-navy px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-accent hover:text-accent transition-colors"
              >
                {sample.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]">
        <section className="rounded-2xl border border-slate-700 bg-panel p-4 sm:p-6">
          <input
            ref={browseRef}
            className="sr-only"
            type="file"
            accept=".jpg,.jpeg,.png,image/jpeg,image/png"
            onChange={(event) => acceptFile(event.target.files?.[0])}
            aria-label={t("inspect.browse")}
          />
          <input
            ref={cameraRef}
            className="sr-only"
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(event) => acceptFile(event.target.files?.[0])}
            aria-label={t("inspect.takePhoto")}
          />
          <div
            className={`drop-zone ${dragging ? "drop-zone-active" : ""}`}
            role="button"
            tabIndex={0}
            onClick={() => browseRef.current?.click()}
            onKeyDown={handleZoneKeyDown}
            onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
          >
            <span className="upload-icon" aria-hidden="true">↑</span>
            <h2 className="mt-4 text-xl font-bold text-white">{t("inspect.uploadTitle")}</h2>
            <p className="mt-2 text-base text-slate-300">{t("inspect.uploadHint")}</p>
          </div>
          <button type="button" className="button-secondary mt-3 w-full" onClick={() => browseRef.current?.click()}>
            {t("inspect.browse")}
          </button>
          <button type="button" className="button-quiet mt-3 w-full border border-slate-600 md:hidden" onClick={() => cameraRef.current?.click()}>
            {t("inspect.takePhoto")}
          </button>

          {file && (
            <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-slate-600 bg-navy/70 px-4 py-3 text-base text-slate-200">
              <span className="break-all font-mono text-sm">{file.name}</span>
              <span className="shrink-0 text-sm text-slate-400">{(file.size / (1024 * 1024)).toFixed(2)} {t("common.megabytes")}</span>
            </div>
          )}

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <label className="field-label" htmlFor="batch-id">{t("inspect.batchLabel")}
              <input id="batch-id" className="field-input mt-2" value={batchId} onChange={(event) => setBatchId(event.target.value)} placeholder={t("inspect.batchPlaceholder")} maxLength={120} />
            </label>
            <label className="field-label" htmlFor="shift">{t("inspect.shiftLabel")}
              <select id="shift" className="field-input mt-2" value={shift} onChange={(event) => setShift(event.target.value)}>
                <option value="">{t("inspect.shiftPlaceholder")}</option>
                <option value="Day">{t("inspect.shifts.day")}</option>
                <option value="Evening">{t("inspect.shifts.evening")}</option>
                <option value="Night">{t("inspect.shifts.night")}</option>
              </select>
            </label>
          </div>
          <label className="field-label mt-4 block" htmlFor="inspection-note">{t("inspect.noteLabel")}
            <textarea id="inspection-note" className="field-input mt-2 min-h-24 resize-y" value={note} onChange={(event) => setNote(event.target.value)} placeholder={t("inspect.notePlaceholder")} maxLength={1000} />
          </label>
          <button type="button" onClick={inspect} className="button-primary mt-5 w-full text-base py-3" disabled={busy || !file}>
            {busy ? <><span className="spinner" aria-hidden="true" />{t("inspect.checking")}</> : t("inspect.submit")}
          </button>
          {busy && <p className="mt-3 text-center text-base text-slate-300" role="status">{t("inspect.checking")}</p>}
        </section>

        <aside className="rounded-2xl border border-slate-700 bg-panel p-4 sm:p-6">
          {result ? (
            <div aria-live="polite">
              <p className="eyebrow">{t("inspect.resultTitle")}</p>
              <div className="mt-4 flex items-center gap-4 rounded-xl border border-accent/70 bg-navy p-4">
                <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-accent/15 text-3xl text-accent" aria-hidden="true">
                  {defectIcon(result.predicted_class)}
                </span>
                <div>
                  <p className="text-sm text-slate-300">{t("inspect.predicted")}</p>
                  <h2 className="text-2xl font-bold text-white">{t(`defects.${result.predicted_class}.name`)}</h2>
                </div>
              </div>
              <div className="mt-5">
                <div className="flex justify-between gap-3 text-base text-slate-200">
                  <span>{t("inspect.confidence")}</span>
                  <strong className="text-emerald-400">{Math.round(result.confidence * 100)}%</strong>
                </div>
                <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-700" role="progressbar" aria-valuenow={Math.round(result.confidence * 100)} aria-valuemin="0" aria-valuemax="100" aria-label={t("inspect.confidence")}>
                  <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${Math.min(100, Math.max(0, result.confidence * 100))}%` }} />
                </div>
              </div>
              {needsManualCheck && (
                <div className="mt-5 rounded-xl border-2 border-amber-400 bg-amber-950/50 p-4 text-amber-100" role="alert">
                  <p className="font-bold">{result.uncertainty_warning ? "⚠️ " + t("inspect.lowConfidence") : t("inspect.lowConfidence")}</p>
                  <p className="mt-1 text-base">{result.uncertainty_warning || t("inspect.lowConfidenceDetail")}</p>
                </div>
              )}
              {defectDescription && (
                <div className="mt-5 rounded-lg border border-slate-600 bg-navy/70 p-4">
                  <p className="text-base leading-7 text-slate-200">{defectDescription.description}</p>
                  <p className="mt-3 text-sm font-bold uppercase tracking-wide text-accent">{t("inspect.lineTip")}</p>
                  <p className="mt-1 text-base leading-7 text-slate-200">{defectDescription.tip}</p>
                </div>
              )}
              <div className="mt-5">
                <label className="flex min-h-touch cursor-pointer items-center gap-3 rounded-lg px-2 text-base font-semibold text-white focus-within:ring-2 focus-within:ring-accent">
                  <input type="checkbox" className="h-5 w-5 accent-[var(--accent)]" checked={showHeatmap} onChange={(event) => setShowHeatmap(event.target.checked)} />
                  {t("inspect.showHeatmap")}
                </label>
                {showHeatmap && (
                  <label htmlFor="heatmap-opacity" className="mt-3 block text-base text-slate-200">
                    {t("inspect.heatmapOpacity")}: {heatmapOpacity}%
                    <input id="heatmap-opacity" type="range" min="10" max="100" value={heatmapOpacity} onChange={(event) => setHeatmapOpacity(Number(event.target.value))} className="mt-2 w-full accent-[var(--accent)]" />
                  </label>
                )}
              </div>
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <figure className="min-w-0">
                  <figcaption className="mb-2 text-base font-semibold text-slate-200">{t("inspect.original")}</figcaption>
                  {originalPreview && <img src={originalPreview} alt={t("inspect.originalAlt")} className="result-image" />}
                </figure>
                <figure className="min-w-0">
                  <figcaption className="mb-2 text-base font-semibold text-slate-200">{showHeatmap ? t("inspect.showHeatmap") : t("inspect.annotated")}</figcaption>
                  <div className="relative overflow-hidden rounded-lg border border-slate-600 bg-navy">
                    <ProtectedImage src={result.annotated_url} alt={t("inspect.annotatedAlt")} className="result-image border-0" />
                    {showHeatmap && (
                      <ProtectedImage
                        src={result.gradcam_url}
                        alt={t("inspect.heatmapAlt")}
                        className="absolute inset-0 h-full w-full border-0 object-contain"
                        style={{ opacity: heatmapOpacity / 100 }}
                      />
                    )}
                  </div>
                </figure>
              </div>
              <div className="mt-5 flex flex-wrap gap-3">
                <button type="button" className="button-secondary" onClick={() => download(`/api/inspections/${result.id}/report.pdf`, `inspection-${result.id}.pdf`)}>{t("inspect.downloadPdf")}</button>
                <button type="button" className="button-secondary" onClick={() => download(`/api/inspections/${result.id}/report.csv`, `inspection-${result.id}.csv`)}>{t("inspect.downloadCsv")}</button>
                <button type="button" className="button-secondary" onClick={() => download(result.annotated_url, `inspection-${result.id}-marked.png`)}>{t("inspect.downloadPng")}</button>
              </div>
              <div className="mt-7 border-t border-slate-700 pt-5">
                <VerdictPanel inspection={result} onUpdated={setResult} compact />
              </div>
              <button type="button" className="button-quiet mt-4 w-full border border-slate-600" onClick={reset}>{t("inspect.another")}</button>
            </div>
          ) : (
            <div className="flex min-h-72 flex-col items-center justify-center text-center">
              <span className="grid h-16 w-16 place-items-center rounded-full border border-slate-600 text-3xl text-steel" aria-hidden="true">◎</span>
              <h2 className="mt-4 text-xl font-bold text-white">{t("inspect.resultTitle")}</h2>
              <p className="mt-2 max-w-sm text-base leading-7 text-slate-300">{t("inspect.empty")}</p>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
