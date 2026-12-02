import mongoose from "mongoose";
import StockLotModel from "../models/stockLot.model.js";
import StockMovementModel from "../models/stockMovement.model.js";
import WarehouseModel from "../models/warehouse.model.js";
import ProductModel from "../models/product.model.js";
import { HttpError } from "../utils/http.js";
import { journalForMovement } from "./accountingService.js";

// ─────────────────────────────────────────────────────────────
// The ONLY place where stock quantities change.
// Every change writes a StockMovement (the permanent ledger).
// ─────────────────────────────────────────────────────────────

// Units that cannot be split (you cannot have 2.5 boxes in stock)
export const INTEGER_UNITS = ["piece", "box", "slab", "set", "carton"];

export const IDENTITY_FIELDS = ["batchNumber", "shadeNumber", "calibration", "lotNumber", "bundleNumber", "slabNumber", "location"];
const CONDITIONS = ["good", "damaged", "returned"];

const round3 = (n) => Math.round(Number(n) * 1000) / 1000;
const round2 = (n) => Math.round(Number(n) * 100) / 100;
const refId = (v) => v?._id || v;

/**
 * Plain copy of a lot identity. Mongoose sub-documents cannot be copied
 * with { ...doc } (that copies Mongoose internals, not the fields), so
 * always go through this before spreading.
 */
export function plainLotInfo(info) {
  if (!info) return {};
  return typeof info.toObject === "function" ? info.toObject() : { ...info };
}

/** Tidies a lot identity: trims and upper-cases, so "s3" and " S3 " are the same shade. */
export function normalizeLotInfo(rawInfo = {}) {
  const info = plainLotInfo(rawInfo);
  const out = {};
  for (const field of IDENTITY_FIELDS) out[field] = String(info[field] ?? "").trim().toUpperCase();
  out.condition = CONDITIONS.includes(info.condition) ? info.condition : "good";
  out.manufacturingDate = info.manufacturingDate ? new Date(info.manufacturingDate) : null;
  if (out.manufacturingDate && Number.isNaN(out.manufacturingDate.getTime())) out.manufacturingDate = null;
  for (const dim of ["slabLengthMm", "slabWidthMm", "thicknessMm"]) {
    out[dim] = info[dim] === "" || info[dim] === null || info[dim] === undefined ? null : Number(info[dim]) || null;
  }
  return out;
}

export function pickLotInfo(lot) {
  const info = {};
  for (const field of [...IDENTITY_FIELDS, "condition"]) info[field] = lot?.[field] || (field === "condition" ? "good" : "");
  return info;
}

export function lotKey(productId, warehouseId, info) {
  return [String(productId), String(warehouseId), info.condition, ...IDENTITY_FIELDS.map((f) => info[f])].join("|");
}

/** "Batch B12 · Shade S3 · Rack A-02 · damaged" */
export function lotLabel(info = {}) {
  const parts = [];
  if (info.batchNumber) parts.push(`Batch ${info.batchNumber}`);
  if (info.shadeNumber) parts.push(`Shade ${info.shadeNumber}`);
  if (info.calibration) parts.push(`Cal ${info.calibration}`);
  if (info.lotNumber) parts.push(`Lot ${info.lotNumber}`);
  if (info.bundleNumber) parts.push(`Bundle ${info.bundleNumber}`);
  if (info.slabNumber) parts.push(`Slab ${info.slabNumber}`);
  if (info.location) parts.push(`@ ${info.location}`);
  if (info.condition && info.condition !== "good") parts.push(info.condition);
  return parts.length ? parts.join(" · ") : "No batch";
}

export function unitOf(product) {
  return product?.units?.base || "piece";
}

/** Validates a quantity for a product's stock unit and rounds it. */
export function checkQuantity(product, value, label = "Quantity") {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) throw new HttpError(400, `${label} for ${product.name} must be more than 0`);
  const unit = unitOf(product);
  if (INTEGER_UNITS.includes(unit) && !Number.isInteger(n)) {
    const plural = { piece: "pieces", box: "boxes", slab: "slabs", set: "sets", carton: "cartons" }[unit];
    throw new HttpError(400, `${product.name} is counted in whole ${plural}, so the quantity must be a whole number`);
  }
  return round3(n);
}

/** Cost per stock unit: given value, else the lot's average cost, else the product's purchase price. */
export function resolveUnitCost(product, lot, given) {
  if (given !== undefined && given !== null && given !== "" && Number(given) >= 0) return round2(given);
  if (lot?.unitCost > 0) return lot.unitCost;
  return Number(product?.pricing?.purchasePrice) || 0;
}

/** Checks a rack/bin code against the warehouse's location list (if it has one). */
export function checkLocation(warehouse, code) {
  const value = String(code || "").trim().toUpperCase();
  if (!value) return "";
  const active = (warehouse.locations || []).filter((l) => l.isActive);
  if (active.length && !active.some((l) => l.code === value)) {
    throw new HttpError(400, `Location ${value} does not exist in ${warehouse.name}`);
  }
  return value;
}

/** Finds the lot with exactly this identity, or creates an empty one. */
export async function getOrCreateLot({ product, warehouse, info, session = null }) {
  const clean = normalizeLotInfo(info);
  const key = lotKey(refId(product), refId(warehouse), clean);
  return StockLotModel.findOneAndUpdate(
    { lotKey: key },
    {
      $setOnInsert: {
        product: refId(product),
        warehouse: refId(warehouse),
        branch: refId(warehouse.branch),
        ...clean,
        lotKey: key,
        quantity: 0,
        reserved: 0,
        unitCost: 0,
      },
    },
    { upsert: true, new: true, session }
  );
}

