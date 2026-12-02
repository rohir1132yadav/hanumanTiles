import mongoose from "mongoose";
import SupplierModel from "../models/supplier.model.js";
import { PurchaseOrderModel, GoodsReceiptModel, PurchaseInvoiceModel } from "../models/purchase.models.js";
import { HttpError, ok } from "../utils/http.js";
import { logAudit, diffFields } from "../utils/audit.js";
import { getPagination, paginated, escapeRegex } from "../utils/pagination.js";
import { uniqueCode, isValidCode } from "../utils/codes.js";
import { withTransaction } from "../utils/transaction.js";
import { round2 } from "../services/stockService.js";
import { postLedger, supplierBalances, supplierStatement } from "../services/purchaseService.js";

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));
const text = (v) => String(v ?? "").trim();
const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const EDITABLE = ["name", "companyName", "contactPerson", "phone", "whatsapp", "email", "address", "gstin", "pan",
  "registrationNumber", "bank", "paymentTermsDays", "creditLimit", "rating", "notes", "documents", "agreement", "status"];

/** Cleans supplier fields from the request body. */
function supplierData(body, current = {}) {
  const data = {};
  const has = (k) => body[k] !== undefined;
  for (const key of ["name", "companyName", "contactPerson", "phone", "whatsapp", "registrationNumber", "notes"]) if (has(key)) data[key] = text(body[key]);
  if (has("email")) {
    data.email = text(body.email).toLowerCase();
    if (data.email && !/^\S+@\S+\.\S+$/.test(data.email)) throw new HttpError(400, "Enter a valid email");
  }
  if (has("gstin")) {
    data.gstin = text(body.gstin).toUpperCase();
    if (data.gstin && !GSTIN.test(data.gstin)) throw new HttpError(400, "GSTIN must be 15 characters, e.g. 08ABCDE1234F1Z5");
  }
  if (has("pan")) data.pan = text(body.pan).toUpperCase();
  if (has("address")) {
    const a = body.address || {};
    data.address = { ...(current.address || {}), line1: text(a.line1), line2: text(a.line2), city: text(a.city), state: text(a.state), pincode: text(a.pincode) };
  }
  if (has("bank")) {
    const b = body.bank || {};
    data.bank = {
      accountName: text(b.accountName), accountNumber: text(b.accountNumber), ifsc: text(b.ifsc).toUpperCase(),
      bankName: text(b.bankName), branchName: text(b.branchName), upiId: text(b.upiId),
    };
    if (data.bank.ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(data.bank.ifsc)) throw new HttpError(400, "IFSC must look like SBIN0001234");
  }
  for (const key of ["paymentTermsDays", "creditLimit"]) {
    if (has(key)) {
      const n = Number(body[key]);
      if (!Number.isFinite(n) || n < 0) throw new HttpError(400, `${key === "creditLimit" ? "Credit limit" : "Payment terms"} cannot be negative`);
      data[key] = round2(n);
    }
  }
  if (has("rating")) {
    const r = Number(body.rating);
    if (!(r >= 0 && r <= 5)) throw new HttpError(400, "Rating must be 0 to 5");
    data.rating = r;
  }
  if (has("documents")) data.documents = (body.documents || []).filter((d) => d?.url).map((d) => ({ name: text(d.name) || "Document", url: text(d.url) }));
  if (has("agreement")) {
    const ag = body.agreement || {};
    const date = (v) => (v ? new Date(v) : null);
    data.agreement = { startDate: date(ag.startDate), endDate: date(ag.endDate), terms: text(ag.terms) };
  }
  if (has("status")) {
    if (!["active", "inactive"].includes(body.status)) throw new HttpError(400, "Invalid status");
    data.status = body.status;
  }
  return data;
}

async function assertUniqueGstin(gstin, excludeId = null) {
  if (!gstin) return;
  const clash = await SupplierModel.findOne({ gstin, ...(excludeId ? { _id: { $ne: excludeId } } : {}) }).select("name");
  if (clash) throw new HttpError(409, `GSTIN already belongs to supplier ${clash.name}`);
}

/** Open bills per supplier: { due, overdue, dueSoon, oldestDue } */
async function openBillsBySupplier(supplierIds = null) {
  const now = new Date();
  const soon = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const match = { status: { $in: ["unpaid", "partially_paid"] } };
  if (supplierIds) match.supplier = { $in: supplierIds.map((id) => new mongoose.Types.ObjectId(String(id))) };
  const rows = await PurchaseInvoiceModel.aggregate([
    { $match: match },
    { $addFields: { due: { $subtract: ["$totals.grandTotal", "$paidAmount"] } } },
    {
      $group: {
        _id: "$supplier",
        due: { $sum: "$due" },
        overdue: { $sum: { $cond: [{ $lt: ["$dueDate", now] }, "$due", 0] } },
        dueSoon: { $sum: { $cond: [{ $and: [{ $gte: ["$dueDate", now] }, { $lte: ["$dueDate", soon] }] }, "$due", 0] } },
        openBills: { $sum: 1 },
        oldestDue: { $min: "$dueDate" },
      },
    },
  ]);
  return new Map(rows.map((r) => [String(r._id), { due: round2(r.due), overdue: round2(r.overdue), dueSoon: round2(r.dueSoon), openBills: r.openBills, oldestDue: r.oldestDue }]));
}

