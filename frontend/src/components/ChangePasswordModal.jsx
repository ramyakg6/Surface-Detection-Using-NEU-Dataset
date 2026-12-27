import { useState } from "react";
import { apiRequest } from "../api.js";
import { useAuth } from "../auth/AuthContext.jsx";
import { useToast } from "./Toast.jsx";

/**
 * ChangePasswordModal
 * A modal dialog that lets any authenticated user change their own password.
 *
 * Props:
 *   open  {boolean}  — whether the modal is visible
 *   onClose {fn}     — called when the modal should close
 */
export default function ChangePasswordModal({ open, onClose }) {
  const { token } = useAuth();
  const { showToast } = useToast();

  const [currentPw, setCurrentPw]   = useState("");
  const [newPw,     setNewPw]       = useState("");
  const [confirmPw, setConfirmPw]   = useState("");
  const [busy,      setBusy]        = useState(false);
  const [error,     setError]       = useState("");

  if (!open) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");

    if (newPw.length < 8) {
      setError("New password must be at least 8 characters.");
      return;
    }
    if (newPw !== confirmPw) {
      setError("New passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      await apiRequest("/api/auth/change-password", {
        method: "POST",
        token,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current_password: currentPw, new_password: newPw }),
      });
      showToast("Password changed successfully.");
      setCurrentPw(""); setNewPw(""); setConfirmPw("");
      onClose();
    } catch (err) {
      setError(err.message || "Could not change password. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    /* Backdrop */
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
      onClick={onClose}
    >
      {/* Panel — stop click propagation so clicking inside doesn't close */}
      <div
        className="w-full max-w-sm rounded-2xl border border-slate-700 bg-panel p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-xl font-bold text-white">Change Password</h2>
        <form className="mt-4 space-y-4" onSubmit={handleSubmit}>
          <label className="field-label" htmlFor="cp-current">
            Current password
            <input
              id="cp-current"
              type="password"
              className="field-input mt-1"
              value={currentPw}
              onChange={(e) => setCurrentPw(e.target.value)}
              required
              autoComplete="current-password"
            />
          </label>
          <label className="field-label" htmlFor="cp-new">
            New password
            <input
              id="cp-new"
              type="password"
              className="field-input mt-1"
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              minLength={8}
              required
              autoComplete="new-password"
            />
          </label>
          <label className="field-label" htmlFor="cp-confirm">
            Confirm new password
            <input
              id="cp-confirm"
              type="password"
              className="field-input mt-1"
              value={confirmPw}
              onChange={(e) => setConfirmPw(e.target.value)}
              required
              autoComplete="new-password"
            />
          </label>
          {error && <p className="text-sm text-red-400">{error}</p>}
          <div className="flex gap-3 pt-2">
            <button type="submit" className="button-primary flex-1" disabled={busy}>
              {busy ? "Saving…" : "Change password"}
            </button>
            <button type="button" className="button-secondary flex-1" onClick={onClose} disabled={busy}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
