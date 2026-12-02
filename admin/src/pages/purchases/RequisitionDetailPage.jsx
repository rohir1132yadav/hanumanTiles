import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Ban, Award, Pencil, Plus, ShoppingCart } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { Field, Input, Select } from "../../components/ui/Field.jsx";
import { Badge, EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import StatusPill from "../../components/purchases/StatusPill.jsx";
import PricedLinesEditor from "../../components/purchases/PricedLinesEditor.jsx";
import { formatCurrency, formatDate } from "../../utils/format.js";
import { PRIORITY, newPricedLine, pricedLinesPayload } from "../../utils/purchases.js";
import { formatQty } from "../../utils/lots.js";
import { notifyApprovalsChanged } from "../../layout/useApprovalBadge.js";

function Comparison({ requisitionId, onCreatePo, canOrder }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    api.get(`/purchases/requisitions/${requisitionId}/comparison`).then((res) => setData(res.data.data)).catch(() => setData({ rows: [], columns: [] }));
  }, [requisitionId]);

  if (!data) return <Spinner />;
  if (!data.columns.length) return <EmptyState title="No quotations yet" message="Add the prices each supplier offered to compare them side by side." />;

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="bg-slate-50 text-left text-xs text-slate-500">
          <tr>
            <th className="px-4 py-3 font-medium uppercase tracking-wide">Product</th>
            {data.columns.map((c) => (
              <th key={c._id} className="px-4 py-3 text-right font-medium">
                <span className="block text-sm font-semibold text-slate-900">{c.supplier?.name}</span>
                <span>{c.number}{c.supplierRef ? ` · ${c.supplierRef}` : ""}</span>
                {c.best && <span className="mt-1 flex items-center justify-end gap-1 text-emerald-700"><Award size={14} /> Best total</span>}
                {c.expired && <span className="block text-rose-600">Expired</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {data.rows.map((row) => (
            <tr key={row.product}>
              <td className="px-4 py-3"><p className="font-medium text-slate-900">{row.productName}</p><p className="text-xs text-slate-500">{formatQty(row.quantity, row.unit)}</p></td>
              {row.offers.map((o) => (
                <td key={o.quotation} className={`tabular px-4 py-3 text-right ${o.lowest ? "bg-emerald-50" : ""}`}>
                  {o.available ? (
                    <>
                      <p className={`font-medium ${o.lowest ? "text-emerald-700" : "text-slate-900"}`}>{formatCurrency(o.netUnitPrice)}</p>
                      <p className="text-xs text-slate-500">{o.discountPercent ? `${formatCurrency(o.unitPrice)} −${o.discountPercent}% · ` : ""}GST {o.taxRate}%{o.leadTimeDays !== null && o.leadTimeDays !== undefined ? ` · ${o.leadTimeDays}d` : ""}</p>
                      <p className="text-xs text-slate-600">{formatCurrency(o.lineTotal)}</p>
                    </>
                  ) : <span className="text-xs text-slate-400">Not quoted</span>}
                </td>
              ))}
            </tr>
          ))}
          <tr className="bg-slate-50 font-medium">
            <td className="px-4 py-3">Total incl. GST + freight</td>
            {data.columns.map((c) => (
              <td key={c._id} className="tabular px-4 py-3 text-right">
                <p className={c.best ? "text-emerald-700" : "text-slate-900"}>{formatCurrency(c.total)}</p>
                <p className="text-xs font-normal text-slate-500">covers {c.covers}/{c.of} · freight {formatCurrency(c.freight)}</p>
                {canOrder && c.status !== "selected" && (
                  <Button size="sm" className="mt-2" variant={c.best ? "primary" : "secondary"} icon={ShoppingCart} onClick={() => onCreatePo(c)}>Create PO</Button>
                )}
                {c.status === "selected" && <Badge tone="green">Ordered</Badge>}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export default function RequisitionDetailPage() {
  const { id } = useParams();
  const { user, can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState("");
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [suppliers, setSuppliers] = useState([]);
  const [quote, setQuote] = useState({ supplier: "", supplierRef: "", validUntil: "", freight: "0" });
  const [quoteLines, setQuoteLines] = useState([]);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);

  const load = useCallback(async () => {
    try {
      const res = await api.get(`/purchases/requisitions/${id}`);
      setDoc(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err, "Could not load the request"));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load, refresh]);

  const openQuote = async () => {
    setQuote({ supplier: "", supplierRef: "", validUntil: "", freight: "0" });
    setQuoteLines(doc.lines.map((l) => newPricedLine({ product: { _id: l.product, name: l.productName, sku: l.sku }, quantity: String(l.quantity), unitPrice: "" })));
    setQuoteOpen(true);
    const res = await api.get("/suppliers", { params: { status: "active", limit: 100 } });
    setSuppliers(res.data.data.items);
  };

  const saveQuote = async () => {
    setBusy(true);
    try {
      const res = await api.post("/purchases/quotations", { ...quote, requisition: id, lines: pricedLinesPayload(quoteLines.filter((l) => l.unitPrice !== "")) });
      toast.success(res.data.message);
      setQuoteOpen(false);
      setRefresh((n) => n + 1);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    try {
      const res = await api.post(`/purchases/requisitions/${id}/cancel`);
      toast.success(res.data.message);
      notifyApprovalsChanged();
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!doc) return <Spinner />;

  const mine = String(doc.createdBy) === String(user._id) || user.isSuperAdmin;
  const approved = ["approved", "ordered"].includes(doc.status);
  const lastAsk = doc.approval?.history ? [...doc.approval.history].reverse().find((h) => h.action === "changes_requested") : null;

  return (
    <div>
      <Link to="/purchases/requisitions" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Purchase requests</Link>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{doc.number}</h1>
            <StatusPill status={doc.status} /> <StatusPill status={doc.priority} map={PRIORITY} />
          </div>
          <p className="mt-1 text-sm text-slate-500">
            For {doc.warehouse?.name} · raised by {doc.createdByName} on {formatDate(doc.createdAt)}{doc.requiredBy ? ` · needed by ${formatDate(doc.requiredBy)}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {doc.status === "changes_requested" && mine && <Button icon={Pencil} onClick={() => navigate(`/purchases/requisitions/${id}/edit`)}>Fix & resubmit</Button>}
          {approved && can("purchases.create") && <Button variant="secondary" icon={Plus} onClick={openQuote}>Add quotation</Button>}
          {approved && can("purchases.create") && <Button variant="secondary" icon={ShoppingCart} onClick={() => navigate(`/purchases/orders/new?requisition=${id}`)}>PO without quotation</Button>}
          {["pending_approval", "changes_requested", "approved"].includes(doc.status) && mine && <Button variant="ghost" icon={Ban} onClick={cancel}>Cancel</Button>}
        </div>
      </div>

      {lastAsk && doc.status === "changes_requested" && (
        <div className="mb-6 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900">{lastAsk.byName} asked for changes: <strong>{lastAsk.comment}</strong></div>
      )}
      {doc.status === "pending_approval" && doc.approval && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Waiting for approval at level {doc.approval.currentLevel + 1} of {doc.approval.levels?.length}: <strong>{doc.approval.levels?.[doc.approval.currentLevel]?.label}</strong> ·{" "}
          <Link to={`/approvals/${doc.approval._id}`} className="underline">{doc.approval.requestNumber}</Link>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Requested" subtitle={`Estimated ${formatCurrency(doc.estimatedTotal)}`} />
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              {doc.lines.map((l) => (
                <tr key={l._id}>
                  <td className="px-5 py-2.5"><p className="font-medium text-slate-900">{l.productName}</p><p className="text-xs text-slate-500">{l.sku}{l.note ? ` · ${l.note}` : ""}</p></td>
                  <td className="tabular px-5 py-2.5 text-right">{formatQty(l.quantity, l.unit)}</td>
                  <td className="tabular px-5 py-2.5 text-right text-slate-600">est. {formatCurrency(l.estimatedPrice)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card className="p-5">
          <dl className="space-y-3 text-sm">
            {doc.reason && <div><dt className="text-slate-500">Reason</dt><dd className="text-slate-900">{doc.reason}</dd></div>}
            {doc.preferredSupplier && <div><dt className="text-slate-500">Preferred supplier</dt><dd className="text-slate-900">{doc.preferredSupplier.name}</dd></div>}
            {doc.notes && <div><dt className="text-slate-500">Notes</dt><dd className="text-slate-900">{doc.notes}</dd></div>}
            {doc.orders.length > 0 && (
              <div>
                <dt className="text-slate-500">Purchase orders</dt>
                {doc.orders.map((o) => <dd key={o._id}><Link to={`/purchases/orders/${o._id}`} className="text-blue-600 hover:underline">{o.number}</Link> · {o.supplierName} · <StatusPill status={o.status} /></dd>)}
              </div>
            )}
          </dl>
        </Card>
      </div>

      {approved && (
        <Card className="mt-6">
          <CardHeader title="Quotation comparison" subtitle="Green = lowest price for that product. 'Best total' = cheapest complete, unexpired offer including freight." />
          <Comparison
            key={refresh}
            requisitionId={id}
            canOrder={can("purchases.create")}
            onCreatePo={(c) => navigate(`/purchases/orders/new?requisition=${id}&quotation=${c._id}`)}
          />
        </Card>
      )}

      <Modal
        open={quoteOpen}
        onClose={() => setQuoteOpen(false)}
        wide
        title="Record a supplier's quotation"
        footer={<><Button variant="secondary" onClick={() => setQuoteOpen(false)}>Cancel</Button><Button loading={busy} disabled={!quote.supplier} onClick={saveQuote}>Save quotation</Button></>}
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <Field label="Supplier" required>
                <Select value={quote.supplier} onChange={(e) => setQuote({ ...quote, supplier: e.target.value })}>
                  <option value="">Choose supplier</option>
                  {suppliers.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
                </Select>
              </Field>
            </div>
            <Field label="Their quote no."><Input value={quote.supplierRef} onChange={(e) => setQuote({ ...quote, supplierRef: e.target.value })} /></Field>
            <Field label="Valid until"><Input type="date" value={quote.validUntil} onChange={(e) => setQuote({ ...quote, validUntil: e.target.value })} /></Field>
            <Field label="Freight ₹"><Input type="number" min="0" value={quote.freight} onChange={(e) => setQuote({ ...quote, freight: e.target.value })} /></Field>
          </div>
          <p className="text-xs text-slate-500">Leave the price empty for products this supplier did not quote.</p>
          <PricedLinesEditor lines={quoteLines} onChange={setQuoteLines} showLeadTime lockProducts />
        </div>
      </Modal>
    </div>
  );
}
