import mongoose from "mongoose";
import ApprovalRuleModel from "../models/approvalRule.model.js";
import ApprovalRequestModel from "../models/approvalRequest.model.js";
import UserModel from "../../models/user.model.js";
import { getApprovalType } from "../approvalTypes.js";
import { nextApprovalNumber } from "../utils/sequence.js";
import { withTransaction } from "../utils/transaction.js";
import { HttpError } from "../utils/http.js";
import { logAudit } from "../utils/audit.js";
import { getEffectivePermissions } from "../middleware/erpAuth.js";
import { userBranchScope } from "../utils/branchScope.js";
import ApprovalDelegationModel from "../models/approvalDelegation.model.js";
import { notify, notifyApprovalWaiting, notifyApprovalOutcome } from "./notificationService.js";

// ─────────────────────────────────────────────────────────────
// The approval engine.
//
// Modules (products now; stock, purchases, sales... later) never
// decide who approves. They:
//   1. ask  checkApproval(type, user)   -> is approval needed?
//   2. call submitApproval(...)         -> creates the request
//   3. register handlers                -> the engine calls them when
//                                          the request is approved,
//                                          rejected, sent back or cancelled.
// ─────────────────────────────────────────────────────────────

const DEFAULT_LEVEL = { label: "Super Admin", approverRoles: [], minAmount: 0 };
const handlers = new Map();

/**
 * handler = { onApproved, onRejected, onChangesRequested, onCancelled }
 * Each receives { approval, actor, session } and runs inside the same
 * database transaction as the decision.
 */
export function registerApprovalHandler(type, handler) {
  handlers.set(type, handler);
}

async function runHandler(event, approval, actor, session) {
  const handler = handlers.get(approval.type);
  if (handler?.[event]) await handler[event]({ approval, actor, session });
}

export async function getRule(type) {
  const rule = await ApprovalRuleModel.findOne({ type }).lean();
  return (
    rule || {
      type,
      requiresApproval: true,
      autoApproveSuperAdmin: true,
      allowSelfApproval: false,
      levels: [DEFAULT_LEVEL],
    }
  );
}

/** Does this user's action of this type need approval? */
export async function checkApproval(type, actor) {
  const rule = await getRule(type);
  if (!rule.requiresApproval) {
    return { needed: false, rule, note: "Approval not required by the current rule" };
  }
  if (actor?.isSuperAdmin && rule.autoApproveSuperAdmin) {
    return { needed: false, rule, note: "Auto-approved (done by Super Admin)" };
  }
  return { needed: true, rule };
}

// Level 1 always applies; higher levels only when amount >= their minAmount.
function buildLevels(rule, amount) {
  const levels = rule.levels?.length ? rule.levels : [DEFAULT_LEVEL];
  return levels
    .filter((level, index) => index === 0 || (Number(level.minAmount) || 0) <= (Number(amount) || 0))
    .map((level) => ({
      label: level.label || "Approval",
      approverRoles: level.approverRoles || [],
      minAmount: level.minAmount || 0,
      status: "pending",
    }));
}

/** Creates a new approval request. Call inside withTransaction and pass the session. */
export async function submitApproval({
  request, rule, type, entityType, entityId, title, summary = "",
  previousValue = null, proposedValue = null, payload = null,
  amount = null, reason = "", documents = [], branch = null, session = null,
}) {
  const actor = request.erpUser;
  const meta = getApprovalType(type);
  const requestNumber = await nextApprovalNumber(session);

  const [approval] = await ApprovalRequestModel.create(
    [
      {
        requestNumber,
        type,
        module: meta?.module || type.split(".")[0],
        entityType,
        entityId: entityId ? String(entityId) : "",
        title,
        summary,
        branch,
        submittedBy: actor._id,
        submittedByName: actor.name,
        reason: String(reason || "").trim(),
        previousValue,
        proposedValue,
        payload,
        amount,
        documents,
        levels: buildLevels(rule, amount),
        allowSelfApproval: Boolean(rule.allowSelfApproval),
        slaHours: rule.slaHours ?? 24,
        levelStartedAt: new Date(),
        history: [{ action: "submitted", by: actor._id, byName: actor.name, comment: String(reason || "").trim() }],
      },
    ],
    { session }
  );

  await notifyApprovalWaiting(approval, session); // Phase 10: bell (+ optional e-mail) for the approvers
  return approval;
}

