import fs from "fs";
import path from "path";
import crypto from "crypto";
import mongoose from "mongoose";
import { NotificationModel, DocumentModel, SystemSettingsModel, BackupModel, DOCUMENT_CATEGORIES } from "../models/system.models.js";
import { HttpError, ok } from "../utils/http.js";
import { logAudit } from "../utils/audit.js";
import { getPagination, paginated, escapeRegex } from "../utils/pagination.js";
import { branchScope, assertBranchAccess } from "../utils/branchScope.js";
import { nextDocNumber } from "../utils/sequence.js";
import { withTransaction } from "../utils/transaction.js";
import { PRIVATE_DIR } from "../../middleware/upload.js";
import { checkApproval, submitApproval } from "../services/approvalEngine.js";
import { getSystemSettings, invalidateSettings } from "../services/settingsService.js";
import { createBackup, restoreBackup, registerUploadedBackup, backupPath, deleteBackupFile, BACKUP_DIR } from "../services/backupService.js";
import { runReminders } from "../services/jobsService.js";
import { resetAccountingCache } from "../services/accountingService.js";

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));
const text = (v) => String(v ?? "").trim();
const has = (request, p) => request.erpUser?.isSuperAdmin || request.erpPermissions?.has(p);
const DOC_DIR = path.join(PRIVATE_DIR, "documents");

// ═════════════════════════════ NOTIFICATIONS (own only) ═════════════════════════════

export async function listNotifications(request, response) {
  const { page, limit, skip } = getPagination(request.query, 20);
  const filter = { user: request.erpUser._id, ...(request.query.unread === "1" ? { read: false } : {}) };
  const [items, total, unread] = await Promise.all([
    NotificationModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    NotificationModel.countDocuments(filter),
    NotificationModel.countDocuments({ user: request.erpUser._id, read: false }),
  ]);
  return ok(response, { ...paginated(items, total, page, limit), unread });
}

export async function notificationCount(request, response) {
  return ok(response, { unread: await NotificationModel.countDocuments({ user: request.erpUser._id, read: false }) });
}

export async function markRead(request, response) {
  if (!isId(request.params.id)) throw new HttpError(400, "Invalid notification");
  await NotificationModel.updateOne({ _id: request.params.id, user: request.erpUser._id }, { $set: { read: true, readAt: new Date() } });
  return ok(response, null, "Marked as read");
}

export async function markAllRead(request, response) {
  const res = await NotificationModel.updateMany({ user: request.erpUser._id, read: false }, { $set: { read: true, readAt: new Date() } });
  return ok(response, { updated: res.modifiedCount }, "All caught up");
}

// ═════════════════════════════ DOCUMENTS ═════════════════════════════

function docScope(request) {
  const scope = branchScope(request);
  return scope === null ? {} : { $or: [{ branch: null }, { branch: { $in: scope } }] };
}

export async function listDocuments(request, response) {
  const q = request.query;
  const { page, limit, skip } = getPagination(q, 30);
  const and = [docScope(request), { status: q.status === "delete_pending" ? "delete_pending" : { $in: ["active", "delete_pending"] } }];
  if (DOCUMENT_CATEGORIES[q.category]) and.push({ category: q.category });
  if (q.entityType) and.push({ entityType: q.entityType });
  if (isId(q.entityId)) and.push({ entityId: q.entityId });
  if (q.expiring === "1") and.push({ expiryDate: { $ne: null, $lte: new Date(Date.now() + 30 * 86400000) } });
  if (q.search) {
    const regex = new RegExp(escapeRegex(q.search), "i");
    and.push({ $or: [{ title: regex }, { number: regex }, { description: regex }, { tags: regex }, { entityLabel: regex }, { originalName: regex }] });
  }
  const filter = { $and: and };
  const [items, total] = await Promise.all([
    DocumentModel.find(filter).populate("branch", "name").sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    DocumentModel.countDocuments(filter),
  ]);
  const now = Date.now();
  return ok(response, paginated(items.map((d) => ({
    ...d, storedName: undefined, expired: Boolean(d.expiryDate && new Date(d.expiryDate) < new Date()),
    expiringSoon: Boolean(d.expiryDate && new Date(d.expiryDate) >= new Date() && new Date(d.expiryDate).getTime() - now < 30 * 86400000),
  })), total, page, limit));
}

