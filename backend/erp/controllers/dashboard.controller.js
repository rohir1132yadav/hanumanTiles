import mongoose from "mongoose";
import StockLotModel from "../models/stockLot.model.js";
import { StockAdjustmentModel, StockTransferModel } from "../models/stockDocuments.model.js";
import { branchScope } from "../utils/branchScope.js";
import { SalesInvoiceModel, CustomerActivityModel } from "../models/sales.models.js";
import { PurchaseInvoiceModel, PurchaseOrderModel } from "../models/purchase.models.js";
import CustomerModel from "../../models/customer.model.js";
import UserModel from "../../models/user.model.js";
import AuditLogModel from "../models/auditLog.model.js";
import ProductModel from "../models/product.model.js";
import ApprovalRequestModel from "../models/approvalRequest.model.js";
import { awaitingMeFilterAsync } from "../services/approvalEngine.js";
import { overdueExpr } from "./approvals.controller.js";
import { SalesOrderModel, DeliveryModel, OPEN_ORDER_STATUSES } from "../models/delivery.models.js";
import { fleetAlerts } from "../services/orderService.js";
import { profitAndLoss, accountTotals, naturalBalance } from "../services/accountingService.js";
import { AccountModel, ExpenseModel } from "../models/accounting.models.js";
import { EmployeeModel, AttendanceModel, LeaveRequestModel, PayrollRunModel } from "../models/hr.models.js";
import { ymd } from "../services/hrService.js";
import { ok } from "../utils/http.js";

// The business runs in India; Render servers run in UTC.
const TIMEZONE = process.env.BUSINESS_TIMEZONE || "Asia/Kolkata";
const TZ_OFFSET_MINUTES = Number(process.env.BUSINESS_TZ_OFFSET_MINUTES ?? 330);

// Start of "today" in business time, returned as a UTC Date.
function startOfBusinessDay(date = new Date()) {
  const local = new Date(date.getTime() + TZ_OFFSET_MINUTES * 60000);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() - TZ_OFFSET_MINUTES * 60000);
}

function startOfBusinessMonth(date = new Date()) {
  const local = new Date(date.getTime() + TZ_OFFSET_MINUTES * 60000);
  const start = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1);
  return new Date(start - TZ_OFFSET_MINUTES * 60000);
}

function startOfBusinessYear(date = new Date()) {
  const local = new Date(date.getTime() + TZ_OFFSET_MINUTES * 60000);
  const start = Date.UTC(local.getUTCFullYear(), 0, 1);
  return new Date(start - TZ_OFFSET_MINUTES * 60000);
}

function monthsAgo(count) {
  const local = new Date(Date.now() + TZ_OFFSET_MINUTES * 60000);
  const start = Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - (count - 1), 1);
  return new Date(start - TZ_OFFSET_MINUTES * 60000);
}

// Last 12 month labels like "2026-01" so empty months still show as 0.
function last12MonthKeys() {
  const keys = [];
  const local = new Date(Date.now() + TZ_OFFSET_MINUTES * 60000);
  for (let i = 11; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - i, 1));
    keys.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return keys;
}

function parseRange(query) {
  const from = query.from ? new Date(query.from) : monthsAgo(1);
  const to = query.to ? new Date(query.to) : new Date();
  if (query.to && !Number.isNaN(to.getTime())) to.setUTCHours(23, 59, 59, 999);
  return {
    from: Number.isNaN(from.getTime()) ? monthsAgo(1) : from,
    to: Number.isNaN(to.getTime()) ? new Date() : to
  };
}

async function monthlySeries(Model, dateField, amountField, extraMatch = {}) {
  const rows = await Model.aggregate([
    { $match: { [dateField]: { $gte: monthsAgo(12) }, ...extraMatch } },
    {
      $group: {
        _id: { $dateToString: { format: "%Y-%m", date: `$${dateField}`, timezone: TIMEZONE } },
        total: { $sum: `$${amountField}` }
      }
    }
  ]);
  const byMonth = new Map(rows.map((r) => [r._id, r.total]));
  return last12MonthKeys().map((month) => ({ month, total: byMonth.get(month) || 0 }));
}