/** The requester fixes a request that was sent back and submits it again. */
export async function resubmitApproval({
  request, approvalId, rule, type, title, summary, previousValue, proposedValue, payload, comment = "", session = null, amount,
}) {
  const actor = request.erpUser;
  const approval = await ApprovalRequestModel.findById(approvalId).session(session);
  if (!approval || approval.status !== "changes_requested") {
    throw new HttpError(409, "This request is not waiting for changes");
  }
  if (String(approval.submittedBy) !== String(actor._id) && !actor.isSuperAdmin) {
    throw new HttpError(403, `Only ${approval.submittedByName} can resubmit this request`);
  }

  if (type) approval.type = type;
  if (title) approval.title = title;
  if (summary !== undefined) approval.summary = summary;
  approval.previousValue = previousValue;
  approval.proposedValue = proposedValue;
  approval.payload = payload;
  if (amount !== undefined) approval.amount = amount; // e.g. a corrected payroll total
  approval.levels = buildLevels(rule, approval.amount);
  approval.currentLevel = 0;
  approval.status = "pending";
  approval.levelStartedAt = new Date();
  approval.slaHours = rule.slaHours ?? approval.slaHours;
  approval.assignedTo = null;
  approval.assignedToName = "";
  approval.history.push({ action: "resubmitted", by: actor._id, byName: actor.name, comment: String(comment || "").trim() });

  await approval.save({ session });
  await notifyApprovalWaiting(approval, session);
  return approval;
}

// ── Who can do what ──

// Branch-limited users only handle requests from their own branches.
function inBranchScope(user, permissions, approval) {
  const scope = userBranchScope(user, permissions);
  return scope === null || !approval.branch || scope.includes(String(approval.branch?._id || approval.branch));
}

export function canView(user, permissions, approval) {
  if (String(approval.submittedBy) === String(user._id) || user.isSuperAdmin) return true;
  return permissions.has("approvals.view") && inBranchScope(user, permissions, approval);
}

export function canDecide(user, permissions, approval) {
  if (approval.status !== "pending") return false;
  if (user.isSuperAdmin) return true;
  if (!permissions.has("approvals.approve")) return false;
  if (!inBranchScope(user, permissions, approval)) return false;
  if (!approval.allowSelfApproval && String(approval.submittedBy) === String(user._id)) return false;
  if (approval.assignedTo && String(approval.assignedTo) === String(user._id)) return true;

  const level = approval.levels[approval.currentLevel];
  const roleId = user.erpRole?._id ? String(user.erpRole._id) : null;
  return Boolean(roleId && level?.approverRoles?.some((r) => String(r) === roleId));
}

export function canCancel(user, approval) {
  return (
    ["pending", "changes_requested"].includes(approval.status) &&
    (user.isSuperAdmin || String(approval.submittedBy) === String(user._id))
  );
}

/** MongoDB filter for "requests waiting for this user's decision". */
export function awaitingMeFilter(user, permissions) {
  if (user.isSuperAdmin) return { status: "pending" };
  if (!permissions.has("approvals.approve")) return { _id: null };

  const roleId = user.erpRole?._id || null;
  const mine = [{ assignedTo: user._id }];
  if (roleId) {
    mine.push({
      $expr: {
        $in: [roleId, { $ifNull: [{ $arrayElemAt: ["$levels.approverRoles", "$currentLevel"] }, []] }],
      },
    });
  }

  const and = [{ $or: mine }, { $or: [{ allowSelfApproval: true }, { submittedBy: { $ne: user._id } }] }];
  const scope = userBranchScope(user, permissions);
  if (scope !== null) and.push({ $or: [{ branch: null }, { branch: { $in: scope } }] });
  return { status: "pending", $and: and };
}

// ── Delegation (Phase 9) ──

/** People who have delegated their approvals to this user right now: [{ user, permissions }] */
export async function activeDelegators(userId) {
  const now = new Date();
  const rows = await ApprovalDelegationModel.find({ to: userId, cancelled: false, startDate: { $lte: now }, endDate: { $gte: now } }).lean();
  if (!rows.length) return [];
  const users = await UserModel.find({ _id: { $in: rows.map((r) => r.from) }, deletedAt: null, status: "Active" }).populate("erpRole");
  return users.map((u) => ({ user: u, permissions: new Set(getEffectivePermissions(u)) }));
}

/**
 * Can `user` decide, either personally or on behalf of someone who delegated to them?
 * A Super Admin's delegate only gets the Super-Admin-only steps (and requests assigned to them),
 * never blanket powers. Returns { allowed, onBehalfOf }.
 */
