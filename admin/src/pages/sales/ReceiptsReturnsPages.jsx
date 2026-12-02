import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Ban, HandCoins, Send, Undo2 } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { Field, Input, Select } from "../../components/ui/Field.jsx";
import { EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import DocList from "../../components/DocList.jsx";
import StatusPill from "../../components/purchases/StatusPill.jsx";
import MoneyTotals from "../../components/purchases/MoneyTotals.jsx";
import CustomerPicker from "../../components/sales/CustomerPicker.jsx";
import { formatCurrency, formatDate } from "../../utils/format.js";
import { formatQty, lotLabel } from "../../utils/lots.js";
import { RECEIPT_METHODS, SALES_STATUS } from "../../utils/sales.js";
import { today } from "../../utils/purchases.js";
import { notifyApprovalsChanged } from "../../layout/useApprovalBadge.js";

// ═════════ Receipts ═════════
export function ReceiptsPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  return (
    <DocList
      title="Customer receipts"
      subtitle="Money received from customers. Extra money is kept as the customer's advance."
      actions={can("sales.collect") && <Button icon={HandCoins} onClick={() => navigate("/sales/receipts/new")}>Receive payment</Button>}
      endpoint="/sales/receipts"
      searchPlaceholder="Receipt number or customer"
      statuses={[["posted", "Received"], ["cancelled", "Cancelled"]]}
      icon={HandCoins}
      emptyTitle="No receipts"
      rowLink={(r) => `/sales/receipts/${r._id}`}
      columns={[
        { header: "Receipt", render: (r) => <><p className="font-medium text-slate-900">{r.number}</p><p className="text-xs text-slate-500">{formatDate(r.receiptDate)} · {r.createdByName}</p></> },
        { header: "Customer", render: (r) => <span className="text-slate-700">{r.customerName}</span> },
        { header: "Method", render: (r) => <span className="text-slate-600">{RECEIPT_METHODS[r.method]}{r.reference ? ` · ${r.reference}` : ""}</span> },
        { header: "Amount", align: "right", render: (r) => <span className="font-medium">{formatCurrency(r.amount)}</span> },
        { header: "Advance left", align: "right", render: (r) => (r.unallocated > 0 ? formatCurrency(r.unallocated) : "-") },
        { header: "Status", render: (r) => <StatusPill status={r.status} map={SALES_STATUS} /> },
      ]}
    />
  );
}

