import mongoose from "mongoose";
import UserModel from "../../models/user.model.js";
import BranchModel from "../models/branch.model.js";
import {
  EmployeeModel, SalaryRevisionModel, AttendanceModel, HolidayModel, LeaveRequestModel, SalaryAdvanceModel,
  PayrollRunModel, HrSettingsModel, ATTENDANCE_STATUS, LEAVE_TYPES, PAID_LEAVE,
} from "../models/hr.models.js";
import { SalesInvoiceModel } from "../models/sales.models.js";
import { systemAccounts, postJournal, assertCashAvailable, round2 } from "./accountingService.js";
import { loadMoneyAccount } from "./expenseService.js";
import { checkApproval, submitApproval, resubmitApproval, cancelApproval, registerApprovalHandler } from "./approvalEngine.js";
import { withTransaction } from "../utils/transaction.js";
import { nextSequence, nextDocNumber, nextFyNumber } from "../utils/sequence.js";
import { HttpError } from "../utils/http.js";
import { assertBranchAccess } from "../utils/branchScope.js";
import { formatInr } from "../utils/money.js";
import { notify, usersWithPermission } from "./notificationService.js";

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));
const num = (v, fallback = 0) => (v === "" || v === null || v === undefined || Number.isNaN(Number(v)) ? fallback : Number(v));
const text = (v) => String(v ?? "").trim();
const has = (request, p) => request.erpUser?.isSuperAdmin || request.erpPermissions?.has(p);
const TZ = process.env.BUSINESS_TIMEZONE || "Asia/Kolkata";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

// ═════════════════════════════ DATES (business time zone) ═════════════════════════════

/** "2026-11-20" in India time */
export const ymd = (date = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(date));
/** "09:42" in India time */
export const hhmm = (date = new Date()) => new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
const weekday = (d) => new Date(`${d}T00:00:00Z`).getUTCDay();
const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

export function monthDays(month) {
  const [y, m] = month.split("-").map(Number);
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
}

