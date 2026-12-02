import mongoose from "mongoose";
import {
  AccountModel, JournalModel, AccountingSettingsModel, DEBIT_NATURE,
} from "../models/accounting.models.js";
import { SalesInvoiceModel, CustomerReceiptModel, SalesReturnModel, CustomerLedgerModel } from "../models/sales.models.js";
import { PurchaseInvoiceModel, SupplierPaymentModel, PurchaseReturnModel } from "../models/purchase.models.js";
import SupplierLedgerModel from "../models/supplierLedger.model.js";
import StockMovementModel from "../models/stockMovement.model.js";
import SupplierModel from "../models/supplier.model.js";
import CustomerModel from "../../models/customer.model.js";
import { nextFyNumber } from "../utils/sequence.js";
import { HttpError } from "../utils/http.js";

// ─────────────────────────────────────────────────────────────
// Double-entry bookkeeping.
//
// Most journals are written AUTOMATICALLY from three places that already
// record every business event:
//   • postCustomerLedger  (salesService)    → sales, receipts, returns, refunds
//   • postLedger          (purchaseService) → supplier bills, payments, debit notes
//   • postMovement        (stockService)    → stock value: cost of sales, GRN, adjustments
// So the customer/supplier/stock records and the books always agree.
// ─────────────────────────────────────────────────────────────

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));

// ═════════════════════════════ CHART OF ACCOUNTS ═════════════════════════════

const A = (code, name, type, group, extra = {}) => ({ code, name, type, group, ...extra });

export const DEFAULT_ACCOUNTS = [
  // Assets
  A("1000", "Cash in hand", "asset", "Cash & bank", { kind: "cash", systemKey: "CASH" }),
  A("1010", "Bank account", "asset", "Cash & bank", { kind: "bank", systemKey: "BANK" }),
  A("1100", "Customers (receivable)", "asset", "Current assets", { systemKey: "AR", isControl: true }),
  A("1200", "Stock in godowns", "asset", "Current assets", { systemKey: "INVENTORY", isControl: true }),
  A("1210", "Stock in transit", "asset", "Current assets", { systemKey: "TRANSIT", isControl: true }),
  A("1300", "Input CGST", "asset", "Duties & taxes", { systemKey: "INPUT_CGST" }),
  A("1301", "Input SGST", "asset", "Duties & taxes", { systemKey: "INPUT_SGST" }),
  A("1302", "Input IGST", "asset", "Duties & taxes", { systemKey: "INPUT_IGST" }),
  A("1400", "Advances & deposits", "asset", "Current assets"),
  A("1410", "Employee advances", "asset", "Current assets", { systemKey: "EMP_ADVANCE", isControl: true }),
  A("1500", "Furniture & fixtures", "asset", "Fixed assets"),
  A("1510", "Vehicles", "asset", "Fixed assets"),
  A("1520", "Computers & equipment", "asset", "Fixed assets"),
  A("1999", "Suspense", "asset", "Current assets", { systemKey: "SUSPENSE" }),
  // Liabilities
  A("2000", "Suppliers (payable)", "liability", "Current liabilities", { systemKey: "AP", isControl: true }),
  A("2100", "Goods received, bill pending", "liability", "Current liabilities", { systemKey: "GRNI", isControl: true }),
  A("2200", "Output CGST", "liability", "Duties & taxes", { systemKey: "OUTPUT_CGST" }),
  A("2201", "Output SGST", "liability", "Duties & taxes", { systemKey: "OUTPUT_SGST" }),
  A("2202", "Output IGST", "liability", "Duties & taxes", { systemKey: "OUTPUT_IGST" }),
  A("2300", "Staff reimbursements payable", "liability", "Current liabilities", { systemKey: "STAFF_PAYABLE" }),
  A("2310", "Salaries payable", "liability", "Current liabilities", { systemKey: "SALARY_PAYABLE", isControl: true }),
  A("2320", "PF payable", "liability", "Statutory dues", { systemKey: "PF_PAYABLE" }),
  A("2330", "ESI payable", "liability", "Statutory dues", { systemKey: "ESI_PAYABLE" }),
  A("2340", "Professional tax payable", "liability", "Statutory dues", { systemKey: "PT_PAYABLE" }),
  A("2350", "TDS payable", "liability", "Statutory dues", { systemKey: "TDS_PAYABLE" }),
  A("2400", "Loans", "liability", "Loans"),
  // Equity
  A("3000", "Owner's capital", "equity", "Capital", { systemKey: "CAPITAL" }),
  A("3100", "Drawings", "equity", "Capital"),
  A("3900", "Opening balance equity", "equity", "Capital", { systemKey: "OBE" }),
  // Income
  A("4000", "Sales", "income", "Sales", { systemKey: "SALES", isControl: true }),
  A("4010", "Sales returns", "income", "Sales", { systemKey: "SALES_RETURNS", isControl: true }),
  A("4100", "Delivery & loading charges", "income", "Other income", { systemKey: "DELIVERY_INCOME" }),
  A("4200", "Round off", "income", "Other income", { systemKey: "ROUND_OFF" }),
  A("4300", "Other income", "income", "Other income", { systemKey: "OTHER_INCOME" }),
  // Direct costs
  A("5000", "Cost of goods sold", "expense", "Direct costs", { systemKey: "COGS", isControl: true }),
  A("5010", "Purchase price difference", "expense", "Direct costs", { systemKey: "PPV", isControl: true }),
  A("5020", "Stock gain / loss", "expense", "Direct costs", { systemKey: "STOCK_ADJ", isControl: true }),
  A("5030", "Freight inward", "expense", "Direct costs"),
  // Indirect expenses (these are the expense categories)
  A("6000", "Rent", "expense", "Indirect expenses"),
  A("6010", "Salaries & wages", "expense", "Indirect expenses", { systemKey: "SALARIES" }),
  A("6011", "Employer PF & ESI", "expense", "Indirect expenses", { systemKey: "EMPLOYER_CONTRIB" }),
  A("6020", "Electricity & water", "expense", "Indirect expenses"),
  A("6030", "Telephone & internet", "expense", "Indirect expenses"),
  A("6040", "Fuel & vehicle running", "expense", "Indirect expenses"),
  A("6050", "Loading & labour", "expense", "Indirect expenses"),
  A("6060", "Repairs & maintenance", "expense", "Indirect expenses"),
  A("6070", "Office & stationery", "expense", "Indirect expenses"),
  A("6080", "Tea & refreshments", "expense", "Indirect expenses"),
  A("6090", "Travel", "expense", "Indirect expenses"),
  A("6100", "Marketing & advertising", "expense", "Indirect expenses"),
  A("6110", "Bank charges", "expense", "Indirect expenses"),
  A("6120", "Commission paid", "expense", "Indirect expenses", { systemKey: "COMMISSION" }),
  A("6900", "Miscellaneous expenses", "expense", "Indirect expenses"),
];

