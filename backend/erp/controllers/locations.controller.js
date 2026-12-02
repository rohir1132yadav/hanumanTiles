import mongoose from "mongoose";
import BranchModel from "../models/branch.model.js";
import WarehouseModel from "../models/warehouse.model.js";
import StockLotModel from "../models/stockLot.model.js";
import UserModel from "../../models/user.model.js";
import { StockTransferModel } from "../models/stockDocuments.model.js";
import { HttpError, ok } from "../utils/http.js";
import { logAudit, diffFields } from "../utils/audit.js";
import { escapeRegex } from "../utils/pagination.js";
import { uniqueCode, isValidCode } from "../utils/codes.js";
import { withTransaction } from "../utils/transaction.js";
import { branchScope, assertBranchAccess } from "../utils/branchScope.js";
import { checkApproval, submitApproval, resubmitApproval } from "../services/approvalEngine.js";

// ─────────────────────────────────────────────────────────────
// Branches and warehouses. Creating either can require approval
// ("branch.create" / "warehouse.create" rules).
// ─────────────────────────────────────────────────────────────

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));
const text = (v) => String(v ?? "").trim();
const LIVE = ["active", "inactive"];

async function resolveManager(managerId) {
  if (!managerId) return null;
  if (!isId(managerId)) throw new HttpError(400, "Invalid manager");
  const user = await UserModel.findOne({ _id: managerId, deletedAt: null, $or: [{ isStaff: true }, { isSuperAdmin: true }] }).select("_id name");
  if (!user) throw new HttpError(400, "The chosen manager is not a staff member");
  return user;
}

async function resolveCode(Model, code, name) {
  if (!code) return uniqueCode(Model, name);
  const clean = String(code).toUpperCase().trim();
  if (!isValidCode(clean)) throw new HttpError(400, "Code must be 2-6 letters or numbers");
  if (await Model.exists({ code: clean })) throw new HttpError(409, "This code is already used");
  return clean;
}

function approvalStatusMessage(doc, label) {
  return doc.status === "pending_approval" ? `${label} submitted for approval` : `${label} created`;
}

// ═════════════════════════════ BRANCHES ═════════════════════════════

function branchData(body) {
  return {
    name: text(body.name),
    type: ["head_office", "branch", "showroom", "franchise"].includes(body.type) ? body.type : "branch",
    address: {
      line1: text(body.address?.line1), line2: text(body.address?.line2), city: text(body.address?.city),
      state: text(body.address?.state), pincode: text(body.address?.pincode),
    },
    phone: text(body.phone),
    email: text(body.email),
    gstin: text(body.gstin).toUpperCase(),
    notes: text(body.notes),
  };
}

function branchDisplay(data, managerName) {
  return {
    Name: data.name, Type: data.type, City: data.address?.city, State: data.address?.state,
    GSTIN: data.gstin || null, Phone: data.phone || null, Manager: managerName || null,
  };
}

// ── GET /api/erp/branches ──
export async function listBranches(request, response) {
  const filter = {};
  const scope = branchScope(request);
  if (scope !== null) filter._id = { $in: scope };
  if (request.query.status) filter.status = request.query.status;
  else filter.status = { $nin: ["cancelled", "rejected"] };
  if (request.query.search) {
    const regex = new RegExp(escapeRegex(request.query.search), "i");
    filter.$or = [{ name: regex }, { code: regex }, { "address.city": regex }];
  }

  const branches = await BranchModel.find(filter).populate("manager", "name").sort({ type: 1, name: 1 }).lean();
  const counts = await WarehouseModel.aggregate([
    { $match: { branch: { $in: branches.map((b) => b._id) }, status: "active" } },
    { $group: { _id: "$branch", count: { $sum: 1 } } },
  ]);
  const countMap = new Map(counts.map((c) => [String(c._id), c.count]));

  return ok(response, branches.map((b) => ({ ...b, warehouseCount: countMap.get(String(b._id)) || 0 })));
}