// ── GET /api/erp/suppliers ──
export async function listSuppliers(request, response) {
  const { page, limit, skip } = getPagination(request.query);
  const filter = {};
  if (["active", "inactive"].includes(request.query.status)) filter.status = request.query.status;
  if (request.query.search) {
    const regex = new RegExp(escapeRegex(request.query.search), "i");
    filter.$or = [{ name: regex }, { code: regex }, { companyName: regex }, { phone: regex }, { gstin: regex }, { "address.city": regex }];
  }
  const [items, total] = await Promise.all([
    SupplierModel.find(filter).select("-catalog -documents -bank").sort({ name: 1 }).skip(skip).limit(limit).lean(),
    SupplierModel.countDocuments(filter),
  ]);
  const ids = items.map((s) => s._id);
  const [balances, bills] = await Promise.all([supplierBalances(ids), openBillsBySupplier(ids)]);
  return ok(response, paginated(items.map((s) => ({
    ...s,
    balance: balances.get(String(s._id))?.balance || 0,
    overdue: bills.get(String(s._id))?.overdue || 0,
  })), total, page, limit));
}

// ── GET /api/erp/suppliers/:id ── details + performance
export async function getSupplier(request, response) {
  if (!isId(request.params.id)) throw new HttpError(400, "Invalid supplier id");
  const supplier = await SupplierModel.findById(request.params.id).populate("catalog.product", "name sku units").lean();
  if (!supplier) throw new HttpError(404, "Supplier not found");

  const [balances, bills, orders, receipts] = await Promise.all([
    supplierBalances([supplier._id]),
    openBillsBySupplier([supplier._id]),
    PurchaseOrderModel.find({ supplier: supplier._id, status: { $nin: ["rejected", "cancelled"] } }).select("status expectedDate totals.grandTotal").lean(),
    GoodsReceiptModel.find({ supplier: supplier._id }).sort({ receivedAt: -1 }).limit(500).select("purchaseOrder receivedAt lines.receivedQty lines.rejectedQty").lean(),
  ]);

  // Performance: on-time deliveries and quality
  const expected = new Map(orders.map((o) => [String(o._id), o.expectedDate]));
  let onTime = 0;
  let withDate = 0;
  let received = 0;
  let rejected = 0;
  for (const grn of receipts) {
    const due = expected.get(String(grn.purchaseOrder));
    if (due) {
      withDate += 1;
      const endOfDay = new Date(due);
      endOfDay.setUTCHours(23, 59, 59, 999);
      if (new Date(grn.receivedAt) <= endOfDay) onTime += 1;
    }
    for (const l of grn.lines) {
      received += l.receivedQty;
      rejected += l.rejectedQty;
    }
  }
  const leadTimes = supplier.catalog.map((c) => c.leadTimeDays).filter((d) => d !== null && d !== undefined);

  const balance = balances.get(String(supplier._id)) || { billed: 0, paid: 0, balance: 0 };
  return ok(response, {
    ...supplier,
    account: { ...balance, ...(bills.get(String(supplier._id)) || { due: 0, overdue: 0, dueSoon: 0, openBills: 0 }) },
    performance: {
      orders: orders.length,
      openOrders: orders.filter((o) => ["approved", "partially_received"].includes(o.status)).length,
      totalOrdered: round2(orders.reduce((s, o) => s + (o.totals?.grandTotal || 0), 0)),
      deliveries: receipts.length,
      onTimePercent: withDate ? Math.round((onTime / withDate) * 100) : null,
      rejectionPercent: received ? Math.round((rejected / received) * 1000) / 10 : null,
      avgLeadTimeDays: leadTimes.length ? Math.round(leadTimes.reduce((s, d) => s + d, 0) / leadTimes.length) : null,
    },
  });
}