export const METHODS = { cash: "Cash", upi: "UPI", card: "Card", bank_transfer: "Bank transfer", cheque: "Cheque", other: "Other" };

let systemCache = null;

/** After a backup restore the account ids may differ: forget the cached system accounts. */
export function resetAccountingCache() {
  systemCache = null;
}

/** Creates missing default accounts and settings. Never changes what an admin edited. */
export async function ensureAccountingDefaults({ backfill = true } = {}) {
  try {
    const result = await AccountModel.bulkWrite(DEFAULT_ACCOUNTS.map((a) => ({
      updateOne: {
        filter: { code: a.code },
        update: { $setOnInsert: { kind: "", systemKey: null, isControl: false, ...a, isActive: true } },
        upsert: true,
      },
    })));
    if (result.upsertedCount) console.log(`ERP: created ${result.upsertedCount} default account(s)`);
    await tagSystemAccounts();
    systemCache = null;
    const accounts = await systemAccounts();
    await AccountingSettingsModel.updateOne(
      { key: "main" },
      {
        $setOnInsert: {
          key: "main",
          methodAccounts: {
            cash: accounts.CASH._id, upi: accounts.BANK._id, card: accounts.BANK._id,
            bank_transfer: accounts.BANK._id, cheque: accounts.BANK._id, other: accounts.BANK._id,
          },
        },
      },
      { upsert: true }
    );
    if (backfill) {
      const settings = await getSettings();
      if (!settings.backfilledAt) {
        const counts = await backfillJournals();
        await AccountingSettingsModel.collection.updateOne({ key: "main" }, { $set: { backfilledAt: new Date() } });
        const posted = Object.values(counts).reduce((s, n) => s + n, 0);
        if (posted) console.log(`ERP: posted ${posted} earlier transaction(s) into the books`, counts);
      }
    }
  } catch (error) {
    console.error("ERP: failed to set up accounting:", error?.message || error);
  }
}

/** Gives built-in codes their systemKey when the account existed before that key was introduced. */
async function tagSystemAccounts() {
  for (const a of DEFAULT_ACCOUNTS.filter((x) => x.systemKey)) {
    const taken = await AccountModel.exists({ systemKey: a.systemKey });
    if (!taken) await AccountModel.updateOne({ code: a.code, $or: [{ systemKey: null }, { systemKey: { $exists: false } }] }, { $set: { systemKey: a.systemKey } });
  }
}

