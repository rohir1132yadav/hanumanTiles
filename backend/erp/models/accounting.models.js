import mongoose from "mongoose";

// ─────────────────────────────────────────────────────────────
// Phase 7: double-entry accounting.
//
//   Account        - chart of accounts (Cash, Bank, Customers, Sales, Rent...)
//   Journal        - one balanced entry (total debit = total credit). PERMANENT:
//                    mistakes are corrected with a reversal, never by editing.
//   AccountingSettings - which account each payment method uses, lock date
//   Expense        - expense voucher / staff claim (EXP/26-27/00001)
//   ManualJournal  - a journal typed by the accountant, posted after approval
// ─────────────────────────────────────────────────────────────

const ObjectId = mongoose.Schema.Types.ObjectId;
const money = { type: Number, default: 0 };

export const ACCOUNT_TYPES = ["asset", "liability", "equity", "income", "expense"];
// Natural side: assets & expenses grow with debits; the others with credits.
export const DEBIT_NATURE = ["asset", "expense"];

const accountSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: ACCOUNT_TYPES, required: true, index: true },
    group: { type: String, required: true, trim: true }, // e.g. "Cash & bank", "Indirect expenses"
    kind: { type: String, enum: ["", "cash", "bank"], default: "" }, // money accounts
    systemKey: { type: String, default: null }, // used by automatic postings (AR, SALES, COGS...)
    isControl: { type: Boolean, default: false }, // fed only by automatic postings
    isActive: { type: Boolean, default: true },
    description: { type: String, default: "" },
    bank: {
      bankName: { type: String, default: "" },
      accountNumber: { type: String, default: "" },
      ifsc: { type: String, default: "" },
    },
    branch: { type: ObjectId, ref: "Branch", default: null }, // e.g. a branch's own cash box
    createdBy: { type: ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);
accountSchema.index({ systemKey: 1 }, { unique: true, partialFilterExpression: { systemKey: { $type: "string" } } });

const journalLineSchema = new mongoose.Schema(
  {
    account: { type: ObjectId, ref: "Account", required: true },
    accountCode: String,
    accountName: String,
    debit: { type: Number, default: 0, min: 0 },
    credit: { type: Number, default: 0, min: 0 },
    // sub-ledger: which customer / supplier / staff member this line is about
    party: {
      type: { type: String, default: "" }, // Customer | Supplier | User | ""
      id: { type: ObjectId, default: null },
      name: { type: String, default: "" },
    },
    note: { type: String, default: "" },
  },
  { _id: false }
);

export const JOURNAL_KINDS = [
  "sales", "sales_return", "receipt", "refund", "purchase", "purchase_return", "payment",
  "stock", "opening", "reversal", "expense", "reimbursement", "journal", "contra",
  "payroll", "salary_payment", "advance", "statutory", // Phase 8
];

const journalSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true }, // JV/26-27/00001
    date: { type: Date, required: true, index: true },
    kind: { type: String, enum: JOURNAL_KINDS, required: true, index: true },
    branch: { type: ObjectId, ref: "Branch", default: null, index: true },
    narration: { type: String, default: "" },
    lines: { type: [journalLineSchema], validate: (v) => Array.isArray(v) && v.length >= 2 },
    total: money, // = total debit = total credit
    // The business document this is about (invoice, bill, expense...)
    ref: {
      type: { type: String, default: "" },
      id: { type: ObjectId, default: null },
      number: { type: String, default: "" },
    },
    // What created it (a ledger entry, a stock movement, an expense event). Unique, so nothing is posted twice.
    source: {
      type: { type: String, default: "" },
      id: { type: ObjectId, default: null },
    },
    reversalOf: { type: ObjectId, ref: "Journal", default: null, index: true },
    auto: { type: Boolean, default: true },
    createdBy: { type: ObjectId, ref: "User", default: null },
    createdByName: { type: String, default: "" },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
journalSchema.index({ "source.type": 1, "source.id": 1 }, { unique: true, partialFilterExpression: { "source.id": { $type: "objectId" } } });
journalSchema.index({ "ref.type": 1, "ref.id": 1 });
journalSchema.index({ "lines.account": 1, date: 1 });
journalSchema.pre(
  ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "deleteOne", "deleteMany", "findOneAndDelete"],
  (next) => next(new Error("Journal entries are permanent. Post a reversal instead."))
);

const settingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: "main", unique: true },
    // payment method -> money account
    methodAccounts: {
      cash: { type: ObjectId, ref: "Account", default: null },
      upi: { type: ObjectId, ref: "Account", default: null },
      card: { type: ObjectId, ref: "Account", default: null },
      bank_transfer: { type: ObjectId, ref: "Account", default: null },
      cheque: { type: ObjectId, ref: "Account", default: null },
      other: { type: ObjectId, ref: "Account", default: null },
    },
    lockDate: { type: Date, default: null }, // nothing can be posted on or before this date
    lockedByName: { type: String, default: "" },
    backfilledAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// ═════════ Expense (EXP/26-27/00001) ═════════
// paidBy "account": paid from a cash/bank account now.
// paidBy "staff":   a staff member paid from their own pocket → reimbursed later.
const expenseSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true },
    branch: { type: ObjectId, ref: "Branch", required: true, index: true },
    expenseDate: { type: Date, required: true, index: true },
    category: { type: ObjectId, ref: "Account", required: true, index: true }, // an expense account
    categoryName: String,
    description: { type: String, required: true, trim: true },
    payee: { type: String, default: "", trim: true }, // shop / vendor
    vendorGstin: { type: String, default: "", trim: true, uppercase: true },
    billNumber: { type: String, default: "", trim: true },
    amount: { type: Number, required: true, min: 0 }, // before GST
    gstRate: { type: Number, default: 0 },
    interState: { type: Boolean, default: false },
    gstAmount: money,
    gstClaimable: { type: Boolean, default: false }, // input credit only with the vendor's GSTIN
    total: { type: Number, required: true, min: 0 },
    paidBy: { type: String, enum: ["account", "staff"], required: true },
    paidFrom: { type: ObjectId, ref: "Account", default: null },
    paymentMethod: { type: String, default: "cash" },
    reference: { type: String, default: "" },
    claimant: { type: ObjectId, ref: "User", default: null, index: true },
    claimantName: { type: String, default: "" },
    attachments: [{ type: String }],
    status: {
      type: String,
      // approved = staff claim approved, waiting to be reimbursed; paid = settled
      enum: ["pending_approval", "changes_requested", "approved", "paid", "rejected", "cancelled"],
      default: "pending_approval",
      index: true,
    },
    approval: { type: ObjectId, ref: "ApprovalRequest", default: null },
    postedAt: { type: Date, default: null },
    reimbursedAt: { type: Date, default: null },
    reimbursedFrom: { type: ObjectId, ref: "Account", default: null },
    reimbursedByName: { type: String, default: "" },
    cancelledReason: { type: String, default: "" },
    createdBy: { type: ObjectId, ref: "User", required: true, index: true },
    createdByName: String,
  },
  { timestamps: true, optimisticConcurrency: true }
);

// ═════════ Manual journal (MJ/26-27/00001) ═════════
const manualJournalSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true },
    date: { type: Date, required: true },
    branch: { type: ObjectId, ref: "Branch", default: null },
    narration: { type: String, required: true, trim: true },
    lines: [journalLineSchema],
    total: money,
    status: {
      type: String,
      enum: ["pending_approval", "changes_requested", "posted", "reversed", "rejected", "cancelled"],
      default: "pending_approval",
      index: true,
    },
    approval: { type: ObjectId, ref: "ApprovalRequest", default: null },
    journal: { type: ObjectId, ref: "Journal", default: null },
    reversedReason: { type: String, default: "" },
    createdBy: { type: ObjectId, ref: "User", required: true },
    createdByName: String,
  },
  { timestamps: true, optimisticConcurrency: true }
);

export const AccountModel = mongoose.model("Account", accountSchema);
export const JournalModel = mongoose.model("Journal", journalSchema);
export const AccountingSettingsModel = mongoose.model("AccountingSettings", settingsSchema);
export const ExpenseModel = mongoose.model("Expense", expenseSchema);
export const ManualJournalModel = mongoose.model("ManualJournal", manualJournalSchema);
