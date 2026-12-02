import mongoose from "mongoose";
import AuditLogModel from "../models/auditLog.model.js";
import { ok } from "../utils/http.js";
import { getPagination, paginated, escapeRegex } from "../utils/pagination.js";

// ── GET /api/erp/audit-logs ──
// Filters: search, module, action, status, actor, from, to
// There is intentionally NO update or delete endpoint for audit logs.
export async function listAuditLogs(request, response) {
  const { page, limit, skip } = getPagination(request.query, 25);
  const { search, module, action, status, actor, from, to } = request.query;

  const filter = {};
  if (module) filter.module = module;
  if (action) filter.action = action;
  if (["success", "failed", "pending"].includes(status)) filter.status = status;
  if (actor && mongoose.Types.ObjectId.isValid(actor)) filter.actor = actor;

  if (from || to) {
    filter.createdAt = {};
    const fromDate = from ? new Date(from) : null;
    const toDate = to ? new Date(to) : null;
    if (fromDate && !Number.isNaN(fromDate.getTime())) filter.createdAt.$gte = fromDate;
    if (toDate && !Number.isNaN(toDate.getTime())) {
      toDate.setUTCHours(23, 59, 59, 999);
      filter.createdAt.$lte = toDate;
    }
  }

  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    filter.$or = [{ actorName: regex }, { actorEmail: regex }, { description: regex }, { action: regex }, { entityId: regex }];
  }

  const [items, total, modules] = await Promise.all([
    AuditLogModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    AuditLogModel.countDocuments(filter),
    AuditLogModel.distinct("module")
  ]);

  return ok(response, { ...paginated(items, total, page, limit), modules: modules.sort() });
}
