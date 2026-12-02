import mongoose from "mongoose";
import ProductModel from "../models/product.model.js";
import CategoryModel from "../models/category.model.js";
import WarehouseModel from "../models/warehouse.model.js";
import StockLotModel from "../models/stockLot.model.js";
import ApprovalRequestModel from "../models/approvalRequest.model.js";
import { StockAdjustmentModel, StockTransferModel, StockCountModel } from "../models/stockDocuments.model.js";
import {
  checkQuantity, getOrCreateLot, postMovement, reserveStock, releaseStock, normalizeLotInfo,
  pickLotInfo, lotLabel, unitOf, resolveUnitCost, checkLocation, round2, round3, plainLotInfo,
} from "./stockService.js";
import {
  checkApproval, submitApproval, resubmitApproval, cancelApproval, registerApprovalHandler,
} from "./approvalEngine.js";
import { withTransaction } from "../utils/transaction.js";
import { nextDocNumber } from "../utils/sequence.js";
import { HttpError } from "../utils/http.js";
import { assertBranchAccess } from "../utils/branchScope.js";
import { formatInr } from "../utils/money.js";

export const ADJUSTMENT_TYPES = {
  opening: { label: "Opening stock", direction: "in", movement: "opening" },
  increase: { label: "Stock increase", direction: "in", movement: "adjustment_in" },
  decrease: { label: "Stock decrease", direction: "out", movement: "adjustment_out" },
  damage: { label: "Mark as damaged", direction: "out", movement: "damage_out" },
  write_off: { label: "Write off damaged stock", direction: "out", movement: "write_off" },
  count: { label: "Stock count correction", direction: null, movement: null },
};

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));

/** An active warehouse the user may work in. */
export async function loadWarehouse(request, warehouseId, { label = "warehouse", session = null } = {}) {
  if (!isId(warehouseId)) throw new HttpError(400, `Choose a ${label}`);
  const warehouse = await WarehouseModel.findById(warehouseId).populate("branch", "name code status").session(session);
  if (!warehouse) throw new HttpError(404, `The ${label} was not found`);
  if (warehouse.status !== "active") throw new HttpError(400, `${warehouse.name} is not active`);
  if (request) assertBranchAccess(request, warehouse.branch, `You do not have access to ${warehouse.name}`);
  return warehouse;
}

async function loadProduct(productId, session = null) {
  if (!isId(productId)) throw new HttpError(400, "Choose a product for every line");
  const product = await ProductModel.findOne({ _id: productId, deletedAt: null })
    .select("name sku units pricing status productType category")
    .session(session);
  if (!product) throw new HttpError(400, "A product on this document was not found or is deleted");
  if (!["active", "inactive"].includes(product.status)) {
    throw new HttpError(400, `${product.name} is not approved yet, so it cannot have stock`);
  }
  return product;
}

async function loadLot(lotId, product, warehouse, session = null) {
  if (!isId(lotId)) throw new HttpError(400, `Choose which batch/shade of ${product.name} to use`);
  const lot = await StockLotModel.findOne({ _id: lotId, product: product._id, warehouse: warehouse._id }).session(session);
  if (!lot) throw new HttpError(400, `That batch of ${product.name} is not in ${warehouse.name}`);
  return lot;
}

// ═════════════════════════════ ADJUSTMENTS ═════════════════════════════

/**
 * Checks raw lines from the user and turns them into adjustment lines.
 * raw line: { product, lot?, lotInfo?, quantity, direction? (count only), unitCost?, note? }
 */