// ── POST /api/erp/branches ──
export async function createBranch(request, response) {
  const actor = request.erpUser;
  const data = branchData(request.body || {});
  if (!data.name) throw new HttpError(400, "Provide branch name");
  const manager = await resolveManager(request.body?.manager);
  const code = await resolveCode(BranchModel, request.body?.code, data.name);
  const check = await checkApproval("branch.create", actor);

  const branch = await withTransaction(async (session) => {
    const [doc] = await BranchModel.create(
      [{ ...data, code, manager: manager?._id || null, status: check.needed ? "pending_approval" : "active", createdBy: actor._id }],
      { session }
    );
    if (check.needed) {
      const approval = await submitApproval({
        request, rule: check.rule, type: "branch.create", entityType: "Branch", entityId: doc._id,
        title: `New branch: ${doc.name}`, summary: `Code ${doc.code} · ${doc.address.city || "no city"}`,
        proposedValue: branchDisplay(data, manager?.name), payload: { id: doc._id },
        reason: text(request.body?.reason), session,
      });
      doc.approval = approval._id;
      await doc.save({ session });
    }
    return doc;
  });

  await logAudit(request, {
    action: "branch.create", module: "branches", entityType: "Branch", entityId: branch._id,
    description: `${check.needed ? "Requested" : "Created"} branch ${branch.name} (${branch.code})`,
    after: { name: branch.name, code: branch.code, status: branch.status }, status: check.needed ? "pending" : "success",
  });

  return ok(response, branch, approvalStatusMessage(branch, "Branch"), 201);
}

// ── PATCH /api/erp/branches/:id ──
export async function updateBranch(request, response) {
  const actor = request.erpUser;
  if (!isId(request.params.id)) throw new HttpError(400, "Invalid branch id");
  const branch = await BranchModel.findById(request.params.id);
  if (!branch) throw new HttpError(404, "Branch not found");
  assertBranchAccess(request, branch._id);
  if (branch.status === "pending_approval") throw new HttpError(409, "This branch is waiting for approval");
  if (["rejected", "cancelled"].includes(branch.status)) throw new HttpError(409, "This branch request is closed. Create a new one.");

  const before = branch.toObject();
  const body = request.body || {};
  const data = branchData({ ...before, ...body, address: { ...before.address, ...(body.address || {}) } });
  if (!data.name) throw new HttpError(400, "Name cannot be empty");
  Object.assign(branch, data);
  if (body.manager !== undefined) branch.manager = (await resolveManager(body.manager))?._id || null;

  if (body.status !== undefined && body.status !== branch.status && LIVE.includes(branch.status)) {
    if (!LIVE.includes(body.status)) throw new HttpError(400, "Status can only be active or inactive");
    if (body.status === "inactive") {
      const warehouses = await WarehouseModel.countDocuments({ branch: branch._id, status: "active" });
      if (warehouses) throw new HttpError(400, `Deactivate this branch's ${warehouses} warehouse(s) first`);
    }
    branch.status = body.status;
  }

  await withTransaction(async (session) => {
    if (branch.status === "changes_requested") {
      const check = await checkApproval("branch.create", actor);
      const manager = branch.manager ? await UserModel.findById(branch.manager).select("name") : null;
      await resubmitApproval({
        request, approvalId: branch.approval, rule: check.rule, title: `New branch: ${branch.name}`,
        summary: `Code ${branch.code} · ${branch.address.city || "no city"}`,
        previousValue: null, proposedValue: branchDisplay(branch, manager?.name), payload: { id: branch._id },
        comment: text(body.reason), session,
      });
      branch.status = "pending_approval";
    }
    await branch.save({ session });
  });

  const { before: oldValues, after: newValues, changed } = diffFields(before, branch.toObject(), ["name", "type", "address", "phone", "email", "gstin", "manager", "status", "notes"]);
  if (changed) {
    await logAudit(request, {
      action: "branch.update", module: "branches", entityType: "Branch", entityId: branch._id,
      description: `Updated branch ${branch.name}`, before: oldValues, after: newValues,
    });
  }
  return ok(response, branch, branch.status === "pending_approval" ? "Branch resubmitted for approval" : "Branch updated");
}

// ═════════════════════════════ WAREHOUSES ═════════════════════════════

function cleanLocations(locations) {
  if (locations === undefined) return undefined;
  const seen = new Set();
  return (Array.isArray(locations) ? locations : [])
    .map((l) => ({
      code: text(l.code).toUpperCase(),
      rack: text(l.rack),
      bin: text(l.bin),
      description: text(l.description),
      isActive: l.isActive !== false,
    }))
    .filter((l) => {
      if (!l.code) return false;
      if (seen.has(l.code)) throw new HttpError(400, `Location ${l.code} is listed twice`);
      seen.add(l.code);
      return true;
    });
}

