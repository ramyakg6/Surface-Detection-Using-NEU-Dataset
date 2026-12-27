import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest, downloadWithAuth } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";
import { useToast } from "../components/Toast.jsx";
import { useTranslation } from "../i18n/LanguageContext.jsx";
import ProtectedImage from "../components/ProtectedImage.jsx";

const defectClasses = ["Crazing", "Inclusion", "Patches", "Pitted surface", "Rolled-in scale", "Scratches"];

export default function HistoryPage() {
  const { token } = useAuth();
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [filters, setFilters] = useState({
    search: "",
    date_from: "",
    date_to: "",
    defect_class: "",
    verdict: "",
    batch_id: "",
    shift: "",
  });

  useEffect(() => {
    load();
  }, [page]);

  async function load(extraFilters = filters) {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), page_size: "20" });
      Object.entries(extraFilters).forEach(([key, value]) => {
        if (value) params.set(key, value);
      });
      const response = await apiRequest(`/api/inspections?${params}`, { token });
      const data = await response.json();
      setItems(data.items);
      setTotal(data.total);
    } catch (error) {
      showToast(error.message || t("common.requestFailed"));
      setItems([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }

  function updateFilter(key, value) {
    setFilters((current) => ({ ...current, [key]: value }));
  }

  function applyFilters(event) {
    event.preventDefault();
    setPage(1);
    if (page === 1) load(filters);
  }

  function clearFilters() {
    const empty = { search: "", date_from: "", date_to: "", defect_class: "", verdict: "", batch_id: "", shift: "" };
    setFilters(empty);
    setPage(1);
    if (page === 1) load(empty);
  }

  async function exportHistory() {
    try {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([key, value]) => {
        if (value) params.set(key, value);
      });
      await downloadWithAuth(`/api/export.csv${params.size ? `?${params}` : ""}`, token, "inspection-history.csv");
    } catch (error) {
      showToast(error.message || t("history.exportError"));
    }
  }

  function toggleSelect(id) {
    setConfirmBulkDelete(false);
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((itemId) => itemId !== id) : [...prev, id]));
  }

  function toggleSelectAll() {
    setConfirmBulkDelete(false);
    const pageIds = items.map((item) => item.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  }

  async function deleteOne(id) {
    setDeletingId(id);
    try {
      await apiRequest(`/api/inspections/${id}`, { method: "DELETE", token });
      setConfirmDeleteId(null);
      setSelectedIds((prev) => prev.filter((itemId) => itemId !== id));
      showToast(t("history.deleted"));
      if (items.length === 1 && page > 1) {
        setPage((current) => Math.max(1, current - 1));
      } else {
        await load();
      }
    } catch (error) {
      showToast(error.message || t("history.deleteError"));
    } finally {
      setDeletingId(null);
    }
  }

  async function deleteSelected() {
    if (selectedIds.length === 0) return;
    setBulkDeleting(true);
    try {
      const idsToDelete = [...selectedIds];
      await Promise.all(idsToDelete.map((id) => apiRequest(`/api/inspections/${id}`, { method: "DELETE", token })));
      setConfirmBulkDelete(false);
      setSelectedIds([]);
      showToast(t("history.deletedMany").replace("{count}", String(idsToDelete.length)));
      const deletedAllOnPage = items.length > 0 && items.every((item) => idsToDelete.includes(item.id));
      if (deletedAllOnPage && page > 1) {
        setPage((current) => Math.max(1, current - 1));
      } else {
        await load();
      }
    } catch (error) {
      showToast(error.message || t("history.deleteError"));
      await load();
    } finally {
      setBulkDeleting(false);
    }
  }

  const allOnPageSelected = items.length > 0 && items.every((item) => selectedIds.includes(item.id));

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">{t("history.eyebrow")}</p>
          <h1 className="mt-2 text-3xl font-bold text-white">{t("history.title")}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {selectedIds.length === 2 && (
            <Link to={`/compare?a=${selectedIds[0]}&b=${selectedIds[1]}`} className="button-primary">
              Compare ({selectedIds[0]} vs {selectedIds[1]})
            </Link>
          )}
          {selectedIds.length > 0 && !confirmBulkDelete && (
            <button
              type="button"
              className="button-secondary border-rose-500/50 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20"
              onClick={() => setConfirmBulkDelete(true)}
            >
              {t("history.deleteSelected").replace("{count}", String(selectedIds.length))}
            </button>
          )}
          {selectedIds.length > 0 && confirmBulkDelete && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="button-primary border-rose-600 bg-rose-600 text-white hover:bg-rose-500"
                disabled={bulkDeleting}
                onClick={deleteSelected}
              >
                {bulkDeleting ? t("history.deleting") : t("history.confirmDeleteSelected").replace("{count}", String(selectedIds.length))}
              </button>
              <button
                type="button"
                className="button-quiet border border-slate-600"
                disabled={bulkDeleting}
                onClick={() => setConfirmBulkDelete(false)}
              >
                {t("history.cancelDelete")}
              </button>
            </div>
          )}
          <button type="button" className="button-secondary" onClick={exportHistory}>{t("history.exportCsv")}</button>
        </div>
      </div>

      <form className="mt-6 rounded-2xl border border-slate-700 bg-panel p-4 sm:p-5" onSubmit={applyFilters}>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <label className="field-label" htmlFor="history-search">
            {t("history.search")}
            <input id="history-search" className="field-input mt-2" value={filters.search} onChange={(event) => updateFilter("search", event.target.value)} placeholder={t("history.searchPlaceholder")} />
          </label>
          <label className="field-label" htmlFor="history-from">
            {t("history.dateFrom")}
            <input id="history-from" type="date" className="field-input mt-2" value={filters.date_from} onChange={(event) => updateFilter("date_from", event.target.value)} />
          </label>
          <label className="field-label" htmlFor="history-to">
            {t("history.dateTo")}
            <input id="history-to" type="date" className="field-input mt-2" value={filters.date_to} onChange={(event) => updateFilter("date_to", event.target.value)} />
          </label>
          <label className="field-label" htmlFor="history-class">
            {t("history.defectClass")}
            <select id="history-class" className="field-input mt-2" value={filters.defect_class} onChange={(event) => updateFilter("defect_class", event.target.value)}>
              <option value="">{t("history.all")}</option>
              {defectClasses.map((name) => <option key={name} value={name}>{t(`defects.${name}.name`)}</option>)}
            </select>
          </label>
          <label className="field-label" htmlFor="history-verdict">
            {t("history.verdict")}
            <select id="history-verdict" className="field-input mt-2" value={filters.verdict} onChange={(event) => updateFilter("verdict", event.target.value)}>
              <option value="">{t("history.all")}</option>
              <option value="Accepted">{t("inspect.verdictAccepted")}</option>
              <option value="Rework">{t("inspect.verdictRework")}</option>
              <option value="Rejected">{t("inspect.verdictRejected")}</option>
            </select>
          </label>
          <label className="field-label" htmlFor="history-batch">
            {t("history.batch")}
            <input id="history-batch" className="field-input mt-2" value={filters.batch_id} onChange={(event) => updateFilter("batch_id", event.target.value)} />
          </label>
          <label className="field-label" htmlFor="history-shift">
            {t("history.shift")}
            <select id="history-shift" className="field-input mt-2" value={filters.shift} onChange={(event) => updateFilter("shift", event.target.value)}>
              <option value="">{t("history.all")}</option>
              <option value="Day">{t("inspect.shifts.day")}</option>
              <option value="Evening">{t("inspect.shifts.evening")}</option>
              <option value="Night">{t("inspect.shifts.night")}</option>
            </select>
          </label>
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="submit" className="button-primary">{t("history.apply")}</button>
          <button type="button" className="button-quiet border border-slate-600" onClick={clearFilters}>{t("history.clear")}</button>
        </div>
      </form>

      {loading ? (
        <div className="mt-6 rounded-xl border border-slate-700 bg-panel p-8 text-center text-slate-300" role="status">{t("history.loading")}</div>
      ) : items.length === 0 ? (
        <div className="mt-6 rounded-xl border border-slate-700 bg-panel p-8 text-center">
          <h2 className="text-xl font-bold">{t("history.emptyTitle")}</h2>
          <p className="mt-2 text-base text-slate-300">{t("history.empty")}</p>
        </div>
      ) : (
        <>
          <div className="mt-6 overflow-x-auto rounded-xl border border-slate-700">
            <table className="history-table">
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label="Select all inspections on page"
                      checked={allOnPageSelected}
                      onChange={toggleSelectAll}
                      className="h-5 w-5 cursor-pointer"
                    />
                  </th>
                  <th>{t("history.image")}</th>
                  <th>{t("history.date")}</th>
                  <th>{t("history.defect")}</th>
                  <th>{t("history.batch")}</th>
                  <th>{t("history.shift")}</th>
                  <th>{t("history.confidence")}</th>
                  <th>{t("history.verdict")}</th>
                  <th>{t("history.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Select inspection ${item.id}`}
                        checked={selectedIds.includes(item.id)}
                        onChange={() => toggleSelect(item.id)}
                        className="h-5 w-5 cursor-pointer"
                      />
                    </td>
                    <td>
                      <Link className="block" to={`/history/${item.id}`} aria-label={`${t("history.open")} ${item.id}`}>
                        <ProtectedImage src={item.annotated_url} alt={`${t("history.thumbnail")} ${item.predicted_class}`} className="history-thumbnail" />
                      </Link>
                    </td>
                    <td><Link className="history-link" to={`/history/${item.id}`}>{new Date(item.created_at).toLocaleString()}</Link></td>
                    <td><Link className="history-link" to={`/history/${item.id}`}>{t(`defects.${item.predicted_class}.name`)}</Link></td>
                    <td>{item.coil_or_batch_id || "—"}</td>
                    <td>{item.line_or_shift || "—"}</td>
                    <td>{Math.round(item.confidence * 100)}%</td>
                    <td><span className={`verdict-badge verdict-${(item.verdict || "pending").toLowerCase()}`}>{item.verdict ? t(`inspect.verdict${item.verdict}`) : t("history.pending")}</span></td>
                    <td>
                      {confirmDeleteId === item.id ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            className="rounded-lg border border-rose-500 bg-rose-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-rose-500"
                            disabled={deletingId === item.id}
                            onClick={() => deleteOne(item.id)}
                          >
                            {deletingId === item.id ? t("history.deleting") : t("history.confirmDelete")}
                          </button>
                          <button
                            type="button"
                            className="rounded-lg border border-slate-600 px-2.5 py-1.5 text-sm text-slate-300 hover:bg-slate-800"
                            disabled={deletingId === item.id}
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            {t("history.cancelDelete")}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-sm font-semibold text-rose-500 hover:bg-rose-500/20"
                          onClick={() => setConfirmDeleteId(item.id)}
                        >
                          {t("history.delete")}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-5 flex items-center justify-between gap-3">
            <span className="text-base text-slate-300">{t("history.showing").replace("{count}", String(items.length)).replace("{total}", String(total))}</span>
            <div className="flex gap-2">
              <button type="button" className="button-quiet border border-slate-600" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page === 1}>{t("history.previous")}</button>
              <span className="grid min-h-touch place-items-center px-3 text-base">{page}</span>
              <button type="button" className="button-quiet border border-slate-600" onClick={() => setPage((current) => current + 1)} disabled={page * 20 >= total}>{t("history.next")}</button>
            </div>
          </div>
        </>
      )}
    </main>
  );
}