export async function buildAdjustmentLines(warehouse, type, rawLines) {
  const typeInfo = ADJUSTMENT_TYPES[type];
  if (!typeInfo) throw new HttpError(400, "Choose an adjustment type");
  if (!Array.isArray(rawLines) || rawLines.length === 0) throw new HttpError(400, "Add at least one line");
  if (rawLines.length > 300) throw new HttpError(400, "Too many lines (max 300). Split into several adjustments.");

  const lines = [];
  const outByLot = new Map();

  for (const raw of rawLines) {
    const product = await loadProduct(raw.product);
    const quantity = checkQuantity(product, raw.quantity);
    const direction = typeInfo.direction || (raw.direction === "out" ? "out" : "in");
    let lot = null;
    let lotInfo;

    if (direction === "out" || raw.lot) {
      lot = await loadLot(raw.lot, product, warehouse);
      lotInfo = pickLotInfo(lot);
      if (type === "damage" && lot.condition !== "good") throw new HttpError(400, `Only good stock can be marked damaged (${product.name})`);
      if (type === "write_off" && lot.condition !== "damaged") throw new HttpError(400, `Only damaged stock can be written off (${product.name})`);
    } else {
      lotInfo = normalizeLotInfo({ ...plainLotInfo(raw.lotInfo), condition: "good" });
      lotInfo.location = checkLocation(warehouse, lotInfo.location);
    }

    // Early check (the final check happens again when the adjustment is applied).
    if (direction === "out" && !warehouse.allowNegativeStock) {
      const already = outByLot.get(String(lot._id)) || 0;
      const available = round3(lot.quantity - lot.reserved);
      if (already + quantity > available + 1e-9) {
        throw new HttpError(409, `Not enough stock of ${product.name} (${lotLabel(lot)}): ${available} ${unitOf(product)} available, ${already + quantity} requested`);
      }
      outByLot.set(String(lot._id), already + quantity);
    }

    const unitCost = direction === "in" ? resolveUnitCost(product, lot, raw.unitCost) : resolveUnitCost(product, lot);
    lines.push({
      product: product._id,
      productName: product.name,
      sku: product.sku,
      unit: unitOf(product),
      lot: lot?._id || null,
      lotInfo: plainLotInfo(lotInfo),
      direction,
      quantity,
      unitCost,
      value: round2(quantity * unitCost),
      note: String(raw.note || "").trim(),
      _currentQty: lot ? lot.quantity : 0, // only used to describe the change
    });
  }

  return lines;
}

/** Readable "before / after" for the approver: one row per line. */
function describeAdjustment(type, lines) {
  const previousValue = {};
  const proposedValue = {};
  lines.forEach((line, i) => {
    const key = `${i + 1}. ${line.productName} (${line.sku}) · ${lotLabel(line.lotInfo)}`;
    const current = line._currentQty ?? 0;
    previousValue[key] = `${current} ${line.unit}`;
    if (type === "damage") {
      proposedValue[key] = `${round3(current - line.quantity)} ${line.unit} good, +${line.quantity} damaged`;
    } else {
      const sign = line.direction === "in" ? "+" : "−";
      proposedValue[key] = `${round3(current + (line.direction === "in" ? line.quantity : -line.quantity))} ${line.unit} (${sign}${line.quantity})`;
    }
  });
  return { previousValue, proposedValue };
}

const stripTemp = (lines) => lines.map(({ _currentQty, ...rest }) => rest);

/** Applies an adjustment's lines to stock (inside a transaction). */
export async function applyAdjustment({ adjustment, actor, approver = null, session }) {
  const warehouse = await WarehouseModel.findById(adjustment.warehouse).session(session);
  if (!warehouse || warehouse.status !== "active") throw new HttpError(400, "The warehouse is no longer active");
  const ref = { type: "StockAdjustment", id: adjustment._id, number: adjustment.number };
  const reason = `${ADJUSTMENT_TYPES[adjustment.type].label}: ${adjustment.reason}`;

  for (const line of adjustment.lines) {
    const product = await loadProduct(line.product, session);
    const common = { product, warehouse, ref, reason, actor, approver, session };

    if (line.direction === "in") {
      const lot = line.lot
        ? await StockLotModel.findById(line.lot).session(session)
        : await getOrCreateLot({ product, warehouse, info: line.lotInfo, session });
      const movementType = adjustment.type === "count" ? "count_in" : ADJUSTMENT_TYPES[adjustment.type].movement;
      await postMovement({ ...common, lotId: lot._id, delta: line.quantity, type: movementType, unitCost: line.unitCost });
      line.lot = lot._id;
    } else if (adjustment.type === "damage") {
      const out = await postMovement({ ...common, lotId: line.lot, delta: -line.quantity, type: "damage_out" });
      const damagedLot = await getOrCreateLot({ product, warehouse, info: { ...plainLotInfo(line.lotInfo), condition: "damaged" }, session });
      await postMovement({ ...common, lotId: damagedLot._id, delta: line.quantity, type: "damage_in", unitCost: out.unitCost });
    } else {
      const movementType = adjustment.type === "count" ? "count_out" : ADJUSTMENT_TYPES[adjustment.type].movement;
      await postMovement({ ...common, lotId: line.lot, delta: -line.quantity, type: movementType });
    }
  }

  adjustment.status = "applied";
  adjustment.appliedAt = new Date();
  adjustment.appliedBy = (approver || actor)?._id || null;
  adjustment.appliedByName = (approver || actor)?.name || "";
  await adjustment.save({ session });
}

