import mongoose from "mongoose";
import CustomerModel from "../../models/customer.model.js";
import UserModel from "../../models/user.model.js";
import BranchModel from "../models/branch.model.js";
import WarehouseModel from "../models/warehouse.model.js";
import ProductModel from "../models/product.model.js";
import StockLotModel from "../models/stockLot.model.js";
import {
  CustomerLedgerModel, SalesQuotationModel, SalesInvoiceModel, CustomerReceiptModel, SalesReturnModel,
} from "../models/sales.models.js";
import {
  checkQuantity, getOrCreateLot, postMovement, reserveStock, releaseStock, pickLotInfo, lotLabel, unitOf,
  round2, round3, plainLotInfo,
} from "./stockService.js";
import { loadWarehouse } from "./inventoryService.js";
import { computeLine } from "./purchaseService.js";
import { listPriceFor } from "./pricing.js";
import { checkApproval, submitApproval, cancelApproval, registerApprovalHandler } from "./approvalEngine.js";
import { withTransaction } from "../utils/transaction.js";
import { nextDocNumber, nextFyNumber } from "../utils/sequence.js";
import { HttpError } from "../utils/http.js";
import { assertBranchAccess } from "../utils/branchScope.js";
import { formatInr } from "../utils/money.js";
import { journalForCustomerEntry } from "./accountingService.js";

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));
const num = (v, fallback = 0) => (v === "" || v === null || v === undefined || Number.isNaN(Number(v)) ? fallback : Number(v));
const text = (v) => String(v ?? "").trim();
const DAY = 24 * 60 * 60 * 1000;
const RECEIPT_METHODS = ["cash", "upi", "card", "bank_transfer", "cheque", "other"];
const NEEDS_REFERENCE = ["bank_transfer", "cheque"];

function parseDate(value, label, fallback = null) {
  if (!value) return fallback;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new HttpError(400, `${label} is not a valid date`);
  return d;
}

// ═════════════════════════════ MONEY ═════════════════════════════

export function cleanSalesCharges(charges = {}) {
  const out = {};
  for (const key of ["delivery", "loading", "other"]) {
    const v = num(charges?.[key]);
    if (v < 0) throw new HttpError(400, `${key} charge cannot be negative`);
    out[key] = round2(v);
  }
  return out;
}

/** Sales totals with GST split and rounding to the nearest rupee. */
export function computeSalesTotals(lines, charges = {}, taxType = "intra", { roundToRupee = true } = {}) {
  let gross = 0;
  let discount = 0;
  let taxable = 0;
  let tax = 0;
  for (const l of lines) {
    const c = computeLine(l);
    gross += c.gross;
    discount += c.discount;
    taxable += c.taxable;
    tax += c.taxAmount;
  }
  tax = round2(tax);
  const chargesTotal = round2(Object.values(cleanSalesCharges(charges)).reduce((s, v) => s + v, 0));
  const raw = round2(taxable + tax + chargesTotal);
  const grandTotal = roundToRupee ? Math.round(raw) : raw;
  const half = round2(tax / 2);
  return {
    gross: round2(gross), discount: round2(discount), taxable: round2(taxable),
    cgst: taxType === "intra" ? half : 0, sgst: taxType === "intra" ? round2(tax - half) : 0, igst: taxType === "inter" ? tax : 0,
    tax, charges: chargesTotal, roundOff: round2(grandTotal - raw), grandTotal,
  };
}

const balanceDue = (inv) => round2(inv.totals.grandTotal - inv.paidAmount - inv.creditedAmount);

function setPaymentStatus(inv) {
  const due = balanceDue(inv);
  if (due <= 0.005) inv.status = "paid";
  else if (inv.paidAmount + inv.creditedAmount > 0.005) inv.status = "partially_paid";
  else inv.status = "unpaid";
}

// ═════════════════════════════ CUSTOMER LEDGER ═════════════════════════════

export async function postCustomerLedger({ customer, type, debit = 0, credit = 0, ref = {}, narration = "", actor = null, date = new Date(), session = null }) {
  const entry = {
    customer: customer?._id || customer || null, date, type,
    debit: round2(debit), credit: round2(credit),
    referenceType: ref.type || "", referenceId: ref.id || null, referenceNumber: ref.number || "",
    narration, by: actor?._id || null, byName: actor?.name || "",
  };
  // Walk-in sales have no customer account, but they still go into the books.
  if (entry.customer) await CustomerLedgerModel.create([entry], { session });
  await journalForCustomerEntry(entry, { actor, session });
}

/** What each customer owes: Map(id -> { invoiced, received, balance }) (negative balance = advance) */
export async function customerBalances(ids = null, session = null) {
  const match = ids ? { customer: { $in: ids.map((id) => new mongoose.Types.ObjectId(String(id))) } } : {};
  const rows = await CustomerLedgerModel.aggregate([
    { $match: match },
    {
      $group: {
        _id: "$customer",
        debit: { $sum: "$debit" },
        credit: { $sum: "$credit" },
        invoiced: { $sum: { $cond: [{ $eq: ["$type", "invoice"] }, "$debit", 0] } },
        received: { $sum: { $cond: [{ $eq: ["$type", "receipt"] }, "$credit", 0] } },
      },
    },
  ]).session(session);
  return new Map(rows.map((r) => [String(r._id), { invoiced: round2(r.invoiced), received: round2(r.received), balance: round2(r.debit - r.credit) }]));
}

export async function customerStatement(customerId, { from = null, to = null } = {}) {
  const customer = new mongoose.Types.ObjectId(String(customerId));
  let opening = 0;
  if (from) {
    const [row] = await CustomerLedgerModel.aggregate([
      { $match: { customer, date: { $lt: from } } },
      { $group: { _id: null, debit: { $sum: "$debit" }, credit: { $sum: "$credit" } } },
    ]);
    opening = round2((row?.debit || 0) - (row?.credit || 0));
  }
  const filter = { customer };
  if (from || to) filter.date = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
  const entries = await CustomerLedgerModel.find(filter).sort({ date: 1, _id: 1 }).lean();
  let balance = opening;
  return {
    opening,
    entries: entries.map((e) => {
      balance = round2(balance + e.debit - e.credit);
      return { ...e, balance };
    }),
    closing: balance,
  };
}

