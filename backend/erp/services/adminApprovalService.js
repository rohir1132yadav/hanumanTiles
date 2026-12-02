import UserModel from "../../models/user.model.js";
import RoleModel from "../models/role.model.js";
import BranchModel from "../models/branch.model.js";
import { DocumentModel } from "../models/system.models.js";
import { registerApprovalHandler } from "./approvalEngine.js";
import { HttpError } from "../utils/http.js";

// ─────────────────────────────────────────────────────────────
// Phase 10 approval types:
//   user.create            - a new staff login (stays Inactive until approved)
//   user.permission_change - a user's role or branches (old access stays until approved)
//   data.delete            - deleting a staff user or a document
// The Super Admin's own actions apply directly (rule: "Super Admin skips approval").
// ─────────────────────────────────────────────────────────────

export async function describeAccess(roleId, branchIds) {
  const [role, branches] = await Promise.all([
    roleId ? RoleModel.findById(roleId).select("name").lean() : null,
    BranchModel.find({ _id: { $in: branchIds || [] } }).select("name").lean(),
  ]);
  return { Role: role?.name || "-", Branches: branches.length ? branches.map((b) => b.name).join(", ") : "None" };
}

export function registerAdminApprovalHandlers() {
  // New staff account
  const dropPendingUser = async ({ approval, session }) => {
    // The account never became active: remove it so the email can be used again.
    await UserModel.deleteOne({ _id: approval.payload?.userId, erpApproval: approval._id, status: "Inactive" }).session(session);
  };
  registerApprovalHandler("user.create", {
    async onApproved({ approval, session }) {
      const res = await UserModel.updateOne({ _id: approval.payload?.userId, erpApproval: approval._id }, { $set: { status: "Active", erpApproval: null } }, { session });
      if (!res.matchedCount) throw new HttpError(404, "The new account for this request no longer exists");
    },
    onRejected: dropPendingUser,
    onChangesRequested: dropPendingUser, // create it again with the corrections
    onCancelled: dropPendingUser,
  });

  // Role / branch change
  const clearAccess = async ({ approval, session }) => {
    await UserModel.updateOne({ _id: approval.payload?.userId, "pendingAccess.approval": approval._id }, { $set: { pendingAccess: { roleId: null, branchIds: [], approval: null } } }, { session });
  };
  registerApprovalHandler("user.permission_change", {
    async onApproved({ approval, session }) {
      const user = await UserModel.findOne({ _id: approval.payload?.userId, "pendingAccess.approval": approval._id }).session(session);
      if (!user) throw new HttpError(404, "The user for this request no longer exists");
      if (approval.payload.roleId !== undefined) user.erpRole = approval.payload.roleId || user.erpRole;
      if (approval.payload.branchIds !== undefined) user.branches = approval.payload.branchIds;
      user.pendingAccess = { roleId: null, branchIds: [], approval: null };
      await user.save({ session });
    },
    onRejected: clearAccess,
    onChangesRequested: clearAccess,
    onCancelled: clearAccess,
  });

  // Deletions
  const undoDelete = async ({ approval, session }) => {
    const { entity, id } = approval.payload || {};
    if (entity === "User") await UserModel.updateOne({ _id: id, deleteApproval: approval._id }, { $set: { deleteApproval: null } }, { session });
    if (entity === "DocumentFile") await DocumentModel.updateOne({ _id: id, deleteApproval: approval._id }, { $set: { status: "active", deleteApproval: null } }, { session });
  };
  registerApprovalHandler("data.delete", {
    async onApproved({ approval, session }) {
      const { entity, id, reason } = approval.payload || {};
      if (entity === "User") {
        const user = await UserModel.findById(id).session(session);
        if (!user || user.deletedAt) return;
        user.deletedAt = new Date();
        user.status = "Inactive";
        user.tokenVersion = (user.tokenVersion || 0) + 1;
        user.deleteApproval = null;
        await user.save({ session });
      } else if (entity === "DocumentFile") {
        await DocumentModel.updateOne({ _id: id }, { $set: { status: "deleted", deletedAt: new Date(), deletedReason: reason || "", deleteApproval: null } }, { session });
      }
    },
    onRejected: undoDelete,
    onChangesRequested: undoDelete,
    onCancelled: undoDelete,
  });
}