// Inventory from ERP stock lots, limited to the user's branches.
async function inventorySection(request) {
  const scope = branchScope(request);
  const lotMatch = scope === null ? {} : { branch: { $in: scope.map((id) => new mongoose.Types.ObjectId(id)) } };

  const [valuation, products, inTransit, pendingAdjustments] = await Promise.all([
    StockLotModel.aggregate([
      { $match: lotMatch },
      {
        $group: {
          _id: null,
          value: { $sum: { $cond: [{ $eq: ["$condition", "good"] }, { $multiply: ["$quantity", "$unitCost"] }, 0] } },
          damagedValue: { $sum: { $cond: [{ $eq: ["$condition", "damaged"] }, { $multiply: ["$quantity", "$unitCost"] }, 0] } },
          lots: { $sum: { $cond: [{ $gt: ["$quantity", 0] }, 1, 0] } },
        },
      },
    ]),
    ProductModel.aggregate([
      { $match: { deletedAt: null, status: "active" } },
      {
        $lookup: {
          from: "stocklots", localField: "_id", foreignField: "product",
          pipeline: [{ $match: { ...lotMatch, condition: "good" } }, { $group: { _id: null, available: { $sum: { $subtract: ["$quantity", "$reserved"] } } } }],
          as: "stock",
        },
      },
      {
        $project: {
          name: 1, size: "$tileSpecs.size", unit: "$units.base",
          available: { $ifNull: [{ $first: "$stock.available" }, 0] },
          minLevel: { $ifNull: ["$stockSettings.minLevel", 0] },
        },
      },
    ]),
    StockTransferModel.countDocuments({ status: "in_transit", ...(scope === null ? {} : { $or: [{ fromBranch: { $in: scope } }, { toBranch: { $in: scope } }] }) }),
    StockAdjustmentModel.countDocuments({ status: { $in: ["pending_approval", "changes_requested"] }, ...(scope === null ? {} : { branch: { $in: scope } }) }),
  ]);

  const out = products.filter((p) => p.available <= 0);
  const low = products.filter((p) => p.available > 0 && p.minLevel > 0 && p.available <= p.minLevel);

  return {
    totalProducts: products.length,
    outOfStock: out.length,
    lowStock: low.length,
    inventoryValue: Math.round((valuation[0]?.value || 0) * 100) / 100,
    damagedValue: Math.round((valuation[0]?.damagedValue || 0) * 100) / 100,
    lots: valuation[0]?.lots || 0,
    inTransit,
    pendingAdjustments,
    lowStockItems: low
      .sort((a, b) => a.available / a.minLevel - b.available / b.minLevel)
      .slice(0, 8)
      .map((p) => ({ _id: p._id, name: p.name, size: p.size || "", available: p.available, minLevel: p.minLevel, unit: p.unit || "box" })),
  };
}

