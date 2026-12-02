import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Ban, Plus, Send, Wallet } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import { Field, Input, Select, Textarea } from "../../components/ui/Field.jsx";
import { EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import DocList from "../../components/DocList.jsx";
import StatusPill from "../../components/purchases/StatusPill.jsx";
import { formatCurrency, formatDate } from "../../utils/format.js";
import { PAYMENT_METHODS, today } from "../../utils/purchases.js";
import { notifyApprovalsChanged } from "../../layout/useApprovalBadge.js";

export function PaymentsPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  return (
    <DocList
      title="Supplier payments"
      subtitle="Money paid to suppliers. Payments follow the approval rules before bills are marked paid."
      actions={can("accounting.create") && <Button icon={Plus} onClick={() => navigate("/purchases/payments/new")}>New payment</Button>}
      endpoint="/purchases/payments"
      statuses={[["pending_approval", "Waiting approval"], ["paid", "Paid"], ["rejected", "Rejected"], ["cancelled", "Cancelled"]]}
      icon={Wallet}
      emptyTitle="No payments yet"
      rowLink={(p) => `/purchases/payments/${p._id}`}
      columns={[
        { header: "Payment", render: (p) => <><p className="font-medium text-slate-900">{p.number}</p><p className="text-xs text-slate-500">{formatDate(p.paymentDate)} · {p.createdByName}</p></> },
        { header: "Supplier", render: (p) => <span className="text-slate-700">{p.supplierName}</span> },
        { header: "Method", render: (p) => <span className="text-slate-600">{PAYMENT_METHODS[p.method]}{p.reference ? ` · ${p.reference}` : ""}</span> },
        { header: "Amount", align: "right", render: (p) => <span className="font-medium">{formatCurrency(p.amount)}</span> },
        { header: "Status", render: (p) => <StatusPill status={p.status} /> },
      ]}
    />
  );
}

