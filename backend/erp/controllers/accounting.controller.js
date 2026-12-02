import mongoose from "mongoose";
import { AccountModel, JournalModel, AccountingSettingsModel, ManualJournalModel, ACCOUNT_TYPES } from "../models/accounting.models.js";
import { HttpError, ok } from "../utils/http.js";
import { logAudit } from "../utils/audit.js";
import { getPagination, paginated, escapeRegex } from "../utils/pagination.js";
import { assertBranchAccess } from "../utils/branchScope.js";
import { formatInr } from "../utils/money.js";
import { withTransaction } from "../utils/transaction.js";
import * as acct from "../services/accountingService.js";
import * as exp from "../services/expenseService.js";
import { cancelApproval } from "../services/approvalEngine.js";

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));
const text = (v) => String(v ?? "").trim();
const audit = (request, action, entity, description, extra = {}) =>
  logAudit(request, { action, module: "accounting", entityType: entity?.constructor?.modelName || extra.entityType || "", entityId: entity?._id, description, ...extra });

function dateParam(value, endOfDay = false) {
  if (!value) return null;
  const d = new Date(endOfDay ? `${value}T23:59:59.999` : `${value}T00:00:00.000`);
  if (Number.isNaN(d.getTime())) throw new HttpError(400, `Invalid date ${value}`);
  return d;
}

function monthStart() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

// ═════════════════════════════ ACCOUNTS ═════════════════════════════

// GET /accounting/accounts?type=&kind=money|expense&active=1
export async function listAccounts(request, response) {
  const q = request.query;
  const filter = {};
  if (ACCOUNT_TYPES.includes(q.type)) filter.type = q.type;
  if (q.kind === "money") filter.kind = { $in: ["cash", "bank"] };
  if (q.kind === "expense") Object.assign(filter, { type: "expense", isControl: false });
  if (q.active === "1") filter.isActive = true;
  const [accounts, totals] = await Promise.all([AccountModel.find(filter).sort({ code: 1 }).lean(), acct.accountTotals()]);
  return ok(response, accounts.map((a) => {
    const t = totals.get(String(a._id)) || { debit: 0, credit: 0 };
    return { ...a, balance: acct.naturalBalance(a.type, t.debit, t.credit) };
  }));
}

// GET /accounting/accounts/options — expense categories + cash/bank accounts (for expense forms)
export async function accountOptions(request, response) {
  const [categories, money] = await Promise.all([
    AccountModel.find({ type: "expense", isControl: false, isActive: true }).select("code name group").sort({ code: 1 }).lean(),
    AccountModel.find({ kind: { $in: ["cash", "bank"] }, isActive: true }).select("code name kind").sort({ code: 1 }).lean(),
  ]);
  return ok(response, { categories, money });
}

function accountFields(body, partial = false) {
  const out = {};
  if (!partial || body.name !== undefined) {
    out.name = text(body.name);
    if (!out.name) throw new HttpError(400, "Enter the account name");
  }
  for (const f of ["group", "description"]) if (body[f] !== undefined) out[f] = text(body[f]);
  if (body.bank) out.bank = { bankName: text(body.bank.bankName), accountNumber: text(body.bank.accountNumber), ifsc: text(body.bank.ifsc).toUpperCase() };
  if (body.isActive !== undefined) out.isActive = Boolean(body.isActive);
  return out;
}

