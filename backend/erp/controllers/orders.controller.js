import mongoose from "mongoose";
import { SalesOrderModel, DeliveryModel, DriverModel } from "../models/delivery.models.js";
import { SalesInvoiceModel, SalesReturnModel } from "../models/sales.models.js";
import { HttpError, ok } from "../utils/http.js";
import { logAudit } from "../utils/audit.js";
import { getPagination, paginated, escapeRegex } from "../utils/pagination.js";
import { branchFilter, assertBranchAccess } from "../utils/branchScope.js";
import { formatInr } from "../utils/money.js";
import { round2 } from "../services/stockService.js";
import * as orders from "../services/orderService.js";

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));
const has = (request, p) => request.erpUser?.isSuperAdmin || request.erpPermissions?.has(p);
const audit = (request, action, doc, description, status = "success", module = "orders") =>
  logAudit(request, { action, module, entityType: doc.constructor?.modelName || "", entityId: doc._id, description, status });

function dateRange(q, field, filter) {
  if (!q.from && !q.to) return;
  filter[field] = {};
  if (q.from && !Number.isNaN(new Date(q.from).getTime())) filter[field].$gte = new Date(q.from);
  if (q.to && !Number.isNaN(new Date(q.to).getTime())) filter[field].$lte = new Date(`${q.to}T23:59:59.999Z`);
}

// ═════════════════════════════ ORDERS ═════════════════════════════

// GET /orders?status=&customer=&search=&from=&to=&mine=1&page=
export async function listOrders(request, response) {
  const q = request.query;
  const { page, limit, skip } = getPagination(q);
  const filter = { ...branchFilter(request) };
  if (q.status) filter.status = q.status.includes(",") ? { $in: q.status.split(",") } : q.status;
  if (isId(q.customer)) filter.customer = q.customer;
  if (q.mine === "1") filter.salesperson = request.erpUser._id;
  if (q.search) {
    const regex = new RegExp(escapeRegex(q.search), "i");
    filter.$or = [{ number: regex }, { customerName: regex }, { customerMobile: regex }];
  }
  dateRange(q, "orderDate", filter);
  const [items, total] = await Promise.all([
    SalesOrderModel.find(filter).sort({ orderDate: -1 }).skip(skip).limit(limit).lean(),
    SalesOrderModel.countDocuments(filter),
  ]);
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  return ok(response, paginated(items.map((o) => {
    const ordered = o.lines.reduce((s, l) => s + l.quantity, 0);
    const sent = o.lines.reduce((s, l) => s + l.dispatchedQty, 0);
    return {
      ...o, lines: undefined, lineCount: o.lines.length,
      progress: ordered > 0 ? Math.round((sent / ordered) * 100) : 0,
      overdue: orders.OPEN_STATUSES.includes(o.status) && o.expectedDate && new Date(o.expectedDate) < startOfToday,
    };
  }), total, page, limit));
}

export async function getOrder(request, response) {
  if (!isId(request.params.id)) throw new HttpError(400, "Invalid order");
  const order = await SalesOrderModel.findById(request.params.id)
    .populate("branch", "name code address gstin phone email")
    .populate("warehouse", "name code")
    .populate("customer", "name businessName mobile code creditLimit paymentTermsDays")
    .populate("approval", "requestNumber status history")
    .populate("quotation", "number")
    .lean();
  if (!order) throw new HttpError(404, "Order not found");
  assertBranchAccess(request, order.branch?._id || order.branch);
  const [deliveries, invoices] = await Promise.all([
    DeliveryModel.find({ order: order._id }).select("-lines.lotInfo").sort({ scheduledDate: 1, createdAt: 1 }).lean(),
    SalesInvoiceModel.find({ salesOrder: order._id }).select("number invoiceDate totals.grandTotal paidAmount creditedAmount status delivery").sort({ invoiceDate: 1 }).lean(),
  ]);
  return ok(response, {
    ...order,
    lines: order.lines.map((l) => ({ ...l, toSchedule: orders.toSchedule(l) })),
    deliveries,
    invoices: invoices.map((i) => ({ ...i, due: round2(i.totals.grandTotal - i.paidAmount - i.creditedAmount) })),
  });
}

export async function postOrder(request, response) {
  const { order, needsApproval } = await orders.createOrder(request, request.body || {});
  await audit(request, needsApproval ? "orders.discount_request" : "orders.create", order,
    `${needsApproval ? "Discount approval requested for" : "Booked"} order ${order.number} for ${order.customerName} (${formatInr(order.totals.grandTotal)})`,
    needsApproval ? "pending" : "success");
  return ok(response, { _id: order._id, number: order.number, status: order.status },
    needsApproval ? `${order.number} needs discount approval. The stock is held meanwhile.` : `${order.number} booked. Stock is reserved for this customer.`, 201);
}

