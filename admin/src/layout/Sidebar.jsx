import { NavLink } from "react-router-dom";
import { X } from "lucide-react";
import { NAV_GROUPS } from "../config/navigation.js";
import { useAuth } from "../auth/useAuth.js";
import { useApprovalBadge } from "./useApprovalBadge.js";

export default function Sidebar({ open, onClose }) {
  const { can, user } = useAuth();
  const badges = { approvals: useApprovalBadge(Boolean(user)) };

  // Keep only the menu items this user is allowed to see.
  const groups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.permission || can(...[item.permission].flat())),
  })).filter((group) => group.items.length > 0);

  return (
    <>
      {/* Dark overlay behind the menu on phones */}
      {open && <div className="fixed inset-0 z-30 bg-slate-900/50 lg:hidden" onClick={onClose} aria-hidden="true" />}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-navy-900 text-slate-300 transition-transform lg:translate-x-0 ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
          <div>
            <p className="text-sm font-semibold text-white">Hanuman Tiles</p>
            <p className="text-xs text-slate-400">ERP Admin</p>
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 text-slate-400 hover:text-white lg:hidden" aria-label="Close menu">
            <X size={18} />
          </button>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {groups.map((group) => (
            <div key={group.label}>
              <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{group.label}</p>
              <ul className="space-y-0.5">
                {group.items.map((item) => (
                  <li key={item.path}>
                    <NavLink
                      to={item.path}
                      end={item.path === "/" || item.end}
                      onClick={onClose}
                      className={({ isActive }) =>
                        `flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${
                          isActive ? "bg-blue-600 text-white" : "hover:bg-white/5 hover:text-white"
                        }`
                      }
                    >
                      <item.icon size={17} className="shrink-0" />
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.badge && badges[item.badge] > 0 && (
                        <span className="tabular rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-semibold text-navy-950" title="Waiting for your decision">
                          {badges[item.badge]}
                        </span>
                      )}
                      {!item.built && (
                        <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-slate-400" title={`Coming in phase ${item.phase}`}>
                          P{item.phase}
                        </span>
                      )}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </aside>
    </>
  );
}
