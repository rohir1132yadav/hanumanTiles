import mongoose from "mongoose";
import CustomerModel from "../../models/customer.model.js";
import UserModel from "../../models/user.model.js";
import { CustomerActivityModel, SalesInvoiceModel } from "../models/sales.models.js";
import { HttpError, ok } from "../utils/http.js";
import { logAudit, diffFields } from "../utils/audit.js";
import { getPagination, paginated, escapeRegex } from "../utils/pagination.js";
import { withTransaction } from "../utils/transaction.js";
import { nextSequence } from "../utils/sequence.js";
import { round2 } from "../services/stockService.js";
import { priceLevelFor } from "../services/pricing.js";
import { postCustomerLedger, customerBalances, customerStatement, customerAdvance, requestCreditLimit } from "../services/salesService.js";

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));
const text = (v) => String(v ?? "").trim();
const TYPES = ["retail", "contractor", "builder", "architect", "interior_designer", "dealer", "distributor", "construction_company"];
const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const can = (request, p) => request.erpUser.isSuperAdmin || request.erpPermissions.has(p);

const cleanMobile = (v) => text(v).replace(/[\s-]/g, "").replace(/^\+?91(?=\d{10}$)/, "");

function cleanAddress(a = {}) {
  return { line1: text(a.line1), line2: text(a.line2), city: text(a.city), state: text(a.state), pincode: text(a.pincode) };
}

/** Customer fields from the request (credit limit and opening balance handled separately). */
function customerData(body) {
  const data = {};
  const has = (k) => body[k] !== undefined;
  for (const k of ["name", "businessName", "whatsapp", "notes"]) if (has(k)) data[k] = text(body[k]);
  if (has("mobile")) {
    data.mobile = cleanMobile(body.mobile);
    if (!/^\d{10}$/.test(data.mobile)) throw new HttpError(400, "Mobile number must have 10 digits");
  }
  if (has("email")) {
    data.email = text(body.email).toLowerCase();
    if (data.email && !/^\S+@\S+\.\S+$/.test(data.email)) throw new HttpError(400, "Enter a valid email");
  }
  if (has("type")) {
    if (!TYPES.includes(body.type)) throw new HttpError(400, "Invalid customer type");
    data.type = body.type;
  }
  if (has("gstin")) {
    data.gstin = text(body.gstin).toUpperCase();
    if (data.gstin && !GSTIN.test(data.gstin)) throw new HttpError(400, "GSTIN must be 15 characters, e.g. 08ABCDE1234F1Z5");
  }
  if (has("billingAddress")) data.billingAddress = cleanAddress(body.billingAddress);
  if (has("deliveryAddress")) data.deliveryAddress = cleanAddress(body.deliveryAddress);
  if (has("paymentTermsDays")) {
    const n = Number(body.paymentTermsDays);
    if (!(n >= 0)) throw new HttpError(400, "Payment terms cannot be negative");
    data.paymentTermsDays = n;
  }
  if (has("tags")) data.tags = (Array.isArray(body.tags) ? body.tags : String(body.tags).split(",")).map(text).filter(Boolean);
  if (has("isActive")) data.isActive = Boolean(body.isActive);
  return data;
}

async function resolveSalesperson(id) {
  if (!id) return null;
  if (!isId(id)) throw new HttpError(400, "Invalid salesperson");
  const user = await UserModel.findOne({ _id: id, deletedAt: null, $or: [{ isStaff: true }, { isSuperAdmin: true }] }).select("_id");
  if (!user) throw new HttpError(400, "The salesperson is not a staff member");
  return user._id;
}

/** Overdue and lifetime figures from invoices */
async function invoiceStats(customerIds) {
  const now = new Date();
  const rows = await SalesInvoiceModel.aggregate([
    { $match: { customer: { $in: customerIds.map((id) => new mongoose.Types.ObjectId(String(id))) }, status: { $in: ["unpaid", "partially_paid", "paid"] } } },
    { $addFields: { due: { $subtract: ["$totals.grandTotal", { $add: ["$paidAmount", "$creditedAmount"] }] } } },
    {
      $group: {
        _id: "$customer",
        lifetime: { $sum: { $subtract: ["$totals.grandTotal", "$returnedAmount"] } },
        invoices: { $sum: 1 },
        lastPurchase: { $max: "$invoiceDate" },
        overdue: { $sum: { $cond: [{ $and: [{ $gt: ["$due", 0.005] }, { $lt: ["$dueDate", now] }] }, "$due", 0] } },
        openDue: { $sum: { $cond: [{ $gt: ["$due", 0.005] }, "$due", 0] } },
        oldestDue: { $min: { $cond: [{ $gt: ["$due", 0.005] }, "$dueDate", null] } },
      },
    },
  ]);
  return new Map(rows.map((r) => [String(r._id), { ...r, lifetime: round2(r.lifetime), overdue: round2(r.overdue), openDue: round2(r.openDue) }]));
}

