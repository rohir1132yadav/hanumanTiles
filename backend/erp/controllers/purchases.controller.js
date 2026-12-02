import mongoose from "mongoose";
import {
  PurchaseRequisitionModel, SupplierQuotationModel, PurchaseOrderModel, GoodsReceiptModel,
  PurchaseInvoiceModel, SupplierPaymentModel, PurchaseReturnModel,
} from "../models/purchase.models.js";
import { HttpError, ok } from "../utils/http.js";
import { logAudit } from "../utils/audit.js";
import { getPagination, paginated, escapeRegex } from "../utils/pagination.js";
import { branchFilter, assertBranchAccess, canAccessBranch } from "../utils/branchScope.js";
import { cancelApproval } from "../services/approvalEngine.js";
import { formatInr } from "../utils/money.js";
import * as purchase from "../services/purchaseService.js";

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));

// Shared list filters: status, supplier, number search, date range
function listFilter(request, { dateField = "createdAt", branchField = "branch" } = {}) {
  const q = request.query;
  const filter = branchField ? { ...branchFilter(request, branchField) } : {};
  if (q.status) filter.status = q.status.includes(",") ? { $in: q.status.split(",") } : q.status;
  if (isId(q.supplier)) filter.supplier = q.supplier;
  if (q.search) filter.number = new RegExp(escapeRegex(q.search), "i");
  if (q.from || q.to) {
    filter[dateField] = {};
    if (q.from && !Number.isNaN(new Date(q.from).getTime())) filter[dateField].$gte = new Date(q.from);
    if (q.to && !Number.isNaN(new Date(q.to).getTime())) filter[dateField].$lte = new Date(`${q.to}T23:59:59.999Z`);
  }
  return filter;
}

