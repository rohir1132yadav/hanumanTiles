import mongoose from "mongoose";
import { randomInt } from "crypto";
import BranchModel from "../models/branch.model.js";
import WarehouseModel from "../models/warehouse.model.js";
import CustomerModel from "../../models/customer.model.js";
import { SalesInvoiceModel, SalesQuotationModel } from "../models/sales.models.js";
import {
  SalesOrderModel, DeliveryModel, VehicleModel, DriverModel, TransporterModel,
  OPEN_ORDER_STATUSES, OPEN_DELIVERY_STATUSES, VEHICLE_DOCS,
} from "../models/delivery.models.js";
import { reserveStock, releaseStock, lotLabel, round2, round3, plainLotInfo, INTEGER_UNITS } from "./stockService.js";
import { loadWarehouse } from "./inventoryService.js";
import { computeLine } from "./purchaseService.js";
import {
  buildSalesLines, cleanSalesCharges, computeSalesTotals, customerBalances, customerAdvance, loadCustomer,
  loadSalesperson, taxTypeFor, postInvoice, createSalesReturn, setOrderDiscountHandler,
} from "./salesService.js";
import { checkApproval, submitApproval, cancelApproval } from "./approvalEngine.js";
import { withTransaction } from "../utils/transaction.js";
import { nextFyNumber } from "../utils/sequence.js";
import { HttpError } from "../utils/http.js";
import { assertBranchAccess } from "../utils/branchScope.js";
import { formatInr } from "../utils/money.js";
import { notify } from "./notificationService.js";

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));
const num = (v, fallback = 0) => (v === "" || v === null || v === undefined || Number.isNaN(Number(v)) ? fallback : Number(v));
const text = (v) => String(v ?? "").trim();
const DAY = 24 * 60 * 60 * 1000;
const EPS = 1e-9;
const SLOTS = ["", "morning", "afternoon", "evening"];
export const EXPIRY_WARNING_DAYS = 30;

function parseDate(value, label, fallback = null) {
  if (!value) return fallback;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new HttpError(400, `${label} is not a valid date`);
  return d;
}

const has = (request, permission) => request.erpUser?.isSuperAdmin || request.erpPermissions?.has(permission);

/** Quantity of an order line that is still waiting to be put on a delivery. */
export const toSchedule = (l) => round3(l.quantity - l.scheduledQty - l.dispatchedQty - l.releasedQty);

// ═════════════════════════════ DRIVER SCOPE ═════════════════════════════

/**
 * A driver (someone without deliveries.create who is linked to a Driver record)
 * may only see and act on their own deliveries. Returns that Driver's id, or null.
 */
export async function ownDriverId(request) {
  if (has(request, "deliveries.create")) return null;
  const driver = await DriverModel.findOne({ user: request.erpUser._id }).select("_id").lean();
  return driver?._id || null;
}

async function assertCanActOn(request, delivery) {
  assertBranchAccess(request, delivery.branch);
  const own = await ownDriverId(request);
  if (own && String(delivery.driver || "") !== String(own)) throw new HttpError(403, "This delivery is assigned to another driver");
}

// ═════════════════════════════ ORDER STATUS ═════════════════════════════

/**
 * Works out where an open order stands from its lines and trips:
 * confirmed → processing (trip scheduled) → in_transit (truck out) → partially_delivered → delivered.
 * Call AFTER saving the delivery that changed.
 */
export async function refreshOrderStatus(order, session) {
  if (!OPEN_ORDER_STATUSES.includes(order.status)) return order.status;
  const trips = await DeliveryModel.find({ order: order._id, status: { $in: [...OPEN_DELIVERY_STATUSES, "dispatched"] } })
    .select("status").session(session).lean();
  const out = trips.some((t) => t.status === "dispatched");
  const waiting = trips.some((t) => OPEN_DELIVERY_STATUSES.includes(t.status));
  const allSent = order.lines.every((l) => l.dispatchedQty + l.releasedQty >= l.quantity - EPS);
  const anyDelivered = order.lines.some((l) => l.deliveredQty > 0);

  if (allSent && !out && !waiting) order.status = anyDelivered ? "delivered" : "closed";
  else if (out) order.status = "in_transit";
  else if (anyDelivered) order.status = "partially_delivered";
  else if (waiting) order.status = "processing";
  else order.status = "confirmed";
  return order.status;
}

// ═════════════════════════════ SALES ORDERS ═════════════════════════════

/** Money already promised on open orders that has not been invoiced yet. */
async function openOrderExposure(customerId, session = null) {
  const [row] = await SalesOrderModel.aggregate([
    { $match: { customer: new mongoose.Types.ObjectId(String(customerId)), status: { $in: [...OPEN_ORDER_STATUSES, "pending_approval", "changes_requested"] } } },
    { $group: { _id: null, total: { $sum: { $subtract: ["$totals.grandTotal", "$invoicedAmount"] } } } },
  ]).session(session);
  return round2(Math.max(row?.total || 0, 0));
}

/**
 * body: { warehouse, customer, salesperson, expectedDate, deliveryAddress, siteContact,
 *         lines: [{ product, lot, quantity, unitPrice?, discountPercent?, note? }],
 *         charges, allowMixedShades, quotation, notes, discountReason }
 */