// POST /accounting/accounts { code, name, type, group, kind, bank, openingBalance, openingDate }
export async function createAccount(request, response) {
  const body = request.body || {};
  const code = text(body.code);
  if (!/^\d{3,6}$/.test(code)) throw new HttpError(400, "Account code must be 3-6 digits (e.g. 1020 for a second bank)");
  if (!ACCOUNT_TYPES.includes(body.type)) throw new HttpError(400, "Choose the account type");
  const kind = ["cash", "bank"].includes(body.kind) ? body.kind : "";
  if (kind && body.type !== "asset") throw new HttpError(400, "Cash and bank accounts are assets");
  const fields = accountFields(body);
  if (!fields.group) fields.group = kind ? "Cash & bank" : { asset: "Current assets", liability: "Current liabilities", equity: "Capital", income: "Other income", expense: "Indirect expenses" }[body.type];
  const opening = acct.round2(Number(body.openingBalance) || 0);
  if (opening < 0) throw new HttpError(400, "Opening balance cannot be negative");

  const account = await withTransaction(async (session) => {
    const [doc] = await AccountModel.create([{ ...fields, code, type: body.type, kind, createdBy: request.erpUser._id }], { session });
    if (opening > 0) {
      if (!kind) throw new HttpError(400, "Opening balances can be entered here only for cash and bank accounts. Use a journal for others.");
      const a = await acct.systemAccounts();
      await acct.postJournal({
        date: dateParam(body.openingDate) || new Date(), kind: "opening", narration: `Opening balance of ${doc.name}`,
        lines: [
          { account: doc._id, accountCode: doc.code, accountName: doc.name, debit: opening, credit: 0 },
          { account: a.OBE._id, accountCode: a.OBE.code, accountName: a.OBE.name, debit: 0, credit: opening },
        ],
        ref: { type: "Account", id: doc._id, number: doc.code }, source: { type: "AccountOpening", id: doc._id },
        auto: false, actor: request.erpUser, session,
      });
    }
    return doc;
  });
  await audit(request, "accounting.account_create", account, `Added account ${account.code} ${account.name}${opening ? ` with opening ${formatInr(opening)}` : ""}`);
  return ok(response, account, `${account.name} added`, 201);
}

export async function updateAccount(request, response) {
  if (!isId(request.params.id)) throw new HttpError(400, "Invalid account");
  const account = await AccountModel.findById(request.params.id);
  if (!account) throw new HttpError(404, "Account not found");
  const fields = accountFields(request.body || {}, true);
  if (fields.isActive === false) {
    if (account.systemKey) throw new HttpError(409, "Built-in accounts cannot be switched off");
    const balance = await acct.accountBalance(account._id);
    if (Math.abs(balance) > 0.005) throw new HttpError(409, `${account.name} still has a balance of ${formatInr(balance)}. Bring it to zero first.`);
  }
  if (account.systemKey && fields.group && fields.group !== account.group) throw new HttpError(409, "The group of a built-in account cannot be changed");
  const before = { name: account.name, group: account.group, isActive: account.isActive };
  Object.assign(account, fields);
  await account.save();
  await audit(request, "accounting.account_update", account, `Updated account ${account.code} ${account.name}`, { before, after: fields });
  return ok(response, account, `${account.name} saved`);
}

// GET /accounting/accounts/:id/ledger?from=&to=&party=
export async function getLedger(request, response) {
  const q = request.query;
  return ok(response, await acct.accountLedger({ accountId: request.params.id, from: dateParam(q.from), to: dateParam(q.to, true), partyId: isId(q.party) ? q.party : null }));
}

// ═════════════════════════════ JOURNALS (day book) ═════════════════════════════

// GET /accounting/journals?kind=&from=&to=&search=&account=&hideStock=1
export async function listJournals(request, response) {
  const q = request.query;
  const { page, limit, skip } = getPagination(q, 30);
  const filter = {};
  if (q.kind) filter.kind = q.kind.includes(",") ? { $in: q.kind.split(",") } : q.kind;
  else if (q.hideStock === "1") filter.kind = { $ne: "stock" };
  if (isId(q.account)) filter["lines.account"] = q.account;
  if (q.from || q.to) filter.date = { ...(q.from ? { $gte: dateParam(q.from) } : {}), ...(q.to ? { $lte: dateParam(q.to, true) } : {}) };
  if (q.search) {
    const regex = new RegExp(escapeRegex(q.search), "i");
    filter.$or = [{ number: regex }, { narration: regex }, { "ref.number": regex }, { "lines.party.name": regex }];
  }
  const [items, total] = await Promise.all([
    JournalModel.find(filter).sort({ date: -1, _id: -1 }).skip(skip).limit(limit).populate("branch", "name code").lean(),
    JournalModel.countDocuments(filter),
  ]);
  return ok(response, paginated(items, total, page, limit));
}

export async function getJournal(request, response) {
  if (!isId(request.params.id)) throw new HttpError(400, "Invalid journal");
  const journal = await JournalModel.findById(request.params.id).populate("branch", "name code").lean();
  if (!journal) throw new HttpError(404, "Journal not found");
  const reversals = await JournalModel.find({ reversalOf: journal._id }).select("number date narration").lean();
  const original = journal.reversalOf ? await JournalModel.findById(journal.reversalOf).select("number date narration").lean() : null;
  return ok(response, { ...journal, reversals, original });
}

