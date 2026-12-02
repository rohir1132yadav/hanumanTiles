import mongoose from "mongoose";

const ObjectId = mongoose.Schema.Types.ObjectId;

// A copy of the rule's level at the time of submission, plus its decision.
// Copying means later rule changes do not affect requests already in progress.
const requestLevelSchema = new mongoose.Schema(
  {
    label: String,
    approverRoles: [{ type: ObjectId, ref: "Role" }],
    minAmount: Number,
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
    decidedBy: { type: ObjectId, ref: "User", default: null },
    decidedByName: { type: String, default: "" },
    decidedAt: { type: Date, default: null },
    comment: { type: String, default: "" },
  },
  { _id: false }
);

// Every action on the request, in order. Never edited, only appended.
const historySchema = new mongoose.Schema(
  {
    action: {
      type: String,
      enum: ["submitted", "approved", "rejected", "changes_requested", "forwarded", "commented", "resubmitted", "cancelled"],
      required: true,
    },
    by: { type: ObjectId, ref: "User" },
    byName: String,
    at: { type: Date, default: Date.now },
    comment: { type: String, default: "" },
    level: { type: Number, default: null },
    forwardedTo: { type: ObjectId, ref: "User", default: null },
    forwardedToName: { type: String, default: "" },
    onBehalfOfName: { type: String, default: "" }, // decided by a delegate (Phase 9)
  },
  { _id: false }
);

const approvalRequestSchema = new mongoose.Schema(
  {
    requestNumber: { type: String, required: true, unique: true },
    type: { type: String, required: true, index: true },
    module: { type: String, required: true },

    // The record this request is about
    entityType: { type: String, default: "" },
    entityId: { type: String, default: "", index: true },

    title: { type: String, required: true },
    summary: { type: String, default: "" },
    branch: { type: ObjectId, ref: "Branch", default: null },

    submittedBy: { type: ObjectId, ref: "User", required: true, index: true },
    submittedByName: { type: String, default: "" },
    reason: { type: String, default: "" },

    // Human-readable values shown to the approver (flattened, with names)
    previousValue: { type: mongoose.Schema.Types.Mixed, default: null },
    proposedValue: { type: mongoose.Schema.Types.Mixed, default: null },

    // Machine data the module needs to apply the change after approval
    payload: { type: mongoose.Schema.Types.Mixed, default: null },

    amount: { type: Number, default: null },
    documents: [{ name: String, url: String, _id: false }],

    status: {
      type: String,
      enum: ["pending", "approved", "rejected", "changes_requested", "cancelled"],
      default: "pending",
      index: true,
    },

    currentLevel: { type: Number, default: 0 },
    levels: [requestLevelSchema],
    allowSelfApproval: { type: Boolean, default: false },

    // Set when an approver forwards the request to a specific person
    assignedTo: { type: ObjectId, ref: "User", default: null },
    assignedToName: { type: String, default: "" },

    // Phase 9: response-time target, counted from when the current level started
    slaHours: { type: Number, default: 24 },
    levelStartedAt: { type: Date, default: Date.now },

    decidedBy: { type: ObjectId, ref: "User", default: null },
    decidedAt: { type: Date, default: null },

    history: [historySchema],
  },
  {
    timestamps: true,
    // Two approvers clicking at the same moment: the second save fails
    // with a VersionError instead of silently overwriting the first.
    optimisticConcurrency: true,
  }
);

approvalRequestSchema.index({ status: 1, createdAt: -1 });

const ApprovalRequestModel = mongoose.model("ApprovalRequest", approvalRequestSchema);

export default ApprovalRequestModel;