// ── GET /api/erp/customers ──
export async function listCustomers(request, response) {
  const { page, limit, skip } = getPagination(request.query);
  const q = request.query;
  const filter = {};
  if (q.status === "active") filter.isActive = true;
  if (q.status === "inactive") filter.isActive = false;
  if (TYPES.includes(q.type)) filter.type = q.type;
  if (isId(q.salesperson)) filter.assignedSalesperson = q.salesperson;
  if (q.mine === "1") filter.assignedSalesperson = request.erpUser._id;
  if (q.search) {
    const regex = new RegExp(escapeRegex(q.search), "i");
    filter.$or = [{ name: regex }, { businessName: regex }, { mobile: regex }, { code: regex }, { gstin: regex }, { "billingAddress.city": regex }, { tags: regex }];
  }
  const [items, total] = await Promise.all([
    CustomerModel.find(filter).populate("assignedSalesperson", "name").sort({ name: 1 }).skip(skip).limit(limit).lean(),
    CustomerModel.countDocuments(filter),
  ]);
  const ids = items.map((c) => c._id);
  const [balances, stats] = await Promise.all([customerBalances(ids), invoiceStats(ids)]);
  return ok(response, paginated(items.map((c) => ({
    ...c,
    balance: balances.get(String(c._id))?.balance || 0,
    overdue: stats.get(String(c._id))?.overdue || 0,
    lifetimeValue: stats.get(String(c._id))?.lifetime || 0,
    lastPurchase: stats.get(String(c._id))?.lastPurchase || null,
  })), total, page, limit));
}

// ── GET /api/erp/customers/lookup?q= ── quick search for the POS
export async function lookupCustomers(request, response) {
  const q = text(request.query.q);
  if (q.length < 2) return ok(response, []);
  const regex = new RegExp(escapeRegex(q), "i");
  const items = await CustomerModel.find({ isActive: true, $or: [{ mobile: regex }, { name: regex }, { businessName: regex }, { code: regex }] })
    .select("name businessName mobile code type priceLevel creditLimit paymentTermsDays gstin billingAddress")
    .limit(10)
    .lean();
  const balances = await customerBalances(items.map((c) => c._id));
  const withAdvance = await Promise.all(items.map(async (c) => ({ ...c, balance: balances.get(String(c._id))?.balance || 0, advance: await customerAdvance(c._id) })));
  return ok(response, withAdvance);
}

// ── GET /api/erp/customers/:id ──
export async function getCustomer(request, response) {
  if (!isId(request.params.id)) throw new HttpError(400, "Invalid customer id");
  const customer = await CustomerModel.findById(request.params.id).populate("assignedSalesperson", "name").lean();
  if (!customer) throw new HttpError(404, "Customer not found");
  const [balances, stats, advance, openActivities] = await Promise.all([
    customerBalances([customer._id]),
    invoiceStats([customer._id]),
    customerAdvance(customer._id),
    CustomerActivityModel.countDocuments({ customer: customer._id, status: "open", type: { $in: ["follow_up", "complaint"] } }),
  ]);
  const b = balances.get(String(customer._id)) || { invoiced: 0, received: 0, balance: 0 };
  const s = stats.get(String(customer._id)) || { lifetime: 0, invoices: 0, lastPurchase: null, overdue: 0, openDue: 0, oldestDue: null };
  return ok(response, {
    ...customer,
    account: {
      ...b, advance, overdue: s.overdue, openDue: s.openDue, oldestDue: s.oldestDue,
      availableCredit: round2(Math.max(0, customer.creditLimit - Math.max(b.balance, 0))),
    },
    stats: {
      lifetimeValue: s.lifetime, invoices: s.invoices, lastPurchase: s.lastPurchase,
      averageInvoice: s.invoices ? round2(s.lifetime / s.invoices) : 0, openActivities,
    },
  });
}