async function pagedList(request, response, Model, { populate = [], select = "", sort = { createdAt: -1 }, dateField, branchField, map } = {}) {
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

const audit = (request, action, doc, description, status = "success") =>
  logAudit(request, { action, module: "purchases", entityType: doc.constructor?.modelName || "", entityId: doc._id, description, status });

// ═════════════════════════════ REQUISITIONS ═════════════════════════════

export const listRequisitions = (request, response) =>
  pagedList(request, response, PurchaseRequisitionModel, {
    select: "-lines.note", populate: [["warehouse", "name code"]],
    map: (r) => ({ ...r, lineCount: r.lines.length, lines: undefined }),
  });

export async function getRequisition(request, response) {
  const doc = await findDoc(request, PurchaseRequisitionModel, request.params.id, "purchase request", [
    ["warehouse", "name code"], ["branch", "name code"], ["preferredSupplier", "name"], ["approval", "requestNumber status history levels currentLevel"],
  ]);
  const [quotations, orders] = await Promise.all([
    SupplierQuotationModel.find({ requisition: doc._id }).populate("supplier", "name").sort({ total: 1 }).lean(),
    PurchaseOrderModel.find({ requisition: doc._id }).select("number status supplierName totals.grandTotal createdAt").sort({ createdAt: -1 }).lean(),
  ]);
  return ok(response, { ...doc, quotations, orders });
}

export async function postRequisition(request, response) {
  const doc = await purchase.createRequisition(request, request.body || {});
  await audit(request, "purchase.request_create", doc, `Raised purchase request ${doc.number} (${doc.lines.length} product(s), est. ${formatInr(doc.estimatedTotal)})`, doc.status === "approved" ? "success" : "pending");
  return ok(response, { _id: doc._id, number: doc.number, status: doc.status },
    doc.status === "approved" ? `${doc.number} approved` : `${doc.number} sent for approval`, 201);
}

export async function patchRequisition(request, response) {
  await findDoc(request, PurchaseRequisitionModel, request.params.id, "purchase request");
  const doc = await purchase.resubmitRequisition(request, request.params.id, request.body || {});
  await audit(request, "purchase.request_resubmit", doc, `Resubmitted ${doc.number}`, "pending");
  return ok(response, { _id: doc._id, status: doc.status }, `${doc.number} resubmitted`);
}

export async function postCancelRequisition(request, response) {
  const doc = await purchase.cancelRequisition(request, request.params.id, request.body?.reason);
  await audit(request, "purchase.request_cancel", doc, `Cancelled ${doc.number}`);
  return ok(response, { _id: doc._id, status: doc.status }, `${doc.number} cancelled`);
}

// ═════════════════════════════ QUOTATIONS ═════════════════════════════

export async function postQuotation(request, response) {
  const doc = await purchase.createQuotation(request, request.body || {});
  await audit(request, "purchase.quotation_add", doc, `Recorded quotation ${doc.number} from ${doc.supplierName} (${formatInr(doc.total)})`);
  return ok(response, { _id: doc._id, number: doc.number }, `Quotation ${doc.number} recorded`, 201);
}

export async function postRejectQuotation(request, response) {
  if (!isId(request.params.id)) throw new HttpError(400, "Invalid quotation");
  const doc = await SupplierQuotationModel.findById(request.params.id);
  if (!doc) throw new HttpError(404, "Quotation not found");
  if (doc.status === "selected") throw new HttpError(409, "This quotation was already used for an order");
  doc.status = "rejected";
  await doc.save();
  await audit(request, "purchase.quotation_reject", doc, `Rejected quotation ${doc.number} from ${doc.supplierName}`);
  return ok(response, null, "Quotation rejected");
}

export async function getComparison(request, response) {
  if (!isId(request.params.id)) throw new HttpError(400, "Invalid purchase request");
  const requisition = await PurchaseRequisitionModel.findById(request.params.id).lean();
  if (!requisition) throw new HttpError(404, "Purchase request not found");
  assertBranchAccess(request, requisition.branch);
  return ok(response, await purchase.compareQuotations(requisition));
}

export async function getQuotation(request, response) {
  if (!isId(request.params.id)) throw new HttpError(400, "Invalid quotation");
  const doc = await SupplierQuotationModel.findById(request.params.id).populate("supplier", "name").lean();
  if (!doc) throw new HttpError(404, "Quotation not found");
  return ok(response, doc);
}

// ═════════════════════════════ PURCHASE ORDERS ═════════════════════════════

export const listOrders = (request, response) =>
  pagedList(request, response, PurchaseOrderModel, {
    select: "number supplierName status orderDate expectedDate totals.grandTotal warehouse lines.quantity lines.receivedQty lines.invoicedQty createdAt",
    populate: [["warehouse", "name code"]], dateField: "orderDate",
    map: (po) => {
      const ordered = po.lines.reduce((s, l) => s + l.quantity, 0);
      const received = po.lines.reduce((s, l) => s + l.receivedQty, 0);
      const overdue = po.expectedDate && ["approved", "partially_received"].includes(po.status) && new Date(po.expectedDate) < new Date();
      return { ...po, lineCount: po.lines.length, receivedPercent: ordered ? Math.round((received / ordered) * 100) : 0, overdue: Boolean(overdue), lines: undefined };
    },
  });

export async function getOrder(request, response) {
  const po = await findDoc(request, PurchaseOrderModel, request.params.id, "purchase order", [
    ["supplier", "name code companyName gstin address phone email paymentTermsDays"],
    ["warehouse", "name code address locations"],
    ["branch", "name code address gstin phone"],
    ["requisition", "number"],
    ["quotation", "number supplierRef"],
    ["approval", "requestNumber status history"],
  ]);
  const [receipts, invoices, returns] = await Promise.all([
    GoodsReceiptModel.find({ purchaseOrder: po._id }).sort({ receivedAt: -1 }).lean(),
    PurchaseInvoiceModel.find({ purchaseOrder: po._id }).select("number supplierInvoiceNumber invoiceDate dueDate totals.grandTotal paidAmount status matchIssues").sort({ invoiceDate: -1 }).lean(),
    PurchaseReturnModel.find({ purchaseOrder: po._id }).select("number status totals.grandTotal createdAt reason").sort({ createdAt: -1 }).lean(),
  ]);
  return ok(response, {
    ...po,
    receipts, invoices, returns,
    canReceive: ["approved", "partially_received"].includes(po.status) && canAccessBranch(request, po.branch._id),
  });
}

export async function postOrder(request, response) {
  const { po, creditWarning, needsApproval } = await purchase.createPurchaseOrder(request, request.body || {});
  await audit(request, "purchase.order_create", po, `Created ${po.number} for ${po.supplierName} (${formatInr(po.totals.grandTotal)})`, needsApproval ? "pending" : "success");
  return ok(response, { _id: po._id, number: po.number, status: po.status, creditWarning },
    `${po.number} ${needsApproval ? "sent for approval" : "approved"}${creditWarning ? ". Warning: over the supplier's credit limit." : ""}`, 201);
}

export async function patchOrder(request, response) {
  await findDoc(request, PurchaseOrderModel, request.params.id, "purchase order");
  const po = await purchase.resubmitPurchaseOrder(request, request.params.id, request.body || {});
  await audit(request, "purchase.order_resubmit", po, `Resubmitted ${po.number}`, "pending");
  return ok(response, { _id: po._id, status: po.status }, `${po.number} resubmitted`);
}

export async function postCancelOrder(request, response) {
  const po = await purchase.cancelPurchaseOrder(request, request.params.id, request.body?.reason);
  await audit(request, "purchase.order_cancel", po, `Cancelled ${po.number}`);
  return ok(response, { _id: po._id, status: po.status }, `${po.number} cancelled`);
}

export async function postCloseOrder(request, response) {
  const po = await purchase.closePurchaseOrder(request, request.params.id, request.body?.reason);
  await audit(request, "purchase.order_close", po, `Closed ${po.number}: ${po.closedReason}`);
  return ok(response, { _id: po._id, status: po.status }, `${po.number} closed`);
}

// ═════════════════════════════ GOODS RECEIPTS ═════════════════════════════

export const listReceipts = (request, response) =>
  pagedList(request, response, GoodsReceiptModel, {
    select: "number poNumber purchaseOrder supplier receivedAt totalValue lines.acceptedQty lines.rejectedQty warehouse createdByName",
    populate: [["warehouse", "name code"], ["supplier", "name"]], sort: { receivedAt: -1 }, dateField: "receivedAt",
    map: (g) => ({
      ...g,
      accepted: g.lines.reduce((s, l) => s + l.acceptedQty, 0),
      rejected: g.lines.reduce((s, l) => s + l.rejectedQty, 0),
      lines: undefined,
    }),
  });

export async function getReceipt(request, response) {
  return ok(response, await findDoc(request, GoodsReceiptModel, request.params.id, "goods receipt", [["warehouse", "name code"], ["supplier", "name"], ["branch", "name"]]));
}

export async function postReceipt(request, response) {
  const { grn, po } = await purchase.receiveGoods(request, request.params.id, request.body || {});
  const rejected = grn.lines.reduce((s, l) => s + l.rejectedQty, 0);
  await audit(request, "purchase.grn", grn,
    `Received ${grn.number} on ${po.number}: ${grn.lines.length} line(s), value ${formatInr(grn.totalValue)}${rejected ? `, ${rejected} rejected` : ""}`);
  return ok(response, { _id: grn._id, number: grn.number, poStatus: po.status },
    `${grn.number} recorded. Stock updated${po.status === "received" ? "; the order is fully received" : ""}.`, 201);
}

// ═════════════════════════════ SUPPLIER BILLS ═════════════════════════════

export const listInvoices = (request, response) => {
  const now = new Date();
  return pagedList(request, response, PurchaseInvoiceModel, {
    select: "-lines", sort: { invoiceDate: -1 }, dateField: "invoiceDate",
    map: (i) => ({
      ...i,
      due: Math.round((i.totals.grandTotal - i.paidAmount) * 100) / 100,
      overdue: ["unpaid", "partially_paid"].includes(i.status) && new Date(i.dueDate) < now,
    }),
  });
};

export async function getInvoice(request, response) {
  const doc = await findDoc(request, PurchaseInvoiceModel, request.params.id, "bill", [["supplier", "name gstin"]]);
  const payments = await SupplierPaymentModel.find({ "allocations.invoice": doc._id, status: "paid" }).select("number paymentDate method reference allocations").lean();
  return ok(response, {
    ...doc,
    due: Math.round((doc.totals.grandTotal - doc.paidAmount) * 100) / 100,
    payments: payments.map((p) => ({ ...p, amount: p.allocations.find((a) => String(a.invoice) === String(doc._id))?.amount || 0, allocations: undefined })),
  });
}

export async function postInvoice(request, response) {
  const invoice = await purchase.createInvoice(request, request.params.id, request.body || {});
  await audit(request, "purchase.bill", invoice,
    `Recorded bill ${invoice.supplierInvoiceNumber} (${invoice.number}) for ${formatInr(invoice.totals.grandTotal)}${invoice.matchIssues.length ? ` with ${invoice.matchIssues.length} price difference(s)` : ""}`,
    invoice.matchIssues.length ? "failed" : "success");
  return ok(response, { _id: invoice._id, number: invoice.number, matchIssues: invoice.matchIssues },
    invoice.matchIssues.length ? `${invoice.number} recorded with price differences. Check before paying.` : `${invoice.number} recorded`, 201);
}

export async function postCancelInvoice(request, response) {
  const invoice = await purchase.cancelInvoice(request, request.params.id, request.body?.reason);
  await audit(request, "purchase.bill_cancel", invoice, `Cancelled bill ${invoice.number}: ${invoice.cancelledReason}`);
  return ok(response, { _id: invoice._id, status: invoice.status }, `${invoice.number} cancelled`);
}

// ═════════════════════════════ PAYMENTS ═════════════════════════════

export const listPayments = (request, response) =>
  pagedList(request, response, SupplierPaymentModel, { sort: { paymentDate: -1, createdAt: -1 }, dateField: "paymentDate", branchField: null });

export async function getPayment(request, response) {
  return ok(response, await findDoc(request, SupplierPaymentModel, request.params.id, "payment", [["supplier", "name bank"], ["approval", "requestNumber status history"]]));
}

export async function postPayment(request, response) {
  const payment = await purchase.createPayment(request, request.body || {});
  await audit(request, "purchase.payment", payment,
    `${payment.status === "paid" ? "Paid" : "Requested payment of"} ${formatInr(payment.amount)} to ${payment.supplierName} (${payment.number})`,
    payment.status === "paid" ? "success" : "pending");
  return ok(response, { _id: payment._id, number: payment.number, status: payment.status },
    payment.status === "paid" ? `${payment.number} recorded and applied to bills` : `${payment.number} sent for approval`, 201);
}

export async function postCancelPayment(request, response) {
  const doc = await findDoc(request, SupplierPaymentModel, request.params.id, "payment");
  if (!["pending_approval", "changes_requested"].includes(doc.status) || !doc.approval) throw new HttpError(409, "Only payments waiting for approval can be cancelled");
  await cancelApproval(request, doc.approval, request.body?.reason);
  return ok(response, { _id: doc._id, status: "cancelled" }, `${doc.number} cancelled`);
}

// ═════════════════════════════ RETURNS ═════════════════════════════

export const listReturns = (request, response) =>
  pagedList(request, response, PurchaseReturnModel, { select: "-lines.lotInfo", populate: [["warehouse", "name code"]], map: (r) => ({ ...r, lineCount: r.lines.length, lines: undefined }) });

export async function getReturn(request, response) {
  return ok(response, await findDoc(request, PurchaseReturnModel, request.params.id, "purchase return", [["warehouse", "name code"], ["supplier", "name"], ["approval", "requestNumber status history"]]));
}

export async function postReturn(request, response) {
  const ret = await purchase.createPurchaseReturn(request, request.body || {});
  await audit(request, "purchase.return", ret,
    `${ret.status === "completed" ? "Returned" : "Requested return of"} goods to ${ret.supplierName} (${ret.number}, ${formatInr(ret.totals.grandTotal)})`,
    ret.status === "completed" ? "success" : "pending");
  return ok(response, { _id: ret._id, number: ret.number, status: ret.status },
    ret.status === "completed" ? `${ret.number} completed: stock reduced and debit note recorded` : `${ret.number} sent for approval`, 201);
}

export async function postCancelReturn(request, response) {
  const doc = await findDoc(request, PurchaseReturnModel, request.params.id, "purchase return");
  if (!["pending_approval", "changes_requested"].includes(doc.status) || !doc.approval) throw new HttpError(409, "Only returns waiting for approval can be cancelled");
  await cancelApproval(request, doc.approval, request.body?.reason);
  return ok(response, { _id: doc._id, status: "cancelled" }, `${doc.number} cancelled`);
}