/** { AR: account, SALES: account, ... } for automatic postings. */
export async function systemAccounts() {
  if (systemCache) return systemCache;
  let list = await AccountModel.find({ systemKey: { $type: "string" } }).lean();
  if (list.length < DEFAULT_ACCOUNTS.filter((a) => a.systemKey).length) {
    await AccountModel.bulkWrite(DEFAULT_ACCOUNTS.filter((a) => a.systemKey).map((a) => ({
      updateOne: { filter: { code: a.code }, update: { $setOnInsert: { kind: "", isControl: false, ...a, isActive: true } }, upsert: true },
    })));
    await tagSystemAccounts();
    list = await AccountModel.find({ systemKey: { $type: "string" } }).lean();
  }
  systemCache = Object.fromEntries(list.map((a) => [a.systemKey, a]));
  return systemCache;
}

export async function getSettings(session = null) {
  let settings = await AccountingSettingsModel.findOne({ key: "main" }).session(session).lean();
  if (!settings) {
    const acc = await systemAccounts();
    settings = { methodAccounts: { cash: acc.CASH._id, upi: acc.BANK._id, card: acc.BANK._id, bank_transfer: acc.BANK._id, cheque: acc.BANK._id, other: acc.BANK._id }, lockDate: null };
  }
  return settings;
}

/** The cash/bank account a payment method goes to (Settings → payment accounts). */
export async function moneyAccountFor(method, session = null) {
  const settings = await getSettings(session);
  const id = settings.methodAccounts?.[method];
  if (id) {
    const account = await AccountModel.findById(id).session(session).lean();
    if (account) return account;
  }
  const acc = await systemAccounts();
  return method === "cash" ? acc.CASH : acc.BANK;
}

const endOfDay = (d) => {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
};