/** multipart: file + { title, category, description, entityType, entityId, entityLabel, branch, expiryDate, tags } */
export async function uploadDocument(request, response) {
  if (!request.file) throw new HttpError(400, "Choose a file to upload");
  const b = request.body || {};
  const cleanup = () => fs.rmSync(request.file.path, { force: true });
  try {
    const title = text(b.title) || path.parse(request.file.originalname).name;
    if (b.category && !DOCUMENT_CATEGORIES[b.category]) throw new HttpError(400, "Unknown category");
    if (isId(b.branch)) assertBranchAccess(request, b.branch);
    const expiryDate = b.expiryDate ? new Date(`${b.expiryDate}T23:59:59+05:30`) : null;
    if (expiryDate && Number.isNaN(expiryDate.getTime())) throw new HttpError(400, "Invalid expiry date");
    const hash = crypto.createHash("sha256").update(fs.readFileSync(request.file.path)).digest("hex");
    const doc = await withTransaction(async (session) => {
      const [d] = await DocumentModel.create([{
        number: await nextDocNumber("DOC", session), title, category: b.category || "other", description: text(b.description),
        storedName: request.file.filename, originalName: request.file.originalname, mimeType: request.file.mimetype, size: request.file.size, sha256: hash,
        entityType: text(b.entityType), entityId: isId(b.entityId) ? b.entityId : null, entityLabel: text(b.entityLabel),
        branch: isId(b.branch) ? b.branch : null, expiryDate, tags: text(b.tags).split(",").map((t) => t.trim()).filter(Boolean).slice(0, 10),
        uploadedBy: request.erpUser._id, uploadedByName: request.erpUser.name,
      }], { session });
      return d;
    });
    await logAudit(request, { action: "document.upload", module: "documents", entityType: "DocumentFile", entityId: doc._id, description: `Uploaded ${doc.number} "${doc.title}" (${doc.originalName}, ${Math.round(doc.size / 1024)} KB)${doc.entityLabel ? ` for ${doc.entityLabel}` : ""}` });
    return ok(response, { ...doc.toObject(), storedName: undefined }, `${doc.number} saved`, 201);
  } catch (error) {
    cleanup();
    throw error;
  }
}

async function loadDocument(request, id) {
  if (!isId(id)) throw new HttpError(400, "Invalid document");
  const doc = await DocumentModel.findById(id);
  if (!doc || doc.status === "deleted") throw new HttpError(404, "Document not found");
  if (doc.branch) assertBranchAccess(request, doc.branch);
  return doc;
}

/** Streams the file (private). Every open is audit-logged. */
export async function downloadDocument(request, response) {
  const doc = await loadDocument(request, request.params.id);
  const file = path.join(DOC_DIR, path.basename(doc.storedName));
  if (!fs.existsSync(file)) throw new HttpError(404, "The file is missing on the server");
  await logAudit(request, { action: "document.open", module: "documents", entityType: "DocumentFile", entityId: doc._id, description: `Opened ${doc.number} "${doc.title}"` });
  response.setHeader("Content-Type", doc.mimeType || "application/octet-stream");
  response.setHeader("Content-Disposition", `${request.query.download === "1" ? "attachment" : "inline"}; filename="${doc.originalName.replace(/[^\w.\- ]/g, "_")}"`);
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Cache-Control", "private, no-store");
  fs.createReadStream(file).pipe(response);
}

