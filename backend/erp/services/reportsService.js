import mongoose from "mongoose";
import CustomerModel from "../../models/customer.model.js";
import ProductModel from "../models/product.model.js";
import StockLotModel from "../models/stockLot.model.js";
import StockMovementModel from "../models/stockMovement.model.js";
import SupplierModel from "../models/supplier.model.js";
import ApprovalRequestModel from "../models/approvalRequest.model.js";
import { SalesInvoiceModel, SalesReturnModel } from "../models/sales.models.js";
import { PurchaseInvoiceModel } from "../models/purchase.models.js";
import { DeliveryModel } from "../models/delivery.models.js";
import { PayrollRunModel } from "../models/hr.models.js";
import { getApprovalType } from "../approvalTypes.js";
import { branchScope, assertBranchAccess } from "../utils/branchScope.js";
import { HttpError } from "../utils/http.js";
import { customerBalances } from "./salesService.js";
import { monthGrid } from "./hrService.js";

// ─────────────────────────────────────────────────────────────
// Phase 9: report engine.
//
// Every report declares:
//   key, title, group, description
//   permissions  - the user needs reports.view AND one of these (module access)
//   filters      - what the screen shows: date | month | branch | warehouse | category | select
//   run(filters, request) -> { columns, rows, totals?, chart?, summary?, note? }
// Column types: text, number, qty, money, percent, date, datetime.
// The admin app draws every report with the same screen, and CSV export uses the same run().
// ─────────────────────────────────────────────────────────────

const TZ = process.env.BUSINESS_TIMEZONE || "Asia/Kolkata";
const MAX_ROWS = 5000;
const DAY = 86400000;
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || ""));
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const r3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
const monthStart = () => `${today().slice(0, 8)}01`;
const POSTED = ["unpaid", "partially_paid", "paid"];

function dateRange(f) {
  const from = /^\d{4}-\d{2}-\d{2}$/.test(f.from || "") ? f.from : monthStart();
  const to = /^\d{4}-\d{2}-\d{2}$/.test(f.to || "") ? f.to : today();
  if (to < from) throw new HttpError(400, "The end date is before the start date");
  return { from: new Date(`${from}T00:00:00+05:30`), to: new Date(`${to}T23:59:59.999+05:30`), fromText: from, toText: to };
}

/** Branch limit for the user + the branch chosen in the filter. */
function branchMatch(request, f, field = "branch", allowNull = false) {
  if (isId(f.branch)) {
    assertBranchAccess(request, f.branch);
    return { [field]: oid(f.branch) };
  }
  const scope = branchScope(request);
  if (scope === null) return {};
  const inScope = { [field]: { $in: scope.map(oid) } };
  return allowNull ? { $or: [{ [field]: null }, inScope] } : inScope;
}

const col = (key, label, type = "text", extra = {}) => ({ key, label, type, ...extra });

function totalsOf(columns, rows) {
  const t = {};
  for (const c of columns) if (c.total) t[c.key] = c.type === "qty" ? r3(rows.reduce((s, r) => s + (Number(r[c.key]) || 0), 0)) : r2(rows.reduce((s, r) => s + (Number(r[c.key]) || 0), 0));
  return t;
}

function finish({ columns, rows, chart = null, summary = null, note = "" }) {
  const truncated = rows.length > MAX_ROWS;
  const list = truncated ? rows.slice(0, MAX_ROWS) : rows;
  return { columns, rows: list, totals: totalsOf(columns, list), chart, summary, note, truncated, count: list.length };
}

const topChart = (rows, x, y, n = 10, type = "bar") => ({ type, x, series: [y], data: [...rows].sort((a, b) => b[y] - a[y]).slice(0, n) });

const F = {
  from: { name: "from", type: "date", label: "From" },
  to: { name: "to", type: "date", label: "To" },
  branch: { name: "branch", type: "branch", label: "Branch" },
  warehouse: { name: "warehouse", type: "warehouse", label: "Godown" },
  category: { name: "category", type: "category", label: "Category" },
  month: { name: "month", type: "month", label: "Month" },
};

// ═════════════════════════════ SALES ═════════════════════════════

async function salesRegister(f, request) {
  const { from, to } = dateRange(f);
  const match = { ...branchMatch(request, f), invoiceDate: { $gte: from, $lte: to }, status: f.status === "all" ? { $in: [...POSTED, "cancelled"] } : { $in: POSTED } };
  if (["pos", "invoice", "order"].includes(f.channel)) match.channel = f.channel;
  if (f.gst === "b2b") match.customerGstin = { $nin: ["", null] };
  if (f.gst === "b2c") match.customerGstin = { $in: ["", null] };
  const docs = await SalesInvoiceModel.find(match).select("-lines").sort({ invoiceDate: 1 }).lean();
  const rows = docs.map((i) => ({
    _link: `/sales/invoices/${i._id}`,
    number: i.number, date: i.invoiceDate, customer: i.customerName, gstin: i.customerGstin, channel: i.channel, status: i.status,
    taxable: i.totals.taxable, cgst: i.totals.cgst, sgst: i.totals.sgst, igst: i.totals.igst, charges: i.totals.charges, total: i.totals.grandTotal,
    paid: i.paidAmount, credited: i.creditedAmount, balance: i.status === "cancelled" ? 0 : r2(i.totals.grandTotal - i.paidAmount - i.creditedAmount),
  }));
  const byDay = new Map();
  for (const r of rows.filter((x) => x.status !== "cancelled")) {
    const d = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(r.date);
    byDay.set(d, r2((byDay.get(d) || 0) + r.taxable));
  }
  return finish({
    columns: [
      col("number", "Invoice"), col("date", "Date", "date"), col("customer", "Customer"), col("gstin", "GSTIN"), col("channel", "Channel"),
      col("taxable", "Taxable", "money", { total: true }), col("cgst", "CGST", "money", { total: true }), col("sgst", "SGST", "money", { total: true }),
      col("igst", "IGST", "money", { total: true }), col("charges", "Charges", "money", { total: true }), col("total", "Invoice total", "money", { total: true }),
      col("paid", "Received", "money", { total: true }), col("balance", "Balance", "money", { total: true }), col("status", "Status"),
    ],
    rows,
    chart: { type: "line", x: "day", series: ["taxable"], data: [...byDay].map(([day, taxable]) => ({ day, taxable })) },
  });
}