/**
 * Creates an adjustment. Goes to approval if the rule requires it,
 * otherwise it is applied straight away.
 */
export async function createAdjustment(request, body, { stockCount = null } = {}) {
  const actor = request.erpUser;
  const warehouse = await loadWarehouse(request, body.warehouse);
  const type = body.type;
  const reason = String(body.reason || "").trim();
  if (!reason) throw new HttpError(400, "Choose or write a reason");

  const lines = await buildAdjustmentLines(warehouse, type, body.lines);
  const totalValue = round2(lines.reduce((sum, l) => sum + l.value, 0));
  const check = await checkApproval("inventory.adjustment", actor);
  const { previousValue, proposedValue } = describeAdjustment(type, lines);

  const adjustment = await withTransaction(async (session) => {
    const [doc] = await StockAdjustmentModel.create(
      [{
        number: await nextDocNumber("ADJ", session),
        warehouse: warehouse._id,
        branch: warehouse.branch._id,
        type,
        reason,
        notes: String(body.notes || "").trim(),
        lines: stripTemp(lines),
        totalValue,
        status: "pending_approval",
        stockCount,
        createdBy: actor._id,
        createdByName: actor.name,
      }],
      { session }
    );

    if (check.needed) {
      const approval = await submitApproval({
        request, rule: check.rule, type: "inventory.adjustment",
        entityType: "StockAdjustment", entityId: doc._id,
        title: `${ADJUSTMENT_TYPES[type].label} · ${warehouse.name}`,
        summary: `${doc.number} · ${lines.length} line(s) · value ${formatInr(totalValue)}`,
        previousValue, proposedValue,
        payload: { adjustmentId: doc._id },
        amount: totalValue, reason, branch: warehouse.branch._id, session,
      });
      doc.approval = approval._id;
      await doc.save({ session });
    } else {
      await applyAdjustment({ adjustment: doc, actor, session });
    }
    return doc;
  });

  return { adjustment, applied: !check.needed, note: check.note };
}

/** The creator fixes an adjustment that was sent back, and resubmits it. */
export async function resubmitAdjustment(request, id, body) {
  const actor = request.erpUser;
  const doc = await StockAdjustmentModel.findById(id);
  if (!doc) throw new HttpError(404, "Adjustment not found");
  if (doc.status !== "changes_requested") throw new HttpError(409, "Only adjustments sent back for changes can be edited");
  if (String(doc.createdBy) !== String(actor._id) && !actor.isSuperAdmin) throw new HttpError(403, "Only the person who created it can edit it");

  const warehouse = await loadWarehouse(request, doc.warehouse);
  const reason = String(body.reason ?? doc.reason).trim();
  const lines = await buildAdjustmentLines(warehouse, doc.type, body.lines);
  const totalValue = round2(lines.reduce((sum, l) => sum + l.value, 0));
  const check = await checkApproval("inventory.adjustment", actor);
  const { previousValue, proposedValue } = describeAdjustment(doc.type, lines);

  return withTransaction(async (session) => {
    const fresh = await StockAdjustmentModel.findById(id).session(session);
    fresh.lines = stripTemp(lines);
    fresh.totalValue = totalValue;
    fresh.reason = reason;
    if (body.notes !== undefined) fresh.notes = String(body.notes).trim();
    fresh.status = "pending_approval";
    await resubmitApproval({
      request, approvalId: fresh.approval, rule: check.rule,
      summary: `${fresh.number} · ${lines.length} line(s) · value ${formatInr(totalValue)}`,
      previousValue, proposedValue, payload: { adjustmentId: fresh._id },
      comment: String(body.comment || reason), session,
    });
    await ApprovalRequestModel.updateOne({ _id: fresh.approval }, { $set: { amount: totalValue } }, { session });
    await fresh.save({ session });
    return fresh;
  });
}

