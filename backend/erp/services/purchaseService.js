import mongoose from "mongoose";
import SupplierModel from "../models/supplier.model.js";
import SupplierLedgerModel from "../models/supplierLedger.model.js";
import ProductModel from "../models/product.model.js";
import BranchModel from "../models/branch.model.js";
import WarehouseModel from "../models/warehouse.model.js";
import StockLotModel from "../models/stockLot.model.js";
import ApprovalRequestModel from "../models/approvalRequest.model.js";
import {
  PurchaseRequisitionModel, SupplierQuotationModel, PurchaseOrderModel, GoodsReceiptModel,
  PurchaseInvoiceModel, SupplierPaymentModel, PurchaseReturnModel,
} from "../models/purchase.models.js";
import {
  checkQuantity, getOrCreateLot, postMovement, normalizeLotInfo, pickLotInfo, unitOf, checkLocation,
  lotLabel, round2, round3, INTEGER_UNITS,
} from "./stockService.js";
import { loadWarehouse } from "./inventoryService.js";
import { checkApproval, submitApproval, resubmitApproval, cancelApproval, registerApprovalHandler } from "./approvalEngine.js";
import { withTransaction } from "../utils/transaction.js";
import { nextDocNumber } from "../utils/sequence.js";
import { HttpError } from "../utils/http.js";
import { assertBranchAccess } from "../utils/branchScope.js";
import { formatInr } from "../utils/money.js";
import { journalForSupplierEntry } from "./accountingService.js";

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));
const num = (v, fallback = 0) => (v === "" || v === null || v === undefined || Number.isNaN(Number(v)) ? fallback : Number(v));
const text = (v) => String(v ?? "").trim();
const DAY = 24 * 60 * 60 * 1000;

function parseDate(value, label, fallback = null) {
  if (!value) return fallback;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new HttpError(400, `${label} is not a valid date`);
  return d;
}

// ═════════════════════════════ MONEY MATHS ═════════════════════════════

/** One line: quantity × price − discount = taxable; + GST = line total */
export function computeLine({ quantity, unitPrice, discountPercent = 0, taxRate = 0 }) {
  const gross = round2(quantity * unitPrice);
  const discount = round2((gross * discountPercent) / 100);
  const taxable = round2(gross - discount);
  const taxAmount = round2((taxable * taxRate) / 100);
  return { gross, discount, taxable, taxAmount, lineTotal: round2(taxable + taxAmount) };
}

export function cleanCharges(charges = {}) {
  const out = {};
  for (const key of ["freight", "loading", "unloading", "other"]) {
    const value = num(charges?.[key]);
    if (value < 0) throw new HttpError(400, `${key} charge cannot be negative`);
    out[key] = round2(value);
  }
  return out;
}

/** Document totals. Same state = CGST + SGST (half each), different state = IGST. */
export function computeTotals(lines, charges = {}, taxType = "intra") {
  let gross = 0;
  let discount = 0;
  let taxable = 0;
  let tax = 0;
  for (const line of lines) {
    const c = computeLine(line);
    gross += c.gross;
    discount += c.discount;
    taxable += c.taxable;
    tax += c.taxAmount;
  }
  tax = round2(tax);
  const chargesTotal = round2(Object.values(cleanCharges(charges)).reduce((s, v) => s + v, 0));
  const half = round2(tax / 2);
  return {
    gross: round2(gross),
    discount: round2(discount),
    taxable: round2(taxable),
    cgst: taxType === "intra" ? half : 0,
    sgst: taxType === "intra" ? round2(tax - half) : 0,
    igst: taxType === "inter" ? tax : 0,
    tax,
    charges: chargesTotal,
    grandTotal: round2(taxable + tax + chargesTotal),
  };
}

const normState = (s) => text(s).toLowerCase().replace(/\s+/g, " ");

/** "inter" (IGST) when the supplier's state differs from the branch's state */
export function taxTypeFor(supplier, branch) {
  const a = normState(supplier?.address?.state);
  const b = normState(branch?.address?.state);
  return a && b && a !== b ? "inter" : "intra";
}

// ═════════════════════════════ LOADERS ═════════════════════════════

export async function loadSupplier(id, { activeOnly = true, session = null } = {}) {
  if (!isId(id)) throw new HttpError(400, "Choose a supplier");
  const supplier = await SupplierModel.findById(id).session(session);
  if (!supplier) throw new HttpError(404, "Supplier not found");
  if (activeOnly && supplier.status !== "active") throw new HttpError(400, `${supplier.name} is inactive`);
  return supplier;
}

async function loadPurchasableProduct(id) {
  if (!isId(id)) throw new HttpError(400, "Choose a product for every line");
  const product = await ProductModel.findOne({ _id: id, deletedAt: null }).select("name sku units pricing status");
  if (!product || !["active", "inactive"].includes(product.status)) {
    throw new HttpError(400, "Only approved products can be purchased");
  }
  return product;
}

async function loadPo(id, session = null) {
  if (!isId(id)) throw new HttpError(400, "Invalid purchase order");
  const po = await PurchaseOrderModel.findById(id).session(session);
  if (!po) throw new HttpError(404, "Purchase order not found");
  return po;
}

const netUnitPrice = (line) => round2(line.unitPrice * (1 - (line.discountPercent || 0) / 100));

function wholeCheck(unit, qty, name) {
  if (INTEGER_UNITS.includes(unit) && !Number.isInteger(qty)) {
    throw new HttpError(400, `${name}: quantity must be a whole number`);
  }
}

// ═════════════════════════════ SUPPLIER LEDGER ═════════════════════════════

export async function postLedger({ supplier, type, credit = 0, debit = 0, ref = {}, narration = "", actor = null, date = new Date(), session = null }) {
  const [entry] = await SupplierLedgerModel.create(
    [{
      supplier: supplier?._id || supplier,
      date,
      type,
      credit: round2(credit),
      debit: round2(debit),
      referenceType: ref.type || "",
      referenceId: ref.id || null,
      referenceNumber: ref.number || "",
      narration,
      by: actor?._id || null,
      byName: actor?.name || "",
    }],
    { session }
  );
  // Phase 7: the same event goes into the books (double entry)
  await journalForSupplierEntry(entry.toObject(), { actor, session });
}

/** Amount owed per supplier: Map(id -> { billed, paid, balance }) */
export async function supplierBalances(supplierIds = null) {
  const match = supplierIds ? { supplier: { $in: supplierIds.map((id) => new mongoose.Types.ObjectId(String(id))) } } : {};
  const rows = await SupplierLedgerModel.aggregate([
    { $match: match },
    {
      $group: {
        _id: "$supplier",
        credit: { $sum: "$credit" },
        debit: { $sum: "$debit" },
        billed: { $sum: { $cond: [{ $eq: ["$type", "bill"] }, "$credit", 0] } },
        paid: { $sum: { $cond: [{ $eq: ["$type", "payment"] }, "$debit", 0] } },
      },
    },
  ]);
  return new Map(rows.map((r) => [String(r._id), { billed: round2(r.billed), paid: round2(r.paid), balance: round2(r.credit - r.debit) }]));
}

