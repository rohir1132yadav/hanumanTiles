import mongoose from "mongoose";
import BranchModel from "../models/branch.model.js";
import { AccountModel, ExpenseModel, ManualJournalModel } from "../models/accounting.models.js";
import {
  systemAccounts, postJournal, reverseFor, getSettings, assertOpenPeriod, assertCashAvailable, round2,
} from "./accountingService.js";
import { checkApproval, submitApproval, cancelApproval, registerApprovalHandler } from "./approvalEngine.js";
import { withTransaction } from "../utils/transaction.js";
import { nextFyNumber } from "../utils/sequence.js";
import { HttpError } from "../utils/http.js";
import { assertBranchAccess, branchScope } from "../utils/branchScope.js";
import { formatInr } from "../utils/money.js";
import { notify } from "./notificationService.js";

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));
const num = (v, fallback = 0) => (v === "" || v === null || v === undefined || Number.isNaN(Number(v)) ? fallback : Number(v));
const text = (v) => String(v ?? "").trim();
const has = (request, p) => request.erpUser?.isSuperAdmin || request.erpPermissions?.has(p);
export const GST_RATES = [0, 5, 12, 18, 28];
const GSTIN = /^[0-9]{2}[A-Z0-9]{10}[0-9A-Z]{3}$/;

function parseDate(value, label, fallback = null) {
  if (!value) return fallback;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new HttpError(400, `${label} is not a valid date`);
  return d;
}

/** A cash or bank account that money can be paid from / into. */
export async function loadMoneyAccount(id, label = "account", session = null) {
  if (!isId(id)) throw new HttpError(400, `Choose the ${label}`);
  const account = await AccountModel.findById(id).session(session).lean();
  if (!account || !["cash", "bank"].includes(account.kind) || !account.isActive) throw new HttpError(400, `The ${label} must be an active cash or bank account`);
  return account;
}

// ═════════════════════════════ EXPENSES ═════════════════════════════

async function resolveBranch(request, id) {
  let branchId = id;
  if (!isId(branchId)) {
    const scope = branchScope(request);
    branchId = scope?.[0];
    if (!branchId) throw new HttpError(400, "Choose the branch this expense belongs to");
  }
  assertBranchAccess(request, branchId);
  const branch = await BranchModel.findById(branchId).lean();
  if (!branch) throw new HttpError(400, "Branch not found");
  return branch;
}

/**
 * body: { branch, expenseDate, category, description, payee, vendorGstin, billNumber, amount, gstRate, interState,
 *         paidBy: "account" | "staff", paidFrom, paymentMethod, reference, attachments }
 */
