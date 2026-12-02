import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft, Check, CornerUpRight, MessageSquare, RotateCcw, X, XCircle, Ban,
  Send, CheckCircle2, AlertCircle, Clock,
} from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { Field, Select, Textarea } from "../../components/ui/Field.jsx";
import { Badge, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import { ApprovalStatusBadge } from "../../components/StatusBadge.jsx";
import DiffTable from "../../components/DiffTable.jsx";
import { formatCurrency, formatDateTime } from "../../utils/format.js";
import { notifyApprovalsChanged } from "../../layout/useApprovalBadge.js";

// Where "Open ..." on a request goes, per kind of record
const ENTITY_LINKS = {
  product: { label: "Open product", to: (id) => `/products/${id}` },
  adjustment: { label: "Open adjustment", to: (id) => `/inventory/adjustments/${id}` },
  transfer: { label: "Open transfer", to: (id) => `/inventory/transfers/${id}` },
  branch: { label: "Open branches", to: () => "/branches" },
  warehouse: { label: "Open warehouses", to: () => "/warehouses" },
  requisition: { label: "Open purchase request", to: (id) => `/purchases/requisitions/${id}` },
  purchaseOrder: { label: "Open purchase order", to: (id) => `/purchases/orders/${id}` },
  supplierPayment: { label: "Open payment", to: (id) => `/purchases/payments/${id}` },
  purchaseReturn: { label: "Open return", to: (id) => `/purchases/returns/${id}` },
  salesInvoice: { label: "Open invoice", to: (id) => `/sales/invoices/${id}` },
  salesReturn: { label: "Open sales return", to: (id) => `/sales/returns/${id}` },
  salesOrder: { label: "Open sales order", to: (id) => `/orders/${id}` },
  expense: { label: "Open expense (bill photos)", to: (id) => `/expenses/${id}` },
  manualJournal: { label: "Open journal", to: (id) => `/accounting/manual-journals/${id}` },
  employee: { label: "Open employee", to: (id) => `/hr/employees/${id}` },
  payroll: { label: "Open payroll (all employees)", to: (id) => `/hr/payroll/${id}` },
  user: { label: "Open User Management", to: () => "/users" },
  document: { label: "Open documents", to: (id) => `/documents?focus=${id}` },
  customer: { label: "Open customer", to: (id) => `/customers/${id}` },
};

const HISTORY = {
  submitted: { icon: Send, tone: "text-blue-600 bg-blue-50", text: "submitted the request" },
  resubmitted: { icon: Send, tone: "text-blue-600 bg-blue-50", text: "resubmitted with changes" },
  approved: { icon: CheckCircle2, tone: "text-emerald-600 bg-emerald-50", text: "approved" },
  rejected: { icon: XCircle, tone: "text-rose-600 bg-rose-50", text: "rejected" },
  changes_requested: { icon: RotateCcw, tone: "text-violet-600 bg-violet-50", text: "requested changes" },
  forwarded: { icon: CornerUpRight, tone: "text-slate-600 bg-slate-100", text: "forwarded" },
  commented: { icon: MessageSquare, tone: "text-slate-600 bg-slate-100", text: "commented" },
  cancelled: { icon: Ban, tone: "text-slate-600 bg-slate-100", text: "cancelled the request" },
};

function LevelSteps({ approval }) {
  return (
    <ol className="space-y-3">
      {approval.levels.map((level, i) => {
        const current = approval.status === "pending" && i === approval.currentLevel;
        const icon =
          level.status === "approved" ? <Check size={14} /> : level.status === "rejected" ? <X size={14} /> : current ? <Clock size={14} /> : <span className="text-xs">{i + 1}</span>;
        const tone =
          level.status === "approved" ? "bg-emerald-600 text-white" : level.status === "rejected" ? "bg-rose-600 text-white" : current ? "bg-amber-400 text-navy-950" : "bg-slate-200 text-slate-600";
        const roles = level.approverRoles?.map((r) => r.name).join(", ");
        return (
          <li key={i} className="flex gap-3">
            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${tone}`}>{icon}</span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900">
                Level {i + 1}: {level.label}
              </p>
              <p className="text-xs text-slate-500">
                Approvers: {roles ? `${roles} or Super Admin` : "Super Admin only"}
                {level.minAmount > 0 && ` · from ${formatCurrency(level.minAmount)}`}
              </p>
              {level.decidedByName && (
                <p className="text-xs text-slate-600">
                  {level.status === "approved" ? "Approved" : "Rejected"} by {level.decidedByName} · {formatDateTime(level.decidedAt)}
                </p>
              )}
              {current && approval.assignedToName && <p className="text-xs text-amber-700">Forwarded to {approval.assignedToName}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export default function ApprovalDetailPage() {
  const { id } = useParams();
  const toast = useToast();
  const [approval, setApproval] = useState(null);
  const [error, setError] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState("");
  const [forwardOpen, setForwardOpen] = useState(false);
  const [approvers, setApprovers] = useState([]);
  const [forwardTo, setForwardTo] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const res = await api.get(`/approvals/${id}`);
      setApproval(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load this request"));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (action, extra = {}) => {
    setBusy(action);
    try {
      const res =
        action === "cancel"
          ? await api.post(`/approvals/${id}/cancel`, { comment })
          : await api.post(`/approvals/${id}/decide`, { action, comment, ...extra });
      toast.success(res.data.message);
      setComment("");
      setForwardOpen(false);
      notifyApprovalsChanged();
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy("");
    }
  };

  const openForward = async () => {
    setForwardOpen(true);
    try {
      const res = await api.get("/approvals/approvers");
      setApprovers(res.data.data);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!approval) return <Spinner />;

  const { permissions } = approval;
  const isCreate = !approval.previousValue;

  return (
    <div>
      <Link to="/approvals" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft size={16} /> Approval Center
      </Link>

      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{approval.title}</h1>
            <ApprovalStatusBadge status={approval.status} />
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {approval.requestNumber} · {approval.typeLabel} · {approval.queue}
            {approval.status === "pending" && <> · waiting {approval.waitingHours < 1 ? "under an hour" : `${Math.floor(approval.waitingHours)} h`}{approval.slaHours ? ` (target ${approval.slaHours} h)` : ""}</>}
          </p>
          {approval.overdue && <p className="mt-1 inline-block rounded-md bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-700">Overdue: past the {approval.slaHours} h response target</p>}
          {approval.decidingFor && <p className="mt-2 rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-900">You are deciding <strong>on behalf of {approval.decidingFor}</strong> (delegation). It will be recorded that way.</p>}
        </div>
        {approval.entity && ENTITY_LINKS[approval.entity.kind] && (
          <Link to={ENTITY_LINKS[approval.entity.kind].to(approval.entity.id)} className="text-sm font-medium text-blue-600 hover:underline">
            {ENTITY_LINKS[approval.entity.kind].label} →
          </Link>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card className="p-5">
            <dl className="grid gap-4 text-sm sm:grid-cols-3">
              <div><dt className="text-slate-500">Submitted by</dt><dd className="font-medium text-slate-900">{approval.submittedByName}</dd></div>
              <div><dt className="text-slate-500">Request date</dt><dd className="font-medium text-slate-900">{formatDateTime(approval.createdAt)}</dd></div>
              <div><dt className="text-slate-500">Branch</dt><dd className="font-medium text-slate-900">{approval.branch?.name || "All branches"}</dd></div>
              {approval.amount !== null && approval.amount !== undefined && (
                <div><dt className="text-slate-500">Requested amount</dt><dd className="font-medium text-slate-900">{formatCurrency(approval.amount)}</dd></div>
              )}
              <div className="sm:col-span-3">
                <dt className="text-slate-500">Reason</dt>
                <dd className="text-slate-900">{approval.reason || <span className="text-slate-400">No reason given</span>}</dd>
              </div>
              {approval.summary && (
                <div className="sm:col-span-3"><dt className="text-slate-500">Summary</dt><dd className="text-slate-900">{approval.summary}</dd></div>
              )}
            </dl>
          </Card>

          <Card>
            <CardHeader title={isCreate ? "Proposed details" : "Previous vs proposed"} subtitle={isCreate ? "Everything the requester entered" : "Only the fields that change"} />
            <div className="px-5 py-3">
              <DiffTable before={approval.previousValue} after={approval.proposedValue} afterLabel="Proposed value" />
            </div>
          </Card>

          {approval.documents?.length > 0 && (
            <Card>
              <CardHeader title="Supporting documents" />
              <ul className="space-y-1 px-5 py-3 text-sm">
                {approval.documents.map((doc) => (
                  <li key={doc.url}><a href={doc.url} target="_blank" rel="noreferrer" className="text-blue-600 hover:underline">{doc.name}</a></li>
                ))}
              </ul>
            </Card>
          )}

          <Card>
            <CardHeader title="History" subtitle="Every action, with who did it and when" />
            <ol className="space-y-4 px-5 py-4">
              {approval.history.map((h, i) => {
                const meta = HISTORY[h.action] || HISTORY.commented;
                const Icon = meta.icon;
                return (
                  <li key={i} className="flex gap-3">
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${meta.tone}`}><Icon size={16} /></span>
                    <div className="min-w-0 text-sm">
                      <p className="text-slate-900">
                        <span className="font-medium">{h.byName}</span> {meta.text}
                        {h.action === "forwarded" && h.forwardedToName ? ` to ${h.forwardedToName}` : ""}
                        {h.onBehalfOfName ? ` on behalf of ${h.onBehalfOfName}` : ""}
                        {h.level !== null && h.level !== undefined && ["approved", "rejected"].includes(h.action) ? ` (level ${h.level + 1})` : ""}
                      </p>
                      <p className="text-xs text-slate-500">{formatDateTime(h.at)}</p>
                      {h.comment && <p className="mt-1 whitespace-pre-line rounded-lg bg-slate-50 px-3 py-2 text-slate-700">{h.comment}</p>}
                    </div>
                  </li>
                );
              })}
            </ol>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Approval steps" />
            <div className="px-5 py-4"><LevelSteps approval={approval} /></div>
          </Card>

          <Card>
            <CardHeader title={permissions.canDecide ? "Your decision" : "Add a comment"} />
            <div className="space-y-3 px-5 py-4">
              {approval.status === "changes_requested" && (
                <p className="flex gap-2 rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-800">
                  <AlertCircle size={16} className="mt-0.5 shrink-0" />
                  Waiting for {approval.submittedByName} to make changes and resubmit.
                </p>
              )}
              {approval.status === "pending" && !permissions.canDecide && (
                <p className="text-sm text-slate-500">This step is waiting for another approver.</p>
              )}

              <Textarea
                placeholder={permissions.canDecide ? "Comment (required to reject or request changes)" : "Write a comment"}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />

              {permissions.canDecide && (
                <div className="grid gap-2">
                  <Button icon={Check} loading={busy === "approve"} disabled={Boolean(busy)} onClick={() => act("approve")}>
                    Approve{approval.currentLevel < approval.levels.length - 1 ? " this level" : ""}
                  </Button>
                  <div className="grid grid-cols-2 gap-2">
                    <Button variant="secondary" icon={RotateCcw} loading={busy === "request_changes"} disabled={Boolean(busy)} onClick={() => act("request_changes")}>
                      Request changes
                    </Button>
                    <Button variant="danger" icon={X} loading={busy === "reject"} disabled={Boolean(busy)} onClick={() => act("reject")}>
                      Reject
                    </Button>
                  </div>
                  <Button variant="secondary" icon={CornerUpRight} disabled={Boolean(busy)} onClick={openForward}>
                    Forward to another approver
                  </Button>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <Button variant="ghost" size="sm" icon={MessageSquare} loading={busy === "comment"} disabled={Boolean(busy) || !comment.trim()} onClick={() => act("comment")}>
                  Add comment
                </Button>
                {permissions.canCancel && (
                  <Button variant="ghost" size="sm" icon={Ban} className="text-rose-600 hover:bg-rose-50" loading={busy === "cancel"} disabled={Boolean(busy)} onClick={() => act("cancel")}>
                    Cancel request
                  </Button>
                )}
              </div>
              {!permissions.canDecide && approval.status === "pending" && <Badge tone="slate">You can comment, but not decide</Badge>}
            </div>
          </Card>
        </div>
      </div>

      <Modal
        open={forwardOpen}
        onClose={() => setForwardOpen(false)}
        title="Forward request"
        footer={
          <>
            <Button variant="secondary" onClick={() => setForwardOpen(false)}>Cancel</Button>
            <Button icon={CornerUpRight} loading={busy === "forward"} disabled={!forwardTo} onClick={() => act("forward", { forwardTo })}>Forward</Button>
          </>
        }
      >
        <div className="space-y-4">
          <Field label="Forward to" hint="Only people who can approve requests are listed.">
            <Select value={forwardTo} onChange={(e) => setForwardTo(e.target.value)}>
              <option value="">Choose a person</option>
              {approvers.map((u) => <option key={u._id} value={u._id}>{u.name} ({u.role})</option>)}
            </Select>
          </Field>
          <Field label="Note (optional)">
            <Textarea value={comment} onChange={(e) => setComment(e.target.value)} />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
