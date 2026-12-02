import mongoose from "mongoose";
import ApprovalRequestModel from "../models/approvalRequest.model.js";
import ApprovalRuleModel from "../models/approvalRule.model.js";
import RoleModel from "../models/role.model.js";
import UserModel from "../../models/user.model.js";
import { APPROVAL_TYPES, CURRENT_PHASE, getApprovalType, isActiveType } from "../approvalTypes.js";
import { HttpError, ok } from "../utils/http.js";
import { logAudit } from "../utils/audit.js";
import { getPagination, paginated, escapeRegex } from "../utils/pagination.js";
import { branchScope } from "../utils/branchScope.js";
import {
  awaitingMeFilterAsync, canDecideAs, activeDelegators, canView, canCancel, decide, cancelApproval, getRule,
} from "../services/approvalEngine.js";
import ApprovalDelegationModel from "../models/approvalDelegation.model.js";
import { getEffectivePermissions } from "../middleware/erpAuth.js";

const HOUR = 3600000;

/** Pending longer than the rule's response-time target (counted from when the current level started). */
export function overdueExpr(now = new Date()) {
  const sla = { $ifNull: ["$slaHours", 24] };
  return {
    status: "pending",
    $expr: { $and: [{ $gt: [sla, 0] }, { $gt: [{ $subtract: [now, { $ifNull: ["$levelStartedAt", "$createdAt"] }] }, { $multiply: [sla, HOUR] }] }] },
  };
}

function timing(approval) {
  const started = new Date(approval.levelStartedAt || approval.createdAt);
  const waitingHours = Math.round(((Date.now() - started.getTime()) / HOUR) * 10) / 10;
  const sla = approval.slaHours ?? 24;
  return { waitingHours, slaHours: sla, overdue: approval.status === "pending" && sla > 0 && waitingHours > sla };
}

const hasPerm = (request, p) => request.erpUser.isSuperAdmin || request.erpPermissions.has(p);

// Link from a request to the record it is about (used by the admin app).
function entityLink(approval) {
  const kinds = {
    Product: "product", StockAdjustment: "adjustment", StockTransfer: "transfer", Branch: "branch", Warehouse: "warehouse",
    PurchaseRequisition: "requisition", PurchaseOrder: "purchaseOrder", SupplierPayment: "supplierPayment", PurchaseReturn: "purchaseReturn",
    SalesInvoice: "salesInvoice", SalesReturn: "salesReturn", Customer: "customer", SalesOrder: "salesOrder", Expense: "expense", ManualJournal: "manualJournal", Employee: "employee", PayrollRun: "payroll", User: "user", DocumentFile: "document",
  };
  if (kinds[approval.entityType] && approval.entityId) return { kind: kinds[approval.entityType], id: approval.entityId };
  return null;
}

function toRow(approval) {
  return {
    _id: approval._id,
    requestNumber: approval.requestNumber,
    type: approval.type,
    typeLabel: getApprovalType(approval.type)?.label || approval.type,
    queue: getApprovalType(approval.type)?.queue || "",
    title: approval.title,
    summary: approval.summary,
    submittedBy: approval.submittedBy,
    submittedByName: approval.submittedByName,
    status: approval.status,
    currentLevel: approval.currentLevel,
    levelCount: approval.levels?.length || 1,
    amount: approval.amount,
    assignedToName: approval.assignedToName,
    ...timing(approval),
    createdAt: approval.createdAt,
    updatedAt: approval.updatedAt,
  };
}

// ── GET /api/erp/approvals?view=awaiting|pending|mine|all&type=&status=&search=&page= ──
export async function listApprovals(request, response) {
  const user = request.erpUser;
  const { page, limit, skip } = getPagination(request.query);
  const q = request.query;

  // People without approvals.view see their own requests, plus "awaiting me" (only what they may decide,
  // e.g. as someone's delegate). The full pending/all lists need approvals.view.
  const view = hasPerm(request, "approvals.view") ? q.view || "awaiting" : q.view === "awaiting" ? "awaiting" : "mine";

  let filter = {};
  if (view === "awaiting") filter = await awaitingMeFilterAsync(user, request.erpPermissions);
  else if (view === "pending") filter = { status: "pending" };
  else if (view === "mine") filter = { submittedBy: user._id };

  // Branch-limited users only see requests from their branches (plus their own).
  const scope = branchScope(request);
  if (scope !== null && view !== "mine" && view !== "awaiting") {
    filter.$and = [...(filter.$and || []), { $or: [{ branch: null }, { branch: { $in: scope } }, { submittedBy: user._id }] }];
  }

  if (q.type) filter.type = q.type;
  if (q.queue) filter.type = { $in: APPROVAL_TYPES.filter((t) => t.queue === q.queue).map((t) => t.type) };
  if (q.status && view !== "awaiting") filter.status = q.status;
  if (q.search) {
    const regex = new RegExp(escapeRegex(q.search), "i");
    filter = { $and: [filter, { $or: [{ requestNumber: regex }, { title: regex }, { submittedByName: regex }] }] };
  }
  if (q.overdue === "1") filter = { $and: [filter, overdueExpr()] };

  const [items, total] = await Promise.all([
    ApprovalRequestModel.find(filter).select("-payload -previousValue -proposedValue -history").sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    ApprovalRequestModel.countDocuments(filter),
  ]);

  return ok(response, { ...paginated(items.map(toRow), total, page, limit), view });
}

