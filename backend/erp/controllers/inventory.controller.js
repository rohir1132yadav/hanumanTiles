import mongoose from "mongoose";
import ProductModel from "../models/product.model.js";
import CategoryModel from "../models/category.model.js";
import StockLotModel from "../models/stockLot.model.js";
import StockMovementModel from "../models/stockMovement.model.js";
import TileModel from "../../models/tile.model.js";
import { StockAdjustmentModel, StockTransferModel, StockCountModel } from "../models/stockDocuments.model.js";
import { HttpError, ok } from "../utils/http.js";
import { logAudit } from "../utils/audit.js";
import { getPagination, paginated, escapeRegex } from "../utils/pagination.js";
import { withTransaction } from "../utils/transaction.js";
import { branchScope, branchFilter, assertBranchAccess, canAccessBranch } from "../utils/branchScope.js";
import { getOrCreateLot, postMovement, round2, round3 } from "../services/stockService.js";
import {
  ADJUSTMENT_TYPES, createAdjustment, resubmitAdjustment, createTransfer, dispatchTransfer,
  receiveTransfer, cancelTransfer, createStockCount, updateStockCount, submitStockCount, loadWarehouse,
} from "../services/inventoryService.js";
import { cancelApproval } from "../services/approvalEngine.js";

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));
const oid = (v) => new mongoose.Types.ObjectId(String(v));

// Lot filter for the user's branches + optional warehouse/branch filter.
function lotScope(request) {
  const filter = {};
  const scope = branchScope(request);
  if (scope !== null) filter.branch = { $in: scope.map(oid) };
  if (isId(request.query.branch)) {
    assertBranchAccess(request, request.query.branch);
    filter.branch = oid(request.query.branch);
  }
  if (isId(request.query.warehouse)) filter.warehouse = oid(request.query.warehouse);
  return filter;
}

async function categoryIds(categoryId) {
  const children = await CategoryModel.find({ parent: categoryId }).select("_id").lean();
  return [oid(categoryId), ...children.map((c) => c._id)];
}

// ═════════════════════════════ REPORTS ═════════════════════════════

