import mongoose from "mongoose";
import UserModel from "../../models/user.model.js";
import RoleModel from "../models/role.model.js";
import BranchModel from "../models/branch.model.js";
import { HttpError, ok } from "../utils/http.js";
import { logAudit, diffFields } from "../utils/audit.js";
import { getPagination, paginated, escapeRegex, getSort } from "../utils/pagination.js";
import { validatePassword, hashPassword } from "./auth.controller.js";
import { checkApproval, submitApproval } from "../services/approvalEngine.js";
import { describeAccess } from "../services/adminApprovalService.js";
import { withTransaction } from "../utils/transaction.js";

const SAFE_FIELDS = "name email mobile status isSuperAdmin isStaff erpRole branches commissionPercent lastLogin createdAt lockUntil erpApproval pendingAccess deleteApproval twoFactor.enabled";

function toRow(user) {
  return {
    _id: user._id,
    name: user.name,
    email: user.email,
    mobile: user.mobile,
    status: user.status,
    isSuperAdmin: Boolean(user.isSuperAdmin),
    role: user.isSuperAdmin
      ? { name: "Super Admin", slug: "super-admin" }
      : user.erpRole ? { _id: user.erpRole._id, name: user.erpRole.name, slug: user.erpRole.slug } : null,
    branches: (user.branches || []).map((b) => (b?.name ? { _id: b._id, name: b.name, code: b.code } : { _id: b })),
    commissionPercent: user.commissionPercent || 0,
    lastLogin: user.lastLogin,
    locked: Boolean(user.lockUntil && user.lockUntil > new Date()),
    createdAt: user.createdAt,
    twoFactorEnabled: Boolean(user.twoFactor?.enabled),
    // Phase 10: changes waiting in the Approval Center
    pending: {
      creation: user.erpApproval || null,
      access: user.pendingAccess?.approval || null,
      deletion: user.deleteApproval || null,
    },
  };
}

// Snapshot used for audit before/after comparisons.
function snapshot(user) {
  return {
    name: user.name,
    mobile: user.mobile,
    status: user.status,
    erpRole: user.erpRole?._id ? String(user.erpRole._id) : user.erpRole ? String(user.erpRole) : null,
    branches: (user.branches || []).map((b) => String(b?._id || b)).sort(),
    commissionPercent: user.commissionPercent || 0,
    isSuperAdmin: Boolean(user.isSuperAdmin)
  };
}

async function findStaffOr404(id) {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new HttpError(400, "Invalid user id");
  const user = await UserModel.findOne({
    _id: id,
    deletedAt: null,
    $or: [{ isStaff: true }, { isSuperAdmin: true }]
  }).populate("erpRole").populate("branches", "name code");
  if (!user) throw new HttpError(404, "User not found");
  return user;
}

// Only a Super Admin may change another Super Admin.
function assertCanManage(actor, target) {
  if (target.isSuperAdmin && !actor.isSuperAdmin) {
    throw new HttpError(403, "Only a Super Admin can manage a Super Admin account");
  }
}

// Branch ids -> validated list (empty list = no branch, which means
// the user sees nothing branch-related unless their role has branches.access_all).
async function resolveBranches(branchIds) {
  if (branchIds === undefined) return undefined;
  const ids = [...new Set((Array.isArray(branchIds) ? branchIds : []).map(String))];
  if (ids.some((id) => !mongoose.Types.ObjectId.isValid(id))) throw new HttpError(400, "Invalid branch");
  const found = await BranchModel.countDocuments({ _id: { $in: ids } });
  if (found !== ids.length) throw new HttpError(400, "One of the chosen branches does not exist");
  return ids;
}

function commissionValue(value) {
  if (value === undefined || value === null || value === "") return undefined;
  const n = Number(value);
  if (!(n >= 0 && n <= 100)) throw new HttpError(400, "Commission must be between 0 and 100%");
  return n;
}

async function resolveRole(roleId) {
  if (!roleId) return null;
  if (!mongoose.Types.ObjectId.isValid(roleId)) throw new HttpError(400, "Invalid role");
  const role = await RoleModel.findOne({ _id: roleId, isActive: true });
  if (!role) throw new HttpError(400, "Selected role does not exist or is inactive");
  return role;
}

