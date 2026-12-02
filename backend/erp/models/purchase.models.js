import mongoose from "mongoose";

const ObjectId = mongoose.Schema.Types.ObjectId;
const money = { type: Number, default: 0 };

// Quantities are always in the product's stock unit (product.units.base),
// and unit prices are per stock unit.

const lotInfoSchema = new mongoose.Schema(
  {
    batchNumber: { type: String, default: "" },
    shadeNumber: { type: String, default: "" },
    calibration: { type: String, default: "" },
    lotNumber: { type: String, default: "" },
    bundleNumber: { type: String, default: "" },
    slabNumber: { type: String, default: "" },
    location: { type: String, default: "" },
    condition: { type: String, default: "good" },
  },
  { _id: false }
);

const chargesSchema = new mongoose.Schema(
  { freight: money, loading: money, unloading: money, other: money },
  { _id: false }
);

// Totals shared by orders, invoices and returns
const totalsSchema = new mongoose.Schema(
  {
    gross: money, // quantity × price
    discount: money,
    taxable: money, // gross - discount
    cgst: money,
    sgst: money,
    igst: money,
    tax: money,
    charges: money,
    grandTotal: money,
  },
  { _id: false }
);

const productLine = {
  product: { type: ObjectId, ref: "Product", required: true },
  productName: String,
  sku: String,
  unit: String,
};

// ═════════ Purchase requisition (PR-2026-00001) ═════════
const requisitionSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true },
    branch: { type: ObjectId, ref: "Branch", required: true, index: true },
    warehouse: { type: ObjectId, ref: "Warehouse", required: true },
    requiredBy: { type: Date, default: null },
    priority: { type: String, enum: ["low", "normal", "urgent"], default: "normal" },
    reason: { type: String, default: "", trim: true },
    notes: { type: String, default: "", trim: true },
    preferredSupplier: { type: ObjectId, ref: "Supplier", default: null },
    lines: [{
      ...productLine,
      quantity: { type: Number, required: true, min: 0 },
      estimatedPrice: { type: Number, default: 0 },
      note: { type: String, default: "" },
    }],
    estimatedTotal: money,
    status: {
      type: String,
      enum: ["pending_approval", "changes_requested", "approved", "ordered", "rejected", "cancelled"],
      default: "pending_approval",
      index: true,
    },
    approval: { type: ObjectId, ref: "ApprovalRequest", default: null },
    createdBy: { type: ObjectId, ref: "User", required: true },
    createdByName: String,
  },
  { timestamps: true, optimisticConcurrency: true }
);