// Sales from ERP invoices (posted ones), limited to the user's branches.
async function salesSection(range, request) {
  const scope = branchScope(request);
  const base = {
    status: { $in: ["unpaid", "partially_paid", "paid"] },
    ...(scope === null ? {} : { branch: { $in: scope.map((id) => new mongoose.Types.ObjectId(id)) } }),
  };
  const sum = async (match) => {
    const [row] = await SalesInvoiceModel.aggregate([
      { $match: { ...base, ...match } },
      { $group: { _id: null, total: { $sum: "$totals.grandTotal" }, count: { $sum: 1 }, taxable: { $sum: "$totals.taxable" }, cost: { $sum: "$costTotal" } } },
    ]);
    return { total: row?.total || 0, count: row?.count || 0, grossProfit: Math.round(((row?.taxable || 0) - (row?.cost || 0)) * 100) / 100, taxable: row?.taxable || 0 };
  };
  const now = new Date();

  const [today, month, year, inRange, monthly, topProducts, receivables] = await Promise.all([
    sum({ invoiceDate: { $gte: startOfBusinessDay() } }),
    sum({ invoiceDate: { $gte: startOfBusinessMonth() } }),
    sum({ invoiceDate: { $gte: startOfBusinessYear() } }),
    sum({ invoiceDate: { $gte: range.from, $lte: range.to } }),
    monthlySeries(SalesInvoiceModel, "invoiceDate", "totals.grandTotal", base),
    SalesInvoiceModel.aggregate([
      { $match: { ...base, invoiceDate: { $gte: range.from, $lte: range.to } } },
      { $unwind: "$lines" },
      { $group: { _id: "$lines.product", name: { $first: "$lines.productName" }, unit: { $first: "$lines.unit" }, pieces: { $sum: { $subtract: ["$lines.quantity", "$lines.returnedQty"] } }, revenue: { $sum: "$lines.taxable" } } },
      { $sort: { revenue: -1 } },
      { $limit: 5 },
    ]),
    SalesInvoiceModel.aggregate([
      { $match: { ...base, status: { $in: ["unpaid", "partially_paid"] } } },
      { $addFields: { due: { $subtract: ["$totals.grandTotal", { $add: ["$paidAmount", "$creditedAmount"] }] } } },
      { $group: { _id: null, due: { $sum: "$due" }, count: { $sum: 1 }, overdue: { $sum: { $cond: [{ $lt: ["$dueDate", now] }, "$due", 0] } } } },
    ]),
  ]);

  return {
    today, month, year, inRange, monthly,
    topProducts: topProducts.map((p) => ({ ...p, brand: p.unit })),
    pendingPayments: receivables[0]?.count || 0,
    receivables: { due: Math.round((receivables[0]?.due || 0) * 100) / 100, overdue: Math.round((receivables[0]?.overdue || 0) * 100) / 100 },
    marginPercent: inRange.taxable > 0 ? Math.round((inRange.grossProfit / inRange.taxable) * 1000) / 10 : null,
  };
}

// Purchases from ERP supplier bills; payables from open bills.
async function purchasesSection(range, request) {
  const billed = (match) => sumBills({ ...match, status: { $ne: "cancelled" } });
  const scope = branchScope(request);
  const poScope = scope === null ? {} : { branch: { $in: scope.map((id) => new mongoose.Types.ObjectId(id)) } };
  const now = new Date();

  const [month, year, inRange, monthly, openOrders, overdueOrders, payables] = await Promise.all([
    billed({ invoiceDate: { $gte: startOfBusinessMonth() } }),
    billed({ invoiceDate: { $gte: startOfBusinessYear() } }),
    billed({ invoiceDate: { $gte: range.from, $lte: range.to } }),
    monthlySeries(PurchaseInvoiceModel, "invoiceDate", "totals.grandTotal", { status: { $ne: "cancelled" } }),
    PurchaseOrderModel.countDocuments({ ...poScope, status: { $in: ["approved", "partially_received"] } }),
    PurchaseOrderModel.countDocuments({ ...poScope, status: { $in: ["approved", "partially_received"] }, expectedDate: { $lt: now } }),
    PurchaseInvoiceModel.aggregate([
      { $match: { status: { $in: ["unpaid", "partially_paid"] } } },
      { $addFields: { due: { $subtract: ["$totals.grandTotal", "$paidAmount"] } } },
      { $group: { _id: null, due: { $sum: "$due" }, overdue: { $sum: { $cond: [{ $lt: ["$dueDate", now] }, "$due", 0] } } } },
    ]),
  ]);
  return {
    month, year, inRange, monthly, openOrders, overdueOrders,
    payables: { due: Math.round((payables[0]?.due || 0) * 100) / 100, overdue: Math.round((payables[0]?.overdue || 0) * 100) / 100 },
  };
}

async function sumBills(match) {
  const [row] = await PurchaseInvoiceModel.aggregate([
    { $match: match },
    { $group: { _id: null, total: { $sum: "$totals.grandTotal" }, count: { $sum: 1 } } },
  ]);
  return { total: row?.total || 0, count: row?.count || 0 };
}

