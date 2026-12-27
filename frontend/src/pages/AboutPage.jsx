import { useEffect, useState } from "react";
import { apiRequest } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";
import { useToast } from "../components/Toast.jsx";
import { useTranslation } from "../i18n/LanguageContext.jsx";

const samples = {
  Crazing: "/samples/crazing_1.jpg",
  Inclusion: "/samples/inclusion_1.jpg",
  Patches: "/samples/patches_1.jpg",
  "Pitted surface": "/samples/pitted_surface_1.jpg",
  "Rolled-in scale": "/samples/rolled-in_scale_1.jpg",
  Scratches: "/samples/scratches_1.jpg",
};
const classNames = Object.keys(samples);

function SampleImage({ src, alt, missing }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return <div className="sample-missing" role="img" aria-label={alt}>{missing}</div>;
  }
  return <img src={src} alt={alt} className="h-44 w-full object-cover" onError={() => setFailed(true)} />;
}

export default function AboutPage() {
  const { token } = useAuth();
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [info, setInfo] = useState(null);

  useEffect(() => {
    apiRequest("/api/model-info", { token })
      .then((response) => response.json())
      .then(setInfo)
      .catch((error) => showToast(error.message || t("common.requestFailed")));
  }, [token, showToast, t]);

  if (!info) return <main className="mx-auto max-w-7xl px-4 py-10"><div className="rounded-xl border border-slate-700 bg-panel p-8 text-center" role="status">{t("about.loading")}</div></main>;

  const classifier = info.metrics.classifier;
  const detector = info.metrics.detector;
  const metricValue = (value) => value == null ? t("about.notReported") : typeof value === "number" ? value.toFixed(5) : String(value);
  const classifierMetricsMatch = classifier.evaluated_model === info.classifier_filename;
  const renderMetric = (value, split, matches = true) => (
    <dd>
      {matches ? metricValue(value) : t("about.modelMismatch")}
      <small className="metric-split">({split})</small>
    </dd>
  );
  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:py-10">
      <p className="eyebrow">{t("about.eyebrow")}</p>
      <h1 className="mt-2 text-3xl font-bold">{t("about.title")}</h1>
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <section className="model-card"><h2>{t("about.classifier")}</h2><p>{info.classifier_filename}</p></section>
        <section className="model-card"><h2>{t("about.detector")}</h2><p>{info.detector_filename}</p></section>
        <section className="model-card"><h2>{t("about.dataset")}</h2><p>{info.dataset}</p><p className="mt-2 text-base text-slate-300">1,800 {t("about.images")}; 6 {t("about.classes")}; 80/10/10 {t("about.split")}</p></section>
      </div>

      <section className="mt-8">
        <h2 className="text-2xl font-bold">{t("about.defectClasses")}</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {classNames.map((name) => (
            <article key={name} className="rounded-xl border border-slate-700 bg-panel overflow-hidden">
              <SampleImage src={samples[name]} alt={`${t("about.sample")} ${t(`defects.${name}.name`)}`} missing={t("about.sampleUnavailable")} />
              <div className="p-4">
                <h3 className="text-lg font-bold">{t(`defects.${name}.name`)}</h3>
                <p className="mt-2 text-base text-slate-300">{t(`defects.${name}.description`)}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-8 grid gap-6 lg:grid-cols-2">
        <div className="model-card">
          <h2>{t("about.classifierMetrics")}</h2>
          <p className="metric-split">{t("about.metricSplit")}: {classifier.split || "—"} · {classifier.n_samples ?? "—"} {t("about.testSamples")}</p>
          <dl className="metric-list">
            <div><dt>{t("about.accuracy")}</dt>{renderMetric(classifier.accuracy, classifier.split, classifierMetricsMatch)}</div>
            <div><dt>{t("about.precision")}</dt>{renderMetric(classifier.precision, classifier.split, classifierMetricsMatch)}</div>
            <div><dt>{t("about.recall")}</dt>{renderMetric(classifier.recall, classifier.split, classifierMetricsMatch)}</div>
            <div><dt>{t("about.f1")}</dt>{renderMetric(classifier.f1, classifier.split, classifierMetricsMatch)}</div>
          </dl>
        </div>
        <div className="model-card">
          <h2>{t("about.detectorMetrics")}</h2>
          <p className="metric-split">{t("about.metricSplit")}: {detector.split || "—"}</p>
          <dl className="metric-list">
            <div><dt>mAP@0.5</dt>{renderMetric(detector.map50, detector.split)}</div>
            <div><dt>mAP@0.5:0.95</dt>{renderMetric(detector.map50_95, detector.split)}</div>
            <div><dt>{t("about.precision")}</dt>{renderMetric(detector.precision, detector.split)}</div>
            <div><dt>{t("about.recall")}</dt>{renderMetric(detector.recall, detector.split)}</div>
          </dl>
        </div>
      </section>
      <p className="mt-6 rounded-xl border border-slate-700 bg-panel p-5 text-base leading-7 text-slate-300">{info.metrics.note}</p>
    </main>
  );
}
