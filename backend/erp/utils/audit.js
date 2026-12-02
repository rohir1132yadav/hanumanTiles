import AuditLogModel from "../models/auditLog.model.js";

function getIp(request) {
  return request?.ip || request?.headers?.["x-forwarded-for"] || "";
}

/**
 * Write one audit entry. Never throws: a failed audit write must not
 * break the business action that triggered it, so errors are only logged.
 *
 * @param {object} request  Express request (used for actor, IP, user agent)
 * @param {object} entry    { action, module, entityType, entityId, description, before, after, status, actor }
 */
export async function logAudit(request, entry) {
  try {
    const actor = entry.actor || request?.erpUser || null;

    await AuditLogModel.create({
      actor: actor?._id || null,
      actorName: actor?.name || entry.actorName || "",
      actorEmail: actor?.email || entry.actorEmail || "",
      action: entry.action,
      module: entry.module,
      entityType: entry.entityType || "",
      entityId: entry.entityId ? String(entry.entityId) : "",
      description: entry.description || "",
      before: entry.before ?? null,
      after: entry.after ?? null,
      status: entry.status || "success",
      ip: getIp(request),
      userAgent: request?.get?.("user-agent") || ""
    });
  } catch (error) {
    console.error("Audit log write failed:", error?.message || error);
  }
}

/**
 * Compare two plain objects and return only the fields that changed,
 * as { before, after }. Used so audit logs show exactly what changed.
 */
export function diffFields(beforeObj, afterObj, fields) {
  const before = {};
  const after = {};

  for (const field of fields) {
    const oldValue = beforeObj?.[field];
    const newValue = afterObj?.[field];
    if (JSON.stringify(oldValue) !== JSON.stringify(newValue)) {
      before[field] = oldValue ?? null;
      after[field] = newValue ?? null;
    }
  }

  return { before, after, changed: Object.keys(after).length > 0 };
}
