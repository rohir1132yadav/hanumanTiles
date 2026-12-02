import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, BarChart3, Ban, Camera, HandCoins, Plus, Receipt, Wallet, XCircle } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { Field, Input, Select } from "../../components/ui/Field.jsx";
import { Badge, EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import DocList from "../../components/DocList.jsx";
import StatusPill from "../../components/purchases/StatusPill.jsx";
import { formatCurrency, formatDate, formatDateTime } from "../../utils/format.js";
import { EXPENSE_STATUS, GST_RATES, firstOfMonth, todayIso } from "../../utils/accounting.js";
import { notifyApprovalsChanged } from "../../layout/useApprovalBadge.js";

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// ═════════════════════════════ LIST ═════════════════════════════

export function ExpensesPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const manager = can("expenses.edit", "expenses.approve", "accounting.view");
  return (
    <DocList
      title={manager ? "Expenses" : "My expense claims"}
      subtitle={manager ? "Vouchers paid by the business and staff claims waiting to be reimbursed" : "Fuel, tea, travel, small purchases you paid from your pocket"}
      actions={(
        <div className="flex gap-2">
          {can("expenses.edit", "expenses.approve", "accounting.view", "reports.view") && <Button variant="secondary" icon={BarChart3} onClick={() => navigate("/expenses/report")}>Report</Button>}
          {can("expenses.create") && <Button icon={Plus} onClick={() => navigate("/expenses/new")}>New expense</Button>}
        </div>
      )}
      endpoint="/expenses"
      searchPlaceholder="Number, description, shop or staff"
      statuses={Object.entries(EXPENSE_STATUS).map(([k, v]) => [k, v[1]])}
      icon={Wallet}
      emptyTitle="No expenses yet"
      rowLink={(e) => `/expenses/${e._id}`}
      columns={[
        { header: "Expense", render: (e) => <><p className="font-medium text-slate-900">{e.number}</p><p className="text-xs text-slate-500">{formatDate(e.expenseDate)} · {e.branch?.name}</p></> },
        { header: "For", render: (e) => <><p className="text-slate-800">{e.categoryName}</p><p className="max-w-xs truncate text-xs text-slate-500">{e.description}{e.payee ? ` · ${e.payee}` : ""}</p></> },
        { header: "Paid by", render: (e) => (e.paidBy === "staff" ? <span>{e.claimantName} <Badge tone="violet">claim</Badge></span> : "Business") },
        { header: "Amount", align: "right", render: (e) => formatCurrency(e.total) },
        { header: "Status", render: (e) => <StatusPill status={e.status} map={EXPENSE_STATUS} /> },
      ]}
    />
  );
}

// ═════════════════════════════ NEW EXPENSE ═════════════════════════════

function BillUploader({ photos, onChange }) {
  const toast = useToast();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const upload = async (files) => {
    setBusy(true);
    let next = [...photos];
    for (const file of files || []) {
      if (next.length >= 5) break;
      try {
        const data = new FormData();
        data.append("image", file);
        next = [...next, (await api.post("/uploads/expense-bill", data)).data.data.url];
      } catch (err) {
        toast.error(`${file.name}: ${getErrorMessage(err, "upload failed")}`);
      }
    }
    onChange(next);
    setBusy(false);
    if (input.current) input.current.value = "";
  };
  return (
    <div className="flex flex-wrap gap-2">
      {photos.map((url) => (
        <div key={url} className="relative">
          <img src={url} alt="Bill" className="h-20 w-20 rounded-lg object-cover" />
          <button type="button" onClick={() => onChange(photos.filter((p) => p !== url))} className="absolute -right-1 -top-1 rounded-full bg-white text-rose-600 shadow" aria-label="Remove photo"><XCircle size={18} /></button>
        </div>
      ))}
      {photos.length < 5 && (
        <button type="button" onClick={() => input.current?.click()} disabled={busy} className="flex h-20 w-20 flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 text-xs text-slate-500 hover:border-blue-400">
          <Camera size={20} />{busy ? "Uploading" : "Bill photo"}
        </button>
      )}
      <input ref={input} type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={(e) => upload(e.target.files)} />
    </div>
  );
}

