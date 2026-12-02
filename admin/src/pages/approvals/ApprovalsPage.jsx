import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { CheckCircle2, Search, Settings2, UserCheck, XCircle } from "lucide-react";
import { useToast } from "../../components/toast/toastContext.js";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { Badge } from "../../components/ui/Feedback.jsx";
import { notifyApprovalsChanged } from "../../layout/useApprovalBadge.js";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { Card, PageHeader } from "../../components/ui/Card.jsx";
import Pagination from "../../components/ui/Pagination.jsx";
import { Input, Select } from "../../components/ui/Field.jsx";
import { EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import { ApprovalStatusBadge } from "../../components/StatusBadge.jsx";
import { formatDateTime, timeAgo } from "../../utils/format.js";
import { useDebounced } from "../../utils/hooks.js";

const VIEWS = [
  { key: "awaiting", label: "Awaiting me", needs: "approvals.view", orDelegate: true },
  { key: "pending", label: "All pending", needs: "approvals.view" },
  { key: "mine", label: "My requests", needs: null },
  { key: "all", label: "All requests", needs: "approvals.view" },
];

export default function ApprovalsPage() {
  const { can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [counts, setCounts] = useState(null);
  const covering = counts?.delegatedToMe?.length > 0;
  const views = VIEWS.filter((v) => !v.needs || can(v.needs) || can("approvals.approve") || (v.orDelegate && covering));
  const view = views.some((v) => v.key === params.get("view")) ? params.get("view") : views[0].key;

  const [filters, setFilters] = useState({ search: "", queue: "", status: "", overdue: false, page: 1 });
  const [selected, setSelected] = useState([]);
  const [bulk, setBulk] = useState(null); // "approve" | "reject"
  const [bulkComment, setBulkComment] = useState("");
  const [busy, setBusy] = useState(false);
  const search = useDebounced(filters.search);
  const [result, setResult] = useState({ items: [], pagination: null });
  const [queues, setQueues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get("/approvals", {
        params: { view, search, queue: filters.queue, status: filters.status, overdue: filters.overdue ? "1" : undefined, page: filters.page },
      });
      setResult(res.data.data);
      setSelected([]);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load approval requests"));
    } finally {
      setLoading(false);
    }
  }, [view, search, filters.queue, filters.status, filters.overdue, filters.page]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    api.get("/approvals/summary").then((res) => setCounts(res.data.data)).catch(() => {});
    if (can("approvals.view")) {
      api
        .get("/approvals/rules")
        .then((res) => setQueues([...new Set(res.data.data.types.filter((t) => t.available).map((t) => t.queue))]))
        .catch(() => {});
    }
  }, [can]);

  const setFilter = (field, value) => setFilters((f) => ({ ...f, [field]: value, page: field === "page" ? value : 1 }));
  const changeView = (key) => {
    setParams({ view: key });
    setFilters((f) => ({ ...f, status: "", page: 1 }));
  };

  const runBulk = async () => {
    setBusy(true);
    try {
      const res = await api.post("/approvals/bulk", { ids: selected, action: bulk, comment: bulkComment });
      const failed = res.data.data.results.filter((r) => !r.ok);
      toast.success(res.data.message);
      if (failed.length) toast.error(failed.map((f) => f.message).join("; "));
      setBulk(null);
      setBulkComment("");
      notifyApprovalsChanged();
      api.get("/approvals/summary").then((r) => setCounts(r.data.data)).catch(() => {});
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const canBulk = view === "awaiting" && (can("approvals.approve") || covering);
  const pendingIds = result.items.filter((a) => a.status === "pending").map((a) => a._id);

  const countFor = (key) => {
    if (!counts) return null;
    if (key === "awaiting") return counts.awaitingMe;
    if (key === "pending") return counts.allPending;
    if (key === "mine") return counts.myOpen;
    return null;
  };

  return (
    <div>
      <PageHeader
        title="Approval Center"
        subtitle="Every sensitive change waits here until an authorised approver decides."
        actions={
          <div className="flex flex-wrap gap-2">
            {(can("approvals.approve") || can("approvals.view")) && (
              <Link to="/approvals/delegations" className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">
                <UserCheck size={16} /> Out of office
              </Link>
            )}
            {can("approvals.view") && (
              <Link to="/approvals/rules" className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">
                <Settings2 size={16} /> Approval rules
              </Link>
            )}
          </div>
        }
      />
      {covering && (
        <div className="mb-4 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900">
          You are covering approvals for <strong>{counts.delegatedToMe.join(", ")}</strong>. Their requests appear under "Awaiting me".
        </div>
      )}

      {/* View tabs */}
      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200">
        {views.map((v) => {
          const count = countFor(v.key);
          return (
            <button
              key={v.key}
              type="button"
              onClick={() => changeView(v.key)}
              className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                view === v.key ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              {v.label}
              {count > 0 && <span className="tabular rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{count}</span>}
            </button>
          );
        })}
      </div>

      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" placeholder="Search request no., title or person" value={filters.search} onChange={(e) => setFilter("search", e.target.value)} />
          </div>
          {queues.length > 0 && (
            <Select value={filters.queue} onChange={(e) => setFilter("queue", e.target.value)} aria-label="Queue">
              <option value="">All queues</option>
              {queues.map((q) => <option key={q} value={q}>{q}</option>)}
            </Select>
          )}
          {["awaiting", "pending"].includes(view) && (
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={filters.overdue} onChange={(e) => setFilter("overdue", e.target.checked)} />
              Only overdue{counts && (view === "awaiting" ? counts.overdueMine : counts.overdueAll) ? <Badge tone="red">{view === "awaiting" ? counts.overdueMine : counts.overdueAll}</Badge> : null}
            </label>
          )}
          {view !== "awaiting" && view !== "pending" && (
            <Select value={filters.status} onChange={(e) => setFilter("status", e.target.value)} aria-label="Status">
              <option value="">Any status</option>
              <option value="pending">Pending</option>
              <option value="changes_requested">Changes requested</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="cancelled">Cancelled</option>
            </Select>
          )}
        </div>

        {canBulk && selected.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-blue-50 px-4 py-2 text-sm">
            <span className="font-medium text-blue-900">{selected.length} selected</span>
            <Button size="sm" icon={CheckCircle2} onClick={() => setBulk("approve")}>Approve all</Button>
            <Button size="sm" variant="secondary" icon={XCircle} onClick={() => setBulk("reject")}>Reject all</Button>
            <button type="button" className="text-blue-700 underline" onClick={() => setSelected([])}>Clear</button>
          </div>
        )}
        {error && <div className="p-4"><ErrorBanner message={error} onRetry={load} /></div>}

        {loading && !result.items.length ? (
          <Spinner />
        ) : result.items.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title={view === "awaiting" ? "Nothing is waiting for you" : "No requests found"}
            message={view === "awaiting" ? "New requests that need your decision will appear here." : "Try a different filter."}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  {canBulk && <th className="w-10 px-3 py-3"><input type="checkbox" aria-label="Select all" checked={pendingIds.length > 0 && pendingIds.every((x) => selected.includes(x))} onChange={(e) => setSelected(e.target.checked ? pendingIds : [])} /></th>}
                  <th className="px-5 py-3 font-medium">Request</th>
                  <th className="px-5 py-3 font-medium">Type</th>
                  <th className="px-5 py-3 font-medium">Submitted by</th>
                  <th className="px-5 py-3 font-medium">Step</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.items.map((a) => (
                  <tr key={a._id} onClick={() => navigate(`/approvals/${a._id}`)} className={`cursor-pointer hover:bg-slate-50/60 ${a.overdue ? "bg-rose-50/40" : ""}`}>
                    {canBulk && (
                      <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                        {a.status === "pending" && <input type="checkbox" aria-label={`Select ${a.requestNumber}`} checked={selected.includes(a._id)} onChange={(e) => setSelected(e.target.checked ? [...selected, a._id] : selected.filter((x) => x !== a._id))} />}
                      </td>
                    )}
                    <td className="px-5 py-3">
                      <p className="font-medium text-slate-900">{a.title} {a.overdue && <Badge tone="red">Overdue {Math.floor(a.waitingHours)} h</Badge>}</p>
                      <p className="text-xs text-slate-500">{a.requestNumber} · {a.summary}</p>
                    </td>
                    <td className="px-5 py-3 text-slate-700">{a.typeLabel}</td>
                    <td className="px-5 py-3">
                      <p className="text-slate-800">{a.submittedByName}</p>
                      <p className="text-xs text-slate-500" title={formatDateTime(a.createdAt)}>{timeAgo(a.createdAt)}</p>
                    </td>
                    <td className="px-5 py-3 text-slate-600">
                      {a.status === "pending" ? (a.assignedToName ? `With ${a.assignedToName}` : `Level ${a.currentLevel + 1} of ${a.levelCount}`) : "-"}
                    </td>
                    <td className="px-5 py-3"><ApprovalStatusBadge status={a.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <Pagination pagination={result.pagination} onPageChange={(page) => setFilter("page", page)} />
      </Card>

      <Modal open={Boolean(bulk)} onClose={() => setBulk(null)} title={`${bulk === "approve" ? "Approve" : "Reject"} ${selected.length} request(s)?`}
        footer={<><Button variant="secondary" onClick={() => setBulk(null)}>Cancel</Button><Button variant={bulk === "reject" ? "danger" : "primary"} loading={busy} disabled={bulk === "reject" && !bulkComment.trim()} onClick={runBulk}>{bulk === "approve" ? "Approve" : "Reject"}</Button></>}>
        <div className="space-y-3 text-sm text-slate-600">
          <p>Each request is checked and applied separately (stock, payments, prices…). If one fails, the others still go through and you see why.</p>
          <textarea rows={3} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder={bulk === "reject" ? "Reason (required, sent to every requester)" : "Comment (optional)"} value={bulkComment} onChange={(e) => setBulkComment(e.target.value)} />
        </div>
      </Modal>
    </div>
  );
}