/** Invoice lines net of returns. groupKey: "product" | "category" | "brand" */
async function salesLines(f, request, groupKey) {
  const { from, to } = dateRange(f);
  const pipeline = [
    { $match: { ...branchMatch(request, f), invoiceDate: { $gte: from, $lte: to }, status: { $in: POSTED } } },
    { $unwind: "$lines" },
    { $lookup: { from: "products", localField: "lines.product", foreignField: "_id", as: "p", pipeline: [{ $project: { category: 1, brand: 1 } }] } },
    {
      $project: {
        product: "$lines.product", name: "$lines.productName", sku: "$lines.sku", unit: "$lines.unit",
        category: { $first: "$p.category" }, brand: { $first: "$p.brand" },
        qty: { $subtract: ["$lines.quantity", "$lines.returnedQty"] },
        share: { $cond: [{ $gt: ["$lines.quantity", 0] }, { $divide: [{ $subtract: ["$lines.quantity", "$lines.returnedQty"] }, "$lines.quantity"] }, 0] },
        taxable: "$lines.taxable", cost: "$lines.costPrice",
      },
    },
  ];
  if (isId(f.category)) pipeline.push({ $match: { category: oid(f.category) } });
  const idExpr = groupKey === "product" ? "$product" : `$${groupKey}`;
  pipeline.push({
    $group: {
      _id: idExpr, name: { $first: "$name" }, sku: { $first: "$sku" }, unit: { $first: "$unit" },
      qty: { $sum: "$qty" }, taxable: { $sum: { $multiply: ["$taxable", "$share"] } }, cost: { $sum: { $multiply: ["$cost", "$qty"] } }, invoices: { $sum: 1 },
    },
  });
  if (groupKey !== "product") {
    const coll = groupKey === "category" ? "categories" : "brands";
    pipeline.push({ $lookup: { from: coll, localField: "_id", foreignField: "_id", as: "g", pipeline: [{ $project: { name: 1 } }] } }, { $set: { name: { $ifNull: [{ $first: "$g.name" }, "(none)"] } } });
  }
  pipeline.push({ $sort: { taxable: -1 } });
  const rows = (await SalesInvoiceModel.aggregate(pipeline)).map((r) => {
    const taxable = r2(r.taxable);
    const cost = r2(r.cost);
    return { _link: groupKey === "product" ? `/products/${r._id}` : null, name: r.name, sku: r.sku, unit: r.unit, qty: r3(r.qty), lines: r.invoices, taxable, cost, profit: r2(taxable - cost), margin: taxable > 0 ? r2(((taxable - cost) / taxable) * 100) : null };
  });
  return rows;
}

async function salesByProduct(f, request) {
  const rows = await salesLines(f, request, "product");
  return finish({
    columns: [col("name", "Product"), col("sku", "SKU"), col("qty", "Qty sold (net)", "qty"), col("unit", "Unit"), col("taxable", "Net sales", "money", { total: true }), col("cost", "Cost", "money", { total: true }), col("profit", "Gross profit", "money", { total: true }), col("margin", "Margin %", "percent")],
    rows, chart: topChart(rows, "name", "taxable"),
  });
}

async function salesByGroup(f, request, key) {
  const rows = await salesLines(f, request, key);
  return finish({
    columns: [col("name", key === "category" ? "Category" : "Brand"), col("lines", "Invoice lines", "number", { total: true }), col("taxable", "Net sales", "money", { total: true }), col("cost", "Cost", "money", { total: true }), col("profit", "Gross profit", "money", { total: true }), col("margin", "Margin %", "percent")],
    rows, chart: { ...topChart(rows, "name", "taxable", 12), type: "bar" },
  });
}

async function salesByCustomer(f, request) {
  const { from, to } = dateRange(f);
  const rows = (await SalesInvoiceModel.aggregate([
    { $match: { ...branchMatch(request, f), invoiceDate: { $gte: from, $lte: to }, status: { $in: POSTED } } },
    {
      $group: {
        _id: { $ifNull: ["$customer", "walk-in"] }, name: { $first: { $cond: [{ $ifNull: ["$customer", false] }, "$customerName", "Walk-in customers"] } },
        mobile: { $first: { $cond: [{ $ifNull: ["$customer", false] }, "$customerMobile", ""] } },
        invoices: { $sum: 1 }, taxable: { $sum: "$totals.taxable" }, total: { $sum: "$totals.grandTotal" }, returned: { $sum: "$returnedAmount" },
        balance: { $sum: { $subtract: ["$totals.grandTotal", { $add: ["$paidAmount", "$creditedAmount"] }] } }, cost: { $sum: "$costTotal" },
      },
    },
    { $sort: { taxable: -1 } },
  ])).map((r) => ({ _link: r._id === "walk-in" ? null : `/customers/${r._id}`, name: r.name, mobile: r.mobile, invoices: r.invoices, taxable: r2(r.taxable), total: r2(r.total), returned: r2(r.returned), balance: r2(r.balance), profit: r2(r.taxable - r.cost) }));
  return finish({
    columns: [col("name", "Customer"), col("mobile", "Mobile"), col("invoices", "Invoices", "number", { total: true }), col("taxable", "Sales (taxable)", "money", { total: true }), col("total", "Billed", "money", { total: true }), col("returned", "Returned", "money", { total: true }), col("balance", "Unpaid on these", "money", { total: true }), col("profit", "Gross profit", "money", { total: true })],
    rows, chart: topChart(rows, "name", "taxable"),
  });
}

async function salesTrend(f, request) {
  const { from, to } = dateRange({ from: f.from || `${today().slice(0, 4)}-01-01`, to: f.to });
  const rows = (await SalesInvoiceModel.aggregate([
    { $match: { ...branchMatch(request, f), invoiceDate: { $gte: from, $lte: to }, status: { $in: POSTED } } },
    {
      $group: {
        _id: { $dateToString: { format: "%Y-%m", date: "$invoiceDate", timezone: TZ } },
        invoices: { $sum: 1 }, taxable: { $sum: "$totals.taxable" }, returned: { $sum: "$returnedAmount" }, cost: { $sum: "$costTotal" }, discount: { $sum: "$discountValue" },
        customers: { $addToSet: "$customer" },
      },
    },
    { $sort: { _id: 1 } },
  ])).map((r) => ({ month: r._id, invoices: r.invoices, taxable: r2(r.taxable), returned: r2(r.returned), discount: r2(r.discount), profit: r2(r.taxable - r.cost), customers: r.customers.filter(Boolean).length, avgBill: r.invoices ? r2(r.taxable / r.invoices) : 0 }));
  return finish({
    columns: [col("month", "Month"), col("invoices", "Invoices", "number", { total: true }), col("customers", "Customers", "number"), col("taxable", "Sales (taxable)", "money", { total: true }), col("profit", "Gross profit", "money", { total: true }), col("discount", "Discount given", "money", { total: true }), col("returned", "Returns", "money", { total: true }), col("avgBill", "Average bill", "money")],
    rows, chart: { type: "line", x: "month", series: ["taxable", "profit"], data: rows },
  });
}

async function hsnSummary(f, request) {
  const { from, to } = dateRange(f);
  const rows = (await SalesInvoiceModel.aggregate([
    { $match: { ...branchMatch(request, f), invoiceDate: { $gte: from, $lte: to }, status: { $in: POSTED } } },
    { $unwind: "$lines" },
    {
      $group: {
        _id: { hsn: "$lines.hsnCode", rate: "$lines.taxRate", unit: "$lines.unit" },
        qty: { $sum: "$lines.quantity" }, taxable: { $sum: "$lines.taxable" },
        intraTax: { $sum: { $cond: [{ $eq: ["$taxType", "intra"] }, "$lines.taxAmount", 0] } },
        igst: { $sum: { $cond: [{ $eq: ["$taxType", "inter"] }, "$lines.taxAmount", 0] } },
      },
    },
    { $sort: { "_id.hsn": 1, "_id.rate": 1 } },
  ])).map((r) => ({ hsn: r._id.hsn || "(no HSN)", unit: r._id.unit, rate: r._id.rate, qty: r3(r.qty), taxable: r2(r.taxable), cgst: r2(r.intraTax / 2), sgst: r2(r.intraTax - r2(r.intraTax / 2)), igst: r2(r.igst), total: r2(r.taxable + r.intraTax + r.igst) }));
  return finish({
    columns: [col("hsn", "HSN"), col("unit", "UQC"), col("rate", "GST %", "number"), col("qty", "Quantity", "qty"), col("taxable", "Taxable value", "money", { total: true }), col("cgst", "CGST", "money", { total: true }), col("sgst", "SGST", "money", { total: true }), col("igst", "IGST", "money", { total: true }), col("total", "Total value", "money", { total: true })],
    rows, note: "Outward supplies on tax invoices (GSTR-1 table 12). Credit notes are in the Credit note register.",
  });
}