// ── POST /api/erp/customers ──
export async function createCustomer(request, response) {
  const actor = request.erpUser;
  const body = request.body || {};
  const data = customerData(body);
  if (!data.name) throw new HttpError(400, "Provide the customer's name");
  if (!data.mobile) throw new HttpError(400, "Provide the mobile number");
  const existing = await CustomerModel.findOne({ mobile: data.mobile }).select("name");
  if (existing) throw new HttpError(409, `Mobile ${data.mobile} already belongs to ${existing.name}`);

  const type = data.type || "retail";
  let priceLevel = priceLevelFor(type);
  if (body.priceLevel && body.priceLevel !== priceLevel) {
    if (!can(request, "sales.approve")) throw new HttpError(403, "Only a manager can give a different price level");
    if (!["retail", "wholesale", "dealer"].includes(body.priceLevel)) throw new HttpError(400, "Invalid price level");
    priceLevel = body.priceLevel;
  }
  const requestedLimit = round2(Number(body.creditLimit) || 0);
  if (requestedLimit < 0) throw new HttpError(400, "Credit limit cannot be negative");
  const openingBalance = round2(Number(body.openingBalance) || 0);

  const result = await withTransaction(async (session) => {
    const [customer] = await CustomerModel.create(
      [{
        ...data, type, priceLevel,
        code: `C${String(await nextSequence("customer", session)).padStart(5, "0")}`,
        assignedSalesperson: await resolveSalesperson(body.assignedSalesperson),
        creditLimit: 0, openingBalance, createdBy: actor._id,
      }],
      { session }
    );
    if (openingBalance) {
      await postCustomerLedger({
        customer: customer._id, type: "opening",
        debit: openingBalance > 0 ? openingBalance : 0, credit: openingBalance < 0 ? -openingBalance : 0,
        ref: { type: "Customer", id: customer._id, number: customer.code }, narration: "Opening balance", actor, session,
      });
    }
    let credit = null;
    if (requestedLimit > 0) {
      credit = await requestCreditLimit(request, customer, requestedLimit, text(body.creditReason) || "New customer", session);
      await customer.save({ session });
    }
    return { customer, credit };
  });

  const { customer, credit } = result;
  await logAudit(request, {
    action: "customer.create", module: "customers", entityType: "Customer", entityId: customer._id,
    description: `Added customer ${customer.name} (${customer.code}, ${customer.type})${credit && !credit.applied ? `; credit limit ₹${requestedLimit} sent for approval` : ""}`,
  });
  return ok(response, customer, credit && !credit.applied ? "Customer added. The credit limit is waiting for approval." : "Customer added", 201);
}

// ── PATCH /api/erp/customers/:id ──
export async function updateCustomer(request, response) {
  if (!isId(request.params.id)) throw new HttpError(400, "Invalid customer id");
  const body = request.body || {};
  const data = customerData(body);
  if (data.name !== undefined && !data.name) throw new HttpError(400, "Name cannot be empty");

  const outcome = await withTransaction(async (session) => {
    const customer = await CustomerModel.findById(request.params.id).session(session);
    if (!customer) throw new HttpError(404, "Customer not found");
    const before = customer.toObject();

    if (data.mobile && data.mobile !== customer.mobile) {
      const clash = await CustomerModel.findOne({ mobile: data.mobile, _id: { $ne: customer._id } }).select("name").session(session);
      if (clash) throw new HttpError(409, `Mobile ${data.mobile} already belongs to ${clash.name}`);
    }
    customer.set(data);
    if (body.assignedSalesperson !== undefined) customer.assignedSalesperson = await resolveSalesperson(body.assignedSalesperson);

    if (body.priceLevel !== undefined && body.priceLevel !== customer.priceLevel) {
      if (!can(request, "sales.approve")) throw new HttpError(403, "Only a manager can change the price level");
      if (!["retail", "wholesale", "dealer"].includes(body.priceLevel)) throw new HttpError(400, "Invalid price level");
      customer.priceLevel = body.priceLevel;
    }

    let credit = null;
    if (body.creditLimit !== undefined) {
      const newLimit = round2(Number(body.creditLimit));
      if (!(newLimit >= 0)) throw new HttpError(400, "Credit limit cannot be negative");
      if (newLimit !== customer.creditLimit) {
        if (customer.creditApproval) throw new HttpError(409, "A credit limit change is already waiting for approval");
        credit = await requestCreditLimit(request, customer, newLimit, text(body.creditReason), session);
      }
    }
    await customer.save({ session });
    return { customer, before, credit };
  });

  const { customer, before, credit } = outcome;
  const { before: oldValues, after: newValues, changed } = diffFields(before, customer.toObject(), [
    "name", "businessName", "mobile", "email", "type", "priceLevel", "gstin", "billingAddress", "deliveryAddress",
    "paymentTermsDays", "creditLimit", "assignedSalesperson", "isActive", "tags",
  ]);
  if (changed || credit) {
    await logAudit(request, {
      action: "customer.update", module: "customers", entityType: "Customer", entityId: customer._id,
      description: `Updated customer ${customer.name}${credit && !credit.applied ? "; credit limit change sent for approval" : ""}`,
      before: oldValues, after: newValues, status: credit && !credit.applied ? "pending" : "success",
    });
  }
  return ok(response, customer, credit && !credit.applied ? "Saved. The new credit limit is waiting for approval." : "Customer updated");
}

// ── GET /api/erp/customers/:id/statement ──
export async function getCustomerStatement(request, response) {
  if (!isId(request.params.id)) throw new HttpError(400, "Invalid customer id");
  const customer = await CustomerModel.findById(request.params.id).select("name code mobile gstin billingAddress").lean();
  if (!customer) throw new HttpError(404, "Customer not found");
  const from = request.query.from ? new Date(request.query.from) : null;
  const to = request.query.to ? new Date(`${request.query.to}T23:59:59.999Z`) : null;
  return ok(response, { customer, ...(await customerStatement(customer._id, { from, to })) });
}

