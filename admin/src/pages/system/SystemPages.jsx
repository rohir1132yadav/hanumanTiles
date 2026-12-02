import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Bell, CheckCheck, FileText, Search, Upload } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { Field, Input, Select } from "../../components/ui/Field.jsx";
import { Badge, EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import Pagination from "../../components/ui/Pagination.jsx";
import { formatDate, timeAgo } from "../../utils/format.js";
import { useBranches, useDebounced } from "../../utils/hooks.js";
import { DOCUMENT_CATEGORIES, openDocument, sizeText } from "../../utils/documents.js";
import { notifyApprovalsChanged } from "../../layout/useApprovalBadge.js";

const DOT = { info: "bg-blue-500", success: "bg-emerald-500", warning: "bg-amber-500", danger: "bg-rose-500" };

// ═════════════════════════════ NOTIFICATIONS ═════════════════════════════

export function NotificationsPage() {
  const navigate = useNavigate();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const load = useCallback(() => {
    api.get("/notifications", { params: { unread: unreadOnly ? "1" : undefined, page } }).then((res) => setData(res.data.data)).catch(() => setData({ items: [], pagination: null, unread: 0 }));
  }, [unreadOnly, page]);
  useEffect(() => {
    load();
  }, [load]);
  const open = async (n) => {
    if (!n.read) await api.post(`/notifications/${n._id}/read`).catch(() => {});
    if (n.link) navigate(n.link);
    else load();
  };
  return (
    <div>
      <PageHeader title="Notifications" subtitle="Approvals, leave, deliveries, payslips and reminders (kept for 6 months)"
        actions={data?.unread > 0 && <Button variant="secondary" icon={CheckCheck} onClick={() => api.post("/notifications/read-all").then(load)}>Mark all read</Button>} />
      <label className="mb-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={unreadOnly} onChange={(e) => { setUnreadOnly(e.target.checked); setPage(1); }} /> Unread only</label>
      <Card>
        {!data ? <Spinner /> : data.items.length === 0 ? <EmptyState icon={Bell} title="Nothing here" /> : (
          <ul className="divide-y divide-slate-100">
            {data.items.map((n) => (
              <li key={n._id}>
                <button type="button" onClick={() => open(n)} className={`flex w-full gap-3 px-5 py-3 text-left hover:bg-slate-50 ${n.read ? "" : "bg-blue-50/40"}`}>
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read ? "bg-slate-200" : DOT[n.severity]}`} />
                  <span className="min-w-0 flex-1">
                    <span className={`block text-sm ${n.read ? "text-slate-700" : "font-semibold text-slate-900"}`}>{n.title}</span>
                    {n.body && <span className="block text-sm text-slate-500">{n.body}</span>}
                  </span>
                  <span className="shrink-0 text-xs text-slate-400">{timeAgo(n.createdAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <Pagination pagination={data?.pagination} onPageChange={setPage} />
      </Card>
    </div>
  );
}

// ═════════════════════════════ DOCUMENTS ═════════════════════════════

export function UploadDocumentModal({ open, onClose, onSaved, preset = {} }) {
  const toast = useToast();
  const branches = useBranches();
  const [file, setFile] = useState(null);
  const [form, setForm] = useState({ title: "", category: preset.category || "other", description: "", expiryDate: "", tags: "", branch: "" });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!file) return toast.error("Choose a file");
    setBusy(true);
    try {
      const data = new FormData();
      data.append("file", file);
      for (const [k, v] of Object.entries({ ...form, entityType: preset.entityType || "", entityId: preset.entityId || "", entityLabel: preset.entityLabel || "" })) if (v) data.append(k, v);
      const res = await api.post("/documents", data);
      toast.success(res.data.message);
      setFile(null);
      setForm({ title: "", category: preset.category || "other", description: "", expiryDate: "", tags: "", branch: "" });
      onSaved?.();
      onClose();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
    return null;
  };
  const set = (f) => (e) => setForm({ ...form, [f]: e.target.value });
  return (
    <Modal open={open} onClose={onClose} title={preset.entityLabel ? `Add document · ${preset.entityLabel}` : "Upload document"}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button icon={Upload} loading={busy} onClick={save}>Upload</Button></>}>
      <div className="space-y-3">
        <Field label="File" required hint="PDF, image, Word, Excel or CSV · up to 10 MB · stored privately">
          <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.csv,.txt" onChange={(e) => { setFile(e.target.files?.[0] || null); if (!form.title && e.target.files?.[0]) setForm((f) => ({ ...f, title: e.target.files[0].name.replace(/\.[^.]+$/, "") })); }} className="block w-full text-sm" />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Title"><Input value={form.title} onChange={set("title")} /></Field>
          <Field label="Category"><Select value={form.category} onChange={set("category")}>{Object.entries(DOCUMENT_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Valid till" hint="You'll be reminded before it expires"><Input type="date" value={form.expiryDate} onChange={set("expiryDate")} /></Field>
          {!preset.entityId && <Field label="Branch"><Select value={form.branch} onChange={set("branch")}><option value="">Whole business</option>{branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}</Select></Field>}
          <Field label="Tags" hint="Comma separated"><Input value={form.tags} onChange={set("tags")} /></Field>
        </div>
        <Field label="Notes"><Input value={form.description} onChange={set("description")} /></Field>
      </div>
    </Modal>
  );
}

function DocRow({ d, onChanged }) {
  const { can } = useAuth();
  const toast = useToast();
  const [deleting, setDeleting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const remove = async () => {
    setBusy(true);
    try {
      const res = await api.post(`/documents/${d._id}/delete`, { reason });
      toast.success(res.data.message);
      notifyApprovalsChanged();
      setDeleting(false);
      onChanged?.();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="flex flex-col gap-2 px-5 py-3 text-sm md:flex-row md:items-center md:justify-between">
      <button type="button" className="min-w-0 text-left" onClick={() => openDocument(d).catch((err) => toast.error(getErrorMessage(err)))}>
        <span className="flex items-center gap-2 font-medium text-blue-700 hover:underline"><FileText size={15} /> {d.title}</span>
        <span className="block text-xs text-slate-500">{d.number} · {DOCUMENT_CATEGORIES[d.category]} · {d.originalName} ({sizeText(d.size)}){d.entityLabel ? ` · ${d.entityLabel}` : ""}{d.branch?.name ? ` · ${d.branch.name}` : ""} · by {d.uploadedByName} {timeAgo(d.createdAt)}</span>
      </button>
      <span className="flex shrink-0 flex-wrap items-center gap-2">
        {d.expiryDate && (d.expired ? <Badge tone="red">Expired {formatDate(d.expiryDate)}</Badge> : d.expiringSoon ? <Badge tone="amber">Expires {formatDate(d.expiryDate)}</Badge> : <Badge tone="slate">Valid till {formatDate(d.expiryDate)}</Badge>)}
        {d.status === "delete_pending" && <Badge tone="red">Deletion waiting approval</Badge>}
        {d.status === "active" && can("documents.delete") && <Button size="sm" variant="ghost" onClick={() => setDeleting(true)}>Delete</Button>}
      </span>
      <Modal open={deleting} onClose={() => setDeleting(false)} title={`Delete "${d.title}"?`}
        footer={<><Button variant="secondary" onClick={() => setDeleting(false)}>Cancel</Button><Button variant="danger" loading={busy} disabled={!reason.trim()} onClick={remove}>Delete</Button></>}>
        <div className="space-y-2 text-sm text-slate-600">
          <p>Deleting data needs approval (unless you are the Super Admin). The file is kept for the audit trail.</p>
          <Field label="Reason" required><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        </div>
      </Modal>
    </li>
  );
}

export function DocumentsPage() {
  const { can } = useAuth();
  const [params] = useSearchParams();
  const [q, setQ] = useState({ search: "", category: "", expiring: false, page: 1 });
  const search = useDebounced(q.search);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const load = useCallback(() => {
    api.get("/documents", { params: { search: search || undefined, category: q.category || undefined, expiring: q.expiring ? "1" : undefined, page: q.page } })
      .then((res) => setResult(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, [search, q.category, q.expiring, q.page]);
  useEffect(() => {
    load();
  }, [load]);
  const focus = params.get("focus");
  return (
    <div>
      <PageHeader title="Documents" subtitle="Licences, agreements, GST papers, staff and vehicle documents · stored privately, every opening is logged"
        actions={can("documents.create") && <Button icon={Upload} onClick={() => setUploading(true)}>Upload</Button>} />
      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" placeholder="Title, number, tag, person…" value={q.search} onChange={(e) => setQ({ ...q, search: e.target.value, page: 1 })} />
          </div>
          <Select value={q.category} onChange={(e) => setQ({ ...q, category: e.target.value, page: 1 })}><option value="">All categories</option>{Object.entries(DOCUMENT_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={q.expiring} onChange={(e) => setQ({ ...q, expiring: e.target.checked, page: 1 })} /> Expiring within 30 days</label>
        </div>
        <ErrorBanner message={error} onRetry={load} />
        {!result ? <Spinner /> : result.items.length === 0 ? <EmptyState icon={FileText} title="No documents" /> : (
          <ul className="divide-y divide-slate-100">
            {result.items.map((d) => <div key={d._id} className={focus === d._id ? "bg-amber-50" : ""}><DocRow d={d} onChanged={load} /></div>)}
          </ul>
        )}
        <Pagination pagination={result?.pagination} onPageChange={(page) => setQ({ ...q, page })} />
      </Card>
      <UploadDocumentModal open={uploading} onClose={() => setUploading(false)} onSaved={load} />
    </div>
  );
}

/** Documents attached to one record (employee, customer, supplier…). */
export function EntityDocuments({ entityType, entityId, entityLabel, category = "other" }) {
  const { can } = useAuth();
  const [items, setItems] = useState(null);
  const [uploading, setUploading] = useState(false);
  const load = useCallback(() => {
    api.get("/documents", { params: { entityType, entityId, limit: 50 } }).then((res) => setItems(res.data.data.items)).catch(() => setItems([]));
  }, [entityType, entityId]);
  useEffect(() => {
    if (can("documents.view")) load();
  }, [load, can]);
  if (!can("documents.view")) return null;
  return (
    <Card className="mt-6">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
        <p className="font-semibold text-slate-900">Documents</p>
        {can("documents.create") && <Button size="sm" variant="secondary" icon={Upload} onClick={() => setUploading(true)}>Add</Button>}
      </div>
      {!items ? <Spinner /> : items.length === 0 ? <p className="px-5 py-4 text-sm text-slate-500">No documents yet (ID proof, agreement, licence…).</p> : (
        <ul className="divide-y divide-slate-100">{items.map((d) => <DocRow key={d._id} d={d} onChanged={load} />)}</ul>
      )}
      <UploadDocumentModal open={uploading} onClose={() => setUploading(false)} onSaved={load} preset={{ entityType, entityId, entityLabel, category }} />
      <p className="px-5 pb-3 text-xs text-slate-400"><Link to="/documents" className="hover:underline">All documents →</Link></p>
    </Card>
  );
}