// ── GET /api/erp/approvals/summary ── counts for the sidebar badge and dashboard
export async function approvalSummary(request, response) {
  const user = request.erpUser;
  const awaiting = await awaitingMeFilterAsync(user, request.erpPermissions);
  const [awaitingMe, myOpen, allPending, overdueMine, overdueAll, delegatedToMe] = await Promise.all([
    ApprovalRequestModel.countDocuments(awaiting),
    ApprovalRequestModel.countDocuments({ submittedBy: user._id, status: { $in: ["pending", "changes_requested"] } }),
    hasPerm(request, "approvals.view")
      ? ApprovalRequestModel.countDocuments({
        status: "pending",
        ...(branchScope(request) === null ? {} : { $or: [{ branch: null }, { branch: { $in: branchScope(request) } }] }),
      })
      : null,
    ApprovalRequestModel.countDocuments({ $and: [awaiting, overdueExpr()] }),
    hasPerm(request, "approvals.view")
      ? ApprovalRequestModel.countDocuments({ $and: [overdueExpr(), branchScope(request) === null ? {} : { $or: [{ branch: null }, { branch: { $in: branchScope(request) } }] }] })
      : null,
    activeDelegators(user._id).then((list) => list.map((d) => d.user.name)),
  ]);
  return ok(response, { awaitingMe, myOpen, allPending, overdueMine, overdueAll, delegatedToMe });
}

// ── GET /api/erp/approvals/:id ──
export async function getApproval(request, response) {
  if (!mongoose.Types.ObjectId.isValid(request.params.id)) throw new HttpError(400, "Invalid request id");
  const approval = await ApprovalRequestModel.findById(request.params.id)
    .select("-payload")
    .populate("levels.approverRoles", "name")
    .populate("branch", "name code")
    .lean();
  if (!approval) throw new HttpError(404, "Approval request not found");

  // canDecide expects role ids, so compare against the raw ids.
  const forCheck = {
    ...approval,
    branch: approval.branch?._id || approval.branch,
    levels: approval.levels.map((l) => ({ ...l, approverRoles: (l.approverRoles || []).map((r) => r._id) })),
  };
  const delegators = await activeDelegators(request.erpUser._id);
  const as = canDecideAs(request.erpUser, request.erpPermissions, forCheck, delegators);
  // A delegate may open what they can decide, even without approvals.view.
  if (!canView(request.erpUser, request.erpPermissions, approval) && !as.allowed) throw new HttpError(403, "You cannot see this request");

  return ok(response, {
    ...approval,
    typeLabel: getApprovalType(approval.type)?.label || approval.type,
    queue: getApprovalType(approval.type)?.queue || "",
    entity: entityLink(approval),
    ...timing(approval),
    decidingFor: as.onBehalfOf?.name || null,
    permissions: {
      canDecide: as.allowed,
      canCancel: canCancel(request.erpUser, approval),
      canComment: true,
    },
  });
}

// ── POST /api/erp/approvals/:id/decide  { action, comment, forwardTo } ──
export async function decideApproval(request, response) {
  const approval = await decide(request, request.params.id, request.body || {});
  const messages = {
    approve: approval.status === "approved" ? "Approved and applied" : "Approved. Sent to the next approval level.",
    reject: "Request rejected",
    request_changes: "Sent back to the requester for changes",
    forward: `Forwarded to ${approval.assignedToName}`,
    comment: "Comment added",
  };
  return ok(response, toRow(approval), messages[request.body?.action] || "Done");
}