/** Statement with a running balance between two dates */
export async function supplierStatement(supplierId, { from = null, to = null } = {}) {
  const supplier = new mongoose.Types.ObjectId(String(supplierId));
  let opening = 0;
  if (from) {
    const [row] = await SupplierLedgerModel.aggregate([
      { $match: { supplier, date: { $lt: from } } },
      { $group: { _id: null, credit: { $sum: "$credit" }, debit: { $sum: "$debit" } } },
    ]);
    opening = round2((row?.credit || 0) - (row?.debit || 0));
  }
  const filter = { supplier };
  if (from || to) filter.date = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
  const entries = await SupplierLedgerModel.find(filter).sort({ date: 1, _id: 1 }).lean();

  let balance = opening;
  const rows = entries.map((e) => {
    balance = round2(balance + e.credit - e.debit);
    return { ...e, balance };
  });
  return { opening, entries: rows, closing: balance };
}

// ═════════════════════════════ PURCHASE REQUISITIONS ═════════════════════════════

async function buildRequisitionLines(rawLines) {
  if (!Array.isArray(rawLines) || rawLines.length === 0) throw new HttpError(400, "Add at least one product");
  const seen = new Set();
  const lines = [];
  for (const raw of rawLines) {
    const product = await loadPurchasableProduct(raw.product);
    if (seen.has(String(product._id))) throw new HttpError(400, `${product.name} is listed twice`);
    seen.add(String(product._id));
    const estimatedPrice = num(raw.estimatedPrice, product.pricing?.purchasePrice || 0);
    if (estimatedPrice < 0) throw new HttpError(400, "Estimated price cannot be negative");
    lines.push({
      product: product._id, productName: product.name, sku: product.sku, unit: unitOf(product),
      quantity: checkQuantity(product, raw.quantity), estimatedPrice: round2(estimatedPrice), note: text(raw.note),
    });
  }
  return lines;
}

function describeRequisition(doc, warehouseName) {
  const out = {
    "Deliver to": warehouseName,
    "Required by": doc.requiredBy ? doc.requiredBy.toISOString().slice(0, 10) : "Not set",
    Priority: doc.priority,
  };
  doc.lines.forEach((l, i) => {
    out[`${i + 1}. ${l.productName} (${l.sku})`] = `${l.quantity} ${l.unit} × est. ${formatInr(l.estimatedPrice)}`;
  });
  out["Estimated total"] = formatInr(doc.estimatedTotal);
  return out;
}

export async function createRequisition(request, body) {
  const actor = request.erpUser;
  const warehouse = await loadWarehouse(request, body.warehouse);
  const lines = await buildRequisitionLines(body.lines);
  const estimatedTotal = round2(lines.reduce((s, l) => s + l.quantity * l.estimatedPrice, 0));
  const preferredSupplier = isId(body.preferredSupplier) ? (await loadSupplier(body.preferredSupplier))._id : null;
  const check = await checkApproval("purchase.request", actor);

  return withTransaction(async (session) => {
    const [doc] = await PurchaseRequisitionModel.create(
      [{
        number: await nextDocNumber("PR", session),
        branch: warehouse.branch._id, warehouse: warehouse._id,
        requiredBy: parseDate(body.requiredBy, "Required by"),
        priority: ["low", "normal", "urgent"].includes(body.priority) ? body.priority : "normal",
        reason: text(body.reason), notes: text(body.notes), preferredSupplier,
        lines, estimatedTotal,
        status: check.needed ? "pending_approval" : "approved",
        createdBy: actor._id, createdByName: actor.name,
      }],
      { session }
    );
    if (check.needed) {
      const approval = await submitApproval({
        request, rule: check.rule, type: "purchase.request", entityType: "PurchaseRequisition", entityId: doc._id,
        title: `Purchase request · ${warehouse.name}`,
        summary: `${doc.number} · ${lines.length} product(s) · est. ${formatInr(estimatedTotal)}${doc.priority === "urgent" ? " · URGENT" : ""}`,
        proposedValue: describeRequisition(doc, warehouse.name), payload: { requisitionId: doc._id },
        amount: estimatedTotal, reason: doc.reason, branch: warehouse.branch._id, session,
      });
      doc.approval = approval._id;
      await doc.save({ session });
    }
    return doc;
  });
}

export async function resubmitRequisition(request, id, body) {
  const actor = request.erpUser;
  const doc = await PurchaseRequisitionModel.findById(id);
  if (!doc) throw new HttpError(404, "Purchase request not found");
  if (doc.status !== "changes_requested") throw new HttpError(409, "Only requests sent back for changes can be edited");
  if (String(doc.createdBy) !== String(actor._id) && !actor.isSuperAdmin) throw new HttpError(403, "Only the person who raised it can edit it");
  const warehouse = await loadWarehouse(request, doc.warehouse);
  const lines = await buildRequisitionLines(body.lines);
  const check = await checkApproval("purchase.request", actor);

  return withTransaction(async (session) => {
    const fresh = await PurchaseRequisitionModel.findById(id).session(session);
    fresh.lines = lines;
    fresh.estimatedTotal = round2(lines.reduce((s, l) => s + l.quantity * l.estimatedPrice, 0));
    if (body.requiredBy !== undefined) fresh.requiredBy = parseDate(body.requiredBy, "Required by");
    if (body.priority) fresh.priority = body.priority;
    if (body.reason !== undefined) fresh.reason = text(body.reason);
    fresh.status = "pending_approval";
    await resubmitApproval({
      request, approvalId: fresh.approval, rule: check.rule,
      summary: `${fresh.number} · ${lines.length} product(s) · est. ${formatInr(fresh.estimatedTotal)}`,
      previousValue: null, proposedValue: describeRequisition(fresh, warehouse.name),
      payload: { requisitionId: fresh._id }, comment: text(body.comment), session,
    });
    await ApprovalRequestModel.updateOne({ _id: fresh.approval }, { $set: { amount: fresh.estimatedTotal } }, { session });
    await fresh.save({ session });
    return fresh;
  });
}

export async function cancelRequisition(request, id, reason = "") {
  const actor = request.erpUser;
  const doc = await PurchaseRequisitionModel.findById(id);
  if (!doc) throw new HttpError(404, "Purchase request not found");
  assertBranchAccess(request, doc.branch);
  if (["pending_approval", "changes_requested"].includes(doc.status) && doc.approval) {
    await cancelApproval(request, doc.approval, reason);
    return PurchaseRequisitionModel.findById(id);
  }
  if (doc.status !== "approved") throw new HttpError(409, "This request can no longer be cancelled");
  if (String(doc.createdBy) !== String(actor._id) && !actor.isSuperAdmin) throw new HttpError(403, "Only the person who raised it can cancel it");
  doc.status = "cancelled";
  await doc.save();
  return doc;
}

