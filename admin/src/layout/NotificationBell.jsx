import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bell, CheckCheck } from "lucide-react";
import api from "../api/client.js";
import { timeAgo } from "../utils/format.js";

const DOT = { info: "bg-blue-500", success: "bg-emerald-500", warning: "bg-amber-500", danger: "bg-rose-500" };

/** Bell in the top bar: unread count (checked every minute) and the latest notifications. */
export default function NotificationBell() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState([]);
  const ref = useRef(null);

  const refreshCount = useCallback(() => {
    api.get("/notifications/count").then((res) => setUnread(res.data.data.unread)).catch(() => {});
  }, []);

  useEffect(() => {
    refreshCount();
    const timer = setInterval(refreshCount, 60000);
    const onFocus = () => refreshCount();
    window.addEventListener("focus", onFocus);
    window.addEventListener("erp:approvals-changed", onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("erp:approvals-changed", onFocus);
    };
  }, [refreshCount]);

  useEffect(() => {
    const onClick = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next) {
      try {
        const res = await api.get("/notifications", { params: { limit: 8 } });
        setItems(res.data.data.items);
        setUnread(res.data.data.unread);
      } catch {
        setItems([]);
      }
    }
  };

  const openItem = async (n) => {
    setOpen(false);
    if (!n.read) {
      await api.post(`/notifications/${n._id}/read`).catch(() => {});
      refreshCount();
    }
    if (n.link) navigate(n.link);
  };

  const readAll = async () => {
    await api.post("/notifications/read-all").catch(() => {});
    setItems((list) => list.map((n) => ({ ...n, read: true })));
    setUnread(0);
  };

  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={toggle} className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`}>
        <Bell size={20} />
        {unread > 0 && <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">{unread > 99 ? "99+" : unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white shadow-lg">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
            <p className="text-sm font-semibold text-slate-900">Notifications</p>
            {unread > 0 && <button type="button" onClick={readAll} className="flex items-center gap-1 text-xs text-blue-600 hover:underline"><CheckCheck size={14} /> Mark all read</button>}
          </div>
          {items.length === 0 ? <p className="px-4 py-6 text-center text-sm text-slate-500">You're all caught up.</p> : (
            <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
              {items.map((n) => (
                <li key={n._id}>
                  <button type="button" onClick={() => openItem(n)} className={`flex w-full gap-3 px-4 py-3 text-left hover:bg-slate-50 ${n.read ? "" : "bg-blue-50/40"}`}>
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read ? "bg-slate-200" : DOT[n.severity] || DOT.info}`} />
                    <span className="min-w-0">
                      <span className={`block text-sm ${n.read ? "text-slate-600" : "font-medium text-slate-900"}`}>{n.title}</span>
                      {n.body && <span className="block truncate text-xs text-slate-500">{n.body}</span>}
                      <span className="block text-xs text-slate-400">{timeAgo(n.createdAt)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Link to="/notifications" onClick={() => setOpen(false)} className="block border-t border-slate-100 px-4 py-2.5 text-center text-sm text-blue-600 hover:bg-slate-50">See all</Link>
        </div>
      )}
    </div>
  );
}