// ── POST /api/erp/approvals/bulk  { ids: [], action: approve|reject, comment } ──
// Each request still goes through every check and its module's handler; one failure does not stop the others.
export async function bulkDecide(request, response) {
  const { ids, action, comment = "" } = request.body || {};
  if (!["approve", "reject"].includes(action)) throw new HttpError(400, "Bulk action must be approve or reject");
  if (!Array.isArray(ids) || !ids.length) throw new HttpError(400, "Choose at least one request");
  if (ids.length > 50) throw new HttpError(400, "At most 50 requests at a time");
  if (action === "reject" && !String(comment).trim()) throw new HttpError(400, "Write a reason for the rejection");
  const results = [];
  for (const id of ids) {
    try {
      const approval = await decide(request, id, { action, comment });
      results.push({ _id: id, ok: true, requestNumber: approval.requestNumber, status: approval.status });
    } catch (error) {
      results.push({ _id: id, ok: false, message: error.message });
    }
  }
  const done = results.filter((r) => r.ok).length;
  return ok(response, { results, done, failed: results.length - done },
    `${done} request(s) ${action === "approve" ? "approved" : "rejected"}${results.length - done ? `, ${results.length - done} could not be` : ""}`);
}

// ── Delegations: GET /approvals/delegations?all=1, POST { to, from?, startDate, endDate, reason }, POST /:id/cancel ──
export async function listDelegations(request, response) {
  const user = request.erpUser;
  const filter = user.isSuperAdmin && request.query.all === "1" ? {} : { $or: [{ from: user._id }, { to: user._id }] };
  const items = await ApprovalDelegationModel.find(filter).sort({ cancelled: 1, endDate: -1 }).limit(100).lean();
  const now = new Date();
  return ok(response, items.map((d) => ({ ...d, active: !d.cancelled && d.startDate <= now && d.endDate >= now, upcoming: !d.cancelled && d.startDate > now })));
}

export async function createDelegation(request, response) {
  const user = request.erpUser;
  const body = request.body || {};
  const fromId = body.from && user.isSuperAdmin ? body.from : user._id;
  const from = await UserModel.findOne({ _id: fromId, deletedAt: null }).populate("erpRole");
  if (!from) throw new HttpError(400, "Person not found");
  if (!from.isSuperAdmin && !getEffectivePermissions(from).includes("approvals.approve")) throw new HttpError(400, `${from.name} is not an approver, so there is nothing to delegate`);
  if (!mongoose.Types.ObjectId.isValid(body.to)) throw new HttpError(400, "Choose who will decide in their place");
  if (String(body.to) === String(from._id)) throw new HttpError(400, "Choose someone else");
  const to = await UserModel.findOne({ _id: body.to, deletedAt: null, status: "Active", $or: [{ isStaff: true }, { isSuperAdmin: true }] }).select("name");
  if (!to) throw new HttpError(400, "The delegate must be an active staff member");
  const start = new Date(`${body.startDate}T00:00:00+05:30`);
  const end = new Date(`${body.endDate}T23:59:59.999+05:30`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) throw new HttpError(400, "Enter the from and to dates");
  if (end < start) throw new HttpError(400, "The end date is before the start date");
  if ((end - start) / (24 * HOUR) > 90) throw new HttpError(400, "A delegation can last at most 90 days");
  if (end < new Date()) throw new HttpError(400, "That period is already over");
  const overlap = await ApprovalDelegationModel.exists({ from: from._id, cancelled: false, startDate: { $lte: end }, endDate: { $gte: start } });
  if (overlap) throw new HttpError(409, `${from.name} already has a delegation in that period`);
  const doc = await ApprovalDelegationModel.create({
    from: from._id, fromName: from.name, to: to._id, toName: to.name, startDate: start, endDate: end,
    reason: String(body.reason || "").trim(), createdBy: user._id, createdByName: user.name,
  });
  await logAudit(request, {
    action: "approval.delegate", module: "approvals", entityType: "ApprovalDelegation", entityId: doc._id,
    description: `${from.name}'s approvals delegated to ${to.name} from ${body.startDate} to ${body.endDate}${doc.reason ? ` (${doc.reason})` : ""}`,
  });
  return ok(response, doc, `${to.name} will decide for ${from.name} from ${body.startDate} to ${body.endDate}`, 201);
}

export async function cancelDelegation(request, response) {
  const doc = await ApprovalDelegationModel.findById(request.params.id);
  if (!doc) throw new HttpError(404, "Delegation not found");
  if (!request.erpUser.isSuperAdmin && String(doc.from) !== String(request.erpUser._id)) throw new HttpError(403, "Only the person who delegated can end it");
  if (doc.cancelled) throw new HttpError(409, "Already ended");
  doc.cancelled = true;
  doc.cancelledAt = new Date();
  await doc.save();
  await logAudit(request, { action: "approval.delegate_end", module: "approvals", entityType: "ApprovalDelegation", entityId: doc._id, description: `Ended delegation ${doc.fromName} → ${doc.toName}` });
  return ok(response, doc, "Delegation ended");
}

