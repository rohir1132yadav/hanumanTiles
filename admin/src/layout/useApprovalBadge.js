import { useEffect, useState } from "react";
import api from "../api/client.js";

// Pages fire this after approving/rejecting so the sidebar count updates.
export const APPROVALS_CHANGED = "erp:approvals-changed";

export function notifyApprovalsChanged() {
  window.dispatchEvent(new Event(APPROVALS_CHANGED));
}

// Number of approval requests waiting for the current user.
export function useApprovalBadge(enabled) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;

    const load = () =>
      api
        .get("/approvals/summary")
        .then((res) => !cancelled && setCount(res.data.data.awaitingMe || 0))
        .catch(() => {});

    load();
    const timer = setInterval(load, 60000);
    window.addEventListener(APPROVALS_CHANGED, load);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener(APPROVALS_CHANGED, load);
    };
  }, [enabled]);

  return count;
}
