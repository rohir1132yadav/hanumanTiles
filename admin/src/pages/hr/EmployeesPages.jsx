import { useCallback, useEffect, useState } from "react";
import { Link, NavLink, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, CalendarCheck, IndianRupee, Pencil, Plus, Save, Search, UserPlus, Users } from "lucide-react";
import api, { getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../auth/useAuth.js";
import { useToast } from "../../components/toast/toastContext.js";
import { Card, CardHeader, PageHeader } from "../../components/ui/Card.jsx";
import Button from "../../components/ui/Button.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { Field, Input, Select, Textarea } from "../../components/ui/Field.jsx";
import { Badge, EmptyState, ErrorBanner, Spinner } from "../../components/ui/Feedback.jsx";
import Pagination from "../../components/ui/Pagination.jsx";
import StatusPill from "../../components/purchases/StatusPill.jsx";
import { formatCurrency, formatDate } from "../../utils/format.js";
import { useDebounced, useBranches } from "../../utils/hooks.js";
import { notifyApprovalsChanged } from "../../layout/useApprovalBadge.js";
import {
  ATTENDANCE, EMPLOYEE_STATUS, EMPLOYMENT_TYPES, LEAVE_STATUS, LEAVE_TYPES, ADVANCE_STATUS, WEEKDAYS, istToday, emptySalary,
} from "../../utils/hr.js";
import { EntityDocuments } from "../system/SystemPages.jsx";

const dateInput = (d) => (d ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(d)) : "");

export function HrTabs() {
  const { can } = useAuth();
  const tab = ({ isActive }) => `whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium ${isActive ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"}`;
  return (
    <div className="mb-5 flex gap-1 overflow-x-auto">
      {can("employees.view", "hr.view") && <NavLink to="/hr/employees" className={tab}>Employees</NavLink>}
      {can("hr.view") && <NavLink to="/hr/attendance" className={tab}>Attendance</NavLink>}
      {can("hr.view") && <NavLink to="/hr/leaves" className={tab}>Leave</NavLink>}
      {can("hr.edit", "accounting.view") && <NavLink to="/hr/payroll" className={tab}>Payroll</NavLink>}
      {can("hr.edit", "accounting.view") && <NavLink to="/hr/advances" className={tab}>Advances</NavLink>}
      {can("hr.view") && <NavLink to="/hr/settings" className={tab}>Holidays & settings</NavLink>}
    </div>
  );
}

// ═════════════════════════════ LIST ═════════════════════════════

