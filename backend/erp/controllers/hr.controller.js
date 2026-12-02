import mongoose from "mongoose";
import {
  EmployeeModel, SalaryRevisionModel, AttendanceModel, HolidayModel, LeaveRequestModel, SalaryAdvanceModel, PayrollRunModel, HrSettingsModel, LEAVE_TYPES,
} from "../models/hr.models.js";
import { AccountModel } from "../models/accounting.models.js";
import { HttpError, ok } from "../utils/http.js";
import { logAudit, diffFields } from "../utils/audit.js";
import { getPagination, paginated, escapeRegex } from "../utils/pagination.js";
import { branchFilter, assertBranchAccess } from "../utils/branchScope.js";
import { formatInr } from "../utils/money.js";
import { accountTotals, naturalBalance, round2 } from "../services/accountingService.js";
import * as hr from "../services/hrService.js";

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));
const text = (v) => String(v ?? "").trim();
const has = (request, p) => request.erpUser?.isSuperAdmin || request.erpPermissions?.has(p);
const audit = (request, action, doc, description, extra = {}) =>
  logAudit(request, { action, module: "hr", entityType: doc?.constructor?.modelName || extra.entityType || "", entityId: doc?._id, description, ...extra });

/** Salaries, bank details and payroll: HR (hr.edit) and accounts (accounting.view) only — not everyone who marks attendance. */
export const seesPay = (request) => has(request, "hr.edit") || has(request, "accounting.view");
const hideSalary = (request, e) => (seesPay(request) ? e : { ...e, salary: e.salary ? { payType: e.salary.payType } : null, bank: undefined, pan: undefined });

// ═════════════════════════════ EMPLOYEES ═════════════════════════════

export async function listEmployees(request, response) {
  const q = request.query;
  const { page, limit, skip } = getPagination(q, 50);
  const filter = { ...branchFilter(request) };
  if (q.status) filter.status = q.status.includes(",") ? { $in: q.status.split(",") } : q.status;
  else if (q.all !== "1") filter.status = { $in: ["active", "on_notice"] };
  if (isId(q.branch)) {
    assertBranchAccess(request, q.branch);
    filter.branch = q.branch;
  }
  if (q.department) filter.department = q.department;
  if (q.search) {
    const regex = new RegExp(escapeRegex(q.search), "i");
    filter.$or = [{ name: regex }, { code: regex }, { mobile: regex }, { designation: regex }];
  }
  const [items, total] = await Promise.all([
    EmployeeModel.find(filter).populate("branch", "name code").populate("user", "name email").sort({ name: 1 }).skip(skip).limit(limit).lean(),
    EmployeeModel.countDocuments(filter),
  ]);
  return ok(response, paginated(items.map((e) => hideSalary(request, e)), total, page, limit));
}

export async function getEmployee(request, response) {
  if (!isId(request.params.id)) throw new HttpError(400, "Invalid employee");
  const emp = await EmployeeModel.findById(request.params.id).populate("branch", "name code").populate("user", "name email").lean();
  if (!emp) throw new HttpError(404, "Employee not found");
  assertBranchAccess(request, emp.branch?._id || emp.branch);
  const hrView = seesPay(request);
  const month = hr.ymd().slice(0, 7);
  const [revisions, balance, advances, leaves, monthMarks] = await Promise.all([
    hrView ? SalaryRevisionModel.find({ employee: emp._id }).populate("approval", "requestNumber status").sort({ createdAt: -1 }).lean() : [],
    hr.leaveBalance(emp._id),
    hrView ? SalaryAdvanceModel.find({ employee: emp._id }).sort({ createdAt: -1 }).lean() : [],
    LeaveRequestModel.find({ employee: emp._id }).sort({ createdAt: -1 }).limit(20).lean(),
    AttendanceModel.find({ employee: emp._id, date: { $regex: `^${month}` } }).lean(),
  ]);
  const count = (s) => monthMarks.filter((m) => m.status === s).length;
  return ok(response, {
    ...hideSalary(request, emp), revisions, leaveBalance: balance, advances, leaves,
    monthlyGross: hrView ? hr.monthlyGross(emp.salary) : undefined,
    thisMonth: { present: count("present"), absent: count("absent"), halfDays: count("half_day"), leave: count("leave"), late: monthMarks.filter((m) => m.late).length },
  });
}