// ═════════ Supplier quotation (QTN-2026-00001) ═════════
const quotationSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true },
    requisition: { type: ObjectId, ref: "PurchaseRequisition", default: null, index: true },
    supplier: { type: ObjectId, ref: "Supplier", required: true, index: true },
    supplierName: String,
    supplierRef: { type: String, default: "" }, // supplier's own quotation number
    quotationDate: { type: Date, default: Date.now },
    validUntil: { type: Date, default: null },
    lines: [{
      ...productLine,
      quantity: { type: Number, required: true, min: 0 },
      unitPrice: { type: Number, required: true, min: 0 },
      discountPercent: { type: Number, default: 0 },
      taxRate: { type: Number, default: 18 },
      leadTimeDays: { type: Number, default: null },
      lineTotal: money, // incl. tax
    }],
    freight: money,
    total: money,
    notes: { type: String, default: "" },
    status: { type: String, enum: ["received", "selected", "rejected"], default: "received" },
    createdBy: { type: ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

// ═════════ Purchase order (PO-2026-00001) ═════════
const poLineSchema = new mongoose.Schema({
  ...productLine,
  quantity: { type: Number, required: true, min: 0 },
  unitPrice: { type: Number, required: true, min: 0 },
  discountPercent: { type: Number, default: 0, min: 0, max: 100 },
  taxRate: { type: Number, default: 18, min: 0, max: 100 },
  taxable: money,
  taxAmount: money,
  lineTotal: money,
  receivedQty: { type: Number, default: 0 }, // accepted into stock
  rejectedQty: { type: Number, default: 0 }, // failed quality check
  invoicedQty: { type: Number, default: 0 },
  returnedQty: { type: Number, default: 0 },
});

const purchaseOrderSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true },
    supplier: { type: ObjectId, ref: "Supplier", required: true, index: true },
    supplierName: String,
    branch: { type: ObjectId, ref: "Branch", required: true, index: true },
    warehouse: { type: ObjectId, ref: "Warehouse", required: true },
    requisition: { type: ObjectId, ref: "PurchaseRequisition", default: null, index: true },
    quotation: { type: ObjectId, ref: "SupplierQuotation", default: null },
    orderDate: { type: Date, default: Date.now },
    expectedDate: { type: Date, default: null },
    taxType: { type: String, enum: ["intra", "inter"], default: "intra" }, // CGST+SGST or IGST
    lines: [poLineSchema],
    charges: { type: chargesSchema, default: () => ({}) },
    totals: { type: totalsSchema, default: () => ({}) },
    paymentTermsDays: { type: Number, default: 30 },
    notes: { type: String, default: "" },
    terms: { type: String, default: "" },
    status: {
      type: String,
      enum: ["pending_approval", "changes_requested", "approved", "partially_received", "received", "closed", "rejected", "cancelled"],
      default: "pending_approval",
      index: true,
    },
    approval: { type: ObjectId, ref: "ApprovalRequest", default: null },
    approvedAt: { type: Date, default: null },
    closedReason: { type: String, default: "" },
    createdBy: { type: ObjectId, ref: "User", required: true },
    createdByName: String,
  },
  { timestamps: true, optimisticConcurrency: true }
);

// ═════════ Goods receipt note (GRN-2026-00001) ═════════
const goodsReceiptSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true },
    purchaseOrder: { type: ObjectId, ref: "PurchaseOrder", required: true, index: true },
    poNumber: String,
    supplier: { type: ObjectId, ref: "Supplier", required: true, index: true },
    branch: { type: ObjectId, ref: "Branch", required: true, index: true },
    warehouse: { type: ObjectId, ref: "Warehouse", required: true },
    receivedAt: { type: Date, default: Date.now },
    supplierInvoiceNumber: { type: String, default: "" },
    challanNumber: { type: String, default: "" },
    vehicleNumber: { type: String, default: "" },
    inspectedBy: { type: String, default: "" },
    charges: { type: chargesSchema, default: () => ({}) }, // actual landing costs
    chargesTotal: money,
    lines: [{
      poLine: { type: ObjectId, required: true },
      ...productLine,
      receivedQty: { type: Number, required: true, min: 0 },
      acceptedQty: { type: Number, required: true, min: 0 },
      rejectedQty: { type: Number, default: 0, min: 0 },
      rejectionReason: { type: String, default: "" },
      lotInfo: { type: lotInfoSchema, default: () => ({}) },
      unitPrice: money, // net of discount, before tax
      landedUnitCost: money, // unit price + share of charges
      lot: { type: ObjectId, ref: "StockLot", default: null },
    }],
    totalValue: money, // accepted × landed cost
    notes: { type: String, default: "" },
    createdBy: { type: ObjectId, ref: "User", required: true },
    createdByName: String,
  },
  { timestamps: true }
);