function datesBetween(from, to) {
  const out = [];
  for (let d = new Date(`${from}T00:00:00Z`); d <= new Date(`${to}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10));
  return out;
}

function checkDate(d, label = "Date") {
  if (!DATE_RE.test(String(d || ""))) throw new HttpError(400, `${label} must be a date (YYYY-MM-DD)`);
  return d;
}

const employedOn = (emp, d) => ymd(emp.joiningDate) <= d && (!emp.exitDate || ymd(emp.exitDate) >= d);

export async function getHrSettings() {
  return (await HrSettingsModel.findOne({ key: "main" }).lean())
    || (await HrSettingsModel.findOneAndUpdate({ key: "main" }, { $setOnInsert: { key: "main" } }, { upsert: true, new: true }).lean());
}

async function holidaySet(branchId, from, to) {
  const rows = await HolidayModel.find({ date: { $gte: from, $lte: to }, $or: [{ branch: null }, { branch: branchId }] }).lean();
  return new Map(rows.map((h) => [h.date, h.name]));
}

/** Attendance cannot change once that month's payroll is submitted or approved. */
async function assertNotLocked(employeeId, date, session = null) {
  const locked = await PayrollRunModel.exists({
    month: date.slice(0, 7), status: { $in: ["pending_approval", "approved", "paid"] }, "lines.employee": employeeId,
  }).session(session);
  if (locked) throw new HttpError(409, `Payroll for ${date.slice(0, 7)} is already submitted, so attendance and leave for that month are locked`);
}

// ═════════════════════════════ EMPLOYEES ═════════════════════════════

const cleanMobile = (v) => text(v).replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");

export function employeeFields(body, partial = false) {
  const out = {};
  const need = (f) => !partial || body[f] !== undefined;
  if (need("name")) {
    out.name = text(body.name);
    if (!out.name) throw new HttpError(400, "Enter the employee's name");
  }
  if (need("mobile")) {
    out.mobile = cleanMobile(body.mobile);
    if (!/^\d{10}$/.test(out.mobile)) throw new HttpError(400, "Enter a 10-digit mobile number");
  }
  if (need("joiningDate")) {
    out.joiningDate = body.joiningDate ? new Date(`${checkDate(body.joiningDate, "Joining date")}T00:00:00+05:30`) : null;
    if (!out.joiningDate) throw new HttpError(400, "Enter the joining date");
  }
  for (const f of ["email", "address", "department", "designation", "uan", "esiNumber"]) if (body[f] !== undefined) out[f] = text(body[f]);
  if (body.gender !== undefined) out.gender = ["male", "female", "other"].includes(body.gender) ? body.gender : "";
  if (body.dateOfBirth !== undefined) out.dateOfBirth = body.dateOfBirth ? new Date(`${checkDate(body.dateOfBirth, "Date of birth")}T00:00:00+05:30`) : null;
  if (body.pan !== undefined) {
    out.pan = text(body.pan).toUpperCase();
    if (out.pan && !/^[A-Z]{5}\d{4}[A-Z]$/.test(out.pan)) throw new HttpError(400, "PAN is not valid (e.g. ABCDE1234F)");
  }
  if (body.aadhaar !== undefined || body.aadhaarLast4 !== undefined) {
    // Only the last 4 digits are stored (privacy).
    const digits = text(body.aadhaar ?? body.aadhaarLast4).replace(/\D/g, "");
    if (digits && digits.length !== 12 && digits.length !== 4) throw new HttpError(400, "Aadhaar must be 12 digits");
    out.aadhaarLast4 = digits.slice(-4);
  }
  if (body.emergencyContact) out.emergencyContact = { name: text(body.emergencyContact.name), mobile: cleanMobile(body.emergencyContact.mobile) };
  if (body.bank) out.bank = { accountName: text(body.bank.accountName), accountNumber: text(body.bank.accountNumber), ifsc: text(body.bank.ifsc).toUpperCase(), upi: text(body.bank.upi) };
  if (body.employmentType !== undefined) out.employmentType = ["permanent", "contract", "daily_wage", "intern"].includes(body.employmentType) ? body.employmentType : "permanent";
  if (body.weeklyOff !== undefined) {
    out.weeklyOff = Number(body.weeklyOff);
    if (!(out.weeklyOff >= 0 && out.weeklyOff <= 6)) throw new HttpError(400, "Choose the weekly off day");
  }
  return out;
}

async function checkUserLink(userId, employeeId = null) {
  if (!userId) return null;
  if (!isId(userId)) throw new HttpError(400, "Invalid login");
  const user = await UserModel.findOne({ _id: userId, deletedAt: null, $or: [{ isStaff: true }, { isSuperAdmin: true }] }).select("name");
  if (!user) throw new HttpError(400, "The chosen login is not an active staff account");
  const other = await EmployeeModel.findOne({ user: userId, _id: { $ne: employeeId } }).select("name");
  if (other) throw new HttpError(409, `That login already belongs to ${other.name}`);
  return user._id;
}

export function cleanSalary(raw = {}) {
  const payType = raw.payType === "daily" ? "daily" : "monthly";
  const out = { payType };
  for (const f of ["basic", "hra", "conveyance", "otherAllowance", "dailyRate", "overtimeRate", "professionalTax", "tds"]) {
    out[f] = round2(num(raw[f]));
    if (out[f] < 0) throw new HttpError(400, `${f} cannot be negative`);
  }
  out.pfApplicable = Boolean(raw.pfApplicable);
  out.esiApplicable = Boolean(raw.esiApplicable);
  if (payType === "monthly" && !(out.basic > 0)) throw new HttpError(400, "Enter the basic salary");
  if (payType === "daily" && !(out.dailyRate > 0)) throw new HttpError(400, "Enter the daily wage");
  if (payType === "daily") Object.assign(out, { basic: 0, hra: 0, conveyance: 0, otherAllowance: 0 });
  return out;
}

/** Monthly gross of a structure (daily wage: 26 working days). */
export const monthlyGross = (s) => (s ? round2(s.payType === "daily" ? s.dailyRate * 26 : s.basic + s.hra + s.conveyance + s.otherAllowance) : 0);

function describeSalary(s) {
  if (!s) return null;
  return s.payType === "daily"
    ? { Type: "Daily wage", "Per day": formatInr(s.dailyRate), "Overtime / hour": formatInr(s.overtimeRate), PF: s.pfApplicable ? "Yes" : "No", ESI: s.esiApplicable ? "Yes" : "No" }
    : {
      Basic: formatInr(s.basic), HRA: formatInr(s.hra), Conveyance: formatInr(s.conveyance), "Other allowance": formatInr(s.otherAllowance),
      "Monthly gross": formatInr(monthlyGross(s)), "Overtime / hour": formatInr(s.overtimeRate),
      PF: s.pfApplicable ? "Yes" : "No", ESI: s.esiApplicable ? "Yes" : "No", "Prof. tax": formatInr(s.professionalTax), TDS: formatInr(s.tds),
    };
}

/** Salary structures always go through "hr.salary_change" (also the first one of a new joiner). */
export async function requestSalaryRevision(request, employee, rawSalary, { effectiveFrom, reason = "" } = {}, session = null) {
  const actor = request.erpUser;
  if (employee.pendingRevision) throw new HttpError(409, "A salary change for this employee is already waiting for approval");
  const salary = cleanSalary(rawSalary);
  const effective = effectiveFrom ? checkDate(effectiveFrom, "Effective from") : ymd(employee.joiningDate);
  const gross = monthlyGross(salary);
  const check = await checkApproval("hr.salary_change", actor);
  const [rev] = await SalaryRevisionModel.create(
    [{
      employee: employee._id, effectiveFrom: new Date(`${effective}T00:00:00+05:30`), salary, monthlyGross: gross,
      previousGross: monthlyGross(employee.salary), reason: text(reason), createdBy: actor._id, createdByName: actor.name,
    }],
    { session }
  );
  if (check.needed) {
    const approval = await submitApproval({
      request, rule: check.rule, type: "hr.salary_change", entityType: "Employee", entityId: employee._id,
      title: `${employee.salary ? "Salary change" : "Salary for new employee"}: ${employee.name}`,
      summary: `${employee.code} · ${employee.designation || "-"} · ${formatInr(monthlyGross(employee.salary))} → ${formatInr(gross)} / month from ${effective}`,
      previousValue: describeSalary(employee.salary), proposedValue: { ...describeSalary(salary), "Effective from": effective },
      payload: { revisionId: rev._id }, amount: gross, reason: text(reason) || "Salary structure", branch: employee.branch, session,
    });
    rev.approval = approval._id;
    await rev.save({ session });
    employee.pendingRevision = rev._id;
    await employee.save({ session });
    return { revision: rev, applied: false };
  }
  await applyRevision(rev, session);
  return { revision: rev, applied: true };
}

async function applyRevision(rev, session) {
  rev.status = "approved";
  rev.approvedAt = new Date();
  await rev.save({ session });
  await EmployeeModel.updateOne({ _id: rev.employee }, { $set: { salary: rev.salary, pendingRevision: null } }, { session });
}

/** Salary in force for a month: latest approved revision effective on or before the month's last day. */
async function salaryForMonth(employeeId, month, session = null) {
  const end = new Date(`${monthDays(month).at(-1)}T23:59:59+05:30`);
  const rev = await SalaryRevisionModel.findOne({ employee: employeeId, status: "approved", effectiveFrom: { $lte: end } })
    .sort({ effectiveFrom: -1, approvedAt: -1 }).session(session).lean();
  return rev?.salary || null;
}

export async function createEmployee(request, body) {
  const actor = request.erpUser;
  const fields = employeeFields(body);
  if (!isId(body.branch)) throw new HttpError(400, "Choose the branch");
  assertBranchAccess(request, body.branch);
  if (!(await BranchModel.exists({ _id: body.branch }))) throw new HttpError(400, "Branch not found");
  const user = await checkUserLink(body.user);
  if (body.salary && !has(request, "hr.edit")) throw new HttpError(403, "Only HR can set salaries");

  return withTransaction(async (session) => {
    const [employee] = await EmployeeModel.create(
      [{ ...fields, branch: body.branch, user, code: `EMP${String(await nextSequence("employee", session)).padStart(5, "0")}`, createdBy: actor._id }],
      { session }
    );
    let salary = null;
    if (body.salary) salary = await requestSalaryRevision(request, employee, body.salary, { reason: "New joiner" }, session);
    return { employee, salary };
  });
}

export async function updateEmployee(request, id, body) {
  if (!isId(id)) throw new HttpError(400, "Invalid employee");
  const employee = await EmployeeModel.findById(id);
  if (!employee) throw new HttpError(404, "Employee not found");
  assertBranchAccess(request, employee.branch);
  const fields = employeeFields(body, true);
  if (body.branch !== undefined && String(body.branch) !== String(employee.branch)) {
    assertBranchAccess(request, body.branch);
    fields.branch = body.branch;
  }
  if (body.user !== undefined) fields.user = await checkUserLink(body.user || null, employee._id);
  if (body.status !== undefined) {
    if (!["active", "on_notice", "resigned", "terminated"].includes(body.status)) throw new HttpError(400, "Unknown status");
    fields.status = body.status;
    if (["resigned", "terminated"].includes(body.status)) {
      fields.exitDate = new Date(`${checkDate(body.exitDate, "Last working day")}T00:00:00+05:30`);
      fields.exitReason = text(body.exitReason);
    } else {
      fields.exitDate = null;
      fields.exitReason = "";
    }
  }
  const before = employee.toObject();
  Object.assign(employee, fields);
  await employee.save();
  return { employee, before, fields };
}

// ═════════════════════════════ ATTENDANCE ═════════════════════════════

/**
 * Daily register. body: { date, branch, entries: [{ employee, status ("" = clear), leaveType, checkIn, checkOut, overtimeHours, note }] }
 */
export async function markAttendance(request, body) {
  const actor = request.erpUser;
  const date = checkDate(body.date);
  if (date > ymd()) throw new HttpError(400, "Attendance cannot be marked for a future date");
  if (!isId(body.branch)) throw new HttpError(400, "Choose the branch");
  assertBranchAccess(request, body.branch);
  const entries = Array.isArray(body.entries) ? body.entries : [];
  if (!entries.length) throw new HttpError(400, "Nothing to save");
  const settings = await getHrSettings();
  let saved = 0;

  await withTransaction(async (session) => {
    for (const e of entries) {
      if (!isId(e.employee)) throw new HttpError(400, "Invalid employee");
      const emp = await EmployeeModel.findById(e.employee).session(session).lean();
      if (!emp || String(emp.branch) !== String(body.branch)) throw new HttpError(400, "An employee is not in this branch");
      if (!employedOn(emp, date)) throw new HttpError(400, `${emp.name} was not employed on ${date}`);
      await assertNotLocked(emp._id, date, session);
      if (!e.status) {
        await AttendanceModel.deleteOne({ employee: emp._id, date, source: { $ne: "leave" } }).session(session);
        continue;
      }
      if (!ATTENDANCE_STATUS.includes(e.status)) throw new HttpError(400, `Unknown attendance status ${e.status}`);
      if (e.status === "leave" && !LEAVE_TYPES[e.leaveType]) throw new HttpError(400, `${emp.name}: choose the leave type`);
      for (const t of ["checkIn", "checkOut"]) if (e[t] && !TIME_RE.test(e[t])) throw new HttpError(400, `${emp.name}: ${t} must be HH:MM`);
      const ot = round2(num(e.overtimeHours));
      if (ot < 0 || ot > 16) throw new HttpError(400, `${emp.name}: overtime must be 0-16 hours`);
      await AttendanceModel.updateOne(
        { employee: emp._id, date },
        {
          $set: {
            branch: emp.branch, status: e.status, leaveType: ["leave", "half_day"].includes(e.status) ? text(e.leaveType) : "",
            checkIn: text(e.checkIn), checkOut: text(e.checkOut), late: Boolean(e.checkIn && minutes(e.checkIn) > minutes(settings.shiftStart)),
            overtimeHours: ot, note: text(e.note), source: "register", leaveRequest: null, markedBy: actor._id, markedByName: actor.name,
          },
        },
        { upsert: true, session }
      );
      saved += 1;
    }
  });
  return saved;
}

/** One day's register for a branch: every employee with their mark (or what the day is by default). */
export async function dayRegister(request, date, branch) {
  checkDate(date);
  if (!isId(branch)) throw new HttpError(400, "Choose the branch");
  assertBranchAccess(request, branch);
  const [employees, marks, holidays] = await Promise.all([
    EmployeeModel.find({ branch }).sort({ name: 1 }).lean(),
    AttendanceModel.find({ branch, date }).lean(),
    holidaySet(branch, date, date),
  ]);
  const byEmp = new Map(marks.map((m) => [String(m.employee), m]));
  return {
    date, holiday: holidays.get(date) || null,
    rows: employees.filter((e) => employedOn(e, date)).map((e) => ({
      employee: { _id: e._id, code: e.code, name: e.name, designation: e.designation, weeklyOff: e.weeklyOff },
      mark: byEmp.get(String(e._id)) || null,
      default: holidays.has(date) ? "holiday" : weekday(date) === e.weeklyOff ? "week_off" : "unmarked",
    })),
  };
}

/** Month grid: employee × day codes, plus totals. */
export async function monthGrid(request, month, branch) {
  if (!MONTH_RE.test(month || "")) throw new HttpError(400, "Choose a month (YYYY-MM)");
  if (!isId(branch)) throw new HttpError(400, "Choose the branch");
  assertBranchAccess(request, branch);
  const days = monthDays(month);
  const [employees, marks, holidays] = await Promise.all([
    EmployeeModel.find({ branch }).sort({ name: 1 }).lean(),
    AttendanceModel.find({ branch, date: { $gte: days[0], $lte: days.at(-1) } }).lean(),
    holidaySet(branch, days[0], days.at(-1)),
  ]);
  const map = new Map(marks.map((m) => [`${m.employee}|${m.date}`, m]));
  const today = ymd();
  const rows = employees
    .filter((e) => days.some((d) => employedOn(e, d)))
    .map((e) => {
      const totals = { present: 0, absent: 0, half_day: 0, leave: 0, holiday: 0, week_off: 0, late: 0, overtime: 0 };
      const cells = days.map((d) => {
        if (!employedOn(e, d)) return "";
        const m = map.get(`${e._id}|${d}`);
        let code;
        if (m) {
          code = m.status;
          if (m.late) totals.late += 1;
          totals.overtime += m.overtimeHours || 0;
        } else if (holidays.has(d)) code = "holiday";
        else if (weekday(d) === e.weeklyOff) code = "week_off";
        else code = d <= today ? "unmarked" : "";
        if (totals[code] !== undefined) totals[code] += 1;
        return code;
      });
      return { employee: { _id: e._id, code: e.code, name: e.name }, cells, totals };
    });
  return { month, days, holidays: Object.fromEntries(holidays), rows };
}

export async function myEmployee(request, required = true) {
  const emp = await EmployeeModel.findOne({ user: request.erpUser._id });
  if (!emp && required) throw new HttpError(404, "Your login is not linked to an employee record. Ask HR to link it.");
  return emp;
}

export async function selfCheck(request, kind) {
  const emp = await myEmployee(request);
  if (!["active", "on_notice"].includes(emp.status)) throw new HttpError(409, "Your employee record is not active");
  const date = ymd();
  const now = hhmm();
  const settings = await getHrSettings();
  await assertNotLocked(emp._id, date);
  const existing = await AttendanceModel.findOne({ employee: emp._id, date });
  if (kind === "in") {
    if (existing?.checkIn) throw new HttpError(409, `You already checked in at ${existing.checkIn}`);
    if (existing && ["leave", "holiday", "week_off"].includes(existing.status) && existing.source === "leave") throw new HttpError(409, "You are on approved leave today");
    const late = minutes(now) > minutes(settings.shiftStart);
    const doc = await AttendanceModel.findOneAndUpdate(
      { employee: emp._id, date },
      { $set: { branch: emp.branch, status: "present", checkIn: now, late, source: "self", markedBy: request.erpUser._id, markedByName: request.erpUser.name } },
      { upsert: true, new: true }
    );
    return { attendance: doc, message: late ? `Checked in at ${now} (after ${settings.shiftStart}: marked late)` : `Checked in at ${now}` };
  }
  if (!existing?.checkIn) throw new HttpError(409, "Check in first");
  if (existing.checkOut) throw new HttpError(409, `You already checked out at ${existing.checkOut}`);
  const worked = (minutes(now) - minutes(existing.checkIn)) / 60;
  const overtime = Math.max(0, Math.floor((worked - settings.workHours) * 2) / 2); // half-hour steps
  existing.checkOut = now;
  existing.overtimeHours = overtime;
  await existing.save();
  return { attendance: existing, message: `Checked out at ${now} · ${worked.toFixed(1)} h${overtime ? ` · overtime ${overtime} h` : ""}` };
}

// ═════════════════════════════ HOLIDAYS ═════════════════════════════

export async function addHoliday(request, body) {
  const date = checkDate(body.date);
  const name = text(body.name);
  if (!name) throw new HttpError(400, "Name the holiday");
  if (isId(body.branch)) assertBranchAccess(request, body.branch);
  return HolidayModel.create({ date, name, branch: isId(body.branch) ? body.branch : null, createdBy: request.erpUser._id });
}

// ═════════════════════════════ LEAVE ═════════════════════════════

async function workingDates(emp, from, to) {
  const holidays = await holidaySet(emp.branch, from, to);
  return datesBetween(from, to).filter((d) => employedOn(emp, d) && !holidays.has(d) && weekday(d) !== emp.weeklyOff);
}

export async function leaveBalance(employeeId, year = ymd().slice(0, 4)) {
  const settings = await getHrSettings();
  const rows = await LeaveRequestModel.aggregate([
    { $match: { employee: new mongoose.Types.ObjectId(String(employeeId)), status: "approved", from: { $gte: `${year}-01-01`, $lte: `${year}-12-31` } } },
    { $group: { _id: "$type", days: { $sum: "$days" } } },
  ]);
  const used = Object.fromEntries(rows.map((r) => [r._id, r.days]));
  return Object.fromEntries(Object.keys(LEAVE_TYPES).map((t) => [t, {
    quota: t === "unpaid" ? null : settings.leaveQuota?.[t] ?? 0,
    used: used[t] || 0,
    left: t === "unpaid" ? null : round2((settings.leaveQuota?.[t] ?? 0) - (used[t] || 0)),
  }]));
}

/** body: { employee (HR applying for someone), type, from, to, halfDay, reason } */
export async function applyLeave(request, body) {
  const actor = request.erpUser;
  let emp;
  if (isId(body.employee)) {
    emp = await EmployeeModel.findById(body.employee);
    if (!emp) throw new HttpError(404, "Employee not found");
    const self = String(emp.user || "") === String(actor._id);
    if (!self) {
      if (!has(request, "hr.create")) throw new HttpError(403, "You can only apply for your own leave");
      assertBranchAccess(request, emp.branch);
    }
  } else emp = await myEmployee(request);

  if (!LEAVE_TYPES[body.type]) throw new HttpError(400, "Choose the leave type");
  const from = checkDate(body.from, "From date");
  const to = checkDate(body.to || body.from, "To date");
  if (to < from) throw new HttpError(400, "The end date is before the start date");
  if (datesBetween(from, to).length > 60) throw new HttpError(400, "A leave request can be at most 60 days");
  const halfDay = Boolean(body.halfDay);
  if (halfDay && from !== to) throw new HttpError(400, "Half-day leave is for one date only");
  const reason = text(body.reason);
  if (!reason) throw new HttpError(400, "Give a reason");

  const dates = await workingDates(emp, from, to);
  if (!dates.length) throw new HttpError(400, "Those dates are all week offs or holidays");
  const days = halfDay ? 0.5 : dates.length;
  const overlap = await LeaveRequestModel.findOne({ employee: emp._id, status: { $in: ["pending", "approved"] }, from: { $lte: to }, to: { $gte: from } });
  if (overlap) throw new HttpError(409, `This overlaps leave ${overlap.number} (${overlap.from} to ${overlap.to})`);
  if (PAID_LEAVE.includes(body.type)) {
    const bal = (await leaveBalance(emp._id, from.slice(0, 4)))[body.type];
    if (days > bal.left + 1e-9) throw new HttpError(409, `Only ${bal.left} day(s) of ${LEAVE_TYPES[body.type].toLowerCase()} left this year. Apply as unpaid leave for the rest.`);
  }
  return withTransaction(async (session) => {
    const [leave] = await LeaveRequestModel.create(
      [{
        number: await nextFyNumber("LV", session), employee: emp._id, employeeName: emp.name, branch: emp.branch,
        type: body.type, from, to, halfDay, days, dates, reason, appliedBy: actor._id, appliedByName: actor.name,
      }],
      { session }
    );
    const deciders = await usersWithPermission("hr.approve", { branch: emp.branch, exclude: [actor._id, emp.user] });
    await notify(deciders, {
      type: "leave.request", severity: "warning", title: `Leave request: ${emp.name}`,
      body: `${LEAVE_TYPES[leave.type]} · ${from}${to !== from ? ` to ${to}` : ""} (${days} day(s)) · ${reason}`, link: "/hr/leaves",
    }, { session });
    return leave;
  });
}

export async function decideLeave(request, id, { action, note = "" }) {
  const actor = request.erpUser;
  if (!["approve", "reject"].includes(action)) throw new HttpError(400, "Approve or reject");
  return withTransaction(async (session) => {
    const leave = await LeaveRequestModel.findById(id).session(session);
    if (!leave) throw new HttpError(404, "Leave request not found");
    assertBranchAccess(request, leave.branch);
    if (leave.status !== "pending") throw new HttpError(409, `This request is already ${leave.status}`);
    const emp = await EmployeeModel.findById(leave.employee).session(session);
    if (String(emp.user || "") === String(actor._id) && !actor.isSuperAdmin) throw new HttpError(403, "You cannot approve your own leave");
    if (action === "approve") {
      for (const date of leave.dates) {
        await assertNotLocked(emp._id, date, session);
        await AttendanceModel.updateOne(
          { employee: emp._id, date },
          {
            $set: {
              branch: emp.branch, status: leave.halfDay ? "half_day" : "leave", leaveType: leave.type, leaveRequest: leave._id,
              checkIn: "", checkOut: "", late: false, overtimeHours: 0, note: `${leave.number}: ${leave.reason}`, source: "leave",
              markedBy: actor._id, markedByName: actor.name,
            },
          },
          { upsert: true, session }
        );
      }
    }
    leave.status = action === "approve" ? "approved" : "rejected";
    leave.decidedBy = actor._id;
    leave.decidedByName = actor.name;
    leave.decisionNote = text(note);
    leave.decidedAt = new Date();
    await leave.save({ session });
    if (emp.user) {
      await notify(emp.user, {
        type: "leave.decided", severity: leave.status === "approved" ? "success" : "danger",
        title: `Your leave was ${leave.status}`, body: `${LEAVE_TYPES[leave.type]} ${leave.from}${leave.to !== leave.from ? ` to ${leave.to}` : ""}${leave.decisionNote ? ` · ${leave.decisionNote}` : ""}`, link: "/my-hr",
      }, { session });
    }
    return leave;
  });
}

export async function cancelLeave(request, id) {
  const actor = request.erpUser;
  return withTransaction(async (session) => {
    const leave = await LeaveRequestModel.findById(id).session(session);
    if (!leave) throw new HttpError(404, "Leave request not found");
    const own = String(leave.appliedBy) === String(actor._id);
    if (leave.status === "pending") {
      if (!own && !has(request, "hr.approve")) throw new HttpError(403, "Only the applicant or HR can withdraw this request");
    } else if (leave.status === "approved") {
      if (!has(request, "hr.approve")) throw new HttpError(403, "Only HR can cancel approved leave");
      for (const date of leave.dates) await assertNotLocked(leave.employee, date, session);
      await AttendanceModel.deleteMany({ leaveRequest: leave._id }).session(session);
    } else throw new HttpError(409, `This request is already ${leave.status}`);
    leave.status = "cancelled";
    await leave.save({ session });
    return leave;
  });
}

// ═════════════════════════════ ADVANCES ═════════════════════════════

export async function requestAdvance(request, body) {
  const actor = request.erpUser;
  if (!isId(body.employee)) throw new HttpError(400, "Choose the employee");
  const emp = await EmployeeModel.findById(body.employee);
  if (!emp || !["active", "on_notice"].includes(emp.status)) throw new HttpError(400, "Choose an active employee");
  assertBranchAccess(request, emp.branch);
  const amount = round2(num(body.amount));
  const monthlyRecovery = round2(num(body.monthlyRecovery, amount));
  if (!(amount > 0)) throw new HttpError(400, "Enter the advance amount");
  if (!(monthlyRecovery > 0) || monthlyRecovery > amount) throw new HttpError(400, "Monthly recovery must be between ₹1 and the advance amount");
  const reason = text(body.reason);
  if (!reason) throw new HttpError(400, "Give a reason");
  return withTransaction(async (session) => {
    const [adv] = await SalaryAdvanceModel.create(
      [{ number: await nextFyNumber("ADV", session), employee: emp._id, employeeName: emp.name, branch: emp.branch, amount, monthlyRecovery, reason, createdBy: actor._id, createdByName: actor.name }],
      { session }
    );
    return adv;
  });
}

const empParty = (emp) => ({ type: "Employee", id: emp._id || emp.employee, name: emp.name || emp.employeeName });
const acctLine = (a, debit, credit, party = null) => ({
  account: a._id, accountCode: a.code, accountName: a.name, debit: round2(debit), credit: round2(credit),
  ...(party ? { party } : {}),
});

export async function payAdvance(request, id, body) {
  const actor = request.erpUser;
  const from = await loadMoneyAccount(body.account, "account to pay from");
  return withTransaction(async (session) => {
    const adv = await SalaryAdvanceModel.findById(id).session(session);
    if (!adv) throw new HttpError(404, "Advance not found");
    assertBranchAccess(request, adv.branch);
    if (adv.status !== "requested") throw new HttpError(409, `This advance is already ${adv.status}`);
    await assertCashAvailable(from, adv.amount, session);
    const acc = await systemAccounts();
    await postJournal({
      date: new Date(), kind: "advance", branch: adv.branch, narration: `Salary advance ${adv.number} to ${adv.employeeName}: ${adv.reason}`,
      lines: [acctLine(acc.EMP_ADVANCE, adv.amount, 0, empParty(adv)), acctLine(from, 0, adv.amount)],
      ref: { type: "SalaryAdvance", id: adv._id, number: adv.number }, source: { type: "SalaryAdvance", id: adv._id }, actor, session,
    });
    Object.assign(adv, { status: "active", paidFrom: from._id, paidAt: new Date(), paidByName: actor.name, reference: text(body.reference) });
    await adv.save({ session });
    return adv;
  });
}

// ═════════════════════════════ PAYROLL ═════════════════════════════

const PAY_FIELDS = ["basic", "hra", "conveyance", "otherAllowance", "wages", "overtime", "commission", "bonus"];
const DED_FIELDS = ["pfEmployee", "esiEmployee", "professionalTax", "tds", "advanceRecovery", "otherDeduction"];

async function commissionFor(userId, month) {
  if (!userId) return 0;
  const days = monthDays(month);
  const [row] = await SalesInvoiceModel.aggregate([
    {
      $match: {
        salesperson: new mongoose.Types.ObjectId(String(userId)), status: { $in: ["unpaid", "partially_paid", "paid"] },
        invoiceDate: { $gte: new Date(`${days[0]}T00:00:00+05:30`), $lte: new Date(`${days.at(-1)}T23:59:59.999+05:30`) },
      },
    },
    { $group: { _id: null, total: { $sum: "$commissionAmount" } } },
  ]);
  return round2(row?.total || 0);
}

async function advanceDue(employeeId, session = null) {
  const list = await SalaryAdvanceModel.find({ employee: employeeId, status: "active" }).sort({ paidAt: 1 }).session(session);
  return { list, due: round2(list.reduce((s, a) => s + Math.min(a.monthlyRecovery, a.amount - a.recovered), 0)) };
}

/**
 * One employee's pay for a month.
 * Paid days (monthly staff) = present + half days/2 + paid leave + holidays + week offs (+ unmarked days if "mark only exceptions").
 * Daily wage = days actually worked × daily rate.
 */
async function computeLine(emp, salary, month, settings, holidays, adj = {}) {
  const days = monthDays(month);
  const marks = await AttendanceModel.find({ employee: emp._id, date: { $gte: days[0], $lte: days.at(-1) } }).lean();
  const att = new Map(marks.map((m) => [m.date, m]));
  const c = { employedDays: 0, presentDays: 0, halfDays: 0, paidLeave: 0, unpaidLeave: 0, absentDays: 0, holidays: 0, weekOffs: 0, unmarked: 0, overtimeHours: 0 };
  for (const d of days) {
    if (!employedOn(emp, d)) continue;
    c.employedDays += 1;
    const m = att.get(d);
    if (m) {
      c.overtimeHours += m.overtimeHours || 0;
      if (m.status === "present") c.presentDays += 1;
      else if (m.status === "half_day") {
        c.presentDays += 0.5;
        if (PAID_LEAVE.includes(m.leaveType)) c.paidLeave += 0.5;
        else c.halfDays += 1;
      } else if (m.status === "absent") c.absentDays += 1;
      else if (m.status === "leave") {
        if (PAID_LEAVE.includes(m.leaveType)) c.paidLeave += 1;
        else c.unpaidLeave += 1;
      } else if (m.status === "holiday") c.holidays += 1;
      else if (m.status === "week_off") c.weekOffs += 1;
    } else if (holidays.has(d)) c.holidays += 1;
    else if (weekday(d) === emp.weeklyOff) c.weekOffs += 1;
    else if (settings.unmarkedAsPresent) c.unmarked += 1;
    else c.absentDays += 1;
  }
  const daily = salary.payType === "daily";
  const worked = c.presentDays + c.unmarked;
  const paidDays = daily ? worked : c.presentDays + c.unmarked + c.paidLeave + c.holidays + c.weekOffs;
  const factor = days.length ? paidDays / days.length : 0;

  const line = {
    employee: emp._id, code: emp.code, name: emp.name, designation: emp.designation, payType: salary.payType,
    daysInMonth: days.length, ...c, overtimeHours: round2(c.overtimeHours), paidDays: round2(paidDays),
    basic: daily ? 0 : round2(salary.basic * factor), hra: daily ? 0 : round2(salary.hra * factor),
    conveyance: daily ? 0 : round2(salary.conveyance * factor), otherAllowance: daily ? 0 : round2(salary.otherAllowance * factor),
    wages: daily ? round2(salary.dailyRate * paidDays) : 0,
    overtime: round2(c.overtimeHours * (salary.overtimeRate || 0)),
    commission: await commissionFor(emp.user, month),
    bonus: round2(num(adj.bonus)),
    otherDeduction: round2(num(adj.otherDeduction)),
    adjustmentNote: text(adj.adjustmentNote),
    bank: { accountName: emp.bank?.accountName || "", accountNumber: emp.bank?.accountNumber || "", ifsc: emp.bank?.ifsc || "", upi: emp.bank?.upi || "" },
  };
  line.gross = round2(PAY_FIELDS.reduce((s, f) => s + line[f], 0));

  // Statutory deductions
  const pfBase = Math.min(daily ? line.wages : line.basic, settings.pf.wageCeiling);
  line.pfEmployee = salary.pfApplicable ? Math.round((pfBase * settings.pf.rate) / 100) : 0;
  line.pfEmployer = line.pfEmployee;
  const esiWages = round2(line.gross - line.bonus);
  const esiCovered = salary.esiApplicable && monthlyGross(salary) <= settings.esi.grossCeiling;
  line.esiEmployee = esiCovered ? Math.ceil((esiWages * settings.esi.employeeRate) / 100) : 0;
  line.esiEmployer = esiCovered ? Math.ceil((esiWages * settings.esi.employerRate) / 100) : 0;
  line.professionalTax = paidDays > 0 ? salary.professionalTax || 0 : 0;
  line.tds = paidDays > 0 ? salary.tds || 0 : 0;

  // Advance recovery never makes the pay negative
  const room = Math.max(0, line.gross - line.pfEmployee - line.esiEmployee - line.professionalTax - line.tds - line.otherDeduction);
  line.advanceRecovery = round2(Math.min((await advanceDue(emp._id)).due, room));
  line.totalDeductions = round2(DED_FIELDS.reduce((s, f) => s + line[f], 0));
  line.net = round2(line.gross - line.totalDeductions);

  const warnings = [];
  if (line.net < 0) warnings.push("Deductions are more than the pay: reduce the other deduction");
  if (c.unmarked) warnings.push(`${c.unmarked} day(s) not marked: counted as present`);
  if (c.employedDays < days.length) warnings.push(`Employed ${c.employedDays} of ${days.length} days (joined or left this month)`);
  if (!line.bank.accountNumber && !line.bank.upi) warnings.push("No bank account / UPI: pay in cash");
  line.warnings = warnings;
  return line;
}

function payrollTotals(lines) {
  const sum = (f) => round2(lines.reduce((s, l) => s + (l[f] || 0), 0));
  const t = { employees: lines.length, gross: sum("gross"), deductions: sum("totalDeductions"), net: sum("net"), pfEmployer: sum("pfEmployer"), esiEmployer: sum("esiEmployer") };
  t.cost = round2(t.gross + t.pfEmployer + t.esiEmployer);
  return t;
}

async function buildLines(run) {
  const settings = await getHrSettings();
  const days = monthDays(run.month);
  const holidays = await holidaySet(run.branch, days[0], days.at(-1));
  const employees = await EmployeeModel.find({
    branch: run.branch, joiningDate: { $lte: new Date(`${days.at(-1)}T23:59:59+05:30`) },
    $or: [{ exitDate: null }, { exitDate: { $gte: new Date(`${days[0]}T00:00:00+05:30`) } }],
  }).sort({ name: 1 }).lean();
  const previous = new Map((run.lines || []).map((l) => [String(l.employee), l]));
  const lines = [];
  const skipped = [];
  for (const emp of employees) {
    const salary = await salaryForMonth(emp._id, run.month);
    if (!salary) {
      skipped.push(`${emp.name}: no approved salary${emp.pendingRevision ? " (waiting for approval)" : ""}`);
      continue;
    }
    lines.push(await computeLine(emp, salary, run.month, settings, holidays, previous.get(String(emp._id)) || {}));
  }
  return { lines, skipped };
}

/** body: { branch, month: "2026-11" } */
export async function createPayroll(request, body) {
  const actor = request.erpUser;
  if (!MONTH_RE.test(body.month || "")) throw new HttpError(400, "Choose the month");
  if (monthDays(body.month).at(-1) > ymd()) throw new HttpError(400, `Payroll for ${body.month} can be run from its last day`);
  if (!isId(body.branch)) throw new HttpError(400, "Choose the branch");
  assertBranchAccess(request, body.branch);
  const existing = await PayrollRunModel.findOne({ branch: body.branch, month: body.month, status: { $nin: ["cancelled", "rejected"] } });
  if (existing) throw new HttpError(409, `${existing.number} already exists for this branch and month`);
  const draft = { branch: body.branch, month: body.month, lines: [] };
  const { lines, skipped } = await buildLines(draft);
  if (!lines.length) throw new HttpError(400, `No employee with an approved salary in this branch for ${body.month}${skipped.length ? `: ${skipped.join("; ")}` : ""}`);
  const run = await withTransaction(async (session) => {
    const [doc] = await PayrollRunModel.create(
      [{
        number: await nextDocNumber("PAY", session), branch: body.branch, month: body.month, lines, totals: payrollTotals(lines),
        calculatedAt: new Date(), notes: text(body.notes), createdBy: actor._id, createdByName: actor.name,
      }],
      { session }
    );
    return doc;
  });
  return { run, skipped };
}

async function loadEditableRun(request, id) {
  if (!isId(id)) throw new HttpError(400, "Invalid payroll");
  const run = await PayrollRunModel.findById(id);
  if (!run) throw new HttpError(404, "Payroll not found");
  assertBranchAccess(request, run.branch);
  if (!["draft", "changes_requested"].includes(run.status)) throw new HttpError(409, `This payroll is ${run.status.replace("_", " ")} and cannot be changed`);
  return run;
}

/** Recalculate from the latest attendance, keeping bonus / other deductions typed in. */
export async function recalculatePayroll(request, id) {
  const run = await loadEditableRun(request, id);
  const { lines, skipped } = await buildLines(run);
  run.lines = lines;
  run.totals = payrollTotals(lines);
  run.calculatedAt = new Date();
  await run.save();
  return { run, skipped };
}

/** body: { bonus, otherDeduction, adjustmentNote } */
export async function adjustPayrollLine(request, id, lineId, body) {
  const run = await loadEditableRun(request, id);
  const line = run.lines.id(lineId);
  if (!line) throw new HttpError(404, "Employee line not found");
  const bonus = round2(num(body.bonus, line.bonus));
  const otherDeduction = round2(num(body.otherDeduction, line.otherDeduction));
  if (bonus < 0 || otherDeduction < 0) throw new HttpError(400, "Amounts cannot be negative");
  if ((bonus || otherDeduction) && !text(body.adjustmentNote ?? line.adjustmentNote)) throw new HttpError(400, "Explain the bonus / deduction");
  const emp = await EmployeeModel.findById(line.employee).lean();
  const salary = await salaryForMonth(emp._id, run.month);
  const days = monthDays(run.month);
  const fresh = await computeLine(emp, salary, run.month, await getHrSettings(), await holidaySet(run.branch, days[0], days.at(-1)), {
    bonus, otherDeduction, adjustmentNote: body.adjustmentNote ?? line.adjustmentNote,
  });
  if (fresh.net < 0) throw new HttpError(400, "That deduction is more than the pay");
  Object.assign(line, fresh);
  run.totals = payrollTotals(run.lines);
  await run.save();
  return run;
}

function describeRun(run, branchName) {
  const value = { Branch: branchName, Month: run.month, Employees: String(run.totals.employees) };
  for (const l of run.lines.slice(0, 25)) value[`${l.code} ${l.name}`] = `${l.paidDays}/${l.daysInMonth} days · gross ${formatInr(l.gross)} · net ${formatInr(l.net)}${l.bonus ? ` · bonus ${formatInr(l.bonus)}` : ""}${l.otherDeduction ? ` · deduction ${formatInr(l.otherDeduction)}` : ""}`;
  Object.assign(value, { Gross: formatInr(run.totals.gross), Deductions: formatInr(run.totals.deductions), "Net pay": formatInr(run.totals.net), "Employer PF + ESI": formatInr(run.totals.pfEmployer + run.totals.esiEmployer), "Total cost": formatInr(run.totals.cost) });
  return value;
}

/** Sends the payroll for "hr.payroll" approval (or posts it straight away if no approval is needed). */
export async function submitPayroll(request, id) {
  const run = await loadEditableRun(request, id);
  if (run.lines.some((l) => l.net < 0)) throw new HttpError(400, "Some employees have negative pay. Fix the deductions first.");
  const branch = await BranchModel.findById(run.branch).select("name").lean();
  const check = await checkApproval("hr.payroll", request.erpUser);
  return withTransaction(async (session) => {
    const doc = await PayrollRunModel.findById(run._id).session(session);
    if (!check.needed) {
      await postPayroll({ run: doc, actor: request.erpUser, session });
      return doc;
    }
    const common = {
      request, rule: check.rule, type: "hr.payroll", title: `Payroll ${doc.month} · ${branch?.name}`,
      summary: `${doc.number} · ${doc.totals.employees} employee(s) · net ${formatInr(doc.totals.net)}`,
      previousValue: null, proposedValue: describeRun(doc, branch?.name), payload: { payrollId: doc._id }, session,
    };
    if (doc.approval && doc.status === "changes_requested") {
      await resubmitApproval({ ...common, approvalId: doc.approval, amount: doc.totals.net, comment: "Payroll corrected" });
    } else {
      const approval = await submitApproval({ ...common, entityType: "PayrollRun", entityId: doc._id, amount: doc.totals.net, reason: `Salaries for ${doc.month}`, branch: doc.branch });
      doc.approval = approval._id;
    }
    doc.status = "pending_approval";
    await doc.save({ session });
    return doc;
  });
}

/** Books the payroll (dated the month's last day) and recovers advances. */
export async function postPayroll({ run, actor, approver = null, session }) {
  const acc = await systemAccounts();
  const t = run.lines.reduce((s, l) => {
    for (const f of ["gross", "commission", "pfEmployee", "pfEmployer", "esiEmployee", "esiEmployer", "professionalTax", "tds", "otherDeduction"]) s[f] = (s[f] || 0) + (l[f] || 0);
    return s;
  }, {});
  const lines = [
    acctLine(acc.SALARIES, t.gross - t.commission, 0),
    acctLine(acc.COMMISSION, t.commission, 0),
    acctLine(acc.EMPLOYER_CONTRIB, t.pfEmployer + t.esiEmployer, 0),
    acctLine(acc.PF_PAYABLE, 0, t.pfEmployee + t.pfEmployer),
    acctLine(acc.ESI_PAYABLE, 0, t.esiEmployee + t.esiEmployer),
    acctLine(acc.PT_PAYABLE, 0, t.professionalTax),
    acctLine(acc.TDS_PAYABLE, 0, t.tds),
    acctLine(acc.OTHER_INCOME, 0, t.otherDeduction),
  ];
  for (const l of run.lines) {
    const party = { type: "Employee", id: l.employee, name: l.name };
    if (l.advanceRecovery > 0) {
      // allocate to the oldest open advances
      let left = l.advanceRecovery;
      const { list } = await advanceDue(l.employee, session);
      for (const adv of list) {
        if (!(left > 0.004)) break;
        const take = round2(Math.min(left, adv.monthlyRecovery, adv.amount - adv.recovered));
        if (!(take > 0)) continue;
        adv.recovered = round2(adv.recovered + take);
        adv.recoveries.push({ payroll: run._id, month: run.month, amount: take });
        if (adv.recovered >= adv.amount - 0.004) adv.status = "recovered";
        await adv.save({ session });
        left = round2(left - take);
      }
      if (left > 0.004) throw new HttpError(409, `${l.name}'s advances changed since the payroll was calculated. Recalculate.`);
      lines.push(acctLine(acc.EMP_ADVANCE, 0, l.advanceRecovery, party));
    }
    lines.push(acctLine(acc.SALARY_PAYABLE, 0, l.net, party));
  }
  const days = monthDays(run.month);
  await postJournal({
    date: new Date(`${days.at(-1)}T18:00:00+05:30`), kind: "payroll", branch: run.branch,
    narration: `Payroll ${run.month} (${run.number}): ${run.lines.length} employee(s)`, lines,
    ref: { type: "PayrollRun", id: run._id, number: run.number }, source: { type: "PayrollRun", id: run._id },
    actor: approver || actor, session, ignoreLock: Boolean(approver),
  });
  for (const l of run.lines) if (!(l.net > 0)) l.paid = true;
  run.status = run.lines.every((l) => l.paid) ? "paid" : "approved";
  run.postedAt = new Date();
  await run.save({ session });
  // Payslips are ready: tell every employee who has an ERP login
  const staff = await EmployeeModel.find({ _id: { $in: run.lines.map((l) => l.employee) }, user: { $ne: null } }).select("user").session(session).lean();
  await notify(staff.map((e) => e.user), { type: "payslip", severity: "success", title: `Payslip for ${run.month} is ready`, body: "Open My HR to view or print it.", link: "/my-hr" }, { session });
}

