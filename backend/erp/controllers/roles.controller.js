import mongoose from "mongoose";
import RoleModel from "../models/role.model.js";
import UserModel from "../../models/user.model.js";
import { MODULES, isValidPermission } from "../permissions.js";
import { HttpError, ok } from "../utils/http.js";
import { logAudit } from "../utils/audit.js";

function slugify(text) {
  return String(text || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function cleanPermissions(permissions) {
  if (!Array.isArray(permissions)) throw new HttpError(400, "permissions must be a list");
  const invalid = permissions.filter((p) => !isValidPermission(p));
  if (invalid.length) throw new HttpError(400, `Unknown permission(s): ${invalid.join(", ")}`);
  return [...new Set(permissions)].sort();
}

async function findRoleOr404(id) {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new HttpError(400, "Invalid role id");
  const role = await RoleModel.findById(id);
  if (!role) throw new HttpError(404, "Role not found");
  return role;
}

// ── GET /api/erp/roles/permissions ── catalog used by the UI checkboxes
export async function permissionCatalog(request, response) {
  return ok(response, MODULES);
}

// ── GET /api/erp/roles ──
export async function listRoles(request, response) {
  const [roles, counts] = await Promise.all([
    RoleModel.find().sort({ isSystem: -1, name: 1 }).lean(),
    UserModel.aggregate([
      { $match: { deletedAt: null, isStaff: true, erpRole: { $ne: null } } },
      { $group: { _id: "$erpRole", count: { $sum: 1 } } }
    ])
  ]);

  const countByRole = new Map(counts.map((c) => [String(c._id), c.count]));

  return ok(response, roles.map((role) => ({
    ...role,
    userCount: countByRole.get(String(role._id)) || 0,
    permissionCount: role.permissions?.length || 0
  })));
}

// ── GET /api/erp/roles/:id ──
export async function getRole(request, response) {
  const role = await findRoleOr404(request.params.id);
  return ok(response, role);
}

// ── POST /api/erp/roles ──
export async function createRole(request, response) {
  const { name, description = "", permissions = [] } = request.body || {};
  if (!String(name || "").trim()) throw new HttpError(400, "Provide role name");

  const slug = slugify(name);
  if (!slug || slug === "super-admin") throw new HttpError(400, "Choose a different role name");

  const role = await RoleModel.create({
    name: String(name).trim(),
    slug,
    description: String(description).trim(),
    permissions: cleanPermissions(permissions),
    isSystem: false,
    createdBy: request.erpUser._id
  });

  await logAudit(request, {
    action: "role.create", module: "roles", entityType: "Role", entityId: role._id,
    description: `Created role ${role.name}`,
    after: { name: role.name, permissions: role.permissions }
  });

  return ok(response, role, "Role created", 201);
}

// ── PATCH /api/erp/roles/:id ──
export async function updateRole(request, response) {
  const role = await findRoleOr404(request.params.id);
  const { name, description, permissions, isActive } = request.body || {};

  const before = {
    name: role.name, description: role.description,
    permissions: [...role.permissions], isActive: role.isActive
  };

  if (name !== undefined) {
    if (role.isSystem && name !== role.name) throw new HttpError(400, "System role names cannot be changed");
    if (!String(name).trim()) throw new HttpError(400, "Role name cannot be empty");
    role.name = String(name).trim();
  }
  if (description !== undefined) role.description = String(description).trim();
  if (permissions !== undefined) role.permissions = cleanPermissions(permissions);
  if (isActive !== undefined) role.isActive = Boolean(isActive);

  await role.save();

  const added = role.permissions.filter((p) => !before.permissions.includes(p));
  const removed = before.permissions.filter((p) => !role.permissions.includes(p));

  await logAudit(request, {
    action: "role.update", module: "roles", entityType: "Role", entityId: role._id,
    description: `Updated role ${role.name}` +
      (added.length || removed.length ? ` (+${added.length} / -${removed.length} permissions)` : ""),
    before: { ...before, permissions: removed.length ? removed : undefined },
    after: {
      name: role.name, description: role.description, isActive: role.isActive,
      permissions: added.length ? added : undefined
    }
  });

  return ok(response, role, "Role updated");
}

// ── DELETE /api/erp/roles/:id ──
export async function deleteRole(request, response) {
  const role = await findRoleOr404(request.params.id);
  if (role.isSystem) throw new HttpError(400, "System roles cannot be deleted. You can deactivate them instead.");

  const usersWithRole = await UserModel.countDocuments({ erpRole: role._id, deletedAt: null });
  if (usersWithRole > 0) {
    throw new HttpError(400, `${usersWithRole} user(s) still have this role. Move them to another role first.`);
  }

  await RoleModel.deleteOne({ _id: role._id });

  await logAudit(request, {
    action: "role.delete", module: "roles", entityType: "Role", entityId: role._id,
    description: `Deleted role ${role.name}`,
    before: { name: role.name, permissions: role.permissions }
  });

  return ok(response, null, "Role deleted");
}
