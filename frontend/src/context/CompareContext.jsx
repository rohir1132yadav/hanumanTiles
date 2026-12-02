import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

const KEY = "hanuman-compare";
export const COMPARE_LIMIT = 3;

const CompareContext = createContext(null);

function load() {
  try {
    const ids = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(ids) ? ids.slice(0, COMPARE_LIMIT) : [];
  } catch {
    return [];
  }
}

/** Up to three product ids the visitor wants to compare side by side. */
export function CompareProvider({ children }) {
  const [ids, setIds] = useState(load);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(ids));
    } catch {
      /* storage unavailable — compare still works for this visit */
    }
  }, [ids]);

  /** Returns "added" | "removed" | "full". */
  const toggle = useCallback(
    (id) => {
      if (ids.includes(id)) {
        setIds(ids.filter((x) => x !== id));
        return "removed";
      }
      if (ids.length >= COMPARE_LIMIT) return "full";
      setIds([...ids, id]);
      return "added";
    },
    [ids]
  );

  const value = useMemo(
    () => ({ ids, toggle, remove: (id) => setIds((l) => l.filter((x) => x !== id)), clear: () => setIds([]), has: (id) => ids.includes(id) }),
    [ids, toggle]
  );
  return <CompareContext.Provider value={value}>{children}</CompareContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useCompare() {
  const ctx = useContext(CompareContext);
  if (!ctx) throw new Error("useCompare must be used within CompareProvider");
  return ctx;
}
