import mongoose from "mongoose";

const ObjectId = mongoose.Schema.Types.ObjectId;
const money = { type: Number, default: 0 };

const lotInfoSchema = new mongoose.Schema(
  {
    batchNumber: { type: String, default: "" }, shadeNumber: { type: String, default: "" },
    calibration: { type: String, default: "" }, lotNumber: { type: String, default: "" },
    bundleNumber: { type: String, default: "" }, slabNumber: { type: String, default: "" },
    location: { type: String, default: "" }, condition: { type: String, default: "good" },
  },
  { _id: false }
);

const addressSchema = new mongoose.Schema(
  { line1: String, line2: String, city: String, state: String, pincode: String },
  { _id: false }
);

const totalsSchema = new mongoose.Schema(
  {
    gross: money, discount: money, taxable: money, cgst: money, sgst: money, igst: money,
    tax: money, charges: money, roundOff: money, grandTotal: money,
  },
  { _id: false }
);

const chargesSchema = new mongoose.Schema({ delivery: money, loading: money, other: money }, { _id: false });

function permanent(schema, label) {
  schema.pre(
    ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "deleteOne", "deleteMany", "findOneAndDelete"],
    (next) => next(new Error(`${label} are permanent and cannot be changed or deleted.`))
  );
}

// ═════════ Customer ledger (accounts receivable) ═════════
// debit = customer owes more (opening, invoice, refund paid out, receipt cancelled)
// credit = customer owes less (receipt, return/credit note, invoice cancelled)
const customerLedgerSchema = new mongoose.Schema(
  {
    customer: { type: ObjectId, ref: "Customer", required: true, index: true },
    date: { type: Date, default: Date.now, index: true },
    type: { type: String, enum: ["opening", "invoice", "receipt", "return", "refund", "reversal"], required: true },
    debit: { type: Number, default: 0, min: 0 },
    credit: { type: Number, default: 0, min: 0 },
    referenceType: { type: String, default: "" },
    referenceId: { type: ObjectId, default: null },
    referenceNumber: { type: String, default: "" },
    narration: { type: String, default: "" },
    by: { type: ObjectId, ref: "User", default: null },
    byName: { type: String, default: "" },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
customerLedgerSchema.index({ customer: 1, date: 1, _id: 1 });
permanent(customerLedgerSchema, "Ledger entries");

// ═════════ CRM activity ═════════
const customerActivitySchema = new mongoose.Schema(
  {
    customer: { type: ObjectId, ref: "Customer", required: true, index: true },
    type: { type: String, enum: ["note", "call", "visit", "follow_up", "complaint", "feedback"], required: true },
    subject: { type: String, required: true, trim: true },
    notes: { type: String, default: "", trim: true },
    dueDate: { type: Date, default: null, index: true }, // follow-ups
    rating: { type: Number, default: null, min: 1, max: 5 }, // feedback
    status: { type: String, enum: ["open", "done"], default: "open", index: true },
    assignedTo: { type: ObjectId, ref: "User", default: null, index: true },
    closedAt: { type: Date, default: null },
    closingNote: { type: String, default: "" },
    createdBy: { type: ObjectId, ref: "User", required: true },
    createdByName: String,
  },
  { timestamps: true }
);

// Product line shared by quotations and invoices.
// quantity/prices are per STOCK unit; "priceUnitQty" shows the same quantity in the price unit (e.g. sq ft).
const salesLineFields = {
  product: { type: ObjectId, ref: "Product", required: true },
  productName: String,
  sku: String,
  hsnCode: { type: String, default: "" },
  unit: String,
  priceUnit: String,
  priceUnitQty: { type: Number, default: null },
  quantity: { type: Number, required: true, min: 0 },
  listPrice: money, // price-level price per stock unit, before any discount
  unitPrice: { type: Number, required: true, min: 0 },
  discountPercent: { type: Number, default: 0, min: 0, max: 100 },
  taxRate: { type: Number, default: 18 },
  taxable: money,
  taxAmount: money,
  lineTotal: money,
  note: { type: String, default: "" },
};

// ═════════ Sales quotation (SQ-2026-00001) ═════════
const salesQuotationSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true },
    branch: { type: ObjectId, ref: "Branch", required: true, index: true },
    customer: { type: ObjectId, ref: "Customer", default: null, index: true },
    prospect: { name: { type: String, default: "" }, mobile: { type: String, default: "" } },
    priceLevel: { type: String, default: "retail" },
    salesperson: { type: ObjectId, ref: "User", default: null },
    salespersonName: { type: String, default: "" },
    quotationDate: { type: Date, default: Date.now },
    validUntil: { type: Date, default: null },
    taxType: { type: String, enum: ["intra", "inter"], default: "intra" },
    lines: [salesLineFields],
    charges: { type: chargesSchema, default: () => ({}) },
    totals: { type: totalsSchema, default: () => ({}) },
    notes: { type: String, default: "" },
    terms: { type: String, default: "" },
    status: { type: String, enum: ["open", "converted", "lost", "cancelled"], default: "open", index: true },
    lostReason: { type: String, default: "" },
    invoice: { type: ObjectId, ref: "SalesInvoice", default: null },
    createdBy: { type: ObjectId, ref: "User", required: true },
    createdByName: String,
  },
  { timestamps: true }
);

