import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Ban, Pencil } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import { ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import DocStatusBadge from "../../components/inventory/DocStatusBadge.jsx";
import { formatCurrency, formatDateTime } from "../../utils/format.js";
import { ADJUSTMENT_TYPES, formatQty, lotLabel } from "../../utils/lots.js";
import { notifyApprovalsChanged } from "../../layout/useApprovalBadge.js";

export default function AdjustmentDetailPage() {
  const { id } = useParams();
  const { user, can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.get(`/inventory/adjustments/${id}`);
      setDoc(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load adjustment"));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const cancel = async () => {
    setBusy(true);
    try {
      const res = await api.post(`/inventory/adjustments/${id}/cancel`);
      toast.success(res.data.message);
      notifyApprovalsChanged();
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!doc) return <Spinner />;

  const mine = String(doc.createdBy) === String(user._id) || user.isSuperAdmin;
  const open = ["pending_approval", "changes_requested"].includes(doc.status);
  const lastAsk = doc.approval?.history ? [...doc.approval.history].reverse().find((h) => h.action === "changes_requested") : null;

  return (
    <div>
      <Link to="/inventory/adjustments" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft size={16} /> Adjustments
      </Link>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{doc.number}</h1>
            <DocStatusBadge status={doc.status} />
          </div>
          <p className="mt-1 text-sm text-slate-500">{ADJUSTMENT_TYPES[doc.type]?.label} · {doc.warehouse?.name} · {doc.branch?.name}</p>
        </div>
        <div className="flex gap-2">
          {doc.status === "changes_requested" && mine && can("inventory.adjust") && (
            <Button icon={Pencil} onClick={() => navigate(`/inventory/adjustments/${id}/edit`)}>Fix & resubmit</Button>
          )}
          {open && mine && <Button variant="secondary" icon={Ban} loading={busy} onClick={cancel}>Cancel</Button>}
        </div>
      </div>

      {doc.status === "changes_requested" && lastAsk && (
        <div className="mb-6 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900">
          {lastAsk.byName} asked for changes: <strong>{lastAsk.comment}</strong>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Lines" subtitle={`Total value ${formatCurrency(doc.totalValue)}`} />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-2 font-medium">Product</th>
                  <th className="px-5 py-2 font-medium">Batch / shade</th>
                  <th className="px-5 py-2 text-right font-medium">Change</th>
                  <th className="px-5 py-2 text-right font-medium">Unit cost</th>
                  <th className="px-5 py-2 text-right font-medium">Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {doc.lines.map((l) => (
                  <tr key={l._id}>
                    <td className="px-5 py-2.5">
                      <p className="font-medium text-slate-900">{l.productName}</p>
                      <p className="text-xs text-slate-500">{l.sku}{l.note ? ` · ${l.note}` : ""}</p>
                    </td>
                    <td className="px-5 py-2.5 text-slate-600">{lotLabel(l.lotInfo)}{doc.type === "damage" ? " → damaged" : ""}</td>
                    <td className={`tabular px-5 py-2.5 text-right font-semibold ${l.direction === "out" ? "text-rose-600" : "text-emerald-700"}`}>
                      {l.direction === "out" ? "−" : "+"}{formatQty(l.quantity, l.unit)}
                    </td>
                    <td className="tabular px-5 py-2.5 text-right">{formatCurrency(l.unitCost)}</td>
                    <td className="tabular px-5 py-2.5 text-right">{formatCurrency(l.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="p-5">
          <dl className="space-y-3 text-sm">
            <div><dt className="text-slate-500">Reason</dt><dd className="font-medium text-slate-900">{doc.reason}</dd></div>
            {doc.notes && <div><dt className="text-slate-500">Notes</dt><dd className="text-slate-900">{doc.notes}</dd></div>}
            <div><dt className="text-slate-500">Created by</dt><dd className="text-slate-900">{doc.createdByName} · {formatDateTime(doc.createdAt)}</dd></div>
            {doc.appliedAt && <div><dt className="text-slate-500">Applied</dt><dd className="text-slate-900">{formatDateTime(doc.appliedAt)}{doc.appliedByName ? ` by ${doc.appliedByName}` : ""}</dd></div>}
            {doc.approval && (
              <div>
                <dt className="text-slate-500">Approval</dt>
                <dd><Link to={`/approvals/${doc.approval._id}`} className="text-blue-600 hover:underline">{doc.approval.requestNumber}</Link> <DocStatusBadge status={doc.approval.status === "approved" ? "applied" : doc.approval.status === "pending" ? "pending_approval" : doc.approval.status} /></dd>
              </div>
            )}
            {!doc.approval && doc.status === "applied" && <p className="text-xs text-slate-500">Applied directly (no approval required by the rules).</p>}
            {doc.stockCount && <div><dt className="text-slate-500">From stock count</dt><dd><Link to={`/inventory/counts/${doc.stockCount}`} className="text-blue-600 hover:underline">Open count</Link></dd></div>}
          </dl>
        </Card>
      </div>
    </div>
  );
}
