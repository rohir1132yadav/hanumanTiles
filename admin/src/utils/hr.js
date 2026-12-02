// Labels for Phase 8: HR & payroll.

export const LEAVE_TYPES = { casual: "Casual leave", sick: "Sick leave", earned: "Earned leave", unpaid: "Unpaid leave" };

export const ATTENDANCE = {
  present: { label: "Present", short: "P", cls: "bg-emerald-100 text-emerald-800" },
  absent: { label: "Absent", short: "A", cls: "bg-rose-100 text-rose-800" },
  half_day: { label: "Half day", short: "½", cls: "bg-amber-100 text-amber-800" },
  leave: { label: "Leave", short: "L", cls: "bg-sky-100 text-sky-800" },
  holiday: { label: "Holiday", short: "H", cls: "bg-violet-100 text-violet-800" },
  week_off: { label: "Week off", short: "W", cls: "bg-slate-100 text-slate-500" },
  unmarked: { label: "Not marked", short: "·", cls: "bg-white text-slate-300" },
};

export const EMPLOYEE_STATUS = {
  active: ["green", "Active"], on_notice: ["amber", "On notice"], resigned: ["slate", "Resigned"], terminated: ["red", "Terminated"],
};

export const EMPLOYMENT_TYPES = { permanent: "Permanent", contract: "Contract", daily_wage: "Daily wage", intern: "Intern" };

export const LEAVE_STATUS = { pending: ["amber", "Pending"], approved: ["green", "Approved"], rejected: ["red", "Rejected"], cancelled: ["slate", "Cancelled"] };

export const PAYROLL_STATUS = {
  draft: ["slate", "Draft"], pending_approval: ["amber", "Waiting approval"], changes_requested: ["violet", "Changes requested"],
  approved: ["blue", "Approved · to pay"], paid: ["green", "Paid"], rejected: ["red", "Rejected"], cancelled: ["slate", "Cancelled"],
};

export const ADVANCE_STATUS = { requested: ["amber", "To pay out"], active: ["blue", "Recovering"], recovered: ["green", "Recovered"], cancelled: ["slate", "Cancelled"] };

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const istToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
export const lastMonth = () => {
  const [y, m] = istToday().split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
};
export const monthName = (month) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

export const emptySalary = () => ({
  payType: "monthly", basic: "", hra: "", conveyance: "", otherAllowance: "", dailyRate: "", overtimeRate: "",
  pfApplicable: false, esiApplicable: false, professionalTax: "", tds: "",
});