export async function createExpense(request, body) {
  const actor = request.erpUser;
  const branch = await resolveBranch(request, body.branch);
  const expenseDate = parseDate(body.expenseDate, "Expense date", new Date());
  if (expenseDate > new Date(Date.now() + 60000)) throw new HttpError(400, "The expense date cannot be in the future");
  assertOpenPeriod(expenseDate, await getSettings());

  if (!isId(body.category)) throw new HttpError(400, "Choose what the expense is for");
  const category = await AccountModel.findById(body.category).lean();
  if (!category || category.type !== "expense" || category.isControl || !category.isActive) throw new HttpError(400, "Choose a valid expense category");
  const description = text(body.description);
  if (!description) throw new HttpError(400, "Describe the expense");

  const amount = round2(num(body.amount));
  if (!(amount > 0)) throw new HttpError(400, "Enter the amount");
  const gstRate = num(body.gstRate);
  if (!GST_RATES.includes(gstRate)) throw new HttpError(400, "GST rate must be 0, 5, 12, 18 or 28%");
  const vendorGstin = text(body.vendorGstin).toUpperCase();
  if (vendorGstin && !GSTIN.test(vendorGstin)) throw new HttpError(400, "The vendor GSTIN is not valid (15 characters)");
  const gstAmount = round2((amount * gstRate) / 100);

  // Paying straight from a company cash/bank account needs a manager; everyone else files a claim.
  const paidBy = body.paidBy === "account" ? "account" : "staff";
  let paidFrom = null;
  if (paidBy === "account") {
    if (!has(request, "expenses.edit") && !has(request, "accounting.create")) {
      throw new HttpError(403, "Only managers can pay from a company account. Choose \"I paid (claim)\".");
    }
    paidFrom = await loadMoneyAccount(body.paidFrom, "account it was paid from");
  }
  const attachments = (Array.isArray(body.attachments) ? body.attachments : []).map(text).filter(Boolean);
  if (attachments.length > 5) throw new HttpError(400, "At most 5 bill photos");
  if (attachments.some((a) => !a.startsWith("/uploads/expenses/"))) throw new HttpError(400, "Upload bill photos with the upload button");

  const total = round2(amount + gstAmount);
  const check = await checkApproval("expense.claim", actor);

  return withTransaction(async (session) => {
    const [expense] = await ExpenseModel.create(
      [{
        number: await nextFyNumber("EXP", session, expenseDate),
        branch: branch._id, expenseDate, category: category._id, categoryName: category.name, description,
        payee: text(body.payee), vendorGstin, billNumber: text(body.billNumber),
        amount, gstRate, interState: Boolean(body.interState), gstAmount, gstClaimable: gstAmount > 0 && Boolean(vendorGstin), total,
        paidBy, paidFrom: paidFrom?._id || null, paymentMethod: paidFrom?.kind === "cash" ? "cash" : text(body.paymentMethod) || "bank_transfer",
        reference: text(body.reference),
        claimant: paidBy === "staff" ? actor._id : null, claimantName: paidBy === "staff" ? actor.name : "",
        attachments, status: "pending_approval", createdBy: actor._id, createdByName: actor.name,
      }],
      { session }
    );
    if (check.needed) {
      const approval = await submitApproval({
        request, rule: check.rule, type: "expense.claim", entityType: "Expense", entityId: expense._id,
        title: `${paidBy === "staff" ? "Expense claim" : "Expense"}: ${category.name} ${formatInr(total)}`,
        summary: `${expense.number} · ${description}${expense.payee ? ` · ${expense.payee}` : ""}`,
        proposedValue: {
          Branch: branch.name, Date: expenseDate.toLocaleDateString("en-IN"), Category: category.name, Description: description,
          "Paid to": expense.payee || null, "Bill no.": expense.billNumber || null,
          Amount: formatInr(amount), GST: gstAmount ? `${formatInr(gstAmount)} (${gstRate}%${expense.gstClaimable ? ", input credit" : ", no GSTIN: added to cost"})` : null,
          Total: formatInr(total),
          "Paid by": paidBy === "staff" ? `${actor.name} (to be reimbursed)` : paidFrom.name,
          "Bill photos": attachments.length ? `${attachments.length} attached` : "None",
        },
        payload: { expenseId: expense._id }, amount: total, reason: description, branch: branch._id,
        documents: attachments.map((url, i) => ({ name: `Bill photo ${i + 1}`, url })), session,
      });
      expense.approval = approval._id;
      await expense.save({ session });
    } else {
      await postExpense({ expense, actor, session });
    }
    return expense;
  });
}

/** Books the expense: Dr category (+ input GST), Cr the cash/bank account or "staff reimbursements payable". */
export async function postExpense({ expense, actor, approver = null, session }) {
  const acc = await systemAccounts();
  const category = await AccountModel.findById(expense.category).session(session).lean();
  const lines = [{ account: category._id, accountCode: category.code, accountName: category.name, debit: expense.gstClaimable ? expense.amount : expense.total, credit: 0, note: expense.description }];
  if (expense.gstClaimable) {
    if (expense.interState) lines.push({ account: acc.INPUT_IGST._id, accountCode: acc.INPUT_IGST.code, accountName: acc.INPUT_IGST.name, debit: expense.gstAmount, credit: 0 });
    else {
      const half = round2(expense.gstAmount / 2);
      lines.push({ account: acc.INPUT_CGST._id, accountCode: acc.INPUT_CGST.code, accountName: acc.INPUT_CGST.name, debit: half, credit: 0 });
      lines.push({ account: acc.INPUT_SGST._id, accountCode: acc.INPUT_SGST.code, accountName: acc.INPUT_SGST.name, debit: round2(expense.gstAmount - half), credit: 0 });
    }
  }
  if (expense.paidBy === "account") {
    const from = await AccountModel.findById(expense.paidFrom).session(session).lean();
    await assertCashAvailable(from, expense.total, session);
    lines.push({ account: from._id, accountCode: from.code, accountName: from.name, debit: 0, credit: expense.total });
  } else {
    lines.push({
      account: acc.STAFF_PAYABLE._id, accountCode: acc.STAFF_PAYABLE.code, accountName: acc.STAFF_PAYABLE.name, debit: 0, credit: expense.total,
      party: { type: "User", id: expense.claimant, name: expense.claimantName },
    });
  }
  await postJournal({
    date: expense.expenseDate, kind: "expense", branch: expense.branch,
    narration: `${expense.number} ${expense.categoryName}: ${expense.description}${expense.payee ? ` (${expense.payee})` : ""}`,
    lines, ref: { type: "Expense", id: expense._id, number: expense.number }, source: { type: "Expense", id: expense._id },
    actor: approver || actor, session, ignoreLock: Boolean(approver), // approved later: the voucher date may now be locked
  });
  expense.status = expense.paidBy === "account" ? "paid" : "approved";
  expense.postedAt = new Date();
  await expense.save({ session });
}