/** body: { employees: [employeeId] (empty = everyone unpaid), account, reference } */
export async function payPayroll(request, id, body) {
  const actor = request.erpUser;
  const from = await loadMoneyAccount(body.account, "account to pay from");
  const only = Array.isArray(body.employees) && body.employees.length ? new Set(body.employees.map(String)) : null;
  return withTransaction(async (session) => {
    const run = await PayrollRunModel.findById(id).session(session);
    if (!run) throw new HttpError(404, "Payroll not found");
    assertBranchAccess(request, run.branch);
    if (run.status !== "approved") throw new HttpError(409, run.status === "paid" ? "Everyone is already paid" : "The payroll must be approved first");
    const toPay = run.lines.filter((l) => !l.paid && l.net > 0 && (!only || only.has(String(l.employee))));
    if (!toPay.length) throw new HttpError(400, "Nobody selected is waiting for pay");
    const total = round2(toPay.reduce((s, l) => s + l.net, 0));
    await assertCashAvailable(from, total, session);
    const acc = await systemAccounts();
    const journal = await postJournal({
      date: new Date(), kind: "salary_payment", branch: run.branch,
      narration: `Salaries ${run.month} paid to ${toPay.length} employee(s) from ${from.name}${text(body.reference) ? ` (${text(body.reference)})` : ""}`,
      lines: [...toPay.map((l) => acctLine(acc.SALARY_PAYABLE, l.net, 0, { type: "Employee", id: l.employee, name: l.name })), acctLine(from, 0, total)],
      ref: { type: "PayrollRun", id: run._id, number: run.number }, actor, session,
    });
    for (const l of toPay) Object.assign(l, { paid: true, paidAt: new Date(), paidFrom: from.name, paymentReference: text(body.reference) || journal.number });
    if (run.lines.every((l) => l.paid)) run.status = "paid";
    await run.save({ session });
    return { run, total, count: toPay.length };
  });
}