// Orders waiting to go out, today's trips, trucks on the road, papers expiring.
async function deliveriesSection(request) {
  const scope = branchScope(request);
  const branchMatch = scope === null ? {} : { branch: { $in: scope.map((id) => new mongoose.Types.ObjectId(id)) } };
  const today = startOfBusinessDay();
  const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000);
  const [pendingOrders, toPlan, overdueOrders, todayTrips, inTransit, lateTrips, alerts] = await Promise.all([
    SalesOrderModel.countDocuments({ ...branchMatch, status: { $in: OPEN_ORDER_STATUSES } }),
    SalesOrderModel.countDocuments({
      ...branchMatch, status: { $in: OPEN_ORDER_STATUSES },
      $expr: { $anyElementTrue: { $map: { input: "$lines", as: "l", in: { $gt: [{ $subtract: ["$$l.quantity", { $add: ["$$l.scheduledQty", "$$l.dispatchedQty", "$$l.releasedQty"] }] }, 0.000001] } } } },
    }),
    SalesOrderModel.countDocuments({ ...branchMatch, status: { $in: OPEN_ORDER_STATUSES }, expectedDate: { $ne: null, $lt: today } }),
    DeliveryModel.countDocuments({ ...branchMatch, status: { $in: ["scheduled", "packed"] }, scheduledDate: { $gte: today, $lt: tomorrow } }),
    DeliveryModel.countDocuments({ ...branchMatch, status: "dispatched" }),
    DeliveryModel.countDocuments({ ...branchMatch, status: { $in: ["scheduled", "packed"] }, scheduledDate: { $lt: today } }),
    fleetAlerts(scope === null ? {} : { $or: [{ branch: null }, { branch: { $in: scope } }] }),
  ]);
  return {
    pendingOrders, toPlan, overdueOrders, todayTrips, inTransit, lateTrips,
    fleetAlerts: alerts.length, fleetExpired: alerts.filter((a) => a.expired).length,
  };
}

// Headcount, who is in today, leave waiting, payroll status.
async function hrSection(request) {
  const scope = branchScope(request);
  const branchMatch = scope === null ? {} : { branch: { $in: scope.map((id) => new mongoose.Types.ObjectId(id)) } };
  const today = ymd();
  const lastMonth = (() => {
    const [y, m] = today.split("-").map(Number);
    return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  })();
  const [employees, marks, pendingLeaves, payrollWaiting, lastMonthRuns] = await Promise.all([
    EmployeeModel.countDocuments({ ...branchMatch, status: { $in: ["active", "on_notice"] } }),
    AttendanceModel.aggregate([{ $match: { ...branchMatch, date: today } }, { $group: { _id: "$status", n: { $sum: 1 }, late: { $sum: { $cond: ["$late", 1, 0] } } } }]),
    LeaveRequestModel.countDocuments({ ...branchMatch, status: "pending" }),
    PayrollRunModel.countDocuments({ ...branchMatch, status: { $in: ["pending_approval", "approved"] } }),
    PayrollRunModel.countDocuments({ ...branchMatch, month: lastMonth, status: { $nin: ["cancelled", "rejected"] } }),
  ]);
  const count = (s) => marks.find((m) => m._id === s)?.n || 0;
  return {
    employees, presentToday: count("present") + count("half_day"), absentToday: count("absent"), onLeaveToday: count("leave"),
    lateToday: marks.reduce((s, m) => s + m.late, 0), pendingLeaves, payrollWaiting, lastMonth, lastMonthPayrollDone: lastMonthRuns > 0,
  };
}

// Profit after expenses (from the books), cash & bank, GST payable this month.
async function financeSection() {
  const from = startOfBusinessMonth();
  const [pl, money, totals] = await Promise.all([
    profitAndLoss({ from, to: new Date() }),
    AccountModel.find({ kind: { $in: ["cash", "bank"] } }).select("type").lean(),
    accountTotals(),
  ]);
  const gst = await AccountModel.find({ systemKey: { $in: ["OUTPUT_CGST", "OUTPUT_SGST", "OUTPUT_IGST", "INPUT_CGST", "INPUT_SGST", "INPUT_IGST"] } }).select("type systemKey").lean();
  const monthTotals = await accountTotals({ from, accounts: gst.map((g) => g._id) });
  const bal = (a, map) => {
    const t = map.get(String(a._id)) || { debit: 0, credit: 0 };
    return naturalBalance(a.type, t.debit, t.credit);
  };
  const gstPayable = gst.reduce((s, g) => s + (g.systemKey.startsWith("OUTPUT") ? bal(g, monthTotals) : -bal(g, monthTotals)), 0);
  return {
    netProfitMonth: pl.netProfit, grossProfitMonth: pl.grossProfit, expensesMonth: pl.indirectExpenses,
    cashAndBank: Math.round(money.reduce((s, a) => s + bal(a, totals), 0) * 100) / 100,
    gstPayableMonth: Math.round(gstPayable * 100) / 100,
  };
}