/** Pays a staff member back for an approved claim. body: { account, reference } */
export async function reimburseExpense(request, id, body) {
  const actor = request.erpUser;
  const from = await loadMoneyAccount(body.account, "account to pay from");
  return withTransaction(async (session) => {
    const expense = await ExpenseModel.findById(id).session(session);
    if (!expense) throw new HttpError(404, "Expense not found");
    assertBranchAccess(request, expense.branch);
    if (expense.status !== "approved" || expense.paidBy !== "staff") throw new HttpError(409, "Only approved staff claims can be reimbursed");
    await assertCashAvailable(from, expense.total, session);
    const acc = await systemAccounts();
    await postJournal({
      date: new Date(), kind: "reimbursement", branch: expense.branch,
      narration: `Reimbursed ${expense.claimantName} for ${expense.number}${text(body.reference) ? ` (${text(body.reference)})` : ""}`,
      lines: [
        { account: acc.STAFF_PAYABLE._id, accountCode: acc.STAFF_PAYABLE.code, accountName: acc.STAFF_PAYABLE.name, debit: expense.total, credit: 0, party: { type: "User", id: expense.claimant, name: expense.claimantName } },
        { account: from._id, accountCode: from.code, accountName: from.name, debit: 0, credit: expense.total },
      ],
      ref: { type: "Expense", id: expense._id, number: expense.number }, source: { type: "ExpenseReimbursement", id: expense._id }, actor, session,
    });
    expense.status = "paid";
    expense.reimbursedAt = new Date();
    expense.reimbursedFrom = from._id;
    expense.reimbursedByName = actor.name;
    await expense.save({ session });
    await notify(expense.claimant, { type: "expense.reimbursed", severity: "success", title: `${formatInr(expense.total)} reimbursed`, body: `${expense.number}: ${expense.description} · paid from ${from.name}`, link: `/expenses/${expense._id}` }, { session });
    return expense;
  });
}

/** Waiting → withdraws the request. Already booked → posts a reversal (needs expenses.approve or accounting.approve). */
export async function cancelExpense(request, id, reason) {
  if (!text(reason)) throw new HttpError(400, "Give a reason");
  if (!isId(id)) throw new HttpError(400, "Invalid expense");
  const existing = await ExpenseModel.findById(id);
  if (!existing) throw new HttpError(404, "Expense not found");
  assertBranchAccess(request, existing.branch);
  if (["pending_approval", "changes_requested"].includes(existing.status) && existing.approval) {
    await cancelApproval(request, existing.approval, reason);
    return ExpenseModel.findById(id);
  }
  if (!["approved", "paid"].includes(existing.status)) throw new HttpError(409, `This expense is ${existing.status.replace("_", " ")}`);
  if (!has(request, "expenses.approve") && !has(request, "accounting.approve")) throw new HttpError(403, "Only an approver can cancel a booked expense");

  return withTransaction(async (session) => {
    const expense = await ExpenseModel.findById(id).session(session);
    await reverseFor({
      refType: "Expense", refId: expense._id, kinds: ["expense", "reimbursement"], source: { type: "ExpenseCancel", id: expense._id },
      narration: `${expense.number} cancelled: ${text(reason)}`, actor: request.erpUser, session,
    });
    expense.status = "cancelled";
    expense.cancelledReason = text(reason);
    await expense.save({ session });
    return expense;
  });
}

