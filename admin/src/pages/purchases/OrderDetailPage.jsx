import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Ban, FileText, Lock, PackageCheck, Pencil, Printer, Undo2 } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { Field, Input } from "../../components/ui/Field.jsx";
import { Badge, EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import StatusPill from "../../components/purchases/StatusPill.jsx";
import MoneyTotals from "../../components/purchases/MoneyTotals.jsx";
import { formatCurrency, formatDate } from "../../utils/format.js";
import { formatQty } from "../../utils/lots.js";
import { notifyApprovalsChanged } from "../../layout/useApprovalBadge.js";

export default function OrderDetailPage() {
  const { id } = useParams();
  const { user, can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [po, setPo] = useState(null);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState(null); // "cancel" | "close"
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.get(`/purchases/orders/${id}`);
      setPo(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load the order"));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (path) => {
    setBusy(true);
    try {
      const res = await api.post(`/purchases/orders/${id}/${path}`, { reason });
      toast.success(res.data.message);
      notifyApprovalsChanged();
      setDialog(null);
      setReason("");
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!po) return <Spinner />;

  const mine = String(po.createdBy) === String(user._id) || user.isSuperAdmin;
  const received = po.lines.some((l) => l.receivedQty > 0 || l.rejectedQty > 0);
  const billable = po.lines.some((l) => l.receivedQty - l.invoicedQty > 0);
  const returnable = po.lines.some((l) => l.receivedQty - l.returnedQty > 0);
  const live = ["approved", "partially_received", "received", "closed"].includes(po.status);
  const lastAsk = po.approval?.history ? [...po.approval.history].reverse().find((h) => h.action === "changes_requested") : null;

  return (
    <div>
      <Link to="/purchases/orders" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Purchase orders</Link>
      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{po.number}</h1>
            <StatusPill status={po.status} />
          </div>
          <p className="mt-1 text-sm text-slate-500">
            <Link to={`/suppliers/${po.supplier._id}`} className="text-blue-600 hover:underline">{po.supplier.name}</Link> → {po.warehouse.name} · ordered {formatDate(po.orderDate)}
            {po.expectedDate ? ` · expected ${formatDate(po.expectedDate)}` : ""}
            {po.requisition && <> · from <Link to={`/purchases/requisitions/${po.requisition._id}`} className="text-blue-600 hover:underline">{po.requisition.number}</Link></>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {po.canReceive && can("purchases.receive") && <Button icon={PackageCheck} onClick={() => navigate(`/purchases/orders/${id}/receive`)}>Receive goods</Button>}
          {live && billable && can("purchases.create", "accounting.create") && <Button variant="secondary" icon={FileText} onClick={() => navigate(`/purchases/orders/${id}/invoice`)}>Record bill</Button>}
          {live && returnable && can("purchases.create") && <Button variant="secondary" icon={Undo2} onClick={() => navigate(`/purchases/returns/new?purchaseOrder=${id}`)}>Return goods</Button>}
          {po.status === "changes_requested" && mine && <Button icon={Pencil} onClick={() => navigate(`/purchases/orders/${id}/edit`)}>Fix & resubmit</Button>}
          {po.status === "partially_received" && can("purchases.edit") && <Button variant="secondary" icon={Lock} onClick={() => setDialog("close")}>Close order</Button>}
          {["pending_approval", "changes_requested", "approved"].includes(po.status) && !received && (mine || can("purchases.edit")) && (
            <Button variant="ghost" icon={Ban} onClick={() => setDialog("cancel")}>Cancel</Button>
          )}
          {live && <Button variant="ghost" icon={Printer} onClick={() => window.open(`${import.meta.env.BASE_URL}purchases/orders/${id}/print`, "_blank")}>Print</Button>}
        </div>
      </div>

      {po.status === "pending_approval" && po.approval && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Waiting for approval · <Link to={`/approvals/${po.approval._id}`} className="underline">{po.approval.requestNumber}</Link></div>
      )}
      {po.status === "changes_requested" && lastAsk && (
        <div className="mb-6 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900">{lastAsk.byName} asked for changes: <strong>{lastAsk.comment}</strong></div>
      )}
      {po.closedReason && <div className="mb-6 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">{po.status === "closed" ? "Closed" : "Cancelled"}: {po.closedReason}</div>}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Items" subtitle={po.taxType === "inter" ? "IGST (other state)" : "CGST + SGST (same state)"} />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Product</th>
                  <th className="px-4 py-2 text-right font-medium">Ordered</th>
                  <th className="px-4 py-2 text-right font-medium">Received</th>
                  <th className="px-4 py-2 text-right font-medium">Rejected</th>
                  <th className="px-4 py-2 text-right font-medium">Billed</th>
                  <th className="px-4 py-2 text-right font-medium">Returned</th>
                  <th className="px-4 py-2 text-right font-medium">Price</th>
                  <th className="px-4 py-2 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {po.lines.map((l) => (
                  <tr key={l._id}>
                    <td className="px-4 py-2.5"><p className="font-medium text-slate-900">{l.productName}</p><p className="text-xs text-slate-500">{l.sku} · GST {l.taxRate}%{l.discountPercent ? ` · −${l.discountPercent}%` : ""}</p></td>
                    <td className="tabular px-4 py-2.5 text-right">{formatQty(l.quantity, l.unit)}</td>
                    <td className={`tabular px-4 py-2.5 text-right ${l.receivedQty >= l.quantity ? "text-emerald-700" : ""}`}>{l.receivedQty}</td>
                    <td className="tabular px-4 py-2.5 text-right text-rose-600">{l.rejectedQty || "-"}</td>
                    <td className="tabular px-4 py-2.5 text-right">{l.invoicedQty || "-"}</td>
                    <td className="tabular px-4 py-2.5 text-right">{l.returnedQty || "-"}</td>
                    <td className="tabular px-4 py-2.5 text-right">{formatCurrency(l.unitPrice)}</td>
                    <td className="tabular px-4 py-2.5 text-right font-medium">{formatCurrency(l.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card className="p-5">
          <MoneyTotals totals={po.totals} taxType={po.taxType} />
          <p className="mt-4 text-xs text-slate-500">Payment terms: {po.paymentTermsDays} days · created by {po.createdByName}</p>
          {po.notes && <p className="mt-2 text-sm text-slate-700">{po.notes}</p>}
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader title="Goods received" />
          {po.receipts.length === 0 ? <EmptyState title="Nothing received yet" /> : (
            <ul className="divide-y divide-slate-100">
              {po.receipts.map((g) => (
                <li key={g._id}>
                  <Link to={`/purchases/receipts/${g._id}`} className="flex justify-between gap-3 px-5 py-3 text-sm hover:bg-slate-50">
                    <span><span className="font-medium text-slate-900">{g.number}</span><span className="block text-xs text-slate-500">{formatDate(g.receivedAt)} · {g.createdByName}</span></span>
                    <span className="tabular text-right">{formatCurrency(g.totalValue)}{g.lines.some((l) => l.rejectedQty) && <Badge tone="red">Rejections</Badge>}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Supplier bills" />
          {po.invoices.length === 0 ? <EmptyState title="No bills yet" /> : (
            <ul className="divide-y divide-slate-100">
              {po.invoices.map((i) => (
                <li key={i._id}>
                  <Link to={`/purchases/invoices/${i._id}`} className="flex justify-between gap-3 px-5 py-3 text-sm hover:bg-slate-50">
                    <span><span className="font-medium text-slate-900">{i.supplierInvoiceNumber}</span><span className="block text-xs text-slate-500">{i.number} · due {formatDate(i.dueDate)}</span></span>
                    <span className="text-right"><span className="tabular block">{formatCurrency(i.totals.grandTotal)}</span><StatusPill status={i.status} />{i.matchIssues?.length > 0 && <Badge tone="amber">Price diff</Badge>}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Returns" />
          {po.returns.length === 0 ? <EmptyState title="No returns" /> : (
            <ul className="divide-y divide-slate-100">
              {po.returns.map((r) => (
                <li key={r._id}>
                  <Link to={`/purchases/returns/${r._id}`} className="flex justify-between gap-3 px-5 py-3 text-sm hover:bg-slate-50">
                    <span><span className="font-medium text-slate-900">{r.number}</span><span className="block text-xs text-slate-500">{r.reason}</span></span>
                    <span className="text-right"><span className="tabular block">{formatCurrency(r.totals.grandTotal)}</span><StatusPill status={r.status} /></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Modal
        open={Boolean(dialog)}
        onClose={() => setDialog(null)}
        title={dialog === "close" ? `Close ${po.number}?` : `Cancel ${po.number}?`}
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Back</Button><Button variant="danger" loading={busy} onClick={() => act(dialog)}>{dialog === "close" ? "Close order" : "Cancel order"}</Button></>}
      >
        <div className="space-y-3 text-sm text-slate-600">
          <p>{dialog === "close" ? "The rest of this order will not be delivered. What was received stays in stock and can still be billed." : "The supplier should not deliver this order."}</p>
          <Field label="Reason"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        </div>
      </Modal>
    </div>
  );
}