// ── GET /api/erp/inventory/stock ── one row per product, with stock status
export async function stockOverview(request, response) {
  const { page, limit, skip } = getPagination(request.query);
  const q = request.query;

  const productMatch = { deletedAt: null, status: { $in: ["active", "inactive"] } };
  if (q.search) {
    const regex = new RegExp(escapeRegex(q.search), "i");
    productMatch.$or = [{ name: regex }, { sku: regex }, { barcode: regex }];
  }
  if (isId(q.category)) productMatch.category = { $in: await categoryIds(q.category) };
  if (isId(q.brand)) productMatch.brand = oid(q.brand);
  if (["tile", "stone", "sanitary", "general"].includes(q.productType)) productMatch.productType = q.productType;

  const lots = lotScope(request);
  const sumWhere = (condition, field) => ({
    $sum: { $map: { input: { $filter: { input: "$stock", cond: { $eq: ["$$this._id", condition] } } }, in: `$$this.${field}` } },
  });

  const pipeline = [
    { $match: productMatch },
    {
      $lookup: {
        from: "stocklots",
        localField: "_id",
        foreignField: "product",
        pipeline: [
          { $match: lots },
          {
            $group: {
              _id: "$condition",
              qty: { $sum: "$quantity" },
              reserved: { $sum: "$reserved" },
              value: { $sum: { $multiply: ["$quantity", "$unitCost"] } },
              lots: { $sum: { $cond: [{ $gt: ["$quantity", 0] }, 1, 0] } },
            },
          },
        ],
        as: "stock",
      },
    },
    {
      $addFields: {
        onHand: sumWhere("good", "qty"),
        reserved: sumWhere("good", "reserved"),
        damaged: sumWhere("damaged", "qty"),
        value: { $sum: "$stock.value" },
        lotCount: { $sum: "$stock.lots" },
        minLevel: { $ifNull: ["$stockSettings.minLevel", 0] },
        maxLevel: { $ifNull: ["$stockSettings.maxLevel", 0] },
      },
    },
    { $addFields: { available: { $subtract: ["$onHand", "$reserved"] } } },
    {
      $addFields: {
        stockStatus: {
          $switch: {
            branches: [
              { case: { $lte: ["$available", 0] }, then: "out" },
              { case: { $and: [{ $gt: ["$minLevel", 0] }, { $lte: ["$available", "$minLevel"] }] }, then: "low" },
              { case: { $and: [{ $gt: ["$maxLevel", 0] }, { $gt: ["$onHand", "$maxLevel"] }] }, then: "over" },
            ],
            default: "ok",
          },
        },
      },
    },
  ];

  if (["out", "low", "over", "ok"].includes(q.stockStatus)) pipeline.push({ $match: { stockStatus: q.stockStatus } });
  if (q.inStock === "1") pipeline.push({ $match: { onHand: { $gt: 0 } } });

  const sortField = { name: "name", available: "available", value: "value" }[q.sort] || "name";
  pipeline.push({
    $facet: {
      items: [
        { $sort: { [sortField]: q.order === "desc" ? -1 : 1, _id: 1 } },
        { $skip: skip },
        { $limit: limit },
        { $lookup: { from: "categories", localField: "category", foreignField: "_id", as: "category", pipeline: [{ $project: { name: 1 } }] } },
        { $lookup: { from: "brands", localField: "brand", foreignField: "_id", as: "brand", pipeline: [{ $project: { name: 1 } }] } },
        {
          $project: {
            name: 1, sku: 1, status: 1, productType: 1, units: 1, "tileSpecs.size": 1, "tileSpecs.sqftPerBox": 1,
            category: { $first: "$category" }, brand: { $first: "$brand" },
            onHand: 1, reserved: 1, available: 1, damaged: 1, value: 1, lotCount: 1, minLevel: 1, maxLevel: 1, stockStatus: 1,
            image: { $ifNull: [{ $first: { $filter: { input: "$images", cond: "$$this.isPrimary" } } }, { $first: "$images" }] },
          },
        },
      ],
      totals: [
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            value: { $sum: "$value" },
            out: { $sum: { $cond: [{ $eq: ["$stockStatus", "out"] }, 1, 0] } },
            low: { $sum: { $cond: [{ $eq: ["$stockStatus", "low"] }, 1, 0] } },
            over: { $sum: { $cond: [{ $eq: ["$stockStatus", "over"] }, 1, 0] } },
          },
        },
      ],
    },
  });

  const [result] = await ProductModel.aggregate(pipeline);
  const totals = result.totals[0] || { count: 0, value: 0, out: 0, low: 0, over: 0 };
  const items = result.items.map((p) => ({
    ...p,
    image: p.image?.url || "",
    unit: p.units?.base || "piece",
    onHand: round3(p.onHand), reserved: round3(p.reserved), available: round3(p.available),
    damaged: round3(p.damaged), value: round2(p.value),
  }));

  return ok(response, {
    ...paginated(items, totals.count, page, limit),
    totals: { value: round2(totals.value), out: totals.out, low: totals.low, over: totals.over },
  });
}