/** Unused advance a customer has (receipts not yet applied to invoices) */
export async function customerAdvance(customerId, session = null) {
  const [row] = await CustomerReceiptModel.aggregate([
    { $match: { customer: new mongoose.Types.ObjectId(String(customerId)), status: "posted", unallocated: { $gt: 0 } } },
    { $group: { _id: null, total: { $sum: "$unallocated" } } },
  ]).session(session);
  return round2(row?.total || 0);
}

// ═════════════════════════════ LOADERS ═════════════════════════════

export async function loadCustomer(id, { session = null, activeOnly = true } = {}) {
  if (!isId(id)) throw new HttpError(400, "Choose a customer");
  const customer = await CustomerModel.findById(id).session(session);
  if (!customer) throw new HttpError(404, "Customer not found");
  if (activeOnly && !customer.isActive) throw new HttpError(400, `${customer.name} is inactive`);
  return customer;
}

export async function loadSalesperson(id, fallback) {
  if (!isId(id)) return fallback;
  const user = await UserModel.findOne({ _id: id, deletedAt: null, status: "Active", $or: [{ isStaff: true }, { isSuperAdmin: true }] }).select("name commissionPercent");
  if (!user) throw new HttpError(400, "The chosen salesperson is not an active staff member");
  return user;
}

const stateOf = (address) => text(address?.state).toLowerCase();

export function taxTypeFor(customer, branch) {
  const a = stateOf(customer?.billingAddress);
  const b = stateOf(branch?.address);
  return a && b && a !== b ? "inter" : "intra";
}

// ═════════════════════════════ LINES ═════════════════════════════

/**
 * Validates lines and prices them for a price level.
 * raw line: { product, lot (invoices), quantity, unitPrice?, discountPercent?, note? }
 */
export async function buildSalesLines({ rawLines, priceLevel, warehouse = null, requireLot = true }) {
  if (!Array.isArray(rawLines) || rawLines.length === 0) throw new HttpError(400, "Add at least one product");
  if (rawLines.length > 200) throw new HttpError(400, "Too many lines (max 200)");

  const lines = [];
  const approvalReasons = [];
  const takenFromLot = new Map();
  const shadesByProduct = new Map();
  let discountValue = 0;

  for (const raw of rawLines) {
    if (!isId(raw.product)) throw new HttpError(400, "Choose a product for every line");
    const product = await ProductModel.findOne({ _id: raw.product, deletedAt: null })
      .select("name sku hsnCode units pricing tileSpecs stoneSpecs status");
    if (!product || product.status !== "active") throw new HttpError(400, `${product?.name || "A product"} is not active and cannot be sold`);

    const pricing = listPriceFor(product, priceLevel);
    const quantity = checkQuantity(product, raw.quantity);

    let lot = null;
    if (requireLot) {
      if (!isId(raw.lot)) throw new HttpError(400, `Choose which batch / shade of ${product.name} is being sold`);
      lot = await StockLotModel.findOne({ _id: raw.lot, product: product._id, warehouse: warehouse._id, condition: "good" });
      if (!lot) throw new HttpError(400, `That batch of ${product.name} is not in ${warehouse.name} (good stock)`);
      const already = (takenFromLot.get(String(lot._id)) || 0) + quantity;
      const available = round3(lot.quantity - lot.reserved);
      if (already > available + 1e-9 && !warehouse.allowNegativeStock) {
        throw new HttpError(409, `Only ${available} ${unitOf(product)} of ${product.name} (${lotLabel(lot)}) available`);
      }
      takenFromLot.set(String(lot._id), already);

      const shadeKey = [lot.batchNumber, lot.shadeNumber, lot.calibration, lot.lotNumber].join("|");
      if (!shadesByProduct.has(String(product._id))) shadesByProduct.set(String(product._id), { name: product.name, keys: new Set() });
      shadesByProduct.get(String(product._id)).keys.add(shadeKey);
    }

    const unitPrice = raw.unitPrice === undefined || raw.unitPrice === "" || raw.unitPrice === null ? pricing.listPrice : round2(num(raw.unitPrice));
    if (unitPrice < 0) throw new HttpError(400, "Price cannot be negative");
    const discountPercent = num(raw.discountPercent);
    if (discountPercent < 0 || discountPercent > 100) throw new HttpError(400, `Discount for ${product.name} must be 0-100%`);

    const net = round2(unitPrice * (1 - discountPercent / 100));
    const effectiveDiscount = pricing.listPrice > 0 ? round2((1 - net / pricing.listPrice) * 100) : 0;
    if (effectiveDiscount > pricing.maxDiscount + 0.01) {
      approvalReasons.push(`${product.name}: ${effectiveDiscount}% below list price (limit ${pricing.maxDiscount}%)`);
    }
    if (pricing.minSelling > 0 && net < pricing.minSelling - 0.005) {
      approvalReasons.push(`${product.name}: ${formatInr(net)} is below the minimum selling price ${formatInr(pricing.minSelling)}`);
    }
    discountValue += Math.max(0, pricing.listPrice - net) * quantity;

    const taxRate = pricing.taxRate;
    const c = computeLine({ quantity, unitPrice, discountPercent, taxRate });
    lines.push({
      product: product._id, productName: product.name, sku: product.sku, hsnCode: product.hsnCode || "",
      unit: unitOf(product), priceUnit: pricing.priceUnit,
      priceUnitQty: pricing.factor && pricing.priceUnit !== pricing.base ? round3(quantity * pricing.factor) : null,
      quantity, listPrice: pricing.listPrice, unitPrice, discountPercent, taxRate,
      taxable: c.taxable, taxAmount: c.taxAmount, lineTotal: c.lineTotal, note: text(raw.note),
      ...(lot ? { lot: lot._id, lotInfo: pickLotInfo(lot), costPrice: lot.unitCost || product.pricing?.purchasePrice || 0 } : {}),
    });
  }

  const mixed = [...shadesByProduct.values()].filter((p) => p.keys.size > 1).map((p) => p.name);
  return { lines, approvalReasons, discountValue: round2(discountValue), mixedShades: mixed };
}

