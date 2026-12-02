import mongoose from "mongoose";

// ─────────────────────────────────────────────────────────────
// Phase 10: notifications, documents, system settings, backups.
// ─────────────────────────────────────────────────────────────

const ObjectId = mongoose.Schema.Types.ObjectId;

// ═════════ In-app notification (bell) ═════════
const notificationSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: "User", required: true, index: true },
    type: { type: String, required: true }, // approval.request, approval.decided, leave, delivery, payslip, reminder...
    title: { type: String, required: true },
    body: { type: String, default: "" },
    link: { type: String, default: "" }, // admin route, e.g. /approvals/123
    severity: { type: String, enum: ["info", "success", "warning", "danger"], default: "info" },
    read: { type: Boolean, default: false, index: true },
    readAt: { type: Date, default: null },
    dedupeKey: { type: String, default: null }, // reminders: at most one per key per user
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
notificationSchema.index({ user: 1, read: 1, createdAt: -1 });
notificationSchema.index({ user: 1, dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $type: "string" } } });
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 24 * 3600 }); // kept 6 months

// ═════════ Document (stored privately, served only through the API) ═════════
export const DOCUMENT_CATEGORIES = {
  company: "Company & registration", gst: "GST & tax", agreement: "Agreements & leases", licence: "Licences & permits",
  bank: "Bank", insurance: "Insurance", employee: "Employee documents", vehicle: "Vehicle papers",
  supplier: "Supplier documents", customer: "Customer documents", bill: "Bills & receipts", other: "Other",
};

const documentSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true }, // DOC-2026-00001
    title: { type: String, required: true, trim: true },
    category: { type: String, enum: Object.keys(DOCUMENT_CATEGORIES), default: "other", index: true },
    description: { type: String, default: "", trim: true },
    storedName: { type: String, required: true }, // file name on disk (random)
    originalName: { type: String, default: "" },
    mimeType: { type: String, default: "" },
    size: { type: Number, default: 0 },
    sha256: { type: String, default: "" },
    // optional link to a record (Employee, Supplier, Customer, Vehicle, Branch...)
    entityType: { type: String, default: "", index: true },
    entityId: { type: ObjectId, default: null, index: true },
    entityLabel: { type: String, default: "" },
    branch: { type: ObjectId, ref: "Branch", default: null, index: true },
    expiryDate: { type: Date, default: null, index: true },
    tags: [{ type: String, trim: true }],
    status: { type: String, enum: ["active", "delete_pending", "deleted"], default: "active", index: true },
    deleteApproval: { type: ObjectId, ref: "ApprovalRequest", default: null },
    deletedAt: { type: Date, default: null },
    deletedReason: { type: String, default: "" },
    uploadedBy: { type: ObjectId, ref: "User", required: true },
    uploadedByName: { type: String, default: "" },
  },
  { timestamps: true }
);

// ═════════ System settings (one document) ═════════
const settingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: "main", unique: true },
    company: {
      name: { type: String, default: "Hanuman Tiles" },
      legalName: { type: String, default: "" },
      tagline: { type: String, default: "Tiles · Marble · Granite · Sanitary" },
      gstin: { type: String, default: "" },
      pan: { type: String, default: "" },
      phone: { type: String, default: "" },
      email: { type: String, default: "" },
      website: { type: String, default: "" },
      address: { line1: { type: String, default: "" }, line2: { type: String, default: "" }, city: { type: String, default: "" }, state: { type: String, default: "" }, pincode: { type: String, default: "" } },
      logoUrl: { type: String, default: "" },
      invoiceTerms: { type: String, default: "Goods once sold will be taken back only as per the return policy. Check batch & shade before fixing." },
      bank: { name: { type: String, default: "" }, accountNumber: { type: String, default: "" }, ifsc: { type: String, default: "" }, upi: { type: String, default: "" } },
    },
    security: {
      require2fa: { type: String, enum: ["none", "admins", "all"], default: "none" }, // admins = Super Admins
      passwordMinLength: { type: Number, default: 8, min: 8, max: 64 },
      sessionHours: { type: Number, default: 12, min: 1, max: 168 },
    },
    notifications: {
      emailApprovals: { type: Boolean, default: false }, // also e-mail new approval requests (needs RESEND_API)
      lowStockDigest: { type: Boolean, default: true },
      expiryReminderDays: { type: Number, default: 30 },
    },
    backup: {
      enabled: { type: Boolean, default: true },
      hour: { type: Number, default: 2, min: 0, max: 23 }, // daily automatic backup, India time
      keep: { type: Number, default: 14, min: 1, max: 365 },
    },
    updatedByName: { type: String, default: "" },
  },
  { timestamps: true }
);

// ═════════ Backup record (file kept in the private backup folder) ═════════
const backupSchema = new mongoose.Schema(
  {
    fileName: { type: String, required: true, unique: true },
    kind: { type: String, enum: ["manual", "auto", "pre_restore", "uploaded"], default: "manual" },
    status: { type: String, enum: ["ok", "failed"], default: "ok" },
    size: { type: Number, default: 0 },
    sha256: { type: String, default: "" },
    collections: [{ name: String, count: Number, _id: false }],
    totalDocs: { type: Number, default: 0 },
    durationMs: { type: Number, default: 0 },
    error: { type: String, default: "" },
    restoredAt: { type: Date, default: null },
    restoredByName: { type: String, default: "" },
    createdBy: { type: ObjectId, ref: "User", default: null },
    createdByName: { type: String, default: "System" },
  },
  { timestamps: true }
);

export const NotificationModel = mongoose.model("Notification", notificationSchema);
export const DocumentModel = mongoose.model("DocumentFile", documentSchema);
export const SystemSettingsModel = mongoose.model("SystemSettings", settingsSchema);
export const BackupModel = mongoose.model("Backup", backupSchema);