export async function updateDocument(request, response) {
  const doc = await loadDocument(request, request.params.id);
  const b = request.body || {};
  if (b.title !== undefined) {
    if (!text(b.title)) throw new HttpError(400, "Title cannot be empty");
    doc.title = text(b.title);
  }
  if (b.category !== undefined) {
    if (!DOCUMENT_CATEGORIES[b.category]) throw new HttpError(400, "Unknown category");
    doc.category = b.category;
  }
  if (b.description !== undefined) doc.description = text(b.description);
  if (b.expiryDate !== undefined) doc.expiryDate = b.expiryDate ? new Date(`${b.expiryDate}T23:59:59+05:30`) : null;
  if (b.tags !== undefined) doc.tags = text(b.tags).split(",").map((t) => t.trim()).filter(Boolean).slice(0, 10);
  await doc.save();
  await logAudit(request, { action: "document.update", module: "documents", entityType: "DocumentFile", entityId: doc._id, description: `Updated ${doc.number} "${doc.title}"` });
  return ok(response, { _id: doc._id }, "Saved");
}

/** Deleting goes through "data.delete" approval (the Super Admin's apply directly). The file is kept for the audit trail. */
export async function deleteDocument(request, response) {
  const doc = await loadDocument(request, request.params.id);
  const reason = text(request.body?.reason);
  if (!reason) throw new HttpError(400, "Give a reason for deleting");
  if (doc.status === "delete_pending") throw new HttpError(409, "Deleting this document is already waiting for approval");
  const check = await checkApproval("data.delete", request.erpUser);
  if (!check.needed) {
    Object.assign(doc, { status: "deleted", deletedAt: new Date(), deletedReason: reason });
    await doc.save();
    await logAudit(request, { action: "document.delete", module: "documents", entityType: "DocumentFile", entityId: doc._id, description: `Deleted ${doc.number} "${doc.title}": ${reason}` });
    return ok(response, { status: "deleted" }, "Document deleted");
  }
  const approval = await withTransaction(async (session) => {
    const a = await submitApproval({
      request, rule: check.rule, type: "data.delete", entityType: "DocumentFile", entityId: doc._id,
      title: `Delete document: ${doc.title}`, summary: `${doc.number} · ${DOCUMENT_CATEGORIES[doc.category]}${doc.entityLabel ? ` · ${doc.entityLabel}` : ""}`,
      previousValue: { Document: doc.title, File: doc.originalName, Category: DOCUMENT_CATEGORIES[doc.category], Uploaded: `${doc.uploadedByName} on ${doc.createdAt.toLocaleDateString("en-IN")}` },
      payload: { entity: "DocumentFile", id: doc._id, reason }, reason, branch: doc.branch, session,
    });
    await DocumentModel.updateOne({ _id: doc._id }, { $set: { status: "delete_pending", deleteApproval: a._id } }, { session });
    return a;
  });
  await logAudit(request, { action: "document.delete_request", module: "documents", entityType: "DocumentFile", entityId: doc._id, status: "pending", description: `Requested deletion of ${doc.number} (${approval.requestNumber})` });
  return ok(response, { status: "delete_pending", approval: approval._id }, `Deletion sent for approval (${approval.requestNumber})`, 202);
}

// ═════════════════════════════ SETTINGS ═════════════════════════════

// GET /settings/company — every logged-in user (printouts use it)
export async function getCompany(request, response) {
  const s = await getSystemSettings();
  return ok(response, s.company);
}

export async function getSettings(request, response) {
  const s = await getSystemSettings({ fresh: true });
  return ok(response, { ...s, backupDir: request.erpUser.isSuperAdmin ? BACKUP_DIR : undefined, emailConfigured: Boolean(process.env.RESEND_API) });
}

const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => obj?.[k] !== undefined).map((k) => [k, obj[k]]));