// ═════════════════════════════ MANUAL JOURNALS ═════════════════════════════

export async function listManualJournals(request, response) {
  const q = request.query;
  const { page, limit, skip } = getPagination(q);
  const filter = {};
  if (q.status) filter.status = q.status;
  if (q.search) filter.$or = [{ number: new RegExp(escapeRegex(q.search), "i") }, { narration: new RegExp(escapeRegex(q.search), "i") }];
  const [items, total] = await Promise.all([
    ManualJournalModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    ManualJournalModel.countDocuments(filter),
  ]);
  return ok(response, paginated(items, total, page, limit));
}

export async function getManualJournal(request, response) {
  if (!isId(request.params.id)) throw new HttpError(400, "Invalid journal");
  const doc = await ManualJournalModel.findById(request.params.id).populate("approval", "requestNumber status history").populate("journal", "number").lean();
  if (!doc) throw new HttpError(404, "Journal not found");
  return ok(response, doc);
}

export async function postManualJournal(request, response) {
  const mj = await exp.createManualJournal(request, request.body || {});
  await audit(request, mj.status === "posted" ? "accounting.journal" : "accounting.journal_request", mj, `${mj.status === "posted" ? "Posted" : "Requested"} journal ${mj.number} (${formatInr(mj.total)}): ${mj.narration}`, { status: mj.status === "posted" ? "success" : "pending" });
  return ok(response, { _id: mj._id, number: mj.number, status: mj.status }, mj.status === "posted" ? `${mj.number} posted` : `${mj.number} sent for approval`, 201);
}

export async function postCancelManualJournal(request, response) {
  const doc = await ManualJournalModel.findById(request.params.id);
  if (!doc) throw new HttpError(404, "Journal not found");
  if (!["pending_approval", "changes_requested"].includes(doc.status) || !doc.approval) throw new HttpError(409, "Only journals waiting for approval can be cancelled. Reverse a posted journal instead.");
  await cancelApproval(request, doc.approval, request.body?.reason);
  return ok(response, { _id: doc._id, status: "cancelled" }, `${doc.number} cancelled`);
}

export async function postReverseManualJournal(request, response) {
  const mj = await exp.reverseManualJournal(request, request.params.id, request.body?.reason);
  await audit(request, "accounting.journal_reverse", mj, `Reversed journal ${mj.number}: ${mj.reversedReason}`);
  return ok(response, { _id: mj._id, status: mj.status }, `${mj.number} reversed`);
}

// ═════════════════════════════ TRANSFERS ═════════════════════════════

export async function postTransfer(request, response) {
  const journal = await exp.createTransfer(request, request.body || {});
  await audit(request, "accounting.transfer", journal, `${journal.number}: ${journal.narration} ${formatInr(journal.total)}`, { entityType: "Journal" });
  return ok(response, { _id: journal._id, number: journal.number }, `Transfer of ${formatInr(journal.total)} recorded`, 201);
}

// ═════════════════════════════ SETTINGS ═════════════════════════════

export async function getAccountingSettings(request, response) {
  const settings = await AccountingSettingsModel.findOne({ key: "main" }).populate(Object.keys(acct.METHODS).map((m) => `methodAccounts.${m}`).join(" "), "code name kind").lean();
  const [journals, accounts] = await Promise.all([JournalModel.estimatedDocumentCount(), AccountModel.estimatedDocumentCount()]);
  return ok(response, { ...settings, journals, accounts });
}

