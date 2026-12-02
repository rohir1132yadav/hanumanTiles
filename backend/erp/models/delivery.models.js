import mongoose from "mongoose";

// ─────────────────────────────────────────────────────────────
// Phase 6: sales orders, deliveries and the fleet that carries them.
//
//   SalesOrder (SO/26-27/00001)  - what the customer ordered; stock is RESERVED per exact lot
//   Delivery   (DLV/26-27/00001) - one truck trip for part or all of an order
//   Vehicle / Driver / Transporter - who carries it, with document expiry dates
// ─────────────────────────────────────────────────────────────

const ObjectId = mongoose.Schema.Types.ObjectId;
const money = { type: Number, default: 0 };
const qty = { type: Number, default: 0, min: 0 };

const lotInfoSchema = new mongoose.Schema(
  {
    batchNumber: { type: String, default: "" }, shadeNumber: { type: String, default: "" },
    calibration: { type: String, default: "" }, lotNumber: { type: String, default: "" },
    bundleNumber: { type: String, default: "" }, slabNumber: { type: String, default: "" },
    location: { type: String, default: "" }, condition: { type: String, default: "good" },
  },
  { _id: false }
);

const addressSchema = new mongoose.Schema(
  { line1: String, line2: String, city: String, state: String, pincode: String },
  { _id: false }
);

const totalsSchema = new mongoose.Schema(
  {
    gross: money, discount: money, taxable: money, cgst: money, sgst: money, igst: money,
    tax: money, charges: money, roundOff: money, grandTotal: money,
  },
  { _id: false }
);

const chargesSchema = new mongoose.Schema({ delivery: money, loading: money, other: money }, { _id: false });

// ═════════ Transporter (hired trucks) ═════════
const transporterSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    contactPerson: { type: String, default: "", trim: true },
    phone: { type: String, default: "", trim: true },
    gstin: { type: String, default: "", trim: true, uppercase: true },
    address: { type: String, default: "", trim: true },
    ratePerTrip: money,
    notes: { type: String, default: "" },
    isActive: { type: Boolean, default: true },
    createdBy: { type: ObjectId, ref: "User" },
  },
  { timestamps: true }
);

// ═════════ Vehicle ═════════
export const VEHICLE_TYPES = ["truck", "mini_truck", "tempo", "pickup", "tractor_trolley", "other"];
export const VEHICLE_DOCS = ["insuranceExpiry", "fitnessExpiry", "permitExpiry", "pucExpiry"];

const vehicleSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true, trim: true, uppercase: true }, // RJ14 GA 1234
    type: { type: String, enum: VEHICLE_TYPES, default: "truck" },
    capacityKg: { type: Number, default: 0, min: 0 },
    ownership: { type: String, enum: ["own", "hired"], default: "own" },
    transporter: { type: ObjectId, ref: "Transporter", default: null },
    branch: { type: ObjectId, ref: "Branch", default: null, index: true },
    insuranceExpiry: { type: Date, default: null },
    fitnessExpiry: { type: Date, default: null },
    permitExpiry: { type: Date, default: null },
    pucExpiry: { type: Date, default: null },
    // on_trip is set automatically while a delivery is out
    status: { type: String, enum: ["available", "on_trip", "maintenance", "inactive"], default: "available", index: true },
    notes: { type: String, default: "" },
    createdBy: { type: ObjectId, ref: "User" },
  },
  { timestamps: true }
);

// ═════════ Driver ═════════
const driverSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    mobile: { type: String, required: true, unique: true, trim: true },
    licenceNumber: { type: String, default: "", trim: true, uppercase: true },
    licenceExpiry: { type: Date, default: null },
    branch: { type: ObjectId, ref: "Branch", default: null, index: true },
    transporter: { type: ObjectId, ref: "Transporter", default: null }, // driver of a hired truck
    user: { type: ObjectId, ref: "User", default: null }, // login (role "Driver") to see own deliveries
    address: { type: String, default: "" },
    status: { type: String, enum: ["active", "inactive"], default: "active", index: true },
    createdBy: { type: ObjectId, ref: "User" },
  },
  { timestamps: true }
);
driverSchema.index({ user: 1 }, { unique: true, partialFilterExpression: { user: { $type: "objectId" } } });