// ═════════════════════════════ TRANSFERS ═════════════════════════════

export async function createTransfer(request, body) {
  const actor = request.erpUser;
  const from = await loadWarehouse(request, body.fromWarehouse, { label: "source warehouse" });
  // The destination may be in a branch the user cannot manage; they only need the source.
  const to = await loadWarehouse(null, body.toWarehouse, { label: "destination warehouse" });
  if (String(from._id) === String(to._id)) throw new HttpError(400, "Source and destination must be different");
  if (!Array.isArray(body.lines) || body.lines.length === 0) throw new HttpError(400, "Add at least one line");

  const seen = new Set();
  const lines = [];
  for (const raw of body.lines) {
    const product = await loadProduct(raw.product);
    const lot = await loadLot(raw.lot, product, from);
    if (seen.has(String(lot._id))) throw new HttpError(400, `${product.name} (${lotLabel(lot)}) appears twice. Combine the lines.`);
    seen.add(String(lot._id));
    const quantity = checkQuantity(product, raw.quantity);
    const unitCost = resolveUnitCost(product, lot);
    lines.push({
      product: product._id, productName: product.name, sku: product.sku, unit: unitOf(product),
      lot: lot._id, lotInfo: pickLotInfo(lot), quantity, unitCost,
      _product: product,
    });
  }
  const totalValue = round2(lines.reduce((s, l) => s + l.quantity * l.unitCost, 0));
  const check = await checkApproval("inventory.transfer", actor);

  const proposedValue = {
    From: `${from.name} (${from.branch.name})`,
    To: `${to.name} (${to.branch.name})`,
  };
  lines.forEach((l, i) => {
    proposedValue[`${i + 1}. ${l.productName} (${l.sku}) · ${lotLabel(l.lotInfo)}`] = `${l.quantity} ${l.unit}`;
  });

  return withTransaction(async (session) => {
    // Hold the stock now so it cannot be used elsewhere while waiting.
    for (const line of lines) {
      await reserveStock({ lotId: line.lot, quantity: line.quantity, product: line._product, warehouse: from, session });
    }

    const [doc] = await StockTransferModel.create(
      [{
        number: await nextDocNumber("TRF", session),
        fromWarehouse: from._id, toWarehouse: to._id,
        fromBranch: from.branch._id, toBranch: to.branch._id,
        reason: String(body.reason || "").trim(),
        notes: String(body.notes || "").trim(),
        lines: lines.map(({ _product, ...rest }) => rest),
        totalValue,
        status: check.needed ? "pending_approval" : "approved",
        createdBy: actor._id, createdByName: actor.name,
      }],
      { session }
    );

    if (check.needed) {
      const approval = await submitApproval({
        request, rule: check.rule, type: "inventory.transfer",
        entityType: "StockTransfer", entityId: doc._id,
        title: `Transfer ${from.code} → ${to.code}`,
        summary: `${doc.number} · ${lines.length} line(s) · value ${formatInr(totalValue)}`,
        previousValue: null, proposedValue,
        payload: { transferId: doc._id }, amount: totalValue,
        reason: doc.reason, branch: from.branch._id, session,
      });
      doc.approval = approval._id;
      await doc.save({ session });
    }
    return { transfer: doc, needsApproval: check.needed };
  });
}

async function releaseTransferReservations(transfer, session) {
  for (const line of transfer.lines) await releaseStock({ lotId: line.lot, quantity: line.quantity, session });
}

export async function dispatchTransfer(request, id, body = {}) {
  const actor = request.erpUser;
  return withTransaction(async (session) => {
    const doc = await StockTransferModel.findById(id).session(session);
    if (!doc) throw new HttpError(404, "Transfer not found");
    if (doc.status !== "approved") throw new HttpError(409, doc.status === "pending_approval" ? "This transfer is waiting for approval" : `This transfer is already ${doc.status.replace("_", " ")}`);
    assertBranchAccess(request, doc.fromBranch, "Only staff of the sending branch can dispatch this transfer");

    const from = await WarehouseModel.findById(doc.fromWarehouse).session(session);
    if (from.status !== "active") throw new HttpError(400, `${from.name} is not active`);
    const ref = { type: "StockTransfer", id: doc._id, number: doc.number };

    for (const line of doc.lines) {
      await postMovement({
        lotId: line.lot, delta: -line.quantity, type: "transfer_out", warehouse: from,
        ref, reason: `Transfer to another warehouse (${doc.number})`, actor, session, useReserved: true,
      });
    }

    doc.status = "in_transit";
    doc.dispatch = {
      by: actor._id, byName: actor.name, at: new Date(),
      vehicleNumber: String(body.vehicleNumber || "").trim(),
      driverName: String(body.driverName || "").trim(),
      driverPhone: String(body.driverPhone || "").trim(),
      notes: String(body.notes || "").trim(),
    };
    await doc.save({ session });
    return doc;
  });
}