export function canDecideAs(user, permissions, approval, delegators = []) {
  if (canDecide(user, permissions, approval)) return { allowed: true, onBehalfOf: null };
  if (approval.status !== "pending") return { allowed: false, onBehalfOf: null };
  if (String(approval.submittedBy) === String(user._id) && !approval.allowSelfApproval) return { allowed: false, onBehalfOf: null };
  for (const d of delegators) {
    if (String(approval.submittedBy) === String(d.user._id) && !approval.allowSelfApproval) continue;
    let ok;
    if (d.user.isSuperAdmin) {
      const level = approval.levels[approval.currentLevel];
      ok = String(approval.assignedTo || "") === String(d.user._id) || !(level?.approverRoles?.length);
    } else ok = canDecide(d.user, d.permissions, approval);
    if (ok) return { allowed: true, onBehalfOf: d.user };
  }
  return { allowed: false, onBehalfOf: null };
}

/** "Awaiting me" including requests of people who delegated to me. */
export async function awaitingMeFilterAsync(user, permissions) {
  const own = awaitingMeFilter(user, permissions);
  const delegators = await activeDelegators(user._id);
  if (!delegators.length) return own;
  const parts = [own];
  for (const d of delegators) {
    const base = d.user.isSuperAdmin
      ? { status: "pending", $or: [{ assignedTo: d.user._id }, { $expr: { $eq: [{ $size: { $ifNull: [{ $arrayElemAt: ["$levels.approverRoles", "$currentLevel"] }, []] } }, 0] } }] }
      : awaitingMeFilter(d.user, d.permissions);
    parts.push({ $and: [base, { $or: [{ allowSelfApproval: true }, { submittedBy: { $nin: [user._id, d.user._id] } }] }] });
  }
  return { $or: parts };
}

const STATUS_WORDS = {
  approved: "already approved",
  rejected: "already rejected",
  changes_requested: "waiting for changes from the requester",
  cancelled: "cancelled",
};

async function findForwardTarget(userId) {
  if (!mongoose.Types.ObjectId.isValid(userId)) throw new HttpError(400, "Choose who to forward to");
  const target = await UserModel.findOne({ _id: userId, deletedAt: null, status: "Active" }).populate("erpRole");
  const permissions = target ? getEffectivePermissions(target) : [];
  if (!target || !(target.isSuperAdmin || (target.isStaff && permissions.includes("approvals.approve")))) {
    throw new HttpError(400, "That person cannot approve requests");
  }
  return target;
}

/**
 * Records a decision.
 * action: "approve" | "reject" | "request_changes" | "forward" | "comment"
 */