export function PaymentFormPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [suppliers, setSuppliers] = useState([]);
  const [form, setForm] = useState({ supplier: params.get("supplier") || "", amount: "", method: "bank_transfer", reference: "", paymentDate: today(), notes: "" });
  const [bills, setBills] = useState([]);
  const [mode, setMode] = useState(params.get("invoice") ? "manual" : "auto");
  const [alloc, setAlloc] = useState({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get("/suppliers", { params: { status: "active", limit: 100 } }).then((res) => setSuppliers(res.data.data.items)).catch(() => {});
  }, []);

  // Open bills of the chosen supplier, oldest due first
  useEffect(() => {
    if (!form.supplier) return;
    api
      .get("/purchases/invoices", { params: { supplier: form.supplier, status: "unpaid,partially_paid", limit: 100 } })
      .then((res) => {
        const open = [...res.data.data.items].sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));
        setBills(open);
        const preset = params.get("invoice");
        if (preset) {
          const bill = open.find((b) => b._id === preset);
          if (bill) {
            setAlloc({ [bill._id]: String(bill.due) });
            setForm((f) => ({ ...f, amount: String(bill.due) }));
          }
        }
      })
      .catch(() => setBills([]));
  }, [form.supplier, params]);

  const supplier = suppliers.find((s) => s._id === form.supplier);
  const allocated = useMemo(() => Object.values(alloc).reduce((s, v) => s + (Number(v) || 0), 0), [alloc]);
  const totalDue = bills.reduce((s, b) => s + b.due, 0);

  const onSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const allocations = mode === "manual" ? Object.entries(alloc).filter(([, v]) => Number(v) > 0).map(([invoice, amount]) => ({ invoice, amount })) : [];
      const res = await api.post("/purchases/payments", { ...form, allocations });
      toast.success(res.data.message);
      notifyApprovalsChanged();
      navigate(`/purchases/payments/${res.data.data._id}`);
    } catch (err) {
      setError(getErrorMessage(err, "Could not save the payment"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={onSubmit}>
      <Link to="/purchases/payments" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Payments</Link>
      <PageHeader title="Pay a supplier" subtitle="If the rules need it, the payment goes to the Approval Center first. Bills are marked paid only after approval." />

      <div className="space-y-6">
        <ErrorBanner message={error} />
        <Card className="p-5">
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Supplier" required>
              <Select required value={form.supplier} onChange={(e) => { setForm({ ...form, supplier: e.target.value }); setAlloc({}); }}>
                <option value="">Choose supplier</option>
                {suppliers.map((s) => <option key={s._id} value={s._id}>{s.name} — owed {formatCurrency(s.balance)}</option>)}
              </Select>
            </Field>
            <Field label="Amount ₹" required><Input type="number" min="0" step="0.01" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
            <Field label="Payment date"><Input type="date" value={form.paymentDate} onChange={(e) => setForm({ ...form, paymentDate: e.target.value })} /></Field>
            <Field label="Method">
              <Select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
                {Object.entries(PAYMENT_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label={form.method === "cheque" ? "Cheque no." : "UTR / reference"} required={["bank_transfer", "cheque", "upi"].includes(form.method)}>
              <Input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
            </Field>
            <Field label="Notes"><Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
          </div>
          {supplier && (
            <p className="mt-3 text-sm text-slate-600">
              Owed to {supplier.name}: <strong>{formatCurrency(supplier.balance)}</strong> · open bills {formatCurrency(totalDue)}
              {Number(form.amount) > supplier.balance + 0.005 && <span className="ml-2 text-amber-700">More than owed — the extra is kept as an advance.</span>}
            </p>
          )}
        </Card>

        {form.supplier && (
          <Card>
            <CardHeader
              title="Which bills does this pay?"
              action={
                <div className="flex gap-3 text-sm">
                  <label className="flex items-center gap-1.5"><input type="radio" checked={mode === "auto"} onChange={() => setMode("auto")} className="accent-blue-600" /> Oldest first</label>
                  <label className="flex items-center gap-1.5"><input type="radio" checked={mode === "manual"} onChange={() => setMode("manual")} className="accent-blue-600" /> Choose</label>
                </div>
              }
            />
            {bills.length === 0 ? <EmptyState title="No open bills" message="The payment will be kept as an advance." /> : (
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr><th className="px-5 py-2 font-medium">Bill</th><th className="px-5 py-2 font-medium">Due</th><th className="px-5 py-2 text-right font-medium">Balance</th>{mode === "manual" && <th className="px-5 py-2 font-medium">Pay now ₹</th>}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bills.map((b) => (
                    <tr key={b._id}>
                      <td className="px-5 py-2.5"><p className="font-medium text-slate-900">{b.supplierInvoiceNumber}</p><p className="text-xs text-slate-500">{b.number}</p></td>
                      <td className={`px-5 py-2.5 ${b.overdue ? "font-semibold text-rose-600" : "text-slate-600"}`}>{formatDate(b.dueDate)}</td>
                      <td className="tabular px-5 py-2.5 text-right">{formatCurrency(b.due)}</td>
                      {mode === "manual" && (
                        <td className="px-5 py-2.5"><Input type="number" min="0" max={b.due} step="0.01" className="w-32" value={alloc[b._id] || ""} onChange={(e) => setAlloc({ ...alloc, [b._id]: e.target.value })} /></td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {mode === "manual" && <p className="px-5 py-3 text-sm text-slate-600">Allocated {formatCurrency(allocated)} of {formatCurrency(Number(form.amount) || 0)}</p>}
          </Card>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => navigate(-1)}>Cancel</Button>
          <Button type="submit" icon={Send} loading={saving} disabled={!form.supplier}>Submit payment</Button>
        </div>
      </div>
    </form>
  );
}

export function PaymentDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const [p, setP] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setP((await api.get(`/purchases/payments/${id}`)).data.data);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const cancel = async () => {
    try {
      const res = await api.post(`/purchases/payments/${id}/cancel`);
      toast.success(res.data.message);
      notifyApprovalsChanged();
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!p) return <Spinner />;
  const mine = String(p.createdBy) === String(user._id) || user.isSuperAdmin;

  return (
    <div>
      <Link to="/purchases/payments" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Payments</Link>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex items-center gap-2"><h1 className="text-2xl font-semibold tracking-tight text-slate-900">{p.number}</h1><StatusPill status={p.status} /></div>
          <p className="mt-1 text-sm text-slate-500">
            {formatCurrency(p.amount)} to <Link to={`/suppliers/${p.supplier._id}`} className="text-blue-600 hover:underline">{p.supplier.name}</Link> · {PAYMENT_METHODS[p.method]}{p.reference ? ` ${p.reference}` : ""} · {formatDate(p.paymentDate)}
          </p>
        </div>
        {["pending_approval", "changes_requested"].includes(p.status) && mine && <Button variant="ghost" icon={Ban} onClick={cancel}>Cancel payment</Button>}
      </div>

      {p.status === "pending_approval" && p.approval && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Waiting for approval · <Link to={`/approvals/${p.approval._id}`} className="underline">{p.approval.requestNumber}</Link>. Bills are marked paid only after approval.</div>
      )}

      <Card>
        <CardHeader title={p.status === "paid" ? "Applied to bills" : "Requested allocation"} subtitle={p.status === "paid" && p.unallocated > 0 ? `${formatCurrency(p.unallocated)} kept as an advance` : p.autoAllocate ? "Oldest bills first" : undefined} />
        {p.allocations.length === 0 ? <EmptyState title={p.status === "paid" ? "No bills were open: kept as an advance" : "Will pay the oldest bills first"} /> : (
          <ul className="divide-y divide-slate-100">
            {p.allocations.map((a) => (
              <li key={a.invoice}>
                <Link to={`/purchases/invoices/${a.invoice}`} className="flex justify-between px-5 py-3 text-sm hover:bg-slate-50">
                  <span className="font-medium text-slate-900">{a.invoiceNumber}</span><span className="tabular">{formatCurrency(a.amount)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {p.notes && <Card className="mt-6 p-5"><Field label="Notes"><Textarea readOnly value={p.notes} /></Field></Card>}
    </div>
  );
}
