import mongoose from "mongoose";

// ─────────────────────────────────────────────────────────────
// Phase 8: employees, attendance, leave, advances and payroll.
//
//   Employee        EMP00001 — the person (may be linked to an ERP login)
//   SalaryRevision  every salary structure, approved through "hr.salary_change"
//   Attendance      one row per employee per day (unique)
//   Holiday         paid holidays (all branches or one)
//   LeaveRequest    LV/26-27/00001 — applied by staff, decided by HR
//   SalaryAdvance   ADV/26-27/00001 — paid by accounts, recovered from salary
//   PayrollRun      PAY-2026-00001 — one branch × one month, with a line per employee
//   HrSettings      leave quotas, shift time, PF / ESI rules
// ─────────────────────────────────────────────────────────────

const ObjectId = mongoose.Schema.Types.ObjectId;
const money = { type: Number, default: 0 };

export const LEAVE_TYPES = { casual: "Casual leave", sick: "Sick leave", earned: "Earned leave", unpaid: "Unpaid leave" };
export const PAID_LEAVE = ["casual", "sick", "earned"];

const salarySchema = new mongoose.Schema(
  {
    payType: { type: String, enum: ["monthly", "daily"], default: "monthly" },
    basic: money, hra: money, conveyance: money, otherAllowance: money, // monthly amounts
    dailyRate: money, // daily wage workers
    overtimeRate: money, // per hour
    pfApplicable: { type: Boolean, default: false },
    esiApplicable: { type: Boolean, default: false },
    professionalTax: money, // fixed per month (0 in states without PT, e.g. Rajasthan)
    tds: money, // fixed monthly TDS
  },
  { _id: false }
);

const employeeSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true },
    name: { type: String, required: true, trim: true },
    mobile: { type: String, required: true, unique: true, trim: true },
    email: { type: String, default: "", trim: true, lowercase: true },
    gender: { type: String, enum: ["", "male", "female", "other"], default: "" },
    dateOfBirth: { type: Date, default: null },
    address: { type: String, default: "" },
    emergencyContact: { name: { type: String, default: "" }, mobile: { type: String, default: "" } },
    // identity: only what payroll needs; Aadhaar is kept as the last 4 digits
    pan: { type: String, default: "", uppercase: true, trim: true },
    aadhaarLast4: { type: String, default: "" },
    uan: { type: String, default: "" }, // PF
    esiNumber: { type: String, default: "" },
    bank: { accountName: { type: String, default: "" }, accountNumber: { type: String, default: "" }, ifsc: { type: String, default: "" }, upi: { type: String, default: "" } },

    branch: { type: ObjectId, ref: "Branch", required: true, index: true },
    department: { type: String, default: "", trim: true },
    designation: { type: String, default: "", trim: true },
    employmentType: { type: String, enum: ["permanent", "contract", "daily_wage", "intern"], default: "permanent" },
    joiningDate: { type: Date, required: true },
    weeklyOff: { type: Number, default: 0, min: 0, max: 6 }, // 0 = Sunday
    status: { type: String, enum: ["active", "on_notice", "resigned", "terminated"], default: "active", index: true },
    exitDate: { type: Date, default: null },
    exitReason: { type: String, default: "" },
    user: { type: ObjectId, ref: "User", default: null }, // ERP login (self service, commission)

    salary: { type: salarySchema, default: null }, // latest APPROVED structure (null until approved)
    pendingRevision: { type: ObjectId, ref: "SalaryRevision", default: null },
    createdBy: { type: ObjectId, ref: "User" },
  },
  { timestamps: true }
);
employeeSchema.index({ user: 1 }, { unique: true, partialFilterExpression: { user: { $type: "objectId" } } });

