import mongoose from "mongoose";

const ObjectId = mongoose.Schema.Types.ObjectId;

// Lot identity typed in by the user (for stock that has no lot yet)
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
    manufacturingDate: { type: Date, default: null },
    slabLengthMm: { type: Number, default: null },
    slabWidthMm: { type: Number, default: null },
    thicknessMm: { type: Number, default: null },
  },
  { _id: false }
);

// ── Stock adjustment (ADJ-2026-00001) ──
// Types:
//   opening   - first stock entry (in)
//   increase  - found / correction (in)
//   decrease  - loss / correction (out)
//   damage    - good -> damaged (breakage). Same batch & shade, condition changes.
//   write_off - remove damaged stock (out)
//   count     - differences from a physical stock count (in or out per line)
const adjustmentLineSchema = new mongoose.Schema({
  product: { type: ObjectId, ref: "Product", required: true },
  productName: String,
  sku: String,
  unit: String,
  lot: { type: ObjectId, ref: "StockLot", default: null }, // existing lot
  lotInfo: { type: lotInfoSchema, default: () => ({}) }, // identity (copied from lot, or new)
  direction: { type: String, enum: ["in", "out"], required: true },
  quantity: { type: Number, required: true, min: 0 },
  unitCost: { type: Number, default: 0 },
  value: { type: Number, default: 0 },
  note: { type: String, default: "" },
});

const stockAdjustmentSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true },
    warehouse: { type: ObjectId, ref: "Warehouse", required: true, index: true },
    branch: { type: ObjectId, ref: "Branch", required: true, index: true },
    type: { type: String, enum: ["opening", "increase", "decrease", "damage", "write_off", "count"], required: true },
    reason: { type: String, required: true, trim: true },
    notes: { type: String, default: "", trim: true },
    lines: { type: [adjustmentLineSchema], default: [] },
    totalValue: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ["pending_approval", "changes_requested", "applied", "rejected", "cancelled"],
      default: "pending_approval",
      index: true,
    },
    approval: { type: ObjectId, ref: "ApprovalRequest", default: null },
    stockCount: { type: ObjectId, ref: "StockCount", default: null },
    createdBy: { type: ObjectId, ref: "User", required: true },
    createdByName: String,
    appliedAt: { type: Date, default: null },
    appliedBy: { type: ObjectId, ref: "User", default: null },
    appliedByName: { type: String, default: "" },
  },
  { timestamps: true, optimisticConcurrency: true }
);

// ── Stock transfer (TRF-2026-00001) ──
// pending_approval -> approved -> in_transit (dispatched) -> received
const transferLineSchema = new mongoose.Schema({
  product: { type: ObjectId, ref: "Product", required: true },
  productName: String,
  sku: String,
  unit: String,
  lot: { type: ObjectId, ref: "StockLot", required: true }, // source lot
  lotInfo: { type: lotInfoSchema, default: () => ({}) },
  quantity: { type: Number, required: true, min: 0 },
  unitCost: { type: Number, default: 0 },
  receivedQty: { type: Number, default: null },
  damagedQty: { type: Number, default: null },
  destLocation: { type: String, default: "" },
});

const stockTransferSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true },
    fromWarehouse: { type: ObjectId, ref: "Warehouse", required: true, index: true },
    toWarehouse: { type: ObjectId, ref: "Warehouse", required: true, index: true },
    fromBranch: { type: ObjectId, ref: "Branch", required: true, index: true },
    toBranch: { type: ObjectId, ref: "Branch", required: true, index: true },
    reason: { type: String, default: "", trim: true },
    notes: { type: String, default: "", trim: true },
    lines: { type: [transferLineSchema], default: [] },
    totalValue: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ["pending_approval", "changes_requested", "approved", "in_transit", "received", "rejected", "cancelled"],
      default: "pending_approval",
      index: true,
    },
    approval: { type: ObjectId, ref: "ApprovalRequest", default: null },
    createdBy: { type: ObjectId, ref: "User", required: true },
    createdByName: String,

    dispatch: {
      by: { type: ObjectId, ref: "User", default: null },
      byName: { type: String, default: "" },
      at: { type: Date, default: null },
      vehicleNumber: { type: String, default: "" },
      driverName: { type: String, default: "" },
      driverPhone: { type: String, default: "" },
      notes: { type: String, default: "" },
    },
    receipt: {
      by: { type: ObjectId, ref: "User", default: null },
      byName: { type: String, default: "" },
      at: { type: Date, default: null },
      notes: { type: String, default: "" },
    },
    // true when less arrived than was dispatched
    hasDiscrepancy: { type: Boolean, default: false },
    cancelledReason: { type: String, default: "" },
  },
  { timestamps: true, optimisticConcurrency: true }
);

// ── Physical stock count (CNT-2026-00001) ──
const countLineSchema = new mongoose.Schema({
  product: { type: ObjectId, ref: "Product", required: true },
  productName: String,
  sku: String,
  unit: String,
  lot: { type: ObjectId, ref: "StockLot", default: null }, // null = stock found that the system did not know
  lotInfo: { type: lotInfoSchema, default: () => ({}) },
  systemQty: { type: Number, default: 0 }, // quantity when the count started
  countedQty: { type: Number, default: null }, // null = not counted yet
});

const stockCountSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true },
    warehouse: { type: ObjectId, ref: "Warehouse", required: true, index: true },
    branch: { type: ObjectId, ref: "Branch", required: true, index: true },
    filters: {
      category: { type: ObjectId, ref: "Category", default: null },
      location: { type: String, default: "" },
    },
    notes: { type: String, default: "", trim: true },
    lines: { type: [countLineSchema], default: [] },
    status: { type: String, enum: ["in_progress", "submitted", "cancelled"], default: "in_progress", index: true },
    adjustment: { type: ObjectId, ref: "StockAdjustment", default: null },
    createdBy: { type: ObjectId, ref: "User", required: true },
    createdByName: String,
    submittedAt: { type: Date, default: null },
    submittedBy: { type: ObjectId, ref: "User", default: null },
    submittedByName: { type: String, default: "" },
  },
  { timestamps: true, optimisticConcurrency: true }
);

export const StockAdjustmentModel = mongoose.model("StockAdjustment", stockAdjustmentSchema);
export const StockTransferModel = mongoose.model("StockTransfer", stockTransferSchema);
export const StockCountModel = mongoose.model("StockCount", stockCountSchema);