// ── GET /api/erp/users ──
export async function listUsers(request, response) {
  const { page, limit, skip } = getPagination(request.query);
  const sort = getSort(request.query, ["name", "email", "createdAt", "lastLogin", "status"]);

  const filter = { deletedAt: null, $or: [{ isStaff: true }, { isSuperAdmin: true }] };

  if (request.query.search) {
    const regex = new RegExp(escapeRegex(request.query.search), "i");
    filter.$and = [{ $or: [{ name: regex }, { email: regex }, { mobile: regex }] }];
  }
  if (["Active", "Inactive"].includes(request.query.status)) filter.status = request.query.status;
  if (request.query.role === "super-admin") filter.isSuperAdmin = true;
  else if (mongoose.Types.ObjectId.isValid(request.query.role)) filter.erpRole = request.query.role;

  const [users, total] = await Promise.all([
    UserModel.find(filter).select(SAFE_FIELDS).populate("erpRole", "name slug").populate("branches", "name code").sort(sort).skip(skip).limit(limit),
    UserModel.countDocuments(filter)
  ]);

  return ok(response, paginated(users.map(toRow), total, page, limit));
}

// ── GET /api/erp/users/:id ──
export async function getUser(request, response) {
  const user = await findStaffOr404(request.params.id);
  return ok(response, toRow(user));
}

// ── POST /api/erp/users ──
export async function createUser(request, response) {
  const actor = request.erpUser;
  const { name, email, mobile, password, roleId, status = "Active", isSuperAdmin = false, branchIds } = request.body || {};
  const branches = (await resolveBranches(branchIds)) || [];

  const cleanEmail = String(email || "").toLowerCase().trim();
  if (!name || !cleanEmail || !password) throw new HttpError(400, "Provide name, email and password");
  if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) throw new HttpError(400, "Enter a valid email");

  const passwordError = validatePassword(password);
  if (passwordError) throw new HttpError(400, passwordError);

  if (isSuperAdmin && !actor.isSuperAdmin) throw new HttpError(403, "Only a Super Admin can create a Super Admin");

  const role = isSuperAdmin ? null : await resolveRole(roleId);
  if (!isSuperAdmin && !role) throw new HttpError(400, "Select a role for this user");

  const existing = await UserModel.findOne({ email: cleanEmail });
  if (existing && !existing.deletedAt && (existing.isStaff || existing.isSuperAdmin)) {
    throw new HttpError(409, "A staff account with this email already exists");
  }
  if (existing) {
    throw new HttpError(409, "This email belongs to a website customer account. Use a different email for staff.");
  }

  // Phase 10: new staff logins go through "user.create" approval (the Super Admin's apply directly).
  const check = await checkApproval("user.create", actor);
  const hashed = await hashPassword(password);
  const user = await withTransaction(async (session) => {
    const [doc] = await UserModel.create([{
      name: String(name).trim(),
      email: cleanEmail,
      mobile: mobile || null,
      password: hashed,
      role: "user",
      isStaff: true,
      isSuperAdmin: Boolean(isSuperAdmin),
      erpRole: role?._id || null,
      branches,
      commissionPercent: commissionValue(request.body?.commissionPercent) ?? 0,
      status: check.needed || status === "Inactive" ? "Inactive" : "Active",
      verify_email: true,
      createdBy: actor._id
    }], { session });
    if (check.needed) {
      const approval = await submitApproval({
        request, rule: check.rule, type: "user.create", entityType: "User", entityId: doc._id,
        title: `New staff login: ${doc.name}`, summary: `${doc.email} · ${role?.name || "Super Admin"}`,
        proposedValue: { Name: doc.name, Email: doc.email, Mobile: doc.mobile || "-", ...(await describeAccess(role?._id, branches)), "Commission %": String(doc.commissionPercent) },
        payload: { userId: doc._id }, reason: String(request.body?.reason || "New staff member"), branch: branches[0] || null, session,
      });
      doc.erpApproval = approval._id;
      await doc.save({ session });
    }
    return doc;
  });

  await logAudit(request, {
    action: check.needed ? "user.create_request" : "user.create", module: "users", entityType: "User", entityId: user._id,
    description: `${check.needed ? "Requested" : "Created"} staff user ${user.name} (${isSuperAdmin ? "Super Admin" : role.name})`,
    after: { name: user.name, email: user.email, role: isSuperAdmin ? "Super Admin" : role.name, status: user.status },
    status: check.needed ? "pending" : "success"
  });

  await user.populate("erpRole");
  await user.populate("branches", "name code");
  return ok(response, toRow(user), check.needed ? "Login created and sent for approval. It works once approved." : "User created", 201);
}