// ═════════════════════════════ QUOTATIONS ═════════════════════════════

export async function createQuotation(request, body) {
  const actor = request.erpUser;
  const warehouse = await loadWarehouse(request, body.warehouse);
  const branch = await BranchModel.findById(warehouse.branch._id);
  const customer = isId(body.customer) ? await loadCustomer(body.customer) : null;
  if (!customer && !text(body.prospect?.name)) throw new HttpError(400, "Choose a customer or enter the prospect's name");
  const priceLevel = customer?.priceLevel || "retail";
  const salesperson = await loadSalesperson(body.salesperson, actor);

  const { lines } = await buildSalesLines({ rawLines: body.lines, priceLevel, requireLot: false });
  const charges = cleanSalesCharges(body.charges);
  const taxType = taxTypeFor(customer, branch);
  const totals = computeSalesTotals(lines, charges, taxType);

  return withTransaction(async (session) => {
    const [doc] = await SalesQuotationModel.create(
      [{
        number: await nextDocNumber("SQ", session),
        branch: branch._id, customer: customer?._id || null,
        prospect: customer ? {} : { name: text(body.prospect.name), mobile: text(body.prospect.mobile) },
        priceLevel, salesperson: salesperson._id, salespersonName: salesperson.name,
        quotationDate: new Date(),
        validUntil: parseDate(body.validUntil, "Valid until", new Date(Date.now() + 15 * DAY)),
        taxType, lines, charges, totals, notes: text(body.notes), terms: text(body.terms),
        createdBy: actor._id, createdByName: actor.name,
      }],
      { session }
    );
    return doc;
  });
}

// ═════════════════════════════ INVOICES ═════════════════════════════

function cleanPayments(payments) {
  return (Array.isArray(payments) ? payments : [])
    .map((p) => ({ method: p.method, amount: round2(num(p.amount)), reference: text(p.reference) }))
    .filter((p) => p.amount > 0)
    .map((p) => {
      if (![...RECEIPT_METHODS, "advance"].includes(p.method)) throw new HttpError(400, "Unknown payment method");
      if (NEEDS_REFERENCE.includes(p.method) && !p.reference) throw new HttpError(400, `Enter the ${p.method === "cheque" ? "cheque number" : "UTR / reference"}`);
      return p;
    });
}

/**
 * Creates an invoice (POS or regular).
 * body: { warehouse, customer | walkIn: {name, mobile}, salesperson, lines, charges, payments, allowMixedShades,
 *         quotation, notes, channel, deliveryAddress }
 */