// ═════════ Sales invoice (INV/26-27/00001) ═════════
const invoiceLineSchema = new mongoose.Schema({
  ...salesLineFields,
  lot: { type: ObjectId, ref: "StockLot", required: true },
  lotInfo: { type: lotInfoSchema, default: () => ({}) },
  costPrice: money, // lot cost per stock unit at the time of sale (for profit)
  returnedQty: { type: Number, default: 0 },
});

const salesInvoiceSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true },
    branch: { type: ObjectId, ref: "Branch", required: true, index: true },
    warehouse: { type: ObjectId, ref: "Warehouse", required: true },
    channel: { type: String, enum: ["pos", "invoice", "order"], default: "invoice" },
    salesOrder: { type: ObjectId, ref: "SalesOrder", default: null, index: true }, // Phase 6: invoice made at dispatch
    delivery: { type: ObjectId, ref: "Delivery", default: null },

    customer: { type: ObjectId, ref: "Customer", default: null, index: true },
    customerName: { type: String, default: "" },
    customerMobile: { type: String, default: "" },
    customerGstin: { type: String, default: "" },
    billingAddress: { type: addressSchema, default: () => ({}) },
    deliveryAddress: { type: addressSchema, default: () => ({}) },
    priceLevel: { type: String, default: "retail" },

    salesperson: { type: ObjectId, ref: "User", default: null, index: true },
    salespersonName: { type: String, default: "" },
    commissionRate: { type: Number, default: 0 },
    commissionAmount: money,

    invoiceDate: { type: Date, default: Date.now, index: true },
    dueDate: { type: Date, default: null, index: true },
    taxType: { type: String, enum: ["intra", "inter"], default: "intra" },
    placeOfSupply: { type: String, default: "" },

    lines: [invoiceLineSchema],
    charges: { type: chargesSchema, default: () => ({}) },
    totals: { type: totalsSchema, default: () => ({}) },
    costTotal: money, // for gross profit

    paidAmount: money,
    creditedAmount: money, // reduced by sales returns (credit notes)
    returnedAmount: money,
    status: {
      type: String,
      enum: ["pending_approval", "changes_requested", "unpaid", "partially_paid", "paid", "rejected", "cancelled"],
      default: "unpaid",
      index: true,
    },
    returnStatus: { type: String, enum: ["none", "partial", "full"], default: "none" },

    discountValue: money, // total discount given below list price
    approval: { type: ObjectId, ref: "ApprovalRequest", default: null },
    mixedShades: { type: Boolean, default: false },
    mixedShadesApprovedBy: { type: String, default: "" },

    quotation: { type: ObjectId, ref: "SalesQuotation", default: null },
    notes: { type: String, default: "" },
    cancelledReason: { type: String, default: "" },
    postedAt: { type: Date, default: null },
    createdBy: { type: ObjectId, ref: "User", required: true },
    createdByName: String,
  },
  { timestamps: true, optimisticConcurrency: true }
);
salesInvoiceSchema.index({ status: 1, invoiceDate: -1 });

