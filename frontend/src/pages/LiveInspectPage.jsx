import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";
import ProtectedImage from "../components/ProtectedImage.jsx";

const SAMPLE_PRESETS = [
  { id: "scratches", label: "Scratches", file: "/samples/scratches_1.jpg" },
  { id: "patches", label: "Patches", file: "/samples/patches_1.jpg" },
  { id: "pitted_surface", label: "Pitted", file: "/samples/pitted_surface_1.jpg" },
  { id: "inclusion", label: "Inclusion", file: "/samples/inclusion_1.jpg" },
  { id: "crazing", label: "Crazing", file: "/samples/crazing_1.jpg" },
  { id: "rolled-in_scale", label: "Rolled-in", file: "/samples/rolled-in_scale_1.jpg" },
];

function playRejectBeep() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.value = 620;
    gain.gain.value = 0.18;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    // Ignore audio errors when autoplay policy blocks sound.
  }
}

export default function LiveInspectPage() {
  const { token } = useAuth();
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const reticleRef = useRef(null);
  const fileInputRef = useRef(null);
  const streamRef = useRef(null);
  const [streaming, setStreaming] = useState(false);
  const [autoCapture, setAutoCapture] = useState(false);
  const [cropToReticle, setCropToReticle] = useState(true);
  const [intervalSec, setIntervalSec] = useState(3);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [batchId, setBatchId] = useState("");
  const [shift, setShift] = useState("Line-1 / Day");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [currentTimeStr, setCurrentTimeStr] = useState(new Date().toLocaleTimeString());

  useEffect(() => {
    const clock = setInterval(() => setCurrentTimeStr(new Date().toLocaleTimeString()), 1000);
    return () => clearInterval(clock);
  }, []);

  async function startCamera() {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setStreaming(true);
    } catch (err) {
      setError("Could not access camera: " + (err.message || "Permission denied") + ". You can still test with sample frames or upload below.");
    }
  }

  function stopCamera() {
    setAutoCapture(false);
    setStreaming(false);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }

  useEffect(() => () => stopCamera(), []);

  async function runInspectionBlob(blob, filename) {
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.append("file", blob, filename);
      if (batchId.trim()) form.append("batch_id", batchId.trim());
      if (shift.trim()) form.append("shift", shift.trim());
      const res = await apiRequest("/api/inspect", { method: "POST", token, body: form });
      const data = await res.json();
      setResult(data);
      const isDefect = data.is_defect !== false;
      if (isDefect && soundEnabled && data.confidence >= 0.65) {
        playRejectBeep();
      }
    } catch (err) {
      setError(err.message || "Live inspection failed.");
    } finally {
      setBusy(false);
    }
  }

  async function captureAndInspect() {
    if (!videoRef.current || !canvasRef.current || busy) return;
    const video = videoRef.current;
    if (!video.videoWidth || !video.videoHeight) return;
    const canvas = canvasRef.current;

    let sx = 0;
    let sy = 0;
    let sw = video.videoWidth;
    let sh = video.videoHeight;

    if (cropToReticle && reticleRef.current) {
      const vRect = video.getBoundingClientRect();
      const rRect = reticleRef.current.getBoundingClientRect();
      if (vRect.width > 0 && vRect.height > 0) {
        const videoAspect = video.videoWidth / video.videoHeight;
        const elemAspect = vRect.width / vRect.height;
        let renderW = vRect.width;
        let renderH = vRect.height;
        let offsetX = 0;
        let offsetY = 0;

        if (elemAspect > videoAspect) {
          renderH = vRect.height;
          renderW = renderH * videoAspect;
          offsetX = (vRect.width - renderW) / 2;
        } else {
          renderW = vRect.width;
          renderH = renderW / videoAspect;
          offsetY = (vRect.height - renderH) / 2;
        }

        const renderedLeft = vRect.left + offsetX;
        const renderedTop = vRect.top + offsetY;
        const scaleX = video.videoWidth / renderW;
        const scaleY = video.videoHeight / renderH;

        const cropX = Math.max(0, Math.round((rRect.left - renderedLeft) * scaleX));
        const cropY = Math.max(0, Math.round((rRect.top - renderedTop) * scaleY));
        const cropRight = Math.min(video.videoWidth, Math.round((rRect.right - renderedLeft) * scaleX));
        const cropBottom = Math.min(video.videoHeight, Math.round((rRect.bottom - renderedTop) * scaleY));
        const cropW = cropRight - cropX;
        const cropH = cropBottom - cropY;

        if (cropW >= 32 && cropH >= 32) {
          sx = cropX;
          sy = cropY;
          sw = cropW;
          sh = cropH;
        }
      }
    }

    canvas.width = sw;
    canvas.height = sh;
    canvas.getContext("2d").drawImage(video, sx, sy, sw, sh, 0, 0, sw, sh);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (!blob) return;
    await runInspectionBlob(blob, `live_${Date.now()}.jpg`);
  }

  async function handleFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file || busy) return;
    await runInspectionBlob(file, file.name);
    e.target.value = "";
  }

  async function triggerSample(sample) {
    if (busy) return;
    try {
      const response = await fetch(sample.file);
      const blob = await response.blob();
      await runInspectionBlob(blob, `${sample.id}_live_sample.jpg`);
    } catch (err) {
      setError("Failed to load sample: " + err.message);
    }
  }

  useEffect(() => {
    if (!streaming || !autoCapture) return;
    const timer = window.setInterval(captureAndInspect, intervalSec * 1000);
    return () => window.clearInterval(timer);
  }, [streaming, autoCapture, intervalSec, batchId, shift, soundEnabled, cropToReticle]);

  const verdictStatus = !result
    ? null
    : result.confidence >= 0.75
    ? "REJECT"
    : result.confidence >= 0.50
    ? "REVIEW"
    : "PASS";

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-accent font-mono">OPTICAL QC STATION #01</span>
          <h1 className="mt-1 text-3xl font-extrabold text-white">Live Strip Inspection</h1>
          <p className="mt-1 text-slate-300">Continuous machine vision feed with auto-capture, reject audio alarm, and instant sample triggers.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {!streaming ? (
            <button type="button" onClick={startCamera} className="button-primary">Start Camera</button>
          ) : (
            <button type="button" onClick={stopCamera} className="button-secondary">Stop Camera</button>
          )}
          <button
            type="button"
            disabled={!streaming || busy}
            onClick={captureAndInspect}
            className="button-primary"
          >
            {busy ? "Analyzing..." : "Capture Now"}
          </button>
          <input ref={fileInputRef} type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png" className="sr-only" onChange={handleFileUpload} />
          <button type="button" disabled={busy} onClick={() => fileInputRef.current?.click()} className="button-secondary">
            Upload Test Frame
          </button>
        </div>
      </div>

      {/* Quick Test Sample Strip */}
      <div className="rounded-xl border border-slate-700 bg-panel p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-accent">Simulate Live Strip Defect:</span>
            <span className="text-xs text-slate-400 hidden sm:inline">(Feed verified defect frames directly to the AI engine)</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {SAMPLE_PRESETS.map((sample) => (
              <button
                key={sample.id}
                type="button"
                disabled={busy}
                onClick={() => triggerSample(sample)}
                className="rounded-lg border border-slate-600 bg-navy px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-accent hover:text-accent transition-colors disabled:opacity-50"
              >
                {sample.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && <div className="rounded-xl border border-red-400 bg-red-950/60 p-4 text-red-100">{error}</div>}

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-slate-700 bg-panel p-5 lg:col-span-2 shadow-xl">
          {/* Machine Vision Camera Viewport with HUD Overlay */}
          <div className="relative overflow-hidden rounded-xl border border-slate-700 bg-black">
            <video ref={videoRef} autoPlay playsInline muted className="h-80 w-full object-contain sm:h-96" />
            
            {/* Machine Vision HUD Brackets & Metadata */}
            <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4 font-mono text-xs">
              <div className="flex items-center justify-between text-emerald-400/90 drop-shadow">
                <div className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full ${streaming ? "bg-emerald-400 animate-pulse" : "bg-red-400"}`} />
                  <span>{streaming ? "LIVE FEED: CAM-01 [ACTIVE]" : "FEED: STANDBY"}</span>
                </div>
                <span>{currentTimeStr}</span>
              </div>

              {/* Viewport Reticle Brackets */}
              <div
                ref={reticleRef}
                className={`relative mx-auto my-auto h-48 w-64 sm:h-56 sm:w-72 rounded border transition-colors ${
                  cropToReticle ? "border-accent/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" : "border-accent/40"
                }`}
              >
                <div className="absolute top-0 left-0 h-3 w-3 border-t-2 border-l-2 border-accent" />
                <div className="absolute top-0 right-0 h-3 w-3 border-t-2 border-r-2 border-accent" />
                <div className="absolute bottom-0 left-0 h-3 w-3 border-b-2 border-l-2 border-accent" />
                <div className="absolute bottom-0 right-0 h-3 w-3 border-b-2 border-r-2 border-accent" />
                {cropToReticle && (
                  <span className="absolute -top-5 left-0 rounded bg-black/75 px-1.5 py-0.5 text-[10px] text-accent">
                    ROI CROP ACTIVE
                  </span>
                )}
                <div className="absolute inset-0 flex items-center justify-center text-accent/30 text-lg">+</div>
              </div>

              <div className="flex items-center justify-between text-slate-400 drop-shadow">
                <span>INSPECTION ENGINE: RESNET-50 + YOLO11</span>
                <span>FOV: 200x200mm STRIP</span>
              </div>
            </div>

            {!streaming && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 p-6 text-center text-slate-300">
                <p className="text-lg font-semibold text-white">Camera is in Standby</p>
                <p className="mt-1 max-w-sm text-sm text-slate-400">
                  Click &quot;Start Camera&quot; for real-time video, or click one of the &quot;Simulate Live Strip Defect&quot; buttons above for instant verification.
                </p>
              </div>
            )}
          </div>

          <canvas ref={canvasRef} className="hidden" />

          {/* Controls Bar */}
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="field-label text-sm">Coil / Batch ID
              <input className="field-input mt-1" value={batchId} onChange={(e) => setBatchId(e.target.value)} placeholder="COIL-101" />
            </label>
            <label className="field-label text-sm">Line / Shift
              <input className="field-input mt-1" value={shift} onChange={(e) => setShift(e.target.value)} />
            </label>
            <label className="field-label text-sm">Auto-capture Rate
              <select className="field-input mt-1" value={intervalSec} onChange={(e) => setIntervalSec(Number(e.target.value))}>
                <option value={2}>Every 2 seconds</option>
                <option value={3}>Every 3 seconds</option>
                <option value={5}>Every 5 seconds</option>
                <option value={10}>Every 10 seconds</option>
              </select>
            </label>
            <div className="flex flex-col justify-end gap-2">
              <button
                type="button"
                disabled={!streaming}
                onClick={() => setAutoCapture((v) => !v)}
                className={autoCapture ? "button-primary" : "button-secondary"}
              >
                {autoCapture ? "Auto-Capture: ON" : "Auto-Capture: OFF"}
              </button>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-6">
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-300">
              <input type="checkbox" checked={cropToReticle} onChange={(e) => setCropToReticle(e.target.checked)} className="h-5 w-5 accent-[var(--accent)]" />
              Crop capture to center reticle box (ignores hands/background)
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-300">
              <input type="checkbox" checked={soundEnabled} onChange={(e) => setSoundEnabled(e.target.checked)} className="h-5 w-5 accent-[var(--accent)]" />
              Audible buzzer alarm on high-confidence defect
            </label>
          </div>
        </section>

        {/* Live Verdict Panel */}
        <section className="rounded-2xl border border-slate-700 bg-panel p-5 shadow-xl">
          <h2 className="text-xl font-bold text-white">Live Inspection Verdict</h2>
          {!result ? (
            <div className="mt-8 flex flex-col items-center justify-center text-center text-slate-400 py-10">
              <span className="grid h-12 w-12 place-items-center rounded-full border border-slate-700 text-2xl text-slate-400 mb-3">⧖</span>
              <p className="font-medium text-white">Awaiting Capture Frame</p>
              <p className="mt-1 text-xs text-slate-400 max-w-xs">Capture a live frame or click a sample defect button to see AI bounding boxes and classification.</p>
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              <div className={`rounded-xl border p-4 text-center text-2xl font-black tracking-wide ${
                verdictStatus === "PASS"
                  ? "border-emerald-500 bg-emerald-600/20 text-emerald-400"
                  : verdictStatus === "REJECT"
                  ? "border-red-500 bg-red-600/20 text-red-400 shadow-lg shadow-red-500/10"
                  : "border-amber-500 bg-amber-600/20 text-amber-400"
              }`}>
                {verdictStatus}
              </div>
              {result.annotated_url && (
                <div className="relative rounded-xl border border-slate-700 overflow-hidden bg-black">
                  <ProtectedImage src={result.annotated_url} alt="Live detection result" className="h-44 w-full object-contain" />
                  <div className="absolute bottom-2 right-2 bg-black/80 px-2 py-0.5 rounded text-[10px] font-mono text-emerald-400">
                    {result.num_boxes} BOXES LOCALIZED
                  </div>
                </div>
              )}
              <dl className="metric-list">
                <div><dt>Classified Defect</dt><dd className="font-bold text-accent">{result.predicted_class}</dd></div>
                <div><dt>Confidence</dt><dd className="text-emerald-400 font-semibold">{(result.confidence * 100).toFixed(1)}%</dd></div>
                <div><dt>Bounding Boxes</dt><dd>{result.num_boxes}</dd></div>
                <div><dt>Record ID</dt><dd className="font-mono">#{result.id}</dd></div>
              </dl>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
