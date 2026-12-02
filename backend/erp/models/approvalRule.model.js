import mongoose from "mongoose";

// One approval step. If approverRoles is empty, only a Super Admin can approve it.
// minAmount: this level is only added when the request amount is at least this much
// (level 1 always applies).
const levelSchema = new mongoose.Schema(
  {
    label: { type: String, default: "Approval", trim: true },
    approverRoles: [{ type: mongoose.Schema.Types.ObjectId, ref: "Role" }],
    minAmount: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

// The Super Admin configures one rule per approval type.
const approvalRuleSchema = new mongoose.Schema(
  {
    type: { type: String, required: true, unique: true },

    // false = the action is applied immediately (still audit-logged)
    requiresApproval: { type: Boolean, default: true },

    // true = when the Super Admin does it, it is applied immediately
    autoApproveSuperAdmin: { type: Boolean, default: true },

    // false = nobody may approve their own request (separation of duties)
    allowSelfApproval: { type: Boolean, default: false },

    // Phase 9: each level should be decided within this many hours (0 = no target)
    slaHours: { type: Number, default: 24, min: 0, max: 720 },

    levels: {
      type: [levelSchema],
      default: () => [{ label: "Super Admin", approverRoles: [], minAmount: 0 }],
    },

    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

const ApprovalRuleModel = mongoose.model("ApprovalRule", approvalRuleSchema);

export default ApprovalRuleModel;
