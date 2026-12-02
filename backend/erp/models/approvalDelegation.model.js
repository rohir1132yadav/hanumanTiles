import mongoose from "mongoose";

// "Out of office": while active, `to` may decide everything `from` could decide.
// The decision is recorded as "X on behalf of Y". Nobody can use a delegation
// to approve their own request or the delegator's own request.
const approvalDelegationSchema = new mongoose.Schema(
  {
    from: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    fromName: { type: String, default: "" },
    to: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    toName: { type: String, default: "" },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    reason: { type: String, default: "", trim: true },
    cancelled: { type: Boolean, default: false },
    cancelledAt: { type: Date, default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    createdByName: { type: String, default: "" },
  },
  { timestamps: true }
);
approvalDelegationSchema.index({ to: 1, cancelled: 1, startDate: 1, endDate: 1 });

const ApprovalDelegationModel = mongoose.model("ApprovalDelegation", approvalDelegationSchema);
export default ApprovalDelegationModel;