export function EmployeesPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [q, setQ] = useState({ search: "", status: "", page: 1 });
  const search = useDebounced(q.search);
  const [result, setResult] = useState({ items: [], pagination: null });
  const [error, setError] = useState("");
  useEffect(() => {
    api.get("/hr/employees", { params: { search: search || undefined, status: q.status || undefined, all: q.status ? undefined : undefined, page: q.page } })
      .then((res) => setResult(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, [search, q.status, q.page]);

  return (
    <div>
      <PageHeader title="Employees" subtitle="Staff records, salary structures and ERP logins"
        actions={can("employees.create") && <Button icon={UserPlus} onClick={() => navigate("/hr/employees/new")}>Add employee</Button>} />
      <HrTabs />
      <Card>
        <div className="grid gap-3 border-b border-slate-100 p-4 md:grid-cols-3">
          <div className="relative md:col-span-2">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <Input className="pl-9" placeholder="Name, code, mobile, designation" value={q.search} onChange={(e) => setQ({ ...q, search: e.target.value, page: 1 })} />
          </div>
          <Select value={q.status} onChange={(e) => setQ({ ...q, status: e.target.value, page: 1 })}>
            <option value="">Working (active + on notice)</option>
            {Object.entries(EMPLOYEE_STATUS).map(([k, v]) => <option key={k} value={k}>{v[1]}</option>)}
          </Select>
        </div>
        <ErrorBanner message={error} />
        {result.items.length === 0 ? <EmptyState icon={Users} title="No employees" /> : (
          <ul className="divide-y divide-slate-100">
            {result.items.map((e) => (
              <li key={e._id}>
                <Link to={`/hr/employees/${e._id}`} className="flex flex-col gap-1 px-5 py-3 text-sm hover:bg-slate-50 md:flex-row md:items-center md:justify-between">
                  <span>
                    <span className="font-medium text-slate-900">{e.name}</span> <span className="text-xs text-slate-500">{e.code}</span>
                    <span className="block text-xs text-slate-500">{[e.designation, e.department, e.branch?.name, e.mobile].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    {e.user && <Badge tone="blue">Login: {e.user.name}</Badge>}
                    <Badge tone="slate">{EMPLOYMENT_TYPES[e.employmentType]}</Badge>
                    {can("hr.edit", "accounting.view") && (e.salary?.basic !== undefined
                      ? <span className="tabular text-slate-700">{e.salary.payType === "daily" ? `${formatCurrency(e.salary.dailyRate)}/day` : formatCurrency(e.salary.basic + e.salary.hra + e.salary.conveyance + e.salary.otherAllowance)}</span>
                      : <Badge tone="amber">{e.pendingRevision ? "Salary awaiting approval" : "No salary"}</Badge>)}
                    <StatusPill status={e.status} map={EMPLOYEE_STATUS} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Pagination pagination={result.pagination} onPageChange={(page) => setQ({ ...q, page })} />
      </Card>
    </div>
  );
}

// ═════════════════════════════ SALARY FIELDS ═════════════════════════════

function SalaryFields({ value, onChange }) {
  const set = (f) => (e) => onChange({ ...value, [f]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
  const gross = value.payType === "daily" ? (Number(value.dailyRate) || 0) * 26
    : ["basic", "hra", "conveyance", "otherAllowance"].reduce((s, f) => s + (Number(value[f]) || 0), 0);
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        {["monthly", "daily"].map((t) => (
          <button key={t} type="button" onClick={() => onChange({ ...value, payType: t })}
            className={`rounded-lg border px-3 py-1.5 text-sm ${value.payType === t ? "border-blue-500 bg-blue-50 text-blue-800" : "border-slate-300"}`}>{t === "monthly" ? "Monthly salary" : "Daily wage"}</button>
        ))}
      </div>
      {value.payType === "monthly" ? (
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Basic ₹" required><Input type="number" min="0" value={value.basic} onChange={set("basic")} /></Field>
          <Field label="HRA ₹"><Input type="number" min="0" value={value.hra} onChange={set("hra")} /></Field>
          <Field label="Conveyance ₹"><Input type="number" min="0" value={value.conveyance} onChange={set("conveyance")} /></Field>
          <Field label="Other allowance ₹"><Input type="number" min="0" value={value.otherAllowance} onChange={set("otherAllowance")} /></Field>
        </div>
      ) : (
        <Field label="Wage per day ₹" required hint="Paid only for days worked"><Input type="number" min="0" value={value.dailyRate} onChange={set("dailyRate")} /></Field>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Overtime ₹ / hour"><Input type="number" min="0" value={value.overtimeRate} onChange={set("overtimeRate")} /></Field>
        <Field label="Professional tax ₹ / month" hint="0 in Rajasthan"><Input type="number" min="0" value={value.professionalTax} onChange={set("professionalTax")} /></Field>
        <Field label="TDS ₹ / month"><Input type="number" min="0" value={value.tds} onChange={set("tds")} /></Field>
      </div>
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={value.pfApplicable} onChange={set("pfApplicable")} /> PF (12% of basic up to ₹15,000)</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={value.esiApplicable} onChange={set("esiApplicable")} /> ESI (if gross ≤ ₹21,000)</label>
      </div>
      <p className="text-sm text-slate-600">Monthly gross ≈ <strong className="tabular">{formatCurrency(gross)}</strong>{value.payType === "daily" ? " (26 days)" : ""}. Needs approval before it is used in payroll.</p>
    </div>
  );
}

// ═════════════════════════════ FORM ═════════════════════════════

export function EmployeeFormPage() {
  const { id } = useParams();
  const { can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const branches = useBranches();
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState({
    name: "", mobile: "", email: "", gender: "", dateOfBirth: "", address: "", branch: "", department: "", designation: "",
    employmentType: "permanent", joiningDate: istToday(), weeklyOff: "0", pan: "", aadhaar: "", uan: "", esiNumber: "", user: "",
    emergencyContact: { name: "", mobile: "" }, bank: { accountName: "", accountNumber: "", ifsc: "", upi: "" },
  });
  const [salary, setSalary] = useState(emptySalary());
  const [withSalary, setWithSalary] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (can("users.view")) api.get("/users", { params: { status: "Active", limit: 100 } }).then((res) => setUsers(res.data.data.items)).catch(() => {});
    if (id) {
      api.get(`/hr/employees/${id}`).then((res) => {
        const e = res.data.data;
        setForm({
          name: e.name, mobile: e.mobile, email: e.email || "", gender: e.gender || "", dateOfBirth: dateInput(e.dateOfBirth), address: e.address || "",
          branch: e.branch?._id || "", department: e.department || "", designation: e.designation || "", employmentType: e.employmentType,
          joiningDate: dateInput(e.joiningDate), weeklyOff: String(e.weeklyOff), pan: e.pan || "", aadhaar: e.aadhaarLast4 || "", uan: e.uan || "", esiNumber: e.esiNumber || "",
          user: e.user?._id || "", emergencyContact: e.emergencyContact || { name: "", mobile: "" }, bank: e.bank || { accountName: "", accountNumber: "", ifsc: "", upi: "" },
        });
      }).catch((err) => setError(getErrorMessage(err)));
    }
  }, [id, can]);
  useEffect(() => {
    if (!form.branch && branches[0]) setForm((f) => ({ ...f, branch: branches[0]._id }));
  }, [branches, form.branch]);

  const set = (f) => (e) => setForm({ ...form, [f]: e.target.value });
  const submit = async () => {
    setSaving(true);
    setError("");
    try {
      const body = { ...form, user: form.user || null, aadhaar: form.aadhaar.length === 4 && id ? undefined : form.aadhaar };
      const res = id ? await api.patch(`/hr/employees/${id}`, body) : await api.post("/hr/employees", { ...body, salary: withSalary && can("hr.edit") ? salary : undefined });
      toast.success(res.data.message);
      notifyApprovalsChanged();
      navigate(`/hr/employees/${id || res.data.data._id}`);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-4xl">
      <Link to={id ? `/hr/employees/${id}` : "/hr/employees"} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Back</Link>
      <PageHeader title={id ? `Edit ${form.name}` : "Add employee"} />
      <ErrorBanner message={error} />
      <div className="space-y-6">
        <Card className="p-5">
          <CardHeader title="Personal" />
          <div className="grid gap-3 pt-2 sm:grid-cols-3">
            <Field label="Full name" required><Input value={form.name} onChange={set("name")} /></Field>
            <Field label="Mobile" required><Input value={form.mobile} onChange={set("mobile")} /></Field>
            <Field label="Email"><Input value={form.email} onChange={set("email")} /></Field>
            <Field label="Gender"><Select value={form.gender} onChange={set("gender")}><option value="">-</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option></Select></Field>
            <Field label="Date of birth"><Input type="date" value={form.dateOfBirth} onChange={set("dateOfBirth")} /></Field>
            <Field label="Emergency contact"><Input placeholder="Name" value={form.emergencyContact.name} onChange={(e) => setForm({ ...form, emergencyContact: { ...form.emergencyContact, name: e.target.value } })} /></Field>
            <Field label="Emergency mobile"><Input value={form.emergencyContact.mobile} onChange={(e) => setForm({ ...form, emergencyContact: { ...form.emergencyContact, mobile: e.target.value } })} /></Field>
            <div className="sm:col-span-2"><Field label="Address"><Input value={form.address} onChange={set("address")} /></Field></div>
          </div>
        </Card>
        <Card className="p-5">
          <CardHeader title="Job" />
          <div className="grid gap-3 pt-2 sm:grid-cols-3">
            <Field label="Branch" required><Select value={form.branch} onChange={set("branch")}>{branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}</Select></Field>
            <Field label="Department"><Input value={form.department} onChange={set("department")} placeholder="Sales, Godown, Accounts…" /></Field>
            <Field label="Designation"><Input value={form.designation} onChange={set("designation")} /></Field>
            <Field label="Type"><Select value={form.employmentType} onChange={set("employmentType")}>{Object.entries(EMPLOYMENT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Joining date" required><Input type="date" value={form.joiningDate} onChange={set("joiningDate")} /></Field>
            <Field label="Weekly off"><Select value={form.weeklyOff} onChange={set("weeklyOff")}>{WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</Select></Field>
            {can("users.view") && (
              <Field label="ERP login" hint="For My HR (check-in, leave, payslips) and sales commission">
                <Select value={form.user} onChange={set("user")}><option value="">No login</option>{users.map((u) => <option key={u._id} value={u._id}>{u.name} · {u.email}</option>)}</Select>
              </Field>
            )}
          </div>
        </Card>
        <Card className="p-5">
          <CardHeader title="Statutory & bank" subtitle="Only the last 4 digits of Aadhaar are stored" />
          <div className="grid gap-3 pt-2 sm:grid-cols-4">
            <Field label="PAN"><Input value={form.pan} onChange={(e) => setForm({ ...form, pan: e.target.value.toUpperCase() })} maxLength={10} /></Field>
            <Field label="Aadhaar"><Input value={form.aadhaar} onChange={set("aadhaar")} placeholder={id ? "•••• last 4" : "12 digits"} /></Field>
            <Field label="PF UAN"><Input value={form.uan} onChange={set("uan")} /></Field>
            <Field label="ESI number"><Input value={form.esiNumber} onChange={set("esiNumber")} /></Field>
            <Field label="Account name"><Input value={form.bank.accountName} onChange={(e) => setForm({ ...form, bank: { ...form.bank, accountName: e.target.value } })} /></Field>
            <Field label="Account number"><Input value={form.bank.accountNumber} onChange={(e) => setForm({ ...form, bank: { ...form.bank, accountNumber: e.target.value } })} /></Field>
            <Field label="IFSC"><Input value={form.bank.ifsc} onChange={(e) => setForm({ ...form, bank: { ...form.bank, ifsc: e.target.value.toUpperCase() } })} /></Field>
            <Field label="UPI"><Input value={form.bank.upi} onChange={(e) => setForm({ ...form, bank: { ...form.bank, upi: e.target.value } })} /></Field>
          </div>
        </Card>
        {!id && can("hr.edit") && (
          <Card className="p-5">
            <label className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900"><input type="checkbox" checked={withSalary} onChange={(e) => setWithSalary(e.target.checked)} /> Set salary now</label>
            {withSalary && <SalaryFields value={salary} onChange={setSalary} />}
          </Card>
        )}
        <div className="flex justify-end"><Button icon={Save} loading={saving} onClick={submit}>{id ? "Save" : "Add employee"}</Button></div>
      </div>
    </div>
  );
}

// ═════════════════════════════ DETAIL ═════════════════════════════

export function EmployeeDetailPage() {
  const { id } = useParams();
  const { can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [e, setE] = useState(null);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState(null); // salary | exit | advance
  const [salary, setSalary] = useState(emptySalary());
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.get(`/hr/employees/${id}`).then((res) => setE(res.data.data)).catch((err) => setError(getErrorMessage(err)));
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
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!e) return <Spinner />;
  const s = e.salary;

  return (
    <div>
      <Link to="/hr/employees" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={16} /> Employees</Link>
      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2"><h1 className="text-2xl font-semibold tracking-tight text-slate-900">{e.name}</h1><StatusPill status={e.status} map={EMPLOYEE_STATUS} /></div>
          <p className="mt-1 text-sm text-slate-500">{e.code} · {[e.designation, e.department, e.branch?.name].filter(Boolean).join(" · ")} · joined {formatDate(e.joiningDate)} · weekly off {WEEKDAYS[e.weeklyOff]}{e.exitDate ? ` · left ${formatDate(e.exitDate)}` : ""}</p>
          <p className="text-sm text-slate-500">{e.mobile}{e.email ? ` · ${e.email}` : ""}{e.user ? ` · login ${e.user.name}` : ""}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can("hr.edit") && !e.pendingRevision && <Button icon={IndianRupee} onClick={() => { setSalary(s ? { ...emptySalary(), ...Object.fromEntries(Object.entries(s).map(([k, v]) => [k, typeof v === "number" ? String(v) : v])) } : emptySalary()); setForm({ effectiveFrom: istToday(), reason: "" }); setDialog("salary"); }}>{s ? "Change salary" : "Set salary"}</Button>}
          {can("hr.edit") && ["active", "on_notice"].includes(e.status) && <Button variant="secondary" onClick={() => { setForm({ amount: "", monthlyRecovery: "", reason: "" }); setDialog("advance"); }}>Salary advance</Button>}
          {can("employees.edit") && <Button variant="secondary" icon={Pencil} onClick={() => navigate(`/hr/employees/${id}/edit`)}>Edit</Button>}
          {can("employees.edit") && ["active", "on_notice"].includes(e.status) && <Button variant="ghost" onClick={() => { setForm({ status: "resigned", exitDate: istToday(), exitReason: "" }); setDialog("exit"); }}>Exit</Button>}
        </div>
      </div>
      {e.pendingRevision && <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">A salary {s ? "change" : "structure"} is waiting for approval in the Approval Center.</div>}

      <div className="grid gap-6 lg:grid-cols-3">
        {can("hr.edit", "accounting.view") && (
          <Card className="p-5 text-sm">
            <p className="font-semibold text-slate-900">Salary</p>
            {!s ? <p className="mt-2 text-slate-500">Not set yet</p> : (
              <dl className="mt-3 space-y-1.5">
                {s.payType === "daily" ? <div className="flex justify-between"><dt className="text-slate-600">Daily wage</dt><dd className="tabular">{formatCurrency(s.dailyRate)}</dd></div> : (
                  [["Basic", s.basic], ["HRA", s.hra], ["Conveyance", s.conveyance], ["Other allowance", s.otherAllowance]].map(([l, v]) => <div key={l} className="flex justify-between"><dt className="text-slate-600">{l}</dt><dd className="tabular">{formatCurrency(v)}</dd></div>)
                )}
                <div className="flex justify-between border-t border-slate-100 pt-1.5 font-semibold"><dt>Monthly gross</dt><dd className="tabular">{formatCurrency(e.monthlyGross)}</dd></div>
                <p className="pt-1 text-xs text-slate-500">OT {formatCurrency(s.overtimeRate)}/h · {s.pfApplicable ? "PF" : "no PF"} · {s.esiApplicable ? "ESI" : "no ESI"} · PT {formatCurrency(s.professionalTax)} · TDS {formatCurrency(s.tds)}</p>
              </dl>
            )}
          </Card>
        )}
        <Card className="p-5 text-sm">
          <p className="font-semibold text-slate-900">Leave balance ({istToday().slice(0, 4)})</p>
          <dl className="mt-3 space-y-1.5">
            {Object.entries(e.leaveBalance).map(([t, b]) => <div key={t} className="flex justify-between"><dt className="text-slate-600">{LEAVE_TYPES[t]}</dt><dd className="tabular">{b.left === null ? `${b.used} taken` : `${b.left} of ${b.quota} left`}</dd></div>)}
          </dl>
        </Card>
        <Card className="p-5 text-sm">
          <p className="flex items-center gap-2 font-semibold text-slate-900"><CalendarCheck size={16} /> This month</p>
          <p className="mt-3 text-slate-600">Present {e.thisMonth.present} · absent {e.thisMonth.absent} · half days {e.thisMonth.halfDays} · leave {e.thisMonth.leave} · late {e.thisMonth.late}</p>
          {e.pan && <p className="mt-3 text-xs text-slate-500">PAN {e.pan}{e.uan ? ` · UAN ${e.uan}` : ""}{e.aadhaarLast4 ? ` · Aadhaar ••••${e.aadhaarLast4}` : ""}</p>}
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {can("hr.edit", "accounting.view") && (
          <Card>
            <CardHeader title="Salary history" />
            {e.revisions.length === 0 ? <EmptyState title="No salary yet" /> : (
              <ul className="divide-y divide-slate-100">
                {e.revisions.map((r) => (
                  <li key={r._id} className="flex justify-between px-5 py-2.5 text-sm">
                    <span>{formatCurrency(r.monthlyGross)}/month from {formatDate(r.effectiveFrom)}<span className="block text-xs text-slate-500">{r.reason} · by {r.createdByName}</span></span>
                    <Badge tone={{ approved: "green", pending_approval: "amber", rejected: "red" }[r.status] || "slate"}>{r.status.replace("_", " ")}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
        <Card>
          <CardHeader title="Leave requests" />
          {e.leaves.length === 0 ? <EmptyState title="No leave yet" /> : (
            <ul className="divide-y divide-slate-100">
              {e.leaves.map((l) => (
                <li key={l._id} className="flex justify-between px-5 py-2.5 text-sm">
                  <span>{LEAVE_TYPES[l.type]} · {l.from}{l.to !== l.from ? ` → ${l.to}` : ""} ({l.days} d)<span className="block text-xs text-slate-500">{l.reason}</span></span>
                  <StatusPill status={l.status} map={LEAVE_STATUS} />
                </li>
              ))}
            </ul>
          )}
        </Card>
        {can("hr.edit", "accounting.view") && e.advances.length > 0 && (
          <Card>
            <CardHeader title="Advances" />
            <ul className="divide-y divide-slate-100">
              {e.advances.map((a) => <li key={a._id} className="flex justify-between px-5 py-2.5 text-sm"><span>{a.number} · {formatCurrency(a.amount)} · recovered {formatCurrency(a.recovered)}<span className="block text-xs text-slate-500">{a.reason}</span></span><StatusPill status={a.status} map={ADVANCE_STATUS} /></li>)}
            </ul>
          </Card>
        )}
      </div>

      <EntityDocuments entityType="Employee" entityId={id} entityLabel={`${e.name} (${e.code})`} category="employee" />

      <Modal wide open={dialog === "salary"} onClose={() => setDialog(null)} title={`${s ? "Change" : "Set"} salary · ${e.name}`}
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button><Button loading={busy} onClick={() => run(() => api.post(`/hr/employees/${id}/salary`, { salary, effectiveFrom: form.effectiveFrom, reason: form.reason }))}>Send for approval</Button></>}>
        <div className="space-y-4">
          <SalaryFields value={salary} onChange={setSalary} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Effective from"><Input type="date" value={form.effectiveFrom || ""} onChange={(ev) => setForm({ ...form, effectiveFrom: ev.target.value })} /></Field>
            <Field label="Reason"><Input value={form.reason || ""} onChange={(ev) => setForm({ ...form, reason: ev.target.value })} placeholder="Annual increment, promotion…" /></Field>
          </div>
        </div>
      </Modal>
      <Modal open={dialog === "advance"} onClose={() => setDialog(null)} title={`Salary advance · ${e.name}`}
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button><Button loading={busy} onClick={() => run(() => api.post("/hr/advances", { employee: id, ...form }))}>Request</Button></>}>
        <div className="space-y-3">
          <p className="text-sm text-slate-600">Accounts pays it out; it is recovered automatically from salary every month.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Amount ₹"><Input type="number" min="0" value={form.amount || ""} onChange={(ev) => setForm({ ...form, amount: ev.target.value })} /></Field>
            <Field label="Recover per month ₹"><Input type="number" min="0" value={form.monthlyRecovery || ""} onChange={(ev) => setForm({ ...form, monthlyRecovery: ev.target.value })} /></Field>
          </div>
          <Field label="Reason"><Input value={form.reason || ""} onChange={(ev) => setForm({ ...form, reason: ev.target.value })} /></Field>
        </div>
      </Modal>
      <Modal open={dialog === "exit"} onClose={() => setDialog(null)} title={`Exit · ${e.name}`}
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button><Button variant="danger" loading={busy} onClick={() => run(() => api.patch(`/hr/employees/${id}`, form))}>Save</Button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Status"><Select value={form.status} onChange={(ev) => setForm({ ...form, status: ev.target.value })}><option value="resigned">Resigned</option><option value="terminated">Terminated</option></Select></Field>
          <Field label="Last working day"><Input type="date" value={form.exitDate || ""} onChange={(ev) => setForm({ ...form, exitDate: ev.target.value })} /></Field>
          <div className="sm:col-span-2"><Field label="Reason"><Textarea value={form.exitReason || ""} onChange={(ev) => setForm({ ...form, exitReason: ev.target.value })} /></Field></div>
          <p className="text-xs text-slate-500 sm:col-span-2">The last payroll pays them up to this day. Clear any advance first.</p>
        </div>
      </Modal>
    </div>
  );
}

// ═════════════════════════════ ATTENDANCE ═════════════════════════════

export function AttendancePage() {
  const { can } = useAuth();
  const toast = useToast();
  const branches = useBranches();
  const [view, setView] = useState("day");
  const [branch, setBranch] = useState("");
  const [date, setDate] = useState(istToday());
  const [month, setMonth] = useState(istToday().slice(0, 7));
  const [reg, setReg] = useState(null);
  const [grid, setGrid] = useState(null);
  const [edits, setEdits] = useState({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!branch && branches[0]) setBranch(branches[0]._id);
  }, [branches, branch]);

  const load = useCallback(async () => {
    if (!branch) return;
    setError("");
    try {
      if (view === "day") {
        setReg((await api.get("/hr/attendance/day", { params: { date, branch } })).data.data);
        setEdits({});
      } else setGrid((await api.get("/hr/attendance/month", { params: { month, branch } })).data.data);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, [view, branch, date, month]);
  useEffect(() => {
    load();
  }, [load]);

  const value = (row) => edits[row.employee._id] ?? { status: row.mark?.status || "", leaveType: row.mark?.leaveType || "", checkIn: row.mark?.checkIn || "", checkOut: row.mark?.checkOut || "", overtimeHours: String(row.mark?.overtimeHours || ""), note: row.mark?.note || "" };
  const edit = (row, patch) => setEdits({ ...edits, [row.employee._id]: { ...value(row), ...patch } });
  const markAll = (status) => setEdits(Object.fromEntries(reg.rows.filter((r) => !r.mark && r.default === "unmarked").map((r) => [r.employee._id, { ...value(r), status }]).concat(Object.entries(edits))));
  const save = async () => {
    setSaving(true);
    try {
      const res = await api.post("/hr/attendance", { date, branch, entries: Object.entries(edits).map(([employee, v]) => ({ employee, ...v })) });
      toast.success(res.data.message);
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader title="Attendance" subtitle="Mark only the exceptions: an unmarked working day counts as present in payroll" />
      <HrTabs />
      <Card className="mb-4 flex flex-wrap items-end gap-3 p-4">
        <div className="flex gap-1">{[["day", "Daily register"], ["month", "Month view"]].map(([k, l]) => <button key={k} type="button" onClick={() => setView(k)} className={`rounded-lg px-3 py-1.5 text-sm font-medium ${view === k ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}>{l}</button>)}</div>
        <Field label="Branch"><Select value={branch} onChange={(e) => setBranch(e.target.value)}>{branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}</Select></Field>
        {view === "day" ? <Field label="Date"><Input type="date" max={istToday()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          : <Field label="Month"><Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></Field>}
      </Card>
      <ErrorBanner message={error} onRetry={load} />

      {view === "day" && reg && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 p-4 text-sm">
            <span>{formatDate(date)}{reg.holiday ? <Badge tone="violet">Holiday: {reg.holiday}</Badge> : null} · {reg.rows.length} employee(s)</span>
            {can("hr.create") && <span className="flex gap-2"><Button size="sm" variant="secondary" onClick={() => markAll("present")}>Mark unmarked as present</Button><Button size="sm" icon={Save} loading={saving} disabled={!Object.keys(edits).length} onClick={save}>Save ({Object.keys(edits).length})</Button></span>}
          </div>
          {reg.rows.length === 0 ? <EmptyState icon={Users} title="No employees in this branch" /> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-2 font-medium">Employee</th><th className="px-4 py-2 font-medium">Status</th><th className="px-4 py-2 font-medium">In</th><th className="px-4 py-2 font-medium">Out</th><th className="px-4 py-2 font-medium">OT h</th><th className="px-4 py-2 font-medium">Note</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {reg.rows.map((row) => {
                    const v = value(row);
                    const locked = row.mark?.source === "leave" || !can("hr.create");
                    return (
                      <tr key={row.employee._id} className={edits[row.employee._id] ? "bg-blue-50/50" : ""}>
                        <td className="px-4 py-2"><p className="font-medium text-slate-900">{row.employee.name}</p><p className="text-xs text-slate-500">{row.employee.code} · {row.employee.designation}{row.mark?.late ? " · late" : ""}{row.mark?.source === "self" ? " · self check-in" : ""}</p></td>
                        <td className="px-4 py-2">
                          <div className="flex flex-wrap gap-1">
                            {["present", "absent", "half_day", "leave"].map((st) => (
                              <button key={st} type="button" disabled={locked} onClick={() => edit(row, { status: v.status === st ? "" : st, leaveType: st === "leave" ? v.leaveType || "unpaid" : v.leaveType })}
                                className={`rounded-md px-2 py-1 text-xs font-semibold ${v.status === st ? ATTENDANCE[st].cls : "bg-slate-50 text-slate-400"} disabled:opacity-60`}>{ATTENDANCE[st].label}</button>
                            ))}
                            {!v.status && <span className="px-1 text-xs text-slate-400">{row.default === "unmarked" ? "not marked" : ATTENDANCE[row.default].label}</span>}
                          </div>
                          {v.status === "leave" && !locked && <Select className="mt-1 h-8" value={v.leaveType} onChange={(e) => edit(row, { leaveType: e.target.value })}>{Object.entries(LEAVE_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>}
                          {row.mark?.source === "leave" && <p className="mt-1 text-xs text-sky-700">{LEAVE_TYPES[row.mark.leaveType]} (approved request)</p>}
                        </td>
                        <td className="w-28 px-4 py-2"><Input type="time" disabled={locked} value={v.checkIn} onChange={(e) => edit(row, { checkIn: e.target.value })} /></td>
                        <td className="w-28 px-4 py-2"><Input type="time" disabled={locked} value={v.checkOut} onChange={(e) => edit(row, { checkOut: e.target.value })} /></td>
                        <td className="w-20 px-4 py-2"><Input type="number" min="0" step="0.5" disabled={locked} value={v.overtimeHours} onChange={(e) => edit(row, { overtimeHours: e.target.value })} /></td>
                        <td className="px-4 py-2"><Input disabled={locked} value={v.note} onChange={(e) => edit(row, { note: e.target.value })} /></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {view === "month" && grid && (
        <Card>
          <div className="overflow-x-auto">
            <table className="text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="sticky left-0 bg-slate-50 px-3 py-2 text-left font-medium">Employee</th>
                  {grid.days.map((d) => <th key={d} className={`w-7 px-0.5 py-2 text-center font-medium ${grid.holidays[d] ? "text-violet-600" : ""}`} title={grid.holidays[d] || ""}>{Number(d.slice(8))}</th>)}
                  <th className="px-2 py-2">P</th><th className="px-2 py-2">A</th><th className="px-2 py-2">½</th><th className="px-2 py-2">L</th><th className="px-2 py-2">Late</th><th className="px-2 py-2">OT</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {grid.rows.map((row) => (
                  <tr key={row.employee._id}>
                    <td className="sticky left-0 whitespace-nowrap bg-white px-3 py-1.5 font-medium text-slate-800"><Link to={`/hr/employees/${row.employee._id}`} className="hover:underline">{row.employee.name}</Link></td>
                    {row.cells.map((c, i) => <td key={i} className="px-0.5 py-1 text-center">{c && <span className={`inline-block w-6 rounded py-0.5 font-semibold ${ATTENDANCE[c]?.cls || ""}`}>{ATTENDANCE[c]?.short}</span>}</td>)}
                    <td className="tabular px-2 text-center">{row.totals.present}</td><td className="tabular px-2 text-center">{row.totals.absent}</td><td className="tabular px-2 text-center">{row.totals.half_day}</td>
                    <td className="tabular px-2 text-center">{row.totals.leave}</td><td className="tabular px-2 text-center">{row.totals.late}</td><td className="tabular px-2 text-center">{row.totals.overtime}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="flex flex-wrap gap-3 border-t border-slate-100 px-4 py-3 text-xs text-slate-500">{Object.entries(ATTENDANCE).map(([k, a]) => <span key={k}><span className={`mr-1 inline-block w-5 rounded text-center font-semibold ${a.cls}`}>{a.short}</span>{a.label}</span>)}</p>
        </Card>
      )}
    </div>
  );
}

// ═════════════════════════════ LEAVE ═════════════════════════════

export function LeavesPage() {
  const { can } = useAuth();
  const toast = useToast();
  const [status, setStatus] = useState("pending");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState({ items: [], pagination: null });
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState(null);
  const [form, setForm] = useState({});
  const [employees, setEmployees] = useState([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.get("/hr/leaves", { params: { status: status || undefined, page } }).then((res) => setResult(res.data.data)).catch((err) => setError(getErrorMessage(err)));
  }, [status, page]);
  useEffect(() => {
    load();
  }, [load]);

  const run = async (fn) => {
    setBusy(true);
    try {
      const res = await fn();
      toast.success(res.data.message);
      setDialog(null);
      load();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const openApply = async () => {
    try {
      setEmployees((await api.get("/hr/employees", { params: { limit: 100 } })).data.data.items);
    } catch { /* ignore */ }
    setForm({ employee: "", type: "casual", from: istToday(), to: istToday(), halfDay: false, reason: "" });
    setDialog({ kind: "apply" });
  };

  return (
    <div>
      <PageHeader title="Leave" subtitle="Approving a request fills the attendance automatically"
        actions={can("hr.create") && <Button icon={Plus} onClick={openApply}>Leave for an employee</Button>} />
      <HrTabs />
      <Card>
        <div className="flex gap-1 border-b border-slate-100 p-4">{[["pending", "Pending"], ["approved", "Approved"], ["rejected", "Rejected"], ["", "All"]].map(([k, l]) => <button key={k} type="button" onClick={() => { setStatus(k); setPage(1); }} className={`rounded-lg px-3 py-1.5 text-sm font-medium ${status === k ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}>{l}</button>)}</div>
        <ErrorBanner message={error} />
        {result.items.length === 0 ? <EmptyState icon={CalendarCheck} title="Nothing here" /> : (
          <ul className="divide-y divide-slate-100">
            {result.items.map((l) => (
              <li key={l._id} className="flex flex-col gap-2 px-5 py-3 text-sm md:flex-row md:items-center md:justify-between">
                <span>
                  <Link to={`/hr/employees/${l.employee}`} className="font-medium text-slate-900 hover:underline">{l.employeeName}</Link> · {LEAVE_TYPES[l.type]} · {l.days} day(s)
                  <span className="block text-xs text-slate-500">{l.number} · {l.from}{l.to !== l.from ? ` → ${l.to}` : ""}{l.halfDay ? " (half day)" : ""} · {l.reason}{l.decidedByName ? ` · ${l.status} by ${l.decidedByName}` : ""}</span>
                </span>
                <span className="flex items-center gap-2">
                  <StatusPill status={l.status} map={LEAVE_STATUS} />
                  {l.status === "pending" && can("hr.approve") && <>
                    <Button size="sm" onClick={() => run(() => api.post(`/hr/leaves/${l._id}/decide`, { action: "approve" }))}>Approve</Button>
                    <Button size="sm" variant="secondary" onClick={() => { setForm({ note: "" }); setDialog({ kind: "reject", leave: l }); }}>Reject</Button>
                  </>}
                  {l.status === "approved" && can("hr.approve") && <Button size="sm" variant="ghost" onClick={() => run(() => api.post(`/hr/leaves/${l._id}/cancel`))}>Cancel</Button>}
                </span>
              </li>
            ))}
          </ul>
        )}
        <Pagination pagination={result.pagination} onPageChange={setPage} />
      </Card>

      <Modal open={dialog?.kind === "reject"} onClose={() => setDialog(null)} title="Reject leave"
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Back</Button><Button variant="danger" loading={busy} onClick={() => run(() => api.post(`/hr/leaves/${dialog.leave._id}/decide`, { action: "reject", note: form.note }))}>Reject</Button></>}>
        <Field label="Reason (shown to the employee)"><Input value={form.note || ""} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
      </Modal>
      <Modal open={dialog?.kind === "apply"} onClose={() => setDialog(null)} title="Apply leave for an employee"
        footer={<><Button variant="secondary" onClick={() => setDialog(null)}>Cancel</Button><Button loading={busy} onClick={() => run(() => api.post("/hr/leaves", form))}>Apply</Button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><Field label="Employee"><Select value={form.employee || ""} onChange={(e) => setForm({ ...form, employee: e.target.value })}><option value="">Choose</option>{employees.map((x) => <option key={x._id} value={x._id}>{x.name} ({x.code})</option>)}</Select></Field></div>
          <Field label="Type"><Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>{Object.entries(LEAVE_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={Boolean(form.halfDay)} onChange={(e) => setForm({ ...form, halfDay: e.target.checked, to: form.from })} /> Half day</label>
          <Field label="From"><Input type="date" value={form.from || ""} onChange={(e) => setForm({ ...form, from: e.target.value })} /></Field>
          <Field label="To"><Input type="date" disabled={form.halfDay} value={form.to || ""} onChange={(e) => setForm({ ...form, to: e.target.value })} /></Field>
          <div className="sm:col-span-2"><Field label="Reason"><Input value={form.reason || ""} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></Field></div>
        </div>
      </Modal>
    </div>
  );
}