export async function postEmployee(request, response) {
  const { employee, salary } = await hr.createEmployee(request, request.body || {});
  await audit(request, "hr.employee_create", employee, `Added employee ${employee.code} ${employee.name}${salary ? ` (salary ${salary.applied ? "set" : "sent for approval"})` : ""}`);
  return ok(response, { _id: employee._id, code: employee.code, salaryPending: salary ? !salary.applied : false },
    `${employee.name} added as ${employee.code}${salary && !salary.applied ? ". Salary sent for approval." : ""}`, 201);
}

export async function patchEmployee(request, response) {
  const { employee, before, fields } = await hr.updateEmployee(request, request.params.id, request.body || {});
  const diff = diffFields(before, employee.toObject(), Object.keys(fields));
  await audit(request, "hr.employee_update", employee, `Updated employee ${employee.code} ${employee.name}`, { before: diff.before, after: diff.after });
  return ok(response, { _id: employee._id }, `${employee.name} saved`);
}

export async function postSalary(request, response) {
  const emp = await EmployeeModel.findById(request.params.id);
  if (!emp) throw new HttpError(404, "Employee not found");
  assertBranchAccess(request, emp.branch);
  const body = request.body || {};
  const { revision, applied } = await hr.requestSalaryRevision(request, emp, body.salary || {}, { effectiveFrom: body.effectiveFrom, reason: body.reason });
  await audit(request, applied ? "hr.salary_set" : "hr.salary_request", emp, `${applied ? "Set" : "Requested"} salary for ${emp.name}: ${formatInr(revision.monthlyGross)}/month from ${hr.ymd(revision.effectiveFrom)}`, { status: applied ? "success" : "pending" });
  return ok(response, { revision: revision._id, applied }, applied ? "Salary updated" : "Salary change sent for approval", 201);
}

// ═════════════════════════════ ATTENDANCE & HOLIDAYS ═════════════════════════════

export async function getDayRegister(request, response) {
  return ok(response, await hr.dayRegister(request, request.query.date || hr.ymd(), request.query.branch));
}

export async function postAttendance(request, response) {
  const saved = await hr.markAttendance(request, request.body || {});
  await audit(request, "hr.attendance", null, `Marked attendance for ${saved} employee(s) on ${request.body.date}`, { entityType: "Attendance" });
  return ok(response, { saved }, `Attendance saved for ${saved} employee(s)`);
}

export async function getMonthGrid(request, response) {
  return ok(response, await hr.monthGrid(request, request.query.month || hr.ymd().slice(0, 7), request.query.branch));
}

export async function listHolidays(request, response) {
  const year = /^\d{4}$/.test(request.query.year || "") ? request.query.year : hr.ymd().slice(0, 4);
  return ok(response, await HolidayModel.find({ date: { $regex: `^${year}` } }).populate("branch", "name").sort({ date: 1 }).lean());
}

export async function postHoliday(request, response) {
  const h = await hr.addHoliday(request, request.body || {});
  await audit(request, "hr.holiday", h, `Added holiday ${h.name} on ${h.date}`);
  return ok(response, h, "Holiday added", 201);
}

export async function deleteHoliday(request, response) {
  const h = await HolidayModel.findById(request.params.id);
  if (!h) throw new HttpError(404, "Holiday not found");
  await PayrollRunModel.exists({ month: h.date.slice(0, 7), status: { $in: ["pending_approval", "approved", "paid"] } })
    .then((x) => { if (x) throw new HttpError(409, "Payroll for that month is already submitted"); });
  await h.deleteOne();
  await audit(request, "hr.holiday_delete", h, `Removed holiday ${h.name} on ${h.date}`);
  return ok(response, null, "Holiday removed");
}

// ═════════════════════════════ LEAVE ═════════════════════════════

export async function listLeaves(request, response) {
  const q = request.query;
  const { page, limit, skip } = getPagination(q);
  const filter = { ...branchFilter(request) };
  if (q.status) filter.status = q.status;
  if (isId(q.employee)) filter.employee = q.employee;
  if (q.date) Object.assign(filter, { from: { $lte: q.date }, to: { $gte: q.date } });
  const [items, total] = await Promise.all([
    LeaveRequestModel.find(filter).sort({ status: 1, from: -1 }).skip(skip).limit(limit).lean(),
    LeaveRequestModel.countDocuments(filter),
  ]);
  return ok(response, paginated(items, total, page, limit));
}