async function creditNotes(f, request) {
  const { from, to } = dateRange(f);
  const docs = await SalesReturnModel.find({ ...branchMatch(request, f), status: "completed", completedAt: { $gte: from, $lte: to } }).select("-lines").sort({ completedAt: 1 }).lean();
  const rows = docs.map((r) => ({ _link: `/sales/returns/${r._id}`, number: r.number, date: r.completedAt, invoice: r.invoiceNumber, customer: r.customerName, taxable: r.totals.taxable, cgst: r.totals.cgst, sgst: r.totals.sgst, igst: r.totals.igst, total: r.totals.grandTotal, refund: r.refund?.amount || 0, reason: r.reason }));
  return finish({ columns: [col("number", "Credit note"), col("date", "Date", "date"), col("invoice", "Invoice"), col("customer", "Customer"), col("taxable", "Taxable", "money", { total: true }), col("cgst", "CGST", "money", { total: true }), col("sgst", "SGST", "money", { total: true }), col("igst", "IGST", "money", { total: true }), col("total", "Total", "money", { total: true }), col("refund", "Refunded", "money", { total: true }), col("reason", "Reason")], rows });
}

// ═════════════════════════════ PURCHASES ═════════════════════════════

async function purchaseRegister(f, request) {
  const { from, to } = dateRange(f);
  const docs = await PurchaseInvoiceModel.find({ ...branchMatch(request, f, "branch", true), invoiceDate: { $gte: from, $lte: to }, status: { $ne: "cancelled" } }).select("-lines").sort({ invoiceDate: 1 }).lean();
  const suppliers = new Map((await SupplierModel.find({ _id: { $in: [...new Set(docs.map((d) => String(d.supplier)))] } }).select("gstin").lean()).map((s) => [String(s._id), s.gstin]));
  const rows = docs.map((b) => ({
    _link: `/purchases/invoices/${b._id}`, number: b.number, billNo: b.supplierInvoiceNumber, date: b.invoiceDate, supplier: b.supplierName, gstin: suppliers.get(String(b.supplier)) || "",
    taxable: b.totals.taxable, cgst: b.totals.cgst, sgst: b.totals.sgst, igst: b.totals.igst, charges: b.totals.charges, total: b.totals.grandTotal, paid: b.paidAmount, balance: r2(b.totals.grandTotal - b.paidAmount), status: b.status,
  }));
  return finish({
    columns: [col("number", "Our ref"), col("billNo", "Supplier bill no."), col("date", "Bill date", "date"), col("supplier", "Supplier"), col("gstin", "GSTIN"), col("taxable", "Taxable", "money", { total: true }), col("cgst", "CGST", "money", { total: true }), col("sgst", "SGST", "money", { total: true }), col("igst", "IGST", "money", { total: true }), col("charges", "Charges", "money", { total: true }), col("total", "Bill total", "money", { total: true }), col("paid", "Paid", "money", { total: true }), col("balance", "Balance", "money", { total: true }), col("status", "Status")],
    rows,
  });
}

async function purchasesBySupplier(f, request) {
  const { from, to } = dateRange(f);
  const rows = (await PurchaseInvoiceModel.aggregate([
    { $match: { ...branchMatch(request, f, "branch", true), invoiceDate: { $gte: from, $lte: to }, status: { $ne: "cancelled" } } },
    { $group: { _id: "$supplier", name: { $first: "$supplierName" }, bills: { $sum: 1 }, taxable: { $sum: "$totals.taxable" }, tax: { $sum: "$totals.tax" }, total: { $sum: "$totals.grandTotal" }, paid: { $sum: "$paidAmount" } } },
    { $sort: { total: -1 } },
  ])).map((r) => ({ _link: `/suppliers/${r._id}`, name: r.name, bills: r.bills, taxable: r2(r.taxable), tax: r2(r.tax), total: r2(r.total), balance: r2(r.total - r.paid) }));
  return finish({ columns: [col("name", "Supplier"), col("bills", "Bills", "number", { total: true }), col("taxable", "Purchases (taxable)", "money", { total: true }), col("tax", "GST", "money", { total: true }), col("total", "Total", "money", { total: true }), col("balance", "Unpaid on these", "money", { total: true })], rows, chart: topChart(rows, "name", "taxable") });
}

// ═════════════════════════════ STOCK ═════════════════════════════

function lotMatch(request, f) {
  const m = { ...branchMatch(request, f) };
  if (isId(f.warehouse)) m.warehouse = oid(f.warehouse);
  return m;
}

const productJoin = [
  { $lookup: { from: "products", localField: "_id.product", foreignField: "_id", as: "p", pipeline: [{ $project: { name: 1, sku: 1, units: 1, category: 1, stockSettings: 1, pricing: 1 } }] } },
  { $set: { p: { $first: "$p" } } },
  { $lookup: { from: "categories", localField: "p.category", foreignField: "_id", as: "c", pipeline: [{ $project: { name: 1 } }] } },
];

async function stockValuation(f, request) {
  const pipeline = [
    { $match: { ...lotMatch(request, f), quantity: { $ne: 0 } } },
    {
      $group: {
        _id: { product: "$product", warehouse: "$warehouse" },
        good: { $sum: { $cond: [{ $eq: ["$condition", "good"] }, "$quantity", 0] } },
        damaged: { $sum: { $cond: [{ $ne: ["$condition", "good"] }, "$quantity", 0] } },
        reserved: { $sum: "$reserved" }, value: { $sum: { $multiply: ["$quantity", "$unitCost"] } }, lots: { $sum: 1 },
      },
    },
    ...productJoin,
    { $lookup: { from: "warehouses", localField: "_id.warehouse", foreignField: "_id", as: "w", pipeline: [{ $project: { name: 1 } }] } },
  ];
  if (isId(f.category)) pipeline.push({ $match: { "p.category": oid(f.category) } });
  pipeline.push({ $sort: { value: -1 } });
  const rows = (await StockLotModel.aggregate(pipeline)).map((r) => ({
    _link: `/products/${r._id.product}`, name: r.p?.name, sku: r.p?.sku, category: r.c?.[0]?.name || "", warehouse: r.w?.[0]?.name || "", unit: r.p?.units?.base,
    lots: r.lots, good: r3(r.good), damaged: r3(r.damaged), reserved: r3(r.reserved), available: r3(r.good - r.reserved), value: r2(r.value),
  }));
  const byCat = new Map();
  for (const r of rows) byCat.set(r.category || "(none)", r2((byCat.get(r.category || "(none)") || 0) + r.value));
  return finish({
    columns: [col("name", "Product"), col("sku", "SKU"), col("category", "Category"), col("warehouse", "Godown"), col("lots", "Batches/shades", "number"), col("good", "Good qty", "qty"), col("reserved", "Reserved", "qty"), col("available", "Free to sell", "qty"), col("damaged", "Damaged", "qty"), col("unit", "Unit"), col("value", "Value (avg cost)", "money", { total: true })],
    rows, chart: { type: "bar", x: "category", series: ["value"], data: [...byCat].map(([category, value]) => ({ category, value })).sort((a, b) => b.value - a.value) },
  });
}

