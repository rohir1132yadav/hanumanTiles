import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { Check, Info, X } from "lucide-react";

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const toast = useCallback(
    (message, { type = "success", action } = {}) => {
      const id = nextId.current++;
      setToasts((t) => [...t.slice(-2), { id, message, type, action }]);
      setTimeout(() => dismiss(id), 3800);
    },
    [dismiss]
  );

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-4 z-[90] flex flex-col items-center gap-2 px-4" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="animate-drop pointer-events-auto flex w-full max-w-sm items-center gap-3 bg-ink px-4 py-3 text-sm text-paper shadow-lg"
          >
            <span className={`flex h-6 w-6 shrink-0 items-center justify-center ${t.type === "error" ? "bg-accent" : "bg-white/10"}`}>
              {t.type === "info" ? <Info size={14} /> : t.type === "error" ? <X size={14} /> : <Check size={14} />}
            </span>
            <span className="flex-1">{t.message}</span>
            {t.action && (
              <button
                type="button"
                onClick={() => {
                  t.action.onClick();
                  dismiss(t.id);
                }}
                className="text-xs font-medium uppercase tracking-wider text-beige underline-offset-4 hover:underline"
              >
                {t.action.label}
              </button>
            )}
            <button type="button" onClick={() => dismiss(t.id)} aria-label="Dismiss" className="text-white/60 hover:text-white">
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}