export async function createOrder(request, body) {
  const actor = request.erpUser;
  const warehouse = await loadWarehouse(request, body.warehouse);
  const branch = await BranchModel.findById(warehouse.branch._id);
  if (!isId(body.customer)) throw new HttpError(400, "Orders are for registered customers. Choose or add the customer first.");
  const customer = await loadCustomer(body.customer);
  const salesperson = await loadSalesperson(body.salesperson, actor);

  const { lines, approvalReasons, discountValue, mixedShades } = await buildSalesLines({
    rawLines: body.lines, priceLevel: customer.priceLevel, warehouse,
  });

  if (mixedShades.length) {
    if (!body.allowMixedShades) {
      throw new HttpError(409, `${mixedShades.join(", ")}: lines come from different shades/batches. Confirm with the customer and tick "allow mixed shades".`);
    }
    if (!has(request, "sales.approve") && !has(request, "orders.approve")) {
      throw new HttpError(403, "Mixing shades of the same product needs a manager (sales or orders approve permission)");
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

  // Credit: what they owe now + other open orders + this order must fit in the limit.
  // An advance (receipt not yet used) makes the balance negative, so it counts automatically.
  const balance = (await customerBalances([customer._id])).get(String(customer._id))?.balance || 0;
  const exposure = await openOrderExposure(customer._id);
  const after = round2(balance + exposure + totals.grandTotal);
  if (after > customer.creditLimit + 0.005) {
    const short = round2(after - customer.creditLimit);
    throw new HttpError(409, customer.creditLimit > 0
      ? `Credit limit exceeded: ${customer.name} owes ${formatInr(balance)}, open orders ${formatInr(exposure)}, this order ${formatInr(totals.grandTotal)}, limit ${formatInr(customer.creditLimit)}. Take an advance of at least ${formatInr(short)} or raise the limit.`
      : `${customer.name} has no credit limit. Take an advance of at least ${formatInr(short)} (Receipts) before booking this order.`);
  }

  const check = approvalReasons.length ? await checkApproval("sales.discount", actor) : { needed: false };

  return withTransaction(async (session) => {
    const [order] = await SalesOrderModel.create(
      [{
        number: await nextFyNumber("SO", session),
        branch: branch._id, warehouse: warehouse._id,
        customer: customer._id, customerName: customer.businessName || customer.name,
        customerMobile: customer.mobile, customerGstin: customer.gstin || "",
        billingAddress: customer.billingAddress || {},
        deliveryAddress: body.deliveryAddress?.line1 ? body.deliveryAddress : customer.deliveryAddress?.line1 ? customer.deliveryAddress : customer.billingAddress || {},
        siteContact: { name: text(body.siteContact?.name), mobile: text(body.siteContact?.mobile) },
        priceLevel: customer.priceLevel,
        salesperson: salesperson._id, salespersonName: salesperson.name, commissionRate: salesperson.commissionPercent || 0,
        orderDate: new Date(),
        expectedDate: parseDate(body.expectedDate, "Expected delivery date"),
        taxType, lines, charges, totals, discountValue,
        mixedShades: mixedShades.length > 0, mixedShadesApprovedBy: mixedShades.length ? actor.name : "",
        status: check.needed ? "pending_approval" : "confirmed",
        quotation: quotation?._id || null,
        notes: text(body.notes),
        createdBy: actor._id, createdByName: actor.name,
      }],
      { session }
    );

    // Hold every line's exact batch/shade so nobody else can sell it.
    for (const line of order.lines) {
      await reserveStock({ lotId: line.lot, quantity: line.quantity, product: { name: line.productName }, warehouse, session });
    }

    if (check.needed) {
      const proposedValue = { Customer: order.customerName };
      order.lines.forEach((l, i) => {
        const net = round2(l.unitPrice * (1 - l.discountPercent / 100));
        proposedValue[`${i + 1}. ${l.productName} × ${l.quantity} ${l.unit}`] = `${formatInr(net)} (list ${formatInr(l.listPrice)})`;
      });
      proposedValue["Total discount"] = formatInr(discountValue);
      proposedValue["Order total"] = formatInr(order.totals.grandTotal);
      const approval = await submitApproval({
        request, rule: check.rule, type: "sales.discount", entityType: "SalesOrder", entityId: order._id,
        title: `Discount on order ${order.number} · ${order.customerName}`,
        summary: approvalReasons.join("; "), proposedValue, payload: { orderId: order._id },
        amount: discountValue, reason: text(body.discountReason) || approvalReasons.join("; "), branch: branch._id, session,
      });
      order.approval = approval._id;
      await order.save({ session });
    }
    if (quotation) await SalesQuotationModel.updateOne({ _id: quotation._id }, { $set: { status: "converted" } }, { session });
    return { order, needsApproval: check.needed, approvalReasons };
  });
}

async function releaseRemaining(order, session) {
  for (const line of order.lines) {
    const left = round3(line.quantity - line.dispatchedQty - line.releasedQty);
    if (left > EPS) {
      await releaseStock({ lotId: line.lot, quantity: left, session });
      line.releasedQty = round3(line.releasedQty + left);
    }
    line.scheduledQty = 0;
  }
}

/** Cancel an order that has not sent anything yet. Stock is released. */
export async function cancelOrder(request, id, reason) {
  if (!text(reason)) throw new HttpError(400, "Give a reason for cancelling");
  if (!isId(id)) throw new HttpError(400, "Invalid order");
  const existing = await SalesOrderModel.findById(id);
  if (!existing) throw new HttpError(404, "Order not found");
  assertBranchAccess(request, existing.branch);

  if (["pending_approval", "changes_requested"].includes(existing.status) && existing.approval) {
    await cancelApproval(request, existing.approval, reason); // handler releases the stock
    return SalesOrderModel.findById(id);
  }
  if (!OPEN_ORDER_STATUSES.includes(existing.status)) throw new HttpError(409, `This order is ${existing.status.replace("_", " ")}`);
  if (existing.lines.some((l) => l.dispatchedQty > 0)) {
    throw new HttpError(409, "Goods have already left on this order. Use \"Close order\" to release the rest.");
  }

  return withTransaction(async (session) => {
    const order = await SalesOrderModel.findById(id).session(session);
    if (order.lines.some((l) => l.dispatchedQty > 0)) throw new HttpError(409, "A delivery was dispatched meanwhile. Refresh.");
    await DeliveryModel.updateMany(
      { order: order._id, status: { $in: OPEN_DELIVERY_STATUSES } },
      { $set: { status: "cancelled", cancelledReason: `Order cancelled: ${text(reason)}` } },
      { session }
    );
    await releaseRemaining(order, session);
    order.status = "cancelled";
    order.cancelledReason = text(reason);
    await order.save({ session });
    if (order.quotation) await SalesQuotationModel.updateOne({ _id: order.quotation }, { $set: { status: "open" } }, { session });
    return order;
  });
}

/** Close a part-delivered order: the customer does not want the rest. Releases unsent stock. */
export async function closeOrder(request, id, reason) {
  if (!text(reason)) throw new HttpError(400, "Give a reason for closing (e.g. customer does not need the rest)");
  if (!isId(id)) throw new HttpError(400, "Invalid order");
  return withTransaction(async (session) => {
    const order = await SalesOrderModel.findById(id).session(session);
    if (!order) throw new HttpError(404, "Order not found");
    assertBranchAccess(request, order.branch);
    if (!OPEN_ORDER_STATUSES.includes(order.status)) throw new HttpError(409, `This order is ${order.status.replace("_", " ")}`);
    if (!order.lines.some((l) => l.dispatchedQty > 0)) throw new HttpError(409, "Nothing has been sent on this order yet. Cancel it instead.");
    const open = await DeliveryModel.countDocuments({ order: order._id, status: { $in: [...OPEN_DELIVERY_STATUSES, "dispatched"] } }).session(session);
    if (open) throw new HttpError(409, "Finish or cancel the open deliveries of this order first");
    await releaseRemaining(order, session);
    order.status = "closed";
    order.closedReason = text(reason);
    await order.save({ session });
    return order;
  });
}

// ═════════════════════════════ FLEET CHECKS ═════════════════════════════

const fmtDate = (d) => new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
const DOC_LABELS = { insuranceExpiry: "insurance", fitnessExpiry: "fitness certificate", permitExpiry: "permit", pucExpiry: "PUC" };

async function loadVehicle(id, session = null) {
  if (!isId(id)) return null;
  const v = await VehicleModel.findById(id).session(session);
  if (!v) throw new HttpError(400, "Vehicle not found");
  if (["inactive", "maintenance"].includes(v.status)) throw new HttpError(409, `${v.number} is ${v.status === "maintenance" ? "under maintenance" : "inactive"}`);
  return v;
}

async function loadDriver(id, session = null) {
  if (!isId(id)) return null;
  const d = await DriverModel.findById(id).session(session);
  if (!d) throw new HttpError(400, "Driver not found");
  if (d.status !== "active") throw new HttpError(409, `${d.name} is inactive`);
  return d;
}

/** The truck may not leave with expired papers or an expired licence. */
function assertRoadworthy(vehicle, driver, when = new Date()) {
  for (const field of VEHICLE_DOCS) {
    if (vehicle[field] && new Date(vehicle[field]) < when) {
      throw new HttpError(409, `${vehicle.number}: ${DOC_LABELS[field]} expired on ${fmtDate(vehicle[field])}. Renew it or choose another vehicle.`);
    }
  }
  if (driver.licenceExpiry && new Date(driver.licenceExpiry) < when) {
    throw new HttpError(409, `${driver.name}'s driving licence expired on ${fmtDate(driver.licenceExpiry)}`);
  }
}

/** Tell a driver (with an ERP login) that a trip was assigned to them. */
async function notifyDriver(driver, delivery, session = null) {
  if (!driver?.user) return;
  const when = new Date(delivery.scheduledDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
  await notify(driver.user, {
    type: "delivery.assigned", title: `New delivery ${delivery.number} on ${when}`,
    body: `${delivery.customerName} · ${delivery.lines.length} item(s)${delivery.vehicleNumber ? ` · ${delivery.vehicleNumber}` : ""}`, link: `/deliveries/${delivery._id}`,
  }, { session });
}

function applyFleet(delivery, vehicle, driver) {
  if (vehicle !== undefined) {
    delivery.vehicle = vehicle?._id || null;
    delivery.vehicleNumber = vehicle?.number || "";
    delivery.transporter = vehicle?.transporter || null;
  }
  if (driver !== undefined) {
    delivery.driver = driver?._id || null;
    delivery.driverName = driver?.name || "";
    delivery.driverMobile = driver?.mobile || "";
  }
}

/** Upcoming expiries (and already expired) for vehicles and drivers. */
export async function fleetAlerts(filter = {}, days = EXPIRY_WARNING_DAYS) {
  const limit = new Date(Date.now() + days * DAY);
  const now = Date.now();
  const [vehicles, drivers] = await Promise.all([
    VehicleModel.find({ ...filter, status: { $ne: "inactive" }, $or: VEHICLE_DOCS.map((f) => ({ [f]: { $ne: null, $lte: limit } })) }).lean(),
    DriverModel.find({ ...filter, status: "active", licenceExpiry: { $ne: null, $lte: limit } }).lean(),
  ]);
  const items = [];
  const push = (kind, doc, name, documentName, expiry) => {
    const daysLeft = Math.ceil((new Date(expiry).getTime() - now) / DAY);
    items.push({ kind, id: doc._id, name, document: documentName, expiry, daysLeft, expired: daysLeft < 0 });
  };
  for (const v of vehicles) {
    for (const f of VEHICLE_DOCS) if (v[f] && new Date(v[f]) <= limit) push("vehicle", v, v.number, DOC_LABELS[f], v[f]);
  }
  for (const d of drivers) push("driver", d, d.name, "driving licence", d.licenceExpiry);
  return items.sort((a, b) => a.daysLeft - b.daysLeft);
}

// ═════════════════════════════ DELIVERIES ═════════════════════════════

/**
 * Plan a trip for an order.
 * body: { scheduledDate, slot, vehicle, driver, lines: [{ orderLine, quantity }] (empty = everything left),
 *         charges: { delivery, loading }, siteContact, deliveryAddress, notes }
 */
export async function scheduleDelivery(request, orderId, body) {
  const actor = request.erpUser;
  if (!isId(orderId)) throw new HttpError(400, "Invalid order");
  const scheduledDate = parseDate(body.scheduledDate, "Delivery date");
  if (!scheduledDate) throw new HttpError(400, "Choose the delivery date");
  const slot = SLOTS.includes(body.slot) ? body.slot : "";
  const vehicle = await loadVehicle(body.vehicle);
  const driver = await loadDriver(body.driver);
  const charges = cleanSalesCharges(body.charges);

  return withTransaction(async (session) => {
    const order = await SalesOrderModel.findById(orderId).session(session);
    if (!order) throw new HttpError(404, "Order not found");
    assertBranchAccess(request, order.branch);
    if (!OPEN_ORDER_STATUSES.includes(order.status)) throw new HttpError(409, `Deliveries cannot be planned for a ${order.status.replace("_", " ")} order`);

    const wanted = Array.isArray(body.lines) && body.lines.some((l) => num(l.quantity) > 0)
      ? body.lines.filter((l) => num(l.quantity) > 0)
      : order.lines.filter((l) => toSchedule(l) > EPS).map((l) => ({ orderLine: l._id, quantity: toSchedule(l) }));
    if (!wanted.length) throw new HttpError(409, "Everything on this order is already planned or sent");

    const lines = [];
    const seen = new Set();
    for (const raw of wanted) {
      const line = order.lines.id(raw.orderLine);
      if (!line) throw new HttpError(400, "A line does not belong to this order");
      if (seen.has(String(line._id))) throw new HttpError(400, `${line.productName} is listed twice`);
      seen.add(String(line._id));
      const quantity = round3(num(raw.quantity));
      const left = toSchedule(line);
      if (quantity > left + EPS) throw new HttpError(400, `${line.productName}: only ${left} ${line.unit} left to plan`);
      if (INTEGER_UNITS.includes(line.unit) && !Number.isInteger(quantity)) throw new HttpError(400, `${line.productName}: whole ${line.unit}s only`);
      line.scheduledQty = round3(line.scheduledQty + quantity);
      lines.push({
        orderLine: line._id, product: line.product, productName: line.productName, sku: line.sku, unit: line.unit,
        lot: line.lot, lotInfo: plainLotInfo(line.lotInfo), quantity,
      });
    }

    // The order's quoted delivery charge goes on the first trip unless told otherwise.
    const firstTrip = !(await DeliveryModel.exists({ order: order._id, status: { $ne: "cancelled" } }).session(session));
    const tripCharges = body.charges ? charges : firstTrip ? cleanSalesCharges(order.charges) : { delivery: 0, loading: 0, other: 0 };

    const [delivery] = await DeliveryModel.create(
      [{
        number: await nextFyNumber("DLV", session),
        order: order._id, orderNumber: order.number, branch: order.branch, warehouse: order.warehouse,
        customer: order.customer, customerName: order.customerName, customerMobile: order.customerMobile,
        deliveryAddress: body.deliveryAddress?.line1 ? body.deliveryAddress : order.deliveryAddress,
        siteContact: text(body.siteContact?.name) ? { name: text(body.siteContact.name), mobile: text(body.siteContact.mobile) } : order.siteContact,
        scheduledDate, slot, lines, charges: tripCharges, notes: text(body.notes),
        createdBy: actor._id, createdByName: actor.name,
      }],
      { session }
    );
    applyFleet(delivery, vehicle, driver);
    await delivery.save({ session });
    await notifyDriver(driver, delivery, session);

    await refreshOrderStatus(order, session);
    await order.save({ session });
    return delivery;
  });
}

async function loadDeliveryFor(request, id, session = null, withCode = false) {
  if (!isId(id)) throw new HttpError(400, "Invalid delivery");
  const query = DeliveryModel.findById(id).session(session);
  if (withCode) query.select("+confirmationCode");
  const delivery = await query;
  if (!delivery) throw new HttpError(404, "Delivery not found");
  await assertCanActOn(request, delivery);
  return delivery;
}

/** Change date / slot / vehicle / driver / charges before the truck leaves. */
export async function updateDelivery(request, id, body) {
  const vehicle = body.vehicle === undefined ? undefined : await loadVehicle(body.vehicle);
  const driver = body.driver === undefined ? undefined : await loadDriver(body.driver);
  const delivery = await loadDeliveryFor(request, id);
  if (!OPEN_DELIVERY_STATUSES.includes(delivery.status)) throw new HttpError(409, "Only deliveries that have not left can be changed");
  if (body.scheduledDate) delivery.scheduledDate = parseDate(body.scheduledDate, "Delivery date");
  if (body.slot !== undefined) delivery.slot = SLOTS.includes(body.slot) ? body.slot : "";
  if (body.charges) delivery.charges = cleanSalesCharges(body.charges);
  if (body.notes !== undefined) delivery.notes = text(body.notes);
  const driverChanged = driver && String(driver._id) !== String(delivery.driver || "");
  applyFleet(delivery, vehicle, driver);
  await delivery.save();
  if (driverChanged) await notifyDriver(driver, delivery);
  return delivery;
}

/** Loading done: how many packages went on the truck and who loaded them. */
export async function packDelivery(request, id, body) {
  const delivery = await loadDeliveryFor(request, id);
  if (delivery.status !== "scheduled") throw new HttpError(409, `This delivery is already ${delivery.status}`);
  const packages = num(body.packages);
  if (packages < 0 || !Number.isInteger(packages)) throw new HttpError(400, "Packages must be a whole number");
  delivery.packing = { packages, packedBy: text(body.packedBy) || request.erpUser.name, packedAt: new Date(), notes: text(body.notes) };
  delivery.status = "packed";
  await delivery.save();
  return delivery;
}

export function whatsappMessage(delivery, code, companyName = "Hanuman Tiles") {
  const items = delivery.lines.map((l) => `${l.productName} × ${l.quantity} ${l.unit}`).join(", ");
  return [
    `${companyName}: your order ${delivery.orderNumber} is on the way (${delivery.number}).`,
    items,
    delivery.vehicleNumber ? `Vehicle ${delivery.vehicleNumber}, driver ${delivery.driverName} ${delivery.driverMobile}.` : "",
    delivery.invoiceNumber ? `Invoice ${delivery.invoiceNumber}: ${formatInr(delivery.invoiceTotal)}.` : "",
    code ? `Delivery code: ${code}. Share it with the driver ONLY after you have checked and received the goods.` : "",
  ].filter(Boolean).join("\n");
}

/**
 * The truck leaves: a GST invoice is made for exactly what is on it, the reserved stock
 * becomes a sale, any advance the customer has is used, and a 4-digit code is created.
 * body: { vehicle?, driver? }
 */
export async function dispatchDelivery(request, id, body = {}) {
  const actor = request.erpUser;
  const preVehicle = isId(body.vehicle) ? await loadVehicle(body.vehicle) : undefined;
  const preDriver = isId(body.driver) ? await loadDriver(body.driver) : undefined;

  return withTransaction(async (session) => {
    const delivery = await loadDeliveryFor(request, id, session);
    if (!OPEN_DELIVERY_STATUSES.includes(delivery.status)) throw new HttpError(409, `This delivery is already ${delivery.status}`);
    applyFleet(delivery, preVehicle, preDriver);
    if (!delivery.vehicle || !delivery.driver) throw new HttpError(400, "Choose the vehicle and driver before dispatch");
    const vehicle = await loadVehicle(delivery.vehicle, session);
    const driver = await loadDriver(delivery.driver, session);
    assertRoadworthy(vehicle, driver);

    const order = await SalesOrderModel.findById(delivery.order).session(session);
    if (!OPEN_ORDER_STATUSES.includes(order.status)) throw new HttpError(409, `The order is ${order.status}`);
    const branch = await BranchModel.findById(order.branch).session(session);
    const customer = await CustomerModel.findById(order.customer).session(session);

    // Invoice lines: same price/discount/tax as the order, quantity of this trip.
    let discountValue = 0;
    const invLines = delivery.lines.map((dl) => {
      const ol = order.lines.id(dl.orderLine);
      if (dl.quantity > round3(ol.scheduledQty) + EPS) throw new HttpError(409, `${ol.productName}: the order changed. Refresh.`);
      const c = computeLine({ quantity: dl.quantity, unitPrice: ol.unitPrice, discountPercent: ol.discountPercent, taxRate: ol.taxRate });
      const net = round2(ol.unitPrice * (1 - ol.discountPercent / 100));
      discountValue += Math.max(0, ol.listPrice - net) * dl.quantity;
      return {
        _id: new mongoose.Types.ObjectId(),
        product: ol.product, productName: ol.productName, sku: ol.sku, hsnCode: ol.hsnCode, unit: ol.unit, priceUnit: ol.priceUnit,
        priceUnitQty: ol.priceUnitQty ? round3((ol.priceUnitQty / ol.quantity) * dl.quantity) : null,
        quantity: dl.quantity, listPrice: ol.listPrice, unitPrice: ol.unitPrice, discountPercent: ol.discountPercent, taxRate: ol.taxRate,
        taxable: c.taxable, taxAmount: c.taxAmount, lineTotal: c.lineTotal, note: ol.note,
        lot: ol.lot, lotInfo: plainLotInfo(ol.lotInfo), costPrice: 0,
      };
    });
    const totals = computeSalesTotals(invLines, delivery.charges, order.taxType);
    const invoiceDate = new Date();
    const [invoice] = await SalesInvoiceModel.create(
      [{
        number: await nextFyNumber("INV", session),
        branch: order.branch, warehouse: order.warehouse, channel: "order", salesOrder: order._id, delivery: delivery._id,
        customer: order.customer, customerName: order.customerName, customerMobile: order.customerMobile, customerGstin: order.customerGstin,
        billingAddress: plainLotInfo(order.billingAddress), deliveryAddress: plainLotInfo(delivery.deliveryAddress), priceLevel: order.priceLevel,
        salesperson: order.salesperson, salespersonName: order.salespersonName, commissionRate: order.commissionRate,
        invoiceDate, dueDate: new Date(invoiceDate.getTime() + (customer?.paymentTermsDays || 0) * DAY),
        taxType: order.taxType, placeOfSupply: order.billingAddress?.state || branch?.address?.state || "",
        lines: invLines, charges: plainLotInfo(delivery.charges), totals, discountValue: round2(discountValue),
        mixedShades: order.mixedShades, mixedShadesApprovedBy: order.mixedShadesApprovedBy,
        quotation: null, notes: `Order ${order.number} · Delivery ${delivery.number}${delivery.vehicleNumber ? ` · Vehicle ${delivery.vehicleNumber}` : ""}`,
        status: "unpaid", createdBy: actor._id, createdByName: actor.name,
      }],
      { session }
    );

    // Advance paid earlier (booking amount) is used on this invoice automatically.
    const advance = await customerAdvance(order.customer, session);
    const payments = advance > 0.005 ? [{ method: "advance", amount: Math.min(advance, totals.grandTotal) }] : [];
    await postInvoice({ invoice, actor, payments, fromReservation: true, session });

    delivery.lines.forEach((dl, i) => {
      dl.invoiceLine = invLines[i]._id;
      const ol = order.lines.id(dl.orderLine);
      ol.scheduledQty = round3(ol.scheduledQty - dl.quantity);
      ol.dispatchedQty = round3(ol.dispatchedQty + dl.quantity);
    });
    order.invoicedAmount = round2(order.invoicedAmount + totals.grandTotal);

    const code = String(randomInt(1000, 10000));
    delivery.status = "dispatched";
    delivery.dispatchedAt = new Date();
    delivery.dispatchedByName = actor.name;
    delivery.invoice = invoice._id;
    delivery.invoiceNumber = invoice.number;
    delivery.invoiceTotal = totals.grandTotal;
    delivery.confirmationCode = code;
    await delivery.save({ session });

    await VehicleModel.updateOne({ _id: vehicle._id, status: "available" }, { $set: { status: "on_trip" } }, { session });
    await refreshOrderStatus(order, session);
    await order.save({ session });

    return { delivery, invoice, code, advanceUsed: payments[0]?.amount || 0, whatsapp: { mobile: delivery.siteContact?.mobile || delivery.customerMobile, text: whatsappMessage(delivery, code) } };
  });
}

async function freeVehicle(vehicleId, session) {
  if (!vehicleId) return;
  const stillOut = await DeliveryModel.exists({ vehicle: vehicleId, status: "dispatched" }).session(session);
  if (!stillOut) await VehicleModel.updateOne({ _id: vehicleId, status: "on_trip" }, { $set: { status: "available" } }, { session });
}

/**
 * Finishes a trip. refusals: Map(deliveryLineId -> { qty, reason, condition }).
 * Refused goods come back through a sales return (credit note) on the trip's invoice.
 */
async function finishTrip({ request, delivery, order, refusals, status, returnReason, session }) {
  const returnLines = [];
  for (const dl of delivery.lines) {
    const r = refusals.get(String(dl._id));
    const refused = r ? r.qty : 0;
    dl.refusedQty = refused;
    dl.deliveredQty = round3(dl.quantity - refused);
    dl.refusedReason = r?.reason || "";
    dl.refusedCondition = r?.condition || "good";
    const ol = order.lines.id(dl.orderLine);
    ol.deliveredQty = round3(ol.deliveredQty + dl.deliveredQty);
    ol.refusedQty = round3(ol.refusedQty + refused);
    if (refused > 0) returnLines.push({ invoiceLine: dl.invoiceLine, quantity: refused, condition: dl.refusedCondition });
  }
  delivery.status = status;

  if (returnLines.length) {
    const ret = await createSalesReturn(
      request,
      { invoice: delivery.invoice, lines: returnLines, reason: returnReason, delivery: delivery._id },
      { session }
    );
    delivery.salesReturn = ret._id;
    delivery.salesReturnNumber = ret.number;
  }
  await delivery.save({ session });
  await freeVehicle(delivery.vehicle, session);
  await refreshOrderStatus(order, session);
  await order.save({ session });
  return delivery;
}

function cleanPhotos(photos) {
  const list = (Array.isArray(photos) ? photos : []).map(text).filter(Boolean);
  if (list.length > 6) throw new HttpError(400, "At most 6 photos");
  for (const p of list) if (!p.startsWith("/uploads/deliveries/")) throw new HttpError(400, "Upload the photos with the photo button");
  return list;
}

/**
 * Proof of delivery.
 * body: { receivedBy, receiverMobile, code, photos: [url], notes,
 *         lines: [{ line: deliveryLineId, refusedQty, reason, condition: good|damaged }] }
 */
export async function deliverDelivery(request, id, body) {
  const receivedBy = text(body.receivedBy);
  if (!receivedBy) throw new HttpError(400, "Enter who received the goods");
  const photos = cleanPhotos(body.photos);
  const code = text(body.code);

  return withTransaction(async (session) => {
    const delivery = await loadDeliveryFor(request, id, session, true);
    if (delivery.status !== "dispatched") throw new HttpError(409, delivery.status === "scheduled" || delivery.status === "packed" ? "Dispatch the delivery first" : `This delivery is already ${delivery.status.replace("_", " ")}`);
    if (code && code !== delivery.confirmationCode) throw new HttpError(400, "Wrong delivery code. Ask the customer to check the WhatsApp message.");
    if (!code && !photos.length) throw new HttpError(400, "Proof needed: enter the customer's delivery code or add at least one photo");

    const refusals = new Map();
    for (const raw of body.lines || []) {
      const qty = round3(num(raw.refusedQty));
      if (!(qty > 0)) continue;
      const dl = delivery.lines.id(raw.line);
      if (!dl) throw new HttpError(400, "A line does not belong to this delivery");
      if (qty > dl.quantity + EPS) throw new HttpError(400, `${dl.productName}: cannot refuse more than ${dl.quantity} ${dl.unit}`);
      if (INTEGER_UNITS.includes(dl.unit) && !Number.isInteger(qty)) throw new HttpError(400, `${dl.productName}: whole ${dl.unit}s only`);
      if (!text(raw.reason)) throw new HttpError(400, `${dl.productName}: why did the customer refuse it?`);
      refusals.set(String(dl._id), { qty, reason: text(raw.reason), condition: raw.condition === "damaged" ? "damaged" : "good" });
    }
    const everything = delivery.lines.every((dl) => (refusals.get(String(dl._id))?.qty || 0) >= dl.quantity - EPS);
    if (everything) throw new HttpError(400, "Everything was refused. Use \"Delivery failed\" instead.");

    delivery.pod = {
      receivedBy, receiverMobile: text(body.receiverMobile), photos, notes: text(body.notes),
      codeVerified: Boolean(code), deliveredAt: new Date(), recordedByName: request.erpUser.name,
    };
    const order = await SalesOrderModel.findById(delivery.order).session(session);
    const reasons = [...refusals.entries()].map(([lineId, r]) => `${delivery.lines.id(lineId).productName}: ${r.reason}`).join("; ");
    return finishTrip({
      request, delivery, order, refusals, session,
      status: refusals.size ? "partially_delivered" : "delivered",
      returnReason: `Refused at delivery ${delivery.number}: ${reasons}`,
    });
  });
}

/** Nothing could be delivered (site closed, wrong address...). All goods come back. body: { reason, condition } */
export async function failDelivery(request, id, body) {
  const reason = text(body.reason);
  if (!reason) throw new HttpError(400, "Why could the delivery not be made?");
  return withTransaction(async (session) => {
    const delivery = await loadDeliveryFor(request, id, session);
    if (delivery.status !== "dispatched") throw new HttpError(409, "Only a dispatched delivery can fail. Cancel it if it has not left.");
    const refusals = new Map(delivery.lines.map((dl) => [String(dl._id), { qty: dl.quantity, reason, condition: body.condition === "damaged" ? "damaged" : "good" }]));
    delivery.failure = { reason, at: new Date() };
    const order = await SalesOrderModel.findById(delivery.order).session(session);
    return finishTrip({ request, delivery, order, refusals, session, status: "failed", returnReason: `Delivery ${delivery.number} failed: ${reason}` });
  });
}

/** Cancel a trip that has not left. The goods stay reserved for the order. */
export async function cancelDelivery(request, id, reason) {
  if (!text(reason)) throw new HttpError(400, "Give a reason");
  return withTransaction(async (session) => {
    const delivery = await loadDeliveryFor(request, id, session);
    if (!OPEN_DELIVERY_STATUSES.includes(delivery.status)) throw new HttpError(409, "Only deliveries that have not left can be cancelled");
    const order = await SalesOrderModel.findById(delivery.order).session(session);
    for (const dl of delivery.lines) {
      const ol = order.lines.id(dl.orderLine);
      ol.scheduledQty = Math.max(0, round3(ol.scheduledQty - dl.quantity));
    }
    delivery.status = "cancelled";
    delivery.cancelledReason = text(reason);
    await delivery.save({ session });
    await refreshOrderStatus(order, session);
    await order.save({ session });
    return delivery;
  });
}

// ═════════════════════════════ REPORTS ═════════════════════════════

/** Orders with goods still to send, and trips that are late. */
export async function pendingDeliveries(branchMatch = {}) {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const orders = await SalesOrderModel.find({ ...branchMatch, status: { $in: OPEN_ORDER_STATUSES } })
    .select("number customerName customerMobile expectedDate orderDate status lines deliveryAddress branch")
    .populate("branch", "name code")
    .sort({ expectedDate: 1, orderDate: 1 })
    .lean();
  const rows = [];
  for (const o of orders) {
    const lines = o.lines
      .map((l) => ({
        productName: l.productName, unit: l.unit, lot: lotLabel(l.lotInfo),
        ordered: l.quantity, pending: round3(l.quantity - l.dispatchedQty - l.releasedQty),
        unscheduled: round3(l.quantity - l.scheduledQty - l.dispatchedQty - l.releasedQty),
        value: l.quantity > 0 ? round2((l.lineTotal * (l.quantity - l.dispatchedQty - l.releasedQty)) / l.quantity) : 0,
      }))
      .filter((l) => l.pending > EPS);
    if (!lines.length) continue;
    rows.push({
      _id: o._id, number: o.number, customerName: o.customerName, customerMobile: o.customerMobile, branch: o.branch,
      orderDate: o.orderDate, expectedDate: o.expectedDate, status: o.status, city: o.deliveryAddress?.city || "",
      overdue: Boolean(o.expectedDate && new Date(o.expectedDate) < startOfToday),
      lines, pendingValue: round2(lines.reduce((s, l) => s + l.value, 0)),
      unscheduled: lines.some((l) => l.unscheduled > EPS),
    });
  }
  const lateTrips = await DeliveryModel.find({ ...branchMatch, status: { $in: OPEN_DELIVERY_STATUSES }, scheduledDate: { $lt: startOfToday } })
    .select("number orderNumber customerName scheduledDate slot status vehicleNumber driverName")
    .sort({ scheduledDate: 1 })
    .lean();
  return { orders: rows, lateTrips, totalPendingValue: round2(rows.reduce((s, r) => s + r.pendingValue, 0)) };
}

// ═════════════════════════════ FLEET MASTERS ═════════════════════════════

const cleanMobile = (v) => text(v).replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");

export function vehicleFields(body, partial = false) {
  const out = {};
  if (!partial || body.number !== undefined) {
    const number = text(body.number).toUpperCase().replace(/\s+/g, " ");
    if (!number) throw new HttpError(400, "Enter the vehicle number");
    out.number = number;
  }
  for (const f of ["type", "ownership", "status", "notes"]) if (body[f] !== undefined) out[f] = text(body[f]);
  if (body.capacityKg !== undefined) out.capacityKg = Math.max(0, num(body.capacityKg));
  for (const f of VEHICLE_DOCS) if (body[f] !== undefined) out[f] = parseDate(body[f], DOC_LABELS[f]);
  if (body.transporter !== undefined) out.transporter = isId(body.transporter) ? body.transporter : null;
  if (body.branch !== undefined) out.branch = isId(body.branch) ? body.branch : null;
  if (out.ownership === "hired" && !out.transporter && !partial) throw new HttpError(400, "Choose the transporter of this hired vehicle");
  return out;
}

export async function driverFields(body, partial = false) {
  const out = {};
  if (!partial || body.name !== undefined) {
    out.name = text(body.name);
    if (!out.name) throw new HttpError(400, "Enter the driver's name");
  }
  if (!partial || body.mobile !== undefined) {
    out.mobile = cleanMobile(body.mobile);
    if (!/^\d{10}$/.test(out.mobile)) throw new HttpError(400, "Enter a 10-digit mobile number");
  }
  for (const f of ["licenceNumber", "address", "status"]) if (body[f] !== undefined) out[f] = text(body[f]);
  if (body.licenceExpiry !== undefined) out.licenceExpiry = parseDate(body.licenceExpiry, "Licence expiry");
  if (body.branch !== undefined) out.branch = isId(body.branch) ? body.branch : null;
  if (body.transporter !== undefined) out.transporter = isId(body.transporter) ? body.transporter : null;
  if (body.user !== undefined) out.user = isId(body.user) ? body.user : null;
  return out;
}

export function transporterFields(body, partial = false) {
  const out = {};
  if (!partial || body.name !== undefined) {
    out.name = text(body.name);
    if (!out.name) throw new HttpError(400, "Enter the transporter's name");
  }
  for (const f of ["contactPerson", "gstin", "address", "notes"]) if (body[f] !== undefined) out[f] = text(body[f]);
  if (body.phone !== undefined) out.phone = cleanMobile(body.phone);
  if (body.ratePerTrip !== undefined) out.ratePerTrip = Math.max(0, num(body.ratePerTrip));
  if (body.isActive !== undefined) out.isActive = Boolean(body.isActive);
  return out;
}

export { TransporterModel, VehicleModel, DriverModel, WarehouseModel, OPEN_ORDER_STATUSES as OPEN_STATUSES };

// ═════════════════════════════ APPROVAL HANDLER ═════════════════════════════

/** Order discount requests use the "sales.discount" rule; salesService forwards them here. */
export function registerOrderApprovalHandlers() {
  const load = async (approval, session) => {
    const order = await SalesOrderModel.findById(approval.payload?.orderId || approval.entityId).session(session);
    if (!order) throw new HttpError(404, "The order for this request no longer exists");
    return order;
  };
  const close = (status) => async ({ approval, session }) => {
    const order = await load(approval, session);
    await releaseRemaining(order, session);
    order.status = status;
    await order.save({ session });
    if (order.quotation) await SalesQuotationModel.updateOne({ _id: order.quotation }, { $set: { status: "open" } }, { session });
  };
  setOrderDiscountHandler({
    async onApproved({ approval, session }) {
      const order = await load(approval, session);
      order.status = "confirmed";
      await order.save({ session });
    },
    onRejected: close("rejected"),
    async onChangesRequested({ approval, session }) {
      const order = await load(approval, session);
      order.status = "changes_requested"; // stock stays held while the salesperson talks to the customer
      await order.save({ session });
    },
    onCancelled: close("cancelled"),
  });
}