async function stockAgeing(f, request) {
  const now = Date.now();
  const lots = await StockLotModel.find({ ...lotMatch(request, f), quantity: { $gt: 0 } }).select("product quantity unitCost createdAt").lean();
  const byProduct = new Map();
  for (const l of lots) {
    const age = (now - new Date(l.createdAt).getTime()) / DAY;
    const bucket = age <= 30 ? "d30" : age <= 90 ? "d90" : age <= 180 ? "d180" : "older";
    const key = String(l.product);
    if (!byProduct.has(key)) byProduct.set(key, { product: l.product, d30: 0, d90: 0, d180: 0, older: 0, qty: 0, value: 0, oldest: 0 });
    const row = byProduct.get(key);
    const value = l.quantity * l.unitCost;
    row[bucket] += value;
    row.qty += l.quantity;
    row.value += value;
    row.oldest = Math.max(row.oldest, Math.floor(age));
  }
  const products = new Map((await ProductModel.find({ _id: { $in: [...byProduct.values()].map((r) => r.product) } }).select("name sku units").lean()).map((p) => [String(p._id), p]));
  const rows = [...byProduct.values()].map((r) => {
    const p = products.get(String(r.product));
    return { _link: `/products/${r.product}`, name: p?.name, sku: p?.sku, qty: r3(r.qty), unit: p?.units?.base, d30: r2(r.d30), d90: r2(r.d90), d180: r2(r.d180), older: r2(r.older), value: r2(r.value), oldest: r.oldest };
  }).sort((a, b) => b.older - a.older || b.d180 - a.d180);
  const t = { d30: 0, d90: 0, d180: 0, older: 0 };
  for (const r of rows) for (const k of Object.keys(t)) t[k] += r[k];
  return finish({
    columns: [col("name", "Product"), col("sku", "SKU"), col("qty", "In stock", "qty"), col("unit", "Unit"), col("d30", "0-30 days", "money", { total: true }), col("d90", "31-90 days", "money", { total: true }), col("d180", "91-180 days", "money", { total: true }), col("older", "Over 180 days", "money", { total: true }), col("value", "Total value", "money", { total: true }), col("oldest", "Oldest batch (days)", "number")],
    rows, chart: { type: "bar", x: "bucket", series: ["value"], data: [["0-30", t.d30], ["31-90", t.d90], ["91-180", t.d180], ["180+", t.older]].map(([bucket, value]) => ({ bucket, value: r2(value) })) },
    note: "Age = days since the batch/shade lot first came into the godown.",
  });
}

async function deadStock(f, request) {
  const days = [30, 60, 90, 180, 365].includes(Number(f.days)) ? Number(f.days) : 90;
  const since = new Date(Date.now() - days * DAY);
  const stock = await StockLotModel.aggregate([
    { $match: { ...lotMatch(request, f), quantity: { $gt: 0 }, condition: "good" } },
    { $group: { _id: { product: "$product" }, qty: { $sum: "$quantity" }, value: { $sum: { $multiply: ["$quantity", "$unitCost"] } }, firstIn: { $min: "$createdAt" } } },
    ...productJoin,
  ]);
  const lastSales = new Map((await StockMovementModel.aggregate([
    { $match: { ...lotMatch(request, f), type: "sale_out", product: { $in: stock.map((s) => s._id.product) } } },
    { $group: { _id: "$product", last: { $max: "$createdAt" } } },
  ])).map((r) => [String(r._id), r.last]));
  const rows = stock
    .map((s) => ({ s, last: lastSales.get(String(s._id.product)) || null }))
    .filter(({ s, last }) => (last ? last < since : s.firstIn < since))
    .map(({ s, last }) => ({
      _link: `/products/${s._id.product}`, name: s.p?.name, sku: s.p?.sku, category: s.c?.[0]?.name || "", qty: r3(s.qty), unit: s.p?.units?.base, value: r2(s.value),
      lastSale: last, idleDays: Math.floor((Date.now() - new Date(last || s.firstIn).getTime()) / DAY),
    }))
    .sort((a, b) => b.value - a.value);
  return finish({
    columns: [col("name", "Product"), col("sku", "SKU"), col("category", "Category"), col("qty", "In stock", "qty"), col("unit", "Unit"), col("value", "Value locked", "money", { total: true }), col("lastSale", "Last sold", "date"), col("idleDays", "Days without a sale", "number")],
    rows, note: `Good stock with no sale in the last ${days} days. Consider a clearance offer or a transfer to another branch.`,
  });
}

async function reorder(f, request) {
  const products = await ProductModel.find({ deletedAt: null, status: "active", "stockSettings.minLevel": { $gt: 0 } }).select("name sku units stockSettings pricing.purchasePrice category").lean();
  const avail = new Map((await StockLotModel.aggregate([
    { $match: { ...lotMatch(request, f), condition: "good", product: { $in: products.map((p) => p._id) } } },
    { $group: { _id: "$product", available: { $sum: { $subtract: ["$quantity", "$reserved"] } } } },
  ])).map((r) => [String(r._id), r.available]));
  const rows = products
    .map((p) => {
      const available = r3(avail.get(String(p._id)) || 0);
      const min = p.stockSettings.minLevel;
      const max = p.stockSettings.maxLevel > min ? p.stockSettings.maxLevel : min * 2;
      const order = Math.max(0, Math.ceil(max - available));
      return { _link: `/products/${p._id}`, name: p.name, sku: p.sku, unit: p.units?.base, available, min, max, order, price: p.pricing?.purchasePrice || 0, cost: r2(order * (p.pricing?.purchasePrice || 0)) };
    })
    .filter((r) => r.available <= r.min)
    .sort((a, b) => a.available / a.min - b.available / b.min);
  return finish({
    columns: [col("name", "Product"), col("sku", "SKU"), col("available", "Free stock", "qty"), col("min", "Minimum", "qty"), col("max", "Maximum", "qty"), col("order", "Suggested order", "qty"), col("unit", "Unit"), col("price", "Last purchase price", "money"), col("cost", "Estimated cost", "money", { total: true })],
    rows, note: "Products at or below their minimum level (set on each product). Raise a purchase request from Purchases.",
  });
}

