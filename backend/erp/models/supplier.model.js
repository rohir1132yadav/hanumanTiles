import mongoose from "mongoose";

const ObjectId = mongoose.Schema.Types.ObjectId;
const text = { type: String, default: "", trim: true };

// What this supplier sells us (filled automatically from goods receipts)
const catalogItemSchema = new mongoose.Schema(
  {
    product: { type: ObjectId, ref: "Product", required: true },
    supplierSku: text,
    lastPrice: { type: Number, default: null },
    lastPurchasedAt: { type: Date, default: null },
    leadTimeDays: { type: Number, default: null },
  },
  { _id: false }
);

const supplierSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: [true, "Provide supplier name"], trim: true },
    companyName: text,
    contactPerson: text,
    phone: text,
    whatsapp: text,
    email: { type: String, default: "", trim: true, lowercase: true },
    address: {
      line1: text, line2: text, city: text, state: text, pincode: text,
    },
    gstin: { type: String, default: "", trim: true, uppercase: true },
    pan: { type: String, default: "", trim: true, uppercase: true },
    registrationNumber: text,
    bank: {
      accountName: text, accountNumber: text, ifsc: { type: String, default: "", trim: true, uppercase: true },
      bankName: text, branchName: text, upiId: text,
    },
    paymentTermsDays: { type: Number, default: 30, min: 0 },
    creditLimit: { type: Number, default: 0, min: 0 },
    // Amount we already owed when the supplier was added (posted to the ledger once)
    openingBalance: { type: Number, default: 0 },
    rating: { type: Number, default: 0, min: 0, max: 5 },
    notes: text,
    documents: [{ name: String, url: String, _id: false }],
    agreement: {
      startDate: { type: Date, default: null },
      endDate: { type: Date, default: null },
      terms: text,
    },
    catalog: { type: [catalogItemSchema], default: [] },
    status: { type: String, enum: ["active", "inactive"], default: "active", index: true },
    createdBy: { type: ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

supplierSchema.index({ name: 1 });

const SupplierModel = mongoose.model("Supplier", supplierSchema);

export default SupplierModel;
