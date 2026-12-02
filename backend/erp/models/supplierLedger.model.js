import mongoose from "mongoose";

const ObjectId = mongoose.Schema.Types.ObjectId;

/**
 * Supplier ledger (accounts payable). One entry per money event:
 *   credit = we owe more   (opening balance, supplier bill)
 *   debit  = we owe less   (payment, purchase return / debit note, bill cancellation)
 * Balance owed = sum(credit) - sum(debit). Entries are permanent.
 */
const supplierLedgerSchema = new mongoose.Schema(
  {
    supplier: { type: ObjectId, ref: "Supplier", required: true, index: true },
    date: { type: Date, default: Date.now, index: true },
    type: { type: String, enum: ["opening", "bill", "payment", "return", "reversal"], required: true },
    credit: { type: Number, default: 0, min: 0 },
    debit: { type: Number, default: 0, min: 0 },
    referenceType: { type: String, default: "" },
    referenceId: { type: ObjectId, default: null },
    referenceNumber: { type: String, default: "" },
    narration: { type: String, default: "" },
    by: { type: ObjectId, ref: "User", default: null },
    byName: { type: String, default: "" },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

supplierLedgerSchema.index({ supplier: 1, date: 1, _id: 1 });

function blockChange(next) {
  next(new Error("Ledger entries are permanent and cannot be changed or deleted."));
}
supplierLedgerSchema.pre(
  ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "deleteOne", "deleteMany", "findOneAndDelete"],
  blockChange
);

const SupplierLedgerModel = mongoose.model("SupplierLedger", supplierLedgerSchema);

export default SupplierLedgerModel;