async function movementSummary(f, request) {
  const { from, to } = dateRange(f);
  const base = lotMatch(request, f);
  const [before, during] = await Promise.all([
    StockMovementModel.aggregate([{ $match: { ...base, createdAt: { $lt: from } } }, { $group: { _id: "$product", qty: { $sum: "$quantity" } } }]),
    StockMovementModel.aggregate([
      { $match: { ...base, createdAt: { $gte: from, $lte: to } } },
      {
        $group: {
          _id: "$product",
          purchased: { $sum: { $cond: [{ $eq: ["$type", "purchase_in"] }, "$quantity", 0] } },
          sold: { $sum: { $cond: [{ $eq: ["$type", "sale_out"] }, { $multiply: ["$quantity", -1] }, 0] } },
          returnsIn: { $sum: { $cond: [{ $in: ["$type", ["sales_return_in", "sale_cancel_in"]] }, "$quantity", 0] } },
          transfers: { $sum: { $cond: [{ $in: ["$type", ["transfer_in", "transfer_out"]] }, "$quantity", 0] } },
          other: { $sum: { $cond: [{ $in: ["$type", ["purchase_in", "sale_out", "sales_return_in", "sale_cancel_in", "transfer_in", "transfer_out"]] }, 0, "$quantity"] } },
          net: { $sum: "$quantity" },
        },
      },
    ]),
  ]);
  const opening = new Map(before.map((r) => [String(r._id), r.qty]));
  const ids = [...new Set([...before.map((r) => String(r._id)), ...during.map((r) => String(r._id))])];
  const products = new Map((await ProductModel.find({ _id: { $in: ids } }).select("name sku units").lean()).map((p) => [String(p._id), p]));
  const dmap = new Map(during.map((r) => [String(r._id), r]));
  const rows = ids.map((id) => {
    const d = dmap.get(id) || {};
    const open = r3(opening.get(id) || 0);
    const p = products.get(id);
    return { _link: `/products/${id}`, name: p?.name, sku: p?.sku, unit: p?.units?.base, opening: open, purchased: r3(d.purchased), sold: r3(d.sold), returnsIn: r3(d.returnsIn), transfers: r3(d.transfers), other: r3(d.other), closing: r3(open + (d.net || 0)) };
  }).filter((r) => r.opening || r.closing || r.purchased || r.sold).sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  return finish({
    columns: [col("name", "Product"), col("sku", "SKU"), col("unit", "Unit"), col("opening", "Opening", "qty"), col("purchased", "Purchased", "qty"), col("sold", "Sold", "qty"), col("returnsIn", "Returned / cancelled", "qty"), col("transfers", "Transfers (net)", "qty"), col("other", "Adjustments (net)", "qty"), col("closing", "Closing", "qty")],
    rows,
  });
}

// ═════════════════════════════ RECEIVABLES / PAYABLES ═════════════════════════════

function bucketOf(days) {
  if (days <= 0) return "current";
  if (days <= 30) return "d30";
  if (days <= 60) return "d60";
  if (days <= 90) return "d90";
  return "older";
}
const AGE_COLS = [col("current", "Not yet due", "money", { total: true }), col("d30", "1-30 days late", "money", { total: true }), col("d60", "31-60", "money", { total: true }), col("d90", "61-90", "money", { total: true }), col("older", "Over 90", "money", { total: true }), col("total", "Total due", "money", { total: true })];
const ageChart = (rows) => ({
  type: "bar", x: "bucket", series: ["amount"],
  data: [["Not due", "current"], ["1-30", "d30"], ["31-60", "d60"], ["61-90", "d90"], ["90+", "older"]].map(([bucket, k]) => ({ bucket, amount: r2(rows.reduce((s, r) => s + r[k], 0)) })),
});

async function receivablesAgeing(f, request) {
  const now = Date.now();
  const docs = await SalesInvoiceModel.find({ ...branchMatch(request, f), status: { $in: ["unpaid", "partially_paid"] } }).select("customer customerName customerMobile totals.grandTotal paidAmount creditedAmount dueDate invoiceDate").lean();
  const map = new Map();
  for (const i of docs) {
    const due = r2(i.totals.grandTotal - i.paidAmount - i.creditedAmount);
    if (!(due > 0.005)) continue;
    const key = String(i.customer || `walk-${i._id}`);
    if (!map.has(key)) map.set(key, { _link: i.customer ? `/customers/${i.customer}` : `/sales/invoices/${i._id}`, name: i.customerName, mobile: i.customerMobile, invoices: 0, current: 0, d30: 0, d60: 0, d90: 0, older: 0, total: 0, oldest: 0 });
    const row = map.get(key);
    const late = Math.floor((now - new Date(i.dueDate || i.invoiceDate).getTime()) / DAY);
    row[bucketOf(late)] = r2(row[bucketOf(late)] + due);
    row.total = r2(row.total + due);
    row.invoices += 1;
    row.oldest = Math.max(row.oldest, late);
  }
  const customers = [...map.values()].filter((r) => r._link.startsWith("/customers/"));
  const advances = customers.length ? await customerBalances(customers.map((r) => r._link.split("/").pop())) : new Map();
  const rows = [...map.values()].map((r) => ({ ...r, ledger: r._link.startsWith("/customers/") ? advances.get(r._link.split("/").pop())?.balance ?? r.total : r.total })).sort((a, b) => b.older - a.older || b.total - a.total);
  return finish({
    columns: [col("name", "Customer"), col("mobile", "Mobile"), col("invoices", "Open invoices", "number", { total: true }), ...AGE_COLS, col("ledger", "Account balance (after advances)", "money", { total: true }), col("oldest", "Most days late", "number")],
    rows, chart: ageChart(rows), note: "By due date (invoice date + the customer's payment terms).",
  });
}

async function payablesAgeing(f, request) {
  const now = Date.now();
  const docs = await PurchaseInvoiceModel.find({ ...branchMatch(request, f, "branch", true), status: { $in: ["unpaid", "partially_paid"] } }).select("supplier supplierName totals.grandTotal paidAmount dueDate").lean();
  const map = new Map();
  for (const b of docs) {
    const due = r2(b.totals.grandTotal - b.paidAmount);
    if (!(due > 0.005)) continue;
    const key = String(b.supplier);
    if (!map.has(key)) map.set(key, { _link: `/suppliers/${b.supplier}`, name: b.supplierName, bills: 0, current: 0, d30: 0, d60: 0, d90: 0, older: 0, total: 0 });
    const row = map.get(key);
    const k = bucketOf(Math.floor((now - new Date(b.dueDate).getTime()) / DAY));
    row[k] = r2(row[k] + due);
    row.total = r2(row.total + due);
    row.bills += 1;
  }
  const rows = [...map.values()].sort((a, b) => b.older - a.older || b.total - a.total);
  return finish({ columns: [col("name", "Supplier"), col("bills", "Open bills", "number", { total: true }), ...AGE_COLS], rows, chart: ageChart(rows) });
}

// ═════════════════════════════ DELIVERIES ═════════════════════════════