export async function postLeave(request, response) {
  const leave = await hr.applyLeave(request, request.body || {});
  await audit(request, "hr.leave_apply", leave, `${leave.employeeName}: ${LEAVE_TYPES[leave.type]} ${leave.from} to ${leave.to} (${leave.days} day(s))`, { status: "pending" });
  return ok(response, { _id: leave._id, number: leave.number, days: leave.days }, `${leave.number}: ${leave.days} day(s) applied. HR will review it.`, 201);
}

export async function postDecideLeave(request, response) {
  const leave = await hr.decideLeave(request, request.params.id, request.body || {});
  await audit(request, `hr.leave_${leave.status}`, leave, `${leave.status === "approved" ? "Approved" : "Rejected"} ${leave.number} for ${leave.employeeName}${leave.decisionNote ? `: ${leave.decisionNote}` : ""}`);
  return ok(response, { _id: leave._id, status: leave.status }, `Leave ${leave.status}`);
}

export async function postCancelLeave(request, response) {
  const leave = await hr.cancelLeave(request, request.params.id);
  await audit(request, "hr.leave_cancel", leave, `Cancelled leave ${leave.number} of ${leave.employeeName}`);
  return ok(response, { _id: leave._id, status: leave.status }, "Leave cancelled");
}

// ═════════════════════════════ ADVANCES ═════════════════════════════

export async function listAdvances(request, response) {
  const q = request.query;
  const { page, limit, skip } = getPagination(q);
  const filter = { ...branchFilter(request) };
  if (q.status) filter.status = q.status;
  if (isId(q.employee)) filter.employee = q.employee;
  const [items, total] = await Promise.all([
    SalaryAdvanceModel.find(filter).populate("paidFrom", "name").sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    SalaryAdvanceModel.countDocuments(filter),
  ]);
  return ok(response, paginated(items.map((a) => ({ ...a, outstanding: round2(a.amount - a.recovered) })), total, page, limit));
}

export async function postAdvance(request, response) {
  const adv = await hr.requestAdvance(request, request.body || {});
  await audit(request, "hr.advance_request", adv, `Advance ${adv.number} for ${adv.employeeName}: ${formatInr(adv.amount)} (recover ${formatInr(adv.monthlyRecovery)}/month)`, { status: "pending" });
  return ok(response, { _id: adv._id, number: adv.number }, `${adv.number} created. Accounts will pay it out.`, 201);
}

export async function postPayAdvance(request, response) {
  const adv = await hr.payAdvance(request, request.params.id, request.body || {});
  await audit(request, "hr.advance_pay", adv, `Paid advance ${adv.number} ${formatInr(adv.amount)} to ${adv.employeeName}`);
  return ok(response, { _id: adv._id, status: adv.status }, `${formatInr(adv.amount)} paid to ${adv.employeeName}`);
}

export async function postCancelAdvance(request, response) {
  const adv = await SalaryAdvanceModel.findById(request.params.id);
  if (!adv) throw new HttpError(404, "Advance not found");
  assertBranchAccess(request, adv.branch);
  if (adv.status !== "requested") throw new HttpError(409, "Only advances not yet paid can be cancelled");
  adv.status = "cancelled";
  await adv.save();
  await audit(request, "hr.advance_cancel", adv, `Cancelled advance ${adv.number}`);
  return ok(response, { _id: adv._id, status: adv.status }, "Advance cancelled");
}

// ═════════════════════════════ PAYROLL ═════════════════════════════

