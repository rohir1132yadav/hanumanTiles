import mongoose from "mongoose";
import UserModel from "../../models/user.model.js";
import sendEmail from "../../config/sendEmail.js";
import { NotificationModel } from "../models/system.models.js";
import ApprovalDelegationModel from "../models/approvalDelegation.model.js";
import { getEffectivePermissions } from "../middleware/erpAuth.js";
import { userBranchScope } from "../utils/branchScope.js";
import { getSystemSettings } from "./settingsService.js";

// ─────────────────────────────────────────────────────────────
// In-app notifications (the bell). Business code calls notify(); it never
// fails the business action (errors are logged), and it runs inside the
// caller's transaction so an aborted action leaves no stray notification.
// ─────────────────────────────────────────────────────────────

const uniq = (ids) => [...new Set(ids.filter(Boolean).map(String))];

/**
 * userIds: one or many. note: { type, title, body, link, severity, dedupeKey }
 * Returns how many were created (duplicates of a dedupeKey are skipped).
 */
export async function notify(userIds, note, { session = null, email = false } = {}) {
  const ids = uniq(Array.isArray(userIds) ? userIds : [userIds]);
  if (!ids.length) return 0;
  let created = 0;
  try {
    for (const id of ids) {
      const doc = { user: id, type: note.type, title: note.title, body: note.body || "", link: note.link || "", severity: note.severity || "info", dedupeKey: note.dedupeKey || null };
      if (doc.dedupeKey) {
        const res = await NotificationModel.updateOne({ user: id, dedupeKey: doc.dedupeKey }, { $setOnInsert: doc }, { upsert: true, session });
        created += res.upsertedCount || 0;
      } else {
        await NotificationModel.create([doc], { session });
        created += 1;
      }
    }
    if (email) queueEmails(ids, note);
  } catch (error) {
    console.error("ERP: notification failed:", error?.message || error);
  }
  return created;
}

/** E-mail copy (only when Settings → Notifications allows it and RESEND_API is configured). */
function queueEmails(ids, note) {
  setImmediate(async () => {
    try {
      const settings = await getSystemSettings();
      if (!settings.notifications?.emailApprovals || !process.env.RESEND_API) return;
      const users = await UserModel.find({ _id: { $in: ids }, deletedAt: null, status: "Active" }).select("email name").lean();
      const site = (process.env.FRONTEND_URL || "").split(",")[0].trim().replace(/[/]+$/, "") || process.env.RENDER_EXTERNAL_URL || "";
      const base = site ? `${site}/erp` : "";
      for (const u of users) {
        if (!u.email) continue;
        await sendEmail({
          sendTo: u.email, subject: `[${settings.company?.name || "ERP"}] ${note.title}`,
          html: `<p>Hello ${u.name},</p><p><strong>${note.title}</strong></p><p>${note.body || ""}</p>${base && note.link ? `<p><a href="${base}${note.link}">Open in the ERP</a></p>` : ""}`,
        });
      }
    } catch (error) {
      console.error("ERP: notification e-mail failed:", error?.message || error);
    }
  });
}

/** Active ERP users who have a permission (optionally limited to those who can see a branch). */
export async function usersWithPermission(permission, { branch = null, exclude = [] } = {}) {
  const users = await UserModel.find({ deletedAt: null, status: "Active", $or: [{ isStaff: true }, { isSuperAdmin: true }] }).populate("erpRole").select("isSuperAdmin erpRole branches");
  return users
    .filter((u) => !exclude.map(String).includes(String(u._id)))
    .filter((u) => {
      const perms = new Set(getEffectivePermissions(u));
      if (!perms.has(permission)) return false;
      const scope = userBranchScope(u, perms);
      return !branch || scope === null || scope.includes(String(branch));
    })
    .map((u) => u._id);
}

/** Everyone who may decide the approval's current level, plus their active delegates. */
export async function approversOf(approval, session = null) {
  if (approval.assignedTo) return [approval.assignedTo];
  const level = approval.levels?.[approval.currentLevel];
  const roleIds = (level?.approverRoles || []).map((r) => String(r?._id || r));
  const users = await UserModel.find({
    deletedAt: null, status: "Active",
    ...(roleIds.length ? { isStaff: true, erpRole: { $in: roleIds.map((id) => new mongoose.Types.ObjectId(id)) } } : { isSuperAdmin: true }),
  }).populate("erpRole").session(session);
  const ids = users
    .filter((u) => u.isSuperAdmin || getEffectivePermissions(u).includes("approvals.approve"))
    .filter((u) => {
      const scope = userBranchScope(u, new Set(getEffectivePermissions(u)));
      return !approval.branch || scope === null || scope.includes(String(approval.branch));
    })
    .map((u) => String(u._id))
    .filter((id) => approval.allowSelfApproval || id !== String(approval.submittedBy));
  const now = new Date();
  const delegates = await ApprovalDelegationModel.find({ from: { $in: ids }, cancelled: false, startDate: { $lte: now }, endDate: { $gte: now } }).session(session).lean();
  return uniq([...ids, ...delegates.map((d) => d.to)]).filter((id) => approval.allowSelfApproval || id !== String(approval.submittedBy));
}

// ── Hooks used by the approval engine ──

export async function notifyApprovalWaiting(approval, session) {
  const ids = await approversOf(approval, session);
  return notify(ids, {
    type: "approval.request", severity: "warning",
    title: `Approval needed: ${approval.title}`,
    body: `${approval.requestNumber} from ${approval.submittedByName}${approval.levels?.length > 1 ? ` · level ${approval.currentLevel + 1} of ${approval.levels.length}` : ""}${approval.summary ? ` · ${approval.summary}` : ""}`,
    link: `/approvals/${approval._id}`,
  }, { session, email: true });
}

export async function notifyApprovalOutcome(approval, actorName, session) {
  const words = { approved: ["approved", "success"], rejected: ["rejected", "danger"], changes_requested: ["sent back for changes", "warning"] }[approval.status];
  if (!words) return 0;
  const last = approval.history?.[approval.history.length - 1];
  return notify(approval.submittedBy, {
    type: "approval.decided", severity: words[1],
    title: `${approval.requestNumber} ${words[0]}`,
    body: `${approval.title} · by ${actorName}${last?.comment ? `: "${last.comment}"` : ""}`,
    link: `/approvals/${approval._id}`,
  }, { session });
}