export function ReceiptFormPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [customer, setCustomer] = useState(null);
  const [form, setForm] = useState({ amount: "", method: "cash", reference: "", receiptDate: today(), notes: "" });
  const [invoices, setInvoices] = useState([]);
  const [mode, setMode] = useState("auto");
  const [alloc, setAlloc] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const id = params.get("customer");
    if (id) api.get(`/customers/${id}`).then((res) => setCustomer({ ...res.data.data, balance: res.data.data.account.balance, advance: res.data.data.account.advance })).catch(() => {});
  }, [params]);

  useEffect(() => {
    if (!customer) return;
    api
      .get("/sales/invoices", { params: { customer: customer._id, status: "unpaid,partially_paid", limit: 100 } })
      .then((res) => setInvoices([...res.data.data.items].sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate))))
      .catch(() => setInvoices([]));
  }, [customer]);

  const allocated = useMemo(() => Object.values(alloc).reduce((s, v) => s + (Number(v) || 0), 0), [alloc]);
  const totalDue = invoices.reduce((s, i) => s + i.due, 0);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const allocations = mode === "manual" ? Object.entries(alloc).filter(([, v]) => Number(v) > 0).map(([invoice, amount]) => ({ invoice, amount })) : undefined;
      const res = await api.post("/sales/receipts", { ...form, customer: customer._id, allocations });
      toast.success(res.data.message);
      navigate(`/sales/receipts/${res.data.data._id}`);
    } catch (err) {
      setError(getErrorMessage(err, "Could not save the receipt"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <Link to="/sales/receipts" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Receipts</Link>
      <PageHeader title="Receive payment" subtitle="Applied to the oldest unpaid invoices unless you choose. Anything extra becomes an advance." />
      <div className="space-y-6">
        <ErrorBanner message={error} />
        <Card className="space-y-4 p-5">
          <Field label="Customer" required><CustomerPicker value={customer} onChange={(c) => { setCustomer(c); setAlloc({}); }} /></Field>
          <div className="grid gap-4 md:grid-cols-4">
            <Field label="Amount ₹" required><Input type="number" min="0" step="0.01" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
            <Field label="Method">
              <Select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
                {Object.entries(RECEIPT_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label={form.method === "cheque" ? "Cheque no." : "Reference / UTR"} required={["bank_transfer", "cheque"].includes(form.method)}><Input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} /></Field>
            <Field label="Date"><Input type="date" value={form.receiptDate} onChange={(e) => setForm({ ...form, receiptDate: e.target.value })} /></Field>
          </div>
        </Card>
        {customer && (
          <Card>
            <CardHeader
              title={`Open invoices · ${formatCurrency(totalDue)} due`}
              action={
                <div className="flex gap-3 text-sm">
                  <label className="flex items-center gap-1.5"><input type="radio" checked={mode === "auto"} onChange={() => setMode("auto")} className="accent-blue-600" /> Oldest first</label>
                  <label className="flex items-center gap-1.5"><input type="radio" checked={mode === "manual"} onChange={() => setMode("manual")} className="accent-blue-600" /> Choose</label>
                </div>
              }
            />
            {invoices.length === 0 ? <EmptyState title="No open invoices" message="The whole amount will be kept as an advance." /> : (
              <table className="w-full text-sm">
                <tbody className="divide-y divide-slate-100">
                  {invoices.map((i) => (
                    <tr key={i._id}>
                      <td className="px-5 py-2.5"><p className="font-medium text-slate-900">{i.number}</p><p className="text-xs text-slate-500">{formatDate(i.invoiceDate)}</p></td>
                      <td className={`px-5 py-2.5 ${i.overdue ? "font-semibold text-rose-600" : "text-slate-600"}`}>due {formatDate(i.dueDate)}</td>
                      <td className="tabular px-5 py-2.5 text-right">{formatCurrency(i.due)}</td>
                      {mode === "manual" && <td className="px-5 py-2.5"><Input type="number" min="0" className="w-32" value={alloc[i._id] || ""} onChange={(e) => setAlloc({ ...alloc, [i._id]: e.target.value })} /></td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {mode === "manual" && <p className="px-5 py-3 text-sm text-slate-600">Allocated {formatCurrency(allocated)}</p>}
          </Card>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => navigate(-1)}>Cancel</Button>
          <Button type="submit" icon={HandCoins} loading={saving} disabled={!customer}>Save receipt</Button>
        </div>
      </div>
    </form>
  );
}

export function ReceiptDetailPage() {
  const { id } = useParams();
  const { can } = useAuth();
  const toast = useToast();
  const [r, setR] = useState(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    try {
      setR((await api.get(`/sales/receipts/${id}`)).data.data);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const cancel = async () => {
    try {
      const res = await api.post(`/sales/receipts/${id}/cancel`, { reason });
      toast.success(res.data.message);
      setOpen(false);
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!r) return <Spinner />;

  return (
    <div>
      <Link to="/sales/receipts" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Receipts</Link>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2"><h1 className="text-2xl font-semibold tracking-tight text-slate-900">{r.number}</h1><StatusPill status={r.status} map={SALES_STATUS} /></div>
          <p className="mt-1 text-sm text-slate-500">
            {formatCurrency(r.amount)} from {r.customer ? <Link to={`/customers/${r.customer._id}`} className="text-blue-600 hover:underline">{r.customerName}</Link> : r.customerName} · {RECEIPT_METHODS[r.method]}{r.reference ? ` ${r.reference}` : ""} · {formatDate(r.receiptDate)}
          </p>
          {r.cancelledReason && <p className="text-sm text-rose-600">Cancelled: {r.cancelledReason}</p>}
        </div>
        {r.status === "posted" && can("sales.approve") && <Button variant="ghost" icon={Ban} onClick={() => setOpen(true)}>Cancel receipt</Button>}
      </div>
      <Card>
        <CardHeader title="Applied to invoices" subtitle={r.unallocated > 0 ? `${formatCurrency(r.unallocated)} still available as advance` : undefined} />
        {r.allocations.length === 0 ? <EmptyState title="Kept as advance" /> : (
          <ul className="divide-y divide-slate-100">
            {r.allocations.map((a, i) => (
              <li key={i}><Link to={`/sales/invoices/${a.invoice}`} className="flex justify-between px-5 py-3 text-sm hover:bg-slate-50"><span className="font-medium">{a.invoiceNumber}</span><span className="tabular">{formatCurrency(a.amount)}</span></Link></li>
            ))}
          </ul>
        )}
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title="Cancel receipt?"
        footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Back</Button><Button variant="danger" disabled={!reason.trim()} onClick={cancel}>Cancel receipt</Button></>}>
        <div className="space-y-3 text-sm text-slate-600">
          <p>The invoices it paid become unpaid again and the customer's account is charged back.</p>
          <Field label="Reason" required><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Cheque bounced" /></Field>
        </div>
      </Modal>
    </div>
  );
}

// ═════════ Sales returns ═════════
export function SalesReturnsPage() {
  return (
    <DocList
      title="Sales returns"
      subtitle="Goods brought back by customers. Start a return from the invoice."
      endpoint="/sales/returns"
      searchPlaceholder="Return number or customer"
      statuses={[["pending_approval", "Waiting approval"], ["completed", "Completed"], ["rejected", "Rejected"], ["cancelled", "Cancelled"]]}
      icon={Undo2}
      emptyTitle="No returns"
      rowLink={(r) => `/sales/returns/${r._id}`}
      columns={[
        { header: "Return", render: (r) => <><p className="font-medium text-slate-900">{r.number}</p><p className="text-xs text-slate-500">{formatDate(r.createdAt)} · {r.invoiceNumber}</p></> },
        { header: "Customer", render: (r) => <span className="text-slate-700">{r.customerName}</span> },
        { header: "Reason", render: (r) => <span className="text-slate-600">{r.reason}</span> },
        { header: "Credit note", align: "right", render: (r) => formatCurrency(r.totals?.grandTotal) },
        { header: "Refund", align: "right", render: (r) => (r.refund?.amount ? formatCurrency(r.refund.amount) : "-") },
        { header: "Status", render: (r) => <StatusPill status={r.status} map={SALES_STATUS} /> },
      ]}
    />
  );
}

export function SalesReturnFormPage() {
  const [params] = useSearchParams();
  const invoiceId = params.get("invoice");
  const navigate = useNavigate();
  const toast = useToast();
  const [inv, setInv] = useState(null);
  const [rows, setRows] = useState({});
  const [reason, setReason] = useState("");
  const [refund, setRefund] = useState({ amount: "0", method: "cash", reference: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!invoiceId) return;
    api.get(`/sales/invoices/${invoiceId}`).then((res) => {
      setInv(res.data.data);
      setRows(Object.fromEntries(res.data.data.lines.map((l) => [l._id, { quantity: "", condition: "good" }])));
    }).catch((err) => setError(getErrorMessage(err)));
  }, [invoiceId]);

  const credit = useMemo(() => {
    if (!inv) return { total: 0, toInvoice: 0, toAccount: 0 };
    const total = inv.lines.reduce((s, l) => s + (l.lineTotal / l.quantity) * (Number(rows[l._id]?.quantity) || 0), 0);
    const toInvoice = Math.min(Math.max(inv.due, 0), total);
    return { total: Math.round(total * 100) / 100, toInvoice: Math.round(toInvoice * 100) / 100, toAccount: Math.round((total - toInvoice) * 100) / 100 };
  }, [inv, rows]);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await api.post("/sales/returns", {
        invoice: invoiceId, reason,
        lines: Object.entries(rows).filter(([, r]) => Number(r.quantity) > 0).map(([invoiceLine, r]) => ({ invoiceLine, ...r })),
        refund: inv.customer ? refund : { method: refund.method, reference: refund.reference },
      });
      toast.success(res.data.message);
      notifyApprovalsChanged();
      navigate(`/sales/returns/${res.data.data._id}`);
    } catch (err) {
      setError(getErrorMessage(err, "Could not save the return"));
    } finally {
      setSaving(false);
    }
  };

  if (!invoiceId) return <ErrorBanner message="Open the invoice and use “Return goods”." />;
  if (error && !inv) return <ErrorBanner message={error} />;
  if (!inv) return <Spinner />;

  return (
    <form onSubmit={submit}>
      <Link to={`/sales/invoices/${invoiceId}`} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> {inv.number}</Link>
      <PageHeader title="Sales return" subtitle={`${inv.customerName}. Good stock goes back to the same batch & shade; damaged goes to the damaged lot.`} />
      <div className="space-y-6">
        <ErrorBanner message={error} />
        <Card>
          <CardHeader title="What is coming back?" />
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              {inv.lines.map((l) => {
                const left = l.quantity - l.returnedQty;
                return (
                  <tr key={l._id} className={left <= 0 ? "opacity-50" : ""}>
                    <td className="px-5 py-2.5"><p className="font-medium text-slate-900">{l.productName}</p><p className="text-xs text-slate-500">{lotLabel(l.lotInfo)} · sold {formatQty(l.quantity, l.unit)}{l.returnedQty ? `, ${l.returnedQty} already back` : ""}</p></td>
                    <td className="px-5 py-2.5"><Input type="number" min="0" max={left} step="any" className="w-24" disabled={left <= 0} placeholder="0" value={rows[l._id]?.quantity} onChange={(e) => setRows({ ...rows, [l._id]: { ...rows[l._id], quantity: e.target.value } })} aria-label="Quantity" /></td>
                    <td className="px-5 py-2.5">
                      <Select className="w-32" disabled={left <= 0} value={rows[l._id]?.condition} onChange={(e) => setRows({ ...rows, [l._id]: { ...rows[l._id], condition: e.target.value } })} aria-label="Condition">
                        <option value="good">Good</option><option value="damaged">Damaged</option>
                      </Select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
        <Card className="space-y-4 p-5">
          <Field label="Reason" required><Input required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Extra boxes, shade mismatch, cracked" /></Field>
          <dl className="tabular space-y-1 text-sm">
            <div className="flex justify-between"><dt>Credit note (incl. GST)</dt><dd className="font-semibold">{formatCurrency(credit.total)}</dd></div>
            <div className="flex justify-between text-slate-600"><dt>Reduces the unpaid bill</dt><dd>{formatCurrency(credit.toInvoice)}</dd></div>
            <div className="flex justify-between text-slate-600"><dt>{inv.customer ? "Customer credit (advance or refund)" : "Refund to walk-in customer"}</dt><dd>{formatCurrency(credit.toAccount)}</dd></div>
          </dl>
          {credit.toAccount > 0 && (
            <div className="grid gap-3 sm:grid-cols-3">
              {inv.customer && <Field label="Refund now ₹" hint="0 = keep as advance"><Input type="number" min="0" max={credit.toAccount} value={refund.amount} onChange={(e) => setRefund({ ...refund, amount: e.target.value })} /></Field>}
              <Field label="Refund method">
                <Select value={refund.method} onChange={(e) => setRefund({ ...refund, method: e.target.value })}>
                  {Object.entries(RECEIPT_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
              </Field>
              <Field label="Reference"><Input value={refund.reference} onChange={(e) => setRefund({ ...refund, reference: e.target.value })} /></Field>
            </div>
          )}
        </Card>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => navigate(-1)}>Cancel</Button>
          <Button type="submit" icon={Send} loading={saving} disabled={!(credit.total > 0)}>Submit return</Button>
        </div>
      </div>
    </form>
  );
}

export function SalesReturnDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const [r, setR] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setR((await api.get(`/sales/returns/${id}`)).data.data);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const cancel = async () => {
    try {
      const res = await api.post(`/sales/returns/${id}/cancel`);
      toast.success(res.data.message);
      notifyApprovalsChanged();
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!r) return <Spinner />;

  return (
    <div>
      <Link to="/sales/returns" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Sales returns</Link>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2"><h1 className="text-2xl font-semibold tracking-tight text-slate-900">{r.number}</h1><StatusPill status={r.status} map={SALES_STATUS} /></div>
          <p className="mt-1 text-sm text-slate-500">On <Link to={`/sales/invoices/${r.invoice}`} className="text-blue-600 hover:underline">{r.invoiceNumber}</Link> · {r.customerName} · {r.reason}</p>
        </div>
        {["pending_approval", "changes_requested"].includes(r.status) && (String(r.createdBy) === String(user._id) || user.isSuperAdmin) && <Button variant="ghost" icon={Ban} onClick={cancel}>Cancel</Button>}
      </div>
      {r.status === "pending_approval" && r.approval && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Waiting for approval · <Link to={`/approvals/${r.approval._id}`} className="underline">{r.approval.requestNumber}</Link>. Stock and money move only after approval.</div>
      )}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Items returned" />
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              {r.lines.map((l) => (
                <tr key={l._id}>
                  <td className="px-5 py-2.5"><p className="font-medium text-slate-900">{l.productName}</p><p className="text-xs text-slate-500">{lotLabel(l.lotInfo)}</p></td>
                  <td className="tabular px-5 py-2.5 text-right">{formatQty(l.quantity, l.unit)}</td>
                  <td className="px-5 py-2.5">{l.condition === "damaged" ? <span className="text-rose-600">Damaged</span> : "Good"}</td>
                  <td className="tabular px-5 py-2.5 text-right font-medium">{formatCurrency(l.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card className="p-5">
          <MoneyTotals totals={r.totals} taxType={r.totals.igst ? "inter" : "intra"} extra={[
            ["Reduced the bill", r.creditToInvoice],
            ["Customer credit", r.creditToAccount],
            ...(r.refund?.amount ? [[`Refunded (${RECEIPT_METHODS[r.refund.method] || r.refund.method})`, r.refund.amount, "font-semibold text-rose-700"]] : []),
          ]} />
        </Card>
      </div>
    </div>
  );
}
