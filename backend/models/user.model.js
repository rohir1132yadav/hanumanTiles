import mongoose from "mongoose";

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, "Provide name"],
    trim: true
  },

  email: {
    type: String,
    required: [true, "Provide email"],
    unique: true,
    lowercase: true
  },

  password: {
    type: String,
    required: [true, "Provide password"]
  },

  mobile: {
    type: String,
    default: null
  },

  role: {
    type: String,
    enum: ["admin", "user", "pending", "ADMIN", "STAFF", "PENDING"],
    default: "user"
  },

  status: {
    type: String,
    enum: ["Active", "Inactive"],
    default: "Active"
  },

  avatar: {
    type: String,
    default: ""
  },

  verify_email: {
    type: Boolean,
    default: false
  },

  refresh_token: {
    type: String,
    default: ""
  },

  lastLogin: {
    type: Date,
    default: null
  },

  forgot_password_otp: {
    type: String,
    default: ""
  },

  forgot_password_expiry: {
    type: Date,
    default: null
  },

  forgot_password_verified: {
    type: Boolean,
    default: false
  },

  // ── ERP (admin panel) fields ──
  // Only users with isStaff or isSuperAdmin can log in to the ERP at /erp.
  isSuperAdmin: {
    type: Boolean,
    default: false,
    index: true
  },

  isStaff: {
    type: Boolean,
    default: false,
    index: true
  },

  erpRole: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Role",
    default: null
  },

  // Branch access is filled in when the Branch module is built (later phase).
  branches: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: "Branch"
  }],

  failedLoginCount: {
    type: Number,
    default: 0
  },

  lockUntil: {
    type: Date,
    default: null
  },

  // Incrementing this invalidates every ERP token the user already has.
  tokenVersion: {
    type: Number,
    default: 0
  },

  // ERP two-factor login (Phase 10). The secret is stored encrypted.
  twoFactor: {
    enabled: { type: Boolean, default: false },
    secret: { type: String, default: "" },
    pendingSecret: { type: String, default: "" },
    recoveryCodes: [{ type: String }], // SHA-256 hashes, each usable once
    enabledAt: { type: Date, default: null },
    failedCount: { type: Number, default: 0 },
  },

  // ERP approvals waiting on this account (Phase 10)
  erpApproval: { type: mongoose.Schema.Types.ObjectId, ref: "ApprovalRequest", default: null }, // new account
  pendingAccess: {
    roleId: { type: mongoose.Schema.Types.ObjectId, ref: "Role", default: null },
    branchIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "Branch" }],
    approval: { type: mongoose.Schema.Types.ObjectId, ref: "ApprovalRequest", default: null },
  },
  deleteApproval: { type: mongoose.Schema.Types.ObjectId, ref: "ApprovalRequest", default: null },

  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null
  },

  // Sales commission (% of taxable sale value) for invoices where this user is the salesperson
  commissionPercent: {
    type: Number,
    default: 0,
    min: 0,
    max: 100
  },

  // Soft delete: the record stays in the database for audit purposes.
  deletedAt: {
    type: Date,
    default: null
  }

}, {
  timestamps: true
});

const UserModel = mongoose.model("User", userSchema);

export default UserModel;