export async function decide(request, approvalId, { action, comment = "", forwardTo } = {}) {
  const user = request.erpUser;
  const permissions = request.erpPermissions;
  const text = String(comment || "").trim();

  if (!["approve", "reject", "request_changes", "forward", "comment"].includes(action)) {
    throw new HttpError(400, "Unknown action");
  }
  if (["reject", "request_changes", "comment"].includes(action) && !text) {
    throw new HttpError(400, action === "comment" ? "Write a comment" : "Please write a reason so the requester knows what to fix");
  }
  if (!mongoose.Types.ObjectId.isValid(approvalId)) throw new HttpError(400, "Invalid request id");

  const forwardUser = action === "forward" ? await findForwardTarget(forwardTo) : null;
  const delegators = action === "comment" ? [] : await activeDelegators(user._id);

  const approval = await withTransaction(async (session) => {
    const doc = await ApprovalRequestModel.findById(approvalId).session(session);
    if (!doc) throw new HttpError(404, "Approval request not found");

    // Comments are allowed from anyone who can see the request, at any time.
    if (action === "comment") {
      if (!canView(user, permissions, doc)) throw new HttpError(403, "You cannot see this request");
      doc.history.push({ action: "commented", by: user._id, byName: user.name, comment: text, level: doc.currentLevel });
      await doc.save({ session });
      return doc;
    }

    if (doc.status !== "pending") throw new HttpError(409, `This request is ${STATUS_WORDS[doc.status] || doc.status}`);
    const as = canDecideAs(user, permissions, doc, delegators);
    if (!as.allowed) {
      throw new HttpError(403, String(doc.submittedBy) === String(user._id) && !doc.allowSelfApproval
        ? "You cannot approve your own request"
        : "You are not an approver for this step");
    }

    const entry = { by: user._id, byName: user.name, comment: text, level: doc.currentLevel, onBehalfOfName: as.onBehalfOf?.name || "" };

    if (action === "forward") {
      if (String(forwardUser._id) === String(doc.submittedBy) && !doc.allowSelfApproval) {
        throw new HttpError(400, "You cannot forward a request to the person who submitted it");
      }
      doc.assignedTo = forwardUser._id;
      doc.assignedToName = forwardUser.name;
      doc.history.push({ ...entry, action: "forwarded", forwardedTo: forwardUser._id, forwardedToName: forwardUser.name });
      await doc.save({ session });
      await notify(forwardUser._id, {
        type: "approval.request", severity: "warning", title: `${user.name} forwarded ${doc.requestNumber} to you`,
        body: `${doc.title}${text ? ` · "${text}"` : ""}`, link: `/approvals/${doc._id}`,
      }, { session, email: true });
      return doc;
    }

    const level = doc.levels[doc.currentLevel];
    level.decidedBy = user._id;
    level.decidedByName = as.onBehalfOf ? `${user.name} (for ${as.onBehalfOf.name})` : user.name;
    level.decidedAt = new Date();
    level.comment = text;
    doc.assignedTo = null;
    doc.assignedToName = "";

    if (action === "approve") {
      level.status = "approved";
      doc.history.push({ ...entry, action: "approved" });

      // More levels to go: move to the next level and wait.
      if (doc.currentLevel < doc.levels.length - 1) {
        doc.currentLevel += 1;
        doc.levelStartedAt = new Date();
        await doc.save({ session });
        await notifyApprovalWaiting(doc, session);
        return doc;
      }

      doc.status = "approved";
      doc.decidedBy = user._id;
      doc.decidedAt = new Date();
      await doc.save({ session });
      await runHandler("onApproved", doc, user, session);
      await notifyApprovalOutcome(doc, user.name, session);
      return doc;
    }

    if (action === "reject") {
      level.status = "rejected";
      doc.status = "rejected";
      doc.decidedBy = user._id;
      doc.decidedAt = new Date();
      doc.history.push({ ...entry, action: "rejected" });
      await doc.save({ session });
      await runHandler("onRejected", doc, user, session);
      await notifyApprovalOutcome(doc, user.name, session);
      return doc;
    }

    // request_changes
    doc.status = "changes_requested";
    doc.history.push({ ...entry, action: "changes_requested" });
    await doc.save({ session });
    await runHandler("onChangesRequested", doc, user, session);
    await notifyApprovalOutcome(doc, user.name, session);
    return doc;
  });

  const auditAction = { approve: "approve", reject: "reject", request_changes: "request_changes", forward: "forward", comment: "comment" }[action];
  await logAudit(request, {
    action: `approval.${auditAction}`,
    module: "approvals",
    entityType: "ApprovalRequest",
    entityId: approval._id,
    description:
      action === "approve" && approval.status === "approved"
        ? `Approved ${approval.requestNumber} (${approval.title})`
        : action === "approve"
          ? `Approved level ${approval.currentLevel} of ${approval.requestNumber}`
          : action === "forward"
            ? `Forwarded ${approval.requestNumber} to ${approval.assignedToName}`
            : `${auditAction.replace("_", " ")} on ${approval.requestNumber}`,
    after: text ? { comment: text } : null,
  });

  return approval;
}

/** The requester (or Super Admin) withdraws a request. */
export async function cancelApproval(request, approvalId, comment = "") {
  const user = request.erpUser;
  if (!mongoose.Types.ObjectId.isValid(approvalId)) throw new HttpError(400, "Invalid request id");

  const approval = await withTransaction(async (session) => {
    const doc = await ApprovalRequestModel.findById(approvalId).session(session);
    if (!doc) throw new HttpError(404, "Approval request not found");
    if (!canCancel(user, doc)) throw new HttpError(403, "Only the requester can cancel an open request");

    doc.status = "cancelled";
    doc.decidedBy = user._id;
    doc.decidedAt = new Date();
    doc.assignedTo = null;
    doc.history.push({ action: "cancelled", by: user._id, byName: user.name, comment: String(comment || "").trim() });
    await doc.save({ session });
    await runHandler("onCancelled", doc, user, session);
    return doc;
  });

  await logAudit(request, {
    action: "approval.cancel", module: "approvals", entityType: "ApprovalRequest", entityId: approval._id,
    description: `Cancelled ${approval.requestNumber} (${approval.title})`,
  });

  return approval;
}