export async function createInvoice(request, body) {
  const actor = request.erpUser;
  const permissions = request.erpPermissions;
  const warehouse = await loadWarehouse(request, body.warehouse);
  const branch = await BranchModel.findById(warehouse.branch._id);
  const customer = isId(body.customer) ? await loadCustomer(body.customer) : null;
  const walkIn = customer ? null : { name: text(body.walkIn?.name) || "Walk-in customer", mobile: text(body.walkIn?.mobile) };
  const priceLevel = customer?.priceLevel || "retail";
  const salesperson = await loadSalesperson(body.salesperson, actor);

  const { lines, approvalReasons, discountValue, mixedShades } = await buildSalesLines({ rawLines: body.lines, priceLevel, warehouse });

  if (mixedShades.length) {
    if (!body.allowMixedShades) {
      throw new HttpError(409, `${mixedShades.join(", ")}: lines come from different shades/batches. Confirm with the customer and tick "allow mixed shades".`);
    }
    if (!actor.isSuperAdmin && !permissions.has("sales.approve")) {
      throw new HttpError(403, "Mixing shades of the same product needs a manager (sales approve permission)");
    }
  }

  let quotation = null;
  if (isId(body.quotation)) {
    quotation = await SalesQuotationModel.findById(body.quotation);
    if (!quotation || quotation.status !== "open") throw new HttpError(400, "That quotation is not open");
  }

  const charges = cleanSalesCharges(body.charges);
  const taxType = taxTypeFor(customer, branch);
  const totals = computeSalesTotals(lines, charges, taxType);
  const payments = cleanPayments(body.payments);

  const check = approvalReasons.length ? await checkApproval("sales.discount", actor) : { needed: false };
  let change = 0;

  if (check.needed) {
    if (!customer) throw new HttpError(400, "Walk-in sales cannot go above the discount limit. Select or add the customer first.");
    if (payments.length) throw new HttpError(400, "This invoice needs discount approval. Collect the payment after it is approved.");
  } else {
    const paid = round2(payments.reduce((s, p) => s + p.amount, 0));
    const cash = round2(payments.filter((p) => p.method === "cash").reduce((s, p) => s + p.amount, 0));
    if (paid > totals.grandTotal + 0.005) {
      change = round2(paid - totals.grandTotal);
      if (change > cash + 0.005) throw new HttpError(400, "Only cash can be more than the bill (change is returned in cash)");
    }
    const credit = round2(totals.grandTotal - Math.min(paid, totals.grandTotal));
    if (!customer && credit > 0.005) throw new HttpError(400, `Walk-in customers must pay in full (${formatInr(credit)} short)`);
    if (customer && credit > 0.005) {
      const balance = (await customerBalances([customer._id])).get(String(customer._id))?.balance || 0;
      if (balance + credit > customer.creditLimit + 0.005) {
        throw new HttpError(409, customer.creditLimit > 0
          ? `Credit limit exceeded: ${customer.name} owes ${formatInr(balance)}, this adds ${formatInr(credit)}, limit ${formatInr(customer.creditLimit)}. Collect payment or raise the limit.`
          : `${customer.name} has no credit limit, so the bill must be paid in full (${formatInr(credit)} short).`);
      }
    }
    const advance = payments.filter((p) => p.method === "advance").reduce((s, p) => s + p.amount, 0);
    if (advance > 0) {
      if (!customer) throw new HttpError(400, "Walk-in customers have no advance");
      const available = await customerAdvance(customer._id);
      if (advance > available + 0.005) throw new HttpError(400, `${customer.name} has only ${formatInr(available)} advance`);
    }
  }

  const invoiceDate = new Date();
  const invoice = await withTransaction(async (session) => {
    const [doc] = await SalesInvoiceModel.create(
      [{
        number: await nextFyNumber("INV", session),
        branch: branch._id, warehouse: warehouse._id, channel: body.channel === "pos" ? "pos" : "invoice",
        customer: customer?._id || null,
        customerName: customer ? customer.businessName || customer.name : walkIn.name,
        customerMobile: customer?.mobile || walkIn.mobile,
        customerGstin: customer?.gstin || "",
        billingAddress: customer?.billingAddress || {},
        deliveryAddress: body.deliveryAddress || customer?.deliveryAddress || {},
        priceLevel,
        salesperson: salesperson._id, salespersonName: salesperson.name,
        commissionRate: salesperson.commissionPercent || 0,
        invoiceDate,
        dueDate: new Date(invoiceDate.getTime() + (customer?.paymentTermsDays || 0) * DAY),
        taxType, placeOfSupply: customer?.billingAddress?.state || branch.address?.state || "",
        lines, charges, totals, discountValue,
        mixedShades: mixedShades.length > 0,
        mixedShadesApprovedBy: mixedShades.length ? actor.name : "",
        quotation: quotation?._id || null,
        notes: text(body.notes),
        status: check.needed ? "pending_approval" : "unpaid",
        createdBy: actor._id, createdByName: actor.name,
      }],
      { session }
    );

    if (check.needed) {
      // Hold the stock while the manager decides.
      for (const line of doc.lines) {
        await reserveStock({ lotId: line.lot, quantity: line.quantity, product: { name: line.productName }, warehouse, session });
      }
      const proposedValue = { Customer: doc.customerName };
      doc.lines.forEach((l, i) => {
        const net = round2(l.unitPrice * (1 - l.discountPercent / 100));
        proposedValue[`${i + 1}. ${l.productName} × ${l.quantity} ${l.unit}`] = `${formatInr(net)} (list ${formatInr(l.listPrice)})`;
      });
      proposedValue["Total discount"] = formatInr(discountValue);
      proposedValue["Invoice total"] = formatInr(doc.totals.grandTotal);
      const approval = await submitApproval({
        request, rule: check.rule, type: "sales.discount", entityType: "SalesInvoice", entityId: doc._id,
        title: `Discount on ${doc.number} · ${doc.customerName}`,
        summary: approvalReasons.join("; "),
        previousValue: null, proposedValue, payload: { invoiceId: doc._id },
        amount: discountValue, reason: text(body.discountReason) || approvalReasons.join("; "), branch: branch._id, session,
      });
      doc.approval = approval._id;
      await doc.save({ session });
    } else {
      await postInvoice({ invoice: doc, actor, payments, session });
    }

    if (quotation) await SalesQuotationModel.updateOne({ _id: quotation._id }, { $set: { status: "converted", invoice: doc._id } }, { session });
    return doc;
  });

  return { invoice, change, needsApproval: check.needed, approvalReasons };
}

/** Takes stock out, posts to the customer account and records payments. */
export async function postInvoice({ invoice, actor, approver = null, payments = [], fromReservation = false, session }) {
  const warehouse = await WarehouseModel.findById(invoice.warehouse).session(session);
  const ref = { type: "SalesInvoice", id: invoice._id, number: invoice.number };

  let costTotal = 0;
  for (const line of invoice.lines) {
    const result = await postMovement({
      lotId: line.lot, delta: -line.quantity, type: "sale_out", warehouse, ref,
      reason: `Sold on ${invoice.number} to ${invoice.customerName}`, actor, approver, session, useReserved: fromReservation,
    });
    line.costPrice = result.unitCost || line.costPrice;
    costTotal += line.costPrice * line.quantity;
  }
  invoice.costTotal = round2(costTotal);
  invoice.commissionAmount = round2((invoice.totals.taxable * (invoice.commissionRate || 0)) / 100);
  invoice.postedAt = new Date();

  await postCustomerLedger({
    customer: invoice.customer, type: "invoice", debit: invoice.totals.grandTotal, date: invoice.invoiceDate,
    ref, narration: `Invoice ${invoice.number}`, actor: approver || actor, session,
  });

  // Payments taken with the invoice
  let remaining = invoice.totals.grandTotal;
  for (const p of payments) {
    if (!(remaining > 0.005)) break;
    if (p.method === "advance") {
      const used = await applyAdvance({ customerId: invoice.customer, invoice, amount: Math.min(p.amount, remaining), session });
      remaining = round2(remaining - used);
      continue;
    }
    const amount = round2(Math.min(p.amount, remaining)); // cash change is not recorded as received
    await createReceiptRecord({
      customer: invoice.customer, customerName: invoice.customerName, branch: invoice.branch,
      amount, method: p.method, reference: p.reference, allocations: [{ invoice: invoice._id, invoiceNumber: invoice.number, amount }],
      notes: `Paid with ${invoice.number}`, actor, session,
    });
    invoice.paidAmount = round2(invoice.paidAmount + amount);
    remaining = round2(remaining - amount);
  }
  setPaymentStatus(invoice);
  await invoice.save({ session });
}