async function refreshRequisition(requisitionId, session) {
  if (!requisitionId) return;
  const req = await PurchaseRequisitionModel.findById(requisitionId).session(session);
  if (!req || !["approved", "ordered"].includes(req.status)) return;
  const activePo = await PurchaseOrderModel.exists({ requisition: req._id, status: { $nin: ["rejected", "cancelled"] } }).session(session);
  const next = activePo ? "ordered" : "approved";
  if (req.status !== next) {
    req.status = next;
    await req.save({ session });
  }
}

// ═════════════════════════════ QUOTATIONS ═════════════════════════════

async function buildPricedLines(rawLines, { withLeadTime = false } = {}) {
  if (!Array.isArray(rawLines) || rawLines.length === 0) throw new HttpError(400, "Add at least one product");
  const seen = new Set();
  const lines = [];
  for (const raw of rawLines) {
    const product = await loadPurchasableProduct(raw.product);
    if (seen.has(String(product._id))) throw new HttpError(400, `${product.name} is listed twice. Use one line per product.`);
    seen.add(String(product._id));
    const quantity = checkQuantity(product, raw.quantity);
    const unitPrice = num(raw.unitPrice, NaN);
    if (!(unitPrice >= 0)) throw new HttpError(400, `Enter a price for ${product.name}`);
    const discountPercent = num(raw.discountPercent);
    if (discountPercent < 0 || discountPercent > 100) throw new HttpError(400, `Discount for ${product.name} must be 0-100%`);
    const taxRate = num(raw.taxRate, product.pricing?.taxRate ?? 18);
    if (taxRate < 0 || taxRate > 100) throw new HttpError(400, `GST rate for ${product.name} must be 0-100%`);
    const c = computeLine({ quantity, unitPrice, discountPercent, taxRate });
    const line = {
      product: product._id, productName: product.name, sku: product.sku, unit: unitOf(product),
      quantity, unitPrice: round2(unitPrice), discountPercent, taxRate,
      taxable: c.taxable, taxAmount: c.taxAmount, lineTotal: c.lineTotal,
    };
    if (withLeadTime) line.leadTimeDays = raw.leadTimeDays === "" || raw.leadTimeDays == null ? null : Math.max(0, num(raw.leadTimeDays));
    lines.push(line);
  }
  return lines;
}

export async function createQuotation(request, body) {
  const supplier = await loadSupplier(body.supplier);
  let requisition = null;
  if (isId(body.requisition)) {
    requisition = await PurchaseRequisitionModel.findById(body.requisition);
    if (!requisition) throw new HttpError(404, "Purchase request not found");
    assertBranchAccess(request, requisition.branch);
    if (!["approved", "ordered"].includes(requisition.status)) throw new HttpError(400, "Quotations can only be added to approved purchase requests");
  }
  const lines = await buildPricedLines(body.lines, { withLeadTime: true });
  const freight = round2(Math.max(0, num(body.freight)));
  const total = round2(lines.reduce((s, l) => s + l.lineTotal, 0) + freight);

  return withTransaction(async (session) => {
    const [doc] = await SupplierQuotationModel.create(
      [{
        number: await nextDocNumber("QTN", session),
        requisition: requisition?._id || null, supplier: supplier._id, supplierName: supplier.name,
        supplierRef: text(body.supplierRef),
        quotationDate: parseDate(body.quotationDate, "Quotation date", new Date()),
        validUntil: parseDate(body.validUntil, "Valid until"),
        lines, freight, total, notes: text(body.notes), createdBy: request.erpUser._id,
      }],
      { session }
    );
    return doc;
  });
}

/** Side-by-side comparison of all quotations for a purchase request */
export async function compareQuotations(requisition) {
  const quotations = await SupplierQuotationModel.find({ requisition: requisition._id, status: { $ne: "rejected" } })
    .populate("supplier", "name rating paymentTermsDays")
    .sort({ total: 1 })
    .lean();

  const rows = requisition.lines.map((reqLine) => {
    const offers = quotations.map((q) => {
      const line = q.lines.find((l) => String(l.product) === String(reqLine.product));
      if (!line) return { quotation: q._id, available: false };
      const c = computeLine({ quantity: reqLine.quantity, unitPrice: line.unitPrice, discountPercent: line.discountPercent, taxRate: line.taxRate });
      return {
        quotation: q._id, available: true,
        unitPrice: line.unitPrice, discountPercent: line.discountPercent, taxRate: line.taxRate,
        netUnitPrice: netUnitPrice(line), lineTotal: c.lineTotal, leadTimeDays: line.leadTimeDays,
      };
    });
    const cheapest = offers.filter((o) => o.available).sort((a, b) => a.netUnitPrice - b.netUnitPrice)[0];
    return {
      product: reqLine.product, productName: reqLine.productName, sku: reqLine.sku, unit: reqLine.unit, quantity: reqLine.quantity,
      offers: offers.map((o) => ({ ...o, lowest: Boolean(cheapest && o.available && o.netUnitPrice === cheapest.netUnitPrice) })),
    };
  });

  const columns = quotations.map((q) => {
    const covered = rows.filter((r) => r.offers.find((o) => String(o.quotation) === String(q._id))?.available);
    const total = round2(covered.reduce((s, r) => s + r.offers.find((o) => String(o.quotation) === String(q._id)).lineTotal, 0) + (q.freight || 0));
    return {
      _id: q._id, number: q.number, supplier: q.supplier, supplierRef: q.supplierRef, validUntil: q.validUntil,
      status: q.status, freight: q.freight, total, covers: covered.length, of: rows.length,
      expired: Boolean(q.validUntil && new Date(q.validUntil) < new Date()),
    };
  });
  const complete = columns.filter((c) => c.covers === c.of && !c.expired);
  const best = complete.sort((a, b) => a.total - b.total)[0];

  return { rows, columns: columns.map((c) => ({ ...c, best: Boolean(best && String(best._id) === String(c._id)) })) };
}

// ═════════════════════════════ PURCHASE ORDERS ═════════════════════════════

function describePo(po, supplier, warehouseName, creditWarning) {
  const out = {
    Supplier: supplier.name,
    "Deliver to": warehouseName,
    "Expected by": po.expectedDate ? po.expectedDate.toISOString().slice(0, 10) : "Not set",
    GST: po.taxType === "inter" ? "IGST (other state)" : "CGST + SGST (same state)",
  };
  po.lines.forEach((l, i) => {
    out[`${i + 1}. ${l.productName} (${l.sku})`] =
      `${l.quantity} ${l.unit} × ${formatInr(l.unitPrice)}${l.discountPercent ? ` −${l.discountPercent}%` : ""} + GST ${l.taxRate}% = ${formatInr(l.lineTotal)}`;
  });
  if (po.totals.charges) out["Freight & charges"] = formatInr(po.totals.charges);
  out["Grand total"] = formatInr(po.totals.grandTotal);
  if (creditWarning) out["⚠ Credit limit"] = creditWarning;
  return out;
}

