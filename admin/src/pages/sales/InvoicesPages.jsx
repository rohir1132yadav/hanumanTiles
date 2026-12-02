import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Ban, HandCoins, Printer, Receipt, Undo2 } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { Field, Input, Select } from "../../components/ui/Field.jsx";
import { Badge, EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import DocList from "../../components/DocList.jsx";
import StatusPill from "../../components/purchases/StatusPill.jsx";
import MoneyTotals from "../../components/purchases/MoneyTotals.jsx";
import DocumentPrint from "../../components/sales/DocumentPrint.jsx";
import { formatCurrency, formatDate, formatDateTime } from "../../utils/format.js";
import { formatQty, lotLabel, unitShort } from "../../utils/lots.js";
import { RECEIPT_METHODS, SALES_STATUS, amountInWords } from "../../utils/sales.js";
import { notifyApprovalsChanged } from "../../layout/useApprovalBadge.js";
import { useCompany } from "../../utils/company.js";

const address = (a) => [a?.line1, a?.line2, a?.city, a?.state, a?.pincode].filter(Boolean).join(", ");

// ── List ──
export function SalesInvoicesPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  return (
    <DocList
      title="Sales invoices"
      subtitle="Every sale, from the POS counter and regular invoices"
      actions={can("sales.create", "pos.create") && <Button icon={Receipt} onClick={() => navigate("/pos")}>New sale</Button>}
      endpoint="/sales/invoices"
      searchPlaceholder="Invoice no., customer or mobile"
      statuses={[["unpaid,partially_paid", "Not fully paid"], ["unpaid", "Unpaid"], ["partially_paid", "Part paid"], ["paid", "Paid"], ["pending_approval", "Waiting approval"], ["cancelled", "Cancelled"], ["rejected", "Rejected"]]}
      icon={Receipt}
      emptyTitle="No sales yet"
      rowLink={(i) => `/sales/invoices/${i._id}`}
      columns={[
        { header: "Invoice", render: (i) => <><p className="font-medium text-slate-900">{i.number}</p><p className="text-xs text-slate-500">{formatDate(i.invoiceDate)} · {{ pos: "POS", order: "Order delivery" }[i.channel] || "Invoice"} · {i.salespersonName}</p></> },
        { header: "Customer", render: (i) => <><p className="text-slate-800">{i.customerName}</p><p className="text-xs text-slate-500">{i.customerMobile}</p></> },
        { header: "Total", align: "right", render: (i) => formatCurrency(i.totals?.grandTotal) },
        { header: "Balance", align: "right", render: (i) => (["cancelled", "rejected"].includes(i.status) ? "-" : <span className={i.overdue ? "font-semibold text-rose-600" : ""}>{formatCurrency(i.due)}</span>) },
        {
          header: "Status",
          render: (i) => (
            <span className="inline-flex flex-wrap gap-1">
              <StatusPill status={i.status} map={SALES_STATUS} />
              {i.returnStatus !== "none" && <StatusPill status={i.returnStatus} map={SALES_STATUS} />}
              {i.overdue && <Badge tone="red">Overdue</Badge>}
              {i.mixedShades && <Badge tone="amber">Mixed shades</Badge>}
            </span>
          ),
        },
      ]}
    />
  );
}