// ── POST /api/erp/approvals/:id/cancel ──
export async function cancelApprovalRequest(request, response) {
  const approval = await cancelApproval(request, request.params.id, request.body?.comment);
  return ok(response, toRow(approval), "Request cancelled");
}

// ── GET /api/erp/approvals/approvers ── people a request can be forwarded to
export async function listApprovers(request, response) {
  const roles = await RoleModel.find({ isActive: true, permissions: "approvals.approve" }).select("_id name").lean();
  const users = await UserModel.find({
    deletedAt: null,
    status: "Active",
    _id: { $ne: request.erpUser._id },
    $or: [{ isSuperAdmin: true }, { isStaff: true, erpRole: { $in: roles.map((r) => r._id) } }],
  })
    .select("name email isSuperAdmin erpRole")
    .populate("erpRole", "name")
    .sort({ name: 1 })
    .lean();

  return ok(response, users.map((u) => ({
    _id: u._id, name: u.name, email: u.email, role: u.isSuperAdmin ? "Super Admin" : u.erpRole?.name || "",
  })));
}

// ── GET /api/erp/approvals/rules ──
export async function listRules(request, response) {
  const [rules, roles] = await Promise.all([
    ApprovalRuleModel.find().lean(),
    RoleModel.find({ isActive: true }).select("name permissions").sort({ name: 1 }).lean(),
  ]);
  const ruleMap = new Map(rules.map((r) => [r.type, r]));

  const items = await Promise.all(APPROVAL_TYPES.map(async (meta) => ({
    ...meta,
    available: meta.phase <= CURRENT_PHASE,
    rule: ruleMap.get(meta.type) || (await getRule(meta.type)),
  })));

  return ok(response, {
    types: items,
    roles: roles.map((r) => ({ _id: r._id, name: r.name, canApprove: r.permissions.includes("approvals.approve") })),
  });
}

// ── PUT /api/erp/approvals/rules/:type ── (Super Admin)
export async function updateRule(request, response) {
  const { type } = request.params;
  if (!getApprovalType(type)) throw new HttpError(404, "Unknown approval type");
  if (!isActiveType(type)) throw new HttpError(400, "This approval type is not available yet");

  const body = request.body || {};
  const levelsInput = Array.isArray(body.levels) ? body.levels : [];
  if (levelsInput.length < 1 || levelsInput.length > 5) throw new HttpError(400, "A rule needs between 1 and 5 approval levels");

  const roleIds = [...new Set(levelsInput.flatMap((l) => l.approverRoles || []).map(String))];
  if (roleIds.some((id) => !mongoose.Types.ObjectId.isValid(id))) throw new HttpError(400, "Invalid role");
  const foundRoles = await RoleModel.countDocuments({ _id: { $in: roleIds } });
  if (foundRoles !== roleIds.length) throw new HttpError(400, "One of the chosen roles does not exist");

  const levels = levelsInput.map((level, index) => {
    const minAmount = index === 0 ? 0 : Number(level.minAmount) || 0;
    if (minAmount < 0) throw new HttpError(400, "Minimum amount cannot be negative");
    return {
      label: String(level.label || `Level ${index + 1}`).trim().slice(0, 60),
      approverRoles: [...new Set((level.approverRoles || []).map(String))],
      minAmount,
    };
  });

  const before = await ApprovalRuleModel.findOne({ type }).lean();
  const rule = await ApprovalRuleModel.findOneAndUpdate(
    { type },
    {
      $set: {
        requiresApproval: Boolean(body.requiresApproval),
        autoApproveSuperAdmin: body.autoApproveSuperAdmin !== false,
        allowSelfApproval: Boolean(body.allowSelfApproval),
        slaHours: Math.min(720, Math.max(0, Number(body.slaHours ?? 24) || 0)),
        levels,
        updatedBy: request.erpUser._id,
      },
    },
    { new: true, upsert: true, runValidators: true }
  ).lean();

  const pick = (r) => r && {
    requiresApproval: r.requiresApproval, autoApproveSuperAdmin: r.autoApproveSuperAdmin,
    allowSelfApproval: r.allowSelfApproval, slaHours: r.slaHours, levels: JSON.stringify(r.levels?.map((l) => ({ label: l.label, roles: l.approverRoles?.length || 0, minAmount: l.minAmount }))),
  };

  await logAudit(request, {
    action: "approval_rule.update", module: "approvals", entityType: "ApprovalRule", entityId: type,
    description: `Updated approval rule for ${getApprovalType(type).label}`,
    before: pick(before), after: pick(rule),
  });

  return ok(response, rule, "Approval rule saved. It applies to new requests; open requests keep their original steps.");
}