async function deliveryPerformance(f, request) {
  const { from, to } = dateRange(f);
  const by = f.by === "vehicle" ? "vehicle" : "driver";
  const docs = await DeliveryModel.find({ ...branchMatch(request, f), scheduledDate: { $gte: from, $lte: to }, status: { $in: ["dispatched", "delivered", "partially_delivered", "failed"] } }).select("driverName vehicleNumber status scheduledDate pod.deliveredAt pod.codeVerified lines.refusedQty lines.quantity invoiceTotal").lean();
  const fmt = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(d));
  const map = new Map();
  for (const d of docs) {
    const key = (by === "vehicle" ? d.vehicleNumber : d.driverName) || "(not set)";
    if (!map.has(key)) map.set(key, { name: key, trips: 0, delivered: 0, partial: 0, failed: 0, onTheWay: 0, onTime: 0, codeVerified: 0, refused: 0, value: 0 });
    const r = map.get(key);
    r.trips += 1;
    r.value = r2(r.value + (d.invoiceTotal || 0));
    if (d.status === "dispatched") r.onTheWay += 1;
    if (d.status === "delivered") r.delivered += 1;
    if (d.status === "partially_delivered") r.partial += 1;
    if (d.status === "failed") r.failed += 1;
    if (d.pod?.deliveredAt && fmt(d.pod.deliveredAt) <= fmt(d.scheduledDate)) r.onTime += 1;
    if (d.pod?.codeVerified) r.codeVerified += 1;
    r.refused = r3(r.refused + d.lines.reduce((s, l) => s + (l.refusedQty || 0), 0));
  }
  const rows = [...map.values()].map((r) => {
    const done = r.delivered + r.partial;
    return { ...r, onTimePct: done ? r2((r.onTime / done) * 100) : null, codePct: done ? r2((r.codeVerified / done) * 100) : null };
  }).sort((a, b) => b.trips - a.trips);
  return finish({
    columns: [col("name", by === "vehicle" ? "Vehicle" : "Driver"), col("trips", "Trips", "number", { total: true }), col("delivered", "Delivered", "number", { total: true }), col("partial", "Part refused", "number", { total: true }), col("failed", "Failed", "number", { total: true }), col("onTheWay", "Still out", "number", { total: true }), col("onTimePct", "On time %", "percent"), col("codePct", "Code verified %", "percent"), col("refused", "Qty refused", "qty", { total: true }), col("value", "Goods value", "money", { total: true })],
    rows, chart: topChart(rows, "name", "trips"), note: "On time = delivered on or before the planned date.",
  });
}

// ═════════════════════════════ HR ═════════════════════════════

async function attendanceSummary(f, request) {
  const month = /^\d{4}-\d{2}$/.test(f.month || "") ? f.month : today().slice(0, 7);
  if (!isId(f.branch)) throw new HttpError(400, "Choose the branch");
  const grid = await monthGrid(request, month, f.branch);
  const rows = grid.rows.map((r) => ({ _link: `/hr/employees/${r.employee._id}`, code: r.employee.code, name: r.employee.name, present: r.totals.present, half: r.totals.half_day, absent: r.totals.absent, leave: r.totals.leave, holiday: r.totals.holiday, weekOff: r.totals.week_off, unmarked: r.cells.filter((c) => c === "unmarked").length, late: r.totals.late, overtime: r2(r.totals.overtime) }));
  return finish({ columns: [col("code", "Code"), col("name", "Employee"), col("present", "Present", "number", { total: true }), col("half", "Half days", "number", { total: true }), col("absent", "Absent", "number", { total: true }), col("leave", "Leave", "number", { total: true }), col("holiday", "Holidays", "number"), col("weekOff", "Week offs", "number"), col("unmarked", "Not marked", "number", { total: true }), col("late", "Late", "number", { total: true }), col("overtime", "Overtime h", "number", { total: true })], rows, note: "Unmarked working days count as present in payroll (HR settings)." });
}

async function payrollRegister(f, request) {
  const fromM = /^\d{4}-\d{2}$/.test(f.fromMonth || "") ? f.fromMonth : today().slice(0, 7);
  const toM = /^\d{4}-\d{2}$/.test(f.toMonth || "") ? f.toMonth : fromM;
  const runs = await PayrollRunModel.find({ ...branchMatch(request, f), month: { $gte: fromM, $lte: toM }, status: { $in: ["approved", "paid"] } }).populate("branch", "name").sort({ month: 1 }).lean();
  const rows = runs.flatMap((run) => run.lines.map((l) => ({
    _link: `/hr/payroll/${run._id}`, month: run.month, branch: run.branch?.name, code: l.code, name: l.name, paidDays: l.paidDays,
    gross: l.gross, pf: l.pfEmployee, esi: l.esiEmployee, pt: l.professionalTax, tds: l.tds, advance: l.advanceRecovery, other: l.otherDeduction, net: l.net,
    employer: r2(l.pfEmployer + l.esiEmployer), paid: l.paid ? "Yes" : "No",
  })));
  return finish({
    columns: [col("month", "Month"), col("branch", "Branch"), col("code", "Code"), col("name", "Employee"), col("paidDays", "Paid days", "number"), col("gross", "Gross", "money", { total: true }), col("pf", "PF", "money", { total: true }), col("esi", "ESI", "money", { total: true }), col("pt", "PT", "money", { total: true }), col("tds", "TDS", "money", { total: true }), col("advance", "Advance", "money", { total: true }), col("other", "Other ded.", "money", { total: true }), col("net", "Net pay", "money", { total: true }), col("employer", "Employer PF+ESI", "money", { total: true }), col("paid", "Paid")],
    rows, note: "Approved and paid payroll only.",
  });
}

// ═════════════════════════════ APPROVALS ═════════════════════════════

async function approvalTurnaround(f, request) {
  const { from, to } = dateRange(f);
  const rows = (await ApprovalRequestModel.aggregate([
    { $match: { ...branchMatch(request, f, "branch", true), createdAt: { $gte: from, $lte: to } } },
    {
      $group: {
        _id: "$type", requests: { $sum: 1 },
        approved: { $sum: { $cond: [{ $eq: ["$status", "approved"] }, 1, 0] } }, rejected: { $sum: { $cond: [{ $eq: ["$status", "rejected"] }, 1, 0] } },
        pending: { $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] } }, sentBack: { $sum: { $cond: [{ $eq: ["$status", "changes_requested"] }, 1, 0] } },
        cancelled: { $sum: { $cond: [{ $eq: ["$status", "cancelled"] }, 1, 0] } },
        hours: { $avg: { $cond: [{ $ifNull: ["$decidedAt", false] }, { $divide: [{ $subtract: ["$decidedAt", "$createdAt"] }, 3600000] }, null] } },
        amount: { $sum: { $ifNull: ["$amount", 0] } },
      },
    },
    { $sort: { requests: -1 } },
  ])).map((r) => ({ type: getApprovalType(r._id)?.label || r._id, requests: r.requests, approved: r.approved, rejected: r.rejected, sentBack: r.sentBack, pending: r.pending, cancelled: r.cancelled, rejectPct: r.approved + r.rejected ? r2((r.rejected / (r.approved + r.rejected)) * 100) : null, hours: r.hours === null ? null : r2(r.hours), amount: r2(r.amount) }));
  return finish({ columns: [col("type", "Request type"), col("requests", "Requests", "number", { total: true }), col("approved", "Approved", "number", { total: true }), col("rejected", "Rejected", "number", { total: true }), col("sentBack", "Sent back", "number", { total: true }), col("pending", "Still pending", "number", { total: true }), col("cancelled", "Withdrawn", "number", { total: true }), col("rejectPct", "Rejected %", "percent"), col("hours", "Avg hours to decide", "number"), col("amount", "Amount involved", "money", { total: true })], rows, chart: topChart(rows, "type", "requests") });
}