export async function postCancelOrder(request, response) {
  const order = await orders.cancelOrder(request, request.params.id, request.body?.reason);
  await audit(request, "orders.cancel", order, `Cancelled order ${order.number}: ${request.body?.reason}`);
  return ok(response, { _id: order._id, status: order.status }, `${order.number} cancelled. Reserved stock is free again.`);
}

export async function postCloseOrder(request, response) {
  const order = await orders.closeOrder(request, request.params.id, request.body?.reason);
  await audit(request, "orders.close", order, `Closed order ${order.number}: ${order.closedReason}`);
  return ok(response, { _id: order._id, status: order.status }, `${order.number} closed. Stock that was not sent is free again.`);
}

// GET /orders/pending-deliveries
export async function pendingDeliveriesReport(request, response) {
  const scope = branchFilter(request);
  return ok(response, await orders.pendingDeliveries(scope));
}

// ═════════════════════════════ DELIVERIES ═════════════════════════════

export async function postSchedule(request, response) {
  const delivery = await orders.scheduleDelivery(request, request.params.id, request.body || {});
  await audit(request, "deliveries.schedule", delivery,
    `Planned ${delivery.number} for ${delivery.orderNumber} on ${delivery.scheduledDate.toISOString().slice(0, 10)}${delivery.vehicleNumber ? ` (${delivery.vehicleNumber})` : ""}`, "success", "deliveries");
  return ok(response, { _id: delivery._id, number: delivery.number }, `${delivery.number} planned`, 201);
}

// GET /deliveries?status=&date=&from=&to=&driver=&vehicle=&order=&mine=1&search=
export async function listDeliveries(request, response) {
  const q = request.query;
  const { page, limit, skip } = getPagination(q, 30);
  const filter = { ...branchFilter(request) };
  const own = await orders.ownDriverId(request);
  if (own) filter.driver = own;
  else if (q.mine === "1") {
    const me = await DriverModel.findOne({ user: request.erpUser._id }).select("_id").lean();
    filter.driver = me?._id || null;
  } else if (isId(q.driver)) filter.driver = q.driver;
  if (q.status) filter.status = q.status.includes(",") ? { $in: q.status.split(",") } : q.status;
  if (isId(q.vehicle)) filter.vehicle = q.vehicle;
  if (isId(q.order)) filter.order = q.order;
  if (q.date) {
    const d = new Date(q.date);
    if (!Number.isNaN(d.getTime())) filter.scheduledDate = { $gte: new Date(`${q.date}T00:00:00.000Z`), $lte: new Date(`${q.date}T23:59:59.999Z`) };
  } else dateRange(q, "scheduledDate", filter);
  if (q.search) {
    const regex = new RegExp(escapeRegex(q.search), "i");
    filter.$or = [{ number: regex }, { orderNumber: regex }, { customerName: regex }, { vehicleNumber: regex }, { driverName: regex }];
  }
  const [items, total] = await Promise.all([
    DeliveryModel.find(filter).select("-lines.lotInfo -pod.photos").sort({ scheduledDate: q.status === "delivered" ? -1 : 1, createdAt: 1 }).skip(skip).limit(limit).lean(),
    DeliveryModel.countDocuments(filter),
  ]);
  return ok(response, paginated(items.map((d) => ({
    ...d, lineCount: d.lines.length, totalQty: d.lines.reduce((s, l) => s + l.quantity, 0), lines: undefined,
  })), total, page, limit));
}

export async function getDelivery(request, response) {
  if (!isId(request.params.id)) throw new HttpError(400, "Invalid delivery");
  const manager = has(request, "deliveries.create");
  const query = DeliveryModel.findById(request.params.id)
    .populate("branch", "name code address gstin phone email")
    .populate("warehouse", "name code address")
    .populate("vehicle", "number type capacityKg ownership")
    .populate("driver", "name mobile licenceNumber")
    .populate("transporter", "name phone")
    .lean();
  if (manager) query.select("+confirmationCode");
  const delivery = await query;
  if (!delivery) throw new HttpError(404, "Delivery not found");
  assertBranchAccess(request, delivery.branch?._id || delivery.branch);
  const own = await orders.ownDriverId(request);
  if (own && String(delivery.driver?._id || delivery.driver || "") !== String(own)) throw new HttpError(403, "This delivery is assigned to another driver");
  const salesReturn = delivery.salesReturn ? await SalesReturnModel.findById(delivery.salesReturn).select("number status totals.grandTotal").lean() : null;
  return ok(response, {
    ...delivery,
    salesReturn,
    whatsapp: manager && delivery.status === "dispatched"
      ? { mobile: delivery.siteContact?.mobile || delivery.customerMobile, text: orders.whatsappMessage(delivery, delivery.confirmationCode) }
      : null,
  });
}