export function assertOpenPeriod(date, settings) {
  if (settings?.lockDate && new Date(date) <= endOfDay(settings.lockDate)) {
    const locked = new Date(settings.lockDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
    throw new HttpError(409, `The books are locked up to ${locked}. Use a later date or ask the accountant to unlock.`);
  }
}

// ═════════════════════════════ POSTING ═════════════════════════════

const line = (account, debit, credit, party = null, note = "") => ({
  account: account._id, accountCode: account.code, accountName: account.name,
  debit: round2(debit), credit: round2(credit),
  party: party ? { type: party.type || "", id: party.id || null, name: party.name || "" } : { type: "", id: null, name: "" },
  note,
});

/** Debit or credit an amount depending on its sign (used for movement values etc.) */
const signed = (account, amount, party, note) => (amount >= 0 ? line(account, amount, 0, party, note) : line(account, 0, -amount, party, note));

/** Adds a round-off line so tiny paisa differences never block a posting. */
async function balance(lines) {
  const acc = await systemAccounts();
  const diff = round2(lines.reduce((s, l) => s + l.debit - l.credit, 0));
  if (Math.abs(diff) >= 0.005) {
    const target = Math.abs(diff) <= 1 ? acc.ROUND_OFF : acc.SUSPENSE;
    lines.push(diff > 0 ? line(target, 0, diff) : line(target, -diff, 0));
  }
  return lines;
}

/**
 * Writes one balanced journal. Idempotent: a second call with the same source returns the first journal.
 * Lines with zero amount are dropped.
 */
export async function postJournal({
  date = new Date(), kind, branch = null, narration = "", lines, ref = {}, source = {}, reversalOf = null,
  auto = true, actor = null, session = null, ignoreLock = false,
}) {
  if (source?.id) {
    const existing = await JournalModel.findOne({ "source.type": source.type, "source.id": source.id }).session(session);
    if (existing) return existing;
  }
  const clean = lines
    .map((l) => ({ ...l, debit: round2(l.debit), credit: round2(l.credit) }))
    .filter((l) => l.debit > 0.004 || l.credit > 0.004);
  if (clean.length < 2) return null; // nothing to book (e.g. zero-cost stock)
  const debit = round2(clean.reduce((s, l) => s + l.debit, 0));
  const credit = round2(clean.reduce((s, l) => s + l.credit, 0));
  if (Math.abs(debit - credit) > 0.009) throw new HttpError(400, `Journal does not balance: debit ${debit}, credit ${credit}`);
  if (!ignoreLock) assertOpenPeriod(date, await getSettings(session));

  const [journal] = await JournalModel.create(
    [{
      number: await nextFyNumber("JV", session, new Date(date)),
      date, kind, branch: branch || null, narration, lines: clean, total: debit,
      ref: { type: ref.type || "", id: ref.id || null, number: ref.number || "" },
      source: { type: source.type || "", id: source.id || null },
      reversalOf, auto, createdBy: actor?._id || null, createdByName: actor?.name || "",
    }],
    { session }
  );
  return journal;
}

/**
 * Posts the mirror image of every journal of a document (all kinds given) as ONE reversal journal.
 * Returns null if there was nothing to reverse.
 */
export async function reverseFor({ refType, refId, kinds, date = new Date(), source, narration, actor = null, session = null, ignoreLock = false }) {
  const originals = await JournalModel.find({ "ref.type": refType, "ref.id": refId, kind: { $in: kinds }, reversalOf: null }).session(session).lean();
  if (!originals.length) return null;
  const lines = originals.flatMap((j) => j.lines.map((l) => ({ ...l, debit: l.credit, credit: l.debit })));
  return postJournal({
    date, kind: "reversal", branch: originals[0].branch, narration, lines, ref: originals[0].ref, source,
    reversalOf: originals[0]._id, actor, session, ignoreLock,
  });
}

// ── Hook 1: customer account entries (also walk-in sales, which have no customer ledger) ──
/**
 * entry: { type, debit, credit, referenceType, referenceId, referenceNumber, customer, customerName, date, narration }
 */
export async function journalForCustomerEntry(entry, { actor = null, session = null, ignoreLock = false } = {}) {
  const acc = await systemAccounts();
  const refId = entry.referenceId;
  const source = { type: `cust.${entry.type}`, id: refId };
  const ref = { type: entry.referenceType, id: refId, number: entry.referenceNumber };
  const common = { date: entry.date || new Date(), ref, source, actor, session, ignoreLock };
  let defaultName = entry.customerName || "";
  if (!defaultName && entry.customer) {
    const c = await CustomerModel.findById(entry.customer).select("name businessName").session(session).lean();
    defaultName = c?.businessName || c?.name || "";
  }
  const party = (name) => ({ type: entry.customer ? "Customer" : "", id: entry.customer || null, name: name || defaultName || "Walk-in" });

  switch (entry.type) {
    case "opening": {
      const amount = round2(entry.debit - entry.credit);
      return postJournal({ ...common, kind: "opening", narration: `Customer opening balance ${entry.referenceNumber}`,
        lines: [signed(acc.AR, amount, party(entry.customerName)), signed(acc.OBE, -amount)] });
    }
    case "invoice": {
      const inv = await SalesInvoiceModel.findById(refId).session(session).lean();
      if (!inv) return null;
      const t = inv.totals;
      const p = party(inv.customerName);
      return postJournal({
        ...common, kind: "sales", branch: inv.branch, narration: `Sale ${inv.number} to ${inv.customerName}`,
        lines: await balance([
          line(acc.AR, entry.debit, 0, p),
          line(acc.SALES, 0, t.taxable),
          line(acc.OUTPUT_CGST, 0, t.cgst), line(acc.OUTPUT_SGST, 0, t.sgst), line(acc.OUTPUT_IGST, 0, t.igst),
          line(acc.DELIVERY_INCOME, 0, t.charges),
        ]),
      });
    }
    case "receipt": {
      const rec = await CustomerReceiptModel.findById(refId).session(session).lean();
      if (!rec) return null;
      const money = await moneyAccountFor(rec.method, session);
      return postJournal({
        ...common, kind: "receipt", branch: rec.branch, narration: `Received from ${rec.customerName} (${rec.number}, ${rec.method.replace("_", " ")}${rec.reference ? ` ${rec.reference}` : ""})`,
        lines: [line(money, entry.credit, 0), line(acc.AR, 0, entry.credit, party(rec.customerName))],
      });
    }
    case "return": {
      const ret = await SalesReturnModel.findById(refId).session(session).lean();
      if (!ret) return null;
      const t = ret.totals;
      return postJournal({
        ...common, kind: "sales_return", branch: ret.branch, narration: `Credit note ${ret.number} on ${ret.invoiceNumber}`,
        lines: await balance([
          line(acc.SALES_RETURNS, t.taxable, 0),
          line(acc.OUTPUT_CGST, t.cgst, 0), line(acc.OUTPUT_SGST, t.sgst, 0), line(acc.OUTPUT_IGST, t.igst, 0),
          line(acc.AR, 0, entry.credit, party(ret.customerName)),
        ]),
      });
    }
    case "refund": {
      const ret = await SalesReturnModel.findById(refId).session(session).lean();
      if (!ret) return null;
      const money = await moneyAccountFor(ret.refund?.method || "cash", session);
      return postJournal({
        ...common, kind: "refund", branch: ret.branch, narration: `Refund on ${ret.number} (${ret.refund?.method || ""})`,
        lines: [line(acc.AR, entry.debit, 0, party(ret.customerName)), line(money, 0, entry.debit)],
      });
    }
    case "reversal": {
      const kinds = entry.referenceType === "SalesInvoice" ? ["sales"] : entry.referenceType === "CustomerReceipt" ? ["receipt"] : [];
      const reversed = kinds.length
        ? await reverseFor({ refType: entry.referenceType, refId, kinds, date: common.date, source, narration: entry.narration, actor, session, ignoreLock })
        : null;
      if (reversed) return reversed;
      const amount = round2(entry.debit - entry.credit);
      return postJournal({ ...common, kind: "reversal", narration: entry.narration, lines: [signed(acc.AR, amount, party()), signed(acc.SUSPENSE, -amount)] });
    }
    default:
      return null;
  }
}

// ── Hook 2: supplier account entries ──
export async function journalForSupplierEntry(entry, { actor = null, session = null, ignoreLock = false } = {}) {
  const acc = await systemAccounts();
  const refId = entry.referenceId;
  const source = { type: `supp.${entry.type}`, id: refId };
  const ref = { type: entry.referenceType, id: refId, number: entry.referenceNumber };
  const common = { date: entry.date || new Date(), ref, source, actor, session, ignoreLock };
  let defaultName = entry.supplierName || "";
  if (!defaultName && entry.supplier) defaultName = (await SupplierModel.findById(entry.supplier).select("name").session(session).lean())?.name || "";
  const party = (name) => ({ type: "Supplier", id: entry.supplier, name: name || defaultName });

  switch (entry.type) {
    case "opening": {
      const owed = round2(entry.credit - entry.debit);
      return postJournal({ ...common, kind: "opening", narration: `Supplier opening balance ${entry.referenceNumber}`,
        lines: [signed(acc.AP, -owed, party(entry.supplierName)), signed(acc.OBE, owed)] });
    }
    case "bill": {
      const bill = await PurchaseInvoiceModel.findById(refId).session(session).lean();
      if (!bill) return null;
      const t = bill.totals;
      return postJournal({
        ...common, kind: "purchase", branch: bill.branch, narration: `Bill ${bill.supplierInvoiceNumber} from ${bill.supplierName} (${bill.number})`,
        lines: await balance([
          line(acc.GRNI, round2(t.taxable + (t.charges || 0)), 0),
          line(acc.INPUT_CGST, t.cgst, 0), line(acc.INPUT_SGST, t.sgst, 0), line(acc.INPUT_IGST, t.igst, 0),
          line(acc.AP, 0, entry.credit, party(bill.supplierName)),
        ]),
      });
    }
    case "payment": {
      const pay = await SupplierPaymentModel.findById(refId).session(session).lean();
      if (!pay) return null;
      const money = await moneyAccountFor(pay.method, session);
      return postJournal({
        ...common, kind: "payment", narration: `Paid ${pay.supplierName} (${pay.number}, ${pay.method.replace("_", " ")}${pay.reference ? ` ${pay.reference}` : ""})`,
        lines: [line(acc.AP, entry.debit, 0, party(pay.supplierName)), line(money, 0, entry.debit)],
      });
    }
    case "return": {
      const ret = await PurchaseReturnModel.findById(refId).session(session).lean();
      if (!ret) return null;
      const t = ret.totals;
      return postJournal({
        ...common, kind: "purchase_return", branch: ret.branch, narration: `Debit note ${ret.number} to ${ret.supplierName}`,
        lines: await balance([
          line(acc.AP, entry.debit, 0, party(ret.supplierName)),
          line(acc.INPUT_CGST, 0, t.cgst), line(acc.INPUT_SGST, 0, t.sgst), line(acc.INPUT_IGST, 0, t.igst),
          line(acc.PPV, 0, t.taxable), // stock leaves at its cost (see the stock journal); the difference stays here
        ]),
      });
    }
    case "reversal": {
      const reversed = entry.referenceType === "PurchaseInvoice"
        ? await reverseFor({ refType: "PurchaseInvoice", refId, kinds: ["purchase"], date: common.date, source, narration: entry.narration, actor, session, ignoreLock })
        : null;
      if (reversed) return reversed;
      const owed = round2(entry.credit - entry.debit);
      return postJournal({ ...common, kind: "reversal", narration: entry.narration, lines: [signed(acc.AP, -owed, party()), signed(acc.SUSPENSE, owed)] });
    }
    default:
      return null;
  }
}

// ── Hook 3: stock value ──
// value > 0 → stock went up (Dr Stock), value < 0 → stock went down (Cr Stock); the other side depends on why.
const MOVEMENT_COUNTER = {
  opening: "OBE",
  adjustment_in: "STOCK_ADJ", adjustment_out: "STOCK_ADJ", count_in: "STOCK_ADJ", count_out: "STOCK_ADJ", write_off: "STOCK_ADJ",
  transfer_out: "TRANSIT", transfer_in: "TRANSIT",
  purchase_in: "GRNI",
  purchase_return_out: "PPV",
  sale_out: "COGS", sales_return_in: "COGS", sale_cancel_in: "COGS",
  // damage_out / damage_in move value between two lots of the same godown: nothing to book
};

export async function journalForMovement(movement, { session = null, ignoreLock = true } = {}) {
  const key = MOVEMENT_COUNTER[movement.type];
  const value = round2(movement.value);
  if (!key || Math.abs(value) < 0.005) return null;
  const acc = await systemAccounts();
  return postJournal({
    date: movement.createdAt || new Date(), kind: "stock", branch: movement.branch,
    narration: movement.reason || movement.type,
    lines: [signed(acc.INVENTORY, value), signed(acc[key], -value)],
    ref: { type: movement.referenceType, id: movement.referenceId, number: movement.referenceNumber },
    source: { type: "StockMovement", id: movement._id },
    actor: movement.by ? { _id: movement.by, name: movement.byName } : null,
    session, ignoreLock, // stock moves "now"; never block a sale/receipt because of the lock date
  });
}

// ═════════════════════════════ HISTORY SYNC ═════════════════════════════

/**
 * Posts everything recorded before accounting existed (or anything missed).
 * Safe to run any number of times: each source is posted only once.
 */
export async function backfillJournals() {
  const counts = { customer: 0, walkIn: 0, supplier: 0, stock: 0 };
  const opts = { ignoreLock: true };
  // every call below is made only when the source has no journal yet, so a result means "newly posted"
  const posted = async (fn, key) => {
    if (await fn()) counts[key] += 1;
  };
  const exists = async (type, id) => JournalModel.exists({ "source.type": type, "source.id": id });

  // Registered customers: straight from their permanent ledger
  for await (const e of CustomerLedgerModel.find().sort({ date: 1, _id: 1 }).lean().cursor()) {
    if (await exists(`cust.${e.type}`, e.referenceId)) continue;
    await posted(() => journalForCustomerEntry(e, opts), "customer");
  }

  // Walk-in sales have no customer ledger: rebuild their entries from the documents
  for await (const inv of SalesInvoiceModel.find({ customer: null, postedAt: { $ne: null } }).sort({ invoiceDate: 1 }).lean().cursor()) {
    const base = { customer: null, customerName: inv.customerName, referenceType: "SalesInvoice", referenceId: inv._id, referenceNumber: inv.number };
    if (!(await exists("cust.invoice", inv._id))) await posted(() => journalForCustomerEntry({ ...base, type: "invoice", debit: inv.totals.grandTotal, credit: 0, date: inv.invoiceDate }, opts), "walkIn");
    if (inv.status === "cancelled" && !(await exists("cust.reversal", inv._id))) {
      await posted(() => journalForCustomerEntry({ ...base, type: "reversal", debit: 0, credit: inv.totals.grandTotal, date: inv.updatedAt, narration: `Invoice ${inv.number} cancelled` }, opts), "walkIn");
    }
  }
  for await (const r of CustomerReceiptModel.find({ customer: null }).sort({ receiptDate: 1 }).lean().cursor()) {
    const base = { customer: null, customerName: r.customerName, referenceType: "CustomerReceipt", referenceId: r._id, referenceNumber: r.number };
    if (!(await exists("cust.receipt", r._id))) await posted(() => journalForCustomerEntry({ ...base, type: "receipt", debit: 0, credit: r.amount, date: r.receiptDate }, opts), "walkIn");
    if (r.status === "cancelled" && !(await exists("cust.reversal", r._id))) {
      await posted(() => journalForCustomerEntry({ ...base, type: "reversal", debit: r.amount, credit: 0, date: r.updatedAt, narration: `Receipt ${r.number} cancelled` }, opts), "walkIn");
    }
  }
  for await (const ret of SalesReturnModel.find({ customer: null, status: "completed" }).sort({ completedAt: 1 }).lean().cursor()) {
    const base = { customer: null, customerName: ret.customerName, referenceType: "SalesReturn", referenceId: ret._id, referenceNumber: ret.number, date: ret.completedAt };
    if (!(await exists("cust.return", ret._id))) await posted(() => journalForCustomerEntry({ ...base, type: "return", debit: 0, credit: ret.totals.grandTotal }, opts), "walkIn");
    if (ret.refund?.amount > 0 && !(await exists("cust.refund", ret._id))) await posted(() => journalForCustomerEntry({ ...base, type: "refund", debit: ret.refund.amount, credit: 0 }, opts), "walkIn");
  }

  for await (const e of SupplierLedgerModel.find().sort({ date: 1, _id: 1 }).lean().cursor()) {
    if (await exists(`supp.${e.type}`, e.referenceId)) continue;
    await posted(() => journalForSupplierEntry(e, opts), "supplier");
  }

  for await (const m of StockMovementModel.find().sort({ createdAt: 1, _id: 1 }).lean().cursor()) {
    if (!MOVEMENT_COUNTER[m.type] || (await exists("StockMovement", m._id))) continue;
    await posted(() => journalForMovement(m), "stock");
  }
  return counts;
}

// ═════════════════════════════ BALANCES & REPORTS ═════════════════════════════

/** Natural balance: positive = normal side (debit for assets/expenses, credit for the rest). */
export const naturalBalance = (type, debit, credit) => round2(DEBIT_NATURE.includes(type) ? debit - credit : credit - debit);

/** Map(accountId -> { debit, credit }) for journals in [from, to] (either may be null), optional branch. */
export async function accountTotals({ from = null, to = null, branch = null, accounts = null, session = null } = {}) {
  const match = {};
  if (from || to) match.date = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
  if (branch) match.branch = oid(branch);
  const pipeline = [{ $match: match }, { $unwind: "$lines" }];
  if (accounts) pipeline.push({ $match: { "lines.account": { $in: accounts.map(oid) } } });
  pipeline.push({ $group: { _id: "$lines.account", debit: { $sum: "$lines.debit" }, credit: { $sum: "$lines.credit" } } });
  const rows = await JournalModel.aggregate(pipeline).session(session);
  return new Map(rows.map((r) => [String(r._id), { debit: round2(r.debit), credit: round2(r.credit) }]));
}

/** Current balance of one account (natural side). */
export async function accountBalance(accountId, session = null) {
  const account = await AccountModel.findById(accountId).session(session).lean();
  const t = (await accountTotals({ accounts: [accountId], session })).get(String(accountId)) || { debit: 0, credit: 0 };
  return naturalBalance(account.type, t.debit, t.credit);
}

/** Refuses to take more cash out of a cash box than is in it. */
export async function assertCashAvailable(account, amount, session = null) {
  if (account.kind !== "cash") return;
  const available = await accountBalance(account._id, session);
  if (available + 0.005 < amount) {
    throw new HttpError(409, `Only ₹${available.toLocaleString("en-IN")} in ${account.name}. Record the cash coming in first, or pay from another account.`);
  }
}

export async function trialBalance({ asOf = null } = {}) {
  const [accounts, totals] = await Promise.all([AccountModel.find().sort({ code: 1 }).lean(), accountTotals({ to: asOf })]);
  const rows = accounts
    .map((a) => {
      const t = totals.get(String(a._id)) || { debit: 0, credit: 0 };
      const net = round2(t.debit - t.credit);
      return { _id: a._id, code: a.code, name: a.name, type: a.type, group: a.group, debit: net > 0 ? net : 0, credit: net < 0 ? -net : 0 };
    })
    .filter((r) => r.debit || r.credit);
  const debit = round2(rows.reduce((s, r) => s + r.debit, 0));
  const credit = round2(rows.reduce((s, r) => s + r.credit, 0));
  return { asOf, rows, debit, credit, balanced: Math.abs(debit - credit) < 0.01 };
}

function groupRows(accounts, totals, types) {
  const groups = new Map();
  for (const a of accounts.filter((x) => types.includes(x.type))) {
    const t = totals.get(String(a._id));
    if (!t) continue;
    const amount = naturalBalance(a.type, t.debit, t.credit);
    if (Math.abs(amount) < 0.005) continue;
    if (!groups.has(a.group)) groups.set(a.group, { group: a.group, type: a.type, total: 0, accounts: [] });
    const g = groups.get(a.group);
    g.accounts.push({ _id: a._id, code: a.code, name: a.name, amount });
    g.total = round2(g.total + amount);
  }
  return [...groups.values()];
}

/** Profit & loss for a period. Sales returns are negative income. */
export async function profitAndLoss({ from, to, branch = null }) {
  const [accounts, totals] = await Promise.all([AccountModel.find({ type: { $in: ["income", "expense"] } }).sort({ code: 1 }).lean(), accountTotals({ from, to, branch })]);
  const groups = groupRows(accounts, totals, ["income", "expense"]);
  const sum = (name) => groups.find((g) => g.group === name)?.total || 0;
  const income = groups.filter((g) => g.type === "income");
  const expenses = groups.filter((g) => g.type === "expense");
  const netSales = sum("Sales");
  const directCosts = sum("Direct costs");
  const grossProfit = round2(netSales - directCosts);
  const otherIncome = round2(income.filter((g) => g.group !== "Sales").reduce((s, g) => s + g.total, 0));
  const indirect = round2(expenses.filter((g) => g.group !== "Direct costs").reduce((s, g) => s + g.total, 0));
  return {
    from, to, branch, income, expenses, netSales, directCosts, grossProfit, otherIncome, indirectExpenses: indirect,
    netProfit: round2(grossProfit + otherIncome - indirect),
    grossMarginPercent: netSales > 0 ? round2((grossProfit / netSales) * 100) : null,
  };
}

export async function balanceSheet({ asOf = null } = {}) {
  const [accounts, totals] = await Promise.all([AccountModel.find().sort({ code: 1 }).lean(), accountTotals({ to: asOf })]);
  const assets = groupRows(accounts, totals, ["asset"]);
  const liabilities = groupRows(accounts, totals, ["liability"]);
  const equity = groupRows(accounts, totals, ["equity"]);
  const pl = accounts.filter((a) => ["income", "expense"].includes(a.type)).reduce((s, a) => {
    const t = totals.get(String(a._id));
    if (!t) return s;
    return s + (a.type === "income" ? t.credit - t.debit : -(t.debit - t.credit));
  }, 0);
  const totalAssets = round2(assets.reduce((s, g) => s + g.total, 0));
  const totalLiabilities = round2(liabilities.reduce((s, g) => s + g.total, 0));
  const totalEquity = round2(equity.reduce((s, g) => s + g.total, 0) + pl);
  return {
    asOf, assets, liabilities, equity, profitToDate: round2(pl),
    totalAssets, totalLiabilities, totalEquity,
    difference: round2(totalAssets - totalLiabilities - totalEquity),
  };
}

/** GST: output tax collected vs input credit, per month (business timezone). */
export async function gstSummary({ from, to }) {
  const acc = await systemAccounts();
  const keys = ["OUTPUT_CGST", "OUTPUT_SGST", "OUTPUT_IGST", "INPUT_CGST", "INPUT_SGST", "INPUT_IGST"];
  const byId = Object.fromEntries(keys.map((k) => [String(acc[k]._id), k]));
  const rows = await JournalModel.aggregate([
    { $match: { date: { $gte: from, $lte: to } } },
    { $unwind: "$lines" },
    { $match: { "lines.account": { $in: keys.map((k) => acc[k]._id) } } },
    {
      $group: {
        _id: { month: { $dateToString: { format: "%Y-%m", date: "$date", timezone: process.env.BUSINESS_TIMEZONE || "Asia/Kolkata" } }, account: "$lines.account" },
        debit: { $sum: "$lines.debit" }, credit: { $sum: "$lines.credit" },
      },
    },
  ]);
  const months = new Map();
  for (const r of rows) {
    const key = byId[String(r._id.account)];
    if (!months.has(r._id.month)) months.set(r._id.month, { month: r._id.month, output: { cgst: 0, sgst: 0, igst: 0 }, input: { cgst: 0, sgst: 0, igst: 0 } });
    const m = months.get(r._id.month);
    const [side, tax] = key.toLowerCase().split("_");
    m[side][tax] = round2(side === "output" ? r.credit - r.debit : r.debit - r.credit);
  }
  const list = [...months.values()].sort((a, b) => a.month.localeCompare(b.month)).map((m) => {
    const output = round2(m.output.cgst + m.output.sgst + m.output.igst);
    const input = round2(m.input.cgst + m.input.sgst + m.input.igst);
    return { ...m, outputTotal: output, inputTotal: input, netPayable: round2(output - input) };
  });
  const sum = (f) => round2(list.reduce((s, m) => s + f(m), 0));
  return { from, to, months: list, outputTotal: sum((m) => m.outputTotal), inputTotal: sum((m) => m.inputTotal), netPayable: sum((m) => m.netPayable) };
}

/** Statement of one account with running balance. party = { type, id } to see one customer/supplier/staff. */
export async function accountLedger({ accountId, from = null, to = null, partyId = null }) {
  if (!isId(accountId)) throw new HttpError(400, "Choose an account");
  const account = await AccountModel.findById(accountId).lean();
  if (!account) throw new HttpError(404, "Account not found");
  const accId = oid(accountId);
  const lineMatch = { "lines.account": accId, ...(partyId ? { "lines.party.id": oid(partyId) } : {}) };

  let opening = 0;
  if (from) {
    const [row] = await JournalModel.aggregate([
      { $match: { date: { $lt: from } } }, { $unwind: "$lines" }, { $match: lineMatch },
      { $group: { _id: null, debit: { $sum: "$lines.debit" }, credit: { $sum: "$lines.credit" } } },
    ]);
    opening = row ? naturalBalance(account.type, row.debit, row.credit) : 0;
  }
  const dateMatch = from || to ? { date: { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) } } : {};
  const rows = await JournalModel.aggregate([
    { $match: { ...dateMatch, "lines.account": accId } },
    { $sort: { date: 1, _id: 1 } },
    { $limit: 5000 },
    { $unwind: "$lines" }, { $match: lineMatch },
    {
      $group: {
        _id: "$_id", number: { $first: "$number" }, date: { $first: "$date" }, kind: { $first: "$kind" }, narration: { $first: "$narration" },
        ref: { $first: "$ref" }, party: { $first: "$lines.party.name" }, debit: { $sum: "$lines.debit" }, credit: { $sum: "$lines.credit" },
      },
    },
    { $sort: { date: 1, _id: 1 } },
  ]);
  let running = opening;
  const entries = rows.map((r) => {
    running = round2(running + naturalBalance(account.type, r.debit, r.credit));
    return { ...r, debit: round2(r.debit), credit: round2(r.credit), balance: running };
  });
  return {
    account, opening, entries, closing: running,
    totalDebit: round2(entries.reduce((s, e) => s + e.debit, 0)), totalCredit: round2(entries.reduce((s, e) => s + e.credit, 0)),
  };
}

export { round2 };