const salaryRevisionSchema = new mongoose.Schema(
  {
    employee: { type: ObjectId, ref: "Employee", required: true, index: true },
    effectiveFrom: { type: Date, required: true },
    salary: { type: salarySchema, required: true },
    monthlyGross: money,
    previousGross: money,
    reason: { type: String, default: "" },
    status: { type: String, enum: ["pending_approval", "changes_requested", "approved", "rejected", "cancelled"], default: "pending_approval", index: true },
    approval: { type: ObjectId, ref: "ApprovalRequest", default: null },
    approvedAt: { type: Date, default: null },
    createdBy: { type: ObjectId, ref: "User" },
    createdByName: String,
  },
  { timestamps: true }
);

export const ATTENDANCE_STATUS = ["present", "absent", "half_day", "leave", "holiday", "week_off"];

const attendanceSchema = new mongoose.Schema(
  {
    employee: { type: ObjectId, ref: "Employee", required: true },
    branch: { type: ObjectId, ref: "Branch", required: true, index: true },
    date: { type: String, required: true }, // "2026-11-20" (business day, no time zone surprises)
    status: { type: String, enum: ATTENDANCE_STATUS, required: true },
    leaveType: { type: String, default: "" },
    leaveRequest: { type: ObjectId, ref: "LeaveRequest", default: null },
    checkIn: { type: String, default: "" }, // "09:42"
    checkOut: { type: String, default: "" },
    late: { type: Boolean, default: false },
    overtimeHours: { type: Number, default: 0, min: 0 },
    note: { type: String, default: "" },
    source: { type: String, enum: ["register", "self", "leave"], default: "register" },
    markedBy: { type: ObjectId, ref: "User", default: null },
    markedByName: { type: String, default: "" },
  },
  { timestamps: true }
);
attendanceSchema.index({ employee: 1, date: 1 }, { unique: true });
attendanceSchema.index({ branch: 1, date: 1 });

const holidaySchema = new mongoose.Schema(
  {
    date: { type: String, required: true, index: true }, // YYYY-MM-DD
    name: { type: String, required: true, trim: true },
    branch: { type: ObjectId, ref: "Branch", default: null }, // null = all branches
    createdBy: { type: ObjectId, ref: "User" },
  },
  { timestamps: true }
);
holidaySchema.index({ date: 1, branch: 1 }, { unique: true });

const leaveRequestSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true },
    employee: { type: ObjectId, ref: "Employee", required: true, index: true },
    employeeName: String,
    branch: { type: ObjectId, ref: "Branch", required: true, index: true },
    type: { type: String, enum: Object.keys(LEAVE_TYPES), required: true },
    from: { type: String, required: true },
    to: { type: String, required: true },
    halfDay: { type: Boolean, default: false },
    days: { type: Number, required: true }, // working days (week offs & holidays excluded)
    dates: [String],
    reason: { type: String, required: true, trim: true },
    status: { type: String, enum: ["pending", "approved", "rejected", "cancelled"], default: "pending", index: true },
    decidedBy: { type: ObjectId, ref: "User", default: null },
    decidedByName: { type: String, default: "" },
    decisionNote: { type: String, default: "" },
    decidedAt: { type: Date, default: null },
    appliedBy: { type: ObjectId, ref: "User", required: true },
    appliedByName: String,
  },
  { timestamps: true }
);

const salaryAdvanceSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true },
    employee: { type: ObjectId, ref: "Employee", required: true, index: true },
    employeeName: String,
    branch: { type: ObjectId, ref: "Branch", required: true, index: true },
    amount: { type: Number, required: true, min: 1 },
    monthlyRecovery: { type: Number, required: true, min: 1 },
    reason: { type: String, required: true, trim: true },
    recovered: money,
    status: { type: String, enum: ["requested", "active", "recovered", "cancelled"], default: "requested", index: true },
    paidFrom: { type: ObjectId, ref: "Account", default: null },
    paidAt: { type: Date, default: null },
    paidByName: { type: String, default: "" },
    reference: { type: String, default: "" },
    recoveries: [{ payroll: { type: ObjectId, ref: "PayrollRun" }, month: String, amount: Number, _id: false }],
    createdBy: { type: ObjectId, ref: "User" },
    createdByName: String,
  },
  { timestamps: true, optimisticConcurrency: true }
);

