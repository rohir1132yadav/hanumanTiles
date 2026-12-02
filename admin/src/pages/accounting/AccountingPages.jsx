import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, NavLink, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft, ArrowLeftRight, BookOpen, Download, Landmark, Lock, Pencil, Plus, RefreshCw, Settings, Trash2, Undo2, Unlock,
} from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader, PageHeader, StatCard } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { Field, Input, Select, Textarea } from "../../components/ui/Field.jsx";
import { Badge, EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import Pagination from "../../components/ui/Pagination.jsx";
import StatusPill from "../../components/purchases/StatusPill.jsx";
import { formatCurrency, formatDate } from "../../utils/format.js";
import { exportCsv } from "../../utils/exportCsv.js";
import { useDebounced } from "../../utils/hooks.js";
import { notifyApprovalsChanged } from "../../layout/useApprovalBadge.js";
import {
  ACCOUNT_TYPES, TYPE_ORDER, JOURNAL_KINDS, MJ_STATUS, PAYMENT_METHODS, firstOfMonth, todayIso, refLink,
} from "../../utils/accounting.js";

const money = (n) => (n < 0 ? `(${formatCurrency(-n)})` : formatCurrency(n));
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export function AccountingTabs() {
  const { can } = useAuth();
  const tab = ({ isActive }) => `whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium ${isActive ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"}`;
  return (
    <div className="mb-5 flex gap-1 overflow-x-auto">
      <NavLink to="/accounting" end className={tab}>Overview</NavLink>
      <NavLink to="/accounting/accounts" className={tab}>Chart of accounts</NavLink>
      <NavLink to="/accounting/journals" className={tab}>Day book</NavLink>
      <NavLink to="/accounting/manual-journals" className={tab}>Journals</NavLink>
      <NavLink to="/accounting/reports" className={tab}>Reports</NavLink>
      {can("accounting.edit", "accounting.approve") && <NavLink to="/accounting/settings" className={tab}>Settings</NavLink>}
    </div>
  );
}

// ═════════════════════════════ OVERVIEW ═════════════════════════════

export function AccountingOverviewPage() {
  const { can } = useAuth();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [transfer, setTransfer] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.get("/accounting/summary").then((res) => setData(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const saveTransfer = async () => {
    setBusy(true);
    try {
      const res = await api.post("/accounting/transfers", transfer);
      toast.success(res.data.message);
      setTransfer(null);
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!data) return <Spinner />;
  const active = data.money.filter((m) => m.isActive);

  return (
    <div>
      <PageHeader title="Accounting" subtitle="Double-entry books, filled automatically from sales, purchases, stock and expenses"
        actions={can("accounting.create") && active.length > 1 && <Button icon={ArrowLeftRight} onClick={() => setTransfer({ from: active[0]._id, to: active[1]._id, amount: "", date: todayIso(), reference: "", narration: "" })}>Transfer money</Button>} />
      <AccountingTabs />
      {data.lockDate && <p className="mb-4 flex items-center gap-2 text-sm text-slate-500"><Lock size={14} /> Books locked up to {formatDate(data.lockDate)}</p>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Cash & bank" value={formatCurrency(data.cashAndBank)} sub={`${active.length} account(s)`} icon={Landmark} tone="blue" />
        <StatCard label="Customers owe us" value={formatCurrency(data.receivable)} sub="Customers (receivable)" icon={BookOpen} tone="green" />
        <StatCard label="We owe suppliers" value={formatCurrency(data.payable)} sub={data.billsPending > 0.5 ? `+ ${formatCurrency(data.billsPending)} goods received, bill pending` : "Suppliers (payable)"} icon={BookOpen} tone="amber" />
        <StatCard label="Stock value (books)" value={formatCurrency(data.stockValue)} sub={data.staffPayable > 0.5 ? `Staff to reimburse ${formatCurrency(data.staffPayable)}` : "At average cost"} icon={BookOpen} tone="violet" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Cash & bank accounts" subtitle="Click an account to see its book" />
          <ul className="divide-y divide-slate-100">
            {data.money.map((m) => (
              <li key={m._id}>
                <Link to={`/accounting/accounts/${m._id}`} className="flex items-center justify-between px-5 py-3 text-sm hover:bg-slate-50">
                  <span><span className="font-medium text-slate-900">{m.name}</span> <span className="text-xs text-slate-500">{m.code} · {m.kind}</span>{!m.isActive && <Badge tone="slate">Inactive</Badge>}</span>
                  <span className={`tabular font-semibold ${m.balance < 0 ? "text-rose-600" : "text-slate-900"}`}>{money(m.balance)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="p-5">
          <p className="text-sm font-semibold text-slate-900">This month</p>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-slate-600">Net sales</dt><dd className="tabular">{money(data.month.netSales)}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-600">Gross profit</dt><dd className="tabular">{money(data.month.grossProfit)}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-600">Expenses</dt><dd className="tabular">{money(-data.month.expenses)}</dd></div>
            <div className="flex justify-between border-t border-slate-100 pt-2 font-semibold"><dt>Net profit</dt><dd className={`tabular ${data.month.netProfit < 0 ? "text-rose-600" : "text-emerald-700"}`}>{money(data.month.netProfit)}</dd></div>
          </dl>
          <Link to="/accounting/reports/profit-loss" className="mt-4 inline-block text-sm text-blue-600 hover:underline">Full profit & loss →</Link>
        </Card>
      </div>

      <Modal open={Boolean(transfer)} onClose={() => setTransfer(null)} title="Move money between accounts"
        footer={<><Button variant="secondary" onClick={() => setTransfer(null)}>Cancel</Button><Button loading={busy} onClick={saveTransfer}>Record transfer</Button></>}>
        {transfer && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="From"><Select value={transfer.from} onChange={(e) => setTransfer({ ...transfer, from: e.target.value })}>{active.map((m) => <option key={m._id} value={m._id}>{m.name} ({formatCurrency(m.balance)})</option>)}</Select></Field>
            <Field label="To"><Select value={transfer.to} onChange={(e) => setTransfer({ ...transfer, to: e.target.value })}>{active.map((m) => <option key={m._id} value={m._id}>{m.name}</option>)}</Select></Field>
            <Field label="Amount ₹" required><Input type="number" min="0" value={transfer.amount} onChange={(e) => setTransfer({ ...transfer, amount: e.target.value })} /></Field>
            <Field label="Date"><Input type="date" value={transfer.date} onChange={(e) => setTransfer({ ...transfer, date: e.target.value })} /></Field>
            <Field label="Reference" hint="Deposit slip, cheque no."><Input value={transfer.reference} onChange={(e) => setTransfer({ ...transfer, reference: e.target.value })} /></Field>
            <Field label="Note"><Input value={transfer.narration} onChange={(e) => setTransfer({ ...transfer, narration: e.target.value })} placeholder="e.g. Cash deposited in bank" /></Field>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ═════════════════════════════ CHART OF ACCOUNTS ═════════════════════════════

export function ChartOfAccountsPage() {
  const { can } = useAuth();
  const toast = useToast();
  const [accounts, setAccounts] = useState(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.get("/accounting/accounts").then((res) => setAccounts(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const grouped = useMemo(() => TYPE_ORDER.map((type) => {
    const list = (accounts || []).filter((a) => a.type === type);
    const groups = [...new Set(list.map((a) => a.group))].map((g) => ({ group: g, accounts: list.filter((a) => a.group === g) }));
    return { type, groups, total: r2(list.reduce((s, a) => s + a.balance, 0)) };
  }), [accounts]);

  const openNew = () => {
    setEditing({});
    setForm({ code: "", name: "", type: "expense", group: "", kind: "", openingBalance: "", openingDate: todayIso(), description: "", bank: { bankName: "", accountNumber: "", ifsc: "" } });
  };
  const openEdit = (a) => {
    setEditing(a);
    setForm({ name: a.name, group: a.group, description: a.description || "", isActive: a.isActive, bank: a.bank || { bankName: "", accountNumber: "", ifsc: "" } });
  };
  const save = async () => {
    setBusy(true);
    try {
      const res = editing._id ? await api.patch(`/accounting/accounts/${editing._id}`, form) : await api.post("/accounting/accounts", form);
      toast.success(res.data.message);
      setEditing(null);
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const set = (f) => (e) => setForm({ ...form, [f]: e.target.value });

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!accounts) return <Spinner />;

  return (
    <div>
      <PageHeader title="Chart of accounts" subtitle="Accounts marked AUTO are kept by the system from documents and cannot be used in manual journals"
        actions={(
          <div className="flex gap-2">
            <Button variant="secondary" icon={Download} onClick={() => exportCsv("chart-of-accounts.csv", [
              { header: "Code", value: (a) => a.code }, { header: "Name", value: (a) => a.name }, { header: "Type", value: (a) => a.type },
              { header: "Group", value: (a) => a.group }, { header: "Balance", value: (a) => a.balance },
            ], accounts)}>Export</Button>
            {can("accounting.create") && <Button icon={Plus} onClick={openNew}>Add account</Button>}
          </div>
        )} />
      <AccountingTabs />
      <div className="space-y-6">
        {grouped.filter((t) => t.groups.length).map((t) => (
          <Card key={t.type}>
            <CardHeader title={ACCOUNT_TYPES[t.type]} action={<span className="tabular text-sm font-semibold">{money(t.total)}</span>} />
            {t.groups.map((g) => (
              <div key={g.group}>
                <p className="bg-slate-50 px-5 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">{g.group}</p>
                <ul className="divide-y divide-slate-100">
                  {g.accounts.map((a) => (
                    <li key={a._id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                      <Link to={`/accounting/accounts/${a._id}`} className="min-w-0 hover:underline">
                        <span className="tabular mr-2 text-slate-400">{a.code}</span>
                        <span className={a.isActive ? "text-slate-900" : "text-slate-400 line-through"}>{a.name}</span>
                        {a.isControl && <Badge tone="blue">AUTO</Badge>}
                        {a.kind && <Badge tone="green">{a.kind}</Badge>}
                      </Link>
                      <span className="flex items-center gap-2">
                        <span className={`tabular ${a.balance < 0 ? "text-rose-600" : ""}`}>{a.balance ? money(a.balance) : "-"}</span>
                        {can("accounting.edit") && <Button size="sm" variant="ghost" icon={Pencil} aria-label="Edit" onClick={() => openEdit(a)} />}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </Card>
        ))}
      </div>

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={editing?._id ? `Edit ${editing.code} ${editing.name}` : "Add account"}
        footer={<><Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button><Button loading={busy} onClick={save}>Save</Button></>}>
        {editing && (
          <div className="space-y-3">
            {!editing._id && (
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Code" required hint="Digits, e.g. 1020"><Input value={form.code} onChange={set("code")} /></Field>
                <Field label="Type"><Select value={form.type} onChange={set("type")}>{TYPE_ORDER.map((t) => <option key={t} value={t}>{ACCOUNT_TYPES[t]}</option>)}</Select></Field>
                {form.type === "asset" && <Field label="Money account?"><Select value={form.kind} onChange={set("kind")}><option value="">No</option><option value="cash">Cash box</option><option value="bank">Bank</option></Select></Field>}
              </div>
            )}
            <Field label="Name" required><Input value={form.name} onChange={set("name")} /></Field>
            {!editing.systemKey && <Field label="Group" hint="e.g. Indirect expenses, Fixed assets, Loans"><Input value={form.group} onChange={set("group")} /></Field>}
            {(form.kind === "bank" || editing.kind === "bank") && (
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Bank"><Input value={form.bank.bankName} onChange={(e) => setForm({ ...form, bank: { ...form.bank, bankName: e.target.value } })} /></Field>
                <Field label="Account no."><Input value={form.bank.accountNumber} onChange={(e) => setForm({ ...form, bank: { ...form.bank, accountNumber: e.target.value } })} /></Field>
                <Field label="IFSC"><Input value={form.bank.ifsc} onChange={(e) => setForm({ ...form, bank: { ...form.bank, ifsc: e.target.value } })} /></Field>
              </div>
            )}
            {!editing._id && form.kind && (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Opening balance ₹"><Input type="number" min="0" value={form.openingBalance} onChange={set("openingBalance")} /></Field>
                <Field label="As on"><Input type="date" value={form.openingDate} onChange={set("openingDate")} /></Field>
              </div>
            )}
            <Field label="Description"><Textarea value={form.description} onChange={set("description")} /></Field>
            {editing._id && !editing.systemKey && (
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /> Active</label>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

// ═════════════════════════════ ACCOUNT LEDGER ═════════════════════════════

export function AccountLedgerPage() {
  const { id } = useParams();
  const [range, setRange] = useState({ from: firstOfMonth(), to: todayIso() });
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    api.get(`/accounting/accounts/${id}/ledger`, { params: range }).then((res) => setData(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, [id, range]);
  useEffect(() => {
    load();
  }, [load]);
  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!data) return <Spinner />;
  const a = data.account;

  return (
    <div>
      <Link to="/accounting/accounts" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Chart of accounts</Link>
      <PageHeader title={`${a.code} ${a.name}`} subtitle={`${ACCOUNT_TYPES[a.type]} · ${a.group}${a.bank?.accountNumber ? ` · ${a.bank.bankName} ${a.bank.accountNumber}` : ""}`}
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            <Input type="date" className="w-40" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} aria-label="From" />
            <Input type="date" className="w-40" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} aria-label="To" />
            <Button variant="secondary" icon={Download} onClick={() => exportCsv(`ledger-${a.code}.csv`, [
              { header: "Date", value: (e) => formatDate(e.date) }, { header: "Voucher", value: (e) => e.number }, { header: "Particulars", value: (e) => e.narration },
              { header: "Party", value: (e) => e.party }, { header: "Debit", value: (e) => e.debit }, { header: "Credit", value: (e) => e.credit }, { header: "Balance", value: (e) => e.balance },
            ], data.entries)}>Export</Button>
          </div>
        )} />
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr><th className="px-4 py-2 font-medium">Date</th><th className="px-4 py-2 font-medium">Voucher</th><th className="px-4 py-2 font-medium">Particulars</th><th className="px-4 py-2 text-right font-medium">Debit</th><th className="px-4 py-2 text-right font-medium">Credit</th><th className="px-4 py-2 text-right font-medium">Balance</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr className="bg-slate-50/50 font-medium"><td className="px-4 py-2" colSpan={5}>Opening balance</td><td className="tabular px-4 py-2 text-right">{money(data.opening)}</td></tr>
              {data.entries.map((e) => (
                <tr key={e._id}>
                  <td className="whitespace-nowrap px-4 py-2">{formatDate(e.date)}</td>
                  <td className="px-4 py-2"><Link to={`/accounting/journals/${e._id}`} className="text-blue-600 hover:underline">{e.number}</Link><p className="text-xs text-slate-500">{JOURNAL_KINDS[e.kind]}</p></td>
                  <td className="px-4 py-2"><p>{e.narration}</p>{e.party && <p className="text-xs text-slate-500">{e.party}</p>}</td>
                  <td className="tabular px-4 py-2 text-right">{e.debit ? formatCurrency(e.debit) : ""}</td>
                  <td className="tabular px-4 py-2 text-right">{e.credit ? formatCurrency(e.credit) : ""}</td>
                  <td className="tabular px-4 py-2 text-right">{money(e.balance)}</td>
                </tr>
              ))}
              <tr className="bg-slate-50 font-semibold"><td className="px-4 py-2" colSpan={3}>Closing balance</td><td className="tabular px-4 py-2 text-right">{formatCurrency(data.totalDebit)}</td><td className="tabular px-4 py-2 text-right">{formatCurrency(data.totalCredit)}</td><td className="tabular px-4 py-2 text-right">{money(data.closing)}</td></tr>
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

// ═════════════════════════════ DAY BOOK ═════════════════════════════

export function DayBookPage() {
  const [filters, setFilters] = useState({ search: "", kind: "", from: firstOfMonth(), to: todayIso(), hideStock: true, page: 1 });
  const search = useDebounced(filters.search);
  const [result, setResult] = useState({ items: [], pagination: null });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/accounting/journals", { params: { search: search || undefined, kind: filters.kind || undefined, from: filters.from, to: filters.to, hideStock: filters.hideStock ? "1" : undefined, page: filters.page } });
      setResult(res.data.data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [search, filters.kind, filters.from, filters.to, filters.hideStock, filters.page]);
  useEffect(() => {
    load();
  }, [load]);
  const set = (f, v) => setFilters((x) => ({ ...x, [f]: v, page: f === "page" ? v : 1 }));

  return (
    <div>
      <PageHeader title="Day book" subtitle="Every journal entry, newest first" />
      <AccountingTabs />
      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 md:grid-cols-5">
          <Input className="md:col-span-2" placeholder="Voucher, document, party or text" value={filters.search} onChange={(e) => set("search", e.target.value)} />
          <Select value={filters.kind} onChange={(e) => set("kind", e.target.value)}><option value="">All types</option>{Object.entries(JOURNAL_KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
          <Input type="date" value={filters.from} onChange={(e) => set("from", e.target.value)} />
          <Input type="date" value={filters.to} onChange={(e) => set("to", e.target.value)} />
          <label className="flex items-center gap-2 text-sm text-slate-600 md:col-span-5"><input type="checkbox" checked={filters.hideStock} onChange={(e) => set("hideStock", e.target.checked)} /> Hide stock-value entries (cost of goods, GRN, adjustments)</label>
        </div>
        {error && <div className="p-4"><ErrorBanner message={error} onRetry={load} /></div>}
        {loading && !result.items.length ? <Spinner /> : result.items.length === 0 ? <EmptyState icon={BookOpen} title="No entries in this period" /> : (
          <ul className="divide-y divide-slate-100">
            {result.items.map((j) => (
              <li key={j._id}>
                <Link to={`/accounting/journals/${j._id}`} className="flex flex-col gap-1 px-5 py-3 text-sm hover:bg-slate-50 md:flex-row md:items-center md:justify-between">
                  <span className="min-w-0">
                    <span className="font-medium text-slate-900">{j.number}</span> <Badge tone={j.kind === "reversal" ? "red" : "slate"}>{JOURNAL_KINDS[j.kind]}</Badge>
                    <span className="block truncate text-slate-600">{j.narration}</span>
                    <span className="block text-xs text-slate-500">{formatDate(j.date)}{j.ref?.number ? ` · ${j.ref.number}` : ""}{j.branch ? ` · ${j.branch.name}` : ""}</span>
                  </span>
                  <span className="tabular font-medium">{formatCurrency(j.total)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Pagination pagination={result.pagination} onPageChange={(p) => set("page", p)} />
      </Card>
    </div>
  );
}

export function JournalDetailPage() {
  const { id } = useParams();
  const [j, setJ] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api.get(`/accounting/journals/${id}`).then((res) => setJ(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, [id]);
  if (error) return <ErrorBanner message={error} />;
  if (!j) return <Spinner />;
  const link = refLink(j.ref);
  return (
    <div>
      <Link to="/accounting/journals" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Day book</Link>
      <PageHeader title={j.number} subtitle={`${JOURNAL_KINDS[j.kind]} · ${formatDate(j.date)}${j.branch ? ` · ${j.branch.name}` : ""} · ${j.auto ? "posted automatically" : `entered by ${j.createdByName}`}`} />
      <Card className="mb-6 p-5 text-sm">
        <p className="text-slate-800">{j.narration}</p>
        {j.ref?.number && <p className="mt-1 text-slate-500">Document: {link ? <Link to={link} className="text-blue-600 hover:underline">{j.ref.number}</Link> : j.ref.number}</p>}
        {j.original && <p className="mt-1 text-rose-700">Reverses <Link to={`/accounting/journals/${j.reversalOf}`} className="underline">{j.original.number}</Link></p>}
        {j.reversals?.map((r) => <p key={r._id} className="mt-1 text-rose-700">Reversed by <Link to={`/accounting/journals/${r._id}`} className="underline">{r.number}</Link> on {formatDate(r.date)}</p>)}
      </Card>
      <Card>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-2 font-medium">Account</th><th className="px-4 py-2 font-medium">Party / note</th><th className="px-4 py-2 text-right font-medium">Debit</th><th className="px-4 py-2 text-right font-medium">Credit</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {j.lines.map((l, i) => (
              <tr key={i}>
                <td className="px-4 py-2"><Link to={`/accounting/accounts/${l.account}`} className="hover:underline"><span className="tabular text-slate-400">{l.accountCode}</span> {l.accountName}</Link></td>
                <td className="px-4 py-2 text-slate-600">{[l.party?.name, l.note].filter(Boolean).join(" · ")}</td>
                <td className="tabular px-4 py-2 text-right">{l.debit ? formatCurrency(l.debit) : ""}</td>
                <td className="tabular px-4 py-2 text-right">{l.credit ? formatCurrency(l.credit) : ""}</td>
              </tr>
            ))}
            <tr className="bg-slate-50 font-semibold"><td className="px-4 py-2" colSpan={2}>Total</td><td className="tabular px-4 py-2 text-right">{formatCurrency(j.total)}</td><td className="tabular px-4 py-2 text-right">{formatCurrency(j.total)}</td></tr>
          </tbody>
        </table>
      </Card>
    </div>
  );
}

// ═════════════════════════════ MANUAL JOURNALS ═════════════════════════════

export function ManualJournalsPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ items: [], pagination: null });
  const [error, setError] = useState("");
  useEffect(() => {
    api.get("/accounting/manual-journals", { params: { status: status || undefined, page } }).then((res) => setResult(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, [status, page]);
  return (
    <div>
      <PageHeader title="Journals" subtitle="Adjustments typed by the accountant (capital, loans, depreciation, corrections). They go through the financial adjustment approval."
        actions={can("accounting.create") && <Button icon={Plus} onClick={() => navigate("/accounting/manual-journals/new")}>New journal</Button>} />
      <AccountingTabs />
      <Card>
        <div className="border-b border-slate-100 p-4"><Select className="md:w-60" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">Any status</option>{Object.entries(MJ_STATUS).map(([k, v]) => <option key={k} value={k}>{v[1]}</option>)}</Select></div>
        <ErrorBanner message={error} />
        {result.items.length === 0 ? <EmptyState icon={BookOpen} title="No journals yet" /> : (
          <ul className="divide-y divide-slate-100">
            {result.items.map((m) => (
              <li key={m._id}>
                <Link to={`/accounting/manual-journals/${m._id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-slate-50">
                  <span><span className="font-medium text-slate-900">{m.number}</span> · {m.narration}<span className="block text-xs text-slate-500">{formatDate(m.date)} · by {m.createdByName}</span></span>
                  <span className="text-right"><span className="tabular block">{formatCurrency(m.total)}</span><StatusPill status={m.status} map={MJ_STATUS} /></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Pagination pagination={result.pagination} onPageChange={setPage} />
      </Card>
    </div>
  );
}

export function ManualJournalFormPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [accounts, setAccounts] = useState([]);
  const [branches, setBranches] = useState([]);
  const [form, setForm] = useState({ date: todayIso(), branch: "", narration: "" });
  const [lines, setLines] = useState([{ account: "", debit: "", credit: "", note: "" }, { account: "", debit: "", credit: "", note: "" }]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    api.get("/accounting/accounts", { params: { active: "1" } }).then((res) => setAccounts(res.data.data.filter((a) => !a.isControl))).catch((err) => setError(getErrorMessage(err)));
    api.get("/branches").then((res) => setBranches(res.data.data)).catch(() => {});
  }, []);
  const debit = r2(lines.reduce((s, l) => s + (Number(l.debit) || 0), 0));
  const credit = r2(lines.reduce((s, l) => s + (Number(l.credit) || 0), 0));
  const setLine = (i, patch) => setLines((all) => all.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  const submit = async () => {
    setSaving(true);
    setError("");
    try {
      const res = await api.post("/accounting/manual-journals", { ...form, branch: form.branch || undefined, lines });
      toast.success(res.data.message);
      notifyApprovalsChanged();
      navigate(`/accounting/manual-journals/${res.data.data._id}`);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <Link to="/accounting/manual-journals" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Journals</Link>
      <PageHeader title="New journal" subtitle="Debits must equal credits. Customers, suppliers, stock, sales and cost of goods are kept automatically and are not listed." />
      <ErrorBanner message={error} />
      <Card className="mb-6 p-5">
        <div className="grid gap-4 md:grid-cols-4">
          <Field label="Date"><Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
          <Field label="Branch"><Select value={form.branch} onChange={(e) => setForm({ ...form, branch: e.target.value })}><option value="">Whole business</option>{branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}</Select></Field>
          <div className="md:col-span-2"><Field label="Narration" required><Input value={form.narration} onChange={(e) => setForm({ ...form, narration: e.target.value })} placeholder="e.g. Owner brought capital, loan EMI, depreciation for March" /></Field></div>
        </div>
      </Card>
      <Card>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-2 font-medium">Account</th><th className="w-36 px-4 py-2 font-medium">Debit ₹</th><th className="w-36 px-4 py-2 font-medium">Credit ₹</th><th className="px-4 py-2 font-medium">Note</th><th /></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {lines.map((l, i) => (
              <tr key={i}>
                <td className="px-4 py-2"><Select value={l.account} onChange={(e) => setLine(i, { account: e.target.value })}><option value="">Choose account</option>{accounts.map((a) => <option key={a._id} value={a._id}>{a.code} {a.name}</option>)}</Select></td>
                <td className="px-4 py-2"><Input type="number" min="0" value={l.debit} onChange={(e) => setLine(i, { debit: e.target.value, credit: e.target.value ? "" : l.credit })} /></td>
                <td className="px-4 py-2"><Input type="number" min="0" value={l.credit} onChange={(e) => setLine(i, { credit: e.target.value, debit: e.target.value ? "" : l.debit })} /></td>
                <td className="px-4 py-2"><Input value={l.note} onChange={(e) => setLine(i, { note: e.target.value })} /></td>
                <td className="px-2">{lines.length > 2 && <button type="button" className="text-slate-400 hover:text-rose-600" onClick={() => setLines(lines.filter((_, j) => j !== i))} aria-label="Remove line"><Trash2 size={16} /></button>}</td>
              </tr>
            ))}
            <tr className="bg-slate-50 font-semibold"><td className="px-4 py-2"><Button size="sm" variant="ghost" icon={Plus} onClick={() => setLines([...lines, { account: "", debit: "", credit: "", note: "" }])}>Add line</Button></td><td className="tabular px-4 py-2">{formatCurrency(debit)}</td><td className="tabular px-4 py-2">{formatCurrency(credit)}</td><td className="px-4 py-2" colSpan={2}>{debit === credit && debit > 0 ? <Badge tone="green">Balanced</Badge> : <Badge tone="red">Difference {formatCurrency(Math.abs(debit - credit))}</Badge>}</td></tr>
          </tbody>
        </table>
      </Card>
      <div className="mt-4 flex justify-end"><Button loading={saving} disabled={!(debit === credit && debit > 0) || !form.narration.trim()} onClick={submit}>Submit journal</Button></div>
    </div>
  );
}

export function ManualJournalDetailPage() {
  const { id } = useParams();
  const { user, can } = useAuth();
  const toast = useToast();
  const [mj, setMj] = useState(null);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    api.get(`/accounting/manual-journals/${id}`).then((res) => setMj(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);
  const run = async (path) => {
    setBusy(true);
    try {
      const res = await api.post(`/accounting/manual-journals/${id}/${path}`, { reason });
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
  if (!mj) return <Spinner />;
  const waiting = ["pending_approval", "changes_requested"].includes(mj.status);
  return (
    <div>
      <Link to="/accounting/manual-journals" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Journals</Link>
      <PageHeader title={<span className="flex items-center gap-2">{mj.number} <StatusPill status={mj.status} map={MJ_STATUS} /></span>} subtitle={`${formatDate(mj.date)} · ${mj.narration} · by ${mj.createdByName}`}
        actions={(
          <div className="flex gap-2">
            {mj.status === "posted" && can("accounting.approve") && <Button variant="secondary" icon={Undo2} onClick={() => setDialog("reverse")}>Reverse</Button>}
            {waiting && (String(mj.createdBy) === String(user._id) || can("accounting.create")) && <Button variant="ghost" onClick={() => setDialog("cancel")}>Cancel</Button>}
          </div>
        )} />
      {waiting && mj.approval && <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Waiting for approval · <Link to={`/approvals/${mj.approval._id}`} className="underline">{mj.approval.requestNumber}</Link></div>}
      {mj.journal && <p className="mb-4 text-sm text-slate-600">Posted as <Link to={`/accounting/journals/${mj.journal._id}`} className="text-blue-600 hover:underline">{mj.journal.number}</Link>{mj.reversedReason ? ` · reversed: ${mj.reversedReason}` : ""}</p>}
      <Card>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-2 font-medium">Account</th><th className="px-4 py-2 font-medium">Note</th><th className="px-4 py-2 text-right font-medium">Debit</th><th className="px-4 py-2 text-right font-medium">Credit</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {mj.lines.map((l, i) => <tr key={i}><td className="px-4 py-2">{l.accountCode} {l.accountName}</td><td className="px-4 py-2 text-slate-600">{l.note}</td><td className="tabular px-4 py-2 text-right">{l.debit ? formatCurrency(l.debit) : ""}</td><td className="tabular px-4 py-2 text-right">{l.credit ? formatCurrency(l.credit) : ""}</td></tr>)}
          </tbody>
        </table>
      </Card>
      <Modal open={Boolean(dialog)} onClose={() => setDialog(null)} title={dialog === "reverse" ? `Reverse ${mj.number}?` : `Cancel ${mj.number}?`}
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Back</Button><Button variant="danger" loading={busy} disabled={!reason.trim()} onClick={() => run(dialog)}>{dialog === "reverse" ? "Post reversal" : "Cancel request"}</Button></>}>
        <div className="space-y-3 text-sm text-slate-600">
          {dialog === "reverse" && <p>A new journal with the opposite amounts is posted today. The original stays in the books (entries are never deleted).</p>}
          <Field label="Reason" required><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        </div>
      </Modal>
    </div>
  );
}

// ═════════════════════════════ SETTINGS ═════════════════════════════

export function AccountingSettingsPage() {
  const { can } = useAuth();
  const toast = useToast();
  const [settings, setSettings] = useState(null);
  const [money, setMoney] = useState([]);
  const [methods, setMethods] = useState({});
  const [lockDate, setLockDate] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [s, m] = await Promise.all([api.get("/accounting/settings"), api.get("/accounting/accounts", { params: { kind: "money", active: "1" } })]);
      setSettings(s.data.data);
      setMoney(m.data.data);
      setMethods(Object.fromEntries(Object.keys(PAYMENT_METHODS).map((k) => [k, s.data.data.methodAccounts?.[k]?._id || ""])));
      setLockDate(s.data.data.lockDate ? new Date(s.data.data.lockDate).toLocaleDateString("en-CA") : "");
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const run = async (key, fn) => {
    setBusy(key);
    try {
      const res = await fn();
      toast.success(res.data.message);
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy("");
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!settings) return <Spinner />;
  return (
    <div>
      <PageHeader title="Accounting settings" />
      <AccountingTabs />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <p className="flex items-center gap-2 font-semibold text-slate-900"><Settings size={16} /> Where payments go</p>
          <p className="mb-4 text-sm text-slate-500">Customer receipts, supplier payments and refunds are booked to these accounts by payment method.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {Object.entries(PAYMENT_METHODS).map(([k, label]) => (
              <Field key={k} label={label}><Select value={methods[k]} disabled={!can("accounting.edit")} onChange={(e) => setMethods({ ...methods, [k]: e.target.value })}>{money.map((m) => <option key={m._id} value={m._id}>{m.code} {m.name}</option>)}</Select></Field>
            ))}
          </div>
          {can("accounting.edit") && <Button className="mt-4" loading={busy === "methods"} onClick={() => run("methods", () => api.patch("/accounting/settings", { methodAccounts: methods }))}>Save payment accounts</Button>}
        </Card>
        <div className="space-y-6">
          <Card className="p-5">
            <p className="flex items-center gap-2 font-semibold text-slate-900"><Lock size={16} /> Lock the books</p>
            <p className="mb-4 text-sm text-slate-500">After a month is closed (GST filed, accounts checked), lock it. Nothing can be posted on or before this date — no backdated receipts, journals or expenses.</p>
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Locked up to"><Input type="date" value={lockDate} max={todayIso()} disabled={!can("accounting.approve")} onChange={(e) => setLockDate(e.target.value)} /></Field>
              {can("accounting.approve") && <Button icon={Lock} loading={busy === "lock"} disabled={!lockDate} onClick={() => run("lock", () => api.patch("/accounting/settings", { lockDate }))}>Lock</Button>}
              {can("accounting.approve") && settings.lockDate && <Button variant="secondary" icon={Unlock} loading={busy === "unlock"} onClick={() => run("unlock", () => api.patch("/accounting/settings", { lockDate: null }))}>Unlock</Button>}
            </div>
            {settings.lockDate && <p className="mt-2 text-xs text-slate-500">Locked up to {formatDate(settings.lockDate)} by {settings.lockedByName}</p>}
          </Card>
          <Card className="p-5">
            <p className="flex items-center gap-2 font-semibold text-slate-900"><RefreshCw size={16} /> Sync earlier records</p>
            <p className="mb-4 text-sm text-slate-500">Posts any sale, receipt, bill, payment or stock movement that is not in the books yet (for example data from before accounting was switched on). Safe to run again: nothing is posted twice.</p>
            <p className="mb-3 text-xs text-slate-500">{settings.journals} journal entries · {settings.accounts} accounts{settings.backfilledAt ? ` · first sync ${formatDate(settings.backfilledAt)}` : ""}</p>
            {can("accounting.approve") && <Button variant="secondary" icon={RefreshCw} loading={busy === "sync"} onClick={() => run("sync", () => api.post("/accounting/sync"))}>Sync now</Button>}
          </Card>
        </div>
      </div>
    </div>
  );
}