/**
 * Adds (delta > 0) or removes (delta < 0) stock from one lot and records the movement.
 *
 * useReserved: take the quantity out of the lot's reservation (transfer dispatch).
 * Throws 409 if there is not enough available stock.
 */
export async function postMovement({
  lotId, delta, type, unitCost = null, product = null, warehouse = null,
  ref = {}, reason = "", actor = null, approver = null, session = null, useReserved = false,
}) {
  const lot = await StockLotModel.findById(lotId).session(session);
  if (!lot) throw new HttpError(404, "Stock lot not found");

  const prod = product || (await ProductModel.findById(lot.product).select("name units pricing").session(session));
  const wh = warehouse || (await WarehouseModel.findById(lot.warehouse).select("name allowNegativeStock branch").session(session));
  const qty = round3(Math.abs(delta));
  const unit = unitOf(prod);

  let newReserved = lot.reserved;
  if (delta < 0) {
    if (useReserved) {
      if (lot.reserved + 1e-9 < qty) throw new HttpError(409, `Reserved stock for ${prod.name} is lower than expected. Refresh and try again.`);
      newReserved = round3(lot.reserved - qty);
    }
    const available = useReserved ? lot.quantity : lot.quantity - lot.reserved;
    if (available + 1e-9 < qty && !wh?.allowNegativeStock) {
      throw new HttpError(
        409,
        `Not enough stock of ${prod.name} (${lotLabel(lot)}) in ${wh?.name || "the warehouse"}: ${round3(Math.max(available, 0))} ${unit} available, ${qty} needed`
      );
    }
  }

  const newQty = round3(lot.quantity + delta);

  // Weighted average cost: incoming stock blends its cost into the lot's cost.
  const inCost = delta > 0 ? resolveUnitCost(prod, lot, unitCost) : lot.unitCost;
  let newCost = lot.unitCost;
  if (delta > 0) {
    const existing = Math.max(lot.quantity, 0);
    newCost = existing + qty > 0 ? round2((existing * lot.unitCost + qty * inCost) / (existing + qty)) : inCost;
  }

  // Only saves if nobody changed the lot since we read it.
  const result = await StockLotModel.updateOne(
    { _id: lot._id, quantity: lot.quantity, reserved: lot.reserved },
    { $set: { quantity: newQty, reserved: newReserved, unitCost: newCost, lastMovementAt: new Date() } },
    { session }
  );
  if (result.matchedCount !== 1) throw new HttpError(409, "Stock changed while saving. Please try again.");

  const movementCost = delta > 0 ? inCost : lot.unitCost || resolveUnitCost(prod, lot);
  const [movement] = await StockMovementModel.create(
    [{
      product: lot.product,
      warehouse: lot.warehouse,
      branch: lot.branch,
      lot: lot._id,
      lotInfo: pickLotInfo(lot),
      type,
      quantity: round3(delta),
      balanceAfter: newQty,
      unit,
      unitCost: movementCost,
      value: round2(delta * movementCost),
      referenceType: ref.type || "",
      referenceId: ref.id || null,
      referenceNumber: ref.number || "",
      reason,
      by: actor?._id || null,
      byName: actor?.name || "",
      approvedBy: approver?._id || null,
      approvedByName: approver?.name || "",
    }],
    { session }
  );

  // Phase 7: stock value change goes into the books (cost of sales, GRN, adjustments...)
  await journalForMovement(movement, { session });

  return { lot, movement, unitCost: movementCost, quantityAfter: newQty };
}

/** Holds stock for a transfer/order. Fails if not enough is available. */
export async function reserveStock({ lotId, quantity, product, warehouse, session = null }) {
  const qty = round3(quantity);
  const lot = await StockLotModel.findOneAndUpdate(
    { _id: lotId, $expr: { $gte: [{ $subtract: ["$quantity", "$reserved"] }, qty - 1e-9] } },
    { $inc: { reserved: qty } },
    { new: true, session }
  );
  if (!lot) {
    const current = await StockLotModel.findById(lotId).session(session);
    const available = current ? round3(current.quantity - current.reserved) : 0;
    throw new HttpError(
      409,
      `Not enough stock of ${product?.name || "this product"} (${lotLabel(current || {})}) in ${warehouse?.name || "the warehouse"}: ${Math.max(available, 0)} available, ${qty} needed`
    );
  }
  return lot;
}

/** Releases a reservation (never below zero). */
export async function releaseStock({ lotId, quantity, session = null }) {
  await StockLotModel.updateOne(
    { _id: lotId },
    [{ $set: { reserved: { $max: [0, { $round: [{ $subtract: ["$reserved", round3(quantity)] }, 3] }] } } }],
    { session }
  );
}

/** Available good stock per product: { productId: quantity } */
export async function availableByProduct(productIds) {
  const rows = await StockLotModel.aggregate([
    { $match: { product: { $in: productIds.map((id) => new mongoose.Types.ObjectId(String(id))) }, condition: "good" } },
    { $group: { _id: "$product", available: { $sum: { $subtract: ["$quantity", "$reserved"] } } } },
  ]);
  return Object.fromEntries(rows.map((r) => [String(r._id), round3(r.available)]));
}

export { round2, round3 };