export function ExpenseFormPage() {
  const { user, can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const canPayFromAccount = can("expenses.edit", "accounting.create");
  const [options, setOptions] = useState({ categories: [], money: [] });
  const [branches, setBranches] = useState([]);
  const [form, setForm] = useState({
    branch: user.branches?.[0] || "", expenseDate: todayIso(), category: "", description: "", payee: "",
    vendorGstin: "", billNumber: "", amount: "", gstRate: "0", interState: false, paidBy: canPayFromAccount ? "account" : "staff", paidFrom: "", reference: "", attachments: [],
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get("/accounting/accounts/options").then((res) => {
      setOptions(res.data.data);
      setForm((f) => ({ ...f, paidFrom: res.data.data.money.find((m) => m.kind === "cash")?._id || res.data.data.money[0]?._id || "" }));
    }).catch((err) => setError(getErrorMessage(err)));
    api.get("/branches").then((res) => {
      setBranches(res.data.data);
      setForm((f) => ({ ...f, branch: f.branch || res.data.data[0]?._id || "" }));
    }).catch(() => {});
  }, []);

  const set = (f) => (e) => setForm({ ...form, [f]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const gst = r2((Number(form.amount) || 0) * (Number(form.gstRate) || 0) / 100);
  const total = r2((Number(form.amount) || 0) + gst);
  const groups = [...new Set(options.categories.map((c) => c.group))];

  const submit = async () => {
    setSaving(true);
    setError("");
    try {
      const res = await api.post("/expenses", { ...form, paidFrom: form.paidBy === "account" ? form.paidFrom : undefined });
      toast.success(res.data.message);
      notifyApprovalsChanged();
      navigate(`/expenses/${res.data.data._id}`);
    } catch (err) {
      setError(getErrorMessage(err, "Could not save the expense"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl">
      <Link to="/expenses" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Expenses</Link>
      <PageHeader title="New expense" subtitle="Add a photo of the bill. Large amounts go to a manager for approval." />
      <ErrorBanner message={error} />
      <Card className="space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="What for" required>
            <Select value={form.category} onChange={set("category")}>
              <option value="">Choose…</option>
              {groups.map((g) => <optgroup key={g} label={g}>{options.categories.filter((c) => c.group === g).map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}</optgroup>)}
            </Select>
          </Field>
          <Field label="Date"><Input type="date" max={todayIso()} value={form.expenseDate} onChange={set("expenseDate")} /></Field>
          {branches.length > 0 && <Field label="Branch"><Select value={form.branch} onChange={set("branch")}>{branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}</Select></Field>}
        </div>
        <Field label="Description" required><Input value={form.description} onChange={set("description")} placeholder="e.g. Diesel for RJ14 GB 2222, Jaipur → Ajmer delivery" /></Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Paid to (shop / vendor)"><Input value={form.payee} onChange={set("payee")} /></Field>
          <Field label="Bill number"><Input value={form.billNumber} onChange={set("billNumber")} /></Field>
          <Field label="Vendor GSTIN" hint="Only then GST is claimed back"><Input value={form.vendorGstin} onChange={(e) => setForm({ ...form, vendorGstin: e.target.value.toUpperCase() })} maxLength={15} /></Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Amount before GST ₹" required><Input type="number" min="0" value={form.amount} onChange={set("amount")} /></Field>
          <Field label="GST rate"><Select value={form.gstRate} onChange={set("gstRate")}>{GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}</Select></Field>
          <div className="rounded-lg bg-slate-50 p-3 text-sm"><p className="text-slate-500">Total</p><p className="tabular text-lg font-semibold">{formatCurrency(total)}</p>{gst > 0 && <p className="text-xs text-slate-500">GST {formatCurrency(gst)}{form.vendorGstin ? " (input credit)" : " (no GSTIN: part of cost)"}</p>}</div>
        </div>
        {gst > 0 && form.vendorGstin && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.interState} onChange={set("interState")} /> Vendor is in another state (IGST)</label>}

        <div>
          <p className="mb-2 text-sm font-medium text-slate-700">Who paid?</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setForm({ ...form, paidBy: "staff" })} className={`rounded-lg border px-3 py-2 text-sm ${form.paidBy === "staff" ? "border-blue-500 bg-blue-50 text-blue-800" : "border-slate-300"}`}>I paid — reimburse me</button>
            {canPayFromAccount && <button type="button" onClick={() => setForm({ ...form, paidBy: "account" })} className={`rounded-lg border px-3 py-2 text-sm ${form.paidBy === "account" ? "border-blue-500 bg-blue-50 text-blue-800" : "border-slate-300"}`}>Paid from a business account</button>}
          </div>
          {form.paidBy === "account" && (
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <Field label="Paid from"><Select value={form.paidFrom} onChange={set("paidFrom")}>{options.money.map((m) => <option key={m._id} value={m._id}>{m.name}</option>)}</Select></Field>
              <Field label="Reference" hint="UPI / cheque no."><Input value={form.reference} onChange={set("reference")} /></Field>
            </div>
          )}
        </div>
        <Field label="Bill photos"><BillUploader photos={form.attachments} onChange={(attachments) => setForm({ ...form, attachments })} /></Field>
        <div className="flex justify-end"><Button icon={Receipt} loading={saving} disabled={!form.category || !form.description.trim() || !(Number(form.amount) > 0)} onClick={submit}>Submit expense</Button></div>
      </Card>
    </div>
  );
}

// ═════════════════════════════ DETAIL ═════════════════════════════

export function ExpenseDetailPage() {
  const { id } = useParams();
  const { user, can } = useAuth();
  const toast = useToast();
  const [e, setE] = useState(null);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState(null);
  const [form, setForm] = useState({ reason: "", account: "", reference: "" });
  const [money, setMoney] = useState([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.get(`/expenses/${id}`).then((res) => setE(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);

  const openReimburse = async () => {
    try {
      const res = await api.get("/accounting/accounts/options");
      setMoney(res.data.data.money);
      setForm({ ...form, account: res.data.data.money[0]?._id || "" });
    } catch { /* keep empty */ }
    setDialog("reimburse");
  };
  const run = async (fn) => {
    setBusy(true);
    try {
      const res = await fn();
      toast.success(res.data.message);
      notifyApprovalsChanged();
      setDialog(null);
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!e) return <Spinner />;
  const waiting = ["pending_approval", "changes_requested"].includes(e.status);
  const booked = ["approved", "paid"].includes(e.status);
  const mine = String(e.createdBy) === String(user._id);
  const lastAsk = e.approval?.history ? [...e.approval.history].reverse().find((h) => ["changes_requested", "rejected"].includes(h.action)) : null;

  return (
    <div>
      <Link to="/expenses" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Expenses</Link>
      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2"><h1 className="text-2xl font-semibold tracking-tight text-slate-900">{e.number}</h1><StatusPill status={e.status} map={EXPENSE_STATUS} /></div>
          <p className="mt-1 text-sm text-slate-500">{e.categoryName} · {formatDate(e.expenseDate)} · {e.branch?.name} · by {e.createdByName}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {e.status === "approved" && e.paidBy === "staff" && can("accounting.create") && <Button icon={HandCoins} onClick={openReimburse}>Reimburse {e.claimantName}</Button>}
          {((waiting && (mine || can("expenses.edit"))) || (booked && can("expenses.approve", "accounting.approve"))) && <Button variant="ghost" icon={Ban} onClick={() => { setForm({ ...form, reason: "" }); setDialog("cancel"); }}>Cancel</Button>}
        </div>
      </div>

      {e.status === "pending_approval" && e.approval && <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Waiting for approval · <Link to={`/approvals/${e.approval._id}`} className="underline">{e.approval.requestNumber}</Link></div>}
      {["changes_requested", "rejected"].includes(e.status) && lastAsk && <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">{lastAsk.byName}: <strong>{lastAsk.comment}</strong>{e.status === "changes_requested" ? ". Cancel this one and submit a corrected expense." : ""}</div>}
      {e.status === "approved" && <div className="mb-6 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">Approved. {formatCurrency(e.total)} is owed to {e.claimantName} until the accountant reimburses it.</div>}
      {e.cancelledReason && <div className="mb-6 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm">Cancelled: {e.cancelledReason}</div>}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="space-y-2 p-5 text-sm lg:col-span-2">
          <p className="text-base text-slate-900">{e.description}</p>
          {e.payee && <p className="text-slate-600">Paid to: {e.payee}{e.billNumber ? ` · bill ${e.billNumber}` : ""}{e.vendorGstin ? ` · GSTIN ${e.vendorGstin}` : ""}</p>}
          <p className="text-slate-600">{e.paidBy === "staff" ? `Paid by ${e.claimantName} (claim)` : `Paid from ${e.paidFrom?.name || "-"}${e.reference ? ` · ${e.reference}` : ""}`}</p>
          {e.reimbursedAt && <p className="text-emerald-700">Reimbursed {formatDateTime(e.reimbursedAt)} from {e.reimbursedFrom?.name} by {e.reimbursedByName}</p>}
          <div className="flex flex-wrap gap-2 pt-2">
            {e.attachments.map((url) => <a key={url} href={url} target="_blank" rel="noreferrer"><img src={url} alt="Bill" className="h-24 w-24 rounded-lg object-cover" /></a>)}
            {!e.attachments.length && <p className="text-xs text-slate-400">No bill photo attached</p>}
          </div>
        </Card>
        <Card className="p-5 text-sm">
          <dl className="space-y-2">
            <div className="flex justify-between"><dt className="text-slate-600">Amount</dt><dd className="tabular">{formatCurrency(e.amount)}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-600">GST {e.gstRate}%</dt><dd className="tabular">{formatCurrency(e.gstAmount)}</dd></div>
            <div className="flex justify-between border-t border-slate-100 pt-2 font-semibold"><dt>Total</dt><dd className="tabular">{formatCurrency(e.total)}</dd></div>
          </dl>
          {e.gstAmount > 0 && <p className="mt-2 text-xs text-slate-500">{e.gstClaimable ? `Input credit claimed (${e.interState ? "IGST" : "CGST + SGST"})` : "No vendor GSTIN: GST is part of the cost"}</p>}
        </Card>
      </div>

      <Modal open={dialog === "reimburse"} onClose={() => setDialog(null)} title={`Reimburse ${e.claimantName} ${formatCurrency(e.total)}`}
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button><Button loading={busy} onClick={() => run(() => api.post(`/expenses/${id}/reimburse`, { account: form.account, reference: form.reference }))}>Pay</Button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Pay from"><Select value={form.account} onChange={(ev) => setForm({ ...form, account: ev.target.value })}>{money.map((m) => <option key={m._id} value={m._id}>{m.name}</option>)}</Select></Field>
          <Field label="Reference" hint="UPI / IMPS no."><Input value={form.reference} onChange={(ev) => setForm({ ...form, reference: ev.target.value })} /></Field>
        </div>
      </Modal>
      <Modal open={dialog === "cancel"} onClose={() => setDialog(null)} title={`Cancel ${e.number}?`}
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Back</Button><Button variant="danger" loading={busy} disabled={!form.reason.trim()} onClick={() => run(() => api.post(`/expenses/${id}/cancel`, { reason: form.reason }))}>Cancel expense</Button></>}>
        <div className="space-y-3 text-sm text-slate-600">
          {booked && <p>The expense{e.reimbursedAt ? " and the reimbursement" : ""} will be reversed in the books.</p>}
          <Field label="Reason" required><Input value={form.reason} onChange={(ev) => setForm({ ...form, reason: ev.target.value })} /></Field>
        </div>
      </Modal>
    </div>
  );
}

// ═════════════════════════════ REPORT ═════════════════════════════

export function ExpenseReportPage() {
  const [p, setP] = useState({ from: firstOfMonth(), to: todayIso() });
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api.get("/expenses/report", { params: p }).then((res) => setData(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, [p]);
  return (
    <div>
      <Link to="/expenses" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Expenses</Link>
      <PageHeader title="Expense report" subtitle="Booked expenses (approved or paid)" actions={(
        <div className="flex gap-2">
          <Input type="date" className="w-40" value={p.from} onChange={(e) => setP({ ...p, from: e.target.value })} aria-label="From" />
          <Input type="date" className="w-40" value={p.to} onChange={(e) => setP({ ...p, to: e.target.value })} aria-label="To" />
        </div>
      )} />
      <ErrorBanner message={error} />
      {!data ? <Spinner /> : (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader title={`By category · ${formatCurrency(data.total)}`} />
            {data.byCategory.length === 0 ? <EmptyState icon={Wallet} title="No expenses in this period" /> : (
              <ul className="divide-y divide-slate-100">
                {data.byCategory.map((c) => (
                  <li key={c._id} className="px-5 py-3 text-sm">
                    <div className="flex justify-between"><span className="font-medium text-slate-900">{c.name} <span className="text-xs text-slate-500">({c.count})</span></span><span className="tabular font-medium">{formatCurrency(c.total)}</span></div>
                    <div className="mt-1 h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-blue-500" style={{ width: `${data.total ? (c.total / data.total) * 100 : 0}%` }} /></div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <div className="space-y-6">
            <Card className="p-5 text-sm"><p className="text-slate-500">Approved claims not yet reimbursed</p><p className="tabular mt-1 text-2xl font-semibold">{formatCurrency(data.toReimburse.total)}</p><p className="text-xs text-slate-500">{data.toReimburse.count} claim(s)</p></Card>
            <Card>
              <CardHeader title="By branch" />
              <ul className="divide-y divide-slate-100">{data.byBranch.map((b) => <li key={b._id} className="flex justify-between px-5 py-2.5 text-sm"><span>{b.name}</span><span className="tabular">{formatCurrency(b.total)}</span></li>)}</ul>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