const payrollLineSchema = new mongoose.Schema({
  employee: { type: ObjectId, ref: "Employee", required: true },
  code: String,
  name: String,
  designation: String,
  payType: String,
  // days
  daysInMonth: Number,
  employedDays: Number,
  presentDays: Number,
  halfDays: Number,
  paidLeave: Number,
  unpaidLeave: Number,
  absentDays: Number,
  holidays: Number,
  weekOffs: Number,
  unmarked: Number,
  paidDays: Number,
  overtimeHours: Number,
  // earnings
  basic: money, hra: money, conveyance: money, otherAllowance: money, wages: money, overtime: money, commission: money, bonus: money,
  gross: money,
  // deductions
  pfEmployee: money, esiEmployee: money, professionalTax: money, tds: money, advanceRecovery: money, otherDeduction: money,
  totalDeductions: money,
  net: money,
  // employer cost (not deducted from pay)
  pfEmployer: money, esiEmployer: money,
  adjustmentNote: { type: String, default: "" },
  warnings: [String],
  bank: { accountName: String, accountNumber: String, ifsc: String, upi: String },
  paid: { type: Boolean, default: false },
  paidAt: { type: Date, default: null },
  paidFrom: { type: String, default: "" },
  paymentReference: { type: String, default: "" },
});

const payrollRunSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true },
    branch: { type: ObjectId, ref: "Branch", required: true, index: true },
    month: { type: String, required: true, index: true }, // "2026-11"
    lines: [payrollLineSchema],
    totals: {
      employees: { type: Number, default: 0 },
      gross: money, deductions: money, net: money, pfEmployer: money, esiEmployer: money, cost: money,
    },
    status: {
      type: String,
      enum: ["draft", "pending_approval", "changes_requested", "approved", "paid", "rejected", "cancelled"],
      default: "draft",
      index: true,
    },
    approval: { type: ObjectId, ref: "ApprovalRequest", default: null },
    postedAt: { type: Date, default: null },
    calculatedAt: { type: Date, default: null },
    notes: { type: String, default: "" },
    cancelledReason: { type: String, default: "" },
    createdBy: { type: ObjectId, ref: "User", required: true },
    createdByName: String,
  },
  { timestamps: true, optimisticConcurrency: true }
);

const hrSettingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: "main", unique: true },
    leaveQuota: { casual: { type: Number, default: 12 }, sick: { type: Number, default: 6 }, earned: { type: Number, default: 15 } },
    shiftStart: { type: String, default: "09:30" }, // after this = late
    workHours: { type: Number, default: 9 }, // more than this = overtime
    unmarkedAsPresent: { type: Boolean, default: true }, // mark only exceptions
    pf: { rate: { type: Number, default: 12 }, wageCeiling: { type: Number, default: 15000 } },
    esi: { employeeRate: { type: Number, default: 0.75 }, employerRate: { type: Number, default: 3.25 }, grossCeiling: { type: Number, default: 21000 } },
  },
  { timestamps: true }
);

export const EmployeeModel = mongoose.model("Employee", employeeSchema);
export const SalaryRevisionModel = mongoose.model("SalaryRevision", salaryRevisionSchema);
export const AttendanceModel = mongoose.model("Attendance", attendanceSchema);
export const HolidayModel = mongoose.model("Holiday", holidaySchema);
export const LeaveRequestModel = mongoose.model("LeaveRequest", leaveRequestSchema);
export const SalaryAdvanceModel = mongoose.model("SalaryAdvance", salaryAdvanceSchema);
export const PayrollRunModel = mongoose.model("PayrollRun", payrollRunSchema);
export const HrSettingsModel = mongoose.model("HrSettings", hrSettingsSchema);