async function resolveWarehouseBranch(request, branchId) {
  if (!isId(branchId)) throw new HttpError(400, "Choose a branch");
  const branch = await BranchModel.findById(branchId);
  if (!branch || branch.status !== "active") throw new HttpError(400, "Choose an active branch");
  assertBranchAccess(request, branch._id);
  return branch;
}

// ── GET /api/erp/warehouses ──
export async function listWarehouses(request, response) {
  const filter = {};
  const scope = branchScope(request);
  // "all=1" lists every active warehouse (e.g. as a transfer destination)
  if (scope !== null && request.query.all !== "1") filter.branch = { $in: scope };
  if (request.query.all === "1") filter.status = "active";
  else if (request.query.status) filter.status = request.query.status;
  else filter.status = { $nin: ["cancelled", "rejected"] };
  if (isId(request.query.branch)) filter.branch = request.query.branch;
  if (request.query.search) {
    const regex = new RegExp(escapeRegex(request.query.search), "i");
    filter.$or = [{ name: regex }, { code: regex }];
  }

  const warehouses = await WarehouseModel.find(filter)
    .populate("branch", "name code")
    .populate("manager", "name")
    .sort({ name: 1 })
    .lean();

  const stock = await StockLotModel.aggregate([
    { $match: { warehouse: { $in: warehouses.map((w) => w._id) } } },
    {
      $group: {
        _id: "$warehouse",
        value: { $sum: { $multiply: ["$quantity", "$unitCost"] } },
        lots: { $sum: { $cond: [{ $gt: ["$quantity", 0] }, 1, 0] } },
      },
    },
  ]);
  const stockMap = new Map(stock.map((s) => [String(s._id), s]));

  return ok(response, warehouses.map((w) => ({
    ...w,
    stockValue: Math.round((stockMap.get(String(w._id))?.value || 0) * 100) / 100,
    lotCount: stockMap.get(String(w._id))?.lots || 0,
  })));
}

// ── POST /api/erp/warehouses ──
export async function createWarehouse(request, response) {
  const actor = request.erpUser;
  const body = request.body || {};
  const name = text(body.name);
  if (!name) throw new HttpError(400, "Provide warehouse name");
  const branch = await resolveWarehouseBranch(request, body.branch);
  const manager = await resolveManager(body.manager);
  const code = await resolveCode(WarehouseModel, body.code, name);
  const check = await checkApproval("warehouse.create", actor);

  const data = {
    name, code, branch: branch._id,
    type: ["warehouse", "godown", "showroom", "yard"].includes(body.type) ? body.type : "warehouse",
    address: text(body.address),
    manager: manager?._id || null,
    locations: cleanLocations(body.locations) || [],
    allowNegativeStock: Boolean(body.allowNegativeStock),
  };

  const warehouse = await withTransaction(async (session) => {
    const [doc] = await WarehouseModel.create([{ ...data, status: check.needed ? "pending_approval" : "active", createdBy: actor._id }], { session });
    if (check.needed) {
      const approval = await submitApproval({
        request, rule: check.rule, type: "warehouse.create", entityType: "Warehouse", entityId: doc._id,
        title: `New warehouse: ${doc.name}`, summary: `Code ${doc.code} · branch ${branch.name}`,
        proposedValue: {
          Name: doc.name, Code: doc.code, Branch: branch.name, Type: doc.type, Address: doc.address || null,
          Manager: manager?.name || null, "Rack/bin locations": doc.locations.length, "Allow negative stock": doc.allowNegativeStock ? "Yes" : "No",
        },
        payload: { id: doc._id }, reason: text(body.reason), branch: branch._id, session,
      });
      doc.approval = approval._id;
      await doc.save({ session });
    }
    return doc;
  });

  await logAudit(request, {
    action: "warehouse.create", module: "warehouses", entityType: "Warehouse", entityId: warehouse._id,
    description: `${check.needed ? "Requested" : "Created"} warehouse ${warehouse.name} (${warehouse.code})`,
    after: { name: warehouse.name, code: warehouse.code, branch: branch.name, status: warehouse.status },
    status: check.needed ? "pending" : "success",
  });

  return ok(response, warehouse, approvalStatusMessage(warehouse, "Warehouse"), 201);
}