export async function listPayrolls(request, response) {
  const q = request.query;
  const { page, limit, skip } = getPagination(q);
  const filter = { ...branchFilter(request) };
  if (q.status) filter.status = q.status;
  if (q.month) filter.month = q.month;
  const [items, total] = await Promise.all([
    PayrollRunModel.find(filter).select("-lines").populate("branch", "name code").sort({ month: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
    PayrollRunModel.countDocuments(filter),
  ]);
  return ok(response, paginated(items, total, page, limit));
}

export async function getPayroll(request, response) {
  if (!isId(request.params.id)) throw new HttpError(400, "Invalid payroll");
  const run = await PayrollRunModel.findById(request.params.id).populate("branch", "name code address").populate("approval", "requestNumber status history").lean();
  if (!run) throw new HttpError(404, "Payroll not found");
  assertBranchAccess(request, run.branch?._id || run.branch);
  return ok(response, run);
}

export async function postPayroll(request, response) {
  const { run, skipped } = await hr.createPayroll(request, request.body || {});
  await audit(request, "hr.payroll_create", run, `Calculated payroll ${run.number} for ${run.month}: ${run.totals.employees} employee(s), net ${formatInr(run.totals.net)}`);
  return ok(response, { _id: run._id, number: run.number, skipped }, `${run.number} calculated${skipped.length ? ` (${skipped.length} skipped)` : ""}`, 201);
}

export async function postRecalculate(request, response) {
  const { run, skipped } = await hr.recalculatePayroll(request, request.params.id);
  await audit(request, "hr.payroll_recalculate", run, `Recalculated ${run.number}: net ${formatInr(run.totals.net)}`);
  return ok(response, { skipped }, "Recalculated from the latest attendance");
}

export async function patchPayrollLine(request, response) {
  const run = await hr.adjustPayrollLine(request, request.params.id, request.params.lineId, request.body || {});
  const line = run.lines.id(request.params.lineId);
  await audit(request, "hr.payroll_adjust", run, `${run.number}: ${line.name} bonus ${formatInr(line.bonus)}, deduction ${formatInr(line.otherDeduction)} (${line.adjustmentNote})`);
  return ok(response, { net: line.net }, `${line.name}: net pay ${formatInr(line.net)}`);
}

export async function postSubmitPayroll(request, response) {
  const run = await hr.submitPayroll(request, request.params.id);
  await audit(request, run.status === "pending_approval" ? "hr.payroll_submit" : "hr.payroll_post", run, `${run.status === "pending_approval" ? "Submitted" : "Posted"} payroll ${run.number} (net ${formatInr(run.totals.net)})`, { status: run.status === "pending_approval" ? "pending" : "success" });
  return ok(response, { status: run.status }, run.status === "pending_approval" ? "Sent for approval" : "Payroll approved and booked");
}

export async function postPayPayroll(request, response) {
  const { run, total, count } = await hr.payPayroll(request, request.params.id, request.body || {});
  await audit(request, "hr.payroll_pay", run, `Paid ${formatInr(total)} salaries to ${count} employee(s) on ${run.number}`);
  return ok(response, { status: run.status }, `${formatInr(total)} paid to ${count} employee(s)`);
}

export async function postCancelPayroll(request, response) {
  const run = await hr.cancelPayroll(request, request.params.id, request.body?.reason);
  await audit(request, "hr.payroll_cancel", run, `Cancelled payroll ${run.number}: ${request.body?.reason}`);
  return ok(response, { status: run.status }, `${run.number} cancelled`);
}

/** Payslip: HR, or the employee themself (only once approved). */
export async function getPayslip(request, response) {
  if (!isId(request.params.id) || !isId(request.params.employeeId)) throw new HttpError(400, "Invalid payslip");
  const run = await PayrollRunModel.findById(request.params.id).populate("branch", "name code address gstin phone").lean();
  if (!run) throw new HttpError(404, "Payroll not found");
  const line = run.lines.find((l) => String(l.employee) === request.params.employeeId);
  if (!line) throw new HttpError(404, "This employee is not on that payroll");
  const emp = await EmployeeModel.findById(line.employee).lean();
  const own = String(emp?.user || "") === String(request.erpUser._id);
  if (!own) {
    if (!seesPay(request)) throw new HttpError(403, "You can only see your own payslips");
    assertBranchAccess(request, run.branch?._id || run.branch);
  } else if (!["approved", "paid"].includes(run.status)) throw new HttpError(403, "This payslip is not final yet");
  return ok(response, {
    month: run.month, number: run.number, status: run.status, branch: run.branch, line,
    employee: {
      code: emp.code, name: emp.name, designation: emp.designation, department: emp.department, joiningDate: emp.joiningDate,
      pan: emp.pan, uan: emp.uan, esiNumber: emp.esiNumber,
      bank: emp.bank?.accountNumber ? `${emp.bank.accountName || ""} ••••${emp.bank.accountNumber.slice(-4)} ${emp.bank.ifsc || ""}`.trim() : emp.bank?.upi || "",
    },
  });
}

// ═════════════════════════════ STATUTORY DUES & SETTINGS ═════════════════════════════

export async function getStatutoryDues(request, response) {
  const accounts = await AccountModel.find({ systemKey: { $in: ["PF_PAYABLE", "ESI_PAYABLE", "PT_PAYABLE", "TDS_PAYABLE", "SALARY_PAYABLE", "EMP_ADVANCE"] } }).lean();
  const totals = await accountTotals({ accounts: accounts.map((a) => a._id) });
  return ok(response, Object.fromEntries(accounts.map((a) => {
    const t = totals.get(String(a._id)) || { debit: 0, credit: 0 };
    return [a.systemKey, { _id: a._id, name: a.name, balance: naturalBalance(a.type, t.debit, t.credit) }];
  })));
}

export async function postStatutory(request, response) {
  const journal = await hr.payStatutoryDue(request, request.body || {});
  await audit(request, "hr.statutory_pay", journal, `${journal.narration}: ${formatInr(journal.total)}`, { entityType: "Journal" });
  return ok(response, { _id: journal._id, number: journal.number }, `${formatInr(journal.total)} recorded`, 201);
}

export async function getSettings(request, response) {
  return ok(response, await hr.getHrSettings());
}

export async function patchSettings(request, response) {
  const b = request.body || {};
  const set = {};
  if (b.leaveQuota) for (const t of ["casual", "sick", "earned"]) if (b.leaveQuota[t] !== undefined) set[`leaveQuota.${t}`] = Math.max(0, Number(b.leaveQuota[t]) || 0);
  if (b.shiftStart !== undefined) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(b.shiftStart)) throw new HttpError(400, "Shift start must be HH:MM");
    set.shiftStart = b.shiftStart;
  }
  if (b.workHours !== undefined) set.workHours = Math.min(16, Math.max(1, Number(b.workHours) || 9));
  if (b.unmarkedAsPresent !== undefined) set.unmarkedAsPresent = Boolean(b.unmarkedAsPresent);
  for (const [group, fields] of [["pf", ["rate", "wageCeiling"]], ["esi", ["employeeRate", "employerRate", "grossCeiling"]]]) {
    for (const f of fields) if (b[group]?.[f] !== undefined) set[`${group}.${f}`] = Math.max(0, Number(b[group][f]) || 0);
  }
  if (!Object.keys(set).length) throw new HttpError(400, "Nothing to change");
  const before = await hr.getHrSettings();
  await HrSettingsModel.updateOne({ key: "main" }, { $set: set }, { upsert: true });
  await audit(request, "hr.settings", null, "Changed HR settings", { entityType: "HrSettings", before, after: set });
  return ok(response, null, "HR settings saved");
}

