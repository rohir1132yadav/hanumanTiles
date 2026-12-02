import mongoose from "mongoose";

const ObjectId = mongoose.Schema.Types.ObjectId;
const text = { type: String, default: "", trim: true };
const addressSchema = new mongoose.Schema(
  { line1: text, line2: text, city: text, state: text, pincode: text },
  { _id: false }
);

/**
 * Customer (CRM). Shared by the website and the ERP.
 * Originally a small website model (name, mobile, address); extended in ERP Phase 5.
 */
const customerSchema = new mongoose.Schema({
  code: { type: String, unique: true, sparse: true, uppercase: true, trim: true },
  name: {
    type: String,
    required: true,
    trim: true
  },
  businessName: text,

  // Mobile number is the customer's identity at the counter (unique)
  mobile: {
    type: String,
    required: true,
    unique: true,
    trim: true
  },
  whatsapp: text,
  email: { type: String, default: "", trim: true, lowercase: true },

  type: {
    type: String,
    enum: ["retail", "contractor", "builder", "architect", "interior_designer", "dealer", "distributor", "construction_company"],
    default: "retail",
    index: true
  },
  // Which product price they get: retail / wholesale / dealer
  priceLevel: { type: String, enum: ["retail", "wholesale", "dealer"], default: "retail" },

  address: String, // old website field (free text)
  billingAddress: { type: addressSchema, default: () => ({}) },
  deliveryAddress: { type: addressSchema, default: () => ({}) },
  gstin: { type: String, default: "", trim: true, uppercase: true },

  // 0 = no credit: every sale must be paid in full
  creditLimit: { type: Number, default: 0, min: 0 },
  paymentTermsDays: { type: Number, default: 0, min: 0 },
  openingBalance: { type: Number, default: 0 },

  // A credit limit change waiting for approval
  pendingCreditLimit: { type: Number, default: null },
  creditApproval: { type: ObjectId, ref: "ApprovalRequest", default: null },

  assignedSalesperson: { type: ObjectId, ref: "User", default: null, index: true },
  tags: [{ type: String, trim: true }],
  notes: text,

  totalPurchase: {
    type: Number,
    default: 0
  },

  isActive: {
    type: Boolean,
    default: true
  },
  createdBy: { type: ObjectId, ref: "User", default: null }

}, { timestamps: true });

customerSchema.index({ name: 1 });

export default mongoose.model("Customer", customerSchema);
