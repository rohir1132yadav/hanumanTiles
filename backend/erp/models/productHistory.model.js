import mongoose from "mongoose";

const ObjectId = mongoose.Schema.Types.ObjectId;

function blockChange(next) {
  next(new Error("History records are permanent and cannot be changed."));
}
const BLOCKED = ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "deleteOne", "deleteMany", "findOneAndDelete"];

// ── Revision history: every version of a product, including rejected ones ──
const productRevisionSchema = new mongoose.Schema(
  {
    product: { type: ObjectId, ref: "Product", required: true, index: true },
    revision: { type: Number, default: 1 },
    kind: {
      type: String,
      enum: ["created", "approved", "updated", "revised", "rejected", "change_rejected", "deleted", "restored", "imported"],
      required: true,
    },
    before: { type: mongoose.Schema.Types.Mixed, default: null },
    after: { type: mongoose.Schema.Types.Mixed, default: null },
    note: { type: String, default: "" },
    by: { type: ObjectId, ref: "User", default: null },
    byName: { type: String, default: "" },
    approvalRequest: { type: ObjectId, ref: "ApprovalRequest", default: null },
    requestNumber: { type: String, default: "" },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
productRevisionSchema.pre(BLOCKED, blockChange);

// ── Price history: every price a product has ever had ──
const priceHistorySchema = new mongoose.Schema(
  {
    product: { type: ObjectId, ref: "Product", required: true, index: true },
    previous: { type: mongoose.Schema.Types.Mixed, default: null },
    pricing: { type: mongoose.Schema.Types.Mixed, required: true },
    changedBy: { type: ObjectId, ref: "User", default: null },
    changedByName: { type: String, default: "" },
    approvedBy: { type: ObjectId, ref: "User", default: null },
    approvedByName: { type: String, default: "" },
    approvalRequest: { type: ObjectId, ref: "ApprovalRequest", default: null },
    requestNumber: { type: String, default: "" },
    effectiveFrom: { type: Date, default: Date.now },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
priceHistorySchema.pre(BLOCKED, blockChange);

export const ProductRevisionModel = mongoose.model("ProductRevision", productRevisionSchema);
export const PriceHistoryModel = mongoose.model("PriceHistory", priceHistorySchema);