// ── PATCH /api/erp/warehouses/:id ──
export async function updateWarehouse(request, response) {
  const actor = request.erpUser;
  if (!isId(request.params.id)) throw new HttpError(400, "Invalid warehouse id");
  const warehouse = await WarehouseModel.findById(request.params.id);
  if (!warehouse) throw new HttpError(404, "Warehouse not found");
  assertBranchAccess(request, warehouse.branch);
  if (warehouse.status === "pending_approval") throw new HttpError(409, "This warehouse is waiting for approval");
  if (["rejected", "cancelled"].includes(warehouse.status)) throw new HttpError(409, "This warehouse request is closed. Create a new one.");

  const before = warehouse.toObject();
  const body = request.body || {};

  if (body.name !== undefined) {
    if (!text(body.name)) throw new HttpError(400, "Name cannot be empty");
    warehouse.name = text(body.name);
  }
  if (body.type !== undefined && ["warehouse", "godown", "showroom", "yard"].includes(body.type)) warehouse.type = body.type;
  if (body.address !== undefined) warehouse.address = text(body.address);
  if (body.manager !== undefined) warehouse.manager = (await resolveManager(body.manager))?._id || null;
  if (body.allowNegativeStock !== undefined) warehouse.allowNegativeStock = Boolean(body.allowNegativeStock);

  const locations = cleanLocations(body.locations);
  if (locations !== undefined) {
    // A location that still holds stock cannot be removed.
    const removed = warehouse.locations.map((l) => l.code).filter((code) => !locations.some((l) => l.code === code));
    if (removed.length) {
      const inUse = await StockLotModel.distinct("location", { warehouse: warehouse._id, location: { $in: removed }, quantity: { $ne: 0 } });
      if (inUse.length) throw new HttpError(400, `Location(s) ${inUse.join(", ")} still hold stock. Deactivate them instead of removing.`);
    }
    warehouse.locations = locations;
  }

  if (body.branch !== undefined && String(body.branch) !== String(warehouse.branch)) {
    const hasStock = await StockLotModel.exists({ warehouse: warehouse._id, quantity: { $ne: 0 } });
    if (hasStock) throw new HttpError(400, "A warehouse with stock cannot move to another branch");
    warehouse.branch = (await resolveWarehouseBranch(request, body.branch))._id;
  }

  if (body.status !== undefined && body.status !== warehouse.status && LIVE.includes(warehouse.status)) {
    if (!LIVE.includes(body.status)) throw new HttpError(400, "Status can only be active or inactive");
    if (body.status === "inactive") await assertWarehouseEmpty(warehouse);
    warehouse.status = body.status;
  }

  await withTransaction(async (session) => {
    if (warehouse.status === "changes_requested") {
      const check = await checkApproval("warehouse.create", actor);
      await resubmitApproval({
        request, approvalId: warehouse.approval, rule: check.rule, title: `New warehouse: ${warehouse.name}`,
        summary: `Code ${warehouse.code}`, previousValue: null,
        proposedValue: { Name: warehouse.name, Code: warehouse.code, Type: warehouse.type, Address: warehouse.address || null, "Rack/bin locations": warehouse.locations.length },
        payload: { id: warehouse._id }, comment: text(body.reason), session,
      });
      warehouse.status = "pending_approval";
    }
    await warehouse.save({ session });
  });

  const { before: oldValues, after: newValues, changed } = diffFields(
    before, warehouse.toObject(), ["name", "type", "address", "manager", "allowNegativeStock", "branch", "status", "locations"]
  );
  if (changed) {
    await logAudit(request, {
      action: "warehouse.update", module: "warehouses", entityType: "Warehouse", entityId: warehouse._id,
      description: `Updated warehouse ${warehouse.name}`, before: oldValues, after: newValues,
    });
  }
  return ok(response, warehouse, warehouse.status === "pending_approval" ? "Warehouse resubmitted for approval" : "Warehouse updated");
}

async function assertWarehouseEmpty(warehouse) {
  const [stock, openTransfers] = await Promise.all([
    StockLotModel.exists({ warehouse: warehouse._id, quantity: { $ne: 0 } }),
    StockTransferModel.countDocuments({
      $or: [{ fromWarehouse: warehouse._id }, { toWarehouse: warehouse._id }],
      status: { $in: ["pending_approval", "changes_requested", "approved", "in_transit"] },
    }),
  ]);
  if (stock) throw new HttpError(400, `${warehouse.name} still holds stock. Move or adjust it to zero first.`);
  if (openTransfers) throw new HttpError(400, `${warehouse.name} has ${openTransfers} open transfer(s)`);
}