async function creditWarningFor(supplier, amount) {
  if (!(supplier.creditLimit > 0)) return "";
  const balance = (await supplierBalances([supplier._id])).get(String(supplier._id))?.balance || 0;
  return balance + amount > supplier.creditLimit
    ? `Owed ${formatInr(balance)} + this order ${formatInr(amount)} exceeds the limit of ${formatInr(supplier.creditLimit)}`
    : "";
}

async function poContext(request, body) {
  const supplier = await loadSupplier(body.supplier);
  const warehouse = await loadWarehouse(request, body.warehouse);
  const branch = await BranchModel.findById(warehouse.branch._id);
  return { supplier, warehouse, branch, taxType: taxTypeFor(supplier, branch) };
}

export async function createPurchaseOrder(request, body) {
  const actor = request.erpUser;
  const { supplier, warehouse, branch, taxType } = await poContext(request, body);

  let requisition = null;
  if (isId(body.requisition)) {
    requisition = await PurchaseRequisitionModel.findById(body.requisition);
    if (!requisition) throw new HttpError(404, "Purchase request not found");
    if (!["approved", "ordered"].includes(requisition.status)) throw new HttpError(400, "The purchase request must be approved first");
    if (String(requisition.branch) !== String(branch._id)) throw new HttpError(400, "Deliver to a warehouse of the same branch as the request");
  }
  let quotation = null;
  if (isId(body.quotation)) {
    quotation = await SupplierQuotationModel.findById(body.quotation);
    if (!quotation || String(quotation.supplier) !== String(supplier._id)) throw new HttpError(400, "That quotation is not from this supplier");
  }

  const lines = await buildPricedLines(body.lines);
  const charges = cleanCharges(body.charges);
  const totals = computeTotals(lines, charges, taxType);
  const creditWarning = await creditWarningFor(supplier, totals.grandTotal);
  const check = await checkApproval("purchase.order", actor);

  const po = await withTransaction(async (session) => {
    const [doc] = await PurchaseOrderModel.create(
      [{
        number: await nextDocNumber("PO", session),
        supplier: supplier._id, supplierName: supplier.name, branch: branch._id, warehouse: warehouse._id,
        requisition: requisition?._id || null, quotation: quotation?._id || null,
        orderDate: parseDate(body.orderDate, "Order date", new Date()),
        expectedDate: parseDate(body.expectedDate, "Expected date"),
        taxType, lines, charges, totals,
        paymentTermsDays: num(body.paymentTermsDays, supplier.paymentTermsDays ?? 30),
        notes: text(body.notes), terms: text(body.terms),
        status: check.needed ? "pending_approval" : "approved",
        approvedAt: check.needed ? null : new Date(),
        createdBy: actor._id, createdByName: actor.name,
      }],
      { session }
    );
    if (quotation) await SupplierQuotationModel.updateOne({ _id: quotation._id }, { $set: { status: "selected" } }, { session });
    if (check.needed) {
      const approval = await submitApproval({
        request, rule: check.rule, type: "purchase.order", entityType: "PurchaseOrder", entityId: doc._id,
        title: `Purchase order · ${supplier.name}`,
        summary: `${doc.number} · ${lines.length} line(s) · ${formatInr(totals.grandTotal)}${creditWarning ? " · over credit limit" : ""}`,
        proposedValue: describePo(doc, supplier, warehouse.name, creditWarning), payload: { poId: doc._id },
        amount: totals.grandTotal, reason: text(body.reason), branch: branch._id, session,
      });
      doc.approval = approval._id;
      await doc.save({ session });
    }
    await refreshRequisition(requisition?._id, session);
    return doc;
  });

  return { po, creditWarning, needsApproval: check.needed };
}

export async function resubmitPurchaseOrder(request, id, body) {
  const actor = request.erpUser;
  const existing = await loadPo(id);
  if (existing.status !== "changes_requested") throw new HttpError(409, "Only orders sent back for changes can be edited");
  if (String(existing.createdBy) !== String(actor._id) && !actor.isSuperAdmin) throw new HttpError(403, "Only the person who created it can edit it");
  const { supplier, warehouse, taxType } = await poContext(request, { supplier: existing.supplier, warehouse: existing.warehouse });
  const lines = await buildPricedLines(body.lines);
  const charges = cleanCharges(body.charges ?? existing.charges);
  const totals = computeTotals(lines, charges, taxType);
  const creditWarning = await creditWarningFor(supplier, totals.grandTotal);
  const check = await checkApproval("purchase.order", actor);

  return withTransaction(async (session) => {
    const po = await PurchaseOrderModel.findById(id).session(session);
    po.lines = lines;
    po.charges = charges;
    po.totals = totals;
    if (body.expectedDate !== undefined) po.expectedDate = parseDate(body.expectedDate, "Expected date");
    if (body.notes !== undefined) po.notes = text(body.notes);
    if (body.terms !== undefined) po.terms = text(body.terms);
    po.status = "pending_approval";
    await resubmitApproval({
      request, approvalId: po.approval, rule: check.rule,
      summary: `${po.number} · ${lines.length} line(s) · ${formatInr(totals.grandTotal)}`,
      previousValue: null, proposedValue: describePo(po, supplier, warehouse.name, creditWarning),
      payload: { poId: po._id }, comment: text(body.comment), session,
    });
    await ApprovalRequestModel.updateOne({ _id: po.approval }, { $set: { amount: totals.grandTotal } }, { session });
    await po.save({ session });
    return po;
  });
}

const hasReceipts = (po) => po.lines.some((l) => l.receivedQty > 0 || l.rejectedQty > 0);

export async function cancelPurchaseOrder(request, id, reason = "") {
  const actor = request.erpUser;
  const po = await loadPo(id);
  assertBranchAccess(request, po.branch);
  if (["pending_approval", "changes_requested"].includes(po.status) && po.approval) {
    await cancelApproval(request, po.approval, reason);
    return loadPo(id);
  }
  if (po.status !== "approved") throw new HttpError(409, po.status === "partially_received" ? "Goods were already received. Close the order instead." : "This order can no longer be cancelled");
  if (hasReceipts(po)) throw new HttpError(409, "Goods were already received. Close the order instead.");
  if (String(po.createdBy) !== String(actor._id) && !actor.isSuperAdmin && !request.erpPermissions.has("purchases.edit")) {
    throw new HttpError(403, "You cannot cancel this order");
  }
  return withTransaction(async (session) => {
    const fresh = await PurchaseOrderModel.findById(id).session(session);
    if (hasReceipts(fresh)) throw new HttpError(409, "Goods were just received. Close the order instead.");
    fresh.status = "cancelled";
    fresh.closedReason = text(reason);
    await fresh.save({ session });
    await refreshRequisition(fresh.requisition, session);
    return fresh;
  });
}

