import mongoose from "mongoose";
import { ExpenseModel } from "../models/accounting.models.js";
import { HttpError, ok } from "../utils/http.js";
import { logAudit } from "../utils/audit.js";
import { getPagination, paginated, escapeRegex } from "../utils/pagination.js";
import { branchFilter, assertBranchAccess } from "../utils/branchScope.js";
import { formatInr } from "../utils/money.js";
import { round2 } from "../services/accountingService.js";
import * as exp from "../services/expenseService.js";

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));
const has = (request, p) => request.erpUser?.isSuperAdmin || request.erpPermissions?.has(p);
const audit = (request, action, doc, description, status = "success") =>
  logAudit(request, { action, module: "expenses", entityType: "Expense", entityId: doc._id, description, status });

/** branchFilter for aggregation pipelines (they need ObjectIds, not strings) */
function aggBranch(request) {
  const f = branchFilter(request);
  return f.branch ? { branch: { $in: f.branch.$in.map((id) => new mongoose.Types.ObjectId(id)) } } : {};
}

/** Managers / accountants see the branch's expenses; everyone else only their own. */
const seesAll = (request) => has(request, "expenses.edit") || has(request, "expenses.approve") || has(request, "accounting.view");

function listFilter(request) {
  const q = request.query;
  const filter = { ...branchFilter(request) };
  if (!seesAll(request) || q.mine === "1") filter.createdBy = request.erpUser._id;
  if (q.status) filter.status = q.status.includes(",") ? { $in: q.status.split(",") } : q.status;
  if (isId(q.category)) filter.category = q.category;
  if (isId(q.branch)) filter.branch = q.branch;
  if (q.paidBy) filter.paidBy = q.paidBy;
  if (q.search) {
    const regex = new RegExp(escapeRegex(q.search), "i");
    filter.$or = [{ number: regex }, { description: regex }, { payee: regex }, { claimantName: regex }, { billNumber: regex }];
  }
  if (q.from || q.to) {
    filter.expenseDate = {};
    if (q.from) filter.expenseDate.$gte = new Date(q.from);
    if (q.to) filter.expenseDate.$lte = new Date(`${q.to}T23:59:59.999Z`);
  }
  return filter;
}

export async function listExpenses(request, response) {
  const { page, limit, skip } = getPagination(request.query);
  const filter = listFilter(request);
  const [items, total] = await Promise.all([
    ExpenseModel.find(filter).populate("branch", "name code").sort({ expenseDate: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
    ExpenseModel.countDocuments(filter),
  ]);
  return ok(response, paginated(items, total, page, limit));
}

export async function getExpense(request, response) {
  if (!isId(request.params.id)) throw new HttpError(400, "Invalid expense");
  const doc = await ExpenseModel.findById(request.params.id)
    .populate("branch", "name code").populate("paidFrom", "code name").populate("reimbursedFrom", "code name")
    .populate("approval", "requestNumber status history").lean();
  if (!doc) throw new HttpError(404, "Expense not found");
  assertBranchAccess(request, doc.branch?._id || doc.branch);
  if (!seesAll(request) && String(doc.createdBy) !== String(request.erpUser._id)) throw new HttpError(403, "You can only see your own expenses");
  return ok(response, doc);
}

export async function postExpense(request, response) {
  const expense = await exp.createExpense(request, request.body || {});
  const waiting = expense.status === "pending_approval";
  await audit(request, waiting ? "expenses.request" : "expenses.create", expense,
    `${waiting ? "Submitted" : "Booked"} ${expense.number}: ${expense.categoryName} ${formatInr(expense.total)} (${expense.description})`, waiting ? "pending" : "success");
  return ok(response, { _id: expense._id, number: expense.number, status: expense.status },
    waiting ? `${expense.number} sent for approval` : expense.status === "approved" ? `${expense.number} booked. Waiting to be reimbursed.` : `${expense.number} booked`, 201);
}

export async function postReimburse(request, response) {
  const expense = await exp.reimburseExpense(request, request.params.id, request.body || {});
  await audit(request, "expenses.reimburse", expense, `Reimbursed ${expense.claimantName} ${formatInr(expense.total)} for ${expense.number}`);
  return ok(response, { _id: expense._id, status: expense.status }, `${expense.claimantName} reimbursed ${formatInr(expense.total)}`);
}

export async function postCancelExpense(request, response) {
  const existing = await ExpenseModel.findById(request.params.id).select("createdBy status").lean();
  if (!existing) throw new HttpError(404, "Expense not found");
  if (String(existing.createdBy) !== String(request.erpUser._id) && !has(request, "expenses.approve") && !has(request, "accounting.approve") && !has(request, "expenses.edit")) {
    throw new HttpError(403, "You can only cancel your own expenses");
  }
  const expense = await exp.cancelExpense(request, request.params.id, request.body?.reason);
  await audit(request, "expenses.cancel", expense, `Cancelled ${expense.number}: ${request.body?.reason}`);
  return ok(response, { _id: expense._id, status: expense.status }, `${expense.number} cancelled`);
}

// GET /expenses/report?from=&to=&branch= — booked expenses by category and by branch
export async function expenseReport(request, response) {
  const q = request.query;
  const from = q.from ? new Date(q.from) : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const to = q.to ? new Date(`${q.to}T23:59:59.999Z`) : new Date();
  const match = { ...aggBranch(request), status: { $in: ["approved", "paid"] }, expenseDate: { $gte: from, $lte: to } };
  if (isId(q.branch)) {
    assertBranchAccess(request, q.branch);
    match.branch = new mongoose.Types.ObjectId(q.branch);
  }
  const [byCategory, byBranch, waiting] = await Promise.all([
    ExpenseModel.aggregate([{ $match: match }, { $group: { _id: "$category", name: { $first: "$categoryName" }, count: { $sum: 1 }, amount: { $sum: "$amount" }, gst: { $sum: "$gstAmount" }, total: { $sum: "$total" } } }, { $sort: { total: -1 } }]),
    ExpenseModel.aggregate([{ $match: match }, { $group: { _id: "$branch", total: { $sum: "$total" }, count: { $sum: 1 } } }, { $lookup: { from: "branches", localField: "_id", foreignField: "_id", as: "b" } }, { $project: { total: 1, count: 1, name: { $first: "$b.name" } } }, { $sort: { total: -1 } }]),
    ExpenseModel.aggregate([{ $match: { ...aggBranch(request), status: "approved", paidBy: "staff" } }, { $group: { _id: null, total: { $sum: "$total" }, count: { $sum: 1 } } }]),
  ]);
  return ok(response, {
    from, to,
    byCategory: byCategory.map((r) => ({ ...r, amount: round2(r.amount), gst: round2(r.gst), total: round2(r.total) })),
    byBranch: byBranch.map((r) => ({ ...r, total: round2(r.total) })),
    total: round2(byCategory.reduce((s, r) => s + r.total, 0)),
    toReimburse: { total: round2(waiting[0]?.total || 0), count: waiting[0]?.count || 0 },
  });
}

// POST /uploads/expense-bill
export async function uploadExpenseBill(request, response) {
  if (!request.file) throw new HttpError(400, "Choose a photo of the bill");
  return ok(response, { url: `/uploads/expenses/${request.file.filename}` }, "Bill uploaded", 201);
}