/**
 * body.lines: [{ lineId, receivedQty, damagedQty, location }]
 * Lines not listed are assumed fully received in good condition.
 */
export async function receiveTransfer(request, id, body = {}) {
  const actor = request.erpUser;
  return withTransaction(async (session) => {
    const doc = await StockTransferModel.findById(id).session(session);
    if (!doc) throw new HttpError(404, "Transfer not found");
    if (doc.status !== "in_transit") throw new HttpError(409, doc.status === "received" ? "This transfer was already received" : "This transfer has not been dispatched yet");
    assertBranchAccess(request, doc.toBranch, "Only staff of the receiving branch can receive this transfer");

    const to = await WarehouseModel.findById(doc.toWarehouse).session(session);
    if (to.status !== "active") throw new HttpError(400, `${to.name} is not active`);
    const ref = { type: "StockTransfer", id: doc._id, number: doc.number };
    const inputs = new Map((body.lines || []).map((l) => [String(l.lineId), l]));
    let discrepancy = false;

    for (const line of doc.lines) {
      const input = inputs.get(String(line._id)) || {};
      const product = await loadProduct(line.product, session);
      const received = input.receivedQty === undefined || input.receivedQty === "" ? line.quantity : Number(input.receivedQty);
      const damaged = input.damagedQty === undefined || input.damagedQty === "" ? 0 : Number(input.damagedQty);

      if (!(received >= 0) || !(damaged >= 0)) throw new HttpError(400, `Received and damaged quantities for ${product.name} cannot be negative`);
      if (received + damaged > line.quantity + 1e-9) {
        throw new HttpError(400, `${product.name}: received + damaged (${received + damaged}) is more than was sent (${line.quantity})`);
      }
      if (received > 0) checkQuantity(product, received, "Received quantity");
      if (damaged > 0) checkQuantity(product, damaged, "Damaged quantity");

      const location = checkLocation(to, input.location);
      const common = { product, warehouse: to, ref, actor, session, unitCost: line.unitCost };

      if (received > 0) {
        const lot = await getOrCreateLot({ product, warehouse: to, info: { ...plainLotInfo(line.lotInfo), location, condition: "good" }, session });
        await postMovement({ ...common, lotId: lot._id, delta: received, type: "transfer_in", reason: `Received from transfer ${doc.number}` });
      }
      if (damaged > 0) {
        const lot = await getOrCreateLot({ product, warehouse: to, info: { ...plainLotInfo(line.lotInfo), location, condition: "damaged" }, session });
        await postMovement({ ...common, lotId: lot._id, delta: damaged, type: "transfer_in", reason: `Arrived damaged (${doc.number})` });
      }

      line.receivedQty = round3(received);
      line.damagedQty = round3(damaged);
      line.destLocation = location;
      if (received + damaged < line.quantity - 1e-9 || damaged > 0) discrepancy = true;
    }

    doc.status = "received";
    doc.hasDiscrepancy = discrepancy;
    doc.receipt = { by: actor._id, byName: actor.name, at: new Date(), notes: String(body.notes || "").trim() };
    await doc.save({ session });
    return doc;
  });
}