// ═════════════════════════════ CRM ACTIVITIES ═════════════════════════════

export async function listActivities(request, response) {
  const { page, limit, skip } = getPagination(request.query, 30);
  const q = request.query;
  const filter = {};
  if (isId(q.customer)) filter.customer = q.customer;
  if (q.type) filter.type = q.type;
  if (q.status) filter.status = q.status;
  if (q.mine === "1") filter.assignedTo = request.erpUser._id;
  if (q.due === "1") {
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);
    Object.assign(filter, { status: "open", type: "follow_up", dueDate: { $lte: endOfToday } });
  }
  const [items, total] = await Promise.all([
    CustomerActivityModel.find(filter).populate("customer", "name mobile").populate("assignedTo", "name").sort(q.due === "1" ? { dueDate: 1 } : { createdAt: -1 }).skip(skip).limit(limit).lean(),
    CustomerActivityModel.countDocuments(filter),
  ]);
  return ok(response, paginated(items, total, page, limit));
}

export async function createActivity(request, response) {
  const actor = request.erpUser;
  const body = request.body || {};
  if (!isId(body.customer) || !(await CustomerModel.exists({ _id: body.customer }))) throw new HttpError(400, "Choose a customer");
  if (!["note", "call", "visit", "follow_up", "complaint", "feedback"].includes(body.type)) throw new HttpError(400, "Choose the activity type");
  if (!text(body.subject)) throw new HttpError(400, "Enter a subject");
  const dueDate = body.dueDate ? new Date(body.dueDate) : null;
  if (body.type === "follow_up" && !dueDate) throw new HttpError(400, "Choose when to follow up");
  const rating = body.type === "feedback" && body.rating ? Number(body.rating) : null;
  if (rating !== null && !(rating >= 1 && rating <= 5)) throw new HttpError(400, "Rating must be 1 to 5");

  const activity = await CustomerActivityModel.create({
    customer: body.customer, type: body.type, subject: text(body.subject), notes: text(body.notes), dueDate, rating,
    status: ["follow_up", "complaint"].includes(body.type) ? "open" : "done",
    assignedTo: (await resolveSalesperson(body.assignedTo)) || actor._id,
    createdBy: actor._id, createdByName: actor.name,
  });
  return ok(response, activity, "Saved", 201);
}

export async function closeActivity(request, response) {
  if (!isId(request.params.id)) throw new HttpError(400, "Invalid activity");
  const activity = await CustomerActivityModel.findById(request.params.id);
  if (!activity) throw new HttpError(404, "Activity not found");
  activity.status = "done";
  activity.closedAt = new Date();
  activity.closingNote = text(request.body?.note);
  await activity.save();
  if (activity.type === "complaint") {
    await logAudit(request, { action: "customer.complaint_closed", module: "customers", entityType: "CustomerActivity", entityId: activity._id, description: `Closed complaint: ${activity.subject}` });
  }
  return ok(response, activity, "Marked done");
}

// ═════════════════════════════ RECEIVABLES ═════════════════════════════

// ── GET /api/erp/sales/receivables ── who owes us, overdue first
export async function receivablesReport(request, response) {
  const balances = await customerBalances();
  const ids = [...balances.entries()].filter(([, b]) => Math.abs(b.balance) > 0.005).map(([id]) => id);
  const [customers, stats] = await Promise.all([
    CustomerModel.find({ _id: { $in: ids } }).select("name businessName code mobile whatsapp creditLimit paymentTermsDays").lean(),
    invoiceStats(ids),
  ]);
  const rows = customers
    .map((c) => {
      const b = balances.get(String(c._id));
      const s = stats.get(String(c._id)) || {};
      return {
        ...c, balance: b.balance, overdue: s.overdue || 0, oldestDue: s.oldestDue || null,
        daysOverdue: s.oldestDue && new Date(s.oldestDue) < new Date() ? Math.floor((Date.now() - new Date(s.oldestDue)) / 864e5) : 0,
        overLimit: b.balance > c.creditLimit + 0.005,
      };
    })
    .sort((a, b) => b.overdue - a.overdue || b.balance - a.balance);
  const owing = rows.filter((r) => r.balance > 0);
  return ok(response, {
    rows,
    totals: {
      receivable: round2(owing.reduce((s, r) => s + r.balance, 0)),
      overdue: round2(rows.reduce((s, r) => s + r.overdue, 0)),
      advances: round2(rows.filter((r) => r.balance < 0).reduce((s, r) => s - r.balance, 0)),
      customers: owing.length,
    },
  });
}