export async function cancelPayroll(request, id, reason) {
  if (!text(reason)) throw new HttpError(400, "Give a reason");
  const run = await PayrollRunModel.findById(id);
  if (!run) throw new HttpError(404, "Payroll not found");
  assertBranchAccess(request, run.branch);
  if (["pending_approval", "changes_requested"].includes(run.status) && run.approval) {
    await cancelApproval(request, run.approval, reason);
    return PayrollRunModel.findById(id);
  }
  if (run.status !== "draft") throw new HttpError(409, "An approved payroll is final. Correct it in next month's payroll (bonus / deduction).");
  run.status = "cancelled";
  run.cancelledReason = text(reason);
  await run.save();
  return run;
}

// ═════════════════════════════ STATUTORY DUES ═════════════════════════════

const DUES = { pf: ["PF_PAYABLE", "PF"], esi: ["ESI_PAYABLE", "ESI"], pt: ["PT_PAYABLE", "Professional tax"], tds: ["TDS_PAYABLE", "TDS"] };

/** body: { type: pf|esi|pt|tds, amount, account, reference, period } */
export async function payStatutoryDue(request, body) {
  const [key, label] = DUES[body.type] || [];
  if (!key) throw new HttpError(400, "Choose PF, ESI, professional tax or TDS");
  const amount = round2(num(body.amount));
  if (!(amount > 0)) throw new HttpError(400, "Enter the amount");
  const from = await loadMoneyAccount(body.account, "account to pay from");
  const acc = await systemAccounts();
  return withTransaction(async (session) => {
    await assertCashAvailable(from, amount, session);
    return postJournal({
      date: new Date(), kind: "statutory", narration: `${label} paid${text(body.period) ? ` for ${text(body.period)}` : ""}${text(body.reference) ? ` (challan ${text(body.reference)})` : ""}`,
      lines: [acctLine(acc[key], amount, 0), acctLine(from, 0, amount)],
      ref: { type: "StatutoryPayment", number: text(body.reference) }, auto: false, actor: request.erpUser, session,
    });
  });
}