// ═════════════════════════════ MANUAL JOURNALS ═════════════════════════════

async function buildManualLines(rawLines) {
  if (!Array.isArray(rawLines) || rawLines.length < 2) throw new HttpError(400, "A journal needs at least two lines");
  if (rawLines.length > 50) throw new HttpError(400, "Too many lines (max 50)");
  const lines = [];
  for (const raw of rawLines) {
    const debit = round2(num(raw.debit));
    const credit = round2(num(raw.credit));
    if (debit < 0 || credit < 0) throw new HttpError(400, "Amounts cannot be negative");
    if (debit > 0 && credit > 0) throw new HttpError(400, "Each line is either a debit or a credit, not both");
    if (!(debit > 0 || credit > 0)) continue;
    if (!isId(raw.account)) throw new HttpError(400, "Choose an account on every line");
    const account = await AccountModel.findById(raw.account).lean();
    if (!account || !account.isActive) throw new HttpError(400, "An account on this journal is not active");
    if (account.isControl) {
      throw new HttpError(400, `${account.name} is kept automatically from invoices, bills and stock. Use the matching document (return, payment, stock adjustment) instead.`);
    }
    lines.push({ account: account._id, accountCode: account.code, accountName: account.name, debit, credit, note: text(raw.note) });
  }
  if (lines.length < 2) throw new HttpError(400, "A journal needs at least two lines with amounts");
  const totalDebit = round2(lines.reduce((s, l) => s + l.debit, 0));
  const totalCredit = round2(lines.reduce((s, l) => s + l.credit, 0));
  if (Math.abs(totalDebit - totalCredit) > 0.009) throw new HttpError(400, `Debits (${formatInr(totalDebit)}) and credits (${formatInr(totalCredit)}) must be equal`);
  return { lines, total: totalDebit };
}

/** body: { date, branch, narration, lines: [{ account, debit, credit, note }] } */
export async function createManualJournal(request, body) {
  const actor = request.erpUser;
  const date = parseDate(body.date, "Date", new Date());
  assertOpenPeriod(date, await getSettings());
  const narration = text(body.narration);
  if (!narration) throw new HttpError(400, "Explain what this journal is for");
  const { lines, total } = await buildManualLines(body.lines);
  if (isId(body.branch)) assertBranchAccess(request, body.branch);
  const check = await checkApproval("finance.adjustment", actor);

  return withTransaction(async (session) => {
    const [mj] = await ManualJournalModel.create(
      [{
        number: await nextFyNumber("MJ", session, date), date, branch: isId(body.branch) ? body.branch : null,
        narration, lines, total, createdBy: actor._id, createdByName: actor.name,
      }],
      { session }
    );
    if (check.needed) {
      const proposedValue = { Date: date.toLocaleDateString("en-IN"), Narration: narration };
      lines.forEach((l, i) => {
        proposedValue[`${i + 1}. ${l.accountCode} ${l.accountName}`] = l.debit ? `Dr ${formatInr(l.debit)}` : `Cr ${formatInr(l.credit)}`;
      });
      proposedValue.Total = formatInr(total);
      const approval = await submitApproval({
        request, rule: check.rule, type: "finance.adjustment", entityType: "ManualJournal", entityId: mj._id,
        title: `Journal ${mj.number}: ${narration}`.slice(0, 140), summary: `${lines.length} lines · ${formatInr(total)}`,
        proposedValue, payload: { manualJournalId: mj._id }, amount: total, reason: narration, branch: mj.branch, session,
      });
      mj.approval = approval._id;
      await mj.save({ session });
    } else {
      await postManualJournal({ mj, actor, session });
    }
    return mj;
  });
}

async function postManualJournal({ mj, actor, approver = null, session }) {
  const journal = await postJournal({
    date: mj.date, kind: "journal", branch: mj.branch, narration: `${mj.number}: ${mj.narration}`, lines: mj.lines.map((l) => (l.toObject ? l.toObject() : l)),
    ref: { type: "ManualJournal", id: mj._id, number: mj.number }, source: { type: "ManualJournal", id: mj._id },
    auto: false, actor: approver || actor, session, ignoreLock: Boolean(approver),
  });
  mj.status = "posted";
  mj.journal = journal._id;
  await mj.save({ session });
}