export async function cancelTransfer(request, id, reason = "") {
  const actor = request.erpUser;
  const doc = await StockTransferModel.findById(id);
  if (!doc) throw new HttpError(404, "Transfer not found");

  // Still in approval: cancel through the engine (its handler releases the stock).
  if (["pending_approval", "changes_requested"].includes(doc.status) && doc.approval) {
    await cancelApproval(request, doc.approval, reason);
    return StockTransferModel.findById(id);
  }
  if (doc.status !== "approved") throw new HttpError(409, "Only transfers that have not been dispatched can be cancelled");
  if (String(doc.createdBy) !== String(actor._id) && !actor.isSuperAdmin) {
    assertBranchAccess(request, doc.fromBranch, "Only the sending branch can cancel this transfer");
  }

  return withTransaction(async (session) => {
    const fresh = await StockTransferModel.findById(id).session(session);
    if (fresh.status !== "approved") throw new HttpError(409, "This transfer was just dispatched");
    await releaseTransferReservations(fresh, session);
    fresh.status = "cancelled";
    fresh.cancelledReason = String(reason || "").trim();
    await fresh.save({ session });
    return fresh;
  });
}

// ═════════════════════════════ STOCK COUNTS ═════════════════════════════

export async function createStockCount(request, body) {
  const actor = request.erpUser;
  const warehouse = await loadWarehouse(request, body.warehouse);

  const lotFilter = { warehouse: warehouse._id, quantity: { $ne: 0 } };
  const location = String(body.location || "").trim().toUpperCase();
  if (location) lotFilter.location = location;

  let productFilter = null;
  if (isId(body.category)) {
    const children = await CategoryModel.find({ parent: body.category }).select("_id").lean();
    productFilter = [body.category, ...children.map((c) => String(c._id))];
  }

  const lots = await StockLotModel.find(lotFilter)
    .populate("product", "name sku units category deletedAt")
    .sort({ location: 1 })
    .lean();

  const lines = lots
    .filter((lot) => lot.product && !lot.product.deletedAt)
    .filter((lot) => !productFilter || productFilter.includes(String(lot.product.category)))
    .map((lot) => ({
      product: lot.product._id,
      productName: lot.product.name,
      sku: lot.product.sku,
      unit: unitOf(lot.product),
      lot: lot._id,
      lotInfo: pickLotInfo(lot),
      systemQty: lot.quantity,
      countedQty: null,
    }));

  return withTransaction(async (session) => {
    const [doc] = await StockCountModel.create(
      [{
        number: await nextDocNumber("CNT", session),
        warehouse: warehouse._id,
        branch: warehouse.branch._id,
        filters: { category: isId(body.category) ? body.category : null, location },
        notes: String(body.notes || "").trim(),
        lines,
        createdBy: actor._id,
        createdByName: actor.name,
      }],
      { session }
    );
    return doc;
  });
}

/** Saves counted quantities. body: { lines: [{ lineId, countedQty }], addLines: [{ product, lotInfo, countedQty }], notes } */
export async function updateStockCount(request, id, body = {}) {
  const doc = await StockCountModel.findById(id);
  if (!doc) throw new HttpError(404, "Stock count not found");
  if (doc.status !== "in_progress") throw new HttpError(409, "This count is already finished");
  assertBranchAccess(request, doc.branch);
  const warehouse = await loadWarehouse(request, doc.warehouse);

  const productCache = new Map();
  const getProduct = async (pid) => {
    if (!productCache.has(String(pid))) productCache.set(String(pid), await loadProduct(pid));
    return productCache.get(String(pid));
  };

  for (const input of body.lines || []) {
    const line = doc.lines.id(input.lineId);
    if (!line) continue;
    if (input.countedQty === null || input.countedQty === "") {
      line.countedQty = null;
      continue;
    }
    const value = Number(input.countedQty);
    const product = await getProduct(line.product);
    if (!(value >= 0)) throw new HttpError(400, `Counted quantity for ${product.name} cannot be negative`);
    line.countedQty = value === 0 ? 0 : checkQuantity(product, value, "Counted quantity");
  }

  for (const add of body.addLines || []) {
    const product = await getProduct(add.product);
    const info = normalizeLotInfo({ ...plainLotInfo(add.lotInfo), condition: "good" });
    info.location = checkLocation(warehouse, info.location);
    doc.lines.push({
      product: product._id, productName: product.name, sku: product.sku, unit: unitOf(product),
      lot: null, lotInfo: info, systemQty: 0,
      countedQty: add.countedQty === "" || add.countedQty === undefined ? null : checkQuantity(product, add.countedQty, "Counted quantity"),
    });
  }

  if (body.removeLineIds?.length) {
    for (const lineId of body.removeLineIds) {
      const line = doc.lines.id(lineId);
      if (line && !line.lot) line.deleteOne(); // only "found" lines can be removed
    }
  }

  if (body.notes !== undefined) doc.notes = String(body.notes).trim();
  await doc.save();
  return doc;
}