// ── Detail ──
export function SalesInvoiceDetailPage() {
  const { id } = useParams();
  const { user, can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [inv, setInv] = useState(null);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState(null); // "pay" | "cancel"
  const [pay, setPay] = useState({ amount: "", method: "cash", reference: "" });
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.get(`/sales/invoices/${id}`);
      setInv(res.data.data);
      setPay((p) => ({ ...p, amount: String(res.data.data.due > 0 ? res.data.data.due : "") }));
    } catch (err) {
      setError(getErrorMessage(err, "Could not load the invoice"));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (fn) => {
    setBusy(true);
    try {
      const res = await fn();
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
  if (!inv) return <Spinner />;

  const posted = ["unpaid", "partially_paid", "paid"].includes(inv.status);
  const BASE = import.meta.env.BASE_URL;
  const lastAsk = inv.approval?.history ? [...inv.approval.history].reverse().find((h) => ["changes_requested", "rejected"].includes(h.action)) : null;

  return (
    <div>
      <Link to="/sales/invoices" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Sales invoices</Link>
      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{inv.number}</h1>
            <StatusPill status={inv.status} map={SALES_STATUS} />
            {inv.returnStatus !== "none" && <StatusPill status={inv.returnStatus} map={SALES_STATUS} />}
            {inv.mixedShades && <Badge tone="amber">Mixed shades (allowed by {inv.mixedShadesApprovedBy})</Badge>}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {inv.customer ? <Link to={`/customers/${inv.customer._id}`} className="text-blue-600 hover:underline">{inv.customerName}</Link> : inv.customerName}
            {inv.customerMobile ? ` · ${inv.customerMobile}` : ""} · {formatDateTime(inv.invoiceDate)} · {inv.warehouse?.name} · by {inv.salespersonName}
            {inv.quotation && <> · from <Link to={`/sales/quotations/${inv.quotation._id}`} className="text-blue-600 hover:underline">{inv.quotation.number}</Link></>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {posted && inv.due > 0 && can("sales.collect") && <Button icon={HandCoins} onClick={() => setDialog("pay")}>Collect payment</Button>}
          {posted && inv.returnStatus !== "full" && can("sales.return") && <Button variant="secondary" icon={Undo2} onClick={() => navigate(`/sales/returns/new?invoice=${id}`)}>Return goods</Button>}
          {posted && <Button variant="secondary" icon={Printer} onClick={() => window.open(`${BASE}sales/invoices/${id}/print`, "_blank")}>A4 invoice</Button>}
          {posted && <Button variant="ghost" icon={Printer} onClick={() => window.open(`${BASE}sales/invoices/${id}/receipt`, "_blank")}>Receipt</Button>}
          {(posted && inv.returnStatus === "none" && can("sales.approve")) || (["pending_approval", "changes_requested"].includes(inv.status) && (String(inv.createdBy) === String(user._id) || can("sales.approve")))
            ? <Button variant="ghost" icon={Ban} onClick={() => setDialog("cancel")}>Cancel</Button> : null}
        </div>
      </div>

      {inv.status === "pending_approval" && inv.approval && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Discount waiting for approval · <Link to={`/approvals/${inv.approval._id}`} className="underline">{inv.approval.requestNumber}</Link>. The stock is held. Collect the payment after it is approved.
        </div>
      )}
      {["changes_requested", "rejected"].includes(inv.status) && lastAsk && (
        <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">{lastAsk.byName}: <strong>{lastAsk.comment}</strong>. Cancel this invoice and make a new sale with the agreed price.</div>
      )}
      {inv.cancelledReason && <div className="mb-6 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm">Cancelled: {inv.cancelledReason}</div>}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Items" subtitle={inv.taxType === "inter" ? "IGST (customer in another state)" : "CGST + SGST"} />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr><th className="px-4 py-2 font-medium">Product / shade</th><th className="px-4 py-2 text-right font-medium">Qty</th><th className="px-4 py-2 text-right font-medium">Rate</th><th className="px-4 py-2 text-right font-medium">Disc</th><th className="px-4 py-2 text-right font-medium">Total</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {inv.lines.map((l) => (
                  <tr key={l._id}>
                    <td className="px-4 py-2.5">
                      <p className="font-medium text-slate-900">{l.productName}</p>
                      <p className="text-xs text-slate-500">{lotLabel(l.lotInfo)}{l.hsnCode ? ` · HSN ${l.hsnCode}` : ""}</p>
                      {l.returnedQty > 0 && <Badge tone="amber">{l.returnedQty} returned</Badge>}
                    </td>
                    <td className="tabular px-4 py-2.5 text-right">{formatQty(l.quantity, l.unit)}{l.priceUnitQty ? <span className="block text-xs text-slate-500">{l.priceUnitQty} {unitShort(l.priceUnit)}</span> : null}</td>
                    <td className="tabular px-4 py-2.5 text-right">{formatCurrency(l.unitPrice)}{l.unitPrice < l.listPrice ? <span className="block text-xs text-slate-400 line-through">{formatCurrency(l.listPrice)}</span> : null}</td>
                    <td className="tabular px-4 py-2.5 text-right">{l.discountPercent ? `${l.discountPercent}%` : "-"}</td>
                    <td className="tabular px-4 py-2.5 text-right font-medium">{formatCurrency(l.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card className="p-5">
          <MoneyTotals
            totals={inv.totals}
            taxType={inv.taxType}
            extra={[
              ...(inv.totals.roundOff ? [["Round off", inv.totals.roundOff]] : []),
              ["Paid", -inv.paidAmount, "text-emerald-700"],
              ...(inv.creditedAmount ? [["Credit notes", -inv.creditedAmount, "text-emerald-700"]] : []),
              ["Balance due", posted ? inv.due : 0, "font-semibold text-slate-900"],
            ]}
          />
          {can("reports.view", "accounting.view") && posted && (
            <p className="mt-4 text-xs text-slate-500">Cost {formatCurrency(inv.costTotal)} · gross profit {formatCurrency(inv.grossProfit)} · commission {formatCurrency(inv.commissionAmount)}</p>
          )}
          {inv.dueDate && posted && inv.due > 0 && <p className="mt-2 text-xs text-slate-500">Due by {formatDate(inv.dueDate)}</p>}
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Payments" />
          {inv.receipts.length === 0 ? <EmptyState title="No payments yet" /> : (
            <ul className="divide-y divide-slate-100">
              {inv.receipts.map((r) => (
                <li key={r._id}>
                  <Link to={`/sales/receipts/${r._id}`} className="flex justify-between px-5 py-3 text-sm hover:bg-slate-50">
                    <span><span className="font-medium text-slate-900">{r.number}</span><span className="block text-xs text-slate-500">{formatDate(r.receiptDate)} · {RECEIPT_METHODS[r.method]} {r.reference}</span></span>
                    <span className="tabular font-medium text-emerald-700">{formatCurrency(r.amount)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Returns & credit notes" />
          {inv.returns.length === 0 ? <EmptyState title="No returns" /> : (
            <ul className="divide-y divide-slate-100">
              {inv.returns.map((r) => (
                <li key={r._id}>
                  <Link to={`/sales/returns/${r._id}`} className="flex justify-between px-5 py-3 text-sm hover:bg-slate-50">
                    <span><span className="font-medium text-slate-900">{r.number}</span><span className="block text-xs text-slate-500">{r.reason}</span></span>
                    <span className="text-right"><span className="tabular block">{formatCurrency(r.totals.grandTotal)}</span><StatusPill status={r.status} map={SALES_STATUS} /></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Modal open={dialog === "pay"} onClose={() => setDialog(null)} title={`Collect payment · ${inv.number}`}
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button><Button loading={busy} onClick={() => run(() => api.post("/sales/receipts", { customer: inv.customer?._id, invoice: inv._id, amount: pay.amount, method: pay.method, reference: pay.reference, allocations: inv.customer ? [{ invoice: inv._id, amount: pay.amount }] : undefined }))}>Save receipt</Button></>}>
        <div className="space-y-3">
          <p className="text-sm text-slate-600">Balance due: <strong>{formatCurrency(inv.due)}</strong></p>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Amount ₹"><Input type="number" min="0" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></Field>
            <Field label="Method">
              <Select value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })}>
                {Object.entries(RECEIPT_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label="Reference"><Input value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} /></Field>
          </div>
        </div>
      </Modal>

      <Modal open={dialog === "cancel"} onClose={() => setDialog(null)} title={`Cancel ${inv.number}?`}
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Back</Button><Button variant="danger" loading={busy} disabled={!reason.trim()} onClick={() => run(() => api.post(`/sales/invoices/${id}/cancel`, { reason }))}>Cancel invoice</Button></>}>
        <div className="space-y-3 text-sm text-slate-600">
          <p className="flex gap-2"><AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600" /> Stock goes back to the same batch/shade. Money already paid stays with the customer as an advance.</p>
          <Field label="Reason" required><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        </div>
      </Modal>
    </div>
  );
}

// ── A4 tax invoice ──
export function SalesInvoicePrintPage() {
  const { id } = useParams();
  const [inv, setInv] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api.get(`/sales/invoices/${id}`).then((res) => setInv(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, [id]);
  if (error) return <div className="p-6"><ErrorBanner message={error} /></div>;
  if (!inv) return <Spinner />;
  return (
    <DocumentPrint
      doc={inv}
      title="TAX INVOICE"
      dateValue={inv.invoiceDate}
      extraMeta={[["Due date", inv.due > 0 && inv.dueDate ? formatDate(inv.dueDate) : ""], ["Salesperson", inv.salespersonName]]}
      customer={{ name: inv.customerName, mobile: inv.customerMobile, gstin: inv.customerGstin, address: address(inv.billingAddress) }}
      footerNote={<p>Paid {formatCurrency(inv.paidAmount)} · Balance {formatCurrency(inv.due)}{inv.mixedShades ? " · Customer accepted mixed shades." : ""}</p>}
    />
  );
}

// ── 80 mm thermal receipt ──
export function ThermalReceiptPage() {
  const { id } = useParams();
  const [inv, setInv] = useState(null);
  const [error, setError] = useState("");
  const company = useCompany();
  useEffect(() => {
    api.get(`/sales/invoices/${id}`).then((res) => setInv(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, [id]);
  useEffect(() => {
    if (inv) setTimeout(() => window.print(), 300);
  }, [inv]);
  if (error) return <div className="p-6"><ErrorBanner message={error} /></div>;
  if (!inv) return <Spinner />;
  const t = inv.totals;

  return (
    <div className="bg-white">
      <style>{"@page { size: 80mm auto; margin: 3mm; }"}</style>
      <div className="mx-auto w-[74mm] py-2 font-mono text-[11px] leading-tight text-black">
        <p className="text-center text-sm font-bold">{company.name.toUpperCase()}</p>
        <p className="text-center">{inv.branch?.name}</p>
        {inv.branch?.gstin && <p className="text-center">GSTIN {inv.branch.gstin}</p>}
        <p className="my-1 border-y border-dashed border-black py-1 text-center font-bold">TAX INVOICE</p>
        <p>{inv.number}</p>
        <p>{formatDateTime(inv.invoiceDate)}</p>
        <p>{inv.customerName}{inv.customerMobile ? ` ${inv.customerMobile}` : ""}</p>
        <div className="my-1 border-t border-dashed border-black" />
        {inv.lines.map((l) => (
          <div key={l._id} className="mb-1">
            <p className="font-bold">{l.productName}</p>
            <p className="text-[10px]">{lotLabel(l.lotInfo)}</p>
            <p className="flex justify-between"><span>{l.quantity} {unitShort(l.unit)} x {l.unitPrice.toFixed(2)}{l.discountPercent ? ` -${l.discountPercent}%` : ""}</span><span>{l.lineTotal.toFixed(2)}</span></p>
          </div>
        ))}
        <div className="my-1 border-t border-dashed border-black" />
        <p className="flex justify-between"><span>Taxable</span><span>{t.taxable.toFixed(2)}</span></p>
        {inv.taxType === "inter" ? <p className="flex justify-between"><span>IGST</span><span>{t.igst.toFixed(2)}</span></p> : (
          <>
            <p className="flex justify-between"><span>CGST</span><span>{t.cgst.toFixed(2)}</span></p>
            <p className="flex justify-between"><span>SGST</span><span>{t.sgst.toFixed(2)}</span></p>
          </>
        )}
        {t.charges > 0 && <p className="flex justify-between"><span>Charges</span><span>{t.charges.toFixed(2)}</span></p>}
        {t.roundOff ? <p className="flex justify-between"><span>Round off</span><span>{t.roundOff.toFixed(2)}</span></p> : null}
        <p className="mt-1 flex justify-between border-t border-black pt-1 text-sm font-bold"><span>TOTAL</span><span>₹{t.grandTotal.toFixed(2)}</span></p>
        <p className="flex justify-between"><span>Paid</span><span>{inv.paidAmount.toFixed(2)}</span></p>
        {inv.due > 0 && <p className="flex justify-between font-bold"><span>Balance</span><span>{inv.due.toFixed(2)}</span></p>}
        <p className="mt-1 text-[10px]">{amountInWords(t.grandTotal)}</p>
        <div className="my-1 border-t border-dashed border-black" />
        <p className="text-center text-[10px]">Check batch & shade before fixing. Thank you!</p>
        <p className="mt-2 text-center print:hidden"><button type="button" onClick={() => window.print()} className="rounded border px-3 py-1">Print</button></p>
      </div>
    </div>
  );
}