export async function updateSettings(request, response) {
  const b = request.body || {};
  const set = {};
  if (b.company) {
    const c = pick(b.company, ["name", "legalName", "tagline", "gstin", "pan", "phone", "email", "website", "logoUrl", "invoiceTerms"]);
    if (c.name !== undefined && !text(c.name)) throw new HttpError(400, "Company name cannot be empty");
    if (c.gstin && !/^[0-9]{2}[A-Z0-9]{10}[0-9A-Z]{3}$/.test(text(c.gstin).toUpperCase())) throw new HttpError(400, "GSTIN is not valid");
    if (c.logoUrl && !/^\/uploads\/|^https:\/\//.test(c.logoUrl)) throw new HttpError(400, "Upload the logo with the upload button");
    for (const [k, v] of Object.entries(c)) set[`company.${k}`] = ["gstin", "pan"].includes(k) ? text(v).toUpperCase() : text(v);
    if (b.company.address) for (const k of ["line1", "line2", "city", "state", "pincode"]) if (b.company.address[k] !== undefined) set[`company.address.${k}`] = text(b.company.address[k]);
    if (b.company.bank) for (const k of ["name", "accountNumber", "ifsc", "upi"]) if (b.company.bank[k] !== undefined) set[`company.bank.${k}`] = text(b.company.bank[k]);
  }
  if (b.security) {
    if (!request.erpUser.isSuperAdmin) throw new HttpError(403, "Only the Super Admin can change security settings");
    if (b.security.require2fa !== undefined) {
      if (!["none", "admins", "all"].includes(b.security.require2fa)) throw new HttpError(400, "Unknown two-factor rule");
      if (b.security.require2fa !== "none" && !request.erpUser.twoFactor?.enabled) throw new HttpError(400, "Turn on two-factor login for yourself first (Profile → Security), so you are not locked out");
      set["security.require2fa"] = b.security.require2fa;
    }
    if (b.security.passwordMinLength !== undefined) set["security.passwordMinLength"] = Math.min(64, Math.max(8, Number(b.security.passwordMinLength) || 8));
    if (b.security.sessionHours !== undefined) set["security.sessionHours"] = Math.min(168, Math.max(1, Number(b.security.sessionHours) || 12));
  }
  if (b.notifications) {
    for (const k of ["emailApprovals", "lowStockDigest"]) if (b.notifications[k] !== undefined) set[`notifications.${k}`] = Boolean(b.notifications[k]);
    if (b.notifications.expiryReminderDays !== undefined) set["notifications.expiryReminderDays"] = Math.min(180, Math.max(1, Number(b.notifications.expiryReminderDays) || 30));
  }
  if (b.backup) {
    if (!request.erpUser.isSuperAdmin) throw new HttpError(403, "Only the Super Admin can change backup settings");
    if (b.backup.enabled !== undefined) set["backup.enabled"] = Boolean(b.backup.enabled);
    if (b.backup.hour !== undefined) set["backup.hour"] = Math.min(23, Math.max(0, Number(b.backup.hour) || 0));
    if (b.backup.keep !== undefined) set["backup.keep"] = Math.min(365, Math.max(1, Number(b.backup.keep) || 14));
  }
  if (!Object.keys(set).length) throw new HttpError(400, "Nothing to change");
  const before = await getSystemSettings({ fresh: true });
  await SystemSettingsModel.updateOne({ key: "main" }, { $set: { ...set, updatedByName: request.erpUser.name } }, { upsert: true });
  invalidateSettings();
  await getSystemSettings({ fresh: true });
  await logAudit(request, {
    action: "settings.update", module: "settings", entityType: "SystemSettings", entityId: "main",
    description: `Changed system settings: ${Object.keys(set).join(", ")}`,
    before: Object.fromEntries(Object.keys(set).map((k) => [k, k.split(".").reduce((o, p) => o?.[p], before) ?? null])), after: set,
  });
  return ok(response, null, "Settings saved");
}

// POST /settings/run-reminders — check reminders now (otherwise hourly)
export async function postRunReminders(request, response) {
  const sent = await runReminders();
  return ok(response, { sent }, sent ? `${sent} reminder(s) sent` : "No new reminders");
}

// ═════════════════════════════ BACKUPS (Super Admin) ═════════════════════════════

export async function listBackups(request, response) {
  const items = await BackupModel.find().sort({ createdAt: -1 }).limit(100).lean();
  return ok(response, items.map((b) => ({ ...b, fileExists: b.status === "ok" && fs.existsSync(path.join(BACKUP_DIR, b.fileName)) })));
}

export async function postBackup(request, response) {
  const backup = await createBackup({ kind: "manual", actor: request.erpUser });
  await logAudit(request, { action: "backup.create", module: "settings", entityType: "Backup", entityId: backup._id, description: `Created backup ${backup.fileName} (${backup.totalDocs} records, ${Math.round(backup.size / 1024)} KB)` });
  return ok(response, backup, `Backup created: ${backup.totalDocs} records`, 201);
}

export async function downloadBackup(request, response) {
  if (!isId(request.params.id)) throw new HttpError(400, "Invalid backup");
  const backup = await BackupModel.findById(request.params.id).lean();
  if (!backup || backup.status !== "ok") throw new HttpError(404, "Backup not found");
  const file = backupPath(backup.fileName);
  if (!fs.existsSync(file)) throw new HttpError(404, "The backup file is no longer on the server");
  await logAudit(request, { action: "backup.download", module: "settings", entityType: "Backup", entityId: backup._id, description: `Downloaded backup ${backup.fileName}` });
  response.setHeader("Content-Type", "application/gzip");
  response.setHeader("Content-Disposition", `attachment; filename="${backup.fileName}"`);
  response.setHeader("Cache-Control", "private, no-store");
  fs.createReadStream(file).pipe(response);
}

export async function uploadBackup(request, response) {
  if (!request.file) throw new HttpError(400, "Choose a backup file (.ndjson.gz)");
  const backup = await registerUploadedBackup(request.file.path, request.file.originalname, request.erpUser);
  await logAudit(request, { action: "backup.upload", module: "settings", entityType: "Backup", entityId: backup._id, description: `Uploaded backup ${request.file.originalname} (${backup.totalDocs} records)` });
  return ok(response, backup, `Backup uploaded: ${backup.totalDocs} records. You can restore it now.`, 201);
}

/** body: { confirm: "<file name>" } — replaces the data; everyone is logged out. */
export async function postRestore(request, response) {
  if (!isId(request.params.id)) throw new HttpError(400, "Invalid backup");
  const backup = await BackupModel.findById(request.params.id);
  if (!backup || backup.status !== "ok") throw new HttpError(404, "Backup not found");
  if (text(request.body?.confirm) !== backup.fileName) throw new HttpError(400, "Type the backup file name exactly to confirm");
  const result = await restoreBackup(backup, request.erpUser);
  invalidateSettings();
  resetAccountingCache();
  await logAudit(request, {
    action: "backup.restore", module: "settings", entityType: "Backup", entityId: backup._id,
    description: `RESTORED backup ${backup.fileName}. Safety copy of the previous data: ${result.safety.fileName}. Everyone was logged out.`,
    after: { restored: result.restored },
  });
  return ok(response, result, `Restored. A safety copy of the previous data was saved (${result.safety.fileName}). Log in again.`);
}

export async function deleteBackup(request, response) {
  if (!isId(request.params.id)) throw new HttpError(400, "Invalid backup");
  const backup = await BackupModel.findById(request.params.id);
  if (!backup) throw new HttpError(404, "Backup not found");
  deleteBackupFile(backup.fileName);
  await backup.deleteOne();
  await logAudit(request, { action: "backup.delete", module: "settings", entityType: "Backup", entityId: backup._id, description: `Deleted backup ${backup.fileName}` });
  return ok(response, null, "Backup deleted");
}

// POST /uploads/logo — company logo for printouts (public image, like product photos)
export async function uploadLogo(request, response) {
  if (!request.file) throw new HttpError(400, "Choose an image");
  return ok(response, { url: `/uploads/branding/${request.file.filename}` }, "Logo uploaded", 201);
}