/** Uses a customer's unallocated receipts (oldest first) to pay an invoice. */
async function applyAdvance({ customerId, invoice, amount, session }) {
  let left = round2(amount);
  const receipts = await CustomerReceiptModel.find({ customer: customerId, status: "posted", unallocated: { $gt: 0 } })
    .sort({ receiptDate: 1, createdAt: 1 })
    .session(session);
  for (const r of receipts) {
    if (!(left > 0.005)) break;
    const use = round2(Math.min(r.unallocated, left));
    r.unallocated = round2(r.unallocated - use);
    r.allocations.push({ invoice: invoice._id, invoiceNumber: invoice.number, amount: use });
    await r.save({ session });
    left = round2(left - use);
  }
  const used = round2(amount - left);
  if (left > 0.005) throw new HttpError(409, "The customer's advance was just used elsewhere. Refresh.");
  invoice.paidAmount = round2(invoice.paidAmount + used);
  return used;
}

async function createReceiptRecord({ customer, customerName, branch, amount, method, reference = "", allocations = [], notes = "", actor, session, date = new Date() }) {
  const allocated = round2(allocations.reduce((s, a) => s + a.amount, 0));
  const [receipt] = await CustomerReceiptModel.create(
    [{
      number: await nextFyNumber("RCPT", session),
      customer: customer || null, customerName, branch: branch || null, receiptDate: date,
      amount: round2(amount), method, reference, allocations, unallocated: round2(amount - allocated), notes,
      createdBy: actor._id, createdByName: actor.name,
    }],
    { session }
  );
  await postCustomerLedger({
    customer, type: "receipt", credit: amount, date,
    ref: { type: "CustomerReceipt", id: receipt._id, number: receipt.number },
    narration: `${method.replace("_", " ")}${reference ? ` ${reference}` : ""}`, actor, session,
  });
  return receipt;
}

export async function cancelInvoice(request, id, reason = "") {
  const actor = request.erpUser;
  if (!isId(id)) throw new HttpError(400, "Invalid invoice");
  const invoice = await SalesInvoiceModel.findById(id);
  if (!invoice) throw new HttpError(404, "Invoice not found");
  assertBranchAccess(request, invoice.branch);
  if (!text(reason)) throw new HttpError(400, "Give a reason for cancelling");

  if (["pending_approval", "changes_requested"].includes(invoice.status) && invoice.approval) {
    await cancelApproval(request, invoice.approval, reason);
    return SalesInvoiceModel.findById(id);
  }
  if (!["unpaid", "partially_paid", "paid"].includes(invoice.status)) throw new HttpError(409, `This invoice is ${invoice.status}`);
  if (invoice.returnStatus !== "none") throw new HttpError(409, "Goods were already returned on this invoice. Use a sales return instead.");
  if (invoice.salesOrder) throw new HttpError(409, "This invoice was made when a delivery left the godown. Use a sales return for goods that come back.");

  return withTransaction(async (session) => {
    const doc = await SalesInvoiceModel.findById(id).session(session);
    const warehouse = await WarehouseModel.findById(doc.warehouse).session(session);
    const ref = { type: "SalesInvoice", id: doc._id, number: doc.number };
    for (const line of doc.lines) {
      await postMovement({
        lotId: line.lot, delta: line.quantity, type: "sale_cancel_in", unitCost: line.costPrice, warehouse, ref,
        reason: `Invoice ${doc.number} cancelled: ${text(reason)}`, actor, session,
      });
    }
    // Money already paid stays with the customer as an advance.
    const receipts = await CustomerReceiptModel.find({ "allocations.invoice": doc._id, status: "posted" }).session(session);
    for (const r of receipts) {
      const freed = r.allocations.filter((a) => String(a.invoice) === String(doc._id)).reduce((s, a) => s + a.amount, 0);
      r.allocations = r.allocations.filter((a) => String(a.invoice) !== String(doc._id));
      r.unallocated = round2(r.unallocated + freed);
      await r.save({ session });
    }
    await postCustomerLedger({
      customer: doc.customer, type: "reversal", credit: doc.totals.grandTotal, ref,
      narration: `Invoice ${doc.number} cancelled: ${text(reason)}`, actor, session,
    });
    doc.status = "cancelled";
    doc.cancelledReason = text(reason);
    doc.commissionAmount = 0;
    await doc.save({ session });
    if (doc.quotation) await SalesQuotationModel.updateOne({ _id: doc.quotation }, { $set: { status: "open", invoice: null } }, { session });
    return doc;
  });
}

// ═════════════════════════════ RECEIPTS ═════════════════════════════