// ═════════ Customer receipt (RCPT/26-27/00001) ═════════
const customerReceiptSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true },
    customer: { type: ObjectId, ref: "Customer", default: null, index: true }, // null only for walk-in invoices
    customerName: { type: String, default: "" },
    branch: { type: ObjectId, ref: "Branch", default: null, index: true },
    receiptDate: { type: Date, default: Date.now, index: true },
    amount: { type: Number, required: true, min: 0 },
    method: { type: String, enum: ["cash", "upi", "card", "bank_transfer", "cheque", "other"], required: true },
    reference: { type: String, default: "" },
    allocations: [{ invoice: { type: ObjectId, ref: "SalesInvoice" }, invoiceNumber: String, amount: Number, _id: false }],
    unallocated: money, // advance the customer can use on later invoices
    notes: { type: String, default: "" },
    status: { type: String, enum: ["posted", "cancelled"], default: "posted", index: true },
    cancelledReason: { type: String, default: "" },
    createdBy: { type: ObjectId, ref: "User", required: true },
    createdByName: String,
  },
  { timestamps: true, optimisticConcurrency: true }
);

// ═════════ Sales return / credit note (SRN/26-27/00001) ═════════
const salesReturnSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true },
    invoice: { type: ObjectId, ref: "SalesInvoice", required: true, index: true },
    invoiceNumber: String,
    customer: { type: ObjectId, ref: "Customer", default: null, index: true },
    customerName: String,
    branch: { type: ObjectId, ref: "Branch", required: true, index: true },
    warehouse: { type: ObjectId, ref: "Warehouse", required: true },
    lines: [{
      invoiceLine: { type: ObjectId, required: true },
      product: { type: ObjectId, ref: "Product" },
      productName: String,
      sku: String,
      unit: String,
      lotInfo: { type: lotInfoSchema, default: () => ({}) },
      quantity: { type: Number, required: true, min: 0 },
      condition: { type: String, enum: ["good", "damaged"], default: "good" },
      taxable: money,
      taxAmount: money,
      lineTotal: money,
      costPrice: money,
    }],
    totals: { type: totalsSchema, default: () => ({}) },
    creditToInvoice: money, // part of the credit note that reduces the invoice's balance
    creditToAccount: money, // the rest: becomes customer credit (advance) or is refunded
    refund: {
      amount: money,
      method: { type: String, default: "" },
      reference: { type: String, default: "" },
    },
    commissionReversal: money,
    delivery: { type: ObjectId, ref: "Delivery", default: null }, // goods refused at the door (Phase 6)
    reason: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ["pending_approval", "changes_requested", "completed", "rejected", "cancelled"],
      default: "pending_approval",
      index: true,
    },
    approval: { type: ObjectId, ref: "ApprovalRequest", default: null },
    completedAt: { type: Date, default: null },
    createdBy: { type: ObjectId, ref: "User", required: true },
    createdByName: String,
  },
  { timestamps: true, optimisticConcurrency: true }
);

export const CustomerLedgerModel = mongoose.model("CustomerLedger", customerLedgerSchema);
export const CustomerActivityModel = mongoose.model("CustomerActivity", customerActivitySchema);
export const SalesQuotationModel = mongoose.model("SalesQuotation", salesQuotationSchema);
export const SalesInvoiceModel = mongoose.model("SalesInvoice", salesInvoiceSchema);
export const CustomerReceiptModel = mongoose.model("CustomerReceipt", customerReceiptSchema);
export const SalesReturnModel = mongoose.model("SalesReturn", salesReturnSchema);