// PATCH /accounting/settings { methodAccounts: { cash: id, ... }, lockDate }
export async function updateAccountingSettings(request, response) {
  const body = request.body || {};
  const can = (p) => request.erpUser.isSuperAdmin || request.erpPermissions.has(p);
  const set = {};
  if (body.methodAccounts) {
    if (!can("accounting.edit")) throw new HttpError(403, "You cannot change payment accounts");
    for (const method of Object.keys(acct.METHODS)) {
      if (body.methodAccounts[method] === undefined) continue;
      const account = await exp.loadMoneyAccount(body.methodAccounts[method], `account for ${acct.METHODS[method]}`);
      set[`methodAccounts.${method}`] = account._id;
    }
  }
  if (body.lockDate !== undefined) {
    if (!can("accounting.approve")) throw new HttpError(403, "Only an accounting approver can lock or unlock the books");
    const lockDate = body.lockDate ? dateParam(body.lockDate) : null;
    if (lockDate && lockDate > new Date()) throw new HttpError(400, "You cannot lock a future date");
    set.lockDate = lockDate;
    set.lockedByName = request.erpUser.name;
  }
  if (!Object.keys(set).length) throw new HttpError(400, "Nothing to change");
  const before = await AccountingSettingsModel.findOne({ key: "main" }).lean();
  await AccountingSettingsModel.updateOne({ key: "main" }, { $set: set }, { upsert: true });
  await audit(request, "accounting.settings", null, set.lockDate !== undefined
    ? (set.lockDate ? `Locked the books up to ${body.lockDate}` : "Unlocked the books")
    : "Changed payment method accounts", { entityType: "AccountingSettings", before: { lockDate: before?.lockDate, methodAccounts: before?.methodAccounts }, after: set });
  return ok(response, null, "Settings saved");
}

// POST /accounting/sync — post anything missing from the books (earlier phases)
export async function postSync(request, response) {
  const counts = await acct.backfillJournals();
  const total = Object.values(counts).reduce((s, n) => s + n, 0);
  await audit(request, "accounting.sync", null, `Synced books: ${total} new journal(s)`, { entityType: "Journal", after: counts });
  return ok(response, counts, total ? `${total} missing entr${total === 1 ? "y" : "ies"} posted` : "The books were already complete");
}

// ═════════════════════════════ REPORTS ═════════════════════════════

export async function trialBalanceReport(request, response) {
  return ok(response, await acct.trialBalance({ asOf: dateParam(request.query.asOf, true) }));
}

export async function profitLossReport(request, response) {
  const q = request.query;
  if (isId(q.branch)) assertBranchAccess(request, q.branch);
  return ok(response, await acct.profitAndLoss({ from: dateParam(q.from) || monthStart(), to: dateParam(q.to, true) || new Date(), branch: isId(q.branch) ? q.branch : null }));
}

export async function balanceSheetReport(request, response) {
  return ok(response, await acct.balanceSheet({ asOf: dateParam(request.query.asOf, true) }));
}

export async function gstReport(request, response) {
  const q = request.query;
  return ok(response, await acct.gstSummary({ from: dateParam(q.from) || monthStart(), to: dateParam(q.to, true) || new Date() }));
}

// GET /accounting/summary — cash & bank, receivable/payable, this month's profit
export async function accountingSummary(request, response) {
  const a = await acct.systemAccounts();
  const [accounts, totals, pl, settings] = await Promise.all([
    AccountModel.find({ $or: [{ kind: { $in: ["cash", "bank"] } }, { systemKey: { $in: ["AR", "AP", "STAFF_PAYABLE", "GRNI", "INVENTORY"] } }] }).sort({ code: 1 }).lean(),
    acct.accountTotals(),
    acct.profitAndLoss({ from: monthStart(), to: new Date() }),
    acct.getSettings(),
  ]);
  const bal = (acc) => {
    const t = totals.get(String(acc._id)) || { debit: 0, credit: 0 };
    return acct.naturalBalance(acc.type, t.debit, t.credit);
  };
  const money = accounts.filter((x) => x.kind).map((x) => ({ _id: x._id, code: x.code, name: x.name, kind: x.kind, balance: bal(x), isActive: x.isActive }));
  const byKey = (key) => bal(accounts.find((x) => x.systemKey === key) || a[key]);
  return ok(response, {
    money, cashAndBank: acct.round2(money.reduce((s, m) => s + m.balance, 0)),
    receivable: byKey("AR"), payable: byKey("AP"), staffPayable: byKey("STAFF_PAYABLE"), billsPending: byKey("GRNI"), stockValue: byKey("INVENTORY"),
    month: { netSales: pl.netSales, grossProfit: pl.grossProfit, expenses: pl.indirectExpenses, netProfit: pl.netProfit },
    lockDate: settings.lockDate,
  });
}