/** Stop waiting for the rest of a partly received order. */
export async function closePurchaseOrder(request, id, reason = "") {
  const po = await loadPo(id);
  assertBranchAccess(request, po.branch);
  if (po.status !== "partially_received") {
    throw new HttpError(409, po.status === "approved" ? "Nothing has been received yet. Cancel the order instead." : "Only partly received orders can be closed");
  }
  po.status = "closed";
  po.closedReason = text(reason) || "Remaining quantity will not be delivered";
  await po.save();
  return po;
}

// ═════════════════════════════ GOODS RECEIPT (GRN) ═════════════════════════════

/**
 * body: { lines: [{ poLine, receivedQty, rejectedQty, rejectionReason, lotInfo }],
 *         charges, supplierInvoiceNumber, challanNumber, vehicleNumber, inspectedBy, notes, receivedAt }
 */
export async function receiveGoods(request, poId, body) {
  const actor = request.erpUser;
  const po = await loadPo(poId);
  if (!["approved", "partially_received"].includes(po.status)) {
    throw new HttpError(409, po.status === "pending_approval" ? "This order is waiting for approval" : `Goods cannot be received on a ${po.status.replace("_", " ")} order`);
  }
  assertBranchAccess(request, po.branch, "Only staff of the ordering branch can receive these goods");
  const warehouse = await loadWarehouse(request, po.warehouse);

  const inputs = (body.lines || []).filter((l) => num(l.receivedQty) > 0);
  if (!inputs.length) throw new HttpError(400, "Enter the quantity received for at least one product");

  const seen = new Set();
  const planned = [];
  for (const input of inputs) {
    const line = po.lines.id(input.poLine);
    if (!line) throw new HttpError(400, "A line does not belong to this order");
    if (seen.has(String(line._id))) throw new HttpError(400, `${line.productName} is entered twice`);
    seen.add(String(line._id));

    const received = round3(num(input.receivedQty));
    const rejected = round3(num(input.rejectedQty));
    wholeCheck(line.unit, received, line.productName);
    wholeCheck(line.unit, rejected, line.productName);
    if (rejected < 0 || rejected > received) throw new HttpError(400, `${line.productName}: rejected cannot be more than received`);
    const accepted = round3(received - rejected);
    const remaining = round3(line.quantity - line.receivedQty);
    if (accepted > remaining + 1e-9) {
      throw new HttpError(400, `${line.productName}: only ${remaining} ${line.unit} are still pending on ${po.number}, you accepted ${accepted}`);
    }
    if (rejected > 0 && !text(input.rejectionReason)) throw new HttpError(400, `${line.productName}: give a reason for the rejected quantity`);

    const lotInfo = normalizeLotInfo({ ...(input.lotInfo || {}), condition: "good" });
    lotInfo.location = checkLocation(warehouse, lotInfo.location);
    planned.push({ line, received, rejected, accepted, rejectionReason: text(input.rejectionReason), lotInfo, netUnit: netUnitPrice(line) });
  }

  // Landed cost: spread the actual charges over accepted goods by value.
  const charges = cleanCharges(body.charges);
  const chargesTotal = round2(Object.values(charges).reduce((s, v) => s + v, 0));
  const acceptedValue = planned.reduce((s, p) => s + p.accepted * p.netUnit, 0);
  if (chargesTotal > 0 && !(acceptedValue > 0)) throw new HttpError(400, "Charges can only be added when some goods are accepted");
  const factor = acceptedValue > 0 ? 1 + chargesTotal / acceptedValue : 1;

  const grnId = new mongoose.Types.ObjectId();

  return withTransaction(async (session) => {
    const fresh = await PurchaseOrderModel.findById(po._id).session(session);
    if (!["approved", "partially_received"].includes(fresh.status)) throw new HttpError(409, "This order was just closed or cancelled");
    const number = await nextDocNumber("GRN", session);
    const ref = { type: "GoodsReceipt", id: grnId, number };
    const grnLines = [];

    for (const p of planned) {
      const line = fresh.lines.id(p.line._id);
      if (p.accepted > round3(line.quantity - line.receivedQty) + 1e-9) throw new HttpError(409, `${line.productName} was just received by someone else. Refresh.`);
      const landedUnitCost = round2(p.netUnit * factor);
      let lotId = null;

      if (p.accepted > 0) {
        const product = await ProductModel.findById(line.product).select("name units pricing").session(session);
        const lot = await getOrCreateLot({ product, warehouse, info: p.lotInfo, session });
        await postMovement({
          lotId: lot._id, delta: p.accepted, type: "purchase_in", unitCost: landedUnitCost, product, warehouse,
          ref, reason: `Received on ${fresh.number} from ${fresh.supplierName}`, actor, session,
        });
        lotId = lot._id;
      }

      line.receivedQty = round3(line.receivedQty + p.accepted);
      line.rejectedQty = round3(line.rejectedQty + p.rejected);
      grnLines.push({
        poLine: line._id, product: line.product, productName: line.productName, sku: line.sku, unit: line.unit,
        receivedQty: p.received, acceptedQty: p.accepted, rejectedQty: p.rejected, rejectionReason: p.rejectionReason,
        lotInfo: p.lotInfo, unitPrice: p.netUnit, landedUnitCost, lot: lotId,
      });
    }

    fresh.status = fresh.lines.every((l) => l.receivedQty >= l.quantity - 1e-9) ? "received" : "partially_received";
    await fresh.save({ session });

    // Keep the supplier's product catalog up to date (last price and lead time)
    const supplier = await SupplierModel.findById(fresh.supplier).session(session);
    const leadTimeDays = Math.max(0, Math.round((Date.now() - new Date(fresh.orderDate).getTime()) / DAY));
    for (const g of grnLines) {
      const item = supplier.catalog.find((c) => String(c.product) === String(g.product));
      if (item) Object.assign(item, { lastPrice: g.unitPrice, lastPurchasedAt: new Date(), leadTimeDays });
      else supplier.catalog.push({ product: g.product, lastPrice: g.unitPrice, lastPurchasedAt: new Date(), leadTimeDays });
    }
    await supplier.save({ session });

    const [grn] = await GoodsReceiptModel.create(
      [{
        _id: grnId, number, purchaseOrder: fresh._id, poNumber: fresh.number, supplier: fresh.supplier,
        branch: fresh.branch, warehouse: fresh.warehouse,
        receivedAt: parseDate(body.receivedAt, "Received date", new Date()),
        supplierInvoiceNumber: text(body.supplierInvoiceNumber), challanNumber: text(body.challanNumber),
        vehicleNumber: text(body.vehicleNumber).toUpperCase(), inspectedBy: text(body.inspectedBy),
        charges, chargesTotal, lines: grnLines,
        totalValue: round2(grnLines.reduce((s, l) => s + l.acceptedQty * l.landedUnitCost, 0)),
        notes: text(body.notes), createdBy: actor._id, createdByName: actor.name,
      }],
      { session }
    );
    return { grn, po: fresh };
  });
}

