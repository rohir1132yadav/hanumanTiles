import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft, Ban, Calculator, CalendarCheck, Download, HandCoins, LogIn, LogOut, Pencil, Plus, Printer, RefreshCw, Send, Trash2, Wallet,
} from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader, PageHeader, StatCard } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { Field, Input, Select } from "../../components/ui/Field.jsx";
import { Badge, EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import Pagination from "../../components/ui/Pagination.jsx";
import StatusPill from "../../components/purchases/StatusPill.jsx";
import { formatCurrency, formatDate } from "../../utils/format.js";
import { exportCsv } from "../../utils/exportCsv.js";
import { amountInWords } from "../../utils/sales.js";
import { notifyApprovalsChanged } from "../../layout/useApprovalBadge.js";
import { ATTENDANCE, LEAVE_STATUS, LEAVE_TYPES, PAYROLL_STATUS, ADVANCE_STATUS, WEEKDAYS, istToday, lastMonth, monthName } from "../../utils/hr.js";
import { HrTabs } from "./EmployeesPages.jsx";
import { useCompany } from "../../utils/company.js";
import { useBranches } from "../../utils/hooks.js";

function useMoneyAccounts(enabled) {
  const [money, setMoney] = useState([]);
  useEffect(() => {
    if (enabled) api.get("/accounting/accounts/options").then((res) => setMoney(res.data.data.money)).catch(() => {});
  }, [enabled]);
  return money;
}

// ═════════════════════════════ PAYROLL LIST ═════════════════════════════

export function PayrollListPage() {
  const { can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const branches = useBranches();
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ items: [], pagination: null });
  const [error, setError] = useState("");
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [dues, setDues] = useState(null);
  const [pay, setPay] = useState(null);
  const money = useMoneyAccounts(can("accounting.create"));

  const load = useCallback(() => {
    api.get("/hr/payroll", { params: { page } }).then((res) => setResult(res.data.data)).catch((err) => setError(getErrorMessage(err)));
    api.get("/hr/statutory-dues").then((res) => setDues(res.data.data)).catch(() => {});
  }, [page]);
  useEffect(() => {
    load();
  }, [load]);

  const create = async () => {
    setBusy(true);
    try {
      const res = await api.post("/hr/payroll", form);
      toast.success(res.data.message);
      if (res.data.data.skipped?.length) toast.error(`Skipped: ${res.data.data.skipped.join("; ")}`);
      navigate(`/hr/payroll/${res.data.data._id}`);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const payDue = async () => {
    setBusy(true);
    try {
      const res = await api.post("/hr/statutory-payments", pay);
      toast.success(res.data.message);
      setPay(null);
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const DUE_KEYS = [["pf", "PF_PAYABLE", "PF"], ["esi", "ESI_PAYABLE", "ESI"], ["pt", "PT_PAYABLE", "Professional tax"], ["tds", "TDS_PAYABLE", "TDS"]];

  return (
    <div>
      <PageHeader title="Payroll" subtitle="One run per branch per month: calculate → check → approve → pay"
        actions={can("hr.edit") && <Button icon={Calculator} onClick={() => setForm({ branch: branches[0]?._id || "", month: lastMonth() })}>Run payroll</Button>} />
      <HrTabs />
      {dues && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <StatCard label="Salaries to pay" value={formatCurrency(dues.SALARY_PAYABLE?.balance)} icon={Wallet} tone="blue" />
          {DUE_KEYS.map(([type, key, label]) => (
            <button key={type} type="button" disabled={!can("accounting.create") || !(dues[key]?.balance > 0)} onClick={() => setPay({ type, amount: String(dues[key].balance), account: money[0]?._id || "", reference: "", period: lastMonth() })} className="text-left disabled:cursor-default">
              <StatCard label={`${label} payable`} value={formatCurrency(dues[key]?.balance)} sub={can("accounting.create") && dues[key]?.balance > 0 ? "Click to record payment" : "Statutory dues"} icon={HandCoins} tone="amber" />
            </button>
          ))}
        </div>
      )}
      <Card>
        <ErrorBanner message={error} />
        {result.items.length === 0 ? <EmptyState icon={Wallet} title="No payroll yet" message="Run payroll after the month ends." /> : (
          <ul className="divide-y divide-slate-100">
            {result.items.map((p) => (
              <li key={p._id}>
                <Link to={`/hr/payroll/${p._id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-slate-50">
                  <span><span className="font-medium text-slate-900">{monthName(p.month)}</span> · {p.branch?.name}<span className="block text-xs text-slate-500">{p.number} · {p.totals.employees} employee(s) · by {p.createdByName}</span></span>
                  <span className="text-right"><span className="tabular block font-medium">{formatCurrency(p.totals.net)}</span><StatusPill status={p.status} map={PAYROLL_STATUS} /></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Pagination pagination={result.pagination} onPageChange={setPage} />
      </Card>

      <Modal open={Boolean(form)} onClose={() => setForm(null)} title="Run payroll"
        footer={<><Button variant="secondary" onClick={() => setForm(null)}>Cancel</Button><Button loading={busy} onClick={create}>Calculate</Button></>}>
        {form && (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Branch"><Select value={form.branch} onChange={(e) => setForm({ ...form, branch: e.target.value })}>{branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}</Select></Field>
              <Field label="Month"><Input type="month" max={lastMonth()} value={form.month} onChange={(e) => setForm({ ...form, month: e.target.value })} /></Field>
            </div>
            <p className="text-xs text-slate-500">Uses attendance, approved leave, holidays, overtime, sales commission and advances. Employees whose salary is not approved are skipped.</p>
          </div>
        )}
      </Modal>
      <Modal open={Boolean(pay)} onClose={() => setPay(null)} title="Pay statutory dues"
        footer={<><Button variant="secondary" onClick={() => setPay(null)}>Cancel</Button><Button loading={busy} onClick={payDue}>Record payment</Button></>}>
        {pay && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Amount ₹"><Input type="number" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></Field>
            <Field label="Paid from"><Select value={pay.account} onChange={(e) => setPay({ ...pay, account: e.target.value })}>{money.map((m) => <option key={m._id} value={m._id}>{m.name}</option>)}</Select></Field>
            <Field label="Challan / reference"><Input value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} /></Field>
            <Field label="For month"><Input type="month" value={pay.period} onChange={(e) => setPay({ ...pay, period: e.target.value })} /></Field>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ═════════════════════════════ PAYROLL DETAIL ═════════════════════════════

export function PayrollDetailPage() {
  const { id } = useParams();
  const { user, can } = useAuth();
  const toast = useToast();
  const [run, setRun] = useState(null);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState(null);
  const [form, setForm] = useState({});
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState(false);
  const money = useMoneyAccounts(can("accounting.create"));

  const load = useCallback(() => {
    api.get(`/hr/payroll/${id}`).then((res) => setRun(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);

  const act = async (fn) => {
    setBusy(true);
    try {
      const res = await fn();
      toast.success(res.data.message);
      notifyApprovalsChanged();
      setDialog(null);
      setSelected([]);
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!run) return <Spinner />;
  const editable = ["draft", "changes_requested"].includes(run.status);
  const lastAsk = run.approval?.history ? [...run.approval.history].reverse().find((h) => ["changes_requested", "rejected"].includes(h.action)) : null;
  const BASE = import.meta.env.BASE_URL;
  const unpaid = run.lines.filter((l) => !l.paid && l.net > 0);

  return (
    <div>
      <Link to="/hr/payroll" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Payroll</Link>
      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2"><h1 className="text-2xl font-semibold tracking-tight text-slate-900">Payroll {monthName(run.month)}</h1><StatusPill status={run.status} map={PAYROLL_STATUS} /></div>
          <p className="mt-1 text-sm text-slate-500">{run.number} · {run.branch?.name} · calculated {formatDate(run.calculatedAt)} by {run.createdByName}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {editable && can("hr.edit") && <Button variant="secondary" icon={RefreshCw} loading={busy} onClick={() => act(() => api.post(`/hr/payroll/${id}/recalculate`))}>Recalculate</Button>}
          {editable && can("hr.edit") && <Button icon={Send} loading={busy} onClick={() => act(() => api.post(`/hr/payroll/${id}/submit`))}>Submit for approval</Button>}
          {run.status === "approved" && can("accounting.create") && <Button icon={HandCoins} onClick={() => { setForm({ account: money[0]?._id || "", reference: "" }); setDialog("pay"); }}>Pay {selected.length ? `${selected.length} selected` : "everyone"}</Button>}
          <Button variant="secondary" icon={Download} onClick={() => exportCsv(`payroll-${run.month}-${run.branch?.code}.csv`, [
            { header: "Code", value: (l) => l.code }, { header: "Name", value: (l) => l.name }, { header: "Paid days", value: (l) => l.paidDays },
            { header: "Gross", value: (l) => l.gross }, { header: "PF", value: (l) => l.pfEmployee }, { header: "ESI", value: (l) => l.esiEmployee },
            { header: "PT", value: (l) => l.professionalTax }, { header: "TDS", value: (l) => l.tds }, { header: "Advance", value: (l) => l.advanceRecovery },
            { header: "Other deduction", value: (l) => l.otherDeduction }, { header: "Net pay", value: (l) => l.net },
            { header: "Account name", value: (l) => l.bank?.accountName }, { header: "Account no.", value: (l) => l.bank?.accountNumber }, { header: "IFSC", value: (l) => l.bank?.ifsc }, { header: "UPI", value: (l) => l.bank?.upi },
          ], run.lines)}>Bank / register CSV</Button>
          {(editable || run.status === "pending_approval") && (can("hr.edit") || String(run.createdBy) === String(user._id)) && <Button variant="ghost" icon={Ban} onClick={() => { setForm({ reason: "" }); setDialog("cancel"); }}>Cancel</Button>}
        </div>
      </div>
      {run.status === "pending_approval" && run.approval && <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Waiting for approval · <Link to={`/approvals/${run.approval._id}`} className="underline">{run.approval.requestNumber}</Link>. Attendance for this month is locked meanwhile.</div>}
      {run.status === "changes_requested" && lastAsk && <div className="mb-4 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900">{lastAsk.byName}: <strong>{lastAsk.comment}</strong>. Fix attendance or adjustments, recalculate and submit again.</div>}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Gross pay" value={formatCurrency(run.totals.gross)} sub={`${run.totals.employees} employee(s)`} icon={Wallet} tone="blue" />
        <StatCard label="Deductions" value={formatCurrency(run.totals.deductions)} sub="PF, ESI, PT, TDS, advances" icon={Wallet} tone="amber" />
        <StatCard label="Net pay" value={formatCurrency(run.totals.net)} sub={`${unpaid.length} not paid yet`} icon={HandCoins} tone="green" />
        <StatCard label="Cost to company" value={formatCurrency(run.totals.cost)} sub={`incl. employer PF ${formatCurrency(run.totals.pfEmployer)} + ESI ${formatCurrency(run.totals.esiEmployer)}`} icon={Wallet} tone="violet" />
      </div>

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px] text-sm">
            <thead className="bg-slate-50 text-right text-xs uppercase tracking-wide text-slate-500">
              <tr>
                {run.status === "approved" && <th className="w-8 px-2" />}
                <th className="px-3 py-2 text-left font-medium">Employee</th><th className="px-3 py-2 font-medium">Days</th><th className="px-3 py-2 font-medium">Earnings</th>
                <th className="px-3 py-2 font-medium">OT / commission / bonus</th><th className="px-3 py-2 font-medium">Gross</th><th className="px-3 py-2 font-medium">Deductions</th>
                <th className="px-3 py-2 font-medium">Net pay</th><th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-right">
              {run.lines.map((l) => (
                <tr key={l._id} className="align-top">
                  {run.status === "approved" && <td className="px-2 py-2">{!l.paid && l.net > 0 && <input type="checkbox" checked={selected.includes(l.employee)} onChange={(e) => setSelected(e.target.checked ? [...selected, l.employee] : selected.filter((x) => x !== l.employee))} />}</td>}
                  <td className="px-3 py-2 text-left">
                    <Link to={`/hr/employees/${l.employee}`} className="font-medium text-slate-900 hover:underline">{l.name}</Link>
                    <p className="text-xs text-slate-500">{l.code} · {l.designation}{l.payType === "daily" ? " · daily wage" : ""}</p>
                    {l.warnings?.map((w) => <p key={w} className="text-xs text-amber-700">{w}</p>)}
                    {l.adjustmentNote && <p className="text-xs text-slate-500">Note: {l.adjustmentNote}</p>}
                  </td>
                  <td className="tabular px-3 py-2"><span className="font-medium">{l.paidDays}</span>/{l.daysInMonth}<p className="text-xs text-slate-500">A {l.absentDays} · ½ {l.halfDays} · L {l.paidLeave}/{l.unpaidLeave}</p></td>
                  <td className="tabular px-3 py-2">{l.payType === "daily" ? formatCurrency(l.wages) : formatCurrency(l.basic + l.hra + l.conveyance + l.otherAllowance)}</td>
                  <td className="tabular px-3 py-2 text-xs">{l.overtime ? <p>OT {formatCurrency(l.overtime)} ({l.overtimeHours} h)</p> : null}{l.commission ? <p>Comm. {formatCurrency(l.commission)}</p> : null}{l.bonus ? <p>Bonus {formatCurrency(l.bonus)}</p> : null}</td>
                  <td className="tabular px-3 py-2 font-medium">{formatCurrency(l.gross)}</td>
                  <td className="tabular px-3 py-2 text-xs">
                    {l.pfEmployee ? <p>PF {formatCurrency(l.pfEmployee)}</p> : null}{l.esiEmployee ? <p>ESI {formatCurrency(l.esiEmployee)}</p> : null}
                    {l.professionalTax ? <p>PT {formatCurrency(l.professionalTax)}</p> : null}{l.tds ? <p>TDS {formatCurrency(l.tds)}</p> : null}
                    {l.advanceRecovery ? <p>Advance {formatCurrency(l.advanceRecovery)}</p> : null}{l.otherDeduction ? <p>Other {formatCurrency(l.otherDeduction)}</p> : null}
                  </td>
                  <td className="tabular px-3 py-2 font-semibold">{formatCurrency(l.net)}{l.paid && <p><Badge tone="green">Paid {l.paidFrom ? `· ${l.paidFrom}` : ""}</Badge></p>}</td>
                  <td className="whitespace-nowrap px-3 py-2">
                    {editable && can("hr.edit") && <Button size="sm" variant="ghost" icon={Pencil} aria-label="Adjust" onClick={() => { setForm({ lineId: l._id, name: l.name, bonus: String(l.bonus || ""), otherDeduction: String(l.otherDeduction || ""), adjustmentNote: l.adjustmentNote || "" }); setDialog("adjust"); }} />}
                    {["approved", "paid"].includes(run.status) && <Button size="sm" variant="ghost" icon={Printer} aria-label="Payslip" onClick={() => window.open(`${BASE}hr/payroll/${id}/payslip/${l.employee}`, "_blank")} />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal open={dialog === "adjust"} onClose={() => setDialog(null)} title={`Adjust · ${form.name}`}
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button><Button loading={busy} onClick={() => act(() => api.patch(`/hr/payroll/${id}/lines/${form.lineId}`, form))}>Save</Button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Bonus / incentive ₹"><Input type="number" min="0" value={form.bonus || ""} onChange={(e) => setForm({ ...form, bonus: e.target.value })} /></Field>
          <Field label="Other deduction ₹" hint="e.g. breakage recovered"><Input type="number" min="0" value={form.otherDeduction || ""} onChange={(e) => setForm({ ...form, otherDeduction: e.target.value })} /></Field>
          <div className="sm:col-span-2"><Field label="Reason" required><Input value={form.adjustmentNote || ""} onChange={(e) => setForm({ ...form, adjustmentNote: e.target.value })} /></Field></div>
        </div>
      </Modal>
      <Modal open={dialog === "pay"} onClose={() => setDialog(null)} title="Pay salaries"
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button><Button loading={busy} onClick={() => act(() => api.post(`/hr/payroll/${id}/pay`, { ...form, employees: selected }))}>Record payment</Button></>}>
        <div className="space-y-3 text-sm">
          <p>{selected.length ? `${selected.length} selected employee(s)` : `Everyone not paid yet (${unpaid.length})`}: <strong>{formatCurrency((selected.length ? unpaid.filter((l) => selected.includes(l.employee)) : unpaid).reduce((s, l) => s + l.net, 0))}</strong></p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Paid from"><Select value={form.account || ""} onChange={(e) => setForm({ ...form, account: e.target.value })}>{money.map((m) => <option key={m._id} value={m._id}>{m.name}</option>)}</Select></Field>
            <Field label="Reference" hint="NEFT batch / cheque"><Input value={form.reference || ""} onChange={(e) => setForm({ ...form, reference: e.target.value })} /></Field>
          </div>
        </div>
      </Modal>
      <Modal open={dialog === "cancel"} onClose={() => setDialog(null)} title="Cancel payroll?"
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Back</Button><Button variant="danger" loading={busy} disabled={!form.reason?.trim()} onClick={() => act(() => api.post(`/hr/payroll/${id}/cancel`, { reason: form.reason }))}>Cancel payroll</Button></>}>
        <Field label="Reason" required><Input value={form.reason || ""} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></Field>
      </Modal>
    </div>
  );
}

// ═════════════════════════════ PAYSLIP (print) ═════════════════════════════

export function PayslipPage() {
  const { id, employeeId } = useParams();
  const company = useCompany();
  const [p, setP] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api.get(`/hr/payroll/${id}/payslip/${employeeId}`).then((res) => setP(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, [id, employeeId]);
  if (error) return <div className="p-6"><ErrorBanner message={error} /></div>;
  if (!p) return <Spinner />;
  const l = p.line;
  const earnings = [["Basic", l.basic], ["HRA", l.hra], ["Conveyance", l.conveyance], ["Other allowance", l.otherAllowance], ["Wages", l.wages], [`Overtime (${l.overtimeHours} h)`, l.overtime], ["Sales commission", l.commission], ["Bonus", l.bonus]].filter(([, v]) => v);
  const deductions = [["Provident fund", l.pfEmployee], ["ESI", l.esiEmployee], ["Professional tax", l.professionalTax], ["TDS", l.tds], ["Advance recovery", l.advanceRecovery], ["Other", l.otherDeduction]].filter(([, v]) => v);
  return (
    <div className="min-h-full bg-white">
      <div className="mx-auto max-w-3xl p-8 text-sm text-slate-900">
        <div className="mb-6 flex justify-end print:hidden"><Button icon={Printer} onClick={() => window.print()}>Print / Save as PDF</Button></div>
        <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
          <div><p className="text-xl font-bold">{company.name}</p><p>{p.branch?.name}</p></div>
          <div className="text-right"><p className="text-2xl font-bold">PAYSLIP</p><p>{monthName(p.month)}</p>{p.status !== "paid" && !l.paid && <p className="text-xs text-slate-500">Payment pending</p>}</div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1">
          <p>Name: <strong>{p.employee.name}</strong></p><p>Employee code: {p.employee.code}</p>
          <p>Designation: {p.employee.designation || "-"}</p><p>Joined: {formatDate(p.employee.joiningDate)}</p>
          <p>PAN: {p.employee.pan || "-"}</p><p>UAN: {p.employee.uan || "-"}</p>
          <p>Paid days: <strong>{l.paidDays}</strong> of {l.daysInMonth}</p><p>Bank: {p.employee.bank || "-"}</p>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-6">
          <table className="w-full"><thead><tr className="border-y border-slate-900 text-left text-xs uppercase"><th className="py-1.5">Earnings</th><th className="py-1.5 text-right">₹</th></tr></thead>
            <tbody>{earnings.map(([k, v]) => <tr key={k} className="border-b border-slate-200"><td className="py-1.5">{k}</td><td className="tabular py-1.5 text-right">{formatCurrency(v)}</td></tr>)}<tr className="font-semibold"><td className="py-1.5">Gross</td><td className="tabular py-1.5 text-right">{formatCurrency(l.gross)}</td></tr></tbody></table>
          <table className="w-full"><thead><tr className="border-y border-slate-900 text-left text-xs uppercase"><th className="py-1.5">Deductions</th><th className="py-1.5 text-right">₹</th></tr></thead>
            <tbody>{deductions.length ? deductions.map(([k, v]) => <tr key={k} className="border-b border-slate-200"><td className="py-1.5">{k}</td><td className="tabular py-1.5 text-right">{formatCurrency(v)}</td></tr>) : <tr><td className="py-1.5 text-slate-500">None</td><td /></tr>}<tr className="font-semibold"><td className="py-1.5">Total</td><td className="tabular py-1.5 text-right">{formatCurrency(l.totalDeductions)}</td></tr></tbody></table>
        </div>
        <div className="mt-6 flex justify-between border-y-2 border-slate-900 py-3 text-lg font-bold"><span>Net pay</span><span className="tabular">{formatCurrency(l.net)}</span></div>
        <p className="mt-2 text-xs">{amountInWords(l.net)}</p>
        <p className="mt-1 text-xs text-slate-500">Absent {l.absentDays} · half days {l.halfDays} · paid leave {l.paidLeave} · unpaid leave {l.unpaidLeave} · holidays {l.holidays} · week offs {l.weekOffs}{l.adjustmentNote ? ` · ${l.adjustmentNote}` : ""}</p>
        <p className="mt-10 text-center text-xs text-slate-500">This is a computer-generated payslip ({p.number}).</p>
      </div>
    </div>
  );
}

// ═════════════════════════════ ADVANCES ═════════════════════════════

export function AdvancesPage() {
  const { can } = useAuth();
  const toast = useToast();
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ items: [], pagination: null });
  const [error, setError] = useState("");
  const [pay, setPay] = useState(null);
  const [busy, setBusy] = useState(false);
  const money = useMoneyAccounts(can("accounting.create"));
  const load = useCallback(() => {
    api.get("/hr/advances", { params: { status: status || undefined, page } }).then((res) => setResult(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, [status, page]);
  useEffect(() => {
    load();
  }, [load]);
  const run = async (fn) => {
    setBusy(true);
    try {
      const res = await fn();
      toast.success(res.data.message);
      setPay(null);
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <PageHeader title="Salary advances" subtitle="Requested by HR from the employee page · paid by accounts · recovered in payroll" />
      <HrTabs />
      <Card>
        <div className="border-b border-slate-100 p-4"><Select className="md:w-60" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">Any status</option>{Object.entries(ADVANCE_STATUS).map(([k, v]) => <option key={k} value={k}>{v[1]}</option>)}</Select></div>
        <ErrorBanner message={error} />
        {result.items.length === 0 ? <EmptyState icon={HandCoins} title="No advances" /> : (
          <ul className="divide-y divide-slate-100">
            {result.items.map((a) => (
              <li key={a._id} className="flex flex-col gap-2 px-5 py-3 text-sm md:flex-row md:items-center md:justify-between">
                <span><Link to={`/hr/employees/${a.employee}`} className="font-medium text-slate-900 hover:underline">{a.employeeName}</Link> · {formatCurrency(a.amount)} · {formatCurrency(a.monthlyRecovery)}/month
                  <span className="block text-xs text-slate-500">{a.number} · {a.reason} · outstanding {formatCurrency(a.outstanding)}{a.paidAt ? ` · paid ${formatDate(a.paidAt)} from ${a.paidFrom?.name}` : ""}</span></span>
                <span className="flex items-center gap-2">
                  <StatusPill status={a.status} map={ADVANCE_STATUS} />
                  {a.status === "requested" && can("accounting.create") && <Button size="sm" onClick={() => setPay({ id: a._id, name: a.employeeName, amount: a.amount, account: money[0]?._id || "", reference: "" })}>Pay out</Button>}
                  {a.status === "requested" && can("hr.edit") && <Button size="sm" variant="ghost" icon={Trash2} aria-label="Cancel" onClick={() => run(() => api.post(`/hr/advances/${a._id}/cancel`))} />}
                </span>
              </li>
            ))}
          </ul>
        )}
        <Pagination pagination={result.pagination} onPageChange={setPage} />
      </Card>
      <Modal open={Boolean(pay)} onClose={() => setPay(null)} title={pay ? `Pay ${formatCurrency(pay.amount)} to ${pay.name}` : ""}
        footer={<><Button variant="secondary" onClick={() => setPay(null)}>Cancel</Button><Button loading={busy} onClick={() => run(() => api.post(`/hr/advances/${pay.id}/pay`, pay))}>Pay</Button></>}>
        {pay && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Pay from"><Select value={pay.account} onChange={(e) => setPay({ ...pay, account: e.target.value })}>{money.map((m) => <option key={m._id} value={m._id}>{m.name}</option>)}</Select></Field>
            <Field label="Reference"><Input value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} /></Field>
          </div>
        )}
      </Modal>
    </div>
  );
}

// ═════════════════════════════ HOLIDAYS & SETTINGS ═════════════════════════════

export function HrSettingsPage() {
  const { can } = useAuth();
  const toast = useToast();
  const branches = useBranches();
  const [holidays, setHolidays] = useState([]);
  const [settings, setSettings] = useState(null);
  const [h, setH] = useState({ date: "", name: "", branch: "" });
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    api.get("/hr/holidays").then((res) => setHolidays(res.data.data)).catch(() => {});
    api.get("/hr/settings").then((res) => setSettings(res.data.data)).catch(() => {});
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const run = async (fn, after) => {
    setBusy(true);
    try {
      const res = await fn();
      toast.success(res.data.message);
      after?.();
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  if (!settings) return <Spinner />;
  const editable = can("hr.edit");
  const setS = (path, v) => {
    const [a, b] = path.split(".");
    setSettings(b ? { ...settings, [a]: { ...settings[a], [b]: v } } : { ...settings, [a]: v });
  };
  return (
    <div>
      <PageHeader title="Holidays & HR settings" />
      <HrTabs />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title={`Holidays ${istToday().slice(0, 4)}`} subtitle="Paid days off. Week offs are set per employee." />
          {editable && (
            <div className="grid gap-2 border-b border-slate-100 p-4 sm:grid-cols-4">
              <Input type="date" value={h.date} onChange={(e) => setH({ ...h, date: e.target.value })} />
              <Input placeholder="Name (e.g. Diwali)" value={h.name} onChange={(e) => setH({ ...h, name: e.target.value })} />
              <Select value={h.branch} onChange={(e) => setH({ ...h, branch: e.target.value })}><option value="">All branches</option>{branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}</Select>
              <Button icon={Plus} loading={busy} disabled={!h.date || !h.name} onClick={() => run(() => api.post("/hr/holidays", h), () => setH({ date: "", name: "", branch: "" }))}>Add</Button>
            </div>
          )}
          {holidays.length === 0 ? <EmptyState icon={CalendarCheck} title="No holidays yet" /> : (
            <ul className="divide-y divide-slate-100">
              {holidays.map((x) => (
                <li key={x._id} className="flex items-center justify-between px-5 py-2.5 text-sm">
                  <span><strong>{formatDate(`${x.date}T00:00:00`)}</strong> · {x.name} <span className="text-xs text-slate-500">{x.branch?.name || "all branches"}</span></span>
                  {editable && <Button size="sm" variant="ghost" icon={Trash2} aria-label="Remove" onClick={() => run(() => api.delete(`/hr/holidays/${x._id}`))} />}
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="space-y-4 p-5">
          <p className="font-semibold text-slate-900">Rules used by attendance & payroll</p>
          <div className="grid gap-3 sm:grid-cols-3">
            {["casual", "sick", "earned"].map((t) => <Field key={t} label={`${LEAVE_TYPES[t]} / year`}><Input type="number" min="0" disabled={!editable} value={settings.leaveQuota[t]} onChange={(e) => setS(`leaveQuota.${t}`, e.target.value)} /></Field>)}
            <Field label="Shift starts (late after)"><Input type="time" disabled={!editable} value={settings.shiftStart} onChange={(e) => setS("shiftStart", e.target.value)} /></Field>
            <Field label="Working hours (OT after)"><Input type="number" min="1" disabled={!editable} value={settings.workHours} onChange={(e) => setS("workHours", e.target.value)} /></Field>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={!editable} checked={settings.unmarkedAsPresent} onChange={(e) => setS("unmarkedAsPresent", e.target.checked)} /> Unmarked working days count as present (mark only absences)</label>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="PF rate %"><Input type="number" disabled={!editable} value={settings.pf.rate} onChange={(e) => setS("pf.rate", e.target.value)} /></Field>
            <Field label="PF wage ceiling ₹"><Input type="number" disabled={!editable} value={settings.pf.wageCeiling} onChange={(e) => setS("pf.wageCeiling", e.target.value)} /></Field>
            <Field label="ESI gross ceiling ₹"><Input type="number" disabled={!editable} value={settings.esi.grossCeiling} onChange={(e) => setS("esi.grossCeiling", e.target.value)} /></Field>
            <Field label="ESI employee %"><Input type="number" step="0.01" disabled={!editable} value={settings.esi.employeeRate} onChange={(e) => setS("esi.employeeRate", e.target.value)} /></Field>
            <Field label="ESI employer %"><Input type="number" step="0.01" disabled={!editable} value={settings.esi.employerRate} onChange={(e) => setS("esi.employerRate", e.target.value)} /></Field>
          </div>
          {editable && <Button loading={busy} onClick={() => run(() => api.patch("/hr/settings", settings))}>Save settings</Button>}
        </Card>
      </div>
    </div>
  );
}

// ═════════════════════════════ MY HR (self service) ═════════════════════════════

export function MyHrPage() {
  const toast = useToast();
  const [me, setMe] = useState(null);
  const [error, setError] = useState("");
  const [leave, setLeave] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    api.get("/hr/me").then((res) => setMe(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  const run = async (fn, after) => {
    setBusy(true);
    try {
      const res = await fn();
      toast.success(res.data.message);
      after?.();
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!me) return <Spinner />;
  if (!me.linked) return <EmptyState icon={CalendarCheck} title="Not linked to an employee record" message="Ask HR to link your login to your employee record to check in, apply for leave and see payslips." />;
  const t = me.today.mark;
  const BASE = import.meta.env.BASE_URL;
  return (
    <div>
      <PageHeader title={`Hi, ${me.employee.name.split(" ")[0]}`} subtitle={`${me.employee.code} · ${me.employee.designation || ""} · weekly off ${WEEKDAYS[me.employee.weeklyOff]}`} />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-5">
          <p className="text-sm text-slate-500">Today · {formatDate(`${me.today.date}T00:00:00`)}</p>
          <p className="mt-1 text-lg font-semibold">{t ? `${ATTENDANCE[t.status]?.label}${t.leaveType ? ` (${LEAVE_TYPES[t.leaveType]})` : ""}` : "Not checked in"}</p>
          {t?.checkIn && <p className="text-sm text-slate-600">In {t.checkIn}{t.late ? " (late)" : ""}{t.checkOut ? ` · out ${t.checkOut}` : ""}{t.overtimeHours ? ` · OT ${t.overtimeHours} h` : ""}</p>}
          <div className="mt-4 flex gap-2">
            <Button icon={LogIn} loading={busy} disabled={Boolean(t?.checkIn)} onClick={() => run(() => api.post("/hr/me/check-in"))}>Check in</Button>
            <Button variant="secondary" icon={LogOut} loading={busy} disabled={!t?.checkIn || Boolean(t?.checkOut)} onClick={() => run(() => api.post("/hr/me/check-out"))}>Check out</Button>
          </div>
        </Card>
        <Card className="p-5 text-sm">
          <div className="flex items-center justify-between"><p className="font-semibold text-slate-900">Leave balance</p><Button size="sm" icon={Plus} onClick={() => setLeave({ type: "casual", from: istToday(), to: istToday(), halfDay: false, reason: "" })}>Apply</Button></div>
          <dl className="mt-3 space-y-1.5">{Object.entries(me.leaveBalance).map(([k, b]) => <div key={k} className="flex justify-between"><dt className="text-slate-600">{LEAVE_TYPES[k]}</dt><dd className="tabular">{b.left === null ? `${b.used} taken` : `${b.left} left`}</dd></div>)}</dl>
        </Card>
        <Card className="p-5 text-sm">
          <p className="font-semibold text-slate-900">Upcoming holidays</p>
          {me.holidays.length ? <ul className="mt-3 space-y-1">{me.holidays.map((x) => <li key={x._id}>{formatDate(`${x.date}T00:00:00`)} · {x.name}</li>)}</ul> : <p className="mt-3 text-slate-500">None listed</p>}
        </Card>
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="My leave requests" />
          {me.leaves.length === 0 ? <EmptyState title="No leave yet" /> : (
            <ul className="divide-y divide-slate-100">
              {me.leaves.map((l) => (
                <li key={l._id} className="flex items-center justify-between px-5 py-2.5 text-sm">
                  <span>{LEAVE_TYPES[l.type]} · {l.from}{l.to !== l.from ? ` → ${l.to}` : ""} ({l.days} d)<span className="block text-xs text-slate-500">{l.reason}{l.decisionNote ? ` · HR: ${l.decisionNote}` : ""}</span></span>
                  <span className="flex items-center gap-2"><StatusPill status={l.status} map={LEAVE_STATUS} />{l.status === "pending" && <Button size="sm" variant="ghost" onClick={() => run(() => api.post(`/hr/leaves/${l._id}/cancel`))}>Withdraw</Button>}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="My payslips" />
          {me.payslips.length === 0 ? <EmptyState title="No payslips yet" /> : (
            <ul className="divide-y divide-slate-100">
              {me.payslips.map((p) => (
                <li key={p.run}><button type="button" onClick={() => window.open(`${BASE}hr/payroll/${p.run}/payslip/${me.employee._id}`, "_blank")} className="flex w-full justify-between px-5 py-2.5 text-left text-sm hover:bg-slate-50">
                  <span>{monthName(p.month)}</span><span className="tabular">{formatCurrency(p.net)} {p.paid ? <Badge tone="green">Paid</Badge> : <Badge tone="amber">To be paid</Badge>}</span>
                </button></li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <Modal open={Boolean(leave)} onClose={() => setLeave(null)} title="Apply for leave"
        footer={<><Button variant="secondary" onClick={() => setLeave(null)}>Cancel</Button><Button loading={busy} onClick={() => run(() => api.post("/hr/leaves", leave), () => setLeave(null))}>Apply</Button></>}>
        {leave && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Type"><Select value={leave.type} onChange={(e) => setLeave({ ...leave, type: e.target.value })}>{Object.entries(LEAVE_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={leave.halfDay} onChange={(e) => setLeave({ ...leave, halfDay: e.target.checked, to: leave.from })} /> Half day</label>
            <Field label="From"><Input type="date" value={leave.from} onChange={(e) => setLeave({ ...leave, from: e.target.value })} /></Field>
            <Field label="To"><Input type="date" disabled={leave.halfDay} value={leave.to} onChange={(e) => setLeave({ ...leave, to: e.target.value })} /></Field>
            <div className="sm:col-span-2"><Field label="Reason" required><Input value={leave.reason} onChange={(e) => setLeave({ ...leave, reason: e.target.value })} /></Field></div>
          </div>
        )}
      </Modal>
    </div>
  );
}