// ── GET /api/erp/inventory/lots ── batch/shade level stock
export async function listLots(request, response) {
  const { page, limit, skip } = getPagination(request.query, 50);
  const q = request.query;
  const filter = lotScope(request);
  if (isId(q.product)) filter.product = oid(q.product);
  if (["good", "damaged", "returned"].includes(q.condition)) filter.condition = q.condition;
  if (q.inStock !== "0") filter.quantity = { $ne: 0 };
  if (q.available === "1") filter.$expr = { $gt: [{ $subtract: ["$quantity", "$reserved"] }, 0] };
  if (q.search) {
    const regex = new RegExp(escapeRegex(q.search), "i");
    filter.$or = [{ batchNumber: regex }, { shadeNumber: regex }, { lotNumber: regex }, { slabNumber: regex }, { location: regex }];
  }

  const [items, total] = await Promise.all([
    StockLotModel.find(filter)
      .populate("product", "name sku units tileSpecs.sqftPerBox")
      .populate("warehouse", "name code")
      .populate("branch", "name code")
      .sort({ product: 1, shadeNumber: 1, batchNumber: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    StockLotModel.countDocuments(filter),
  ]);

  return ok(response, paginated(items.map((l) => ({
    ...l,
    available: round3(l.quantity - l.reserved),
    value: round2(l.quantity * l.unitCost),
    unit: l.product?.units?.base || "piece",
  })), total, page, limit));
}

// ── GET /api/erp/inventory/movements ── the stock ledger
export async function listMovements(request, response) {
  const { page, limit, skip } = getPagination(request.query, 50);
  const q = request.query;
  const filter = lotScope(request);
  if (isId(q.product)) filter.product = oid(q.product);
  if (isId(q.lot)) filter.lot = oid(q.lot);
  if (q.type) filter.type = q.type;
  if (q.search) filter.referenceNumber = new RegExp(escapeRegex(q.search), "i");
  if (q.from || q.to) {
    filter.createdAt = {};
    if (q.from && !Number.isNaN(new Date(q.from).getTime())) filter.createdAt.$gte = new Date(q.from);
    if (q.to && !Number.isNaN(new Date(q.to).getTime())) filter.createdAt.$lte = new Date(`${q.to}T23:59:59.999Z`);
  }

  const [items, total] = await Promise.all([
    StockMovementModel.find(filter)
      .populate("product", "name sku")
      .populate("warehouse", "name code")
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    StockMovementModel.countDocuments(filter),
  ]);

  return ok(response, paginated(items, total, page, limit));
}

// ── GET /api/erp/inventory/summary ── valuation per warehouse + open documents
export async function inventorySummary(request, response) {
  const lots = lotScope(request);
  const byWarehouse = await StockLotModel.aggregate([
    { $match: lots },
    {
      $group: {
        _id: "$warehouse",
        goodValue: { $sum: { $cond: [{ $eq: ["$condition", "good"] }, { $multiply: ["$quantity", "$unitCost"] }, 0] } },
        damagedValue: { $sum: { $cond: [{ $eq: ["$condition", "damaged"] }, { $multiply: ["$quantity", "$unitCost"] }, 0] } },
        lots: { $sum: { $cond: [{ $gt: ["$quantity", 0] }, 1, 0] } },
      },
    },
    { $lookup: { from: "warehouses", localField: "_id", foreignField: "_id", as: "warehouse", pipeline: [{ $project: { name: 1, code: 1, branch: 1 } }] } },
    { $unwind: "$warehouse" },
    { $lookup: { from: "branches", localField: "warehouse.branch", foreignField: "_id", as: "branch", pipeline: [{ $project: { name: 1, code: 1 } }] } },
    { $sort: { goodValue: -1 } },
  ]);

  const docScope = branchFilter(request);
  const transferScope = branchScope(request) === null ? {} : { $or: [{ fromBranch: { $in: branchScope(request) } }, { toBranch: { $in: branchScope(request) } }] };
  const [pendingAdjustments, inTransit, toDispatch, openCounts] = await Promise.all([
    StockAdjustmentModel.countDocuments({ ...docScope, status: { $in: ["pending_approval", "changes_requested"] } }),
    StockTransferModel.countDocuments({ ...transferScope, status: "in_transit" }),
    StockTransferModel.countDocuments({ ...transferScope, status: "approved" }),
    StockCountModel.countDocuments({ ...docScope, status: "in_progress" }),
  ]);

  return ok(response, {
    warehouses: byWarehouse.map((w) => ({
      _id: w._id, name: w.warehouse.name, code: w.warehouse.code, branch: w.branch[0] || null,
      goodValue: round2(w.goodValue), damagedValue: round2(w.damagedValue), lots: w.lots,
    })),
    totalValue: round2(byWarehouse.reduce((s, w) => s + w.goodValue, 0)),
    damagedValue: round2(byWarehouse.reduce((s, w) => s + w.damagedValue, 0)),
    open: { pendingAdjustments, inTransit, toDispatch, openCounts },
  });
}

// ═════════════════════════════ ADJUSTMENTS ═════════════════════════════

async function findAdjustment(request, id) {
  if (!isId(id)) throw new HttpError(400, "Invalid adjustment id");
  const doc = await StockAdjustmentModel.findById(id)
    .populate("warehouse", "name code locations")
    .populate("branch", "name code")
    .populate("approval", "requestNumber status history currentLevel levels")
    .lean();
  if (!doc) throw new HttpError(404, "Adjustment not found");
  assertBranchAccess(request, doc.branch);
  return doc;
}

export async function listAdjustments(request, response) {
  const { page, limit, skip } = getPagination(request.query);
  const q = request.query;
  const filter = { ...branchFilter(request) };
  if (q.status) filter.status = q.status;
  if (ADJUSTMENT_TYPES[q.type]) filter.type = q.type;
  if (isId(q.warehouse)) filter.warehouse = q.warehouse;
  if (q.search) filter.number = new RegExp(escapeRegex(q.search), "i");

  const [items, total] = await Promise.all([
    StockAdjustmentModel.find(filter)
      .select("-lines.lotInfo")
      .populate("warehouse", "name code")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    StockAdjustmentModel.countDocuments(filter),
  ]);
  return ok(response, paginated(items.map((a) => ({ ...a, lineCount: a.lines.length, lines: undefined })), total, page, limit));
}

export async function getAdjustment(request, response) {
  return ok(response, await findAdjustment(request, request.params.id));
}

export async function postAdjustment(request, response) {
  const { adjustment, applied, note } = await createAdjustment(request, request.body || {});
  await logAudit(request, {
    action: "inventory.adjustment", module: "inventory", entityType: "StockAdjustment", entityId: adjustment._id,
    description: `${applied ? "Applied" : "Requested"} ${ADJUSTMENT_TYPES[adjustment.type].label.toLowerCase()} ${adjustment.number} (${adjustment.lines.length} line(s), ₹${adjustment.totalValue})${applied ? ` - ${note}` : ""}`,
    status: applied ? "success" : "pending",
  });
  return ok(response, { _id: adjustment._id, number: adjustment.number, status: adjustment.status },
    applied ? `${adjustment.number} applied to stock` : `${adjustment.number} sent for approval`, 201);
}

export async function patchAdjustment(request, response) {
  await findAdjustment(request, request.params.id);
  const doc = await resubmitAdjustment(request, request.params.id, request.body || {});
  await logAudit(request, {
    action: "inventory.adjustment_resubmit", module: "inventory", entityType: "StockAdjustment", entityId: doc._id,
    description: `Resubmitted ${doc.number}`, status: "pending",
  });
  return ok(response, { _id: doc._id, status: doc.status }, `${doc.number} resubmitted for approval`);
}

export async function cancelAdjustment(request, response) {
  const doc = await findAdjustment(request, request.params.id);
  if (!["pending_approval", "changes_requested"].includes(doc.status) || !doc.approval) {
    throw new HttpError(409, "Only adjustments waiting for approval can be cancelled");
  }
  await cancelApproval(request, doc.approval._id, request.body?.reason);
  return ok(response, { _id: doc._id, status: "cancelled" }, `${doc.number} cancelled`);
}

// ═════════════════════════════ TRANSFERS ═════════════════════════════

function transferScopeFilter(request) {
  const scope = branchScope(request);
  return scope === null ? {} : { $or: [{ fromBranch: { $in: scope } }, { toBranch: { $in: scope } }] };
}

async function findTransfer(request, id) {
  if (!isId(id)) throw new HttpError(400, "Invalid transfer id");
  const doc = await StockTransferModel.findById(id)
    .populate("fromWarehouse", "name code")
    .populate("toWarehouse", "name code locations")
    .populate("fromBranch", "name code")
    .populate("toBranch", "name code")
    .populate("approval", "requestNumber status history")
    .lean();
  if (!doc) throw new HttpError(404, "Transfer not found");
  if (!canAccessBranch(request, doc.fromBranch) && !canAccessBranch(request, doc.toBranch)) {
    throw new HttpError(403, "You do not have access to this transfer");
  }
  return {
    ...doc,
    canDispatch: doc.status === "approved" && canAccessBranch(request, doc.fromBranch),
    canReceive: doc.status === "in_transit" && canAccessBranch(request, doc.toBranch),
  };
}

export async function listTransfers(request, response) {
  const { page, limit, skip } = getPagination(request.query);
  const q = request.query;
  const filter = { ...transferScopeFilter(request) };
  if (q.status) filter.status = q.status;
  if (isId(q.warehouse)) filter.$and = [{ $or: [{ fromWarehouse: q.warehouse }, { toWarehouse: q.warehouse }] }];
  if (q.search) filter.number = new RegExp(escapeRegex(q.search), "i");

  const [items, total] = await Promise.all([
    StockTransferModel.find(filter)
      .select("-lines.lotInfo")
      .populate("fromWarehouse", "name code")
      .populate("toWarehouse", "name code")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    StockTransferModel.countDocuments(filter),
  ]);
  return ok(response, paginated(items.map((t) => ({ ...t, lineCount: t.lines.length, lines: undefined })), total, page, limit));
}

export async function getTransfer(request, response) {
  return ok(response, await findTransfer(request, request.params.id));
}

export async function postTransfer(request, response) {
  const { transfer, needsApproval } = await createTransfer(request, request.body || {});
  await logAudit(request, {
    action: "inventory.transfer_create", module: "inventory", entityType: "StockTransfer", entityId: transfer._id,
    description: `Created transfer ${transfer.number} (${transfer.lines.length} line(s))${needsApproval ? ", sent for approval" : ""}`,
    status: needsApproval ? "pending" : "success",
  });
  return ok(response, { _id: transfer._id, number: transfer.number, status: transfer.status },
    needsApproval ? `${transfer.number} sent for approval. The stock is reserved.` : `${transfer.number} created. The stock is reserved and ready to dispatch.`, 201);
}

export async function postDispatch(request, response) {
  await findTransfer(request, request.params.id);
  const doc = await dispatchTransfer(request, request.params.id, request.body || {});
  await logAudit(request, {
    action: "inventory.transfer_dispatch", module: "inventory", entityType: "StockTransfer", entityId: doc._id,
    description: `Dispatched ${doc.number}${doc.dispatch.vehicleNumber ? ` (vehicle ${doc.dispatch.vehicleNumber})` : ""}`,
  });
  return ok(response, { _id: doc._id, status: doc.status }, `${doc.number} dispatched. Stock has left the source warehouse.`);
}

export async function postReceive(request, response) {
  await findTransfer(request, request.params.id);
  const doc = await receiveTransfer(request, request.params.id, request.body || {});
  await logAudit(request, {
    action: "inventory.transfer_receive", module: "inventory", entityType: "StockTransfer", entityId: doc._id,
    description: `Received ${doc.number}${doc.hasDiscrepancy ? " with differences (short or damaged)" : ""}`,
    status: doc.hasDiscrepancy ? "failed" : "success",
  });
  return ok(response, { _id: doc._id, status: doc.status, hasDiscrepancy: doc.hasDiscrepancy },
    doc.hasDiscrepancy ? `${doc.number} received with differences` : `${doc.number} received in full`);
}

export async function postCancelTransfer(request, response) {
  await findTransfer(request, request.params.id);
  const doc = await cancelTransfer(request, request.params.id, request.body?.reason);
  await logAudit(request, {
    action: "inventory.transfer_cancel", module: "inventory", entityType: "StockTransfer", entityId: doc._id,
    description: `Cancelled ${doc.number}; reserved stock released`,
  });
  return ok(response, { _id: doc._id, status: doc.status }, `${doc.number} cancelled. The reserved stock is free again.`);
}

// ═════════════════════════════ STOCK COUNTS ═════════════════════════════

async function findCount(request, id) {
  if (!isId(id)) throw new HttpError(400, "Invalid stock count id");
  const doc = await StockCountModel.findById(id)
    .populate("warehouse", "name code locations")
    .populate("branch", "name code")
    .populate("adjustment", "number status")
    .lean();
  if (!doc) throw new HttpError(404, "Stock count not found");
  assertBranchAccess(request, doc.branch);
  return doc;
}

export async function listCounts(request, response) {
  const { page, limit, skip } = getPagination(request.query);
  const filter = { ...branchFilter(request) };
  if (request.query.status) filter.status = request.query.status;
  const [items, total] = await Promise.all([
    StockCountModel.find(filter).select("-lines").populate("warehouse", "name code").populate("adjustment", "number status").sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    StockCountModel.countDocuments(filter),
  ]);
  const counts = await StockCountModel.aggregate([
    { $match: { _id: { $in: items.map((i) => i._id) } } },
    { $project: { total: { $size: "$lines" }, counted: { $size: { $filter: { input: "$lines", cond: { $ne: ["$$this.countedQty", null] } } } } } },
  ]);
  const map = new Map(counts.map((c) => [String(c._id), c]));
  return ok(response, paginated(items.map((c) => ({ ...c, lineCount: map.get(String(c._id))?.total || 0, countedCount: map.get(String(c._id))?.counted || 0 })), total, page, limit));
}

export async function getCount(request, response) {
  return ok(response, await findCount(request, request.params.id));
}

export async function postCount(request, response) {
  const doc = await createStockCount(request, request.body || {});
  await logAudit(request, {
    action: "inventory.count_start", module: "inventory", entityType: "StockCount", entityId: doc._id,
    description: `Started stock count ${doc.number} (${doc.lines.length} lot(s))`,
  });
  return ok(response, { _id: doc._id, number: doc.number }, `${doc.number} started with ${doc.lines.length} item(s) to count`, 201);
}

export async function patchCount(request, response) {
  await findCount(request, request.params.id);
  const doc = await updateStockCount(request, request.params.id, request.body || {});
  return ok(response, { _id: doc._id }, "Count saved");
}

export async function postSubmitCount(request, response) {
  await findCount(request, request.params.id);
  const { count, adjustment, differences } = await submitStockCount(request, request.params.id);
  await logAudit(request, {
    action: "inventory.count_submit", module: "inventory", entityType: "StockCount", entityId: count._id,
    description: differences ? `Submitted ${count.number}: ${differences} difference(s) -> ${adjustment.number}` : `Submitted ${count.number}: stock matches`,
  });
  return ok(response, { _id: count._id, adjustment: adjustment ? { _id: adjustment._id, number: adjustment.number, status: adjustment.status } : null, differences },
    differences ? `${differences} difference(s) found. Correction ${adjustment.number} ${adjustment.status === "applied" ? "applied" : "sent for approval"}.` : "Count matches the system. No correction needed.");
}

export async function postCancelCount(request, response) {
  const found = await findCount(request, request.params.id);
  if (found.status !== "in_progress") throw new HttpError(409, "Only counts in progress can be cancelled");
  await StockCountModel.updateOne({ _id: found._id, status: "in_progress" }, { $set: { status: "cancelled" } });
  await logAudit(request, { action: "inventory.count_cancel", module: "inventory", entityType: "StockCount", entityId: found._id, description: `Cancelled stock count ${found.number}` });
  return ok(response, null, `${found.number} cancelled`);
}

// ═════════════════════════════ WEBSITE STOCK MIGRATION ═════════════════════════════

// ── POST /api/erp/inventory/import-legacy-stock { warehouse } ── (Super Admin)
// Moves stock of tiles imported from the website (Phase 2) into ERP lots,
// then retires the old tile record so the website shows the ERP product.
export async function importLegacyStock(request, response) {
  const actor = request.erpUser;
  const warehouse = await loadWarehouse(request, request.body?.warehouse);

  const products = await ProductModel.find({ legacyTileId: { $ne: null }, deletedAt: null }).lean();
  const tiles = await TileModel.find({ _id: { $in: products.map((p) => p.legacyTileId) }, isActive: true }).lean();
  const tileMap = new Map(tiles.map((t) => [String(t._id), t]));

  let moved = 0;
  let zero = 0;
  const errors = [];

  for (const product of products) {
    const tile = tileMap.get(String(product.legacyTileId));
    if (!tile) continue; // already moved, or tile switched off
    try {
      await withTransaction(async (session) => {
        const pieces = Number(tile.stock?.pieces) || 0;
        if (pieces > 0) {
          const lot = await getOrCreateLot({ product, warehouse, info: { location: "" }, session });
          await postMovement({
            lotId: lot._id, delta: pieces, type: "opening", product, warehouse,
            unitCost: product.pricing?.purchasePrice ?? null,
            ref: { type: "LegacyTile", id: tile._id, number: "WEBSITE" },
            reason: "Opening stock moved from the website's tile list", actor, approver: actor, session,
          });
        }
        // The website now shows the ERP product (with ERP stock) instead of the old tile.
        await TileModel.updateOne({ _id: tile._id }, { $set: { isActive: false } }, { session });
        if (pieces > 0) moved += 1;
        else zero += 1;
      });
    } catch (error) {
      errors.push({ name: product.name, message: error.message });
    }
  }

  await logAudit(request, {
    action: "inventory.import_legacy_stock", module: "inventory",
    description: `Moved website stock for ${moved} product(s) into ${warehouse.name} (${zero} had no stock, ${errors.length} failed)`,
    status: errors.length ? "failed" : "success",
  });

  return ok(response, { moved, zero, errors, notImported: await TileModel.countDocuments({ isActive: true, _id: { $nin: products.map((p) => p.legacyTileId) } }) },
    `Moved stock for ${moved} product(s)`);
}