// ═════════════════════════════ SUPPLIER BILLS ═════════════════════════════

export async function createInvoice(request, poId, body) {
  const actor = request.erpUser;
  const po = await loadPo(poId);
  if (!["approved", "partially_received", "received", "closed"].includes(po.status)) throw new HttpError(409, "Bills can only be recorded for approved orders");
  assertBranchAccess(request, po.branch);

  const supplierInvoiceNumber = text(body.supplierInvoiceNumber);
  if (!supplierInvoiceNumber) throw new HttpError(400, "Enter the supplier's invoice number");
  const duplicate = await PurchaseInvoiceModel.exists({ supplier: po.supplier, supplierInvoiceNumber, status: { $ne: "cancelled" } });
  if (duplicate) throw new HttpError(409, `Invoice ${supplierInvoiceNumber} from this supplier is already recorded`);

  const invoiceDate = parseDate(body.invoiceDate, "Invoice date", new Date());
  const dueDate = parseDate(body.dueDate, "Due date", new Date(invoiceDate.getTime() + (po.paymentTermsDays || 0) * DAY));

  // Default: bill everything received that is not billed yet.
  const inputs = Array.isArray(body.lines) && body.lines.length
    ? body.lines.filter((l) => num(l.quantity) > 0)
    : po.lines.filter((l) => l.receivedQty - l.invoicedQty > 1e-9).map((l) => ({ poLine: l._id, quantity: round3(l.receivedQty - l.invoicedQty) }));
  if (!inputs.length) throw new HttpError(400, "Nothing to bill: all received goods are already billed");

  const matchIssues = [];
  const lines = inputs.map((input) => {
    const line = po.lines.id(input.poLine);
    if (!line) throw new HttpError(400, "A line does not belong to this order");
    const quantity = round3(num(input.quantity));
    wholeCheck(line.unit, quantity, line.productName);
    const billable = round3(line.receivedQty - line.invoicedQty);
    // 3-way match: never bill more than was received into stock
    if (quantity > billable + 1e-9) {
      throw new HttpError(400, `${line.productName}: only ${billable} ${line.unit} received and not yet billed, the bill says ${quantity}`);
    }
    const unitPrice = round2(num(input.unitPrice, line.unitPrice));
    if (unitPrice < 0) throw new HttpError(400, "Price cannot be negative");
    if (unitPrice > line.unitPrice + 0.005) {
      matchIssues.push(`${line.productName}: billed ${formatInr(unitPrice)} but the PO price is ${formatInr(line.unitPrice)}`);
    }
    const c = computeLine({ quantity, unitPrice, discountPercent: line.discountPercent, taxRate: line.taxRate });
    return {
      poLine: line._id, product: line.product, productName: line.productName, sku: line.sku, unit: line.unit,
      quantity, unitPrice, discountPercent: line.discountPercent, taxRate: line.taxRate,
      taxable: c.taxable, taxAmount: c.taxAmount, lineTotal: c.lineTotal, poUnitPrice: line.unitPrice,
    };
  });

  const charges = cleanCharges(body.charges);
  const totals = computeTotals(lines, charges, po.taxType);

  return withTransaction(async (session) => {
    const fresh = await PurchaseOrderModel.findById(po._id).session(session);
    for (const l of lines) {
      const line = fresh.lines.id(l.poLine);
      if (l.quantity > round3(line.receivedQty - line.invoicedQty) + 1e-9) throw new HttpError(409, `${line.productName} was just billed by someone else. Refresh.`);
      line.invoicedQty = round3(line.invoicedQty + l.quantity);
    }
    await fresh.save({ session });

    const [invoice] = await PurchaseInvoiceModel.create(
      [{
        number: await nextDocNumber("PINV", session),
        supplier: fresh.supplier, supplierName: fresh.supplierName, purchaseOrder: fresh._id, poNumber: fresh.number,
        branch: fresh.branch, supplierInvoiceNumber, invoiceDate, dueDate, taxType: fresh.taxType,
        lines, charges, totals, matchIssues, notes: text(body.notes),
        createdBy: actor._id, createdByName: actor.name,
      }],
      { session }
    );
    await postLedger({
      supplier: fresh.supplier, type: "bill", credit: totals.grandTotal, date: invoiceDate,
      ref: { type: "PurchaseInvoice", id: invoice._id, number: invoice.number },
      narration: `Bill ${supplierInvoiceNumber} for ${fresh.number}`, actor, session,
    });
    return invoice;
  });
}

export async function cancelInvoice(request, id, reason = "") {
  const actor = request.erpUser;
  if (!isId(id)) throw new HttpError(400, "Invalid bill");
  const invoice = await PurchaseInvoiceModel.findById(id);
  if (!invoice) throw new HttpError(404, "Bill not found");
  if (invoice.branch) assertBranchAccess(request, invoice.branch);
  if (invoice.status === "cancelled") throw new HttpError(409, "Already cancelled");
  if (invoice.paidAmount > 0) throw new HttpError(409, "Payments were made against this bill, so it cannot be cancelled");
  if (!text(reason)) throw new HttpError(400, "Give a reason for cancelling the bill");

  return withTransaction(async (session) => {
    const fresh = await PurchaseInvoiceModel.findById(id).session(session);
    if (fresh.paidAmount > 0) throw new HttpError(409, "A payment was just made against this bill");
    fresh.status = "cancelled";
    fresh.cancelledReason = text(reason);
    await fresh.save({ session });
    if (fresh.purchaseOrder) {
      const po = await PurchaseOrderModel.findById(fresh.purchaseOrder).session(session);
      for (const l of fresh.lines) {
        const line = po.lines.id(l.poLine);
        if (line) line.invoicedQty = Math.max(0, round3(line.invoicedQty - l.quantity));
      }
      await po.save({ session });
    }
    await postLedger({
      supplier: fresh.supplier, type: "reversal", debit: fresh.totals.grandTotal,
      ref: { type: "PurchaseInvoice", id: fresh._id, number: fresh.number },
      narration: `Bill ${fresh.supplierInvoiceNumber} cancelled: ${text(reason)}`, actor, session,
    });
    return fresh;
  });
}

// ═════════════════════════════ SUPPLIER PAYMENTS ═════════════════════════════

const due = (inv) => round2(inv.totals.grandTotal - inv.paidAmount);