// ── PATCH /api/erp/users/:id ──
export async function updateUser(request, response) {
  const actor = request.erpUser;
  const user = await findStaffOr404(request.params.id);
  assertCanManage(actor, user);

  const isSelf = String(user._id) === String(actor._id);
  const before = snapshot(user);
  const { name, mobile, roleId, status, branchIds } = request.body || {};

  const branches = await resolveBranches(branchIds);
  const currentBranches = (user.branches || []).map((b) => String(b?._id || b)).sort();
  const branchChange = branches !== undefined && JSON.stringify([...branches].sort()) !== JSON.stringify(currentBranches);
  if (branchChange && isSelf && !actor.isSuperAdmin) throw new HttpError(400, "You cannot change your own branches");

  let newRole;
  if (roleId !== undefined && !user.isSuperAdmin && String(roleId) !== String(user.erpRole?._id || "")) {
    if (isSelf) throw new HttpError(400, "You cannot change your own role");
    newRole = await resolveRole(roleId);
    if (!newRole) throw new HttpError(400, "Select a role for this user");
  }

  // Phase 10: who can do what is a sensitive change → "user.permission_change" approval.
  let accessPending = null;
  if (branchChange || newRole) {
    const check = await checkApproval("user.permission_change", actor);
    if (check.needed) {
      if (user.pendingAccess?.approval) throw new HttpError(409, "A role / branch change for this user is already waiting for approval");
      accessPending = await withTransaction(async (session) => {
        const approval = await submitApproval({
          request, rule: check.rule, type: "user.permission_change", entityType: "User", entityId: user._id,
          title: `Access change: ${user.name}`, summary: [newRole && `role → ${newRole.name}`, branchChange && "branches changed"].filter(Boolean).join(", "),
          previousValue: await describeAccess(user.erpRole?._id, currentBranches),
          proposedValue: await describeAccess(newRole?._id || user.erpRole?._id, branchChange ? branches : currentBranches),
          payload: { userId: user._id, ...(newRole ? { roleId: newRole._id } : {}), ...(branchChange ? { branchIds: branches } : {}) },
          reason: String(request.body?.reason || "Change of duties"), branch: currentBranches[0] || null, session,
        });
        await UserModel.updateOne({ _id: user._id }, { $set: { pendingAccess: { roleId: newRole?._id || null, branchIds: branchChange ? branches : [], approval: approval._id } } }, { session });
        return approval;
      });
    } else {
      if (branchChange) user.branches = branches;
      if (newRole) user.erpRole = newRole._id;
    }
  }

  if (name !== undefined) {
    if (!String(name).trim()) throw new HttpError(400, "Name cannot be empty");
    user.name = String(name).trim();
  }
  if (mobile !== undefined) user.mobile = mobile || null;
  const commission = commissionValue(request.body?.commissionPercent);
  if (commission !== undefined) user.commissionPercent = commission;


  if (status !== undefined) {
    if (!["Active", "Inactive"].includes(status)) throw new HttpError(400, "Invalid status");
    if (isSelf && status !== user.status) throw new HttpError(400, "You cannot change your own status");
    if (status !== user.status) {
      user.status = status;
      // Suspending ends all of that user's sessions immediately.
      if (status === "Inactive") user.tokenVersion = (user.tokenVersion || 0) + 1;
    }
  }

  await user.save();
  await user.populate("erpRole");
  await user.populate("branches", "name code");

  const { before: oldValues, after: newValues, changed } = diffFields(before, snapshot(user), Object.keys(before));
  if (changed) {
    await logAudit(request, {
      action: newValues.status === "Inactive" ? "user.suspend" : "user.update",
      module: "users", entityType: "User", entityId: user._id,
      description: `Updated staff user ${user.name}`,
      before: oldValues, after: newValues
    });
  }

  if (accessPending) {
    await logAudit(request, {
      action: "user.access_request", module: "users", entityType: "User", entityId: user._id, status: "pending",
      description: `Requested a role / branch change for ${user.name} (${accessPending.requestNumber})`,
    });
  }
  return ok(response, toRow(await findStaffOr404(user._id)), accessPending ? `Saved. The role / branch change waits for approval (${accessPending.requestNumber}).` : "User updated");
}