// ═════════════════════════════ SELF SERVICE ("My HR") ═════════════════════════════

export async function getMe(request, response) {
  const emp = await hr.myEmployee(request, false);
  if (!emp) return ok(response, { linked: false });
  const today = hr.ymd();
  const month = today.slice(0, 7);
  const [todayMark, marks, balance, leaves, runs, holidays] = await Promise.all([
    AttendanceModel.findOne({ employee: emp._id, date: today }).lean(),
    AttendanceModel.find({ employee: emp._id, date: { $regex: `^${month}` } }).sort({ date: 1 }).lean(),
    hr.leaveBalance(emp._id),
    LeaveRequestModel.find({ employee: emp._id }).sort({ createdAt: -1 }).limit(10).lean(),
    PayrollRunModel.find({ "lines.employee": emp._id, status: { $in: ["approved", "paid"] } }).select("number month status lines.$").sort({ month: -1 }).limit(12).lean(),
    HolidayModel.find({ date: { $gte: today }, $or: [{ branch: null }, { branch: emp.branch }] }).sort({ date: 1 }).limit(5).lean(),
  ]);
  return ok(response, {
    linked: true,
    employee: { _id: emp._id, code: emp.code, name: emp.name, designation: emp.designation, weeklyOff: emp.weeklyOff },
    today: { date: today, mark: todayMark },
    month: { month, marks },
    leaveBalance: balance, leaves, holidays,
    payslips: runs.map((r) => ({ run: r._id, number: r.number, month: r.month, net: r.lines[0]?.net, paid: r.lines[0]?.paid })),
  });
}

export async function postCheckIn(request, response) {
  const { message } = await hr.selfCheck(request, "in");
  return ok(response, null, message);
}

export async function postCheckOut(request, response) {
  const { message } = await hr.selfCheck(request, "out");
  return ok(response, null, message);
}