export async function createPayment(request, body) {
  const actor = request.erpUser;
  const supplier = await loadSupplier(body.supplier);
  const amount = round2(num(body.amount));
  if (!(amount > 0)) throw new HttpError(400, "Enter the amount to pay");
  const method = ["cash", "bank_transfer", "cheque", "upi", "other"].includes(body.method) ? body.method : null;
  if (!method) throw new HttpError(400, "Choose how the payment is made");
  if (["bank_transfer", "cheque", "upi"].includes(method) && !text(body.reference)) {
    throw new HttpError(400, "Enter the UTR / cheque / UPI reference");
  }

  const allocations = [];
  for (const a of body.allocations || []) {
    const value = round2(num(a.amount));
    if (!(value > 0)) continue;
    if (!isId(a.invoice)) throw new HttpError(400, "Invalid bill");
    const invoice = await PurchaseInvoiceModel.findById(a.invoice);
    if (!invoice || String(invoice.supplier) !== String(supplier._id)) throw new HttpError(400, "A chosen bill is not from this supplier");
    if (!["unpaid", "partially_paid"].includes(invoice.status)) throw new HttpError(400, `${invoice.number} is already paid or cancelled`);
    if (value > due(invoice) + 0.005) throw new HttpError(400, `${invoice.number} only has ${formatInr(due(invoice))} due`);
    allocations.push({ invoice: invoice._id, invoiceNumber: invoice.number, amount: value });
  }
  const allocated = round2(allocations.reduce((s, a) => s + a.amount, 0));
  if (allocated > amount + 0.005) throw new HttpError(400, "Amounts given to bills are more than the payment");

  const balance = (await supplierBalances([supplier._id])).get(String(supplier._id))?.balance || 0;
  const check = await checkApproval("supplier.payment", actor);
  const methodLabel = { cash: "Cash", bank_transfer: "Bank transfer", cheque: "Cheque", upi: "UPI", other: "Other" }[method];

  return withTransaction(async (session) => {
    const [payment] = await SupplierPaymentModel.create(
      [{
        number: await nextDocNumber("PAY", session),
        supplier: supplier._id, supplierName: supplier.name,
        paymentDate: parseDate(body.paymentDate, "Payment date", new Date()),
        amount, method, reference: text(body.reference),
        autoAllocate: allocations.length === 0, allocations, notes: text(body.notes),
        status: "pending_approval", createdBy: actor._id, createdByName: actor.name,
      }],
      { session }
    );

    if (check.needed) {
      const approval = await submitApproval({
        request, rule: check.rule, type: "supplier.payment", entityType: "SupplierPayment", entityId: payment._id,
        title: `Pay ${supplier.name} ${formatInr(amount)}`,
        summary: `${payment.number} · ${methodLabel}${payment.reference ? ` ${payment.reference}` : ""}`,
        previousValue: { "Owed to supplier": formatInr(balance) },
        proposedValue: {
          "Owed to supplier": formatInr(round2(balance - amount)),
          Amount: formatInr(amount),
          Method: methodLabel,
          Reference: payment.reference || null,
          "Pays bills": allocations.length ? allocations.map((a) => `${a.invoiceNumber}: ${formatInr(a.amount)}`).join(", ") : "Oldest bills first",
          ...(amount > balance + 0.005 ? { "⚠ Advance": `${formatInr(round2(amount - Math.max(balance, 0)))} more than owed` } : {}),
          "Bank account": supplier.bank?.accountNumber ? `${supplier.bank.bankName} ${supplier.bank.accountNumber} (${supplier.bank.ifsc})` : null,
        },
        payload: { paymentId: payment._id }, amount, reason: text(body.notes), session,
      });
      payment.approval = approval._id;
      await payment.save({ session });
    } else {
      await applyPayment({ payment, actor, session });
    }
    return payment;
  });
}

/** Marks bills as paid and posts the payment to the supplier ledger. */
export async function applyPayment({ payment, actor, session }) {
  let remaining = payment.amount;
  const applied = [];

  const allocateTo = async (invoice, wanted) => {
    const amount = round2(Math.min(wanted, due(invoice), remaining));
    if (!(amount > 0)) return;
    invoice.paidAmount = round2(invoice.paidAmount + amount);
    invoice.status = invoice.paidAmount >= invoice.totals.grandTotal - 0.005 ? "paid" : "partially_paid";
    await invoice.save({ session });
    remaining = round2(remaining - amount);
    applied.push({ invoice: invoice._id, invoiceNumber: invoice.number, amount });
  };

  if (payment.autoAllocate) {
    const open = await PurchaseInvoiceModel.find({ supplier: payment.supplier, status: { $in: ["unpaid", "partially_paid"] } })
      .sort({ dueDate: 1, invoiceDate: 1 })
      .session(session);
    for (const invoice of open) {
      if (!(remaining > 0)) break;
      await allocateTo(invoice, due(invoice));
    }
  } else {
    for (const a of payment.allocations) {
      const invoice = await PurchaseInvoiceModel.findById(a.invoice).session(session);
      if (!invoice || !["unpaid", "partially_paid"].includes(invoice.status) || a.amount > due(invoice) + 0.005) {
        throw new HttpError(409, `${a.invoiceNumber} now has only ${formatInr(invoice ? due(invoice) : 0)} due. Cancel this payment and enter it again.`);
      }
      await allocateTo(invoice, a.amount);
    }
  }

  payment.allocations = applied;
  payment.unallocated = round2(remaining);
  payment.status = "paid";
  payment.paidAt = new Date();
  await payment.save({ session });

  await postLedger({
    supplier: payment.supplier, type: "payment", debit: payment.amount, date: payment.paymentDate,
    ref: { type: "SupplierPayment", id: payment._id, number: payment.number },
    narration: `${payment.method.replace("_", " ")}${payment.reference ? ` ${payment.reference}` : ""}`, actor, session,
  });
}

// ═════════════════════════════ PURCHASE RETURNS ═════════════════════════════

