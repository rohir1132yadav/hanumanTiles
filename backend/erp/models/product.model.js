import mongoose from "mongoose";
import { PRODUCT_STATUSES, UNIT_VALUES, SQFT_PER_SQM } from "../catalogOptions.js";

const ObjectId = mongoose.Schema.Types.ObjectId;
const num = { type: Number, default: null, min: [0, "Cannot be negative"] };
const str = { type: String, default: null, trim: true };

const imageSchema = new mongoose.Schema(
  { url: { type: String, required: true }, isPrimary: { type: Boolean, default: false } },
  { _id: false }
);

const specificationSchema = new mongoose.Schema(
  { key: { type: String, trim: true }, value: { type: String, trim: true } },
  { _id: false }
);

// All prices are per "priceUnit" (e.g. per box, per sq ft, per piece).
const pricingSchema = new mongoose.Schema(
  {
    purchasePrice: num,
    wholesalePrice: num,
    dealerPrice: num,
    retailPrice: num,
    mrp: num,
    taxRate: { type: Number, default: 18, min: 0, max: 100 },
    discountPercent: { type: Number, default: 0, min: 0, max: 100 },
    minSellingPrice: num,
    priceUnit: { type: String, enum: UNIT_VALUES, default: "box" },
  },
  { _id: false }
);

const unitsSchema = new mongoose.Schema(
  {
    base: { type: String, enum: UNIT_VALUES, default: "box" }, // unit stock is counted in
    sale: { type: String, enum: UNIT_VALUES, default: "box" },
    purchase: { type: String, enum: UNIT_VALUES, default: "box" },
  },
  { _id: false }
);

// Product-level stock settings. The actual stock (per warehouse, batch
// and shade) is tracked by the Inventory module in Phase 3.
const stockSettingsSchema = new mongoose.Schema(
  {
    minLevel: num,
    maxLevel: num,
    defaultLocation: str,
    defaultRack: str,
  },
  { _id: false }
);

// Tile specifications. Batch number, shade number, calibration and
// manufacturing date are NOT here: they differ per stock batch, so they
// are recorded when stock is received (Phase 3).
const tileSpecsSchema = new mongoose.Schema(
  {
    size: str, // "600x1200"
    lengthMm: num,
    widthMm: num,
    thicknessMm: num,
    finish: str,
    surfaceType: str,
    color: str,
    design: str,
    pattern: str,
    grade: str,
    edgeType: str,
    piecesPerBox: num,
    sqftPerBox: num,
    sqmPerBox: num,
    weightPerBoxKg: num,
    boxesPerPallet: num,
  },
  { _id: false }
);

// Marble / granite / stone. Slab number, bundle number, lot number and
// individual slab photos belong to each slab in stock (Phase 3).
const stoneSpecsSchema = new mongoose.Schema(
  {
    stoneType: str,
    origin: str,
    slabLengthMm: num,
    slabWidthMm: num,
    thicknessMm: num,
    color: str,
    surfaceFinish: str,
    grade: str,
    pricePerSqft: num,
    pricePerSqm: num,
  },
  { _id: false }
);