/** body: { customer | invoice (walk-in), amount, method, reference, receiptDate, allocations: [{invoice, amount}], notes } */
export async function createReceipt(request, body) {
  const actor = request.erpUser;
  const amount = round2(num(body.amount));
  if (!(amount > 0)) throw new HttpError(400, "Enter the amount received");
  if (!RECEIPT_METHODS.includes(body.method)) throw new HttpError(400, "Choose how the money was received");
  if (NEEDS_REFERENCE.includes(body.method) && !text(body.reference)) throw new HttpError(400, "Enter the UTR / cheque number");

  let customer = isId(body.customer) ? await loadCustomer(body.customer, { activeOnly: false }) : null;
  let walkInInvoice = null;
  if (!customer) {
    if (!isId(body.invoice)) throw new HttpError(400, "Choose a customer");
    walkInInvoice = await SalesInvoiceModel.findById(body.invoice);
    if (!walkInInvoice || walkInInvoice.customer) throw new HttpError(400, "Choose the customer for this receipt");
    if (amount > balanceDue(walkInInvoice) + 0.005) throw new HttpError(400, `Only ${formatInr(balanceDue(walkInInvoice))} is due on ${walkInInvoice.number}`);
  }

  return withTransaction(async (session) => {
    let remaining = amount;
    const allocations = [];
    const allocate = async (inv, wanted) => {
      const value = round2(Math.min(wanted, balanceDue(inv), remaining));
      if (!(value > 0.005)) return;
      inv.paidAmount = round2(inv.paidAmount + value);
      setPaymentStatus(inv);
      await inv.save({ session });
      allocations.push({ invoice: inv._id, invoiceNumber: inv.number, amount: value });
      remaining = round2(remaining - value);
    };

    if (walkInInvoice) {
      await allocate(await SalesInvoiceModel.findById(walkInInvoice._id).session(session), amount);
    } else if (Array.isArray(body.allocations) && body.allocations.some((a) => num(a.amount) > 0)) {
      for (const a of body.allocations) {
        const value = round2(num(a.amount));
        if (!(value > 0)) continue;
        const inv = isId(a.invoice) ? await SalesInvoiceModel.findById(a.invoice).session(session) : null;
        if (!inv || String(inv.customer) !== String(customer._id) || !["unpaid", "partially_paid"].includes(inv.status)) {
          throw new HttpError(400, "A chosen invoice is not an open invoice of this customer");
        }
        if (value > balanceDue(inv) + 0.005) throw new HttpError(400, `${inv.number} only has ${formatInr(balanceDue(inv))} due`);
        if (value > remaining + 0.005) throw new HttpError(400, "Amounts given to invoices are more than the receipt");
        await allocate(inv, value);
      }
    } else {
      const open = await SalesInvoiceModel.find({ customer: customer._id, status: { $in: ["unpaid", "partially_paid"] } })
        .sort({ dueDate: 1, invoiceDate: 1 })
        .session(session);
      for (const inv of open) {
        if (!(remaining > 0.005)) break;
        await allocate(inv, balanceDue(inv));
      }
    }

    return createReceiptRecord({
      customer: customer?._id || null,
      customerName: customer ? customer.businessName || customer.name : walkInInvoice.customerName,
      branch: walkInInvoice?.branch || null,
      amount, method: body.method, reference: text(body.reference), allocations,
      notes: text(body.notes), actor, session, date: parseDate(body.receiptDate, "Receipt date", new Date()),
    });
  });
}

export async function cancelReceipt(request, id, reason = "") {
  const actor = request.erpUser;
  if (!text(reason)) throw new HttpError(400, "Give a reason (e.g. cheque bounced)");
  if (!isId(id)) throw new HttpError(400, "Invalid receipt");
  return withTransaction(async (session) => {
    const receipt = await CustomerReceiptModel.findById(id).session(session);
    if (!receipt) throw new HttpError(404, "Receipt not found");
    if (receipt.status !== "posted") throw new HttpError(409, "Already cancelled");
    for (const a of receipt.allocations) {
      const inv = await SalesInvoiceModel.findById(a.invoice).session(session);
      if (inv && inv.status !== "cancelled") {
        inv.paidAmount = Math.max(0, round2(inv.paidAmount - a.amount));
        setPaymentStatus(inv);
        await inv.save({ session });
      }
    }
    receipt.status = "cancelled";
    receipt.cancelledReason = text(reason);
    await receipt.save({ session });
    await postCustomerLedger({
      customer: receipt.customer, type: "reversal", debit: receipt.amount,
      ref: { type: "CustomerReceipt", id: receipt._id, number: receipt.number },
      narration: `Receipt ${receipt.number} cancelled: ${text(reason)}`, actor, session,
    });
    return receipt;
  });
}

// ═════════════════════════════ SALES RETURNS ═════════════════════════════

