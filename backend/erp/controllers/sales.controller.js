import mongoose from "mongoose";
import ProductModel from "../models/product.model.js";
import StockLotModel from "../models/stockLot.model.js";
import {
  SalesQuotationModel, SalesInvoiceModel, CustomerReceiptModel, SalesReturnModel,
} from "../models/sales.models.js";
import { HttpError, ok } from "../utils/http.js";
import { logAudit } from "../utils/audit.js";
import { getPagination, paginated, escapeRegex } from "../utils/pagination.js";
import { branchFilter, assertBranchAccess } from "../utils/branchScope.js";
import { formatInr } from "../utils/money.js";
import { stockUnitPricing } from "../services/pricing.js";
import { lotLabel, round2, round3 } from "../services/stockService.js";
import { cancelApproval } from "../services/approvalEngine.js";
import * as sales from "../services/salesService.js";

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));
const audit = (request, action, doc, description, status = "success") =>
  logAudit(request, { action, module: "sales", entityType: doc.constructor?.modelName || "", entityId: doc._id, description, status });

function listFilter(request, { dateField = "createdAt", branchField = "branch" } = {}) {
  const q = request.query;
  const filter = branchField ? { ...branchFilter(request, branchField) } : {};
  if (q.status) filter.status = q.status.includes(",") ? { $in: q.status.split(",") } : q.status;
  if (isId(q.customer)) filter.customer = q.customer;
  if (isId(q.salesperson)) filter.salesperson = q.salesperson;
  if (q.mine === "1") filter.salesperson = request.erpUser._id;
  if (q.channel) filter.channel = q.channel;
  if (q.search) {
    const regex = new RegExp(escapeRegex(q.search), "i");
    filter.$or = [{ number: regex }, { customerName: regex }, { customerMobile: regex }];
  }
  if (q.from || q.to) {
    filter[dateField] = {};
    if (q.from && !Number.isNaN(new Date(q.from).getTime())) filter[dateField].$gte = new Date(q.from);
    if (q.to && !Number.isNaN(new Date(q.to).getTime())) filter[dateField].$lte = new Date(`${q.to}T23:59:59.999Z`);
  }
  return filter;
}

async function pagedList(request, response, Model, { select = "", sort = { createdAt: -1 }, dateField, branchField, map, populate = [] } = {}) {
  const { page, limit, skip } = getPagination(request.query);
  const filter = listFilter(request, { dateField, branchField });
  let query = Model.find(filter).select(select).sort(sort).skip(skip).limit(limit).lean();
  for (const p of populate) query = query.populate(...p);
  const [items, total] = await Promise.all([query, Model.countDocuments(filter)]);
  return ok(response, paginated(map ? items.map(map) : items, total, page, limit));
}

async function findDoc(request, Model, id, label, populate = []) {
  if (!isId(id)) throw new HttpError(400, `Invalid ${label}`);
  let query = Model.findById(id).lean();
  for (const p of populate) query = query.populate(...p);
  const doc = await query;
  if (!doc) throw new HttpError(404, `${label[0].toUpperCase()}${label.slice(1)} not found`);
  if (doc.branch) assertBranchAccess(request, doc.branch?._id || doc.branch);
  return doc;
}

// ═════════════════════════════ POS LOOKUP ═════════════════════════════

/**
 * GET /api/erp/sales/lookup?code=<barcode or SKU>&q=<name>&warehouse=
 * Returns products with prices per stock unit and the batches/shades available in the warehouse.
 */
export async function lookupProducts(request, response) {
  const { code, q, warehouse } = request.query;
  const select = "name sku barcode hsnCode units pricing tileSpecs stoneSpecs images status";
  let products = [];
  if (code) {
    const exact = String(code).trim();
    products = await ProductModel.find({ deletedAt: null, status: "active", $or: [{ barcode: exact }, { sku: exact.toUpperCase() }] }).select(select).limit(1).lean();
  } else if (q && String(q).trim().length >= 2) {
    const regex = new RegExp(escapeRegex(String(q).trim()), "i");
    products = await ProductModel.find({ deletedAt: null, status: "active", $or: [{ name: regex }, { sku: regex }, { collectionName: regex }] }).select(select).limit(12).lean();
  }

  const lots = isId(warehouse) && products.length
    ? await StockLotModel.find({ warehouse, product: { $in: products.map((p) => p._id) }, condition: "good", $expr: { $gt: [{ $subtract: ["$quantity", "$reserved"] }, 0] } })
      .sort({ shadeNumber: 1, batchNumber: 1 })
      .lean()
    : [];

  return ok(response, products.map((p) => ({
    _id: p._id, name: p.name, sku: p.sku, barcode: p.barcode, hsnCode: p.hsnCode,
    unit: p.units?.base || "piece",
    image: p.images?.find((i) => i.isPrimary)?.url || p.images?.[0]?.url || "",
    pricing: stockUnitPricing(p),
    tile: { sqftPerBox: p.tileSpecs?.sqftPerBox || null, sqmPerBox: p.tileSpecs?.sqmPerBox || null, piecesPerBox: p.tileSpecs?.piecesPerBox || null, size: p.tileSpecs?.size || "" },
    lots: lots
      .filter((l) => String(l.product) === String(p._id))
      .map((l) => ({ _id: l._id, label: lotLabel(l), shadeNumber: l.shadeNumber, batchNumber: l.batchNumber, available: round3(l.quantity - l.reserved) })),
  })));
}