// ═════════ Sales order (SO/26-27/00001) ═════════
// Quantities per line:
//   quantity      ordered
//   scheduledQty  on deliveries that have not left yet
//   dispatchedQty left the godown (invoiced)
//   deliveredQty  accepted by the customer
//   refusedQty    came back (refused / failed delivery → sales return)
// Still to schedule = quantity - scheduledQty - dispatchedQty (and it stays reserved).
const orderLineSchema = new mongoose.Schema({
  product: { type: ObjectId, ref: "Product", required: true },
  productName: String,
  sku: String,
  hsnCode: { type: String, default: "" },
  unit: String,
  priceUnit: String,
  priceUnitQty: { type: Number, default: null },
  quantity: { type: Number, required: true, min: 0 },
  listPrice: money,
  unitPrice: { type: Number, required: true, min: 0 },
  discountPercent: { type: Number, default: 0, min: 0, max: 100 },
  taxRate: { type: Number, default: 18 },
  taxable: money,
  taxAmount: money,
  lineTotal: money,
  note: { type: String, default: "" },
  lot: { type: ObjectId, ref: "StockLot", required: true },
  lotInfo: { type: lotInfoSchema, default: () => ({}) },
  scheduledQty: qty,
  dispatchedQty: qty,
  deliveredQty: qty,
  refusedQty: qty,
  releasedQty: qty, // reservation given back when the order was closed early
});

export const ORDER_STATUSES = [
  "pending_approval", "changes_requested", "confirmed", "processing", "in_transit",
  "partially_delivered", "delivered", "closed", "cancelled", "rejected",
];
export const OPEN_ORDER_STATUSES = ["confirmed", "processing", "in_transit", "partially_delivered"];

const salesOrderSchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true },
    branch: { type: ObjectId, ref: "Branch", required: true, index: true },
    warehouse: { type: ObjectId, ref: "Warehouse", required: true },

    customer: { type: ObjectId, ref: "Customer", required: true, index: true },
    customerName: { type: String, default: "" },
    customerMobile: { type: String, default: "" },
    customerGstin: { type: String, default: "" },
    billingAddress: { type: addressSchema, default: () => ({}) },
    deliveryAddress: { type: addressSchema, default: () => ({}) },
    siteContact: { name: { type: String, default: "" }, mobile: { type: String, default: "" } },
    priceLevel: { type: String, default: "retail" },

    salesperson: { type: ObjectId, ref: "User", default: null, index: true },
    salespersonName: { type: String, default: "" },
    commissionRate: { type: Number, default: 0 },

    orderDate: { type: Date, default: Date.now, index: true },
    expectedDate: { type: Date, default: null, index: true }, // promised delivery date
    taxType: { type: String, enum: ["intra", "inter"], default: "intra" },

    lines: [orderLineSchema],
    charges: { type: chargesSchema, default: () => ({}) }, // delivery/loading quoted for the whole order
    totals: { type: totalsSchema, default: () => ({}) },
    discountValue: money,
    mixedShades: { type: Boolean, default: false },
    mixedShadesApprovedBy: { type: String, default: "" },

    invoicedAmount: money, // sum of the invoices made at dispatch
    status: { type: String, enum: ORDER_STATUSES, default: "confirmed", index: true },
    approval: { type: ObjectId, ref: "ApprovalRequest", default: null },
    quotation: { type: ObjectId, ref: "SalesQuotation", default: null },

    notes: { type: String, default: "" },
    cancelledReason: { type: String, default: "" },
    closedReason: { type: String, default: "" },
    createdBy: { type: ObjectId, ref: "User", required: true },
    createdByName: String,
  },
  { timestamps: true, optimisticConcurrency: true }
);
salesOrderSchema.index({ status: 1, expectedDate: 1 });

