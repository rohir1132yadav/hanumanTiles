import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Ban, FileText, Save, Wallet } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { Field, Input, Textarea } from "../../components/ui/Field.jsx";
import { Badge, EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import DocList from "../../components/DocList.jsx";
import StatusPill from "../../components/purchases/StatusPill.jsx";
import MoneyTotals from "../../components/purchases/MoneyTotals.jsx";
import { formatCurrency, formatDate } from "../../utils/format.js";
import { formatQty } from "../../utils/lots.js";
import { computeTotals, PAYMENT_METHODS, today } from "../../utils/purchases.js";

// ── List ──
export function InvoicesPage() {
  return (
    <DocList
      title="Supplier bills"
      subtitle="Bills from suppliers. Record a bill from its purchase order (only received goods can be billed)."
      endpoint="/purchases/invoices"
      searchPlaceholder="Our bill number (PINV-...)"
      statuses={[["unpaid", "Unpaid"], ["partially_paid", "Part paid"], ["paid", "Paid"], ["cancelled", "Cancelled"]]}
      icon={FileText}
      emptyTitle="No supplier bills"
      rowLink={(i) => `/purchases/invoices/${i._id}`}
      columns={[
        { header: "Bill", render: (i) => <><p className="font-medium text-slate-900">{i.supplierInvoiceNumber}</p><p className="text-xs text-slate-500">{i.number} · {i.poNumber}</p></> },
        { header: "Supplier", render: (i) => <span className="text-slate-700">{i.supplierName}</span> },
        { header: "Bill date", render: (i) => formatDate(i.invoiceDate) },
        { header: "Due", render: (i) => <span className={i.overdue ? "font-semibold text-rose-600" : "text-slate-600"}>{formatDate(i.dueDate)}{i.overdue ? " (overdue)" : ""}</span> },
        { header: "Total", align: "right", render: (i) => formatCurrency(i.totals?.grandTotal) },
        { header: "Balance", align: "right", render: (i) => (i.status === "cancelled" ? "-" : formatCurrency(i.due)) },
        { header: "Status", render: (i) => <span className="inline-flex gap-1"><StatusPill status={i.status} />{i.matchIssues?.length > 0 && <Badge tone="amber">Price diff</Badge>}</span> },
      ]}
    />
  );
}

// ── Record a bill from a PO ──
export function InvoiceFormPage() {
  const { id } = useParams(); // purchase order id
  const navigate = useNavigate();
  const toast = useToast();
  const [po, setPo] = useState(null);
  const [rows, setRows] = useState({});
  const [form, setForm] = useState({ supplierInvoiceNumber: "", invoiceDate: today(), dueDate: "", notes: "" });
  const [charges, setCharges] = useState({ freight: "0", loading: "0", unloading: "0", other: "0" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get(`/purchases/orders/${id}`)
      .then((res) => {
        const order = res.data.data;
        setPo(order);
        setRows(Object.fromEntries(order.lines.map((l) => {
          const billable = Math.round((l.receivedQty - l.invoicedQty) * 1000) / 1000;
          return [l._id, { quantity: billable > 0 ? String(billable) : "0", unitPrice: String(l.unitPrice), billable }];
        })));
        const grnInvoice = order.receipts.find((g) => g.supplierInvoiceNumber)?.supplierInvoiceNumber || "";
        setForm((f) => ({ ...f, supplierInvoiceNumber: grnInvoice }));
      })
      .catch((err) => setError(getErrorMessage(err)));
  }, [id]);

  const billLines = useMemo(() => (po ? po.lines.map((l) => ({ ...l, quantity: Number(rows[l._id]?.quantity) || 0, unitPrice: Number(rows[l._id]?.unitPrice) || 0 })) : []), [po, rows]);
  const totals = useMemo(() => computeTotals(billLines, charges, po?.taxType), [billLines, charges, po]);

  const onSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const lines = Object.entries(rows).filter(([, r]) => Number(r.quantity) > 0).map(([poLine, r]) => ({ poLine, quantity: r.quantity, unitPrice: r.unitPrice }));
      const res = await api.post(`/purchases/orders/${id}/invoice`, { ...form, dueDate: form.dueDate || undefined, charges, lines });
      toast.success(res.data.message);
      navigate(`/purchases/invoices/${res.data.data._id}`);
    } catch (err) {
      setError(getErrorMessage(err, "Could not record the bill"));
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setSaving(false);
    }
  };

  if (error && !po) return <ErrorBanner message={error} />;
  if (!po) return <Spinner />;

  return (
    <form onSubmit={onSubmit}>
      <Link to={`/purchases/orders/${id}`} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> {po.number}</Link>
      <PageHeader title="Record supplier bill" subtitle={`${po.supplier.name} · ${po.paymentTermsDays} days credit. You can only bill what was received and not billed before.`} />

      <div className="space-y-6">
        <ErrorBanner message={error} />
        <Card className="p-5">
          <div className="grid gap-4 md:grid-cols-4">
            <Field label="Supplier's invoice no." required><Input required value={form.supplierInvoiceNumber} onChange={(e) => setForm({ ...form, supplierInvoiceNumber: e.target.value })} /></Field>
            <Field label="Invoice date" required><Input type="date" required value={form.invoiceDate} onChange={(e) => setForm({ ...form, invoiceDate: e.target.value })} /></Field>
            <Field label="Due date" hint={`Empty = invoice date + ${po.paymentTermsDays} days`}><Input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} /></Field>
          </div>
        </Card>

        <Card>
          <CardHeader title="Billed items" subtitle="Change the price if the supplier billed differently. Prices above the PO are flagged." />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr><th className="px-5 py-2 font-medium">Product</th><th className="px-5 py-2 text-right font-medium">Can bill</th><th className="px-5 py-2 font-medium">Bill qty</th><th className="px-5 py-2 font-medium">Billed price ₹</th><th className="px-5 py-2 text-right font-medium">PO price</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {po.lines.map((l) => {
                  const r = rows[l._id] || {};
                  const higher = Number(r.unitPrice) > l.unitPrice + 0.005;
                  return (
                    <tr key={l._id} className={r.billable <= 0 ? "opacity-50" : ""}>
                      <td className="px-5 py-2.5"><p className="font-medium text-slate-900">{l.productName}</p><p className="text-xs text-slate-500">GST {l.taxRate}%{l.discountPercent ? ` · −${l.discountPercent}%` : ""}</p></td>
                      <td className="tabular px-5 py-2.5 text-right">{formatQty(r.billable, l.unit)}</td>
                      <td className="px-5 py-2.5"><Input type="number" min="0" step="any" className="w-28" disabled={r.billable <= 0} value={r.quantity} onChange={(e) => setRows({ ...rows, [l._id]: { ...r, quantity: e.target.value } })} /></td>
                      <td className="px-5 py-2.5">
                        <Input type="number" min="0" step="0.01" className={`w-32 ${higher ? "border-amber-400 bg-amber-50" : ""}`} disabled={r.billable <= 0} value={r.unitPrice} onChange={(e) => setRows({ ...rows, [l._id]: { ...r, unitPrice: e.target.value } })} />
                        {higher && <span className="mt-1 flex items-center gap-1 text-xs text-amber-700"><AlertTriangle size={12} /> Above PO price</span>}
                      </td>
                      <td className="tabular px-5 py-2.5 text-right text-slate-600">{formatCurrency(l.unitPrice)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader title="Charges on the bill" />
            <div className="grid gap-4 px-5 py-4 sm:grid-cols-4">
              {["freight", "loading", "unloading", "other"].map((k) => (
                <Field key={k} label={`${k[0].toUpperCase()}${k.slice(1)} ₹`}><Input type="number" min="0" step="0.01" value={charges[k]} onChange={(e) => setCharges({ ...charges, [k]: e.target.value })} /></Field>
              ))}
              <div className="sm:col-span-4"><Field label="Notes"><Textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field></div>
            </div>
          </Card>
          <Card className="p-5"><MoneyTotals totals={totals} taxType={po.taxType} /></Card>
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => navigate(-1)}>Cancel</Button>
          <Button type="submit" icon={Save} loading={saving}>Record bill</Button>
        </div>
      </div>
    </form>
  );
}

// ── Detail ──
export function InvoiceDetailPage() {
  const { id } = useParams();
  const { can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [inv, setInv] = useState(null);
  const [error, setError] = useState("");
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setInv((await api.get(`/purchases/invoices/${id}`)).data.data);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const cancel = async () => {
    setBusy(true);
    try {
      const res = await api.post(`/purchases/invoices/${id}/cancel`, { reason });
      toast.success(res.data.message);
      setCancelOpen(false);
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!inv) return <Spinner />;
  const open = ["unpaid", "partially_paid"].includes(inv.status);
  const overdue = open && new Date(inv.dueDate) < new Date();

  return (
    <div>
      <Link to="/purchases/invoices" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Supplier bills</Link>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Bill {inv.supplierInvoiceNumber}</h1>
            <StatusPill status={inv.status} />{overdue && <Badge tone="red">Overdue</Badge>}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {inv.number} · <Link to={`/suppliers/${inv.supplier._id}`} className="text-blue-600 hover:underline">{inv.supplier.name}</Link> · dated {formatDate(inv.invoiceDate)} · due {formatDate(inv.dueDate)}
            {inv.purchaseOrder && <> · <Link to={`/purchases/orders/${inv.purchaseOrder}`} className="text-blue-600 hover:underline">{inv.poNumber}</Link></>}
          </p>
        </div>
        <div className="flex gap-2">
          {open && can("accounting.create") && <Button icon={Wallet} onClick={() => navigate(`/purchases/payments/new?supplier=${inv.supplier._id}&invoice=${inv._id}`)}>Pay this bill</Button>}
          {open && inv.paidAmount === 0 && can("purchases.edit", "accounting.edit") && <Button variant="ghost" icon={Ban} onClick={() => setCancelOpen(true)}>Cancel bill</Button>}
        </div>
      </div>

      {inv.matchIssues?.length > 0 && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="mb-1 flex items-center gap-2 font-medium"><AlertTriangle size={16} /> 3-way match: price differences against the purchase order</p>
          <ul className="list-disc pl-6">{inv.matchIssues.map((m) => <li key={m}>{m}</li>)}</ul>
        </div>
      )}
      {inv.cancelledReason && <div className="mb-6 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm">Cancelled: {inv.cancelledReason}</div>}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Items" />
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr><th className="px-5 py-2 font-medium">Product</th><th className="px-5 py-2 text-right font-medium">Qty</th><th className="px-5 py-2 text-right font-medium">Price</th><th className="px-5 py-2 text-right font-medium">GST</th><th className="px-5 py-2 text-right font-medium">Total</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {inv.lines.map((l) => (
                <tr key={l._id}>
                  <td className="px-5 py-2.5"><p className="font-medium text-slate-900">{l.productName}</p><p className="text-xs text-slate-500">{l.sku}</p></td>
                  <td className="tabular px-5 py-2.5 text-right">{formatQty(l.quantity, l.unit)}</td>
                  <td className={`tabular px-5 py-2.5 text-right ${l.unitPrice > l.poUnitPrice + 0.005 ? "font-semibold text-amber-700" : ""}`}>{formatCurrency(l.unitPrice)}</td>
                  <td className="tabular px-5 py-2.5 text-right">{formatCurrency(l.taxAmount)}</td>
                  <td className="tabular px-5 py-2.5 text-right font-medium">{formatCurrency(l.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card className="p-5">
          <MoneyTotals totals={inv.totals} taxType={inv.taxType} extra={[["Paid", -inv.paidAmount, "text-emerald-700"], ["Balance due", inv.status === "cancelled" ? 0 : inv.due, "font-semibold text-slate-900"]]} />
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader title="Payments against this bill" />
        {inv.payments.length === 0 ? <EmptyState title="No payments yet" /> : (
          <ul className="divide-y divide-slate-100">
            {inv.payments.map((p) => (
              <li key={p._id}>
                <Link to={`/purchases/payments/${p._id}`} className="flex justify-between gap-3 px-5 py-3 text-sm hover:bg-slate-50">
                  <span><span className="font-medium text-slate-900">{p.number}</span><span className="block text-xs text-slate-500">{formatDate(p.paymentDate)} · {PAYMENT_METHODS[p.method]} {p.reference}</span></span>
                  <span className="tabular font-medium text-emerald-700">{formatCurrency(p.amount)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Modal open={cancelOpen} onClose={() => setCancelOpen(false)} title="Cancel this bill?"
        footer={<><Button variant="secondary" onClick={() => setCancelOpen(false)}>Back</Button><Button variant="danger" loading={busy} disabled={!reason.trim()} onClick={cancel}>Cancel bill</Button></>}>
        <div className="space-y-3 text-sm text-slate-600">
          <p>The amount is taken off the supplier ledger and the goods can be billed again.</p>
          <Field label="Reason" required><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Entered twice, wrong supplier" /></Field>
        </div>
      </Modal>
    </div>
  );
}