// ═════════════════════════════ QUOTATIONS ═════════════════════════════

export const listQuotations = (request, response) =>
  pagedList(request, response, SalesQuotationModel, {
    select: "-lines", dateField: "quotationDate", populate: [["customer", "name mobile"]],
    map: (q) => ({ ...q, expired: q.status === "open" && q.validUntil && new Date(q.validUntil) < new Date() }),
  });

export async function getQuotation(request, response) {
  return ok(response, await findDoc(request, SalesQuotationModel, request.params.id, "quotation", [
    ["customer", "name businessName mobile gstin billingAddress priceLevel"], ["branch", "name address gstin phone"], ["invoice", "number"],
  ]));
}

export async function postQuotation(request, response) {
  const doc = await sales.createQuotation(request, request.body || {});
  await audit(request, "sales.quotation", doc, `Created quotation ${doc.number} (${formatInr(doc.totals.grandTotal)})`);
  return ok(response, { _id: doc._id, number: doc.number }, `Quotation ${doc.number} created`, 201);
}

export async function postQuotationStatus(request, response) {
  const doc = await SalesQuotationModel.findById(request.params.id);
  if (!doc) throw new HttpError(404, "Quotation not found");
  assertBranchAccess(request, doc.branch);
  if (doc.status !== "open") throw new HttpError(409, "Only open quotations can be closed");
  const status = request.body?.status === "lost" ? "lost" : "cancelled";
  doc.status = status;
  doc.lostReason = String(request.body?.reason || "").trim();
  await doc.save();
  await audit(request, `sales.quotation_${status}`, doc, `Marked quotation ${doc.number} as ${status}${doc.lostReason ? `: ${doc.lostReason}` : ""}`);
  return ok(response, { _id: doc._id, status }, `Quotation marked ${status}`);
}

// ═════════════════════════════ INVOICES ═════════════════════════════

export const listInvoices = (request, response) => {
  const now = new Date();
  return pagedList(request, response, SalesInvoiceModel, {
    select: "-lines -billingAddress -deliveryAddress", sort: { invoiceDate: -1 }, dateField: "invoiceDate",
    map: (i) => {
      const due = round2(i.totals.grandTotal - i.paidAmount - i.creditedAmount);
      return { ...i, due, overdue: ["unpaid", "partially_paid"].includes(i.status) && i.dueDate && new Date(i.dueDate) < now && due > 0.005 };
    },
  });
};

export async function getInvoice(request, response) {
  const inv = await findDoc(request, SalesInvoiceModel, request.params.id, "invoice", [
    ["branch", "name code address gstin phone email"], ["warehouse", "name code"], ["customer", "name businessName mobile code"],
    ["approval", "requestNumber status history"], ["quotation", "number"],
  ]);
  const [receipts, returns] = await Promise.all([
    CustomerReceiptModel.find({ "allocations.invoice": inv._id, status: "posted" }).select("number receiptDate method reference allocations").lean(),
    SalesReturnModel.find({ invoice: inv._id }).select("number status totals.grandTotal refund createdAt reason").sort({ createdAt: -1 }).lean(),
  ]);
  return ok(response, {
    ...inv,
    due: round2(inv.totals.grandTotal - inv.paidAmount - inv.creditedAmount),
    grossProfit: round2(inv.totals.taxable - inv.costTotal),
    receipts: receipts.map((r) => ({ ...r, amount: r.allocations.filter((a) => String(a.invoice) === String(inv._id)).reduce((s, a) => s + a.amount, 0), allocations: undefined })),
    returns,
  });
}

export async function postInvoice(request, response) {
  const { invoice, change, needsApproval, approvalReasons } = await sales.createInvoice(request, request.body || {});
  await audit(request, needsApproval ? "sales.invoice_discount_request" : "sales.invoice", invoice,
    `${needsApproval ? "Discount approval requested for" : "Created"} ${invoice.number} for ${invoice.customerName} (${formatInr(invoice.totals.grandTotal)})${invoice.mixedShades ? " - mixed shades allowed" : ""}`,
    needsApproval ? "pending" : "success");
  return ok(
    response,
    { _id: invoice._id, number: invoice.number, status: invoice.status, change, approvalReasons },
    needsApproval
      ? `${invoice.number} needs discount approval. Stock is held; collect payment after approval.`
      : `${invoice.number} saved${change > 0 ? `. Give ${formatInr(change)} change.` : ""}`,
    201
  );
}

