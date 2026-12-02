import mongoose from "mongoose";

const ObjectId = mongoose.Schema.Types.ObjectId;

export const MOVEMENT_TYPES = [
  "opening", "adjustment_in", "adjustment_out",
  "damage_out", "damage_in", "write_off",
  "transfer_out", "transfer_in",
  "count_in", "count_out",
  // used by later phases
  "purchase_in", "purchase_return_out", "sale_out", "sales_return_in", "sale_cancel_in",
];

/**
 * The stock ledger. Every change to a lot writes one movement.
 * Movements are permanent: they cannot be edited or deleted.
 */
const stockMovementSchema = new mongoose.Schema(
  {
    product: { type: ObjectId, ref: "Product", required: true, index: true },
    warehouse: { type: ObjectId, ref: "Warehouse", required: true, index: true },
    branch: { type: ObjectId, ref: "Branch", required: true, index: true },
    lot: { type: ObjectId, ref: "StockLot", required: true, index: true },

    // Copy of the lot identity at the time (for reports)
    lotInfo: {
      batchNumber: String, shadeNumber: String, calibration: String, lotNumber: String,
      bundleNumber: String, slabNumber: String, location: String, condition: String,
      _id: false,
    },

    type: { type: String, enum: MOVEMENT_TYPES, required: true, index: true },
    quantity: { type: Number, required: true }, // + in, - out
    balanceAfter: { type: Number, required: true },
    unit: { type: String, default: "" },
    unitCost: { type: Number, default: 0 },
    value: { type: Number, default: 0 },

    // The document that caused it
    referenceType: { type: String, default: "" }, // StockAdjustment, StockTransfer...
    referenceId: { type: ObjectId, default: null, index: true },
    referenceNumber: { type: String, default: "" },
    reason: { type: String, default: "" },

    by: { type: ObjectId, ref: "User", default: null },
    byName: { type: String, default: "" },
    approvedBy: { type: ObjectId, ref: "User", default: null },
    approvedByName: { type: String, default: "" },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

stockMovementSchema.index({ createdAt: -1 });

function blockChange(next) {
  next(new Error("Stock movements are permanent and cannot be changed or deleted."));
}
stockMovementSchema.pre(
  ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "deleteOne", "deleteMany", "findOneAndDelete"],
  blockChange
);

const StockMovementModel = mongoose.model("StockMovement", stockMovementSchema);

export default StockMovementModel;