export async function reverseManualJournal(request, id, reason) {
  if (!text(reason)) throw new HttpError(400, "Give a reason");
  return withTransaction(async (session) => {
    const mj = await ManualJournalModel.findById(id).session(session);
    if (!mj) throw new HttpError(404, "Journal not found");
    if (mj.status !== "posted") throw new HttpError(409, "Only posted journals can be reversed");
    await reverseFor({
      refType: "ManualJournal", refId: mj._id, kinds: ["journal"], source: { type: "ManualJournalReverse", id: mj._id },
      narration: `${mj.number} reversed: ${text(reason)}`, actor: request.erpUser, session,
    });
    mj.status = "reversed";
    mj.reversedReason = text(reason);
    await mj.save({ session });
    return mj;
  });
}

// ═════════════════════════════ CASH ↔ BANK TRANSFERS ═════════════════════════════

/** body: { from, to, amount, date, reference, narration, branch } e.g. cash deposited in the bank */
export async function createTransfer(request, body) {
  const actor = request.erpUser;
  const from = await loadMoneyAccount(body.from, "account the money leaves");
  const to = await loadMoneyAccount(body.to, "account the money goes to");
  if (String(from._id) === String(to._id)) throw new HttpError(400, "Choose two different accounts");
  const amount = round2(num(body.amount));
  if (!(amount > 0)) throw new HttpError(400, "Enter the amount");
  const date = parseDate(body.date, "Date", new Date());
  if (isId(body.branch)) assertBranchAccess(request, body.branch);
  return withTransaction(async (session) => {
    await assertCashAvailable(from, amount, session);
    return postJournal({
      date, kind: "contra", branch: isId(body.branch) ? body.branch : null,
      narration: text(body.narration) || `${from.name} → ${to.name}${text(body.reference) ? ` (${text(body.reference)})` : ""}`,
      lines: [
        { account: to._id, accountCode: to.code, accountName: to.name, debit: amount, credit: 0 },
        { account: from._id, accountCode: from.code, accountName: from.name, debit: 0, credit: amount },
      ],
      ref: { type: "FundTransfer", number: text(body.reference) }, auto: false, actor, session,
    });
  });
}

// ═════════════════════════════ APPROVAL HANDLERS ═════════════════════════════

export function registerAccountingApprovalHandlers() {
  const loadExpense = async (approval, session) => {
    const doc = await ExpenseModel.findById(approval.payload?.expenseId || approval.entityId).session(session);
    if (!doc) throw new HttpError(404, "The expense for this request no longer exists");
    return doc;
  };
  const expenseStatus = (status) => async ({ approval, session }) => {
    const doc = await loadExpense(approval, session);
    doc.status = status;
    await doc.save({ session });
  };
  registerApprovalHandler("expense.claim", {
    async onApproved({ approval, actor, session }) {
      const expense = await loadExpense(approval, session);
      await postExpense({ expense, actor: { _id: approval.submittedBy, name: approval.submittedByName }, approver: actor, session });
    },
    onRejected: expenseStatus("rejected"),
    onChangesRequested: expenseStatus("changes_requested"),
    onCancelled: expenseStatus("cancelled"),
  });

  const loadMj = async (approval, session) => {
    const doc = await ManualJournalModel.findById(approval.payload?.manualJournalId || approval.entityId).session(session);
    if (!doc) throw new HttpError(404, "The journal for this request no longer exists");
    return doc;
  };
  const mjStatus = (status) => async ({ approval, session }) => {
    const doc = await loadMj(approval, session);
    doc.status = status;
    await doc.save({ session });
  };
  registerApprovalHandler("finance.adjustment", {
    async onApproved({ approval, actor, session }) {
      const mj = await loadMj(approval, session);
      await postManualJournal({ mj, actor: { _id: approval.submittedBy, name: approval.submittedByName }, approver: actor, session });
    },
    onRejected: mjStatus("rejected"),
    onChangesRequested: mjStatus("changes_requested"),
    onCancelled: mjStatus("cancelled"),
  });
}
