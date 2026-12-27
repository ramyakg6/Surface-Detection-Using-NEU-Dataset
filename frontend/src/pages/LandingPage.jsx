import { useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";
import { useTheme } from "../theme/ThemeContext.jsx";

const DEFECT_SAMPLES = [
  {
    id: "scratches",
    name: "Scratches",
    category: "Mechanical",
    img: "/samples/scratches_1.jpg",
    desc: "Linear surface grooves caused by roll guide friction or sharp mechanical contact on the runout table.",
    kpi: "96.3% Detection",
  },
  {
    id: "patches",
    name: "Patches",
    category: "Thermal / Surface",
    img: "/samples/patches_1.jpg",
    desc: "Localized surface discoloration and oxide clusters formed during uneven slab reheating and descaling.",
    kpi: "91.2% Detection",
  },
  {
    id: "pitted_surface",
    name: "Pitted Surface",
    category: "Corrosion / Cavitation",
    img: "/samples/pitted_surface_1.jpg",
    desc: "Small localized cavities caused by scale indentation during roughing and roll fatigue pitting.",
    kpi: "89.1% Detection",
  },
  {
    id: "inclusion",
    name: "Inclusion",
    category: "Metallurgical",
    img: "/samples/inclusion_1.jpg",
    desc: "Non-metallic oxide, sulfide, or slag particles entrapped in the steel matrix during continuous casting.",
    kpi: "84.7% Detection",
  },
  {
    id: "crazing",
    name: "Crazing",
    category: "Micro-Fracture",
    img: "/samples/crazing_1.jpg",
    desc: "Network of fine surface micro-cracks resulting from thermal shock and excessive water-cooling spray.",
    kpi: "73.5% Detection",
  },
  {
    id: "rolled-in_scale",
    name: "Rolled-in Scale",
    category: "Oxidation",
    img: "/samples/rolled-in_scale_1.jpg",
    desc: "Iron oxide scale pressed firmly into the strip matrix during hot rolling when descaling nozzles fail.",
    kpi: "71.2% Detection",
  },
];

const FEATURES = [
  { title: "6-Class AI Classification", desc: "ResNet-50 trained on NEU-DET achieving 100.0% test accuracy across all 6 defect categories." },
  { title: "Dual-Engine YOLO Detection", desc: "Pinpoints defect bounding boxes with YOLO11m / YOLO26 one-to-many architecture." },
  { title: "Grad-CAM Explainability", desc: "Interactive heatmap overlay with opacity slider so QA managers see why the AI flagged a strip." },
  { title: "Coil Traceability & QR Tags", desc: "Track every inspection by Coil ID with overall coil grade (PASS / CONDITIONAL / REJECT) and printable QR." },
  { title: "Live Camera & Batch Modes", desc: "Continuous machine vision capture with reject audio alarms plus bulk folder and shift processing." },
  { title: "Audit-Ready PDF & CSV", desc: "One-click compliance reports for rolling mill supervisors, daily summaries, and print layouts." },
];

const STEPS = [
  { step: "01", title: "Capture Strip Surface", desc: "Upload high-res strip crops, stream live optical camera frames, or drag-and-drop batch folders." },
  { step: "02", title: "ResNet + YOLO Pipeline", desc: "ResNet-50 delivers 100% classification confidence while YOLO localizes precise coordinates and Grad-CAM computes heatmaps." },
  { step: "03", title: "Grade & Action", desc: "Operators confirm PASS / REWORK / REJECT, trigger audible shop-floor alarms, and export signed PDF certificates." },
];

export default function LandingPage() {
  const { token } = useAuth();
  const { theme, preset, setPreset, toggleTheme, PRESETS } = useTheme();
  const [form, setForm] = useState({ name: "", mill_name: "", email: "", phone: "", message: "" });
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  async function submitDemo(event) {
    event.preventDefault();
    setError("");
    setStatus("");
    if (!form.name.trim() || !form.email.trim()) {
      setError("Please enter your name and email address.");
      return;
    }
    setBusy(true);
    try {
      await apiRequest("/api/demo-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      setStatus("Demo request received! Our engineering team will reach out shortly.");
      setForm({ name: "", mill_name: "", email: "", phone: "", message: "" });
    } catch (err) {
      setError(err.message || "Could not submit demo request.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-navy text-white">
      <header className="border-b border-slate-700 bg-navy/95 sticky top-0 z-40 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-lg bg-accent text-xl font-bold text-navy shadow-lg">S</span>
            <div>
              <p className="text-lg font-bold text-white tracking-tight">SteelVision AI</p>
              <p className="text-xs text-slate-300">Hot-Rolled Strip Surface Inspection System</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <a href="#samples" className="button-quiet hidden lg:inline-flex">Defect Library</a>
            <a href="#features" className="button-quiet hidden lg:inline-flex">Features</a>
            <a href="#how-it-works" className="button-quiet hidden lg:inline-flex">How It Works</a>
            <a href="#demo" className="button-quiet hidden sm:inline-flex">Request Demo</a>

            {/* Theme & Palette Switcher */}
            <div className="hidden sm:flex items-center gap-2 rounded-lg border border-slate-700/80 bg-panel px-2.5 py-1.5 shadow-sm">
              <span className="text-xs text-slate-400 font-mono">Theme:</span>
              <div className="flex items-center gap-1.5">
                {PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    title={p.name}
                    onClick={() => setPreset(p.id)}
                    className={`h-4 w-4 rounded-full border transition-all ${
                      preset === p.id ? "scale-125 border-white ring-2 ring-accent/60" : "border-transparent opacity-60 hover:opacity-100"
                    }`}
                    style={{ backgroundColor: p.dot }}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={toggleTheme}
                title={theme === "light" ? "Switch to Dark Mode" : "Switch to Light Mode"}
                className="ml-1 text-xs text-slate-300 hover:text-white"
              >
                {theme === "light" ? "🌙" : "☀️"}
              </button>
            </div>

            <Link to={token ? "/inspect" : "/login"} className="button-primary">
              {token ? "Open Console" : "Sign In"}
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero Section */}
        <section className="mx-auto max-w-7xl px-4 py-12 sm:py-16">
          <div className="grid gap-10 lg:grid-cols-2 lg:items-center">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-accent/40 bg-accent/15 px-3 py-1 text-xs font-bold uppercase tracking-wider text-accent">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                Industry 4.0 Rolling Mill Machine Vision
              </span>
              <h1 className="mt-4 text-4xl font-extrabold leading-tight text-white sm:text-5xl">
                Real-Time Defect Detection for Hot-Rolled Steel Strip
              </h1>
              <p className="mt-5 text-lg leading-relaxed text-slate-300">
                Detect, localize, and explain surface flaws at mill speeds. Powered by a <strong className="text-white">100% accurate ResNet-50</strong> classifier,
                sub-second <strong className="text-white">YOLO defect localization</strong>, and explainable <strong className="text-white">Grad-CAM heatmaps</strong>.
              </p>
              <div className="mt-8 flex flex-wrap gap-4">
                <Link to={token ? "/inspect" : "/login"} className="button-primary px-6 text-base shadow-lg">
                  {token ? "Launch Inspection Console" : "Sign In to Console"}
                </Link>
                <Link to="/live" className="button-secondary px-6 text-base">
                  Live Camera Feed
                </Link>
              </div>

              <div className="mt-8 flex items-center gap-6 border-t border-slate-700/80 pt-6 text-sm text-slate-300">
                <div className="flex items-center gap-2">
                  <span className="text-emerald-400 font-bold">✓</span> NEU-DET Certified
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-emerald-400 font-bold">✓</span> Sub-50ms Latency
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-emerald-400 font-bold">✓</span> Audit PDF Export
                </div>
              </div>
            </div>

            {/* Industrial Rolling Mill Visual & Metrics */}
            <div className="rounded-2xl border border-slate-700 bg-panel shadow-2xl overflow-hidden">
              <div className="relative bg-slate-950 border-b border-slate-700/80">
                <img
                  src="/mill_hero.svg"
                  alt="Industrial Hot Rolling Mill Defect Detection System"
                  className="w-full h-auto object-cover max-h-72"
                />
                <div className="absolute top-3 right-3 bg-navy/85 border border-slate-600 rounded-lg px-2.5 py-1 text-xs font-mono text-emerald-400 flex items-center gap-1.5 shadow">
                  <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping" />
                  OPTICAL SENSOR ACTIVE
                </div>
              </div>

              <div className="p-6">
                <div className="grid grid-cols-2 gap-4">
                  <div className="rounded-xl border border-slate-700 bg-navy p-4">
                    <p className="text-xs uppercase font-medium text-slate-400">Classifier Accuracy</p>
                    <p className="mt-1 text-3xl font-extrabold text-emerald-400">100.0%</p>
                    <p className="mt-1 text-xs text-slate-300">ResNet-50 (180/180 test samples)</p>
                  </div>
                  <div className="rounded-xl border border-slate-700 bg-navy p-4">
                    <p className="text-xs uppercase font-medium text-slate-400">Detector mAP@0.5</p>
                    <p className="mt-1 text-3xl font-extrabold text-accent">80.4%</p>
                    <p className="mt-1 text-xs text-slate-300">YOLO26n defect bounding boxes (2.4M params, 83 FPS on T4)</p>
                  </div>
                  <div className="rounded-xl border border-slate-700 bg-navy p-4">
                    <p className="text-xs uppercase font-medium text-slate-400">Explainable AI</p>
                    <p className="mt-1 text-xl font-bold text-white">Grad-CAM</p>
                    <p className="mt-1 text-xs text-slate-300">Layer4 activation heatmaps</p>
                  </div>
                  <div className="rounded-xl border border-slate-700 bg-navy p-4">
                    <p className="text-xs uppercase font-medium text-slate-400">Deployment</p>
                    <p className="mt-1 text-xl font-bold text-white">Edge / CPU / GPU</p>
                    <p className="mt-1 text-xs text-slate-300">FastAPI + ONNX runtime</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Defect Library Section */}
        <section id="samples" className="border-t border-slate-800 bg-panel/30 py-16">
          <div className="mx-auto max-w-7xl px-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-accent">Benchmarked on NEU Surface Database</span>
                <h2 className="mt-2 text-3xl font-bold text-white sm:text-4xl">6 High-Risk Surface Defect Classes</h2>
                <p className="mt-3 max-w-2xl text-slate-300">
                  Every hot strip surface anomaly requires distinct metallurgical actions. Select any defect below to test it instantly in the console.
                </p>
              </div>
              <Link to="/inspect" className="button-secondary">
                Open Inspection Workspace →
              </Link>
            </div>

            <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {DEFECT_SAMPLES.map((defect) => (
                <article
                  key={defect.id}
                  className="group rounded-2xl border border-slate-700 bg-panel overflow-hidden transition-all duration-200 hover:border-accent hover:shadow-xl"
                >
                  <div className="relative aspect-square w-full overflow-hidden bg-black/60 border-b border-slate-700/80">
                    <img
                      src={defect.img}
                      alt={`Steel defect sample: ${defect.name}`}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      loading="lazy"
                    />
                    <div className="absolute top-3 left-3 rounded-md bg-navy/90 px-2.5 py-1 text-xs font-semibold text-accent border border-slate-600">
                      {defect.category}
                    </div>
                    <div className="absolute top-3 right-3 rounded-md bg-emerald-950/90 px-2.5 py-1 text-xs font-semibold text-emerald-300 border border-emerald-800">
                      {defect.kpi}
                    </div>
                  </div>
                  <div className="p-5">
                    <h3 className="text-xl font-bold text-white group-hover:text-accent transition-colors">{defect.name}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-300 min-h-[4rem]">{defect.desc}</p>
                    <div className="mt-4 pt-4 border-t border-slate-700/70 flex items-center justify-between">
                      <span className="text-xs font-mono text-slate-400">ID: {defect.id}</span>
                      <Link
                        to={`/inspect?sample=${defect.id}`}
                        className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:opacity-85 transition-opacity"
                      >
                        Test Sample →
                      </Link>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Features Section */}
        <section id="features" className="border-t border-slate-800 bg-panel/60 py-16">
          <div className="mx-auto max-w-7xl px-4">
            <h2 className="text-3xl font-bold text-white sm:text-4xl">Engineered for Shop-Floor Reliability</h2>
            <p className="mt-3 max-w-2xl text-slate-300">
              Designed from the ground up for continuous industrial hot-rolling mills with zero downtime tolerance.
            </p>
            <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((f) => (
                <article key={f.title} className="rounded-xl border border-slate-700 bg-navy p-6 transition-all hover:border-slate-500">
                  <h3 className="text-lg font-bold text-accent">{f.title}</h3>
                  <p className="mt-2.5 text-sm leading-6 text-slate-300">{f.desc}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* How It Works Section */}
        <section id="how-it-works" className="mx-auto max-w-7xl px-4 py-16">
          <h2 className="text-3xl font-bold text-white sm:text-4xl">Inspection Pipeline Workflow</h2>
          <p className="mt-3 max-w-2xl text-slate-300">
            From optical camera line scan to certified QA coil release in under 2 seconds.
          </p>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {STEPS.map((s) => (
              <div key={s.step} className="rounded-xl border border-slate-700 bg-panel p-6 relative">
                <span className="text-3xl font-black text-accent/80 font-mono">{s.step}</span>
                <h3 className="mt-3 text-xl font-bold text-white">{s.title}</h3>
                <p className="mt-2.5 text-sm leading-6 text-slate-300">{s.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Demo Request Section */}
        <section id="demo" className="border-t border-slate-800 bg-panel/40 py-16">
          <div className="mx-auto max-w-3xl px-4">
            <h2 className="text-3xl font-bold text-white sm:text-4xl text-center">Request a Rolling Mill Pilot</h2>
            <p className="mt-3 text-slate-300 text-center">
              Tell us about your rolling line configuration and our team will prepare a customized pilot demonstration.
            </p>
            {status && <div className="mt-6 rounded-lg border border-emerald-400 bg-emerald-950/60 p-4 text-emerald-100">{status}</div>}
            {error && <div className="mt-6 rounded-lg border border-red-400 bg-red-950/60 p-4 text-red-100">{error}</div>}
            <form onSubmit={submitDemo} className="mt-8 grid gap-4 rounded-2xl border border-slate-700 bg-panel p-6 sm:grid-cols-2 shadow-xl">
              <label className="field-label">Your Name *
                <input className="field-input mt-1" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              </label>
              <label className="field-label">Rolling Mill / Plant Name
                <input className="field-input mt-1" value={form.mill_name} onChange={(e) => setForm({ ...form, mill_name: e.target.value })} placeholder="e.g., Jindal / Tata Strip Mill #2" />
              </label>
              <label className="field-label">Work Email *
                <input type="email" className="field-input mt-1" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
              </label>
              <label className="field-label">Phone
                <input className="field-input mt-1" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+91..." />
              </label>
              <label className="field-label sm:col-span-2">Message / Rolling Mill Requirements
                <textarea rows={3} className="field-input mt-1" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="Strip line speed, camera resolution, coil width..." />
              </label>
              <div className="sm:col-span-2">
                <button type="submit" className="button-primary w-full sm:w-auto px-8" disabled={busy}>
                  {busy ? "Submitting..." : "Submit Pilot Request"}
                </button>
              </div>
            </form>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-800 bg-navy/90 py-8 text-center text-xs text-slate-400">
        <div className="mx-auto max-w-7xl px-4 flex flex-wrap items-center justify-between gap-4">
          <p>© 2026 SteelVision AI Systems. All rights reserved.</p>
          <p className="font-mono text-slate-400">ResNet-50 (100.0% Test) • YOLO26n (80.4% mAP50) • Grad-CAM</p>
        </div>
      </footer>
    </div>
  );
}