/** body: { invoice, lines: [{ invoiceLine, quantity, condition }], reason, refund: { amount, method, reference } } */
export async function createSalesReturn(request, body, { session: outerSession = null } = {}) {
  const actor = request.erpUser;
  if (!isId(body.invoice)) throw new HttpError(400, "Choose the invoice");
  const invoice = await SalesInvoiceModel.findById(body.invoice).session(outerSession);
  if (!invoice) throw new HttpError(404, "Invoice not found");
  assertBranchAccess(request, invoice.branch);
  if (!["unpaid", "partially_paid", "paid"].includes(invoice.status)) throw new HttpError(409, `Goods cannot be returned on a ${invoice.status.replace("_", " ")} invoice`);
  const reason = text(body.reason);
  if (!reason) throw new HttpError(400, "Give a reason for the return");

  const pending = await SalesReturnModel.exists({ invoice: invoice._id, status: { $in: ["pending_approval", "changes_requested"] } }).session(outerSession);
  if (pending) throw new HttpError(409, "Another return on this invoice is waiting for approval");

  const lines = [];
  for (const raw of body.lines || []) {
    const qty = round3(num(raw.quantity));
    if (!(qty > 0)) continue;
    const line = invoice.lines.id(raw.invoiceLine);
    if (!line) throw new HttpError(400, "A line does not belong to this invoice");
    const left = round3(line.quantity - line.returnedQty);
    if (qty > left + 1e-9) throw new HttpError(400, `${line.productName}: only ${left} ${line.unit} can still be returned`);
    if (["piece", "box", "slab", "set", "carton"].includes(line.unit) && !Number.isInteger(qty)) throw new HttpError(400, `${line.productName}: whole numbers only`);
    const share = qty / line.quantity;
    lines.push({
      invoiceLine: line._id, product: line.product, productName: line.productName, sku: line.sku, unit: line.unit,
      lotInfo: plainLotInfo(line.lotInfo), quantity: qty, condition: raw.condition === "damaged" ? "damaged" : "good",
      taxable: round2(line.taxable * share), taxAmount: round2(line.taxAmount * share), lineTotal: round2(line.lineTotal * share),
      costPrice: line.costPrice,
    });
  }
  if (!lines.length) throw new HttpError(400, "Enter the quantity coming back for at least one product");

  const taxable = round2(lines.reduce((s, l) => s + l.taxable, 0));
  const tax = round2(lines.reduce((s, l) => s + l.taxAmount, 0));
  const total = round2(taxable + tax);
  const half = round2(tax / 2);
  const totals = {
    gross: taxable, discount: 0, taxable, tax, charges: 0, roundOff: 0, grandTotal: total,
    cgst: invoice.taxType === "intra" ? half : 0, sgst: invoice.taxType === "intra" ? round2(tax - half) : 0, igst: invoice.taxType === "inter" ? tax : 0,
  };

  const creditToInvoice = round2(Math.min(Math.max(balanceDue(invoice), 0), total));
  const creditToAccount = round2(total - creditToInvoice);
  const refundAmount = invoice.customer ? round2(num(body.refund?.amount)) : creditToAccount; // walk-ins are always paid back
  if (refundAmount < 0 || refundAmount > creditToAccount + 0.005) {
    throw new HttpError(400, `Refund can be at most ${formatInr(creditToAccount)} (the rest reduces the unpaid bill)`);
  }
  const refundMethod = refundAmount > 0 ? body.refund?.method : "";
  if (refundAmount > 0 && !RECEIPT_METHODS.includes(refundMethod)) throw new HttpError(400, "Choose how the refund is paid");

  const type = refundAmount > 0 ? "sales.refund" : "sales.return";
  const check = await checkApproval(type, actor);
  const run = (fn) => (outerSession ? fn(outerSession) : withTransaction(fn));

  return run(async (session) => {
    const [ret] = await SalesReturnModel.create(
      [{
        number: await nextFyNumber("SRN", session),
        invoice: invoice._id, invoiceNumber: invoice.number, customer: invoice.customer, customerName: invoice.customerName,
        branch: invoice.branch, warehouse: invoice.warehouse, lines, totals, creditToInvoice, creditToAccount,
        refund: { amount: refundAmount, method: refundMethod || "", reference: text(body.refund?.reference) },
        commissionReversal: round2((taxable * (invoice.commissionRate || 0)) / 100),
        reason, status: "pending_approval", delivery: body.delivery || null, createdBy: actor._id, createdByName: actor.name,
      }],
      { session }
    );
    if (check.needed) {
      const proposedValue = { Invoice: invoice.number, Customer: invoice.customerName };
      lines.forEach((l, i) => {
        proposedValue[`${i + 1}. ${l.productName} · ${lotLabel(l.lotInfo)}`] = `${l.quantity} ${l.unit} back (${l.condition}) = ${formatInr(l.lineTotal)}`;
      });
      proposedValue["Credit note"] = formatInr(total);
      if (refundAmount > 0) proposedValue["Refund paid out"] = `${formatInr(refundAmount)} by ${refundMethod}`;
      const approval = await submitApproval({
        request, rule: check.rule, type, entityType: "SalesReturn", entityId: ret._id,
        title: `${refundAmount > 0 ? "Refund" : "Return"} on ${invoice.number} · ${invoice.customerName}`,
        summary: `${ret.number} · ${lines.length} line(s) · ${formatInr(total)}`,
        proposedValue, payload: { returnId: ret._id }, amount: total, reason, branch: invoice.branch, session,
      });
      ret.approval = approval._id;
      await ret.save({ session });
    } else {
      await applySalesReturn({ ret, actor, session });
    }
    return ret;
  });
}

export async function applySalesReturn({ ret, actor, approver = null, session }) {
  const invoice = await SalesInvoiceModel.findById(ret.invoice).session(session);
  if (!["unpaid", "partially_paid", "paid"].includes(invoice.status)) throw new HttpError(409, "The invoice was cancelled meanwhile");
  const warehouse = await WarehouseModel.findById(ret.warehouse).session(session);
  const ref = { type: "SalesReturn", id: ret._id, number: ret.number };

  for (const line of ret.lines) {
    const invLine = invoice.lines.id(line.invoiceLine);
    if (line.quantity > round3(invLine.quantity - invLine.returnedQty) + 1e-9) throw new HttpError(409, `${line.productName} was already returned meanwhile`);
    const product = await ProductModel.findById(line.product).select("name units pricing").session(session);
    const lot = await getOrCreateLot({ product, warehouse, info: { ...plainLotInfo(line.lotInfo), condition: line.condition }, session });
    await postMovement({
      lotId: lot._id, delta: line.quantity, type: "sales_return_in", unitCost: line.costPrice, product, warehouse, ref,
      reason: `Returned on ${invoice.number} (${line.condition}): ${ret.reason}`, actor, approver, session,
    });
    invLine.returnedQty = round3(invLine.returnedQty + line.quantity);
  }

  // Split the credit again: payments may have arrived while waiting for approval.
  const creditToInvoice = round2(Math.min(Math.max(balanceDue(invoice), 0), ret.totals.grandTotal));
  const creditToAccount = round2(ret.totals.grandTotal - creditToInvoice);
  if (ret.refund.amount > creditToAccount + 0.005) {
    throw new HttpError(409, `The invoice balance changed: refund now up to ${formatInr(creditToAccount)}. Cancel and create the return again.`);
  }
  ret.creditToInvoice = creditToInvoice;
  ret.creditToAccount = creditToAccount;

  invoice.creditedAmount = round2(invoice.creditedAmount + creditToInvoice);
  invoice.returnedAmount = round2(invoice.returnedAmount + ret.totals.grandTotal);
  invoice.commissionAmount = Math.max(0, round2(invoice.commissionAmount - ret.commissionReversal));
  invoice.returnStatus = invoice.lines.every((l) => l.returnedQty >= l.quantity - 1e-9) ? "full" : "partial";
  setPaymentStatus(invoice);
  await invoice.save({ session });

  await postCustomerLedger({
    customer: ret.customer, type: "return", credit: ret.totals.grandTotal, ref,
    narration: `Credit note ${ret.number} on ${invoice.number}`, actor: approver || actor, session,
  });
  if (ret.refund.amount > 0) {
    await postCustomerLedger({
      customer: ret.customer, type: "refund", debit: ret.refund.amount, ref,
      narration: `Refund ${ret.refund.method}${ret.refund.reference ? ` ${ret.refund.reference}` : ""}`, actor: approver || actor, session,
    });
  }

  ret.status = "completed";
  ret.completedAt = new Date();
  await ret.save({ session });
}