export async function patchDelivery(request, response) {
  const delivery = await orders.updateDelivery(request, request.params.id, request.body || {});
  await audit(request, "deliveries.update", delivery, `Changed ${delivery.number}: ${delivery.scheduledDate.toISOString().slice(0, 10)} ${delivery.slot} ${delivery.vehicleNumber} ${delivery.driverName}`.trim(), "success", "deliveries");
  return ok(response, { _id: delivery._id }, `${delivery.number} updated`);
}

export async function postPack(request, response) {
  const delivery = await orders.packDelivery(request, request.params.id, request.body || {});
  await audit(request, "deliveries.pack", delivery, `Loaded ${delivery.number}: ${delivery.packing.packages} package(s) by ${delivery.packing.packedBy}`, "success", "deliveries");
  return ok(response, { _id: delivery._id, status: delivery.status }, `${delivery.number} loaded`);
}

export async function postDispatch(request, response) {
  const result = await orders.dispatchDelivery(request, request.params.id, request.body || {});
  const { delivery, invoice, advanceUsed } = result;
  await audit(request, "deliveries.dispatch", delivery,
    `Dispatched ${delivery.number} in ${delivery.vehicleNumber} (${delivery.driverName}); invoice ${invoice.number} ${formatInr(invoice.totals.grandTotal)}${advanceUsed ? `, advance used ${formatInr(advanceUsed)}` : ""}`, "success", "deliveries");
  const manager = has(request, "deliveries.create");
  return ok(response, {
    _id: delivery._id, status: delivery.status, invoice: { _id: invoice._id, number: invoice.number, total: invoice.totals.grandTotal, status: invoice.status },
    advanceUsed,
    code: manager ? result.code : undefined,
    whatsapp: manager ? result.whatsapp : undefined,
  }, `${delivery.number} dispatched. Invoice ${invoice.number} created.`);
}

export async function postDeliver(request, response) {
  const delivery = await orders.deliverDelivery(request, request.params.id, request.body || {});
  const refused = delivery.lines.filter((l) => l.refusedQty > 0);
  await audit(request, "deliveries.deliver", delivery,
    `${delivery.number} delivered to ${delivery.pod.receivedBy}${delivery.pod.codeVerified ? " (code verified)" : ""}${refused.length ? `; refused: ${refused.map((l) => `${l.productName} ${l.refusedQty}`).join(", ")} → ${delivery.salesReturnNumber}` : ""}`,
    "success", "deliveries");
  return ok(response, { _id: delivery._id, status: delivery.status, salesReturnNumber: delivery.salesReturnNumber },
    refused.length ? `Delivered with refusals. Return ${delivery.salesReturnNumber} raised for the refused goods.` : "Delivered");
}

export async function postFail(request, response) {
  const delivery = await orders.failDelivery(request, request.params.id, request.body || {});
  await audit(request, "deliveries.fail", delivery, `${delivery.number} failed: ${delivery.failure.reason}; return ${delivery.salesReturnNumber}`, "success", "deliveries");
  return ok(response, { _id: delivery._id, status: delivery.status, salesReturnNumber: delivery.salesReturnNumber },
    `Marked failed. Return ${delivery.salesReturnNumber} brings the goods back.`);
}

export async function postCancelDelivery(request, response) {
  const delivery = await orders.cancelDelivery(request, request.params.id, request.body?.reason);
  await audit(request, "deliveries.cancel", delivery, `Cancelled ${delivery.number}: ${delivery.cancelledReason}`, "success", "deliveries");
  return ok(response, { _id: delivery._id, status: delivery.status }, `${delivery.number} cancelled. The goods stay reserved for the order.`);
}

// POST /uploads/delivery-photo
export async function uploadDeliveryPhoto(request, response) {
  if (!request.file) throw new HttpError(400, "Choose a photo to upload");
  return ok(response, { url: `/uploads/deliveries/${request.file.filename}` }, "Photo uploaded", 201);
}