export async function postCancelInvoice(request, response) {
  const inv = await sales.cancelInvoice(request, request.params.id, request.body?.reason);
  await audit(request, "sales.invoice_cancel", inv, `Cancelled ${inv.number}: ${inv.cancelledReason || request.body?.reason}`);
  return ok(response, { _id: inv._id, status: inv.status }, `${inv.number} cancelled. Stock is back; any money paid is kept as the customer's advance.`);
}

// ═════════════════════════════ RECEIPTS ═════════════════════════════

export const listReceipts = (request, response) =>
  pagedList(request, response, CustomerReceiptModel, { sort: { receiptDate: -1, createdAt: -1 }, dateField: "receiptDate", branchField: null });

export async function getReceipt(request, response) {
  return ok(response, await findDoc(request, CustomerReceiptModel, request.params.id, "receipt", [["customer", "name mobile"]]));
}

export async function postReceipt(request, response) {
  const receipt = await sales.createReceipt(request, request.body || {});
  await audit(request, "sales.receipt", receipt, `Received ${formatInr(receipt.amount)} from ${receipt.customerName} (${receipt.number})`);
  return ok(response, { _id: receipt._id, number: receipt.number, unallocated: receipt.unallocated },
    `${receipt.number} saved${receipt.unallocated > 0 ? `; ${formatInr(receipt.unallocated)} kept as advance` : ""}`, 201);
}

export async function postCancelReceipt(request, response) {
  const receipt = await sales.cancelReceipt(request, request.params.id, request.body?.reason);
  await audit(request, "sales.receipt_cancel", receipt, `Cancelled receipt ${receipt.number}: ${receipt.cancelledReason}`);
  return ok(response, { _id: receipt._id, status: receipt.status }, `${receipt.number} cancelled`);
}

// ═════════════════════════════ RETURNS ═════════════════════════════

export const listReturns = (request, response) =>
  pagedList(request, response, SalesReturnModel, { select: "-lines.lotInfo", map: (r) => ({ ...r, lineCount: r.lines.length, lines: undefined }) });

export async function getReturn(request, response) {
  return ok(response, await findDoc(request, SalesReturnModel, request.params.id, "return", [["warehouse", "name"], ["approval", "requestNumber status history"]]));
}

export async function postReturn(request, response) {
  const ret = await sales.createSalesReturn(request, request.body || {});
  await audit(request, "sales.return", ret,
    `${ret.status === "completed" ? "Processed" : "Requested"} return ${ret.number} on ${ret.invoiceNumber} (${formatInr(ret.totals.grandTotal)}${ret.refund.amount ? `, refund ${formatInr(ret.refund.amount)}` : ""})`,
    ret.status === "completed" ? "success" : "pending");
  return ok(response, { _id: ret._id, number: ret.number, status: ret.status },
    ret.status === "completed" ? `${ret.number} done: stock back and credit note issued` : `${ret.number} sent for approval`, 201);
}

export async function postCancelReturn(request, response) {
  const doc = await findDoc(request, SalesReturnModel, request.params.id, "return");
  if (!["pending_approval", "changes_requested"].includes(doc.status) || !doc.approval) throw new HttpError(409, "Only returns waiting for approval can be cancelled");
  await cancelApproval(request, doc.approval._id || doc.approval, request.body?.reason);
  return ok(response, { _id: doc._id, status: "cancelled" }, `${doc.number} cancelled`);
}

// ═════════════════════════════ REPORTS ═════════════════════════════

// ── GET /api/erp/sales/reports/salespeople?from=&to= ── sales and commission per salesperson
export async function salespeopleReport(request, response) {
  const match = { ...branchFilter(request), status: { $in: ["unpaid", "partially_paid", "paid"] } };
  const from = request.query.from ? new Date(request.query.from) : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const to = request.query.to ? new Date(`${request.query.to}T23:59:59.999Z`) : new Date();
  match.invoiceDate = { $gte: from, $lte: to };
  if (match.branch) match.branch = { $in: match.branch.$in.map((id) => new mongoose.Types.ObjectId(id)) };

  const rows = await SalesInvoiceModel.aggregate([
    { $match: match },
    {
      $group: {
        _id: "$salesperson",
        name: { $first: "$salespersonName" },
        invoices: { $sum: 1 },
        sales: { $sum: "$totals.taxable" },
        billed: { $sum: "$totals.grandTotal" },
        returned: { $sum: "$returnedAmount" },
        cost: { $sum: "$costTotal" },
        commission: { $sum: "$commissionAmount" },
        discount: { $sum: "$discountValue" },
      },
    },
    { $sort: { sales: -1 } },
  ]);
  return ok(response, {
    from, to,
    rows: rows.map((r) => ({
      ...r, sales: round2(r.sales), billed: round2(r.billed), returned: round2(r.returned), commission: round2(r.commission),
      discount: round2(r.discount), grossProfit: round2(r.sales - r.cost),
    })),
  });
}