/** Turns differences into a "count" adjustment (which goes through approval). */
export async function submitStockCount(request, id) {
  const actor = request.erpUser;
  const doc = await StockCountModel.findById(id);
  if (!doc) throw new HttpError(404, "Stock count not found");
  if (doc.status !== "in_progress") throw new HttpError(409, "This count is already finished");
  assertBranchAccess(request, doc.branch);

  const uncounted = doc.lines.filter((l) => l.countedQty === null).length;
  if (uncounted) throw new HttpError(400, `${uncounted} item(s) have not been counted yet`);

  // Compare with the CURRENT quantity, not the snapshot, in case stock moved during the count.
  const lines = [];
  for (const line of doc.lines) {
    const current = line.lot ? (await StockLotModel.findById(line.lot).select("quantity").lean())?.quantity ?? 0 : 0;
    const diff = round3(line.countedQty - current);
    if (Math.abs(diff) < 1e-9) continue;
    lines.push({
      product: line.product,
      lot: line.lot,
      lotInfo: line.lotInfo,
      direction: diff > 0 ? "in" : "out",
      quantity: Math.abs(diff),
      note: `Counted ${line.countedQty}, system ${current}`,
    });
  }

  let adjustment = null;
  if (lines.length) {
    const result = await createAdjustment(
      request,
      { warehouse: doc.warehouse, type: "count", reason: "Physical stock count", notes: `From stock count ${doc.number}`, lines },
      { stockCount: doc._id }
    );
    adjustment = result.adjustment;
  }

  doc.status = "submitted";
  doc.adjustment = adjustment?._id || null;
  doc.submittedAt = new Date();
  doc.submittedBy = actor._id;
  doc.submittedByName = actor.name;
  await doc.save();
  return { count: doc, adjustment, differences: lines.length };
}

// ═════════════════════════════ APPROVAL HANDLERS ═════════════════════════════

export function registerInventoryApprovalHandlers() {
  const loadAdjustment = async (approval, session) => {
    const doc = await StockAdjustmentModel.findById(approval.payload?.adjustmentId || approval.entityId).session(session);
    if (!doc) throw new HttpError(404, "The adjustment for this request no longer exists");
    return doc;
  };
  const setAdjustmentStatus = (status) => async ({ approval, session }) => {
    const doc = await loadAdjustment(approval, session);
    doc.status = status;
    await doc.save({ session });
  };

  registerApprovalHandler("inventory.adjustment", {
    async onApproved({ approval, actor, session }) {
      const doc = await loadAdjustment(approval, session);
      const requester = { _id: approval.submittedBy, name: approval.submittedByName };
      await applyAdjustment({ adjustment: doc, actor: requester, approver: actor, session });
    },
    onRejected: setAdjustmentStatus("rejected"),
    onChangesRequested: setAdjustmentStatus("changes_requested"),
    onCancelled: setAdjustmentStatus("cancelled"),
  });

  const loadTransfer = async (approval, session) => {
    const doc = await StockTransferModel.findById(approval.payload?.transferId || approval.entityId).session(session);
    if (!doc) throw new HttpError(404, "The transfer for this request no longer exists");
    return doc;
  };

  registerApprovalHandler("inventory.transfer", {
    async onApproved({ approval, session }) {
      const doc = await loadTransfer(approval, session);
      doc.status = "approved";
      await doc.save({ session });
    },
    async onRejected({ approval, session }) {
      const doc = await loadTransfer(approval, session);
      await releaseTransferReservations(doc, session);
      doc.status = "rejected";
      await doc.save({ session });
    },
    async onChangesRequested({ approval, session }) {
      const doc = await loadTransfer(approval, session);
      doc.status = "changes_requested";
      await doc.save({ session });
    },
    async onCancelled({ approval, session }) {
      const doc = await loadTransfer(approval, session);
      await releaseTransferReservations(doc, session);
      doc.status = "cancelled";
      await doc.save({ session });
    },
  });
}
