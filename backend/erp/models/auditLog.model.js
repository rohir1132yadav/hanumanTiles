import mongoose from "mongoose";

// Every important ERP action writes one AuditLog document.
// Audit logs are append-only: the hooks at the bottom block any
// update or delete made through Mongoose, so history cannot be erased
// from the application.
const auditLogSchema = new mongoose.Schema({
  // Who did it (null for failed logins with an unknown email)
  actor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null,
    index: true
  },
  actorName: { type: String, default: "" },
  actorEmail: { type: String, default: "" },

  // What happened, e.g. "user.create", "role.update", "auth.login_failed"
  action: {
    type: String,
    required: true,
    index: true
  },

  // Which ERP module it belongs to, e.g. "users", "roles", "auth"
  module: {
    type: String,
    required: true,
    index: true
  },

  // The record that was changed
  entityType: { type: String, default: "" },
  entityId: { type: String, default: "", index: true },

  // Human-readable summary shown in the UI
  description: { type: String, default: "" },

  // Previous and new values (only the fields that changed)
  before: { type: mongoose.Schema.Types.Mixed, default: null },
  after: { type: mongoose.Schema.Types.Mixed, default: null },

  // Branch the action relates to (used once branches exist)
  branch: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Branch",
    default: null
  },

  status: {
    type: String,
    enum: ["success", "failed", "pending"],
    default: "success"
  },

  ip: { type: String, default: "" },
  userAgent: { type: String, default: "" }
}, {
  timestamps: { createdAt: true, updatedAt: false }
});

auditLogSchema.index({ createdAt: -1 });

function blockChange(next) {
  next(new Error("Audit logs are permanent and cannot be changed or deleted."));
}

auditLogSchema.pre(
  ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "deleteOne", "deleteMany", "findOneAndDelete"],
  blockChange
);

// Block re-saving an existing document (new documents are allowed).
auditLogSchema.pre("save", function (next) {
  if (!this.isNew) return next(new Error("Audit logs are permanent and cannot be changed."));
  next();
});

const AuditLogModel = mongoose.model("AuditLog", auditLogSchema);

export default AuditLogModel;
