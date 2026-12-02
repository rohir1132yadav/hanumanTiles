import mongoose from "mongoose";

const ObjectId = mongoose.Schema.Types.ObjectId;

const branchSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Provide branch name"], trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    type: { type: String, enum: ["head_office", "branch", "showroom", "franchise"], default: "branch" },

    address: {
      line1: { type: String, default: "", trim: true },
      line2: { type: String, default: "", trim: true },
      city: { type: String, default: "", trim: true },
      state: { type: String, default: "", trim: true },
      pincode: { type: String, default: "", trim: true },
    },
    phone: { type: String, default: "", trim: true },
    email: { type: String, default: "", trim: true },
    gstin: { type: String, default: "", trim: true, uppercase: true },
    manager: { type: ObjectId, ref: "User", default: null },
    notes: { type: String, default: "", trim: true },

    // New branches can need approval ("branch.create" rule)
    status: {
      type: String,
      enum: ["pending_approval", "changes_requested", "active", "inactive", "rejected", "cancelled"],
      default: "active",
      index: true,
    },
    approval: { type: ObjectId, ref: "ApprovalRequest", default: null },
    createdBy: { type: ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

const BranchModel = mongoose.model("Branch", branchSchema);

export default BranchModel;