// ── POST /api/erp/users/:id/reset-password ──
export async function resetUserPassword(request, response) {
  const actor = request.erpUser;
  const user = await findStaffOr404(request.params.id);
  assertCanManage(actor, user);

  const passwordError = validatePassword(request.body?.password);
  if (passwordError) throw new HttpError(400, passwordError);

  user.password = await hashPassword(request.body.password);
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  user.failedLoginCount = 0;
  user.lockUntil = null;
  await user.save();

  await logAudit(request, {
    action: "user.password_reset", module: "users", entityType: "User", entityId: user._id,
    description: `Reset password for ${user.name}`
  });

  return ok(response, null, "Password reset. The user must log in again.");
}

// ── POST /api/erp/users/:id/unlock ──
export async function unlockUser(request, response) {
  const user = await findStaffOr404(request.params.id);
  assertCanManage(request.erpUser, user);

  user.failedLoginCount = 0;
  user.lockUntil = null;
  await user.save();

  await logAudit(request, {
    action: "user.unlock", module: "users", entityType: "User", entityId: user._id,
    description: `Unlocked ${user.name}`
  });

  return ok(response, null, "Account unlocked");
}

// ── DELETE /api/erp/users/:id ──  (soft delete)
export async function deleteUser(request, response) {
  const actor = request.erpUser;
  const user = await findStaffOr404(request.params.id);
  assertCanManage(actor, user);

  if (String(user._id) === String(actor._id)) throw new HttpError(400, "You cannot delete your own account");

  if (user.isSuperAdmin) {
    const otherSuperAdmins = await UserModel.countDocuments({ isSuperAdmin: true, deletedAt: null, _id: { $ne: user._id } });
    if (otherSuperAdmins === 0) throw new HttpError(400, "The last Super Admin cannot be deleted");
  }

  // Phase 10: deleting data goes through "data.delete" approval (the Super Admin's apply directly).
  const check = await checkApproval("data.delete", actor);
  if (check.needed) {
    if (user.deleteApproval) throw new HttpError(409, "Deleting this user is already waiting for approval");
    const reason = String(request.body?.reason || request.query?.reason || "").trim() || "No longer working here";
    const approval = await withTransaction(async (session) => {
      const doc = await submitApproval({
        request, rule: check.rule, type: "data.delete", entityType: "User", entityId: user._id,
        title: `Delete staff login: ${user.name}`, summary: `${user.email} · ${user.erpRole?.name || ""}`,
        previousValue: { Name: user.name, Email: user.email, Role: user.erpRole?.name || "-", Status: user.status },
        payload: { entity: "User", id: user._id, reason }, reason, branch: user.branches?.[0]?._id || null, session,
      });
      await UserModel.updateOne({ _id: user._id }, { $set: { deleteApproval: doc._id } }, { session });
      return doc;
    });
    await logAudit(request, { action: "user.delete_request", module: "users", entityType: "User", entityId: user._id, status: "pending", description: `Requested deletion of ${user.name} (${approval.requestNumber})` });
    return ok(response, { approval: approval._id }, `Deletion sent for approval (${approval.requestNumber})`, 202);
  }

  user.deletedAt = new Date();
  user.status = "Inactive";
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();

  await logAudit(request, {
    action: "user.delete", module: "users", entityType: "User", entityId: user._id,
    description: `Deleted staff user ${user.name} (soft delete, recoverable)`,
    before: snapshot(user)
  });

  return ok(response, null, "User deleted");
}

// ── POST /api/erp/users/:id/reset-2fa ── (lost phone) turns two-factor login off; the user sets it up again
export async function resetTwoFactor(request, response) {
  const actor = request.erpUser;
  const user = await findStaffOr404(request.params.id);
  assertCanManage(actor, user);
  if (String(user._id) === String(actor._id)) throw new HttpError(400, "Use your own security page to change your two-factor login");
  await UserModel.updateOne({ _id: user._id }, {
    $set: { "twoFactor.enabled": false, "twoFactor.secret": "", "twoFactor.pendingSecret": "", "twoFactor.recoveryCodes": [], "twoFactor.failedCount": 0 },
    $inc: { tokenVersion: 1 },
  });
  await logAudit(request, { action: "user.2fa_reset", module: "users", entityType: "User", entityId: user._id, description: `Reset two-factor login for ${user.name}` });
  return ok(response, null, `Two-factor login reset for ${user.name}. They must set it up again${user.isSuperAdmin ? "" : " if it is required"}.`);
}