// ═════════════════════════════ APPROVAL HANDLERS ═════════════════════════════

export function registerHrApprovalHandlers() {
  const loadRev = async (approval, session) => {
    const rev = await SalaryRevisionModel.findById(approval.payload?.revisionId).session(session);
    if (!rev) throw new HttpError(404, "The salary change for this request no longer exists");
    return rev;
  };
  const revStatus = (status) => async ({ approval, session }) => {
    const rev = await loadRev(approval, session);
    rev.status = status;
    await rev.save({ session });
    if (status !== "changes_requested") await EmployeeModel.updateOne({ _id: rev.employee, pendingRevision: rev._id }, { $set: { pendingRevision: null } }, { session });
  };
  registerApprovalHandler("hr.salary_change", {
    async onApproved({ approval, session }) {
      await applyRevision(await loadRev(approval, session), session);
    },
    onRejected: revStatus("rejected"),
    // a salary sent back is closed: HR enters the corrected structure as a new request
    onChangesRequested: revStatus("rejected"),
    onCancelled: revStatus("cancelled"),
  });

  const loadRun = async (approval, session) => {
    const run = await PayrollRunModel.findById(approval.payload?.payrollId || approval.entityId).session(session);
    if (!run) throw new HttpError(404, "The payroll for this request no longer exists");
    return run;
  };
  const runStatus = (status) => async ({ approval, session }) => {
    const run = await loadRun(approval, session);
    run.status = status;
    await run.save({ session });
  };
  registerApprovalHandler("hr.payroll", {
    async onApproved({ approval, actor, session }) {
      await postPayroll({ run: await loadRun(approval, session), actor: { _id: approval.submittedBy, name: approval.submittedByName }, approver: actor, session });
    },
    onRejected: runStatus("rejected"),
    onChangesRequested: runStatus("changes_requested"),
    onCancelled: runStatus("cancelled"),
  });
}