const sanitarySpecsSchema = new mongoose.Schema(
  {
    productType: str,
    material: str,
    color: str,
    installationType: str,
    dimensions: str,
    flushingSystem: str,
    waterConsumption: str,
    warrantyYears: num,
    includedAccessories: str,
  },
  { _id: false }
);

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Provide product name"], trim: true },
    sku: { type: String, required: true, unique: true, uppercase: true, trim: true },
    barcode: { type: String, trim: true },

    category: { type: ObjectId, ref: "Category", required: [true, "Choose a category"], index: true },
    productType: { type: String, enum: ["tile", "stone", "sanitary", "general"], default: "general", index: true },
    brand: { type: ObjectId, ref: "Brand", required: [true, "Choose a brand"], index: true },

    manufacturer: str,
    modelNumber: str,
    collectionName: str,
    description: str,
    countryOfOrigin: str,
    supplierName: str, // linked to the Supplier module in Phase 4
    hsnCode: str, // GST HSN code printed on invoices, e.g. 6907 for ceramic tiles

    images: { type: [imageSchema], default: [] }, // 1st = main photo, 2nd = shown on hover on the website
    // Website filters
    websiteRooms: { type: [String], default: [] },
    websiteApplication: { type: String, default: null },
    importRef: { type: String, default: null, index: true }, // where an imported product came from (re-imports skip it)
    videos: { type: [String], default: [] },
    specifications: { type: [specificationSchema], default: [] },

    units: { type: unitsSchema, default: () => ({}) },
    pricing: { type: pricingSchema, default: () => ({}) },
    stockSettings: { type: stockSettingsSchema, default: () => ({}) },

    tileSpecs: { type: tileSpecsSchema, default: () => ({}) },
    stoneSpecs: { type: stoneSpecsSchema, default: () => ({}) },
    sanitarySpecs: { type: sanitarySpecsSchema, default: () => ({}) },

    isFeatured: { type: Boolean, default: false },
    showOnWebsite: { type: Boolean, default: true },

    // Variants: the same design in another size/finish. Each variant is
    // its own product (own SKU, own stock); variantOf links to the main one.
    variantOf: { type: ObjectId, ref: "Product", default: null, index: true },

    status: { type: String, enum: PRODUCT_STATUSES, default: "draft", index: true },

    // The open approval request for this product (if any) and what it is for
    activeApproval: { type: ObjectId, ref: "ApprovalRequest", default: null },
    pendingAction: { type: String, enum: ["create", "update", "delete"], default: null },

    revision: { type: Number, default: 1 },

    // Set when imported from the website's old Tile collection
    legacyTileId: { type: ObjectId, ref: "Tile", default: null, index: true },

    createdBy: { type: ObjectId, ref: "User", default: null },
    updatedBy: { type: ObjectId, ref: "User", default: null },
    approvedBy: { type: ObjectId, ref: "User", default: null },
    approvedAt: { type: Date, default: null },
    deletedAt: { type: Date, default: null, index: true },
  },
  { timestamps: true, optimisticConcurrency: true }
);

// Barcode is optional but must be unique when present.
productSchema.index(
  { barcode: 1 },
  { unique: true, partialFilterExpression: { barcode: { $type: "string" } } }
);
productSchema.index({ status: 1, updatedAt: -1 });

const round = (value, digits) => Math.round(value * 10 ** digits) / 10 ** digits;

// Business rules and automatic calculations, checked before every save.
productSchema.pre("validate", function (next) {
  const p = this.pricing || {};

  if (!(p.retailPrice > 0)) this.invalidate("pricing.retailPrice", "Retail price is required");
  if (p.mrp > 0 && p.retailPrice > p.mrp) {
    this.invalidate("pricing.retailPrice", "Retail price cannot be more than MRP");
  }
  if (p.minSellingPrice > 0 && p.retailPrice > 0 && p.minSellingPrice > p.retailPrice) {
    this.invalidate("pricing.minSellingPrice", "Minimum selling price cannot be more than the retail price");
  }
  const levels = this.stockSettings || {};
  if (levels.minLevel > 0 && levels.maxLevel > 0 && levels.minLevel > levels.maxLevel) {
    this.invalidate("stockSettings.minLevel", "Minimum stock level cannot be more than the maximum");
  }

  // Tiles: read 600x1200 into length/width, then work out box coverage.
  const t = this.tileSpecs;
  if (t) {
    const match = String(t.size || "").match(/^\s*(\d+)\s*[xX×*]\s*(\d+)/);
    if (match && !t.lengthMm && !t.widthMm) {
      t.lengthMm = Number(match[1]);
      t.widthMm = Number(match[2]);
    }
    if (t.lengthMm > 0 && t.widthMm > 0 && t.piecesPerBox > 0) {
      const sqm = (t.lengthMm * t.widthMm * t.piecesPerBox) / 1e6;
      if (!t.sqmPerBox) t.sqmPerBox = round(sqm, 4);
      if (!t.sqftPerBox) t.sqftPerBox = round(sqm * SQFT_PER_SQM, 3);
    }
  }

  // Stone: price per sq m from price per sq ft.
  const s = this.stoneSpecs;
  if (s && s.pricePerSqft > 0 && !s.pricePerSqm) s.pricePerSqm = round(s.pricePerSqft * SQFT_PER_SQM, 2);

  // Exactly one primary image.
  if (this.images?.length && !this.images.some((img) => img.isPrimary)) this.images[0].isPrimary = true;

  next();
});

const ProductModel = mongoose.model("Product", productSchema);

export default ProductModel;