export async function createPurchaseReturn(request, body) {
  const actor = request.erpUser;
  const supplier = await loadSupplier(body.supplier, { activeOnly: false });
  const warehouse = await loadWarehouse(request, body.warehouse);
  const reason = text(body.reason);
  if (!reason) throw new HttpError(400, "Give a reason for the return");

  let po = null;
  if (isId(body.purchaseOrder)) {
    po = await loadPo(body.purchaseOrder);
    if (String(po.supplier) !== String(supplier._id)) throw new HttpError(400, "That order is not from this supplier");
  }
  const branch = await BranchModel.findById(warehouse.branch._id);
  const taxType = po?.taxType || taxTypeFor(supplier, branch);

  if (!Array.isArray(body.lines) || body.lines.length === 0) throw new HttpError(400, "Add at least one line");
  const perProduct = new Map();
  const lines = [];
  for (const raw of body.lines) {
    const product = await loadPurchasableProduct(raw.product);
    if (!isId(raw.lot)) throw new HttpError(400, `Choose which batch / shade of ${product.name} goes back`);
    const lot = await StockLotModel.findOne({ _id: raw.lot, product: product._id, warehouse: warehouse._id });
    if (!lot) throw new HttpError(400, `That batch of ${product.name} is not in ${warehouse.name}`);
    const quantity = checkQuantity(product, raw.quantity);
    const available = round3(lot.quantity - lot.reserved);
    if (quantity > available + 1e-9) throw new HttpError(409, `Only ${available} ${unitOf(product)} of ${product.name} (${lotLabel(lot)}) available`);

    let unitPrice;
    let taxRate;
    if (po) {
      const poLine = po.lines.find((l) => String(l.product) === String(product._id));
      if (!poLine) throw new HttpError(400, `${product.name} is not on ${po.number}`);
      const already = (perProduct.get(String(product._id)) || 0) + quantity;
      const returnable = round3(poLine.receivedQty - poLine.returnedQty);
      if (already > returnable + 1e-9) throw new HttpError(400, `${product.name}: only ${returnable} ${poLine.unit} received on ${po.number} can still be returned`);
      perProduct.set(String(product._id), already);
      unitPrice = round2(num(raw.unitPrice, netUnitPrice(poLine)));
      taxRate = poLine.taxRate;
    } else {
      unitPrice = round2(num(raw.unitPrice, lot.unitCost || product.pricing?.purchasePrice || 0));
      taxRate = num(raw.taxRate, product.pricing?.taxRate ?? 18);
    }
    const c = computeLine({ quantity, unitPrice, taxRate });
    lines.push({
      product: product._id, productName: product.name, sku: product.sku, unit: unitOf(product),
      lot: lot._id, lotInfo: pickLotInfo(lot), quantity, unitPrice, taxRate,
      taxable: c.taxable, taxAmount: c.taxAmount, lineTotal: c.lineTotal, reason: text(raw.reason),
    });
  }
  const totals = computeTotals(lines, {}, taxType);
  const check = await checkApproval("purchase.return", actor);

  return withTransaction(async (session) => {
    const [ret] = await PurchaseReturnModel.create(
      [{
        number: await nextDocNumber("PRET", session),
        supplier: supplier._id, supplierName: supplier.name, purchaseOrder: po?._id || null, poNumber: po?.number || "",
        branch: branch._id, warehouse: warehouse._id, lines, totals, taxType, reason,
        status: "pending_approval", createdBy: actor._id, createdByName: actor.name,
      }],
      { session }
    );
    if (check.needed) {
      const proposedValue = { Supplier: supplier.name, From: warehouse.name };
      lines.forEach((l, i) => {
        proposedValue[`${i + 1}. ${l.productName} · ${lotLabel(l.lotInfo)}`] = `−${l.quantity} ${l.unit} × ${formatInr(l.unitPrice)} + GST = ${formatInr(l.lineTotal)}`;
      });
      proposedValue["Debit note (reduces what we owe)"] = formatInr(totals.grandTotal);
      const approval = await submitApproval({
        request, rule: check.rule, type: "purchase.return", entityType: "PurchaseReturn", entityId: ret._id,
        title: `Return to ${supplier.name}`, summary: `${ret.number} · ${lines.length} line(s) · ${formatInr(totals.grandTotal)}`,
        proposedValue, payload: { returnId: ret._id }, amount: totals.grandTotal, reason, branch: branch._id, session,
      });
      ret.approval = approval._id;
      await ret.save({ session });
    } else {
      await applyPurchaseReturn({ ret, actor, session });
    }
    return ret;
  });
}

export async function applyPurchaseReturn({ ret, actor, approver = null, session }) {
  const warehouse = await WarehouseModel.findById(ret.warehouse).session(session);
  const ref = { type: "PurchaseReturn", id: ret._id, number: ret.number };
  for (const line of ret.lines) {
    await postMovement({
      lotId: line.lot, delta: -line.quantity, type: "purchase_return_out", warehouse,
      ref, reason: `Returned to ${ret.supplierName}: ${line.reason || ret.reason}`, actor, approver, session,
    });
  }
  if (ret.purchaseOrder) {
    const po = await PurchaseOrderModel.findById(ret.purchaseOrder).session(session);
    for (const line of ret.lines) {
      const poLine = po.lines.find((l) => String(l.product) === String(line.product));
      if (poLine) poLine.returnedQty = round3(poLine.returnedQty + line.quantity);
    }
    await po.save({ session });
  }
  await postLedger({
    supplier: ret.supplier, type: "return", debit: ret.totals.grandTotal, ref,
    narration: `Debit note ${ret.number}: ${ret.reason}`, actor: approver || actor, session,
  });
  ret.status = "completed";
  ret.completedAt = new Date();
  await ret.save({ session });
}

// ═════════════════════════════ APPROVAL HANDLERS ═════════════════════════════

function statusHandlers(Model, idKey, label, { onApproved, afterClose } = {}) {
  const load = async (approval, session) => {
    const doc = await Model.findById(approval.payload?.[idKey] || approval.entityId).session(session);
    if (!doc) throw new HttpError(404, `The ${label} for this request no longer exists`);
    return doc;
  };
  const set = (status) => async ({ approval, session }) => {
    const doc = await load(approval, session);
    doc.status = status;
    await doc.save({ session });
    if (afterClose && ["rejected", "cancelled"].includes(status)) await afterClose(doc, session);
  };
  return {
    onApproved: onApproved
      ? async ({ approval, actor, session }) => onApproved(await load(approval, session), approval, actor, session)
      : set("approved"),
    onRejected: set("rejected"),
    onChangesRequested: set("changes_requested"),
    onCancelled: set("cancelled"),
  };
}

export function registerPurchaseApprovalHandlers() {
  registerApprovalHandler("purchase.request", statusHandlers(PurchaseRequisitionModel, "requisitionId", "purchase request"));

  registerApprovalHandler("purchase.order", statusHandlers(PurchaseOrderModel, "poId", "purchase order", {
    onApproved: async (po, approval, actor, session) => {
      po.status = "approved";
      po.approvedAt = new Date();
      await po.save({ session });
    },
    afterClose: (po, session) => refreshRequisition(po.requisition, session),
  }));

  registerApprovalHandler("supplier.payment", statusHandlers(SupplierPaymentModel, "paymentId", "payment", {
    onApproved: (payment, approval, actor, session) => applyPayment({ payment, actor, session }),
  }));

  registerApprovalHandler("purchase.return", statusHandlers(PurchaseReturnModel, "returnId", "purchase return", {
    onApproved: (ret, approval, actor, session) =>
      applyPurchaseReturn({ ret, actor: { _id: approval.submittedBy, name: approval.submittedByName }, approver: actor, session }),
  }));
}