// ═════════════════════════════ CUSTOMER CREDIT LIMIT ═════════════════════════════

export async function requestCreditLimit(request, customer, newLimit, reason, session = null) {
  const actor = request.erpUser;
  const check = await checkApproval("customer.credit_limit", actor);
  if (!check.needed) {
    customer.creditLimit = newLimit;
    customer.pendingCreditLimit = null;
    customer.creditApproval = null;
    return { applied: true, note: check.note };
  }
  const balance = (await customerBalances([customer._id], session)).get(String(customer._id))?.balance || 0;
  const approval = await submitApproval({
    request, rule: check.rule, type: "customer.credit_limit", entityType: "Customer", entityId: customer._id,
    title: `Credit limit for ${customer.name}`, summary: `${formatInr(customer.creditLimit)} → ${formatInr(newLimit)}`,
    previousValue: { "Credit limit": formatInr(customer.creditLimit), "Currently owes": formatInr(balance) },
    proposedValue: { "Credit limit": formatInr(newLimit), "Currently owes": formatInr(balance), "Payment terms": `${customer.paymentTermsDays} days` },
    payload: { customerId: customer._id, newLimit }, amount: newLimit, reason, session,
  });
  customer.pendingCreditLimit = newLimit;
  customer.creditApproval = approval._id;
  return { applied: false, approval };
}

// ═════════════════════════════ APPROVAL HANDLERS ═════════════════════════════

// Sales orders (Phase 6) reuse the "sales.discount" rule. The engine allows one handler
// per type, so orderService registers its handler here and we pass order requests on.
let orderDiscountHandler = null;
export function setOrderDiscountHandler(handler) {
  orderDiscountHandler = handler;
}
const wrapHandler = (forOrder, handler) =>
  Object.fromEntries(Object.entries(handler).map(([event, fn]) => [event, forOrder(event, fn)]));

async function releaseInvoiceReservations(invoice, session) {
  for (const line of invoice.lines) await releaseStock({ lotId: line.lot, quantity: line.quantity, session });
}

export function registerSalesApprovalHandlers() {
  const loadInvoice = async (approval, session) => {
    const inv = await SalesInvoiceModel.findById(approval.payload?.invoiceId || approval.entityId).session(session);
    if (!inv) throw new HttpError(404, "The invoice for this request no longer exists");
    return inv;
  };
  const closeInvoice = (status) => async ({ approval, session }) => {
    const inv = await loadInvoice(approval, session);
    await releaseInvoiceReservations(inv, session);
    inv.status = status;
    await inv.save({ session });
    if (inv.quotation) await SalesQuotationModel.updateOne({ _id: inv.quotation }, { $set: { status: "open", invoice: null } }, { session });
  };

  const forOrder = (event, fallback) => async (args) => {
    if (args.approval.entityType === "SalesOrder" && orderDiscountHandler?.[event]) return orderDiscountHandler[event](args);
    return fallback(args);
  };
  registerApprovalHandler("sales.discount", wrapHandler(forOrder, {
    async onApproved({ approval, actor, session }) {
      const inv = await loadInvoice(approval, session);
      const requester = { _id: approval.submittedBy, name: approval.submittedByName };
      await postInvoice({ invoice: inv, actor: requester, approver: actor, fromReservation: true, session });
    },
    onRejected: closeInvoice("rejected"),
    async onChangesRequested({ approval, session }) {
      const inv = await loadInvoice(approval, session);
      inv.status = "changes_requested";
      await inv.save({ session });
    },
    onCancelled: closeInvoice("cancelled"),
  }));

  const loadReturn = async (approval, session) => {
    const ret = await SalesReturnModel.findById(approval.payload?.returnId || approval.entityId).session(session);
    if (!ret) throw new HttpError(404, "The return for this request no longer exists");
    return ret;
  };
  const returnStatus = (status) => async ({ approval, session }) => {
    const ret = await loadReturn(approval, session);
    ret.status = status;
    await ret.save({ session });
  };
  const returnHandler = {
    async onApproved({ approval, actor, session }) {
      const ret = await loadReturn(approval, session);
      await applySalesReturn({ ret, actor: { _id: approval.submittedBy, name: approval.submittedByName }, approver: actor, session });
    },
    onRejected: returnStatus("rejected"),
    onChangesRequested: returnStatus("changes_requested"),
    onCancelled: returnStatus("cancelled"),
  };
  registerApprovalHandler("sales.return", returnHandler);
  registerApprovalHandler("sales.refund", returnHandler);

  const clearCredit = async ({ approval, session }) => {
    await CustomerModel.updateOne({ _id: approval.payload.customerId, creditApproval: approval._id }, { $set: { pendingCreditLimit: null, creditApproval: null } }, { session });
  };
  registerApprovalHandler("customer.credit_limit", {
    async onApproved({ approval, session }) {
      await CustomerModel.updateOne(
        { _id: approval.payload.customerId },
        { $set: { creditLimit: approval.payload.newLimit, pendingCreditLimit: null, creditApproval: null } },
        { session }
      );
    },
    onRejected: clearCredit,
    onChangesRequested: clearCredit,
    onCancelled: clearCredit,
  });
}

export { balanceDue };