// ── GET /api/erp/dashboard?from=YYYY-MM-DD&to=YYYY-MM-DD ──
export async function getDashboard(request, response) {
  const user = request.erpUser;
  const can = (p) => user.isSuperAdmin || request.erpPermissions.has(p);
  const range = parseRange(request.query);

  const tasks = {};
  if (can("inventory.view") || can("products.view")) tasks.inventory = inventorySection(request);
  if (can("sales.view")) tasks.sales = salesSection(range, request);
  if (can("purchases.view")) tasks.purchases = purchasesSection(range, request);
  if (can("customers.view")) {
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);
    tasks.customers = Promise.all([
      CustomerModel.countDocuments({ isActive: true }),
      CustomerActivityModel.countDocuments({ status: "open", type: "follow_up", dueDate: { $lte: endOfToday }, assignedTo: user._id }),
      CustomerActivityModel.countDocuments({ status: "open", type: "complaint" }),
    ]).then(([total, followUpsDue, openComplaints]) => ({ total, followUpsDue, openComplaints }));
  }
  if (can("users.view")) {
    tasks.people = Promise.all([
      UserModel.countDocuments({ deletedAt: null, $or: [{ isStaff: true }, { isSuperAdmin: true }] }),
      UserModel.countDocuments({ role: { $in: ["pending", "PENDING"] } })
    ]).then(([staff, pendingAdminRequests]) => ({ staff, pendingAdminRequests }));
  }
  if (can("products.view")) {
    tasks.catalog = Promise.all([
      ProductModel.countDocuments({ deletedAt: null, status: "active" }),
      ProductModel.countDocuments({ deletedAt: null, pendingAction: { $ne: null } }),
      ProductModel.countDocuments({ deletedAt: null, status: "changes_requested" }),
    ]).then(([active, awaitingApproval, sentBack]) => ({ active, awaitingApproval, sentBack }));
  }
  if (can("orders.view") || can("deliveries.view")) tasks.deliveries = deliveriesSection(request);
  if (can("accounting.view")) tasks.finance = financeSection();
  if (can("hr.view")) tasks.hr = hrSection(request);
  if (can("expenses.view")) {
    tasks.expenses = ExpenseModel.countDocuments({ status: "pending_approval", ...(can("expenses.edit") || can("accounting.view") ? {} : { createdBy: user._id }) })
      .then((waiting) => ({ waiting }));
  }
  tasks.approvals = awaitingMeFilterAsync(user, request.erpPermissions).then((awaiting) => Promise.all([
    ApprovalRequestModel.countDocuments(awaiting),
    can("approvals.view") ? ApprovalRequestModel.countDocuments({ status: "pending" }) : null,
    ApprovalRequestModel.countDocuments({ $and: [awaiting, overdueExpr()] }),
  ])).then(([awaitingMe, allPending, overdueMine]) => ({ awaitingMe, allPending, overdueMine }));
  if (can("audit.view")) {
    tasks.recentActivity = AuditLogModel.find({ action: { $ne: "auth.login_failed" } })
      .sort({ createdAt: -1 })
      .limit(10)
      .select("actorName action module description createdAt status")
      .lean();
  }

  const keys = Object.keys(tasks);
  const values = await Promise.all(Object.values(tasks));
  const data = Object.fromEntries(keys.map((k, i) => [k, values[i]]));

  data.range = range;
  // Metrics that need modules not built yet (none: all 10 phases are live).
  data.upcoming = [];

  return ok(response, data);
}
