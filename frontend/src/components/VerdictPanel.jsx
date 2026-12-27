import { useEffect, useState } from "react";
import { apiRequest } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";
import { useToast } from "./Toast.jsx";
import { useTranslation } from "../i18n/LanguageContext.jsx";

export default function VerdictPanel({ inspection, onUpdated, compact = false }) {
  const { token, user } = useAuth();
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [verdict, setVerdict] = useState(inspection?.verdict || "");
  const [note, setNote] = useState(inspection?.reviewer_note || "");
  const [saving, setSaving] = useState(false);
  const isSupervisor = user?.role === "supervisor";

  useEffect(() => {
    setVerdict(inspection?.verdict || "");
    setNote(inspection?.reviewer_note || "");
  }, [inspection?.id, inspection?.verdict, inspection?.reviewer_note]);

  async function save() {
    if (!verdict) {
      showToast(t("history.verdictRequired"));
      return;
    }
    setSaving(true);
    try {
      const response = await apiRequest(`/api/inspections/${inspection.id}`, {
        method: "PATCH",
        token,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ verdict, reviewer_note: note.trim() || null }),
      });
      onUpdated(await response.json());
      showToast(t("inspect.verdictSaved"));
    } catch (error) {
      showToast(error.message || t("common.requestFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={compact ? "mt-4" : "rounded-xl border border-slate-700 bg-panel p-5"} aria-label={t("inspect.verdictTitle")}>
      <h2 className="text-lg font-bold text-white">{t("inspect.verdictTitle")}</h2>
      <label className="field-label mt-4 block" htmlFor={`verdict-${inspection.id}`}>
        {t("inspect.verdictTitle")}
        <select
          id={`verdict-${inspection.id}`}
          className="field-input mt-2"
          value={verdict}
          onChange={(event) => setVerdict(event.target.value)}
          disabled={!isSupervisor}
        >
          <option value="">{t("inspect.verdictPlaceholder")}</option>
          <option value="Accepted">{t("inspect.verdictAccepted")}</option>
          <option value="Rework">{t("inspect.verdictRework")}</option>
          <option value="Rejected">{t("inspect.verdictRejected")}</option>
        </select>
      </label>
      <label className="field-label mt-4 block" htmlFor={`note-${inspection.id}`}>
        {t("inspect.reviewNote")}
        <textarea
          id={`note-${inspection.id}`}
          className="field-input mt-2 min-h-24"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder={t("inspect.reviewNotePlaceholder")}
          disabled={!isSupervisor}
          maxLength={1000}
        />
      </label>
      {!isSupervisor && <p className="mt-3 text-base text-slate-300">{t("inspect.inspectorDisabled")}</p>}
      <button type="button" className="button-primary mt-4 w-full" onClick={save} disabled={!isSupervisor || !verdict || saving}>
        {saving ? t("inspect.savingVerdict") : t("inspect.saveVerdict")}
      </button>
    </section>
  );
}