// ═════════ Delivery (DLV/26-27/00001) ═════════
const deliveryLineSchema = new mongoose.Schema({
  orderLine: { type: ObjectId, required: true },
  invoiceLine: { type: ObjectId, default: null }, // set at dispatch (used for refusals → sales return)
  product: { type: ObjectId, ref: "Product" },
  productName: String,
  sku: String,
  unit: String,
  lot: { type: ObjectId, ref: "StockLot" },
  lotInfo: { type: lotInfoSchema, default: () => ({}) },
  quantity: { type: Number, required: true, min: 0 },
  deliveredQty: qty,
  refusedQty: qty,
  refusedReason: { type: String, default: "" },
  refusedCondition: { type: String, enum: ["good", "damaged"], default: "good" },
});

export const DELIVERY_STATUSES = ["scheduled", "packed", "dispatched", "delivered", "partially_delivered", "failed", "cancelled"];
export const OPEN_DELIVERY_STATUSES = ["scheduled", "packed"];

const deliverySchema = new mongoose.Schema(
  {
    number: { type: String, required: true, unique: true },
    order: { type: ObjectId, ref: "SalesOrder", required: true, index: true },
    orderNumber: String,
    branch: { type: ObjectId, ref: "Branch", required: true, index: true },
    warehouse: { type: ObjectId, ref: "Warehouse", required: true },
    customer: { type: ObjectId, ref: "Customer", required: true, index: true },
    customerName: String,
    customerMobile: String,
    deliveryAddress: { type: addressSchema, default: () => ({}) },
    siteContact: { name: { type: String, default: "" }, mobile: { type: String, default: "" } },

    scheduledDate: { type: Date, required: true, index: true },
    slot: { type: String, enum: ["", "morning", "afternoon", "evening"], default: "" },
    vehicle: { type: ObjectId, ref: "Vehicle", default: null, index: true },
    vehicleNumber: { type: String, default: "" },
    driver: { type: ObjectId, ref: "Driver", default: null, index: true },
    driverName: { type: String, default: "" },
    driverMobile: { type: String, default: "" },
    transporter: { type: ObjectId, ref: "Transporter", default: null },

    lines: [deliveryLineSchema],
    charges: { type: chargesSchema, default: () => ({}) }, // billed on this trip's invoice

    status: { type: String, enum: DELIVERY_STATUSES, default: "scheduled", index: true },
    packing: {
      packages: { type: Number, default: 0 },
      packedBy: { type: String, default: "" },
      packedAt: { type: Date, default: null },
      notes: { type: String, default: "" },
    },
    dispatchedAt: { type: Date, default: null },
    dispatchedByName: { type: String, default: "" },
    invoice: { type: ObjectId, ref: "SalesInvoice", default: null },
    invoiceNumber: { type: String, default: "" },
    invoiceTotal: money,

    // 4-digit code sent to the customer at dispatch; the driver enters it at the door.
    confirmationCode: { type: String, default: "", select: false },
    pod: {
      receivedBy: { type: String, default: "" },
      receiverMobile: { type: String, default: "" },
      photos: [{ type: String }],
      notes: { type: String, default: "" },
      codeVerified: { type: Boolean, default: false },
      deliveredAt: { type: Date, default: null },
      recordedByName: { type: String, default: "" },
    },
    failure: {
      reason: { type: String, default: "" },
      at: { type: Date, default: null },
    },
    salesReturn: { type: ObjectId, ref: "SalesReturn", default: null },
    salesReturnNumber: { type: String, default: "" },

    notes: { type: String, default: "" },
    cancelledReason: { type: String, default: "" },
    createdBy: { type: ObjectId, ref: "User", required: true },
    createdByName: String,
  },
  { timestamps: true, optimisticConcurrency: true }
);
deliverySchema.index({ status: 1, scheduledDate: 1 });

export const TransporterModel = mongoose.model("Transporter", transporterSchema);
export const VehicleModel = mongoose.model("Vehicle", vehicleSchema);
export const DriverModel = mongoose.model("Driver", driverSchema);
export const SalesOrderModel = mongoose.model("SalesOrder", salesOrderSchema);
export const DeliveryModel = mongoose.model("Delivery", deliverySchema);