async function approverActivity(f, request) {
  const { from, to } = dateRange(f);
  const rows = (await ApprovalRequestModel.aggregate([
    { $match: { ...branchMatch(request, f, "branch", true), updatedAt: { $gte: from } } },
    { $unwind: "$history" },
    { $match: { "history.at": { $gte: from, $lte: to }, "history.action": { $in: ["approved", "rejected", "changes_requested", "forwarded"] } } },
    {
      $group: {
        _id: "$history.by", name: { $first: "$history.byName" }, decisions: { $sum: 1 },
        approved: { $sum: { $cond: [{ $eq: ["$history.action", "approved"] }, 1, 0] } }, rejected: { $sum: { $cond: [{ $eq: ["$history.action", "rejected"] }, 1, 0] } },
        sentBack: { $sum: { $cond: [{ $eq: ["$history.action", "changes_requested"] }, 1, 0] } }, forwarded: { $sum: { $cond: [{ $eq: ["$history.action", "forwarded"] }, 1, 0] } },
        onBehalf: { $sum: { $cond: [{ $gt: [{ $strLenCP: { $ifNull: ["$history.onBehalfOfName", ""] } }, 0] }, 1, 0] } },
      },
    },
    { $sort: { decisions: -1 } },
  ])).map((r) => ({ name: r.name, decisions: r.decisions, approved: r.approved, rejected: r.rejected, sentBack: r.sentBack, forwarded: r.forwarded, onBehalf: r.onBehalf }));
  return finish({ columns: [col("name", "Approver"), col("decisions", "Actions", "number", { total: true }), col("approved", "Approved", "number", { total: true }), col("rejected", "Rejected", "number", { total: true }), col("sentBack", "Sent back", "number", { total: true }), col("forwarded", "Forwarded", "number", { total: true }), col("onBehalf", "As a delegate", "number", { total: true })], rows, chart: topChart(rows, "name", "decisions") });
}

// ═════════════════════════════ MASTER LISTS ═════════════════════════════

async function customerList(f) {
  const filter = f.status === "inactive" ? { isActive: false } : f.status === "all" ? {} : { isActive: true };
  const docs = await CustomerModel.find(filter).select("code name businessName mobile email type priceLevel gstin billingAddress creditLimit paymentTermsDays createdAt").sort({ name: 1 }).lean();
  const balances = await customerBalances(docs.map((d) => d._id));
  const rows = docs.map((c) => ({ _link: `/customers/${c._id}`, code: c.code, name: c.businessName || c.name, contact: c.businessName ? c.name : "", mobile: c.mobile, email: c.email, type: c.type, priceLevel: c.priceLevel, gstin: c.gstin, city: c.billingAddress?.city || "", state: c.billingAddress?.state || "", creditLimit: c.creditLimit || 0, terms: c.paymentTermsDays || 0, balance: balances.get(String(c._id))?.balance || 0, since: c.createdAt }));
  return finish({ columns: [col("code", "Code"), col("name", "Customer"), col("contact", "Contact"), col("mobile", "Mobile"), col("email", "Email"), col("type", "Type"), col("priceLevel", "Price level"), col("gstin", "GSTIN"), col("city", "City"), col("state", "State"), col("creditLimit", "Credit limit", "money"), col("terms", "Terms (days)", "number"), col("balance", "Balance", "money", { total: true }), col("since", "Customer since", "date")], rows });
}

async function productList(f, request) {
  const filter = { deletedAt: null, ...(f.status === "all" ? {} : { status: "active" }) };
  if (isId(f.category)) filter.category = oid(f.category);
  const docs = await ProductModel.find(filter).populate("category", "name").populate("brand", "name").select("sku barcode name hsnCode units pricing category brand status tileSpecs.size stockSettings").sort({ name: 1 }).lean();
  const stock = new Map((await StockLotModel.aggregate([
    { $match: { ...lotMatch(request, f), condition: "good" } },
    { $group: { _id: "$product", available: { $sum: { $subtract: ["$quantity", "$reserved"] } }, value: { $sum: { $multiply: ["$quantity", "$unitCost"] } } } },
  ])).map((r) => [String(r._id), r]));
  const rows = docs.map((p) => ({
    _link: `/products/${p._id}`, sku: p.sku, barcode: p.barcode || "", name: p.name, category: p.category?.name, brand: p.brand?.name, size: p.tileSpecs?.size || "", hsn: p.hsnCode || "",
    unit: p.units?.base, priceUnit: p.pricing?.priceUnit || p.units?.base, retail: p.pricing?.retailPrice || 0, wholesale: p.pricing?.wholesalePrice || 0, dealer: p.pricing?.dealerPrice || 0, purchase: p.pricing?.purchasePrice || 0,
    gst: p.pricing?.taxRate ?? 18, available: r3(stock.get(String(p._id))?.available || 0), value: r2(stock.get(String(p._id))?.value || 0), minLevel: p.stockSettings?.minLevel || 0, status: p.status,
  }));
  return finish({ columns: [col("sku", "SKU"), col("barcode", "Barcode"), col("name", "Product"), col("category", "Category"), col("brand", "Brand"), col("size", "Size"), col("hsn", "HSN"), col("unit", "Stock unit"), col("priceUnit", "Price per"), col("retail", "Retail", "money"), col("wholesale", "Wholesale", "money"), col("dealer", "Dealer", "money"), col("purchase", "Purchase", "money"), col("gst", "GST %", "number"), col("available", "Free stock", "qty"), col("value", "Stock value", "money", { total: true }), col("minLevel", "Min level", "qty"), col("status", "Status")], rows });
}

// ═════════════════════════════ CATALOG ═════════════════════════════

const RANGE = [F.from, F.to, F.branch];

