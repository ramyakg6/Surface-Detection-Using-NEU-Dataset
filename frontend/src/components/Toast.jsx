import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { useTranslation } from "../i18n/LanguageContext.jsx";

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [message, setMessage] = useState("");
  const showToast = useCallback((text) => {
    setMessage(text);
    window.setTimeout(() => setMessage(""), 5000);
  }, []);
  const value = useMemo(() => ({ showToast }), [showToast]);
  const { t } = useTranslation();

  return (
    <ToastContext.Provider value={value}>
      {children}
      {message && (
        <div className="fixed right-4 top-4 z-50 flex max-w-lg items-start gap-4 rounded-lg border border-red-300 bg-red-950 px-5 py-4 text-base text-white shadow-xl" role="alert">
          <span>{message}</span>
          <button type="button" className="ml-auto min-h-touch px-2 font-bold focus-ring" onClick={() => setMessage("")} aria-label={t("toast.close")}>×</button>
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside ToastProvider.");
  return context;
}