// ═════════ Supplier bill / purchase invoice (PINV-2026-00001) ═════════
const purchaseInvoiceSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true },
    supplier: { type: ObjectId, ref: "Supplier", required: true, index: true },
    supplierName: String,
    purchaseOrder: { type: ObjectId, ref: "PurchaseOrder", default: null, index: true },
    poNumber: String,
    branch: { type: ObjectId, ref: "Branch", default: null, index: true },
    supplierInvoiceNumber: { type: String, required: true, trim: true },
    invoiceDate: { type: Date, required: true },
    dueDate: { type: Date, required: true, index: true },
    taxType: { type: String, enum: ["intra", "inter"], default: "intra" },
    lines: [{
      poLine: { type: ObjectId, default: null },
      ...productLine,
      quantity: { type: Number, required: true, min: 0 },
      unitPrice: { type: Number, required: true, min: 0 },
      discountPercent: { type: Number, default: 0 },
      taxRate: { type: Number, default: 18 },
      taxable: money,
      taxAmount: money,
      lineTotal: money,
      poUnitPrice: { type: Number, default: null },
    }],
    charges: { type: chargesSchema, default: () => ({}) },
    totals: { type: totalsSchema, default: () => ({}) },
    paidAmount: money,
    status: { type: String, enum: ["unpaid", "partially_paid", "paid", "cancelled"], default: "unpaid", index: true },
    matchIssues: [String], // 3-way match warnings (price above PO etc.)
    notes: { type: String, default: "" },
    createdBy: { type: ObjectId, ref: "User", required: true },
    createdByName: String,
    cancelledReason: { type: String, default: "" },
  },
  { timestamps: true, optimisticConcurrency: true }
);
// The same supplier invoice cannot be recorded twice
purchaseInvoiceSchema.index(
  { supplier: 1, supplierInvoiceNumber: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ["unpaid", "partially_paid", "paid"] } } }
);

// ═════════ Supplier payment (PAY-2026-00001) ═════════
const supplierPaymentSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true },
    supplier: { type: ObjectId, ref: "Supplier", required: true, index: true },
    supplierName: String,
    paymentDate: { type: Date, default: Date.now },
    amount: { type: Number, required: true, min: 0 },
    method: { type: String, enum: ["cash", "bank_transfer", "cheque", "upi", "other"], required: true },
    reference: { type: String, default: "" }, // UTR / cheque no.
    autoAllocate: { type: Boolean, default: true }, // pay oldest bills first
    allocations: [{ invoice: { type: ObjectId, ref: "PurchaseInvoice" }, invoiceNumber: String, amount: Number, _id: false }],
    unallocated: money, // advance left with the supplier
    notes: { type: String, default: "" },
    status: {
      type: String,
      enum: ["pending_approval", "changes_requested", "paid", "rejected", "cancelled"],
      default: "pending_approval",
      index: true,
    },
    approval: { type: ObjectId, ref: "ApprovalRequest", default: null },
    paidAt: { type: Date, default: null },
    createdBy: { type: ObjectId, ref: "User", required: true },
    createdByName: String,
  },
  { timestamps: true, optimisticConcurrency: true }
);

// ═════════ Purchase return / debit note (PRET-2026-00001) ═════════
const purchaseReturnSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true },
    supplier: { type: ObjectId, ref: "Supplier", required: true, index: true },
    supplierName: String,
    purchaseOrder: { type: ObjectId, ref: "PurchaseOrder", default: null },
    poNumber: String,
    branch: { type: ObjectId, ref: "Branch", required: true, index: true },
    warehouse: { type: ObjectId, ref: "Warehouse", required: true },
    lines: [{
      ...productLine,
      lot: { type: ObjectId, ref: "StockLot", required: true },
      lotInfo: { type: lotInfoSchema, default: () => ({}) },
      quantity: { type: Number, required: true, min: 0 },
      unitPrice: money,
      taxRate: { type: Number, default: 18 },
      taxable: money,
      taxAmount: money,
      lineTotal: money,
      reason: { type: String, default: "" },
    }],
    totals: { type: totalsSchema, default: () => ({}) },
    taxType: { type: String, enum: ["intra", "inter"], default: "intra" },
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

export const PurchaseRequisitionModel = mongoose.model("PurchaseRequisition", requisitionSchema);
export const SupplierQuotationModel = mongoose.model("SupplierQuotation", quotationSchema);
export const PurchaseOrderModel = mongoose.model("PurchaseOrder", purchaseOrderSchema);
export const GoodsReceiptModel = mongoose.model("GoodsReceipt", goodsReceiptSchema);
export const PurchaseInvoiceModel = mongoose.model("PurchaseInvoice", purchaseInvoiceSchema);
export const SupplierPaymentModel = mongoose.model("SupplierPayment", supplierPaymentSchema);
export const PurchaseReturnModel = mongoose.model("PurchaseReturn", purchaseReturnSchema);