export const REPORTS = [
  { key: "sales-register", group: "Sales", title: "Sales register", description: "Every invoice with GST split, payments and balance.", permissions: ["sales.view"], filters: [...RANGE,
    { name: "channel", type: "select", label: "Channel", options: [["", "All"], ["pos", "POS"], ["invoice", "Invoice"], ["order", "Order delivery"]] },
    { name: "gst", type: "select", label: "Customer", options: [["", "All"], ["b2b", "With GSTIN (B2B)"], ["b2c", "Without GSTIN (B2C)"]] },
    { name: "status", type: "select", label: "Include", options: [["", "Posted only"], ["all", "Also cancelled"]] }], run: salesRegister },
  { key: "sales-by-product", group: "Sales", title: "Sales by product", description: "Quantity, net sales, cost and margin for each product (after returns).", permissions: ["sales.view"], filters: [...RANGE, F.category], run: salesByProduct },
  { key: "sales-by-category", group: "Sales", title: "Sales by category", description: "Which categories sell and earn the most.", permissions: ["sales.view"], filters: RANGE, run: (f, r) => salesByGroup(f, r, "category") },
  { key: "sales-by-brand", group: "Sales", title: "Sales by brand", description: "Kajaria, Somany, Johnson…: sales and margin per brand.", permissions: ["sales.view"], filters: RANGE, run: (f, r) => salesByGroup(f, r, "brand") },
  { key: "sales-by-customer", group: "Sales", title: "Sales by customer", description: "Top customers, returns and unpaid amounts.", permissions: ["sales.view"], filters: RANGE, run: salesByCustomer },
  { key: "sales-trend", group: "Sales", title: "Monthly sales trend", description: "Sales, profit, discounts and returns month by month.", permissions: ["sales.view"], filters: [{ ...F.from, label: "From (default 1 Jan)" }, F.to, F.branch], run: salesTrend },
  { key: "gst-hsn", group: "GST", title: "HSN summary (GSTR-1)", description: "Outward supplies by HSN and tax rate.", permissions: ["sales.view", "accounting.view"], filters: RANGE, run: hsnSummary },
  { key: "credit-notes", group: "GST", title: "Credit note register", description: "Sales returns with GST reversed.", permissions: ["sales.view", "accounting.view"], filters: RANGE, run: creditNotes },
  { key: "gst-summary", group: "GST", title: "GST summary (3B)", description: "Output tax minus input credit, from the books.", permissions: ["accounting.view"], link: "/accounting/reports/gst" },
  { key: "purchase-register", group: "Purchases", title: "Purchase register", description: "Supplier bills with GST split and balance.", permissions: ["purchases.view", "accounting.view"], filters: RANGE, run: purchaseRegister },
  { key: "purchases-by-supplier", group: "Purchases", title: "Purchases by supplier", description: "How much was bought from each supplier.", permissions: ["purchases.view", "accounting.view"], filters: RANGE, run: purchasesBySupplier },
  { key: "stock-valuation", group: "Stock", title: "Stock valuation", description: "Quantity and value per product and godown (good, reserved, damaged).", permissions: ["inventory.view"], filters: [F.branch, F.warehouse, F.category], run: stockValuation },
  { key: "stock-ageing", group: "Stock", title: "Stock ageing", description: "How long stock has been lying in the godown.", permissions: ["inventory.view"], filters: [F.branch, F.warehouse], run: stockAgeing },
  { key: "dead-stock", group: "Stock", title: "Slow & dead stock", description: "Stock with no sale for a while: money locked in the godown.", permissions: ["inventory.view"], filters: [F.branch, F.warehouse, { name: "days", type: "select", label: "No sale for", options: [["30", "30 days"], ["60", "60 days"], ["90", "90 days"], ["180", "180 days"], ["365", "1 year"]], default: "90" }], run: deadStock },
  { key: "reorder", group: "Stock", title: "Reorder list", description: "Products at or below their minimum level, with a suggested order.", permissions: ["inventory.view", "purchases.view"], filters: [F.branch, F.warehouse], run: reorder },
  { key: "stock-movement", group: "Stock", title: "Stock movement summary", description: "Opening, purchased, sold, returned, transferred and closing quantity.", permissions: ["inventory.view"], filters: [F.from, F.to, F.branch, F.warehouse], run: movementSummary },
  { key: "receivables-ageing", group: "Money", title: "Receivables ageing", description: "Who owes us, and how late.", permissions: ["sales.view", "accounting.view"], filters: [F.branch], run: receivablesAgeing },
  { key: "payables-ageing", group: "Money", title: "Payables ageing", description: "What we owe suppliers, by due date.", permissions: ["purchases.view", "accounting.view"], filters: [F.branch], run: payablesAgeing },
  { key: "profit-loss", group: "Money", title: "Profit & loss", description: "From the books, by branch.", permissions: ["accounting.view"], link: "/accounting/reports/profit-loss" },
  { key: "balance-sheet", group: "Money", title: "Balance sheet", description: "Assets, liabilities and capital.", permissions: ["accounting.view"], link: "/accounting/reports/balance-sheet" },
  { key: "expense-report", group: "Money", title: "Expenses by category", description: "Booked expenses and claims to reimburse.", permissions: ["expenses.edit", "expenses.approve", "accounting.view"], link: "/expenses/report" },
  { key: "delivery-performance", group: "Deliveries", title: "Delivery performance", description: "Trips, on-time %, failures and refusals per driver or vehicle.", permissions: ["deliveries.view", "orders.view"], filters: [...RANGE, { name: "by", type: "select", label: "Group by", options: [["driver", "Driver"], ["vehicle", "Vehicle"]] }], run: deliveryPerformance },
  { key: "pending-deliveries", group: "Deliveries", title: "Pending deliveries", description: "Booked goods not yet sent.", permissions: ["orders.view"], link: "/orders/pending" },
  { key: "attendance-summary", group: "People", title: "Attendance summary", description: "Present, absent, leave, late and overtime per employee for a month.", permissions: ["hr.view"], filters: [F.month, { ...F.branch, required: true }], run: attendanceSummary },
  { key: "payroll-register", group: "People", title: "Payroll register", description: "Gross, deductions and net pay per employee per month.", permissions: ["hr.edit", "accounting.view"], filters: [{ name: "fromMonth", type: "month", label: "From month" }, { name: "toMonth", type: "month", label: "To month" }, F.branch], run: payrollRegister },
  { key: "approval-turnaround", group: "Approvals", title: "Approval turnaround", description: "Requests per type, approval/rejection rate and time to decide.", permissions: ["approvals.view"], filters: RANGE, run: approvalTurnaround },
  { key: "approver-activity", group: "Approvals", title: "Approver activity", description: "Decisions taken by each approver (incl. as a delegate).", permissions: ["approvals.view"], filters: RANGE, run: approverActivity },
  { key: "customer-list", group: "Master lists", title: "Customer list", description: "All customers with contact, GSTIN, credit terms and balance.", permissions: ["customers.view"], filters: [{ name: "status", type: "select", label: "Status", options: [["", "Active"], ["inactive", "Inactive"], ["all", "All"]] }], run: customerList },
  { key: "product-list", group: "Master lists", title: "Product price list", description: "Every product with HSN, prices per level and free stock.", permissions: ["products.view"], filters: [F.category, F.branch, { name: "status", type: "select", label: "Status", options: [["", "Active"], ["all", "All"]] }], run: productList },
];

const has = (request, p) => request.erpUser?.isSuperAdmin || request.erpPermissions?.has(p);
export const canSeeReport = (request, report) => has(request, "reports.view") && report.permissions.some((p) => has(request, p));

export function reportCatalog(request) {
  return REPORTS.filter((r) => canSeeReport(request, r)).map(({ run, ...meta }) => ({ ...meta, runnable: Boolean(run) }));
}

export async function runReport(request, key, filters) {
  const report = REPORTS.find((r) => r.key === key);
  if (!report) throw new HttpError(404, "Unknown report");
  if (!canSeeReport(request, report)) throw new HttpError(403, "You do not have access to this report");
  if (!report.run) throw new HttpError(400, "This report has its own page");
  const result = await report.run(filters || {}, request);
  return { report: { key: report.key, title: report.title, group: report.group, description: report.description }, generatedAt: new Date(), filters, ...result };
}

/** CSV text (with BOM so Excel shows ₹ correctly). */
export function toCsv(result) {
  const esc = (v) => {
    const t = v === null || v === undefined ? "" : v instanceof Date ? new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(v) : String(v);
    return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const lines = [result.columns.map((c) => esc(c.label)).join(",")];
  for (const row of result.rows) lines.push(result.columns.map((c) => esc(row[c.key])).join(","));
  if (Object.keys(result.totals || {}).length) lines.push(result.columns.map((c, i) => esc(i === 0 ? "TOTAL" : result.totals[c.key] ?? "")).join(","));
  return `﻿${lines.join("\n")}`;
}