// ── POST /api/erp/suppliers ──
export async function createSupplier(request, response) {
  const actor = request.erpUser;
  const body = request.body || {};
  const data = supplierData(body);
  if (!data.name) throw new HttpError(400, "Provide supplier name");
  await assertUniqueGstin(data.gstin);

  let code = body.code ? text(body.code).toUpperCase() : null;
  if (code && !isValidCode(code)) throw new HttpError(400, "Code must be 2-6 letters or numbers");
  if (code && (await SupplierModel.exists({ code }))) throw new HttpError(409, "This code is already used");
  code = code || (await uniqueCode(SupplierModel, data.name));

  const openingBalance = round2(Number(body.openingBalance) || 0);

  const supplier = await withTransaction(async (session) => {
    const [doc] = await SupplierModel.create([{ ...data, code, openingBalance, createdBy: actor._id }], { session });
    if (openingBalance !== 0) {
      await postLedger({
        supplier: doc._id, type: "opening",
        credit: openingBalance > 0 ? openingBalance : 0, debit: openingBalance < 0 ? -openingBalance : 0,
        ref: { type: "Supplier", id: doc._id, number: doc.code }, narration: "Opening balance", actor, session,
      });
    }
    return doc;
  });

  await logAudit(request, {
    action: "supplier.create", module: "suppliers", entityType: "Supplier", entityId: supplier._id,
    description: `Added supplier ${supplier.name} (${supplier.code})${openingBalance ? ` with opening balance ₹${openingBalance}` : ""}`,
    after: { name: supplier.name, gstin: supplier.gstin, paymentTermsDays: supplier.paymentTermsDays, creditLimit: supplier.creditLimit },
  });
  return ok(response, supplier, "Supplier added", 201);
}

// ── PATCH /api/erp/suppliers/:id ── (code and opening balance cannot change)
export async function updateSupplier(request, response) {
  if (!isId(request.params.id)) throw new HttpError(400, "Invalid supplier id");
  const supplier = await SupplierModel.findById(request.params.id);
  if (!supplier) throw new HttpError(404, "Supplier not found");
  const before = supplier.toObject();
  const data = supplierData(request.body || {}, before);
  if (data.name !== undefined && !data.name) throw new HttpError(400, "Name cannot be empty");
  await assertUniqueGstin(data.gstin, supplier._id);

  if (data.status === "inactive" && supplier.status === "active") {
    const open = await PurchaseOrderModel.countDocuments({ supplier: supplier._id, status: { $in: ["pending_approval", "changes_requested", "approved", "partially_received"] } });
    if (open) throw new HttpError(400, `${open} purchase order(s) with this supplier are still open`);
  }

  supplier.set(data);
  await supplier.save();

  const { before: oldValues, after: newValues, changed } = diffFields(before, supplier.toObject(), EDITABLE);
  if (changed) {
    // Never write bank account numbers in full into the audit log
    for (const values of [oldValues, newValues]) {
      if (values.bank?.accountNumber) values.bank = { ...values.bank, accountNumber: `••••${values.bank.accountNumber.slice(-4)}` };
    }
    await logAudit(request, {
      action: data.status === "inactive" ? "supplier.deactivate" : "supplier.update", module: "suppliers",
      entityType: "Supplier", entityId: supplier._id, description: `Updated supplier ${supplier.name}`,
      before: oldValues, after: newValues,
    });
  }
  return ok(response, supplier, "Supplier updated");
}

// ── GET /api/erp/suppliers/:id/statement?from=&to= ──
export async function getStatement(request, response) {
  if (!isId(request.params.id)) throw new HttpError(400, "Invalid supplier id");
  const supplier = await SupplierModel.findById(request.params.id).select("name code gstin address paymentTermsDays").lean();
  if (!supplier) throw new HttpError(404, "Supplier not found");
  const from = request.query.from ? new Date(request.query.from) : null;
  const to = request.query.to ? new Date(`${request.query.to}T23:59:59.999Z`) : null;
  if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) throw new HttpError(400, "Invalid date");
  return ok(response, { supplier, ...(await supplierStatement(supplier._id, { from, to })) });
}

// ── GET /api/erp/purchases/payables ── who we owe, and what is overdue
export async function payablesReport(request, response) {
  const [balances, bills] = await Promise.all([supplierBalances(), openBillsBySupplier()]);
  const ids = [...new Set([...balances.keys(), ...bills.keys()])];
  const suppliers = await SupplierModel.find({ _id: { $in: ids } }).select("name code phone paymentTermsDays creditLimit status").lean();

  const rows = suppliers
    .map((s) => {
      const b = balances.get(String(s._id)) || { balance: 0 };
      const o = bills.get(String(s._id)) || { due: 0, overdue: 0, dueSoon: 0, openBills: 0, oldestDue: null };
      return { ...s, balance: b.balance, ...o, overLimit: s.creditLimit > 0 && b.balance > s.creditLimit };
    })
    .filter((r) => Math.abs(r.balance) > 0.005 || r.openBills > 0)
    .sort((a, b) => b.overdue - a.overdue || b.balance - a.balance);

  return ok(response, {
    rows,
    totals: {
      balance: round2(rows.reduce((s, r) => s + r.balance, 0)),
      overdue: round2(rows.reduce((s, r) => s + r.overdue, 0)),
      dueSoon: round2(rows.reduce((s, r) => s + r.dueSoon, 0)),
      suppliers: rows.length,
    },
  });
}
