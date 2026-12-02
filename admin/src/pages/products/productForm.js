// Converts between the API's product shape and the form's shape.
// Form inputs hold strings; the API wants numbers or null.

export const SQFT_PER_SQM = 10.7639;

const NUMBER_FIELDS = {
  pricing: ["purchasePrice", "wholesalePrice", "dealerPrice", "retailPrice", "mrp", "taxRate", "discountPercent", "minSellingPrice"],
  stockSettings: ["minLevel", "maxLevel"],
  tileSpecs: ["lengthMm", "widthMm", "thicknessMm", "piecesPerBox", "sqftPerBox", "sqmPerBox", "weightPerBoxKg", "boxesPerPallet"],
  stoneSpecs: ["slabLengthMm", "slabWidthMm", "thicknessMm", "pricePerSqft", "pricePerSqm"],
  sanitarySpecs: ["warrantyYears"],
};

const GROUP_FIELDS = {
  pricing: [...NUMBER_FIELDS.pricing, "priceUnit"],
  units: ["base", "sale", "purchase"],
  stockSettings: [...NUMBER_FIELDS.stockSettings, "defaultLocation", "defaultRack"],
  tileSpecs: ["size", "finish", "surfaceType", "color", "design", "pattern", "grade", "edgeType", ...NUMBER_FIELDS.tileSpecs],
  stoneSpecs: ["stoneType", "origin", "color", "surfaceFinish", "grade", ...NUMBER_FIELDS.stoneSpecs],
  sanitarySpecs: ["productType", "material", "color", "installationType", "dimensions", "flushingSystem", "waterConsumption", "includedAccessories", ...NUMBER_FIELDS.sanitarySpecs],
};

const TEXT_FIELDS = ["name", "sku", "barcode", "hsnCode", "manufacturer", "modelNumber", "collectionName", "description", "countryOfOrigin", "supplierName"];

const toText = (v) => (v === null || v === undefined ? "" : String(v));
const toNumber = (v) => (v === "" || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));

function emptyGroup(group) {
  return Object.fromEntries(GROUP_FIELDS[group].map((f) => [f, ""]));
}

export function emptyForm() {
  const form = Object.fromEntries(TEXT_FIELDS.map((f) => [f, ""]));
  Object.keys(GROUP_FIELDS).forEach((g) => (form[g] = emptyGroup(g)));
  form.units = { base: "box", sale: "box", purchase: "box" };
  form.pricing.priceUnit = "box";
  form.pricing.taxRate = "18";
  form.pricing.discountPercent = "0";
  form.countryOfOrigin = "India";
  return {
    ...form,
    category: "",
    brand: "",
    images: [],
    videos: "",
    specifications: [],
    isFeatured: false,
    showOnWebsite: true,
    websiteRooms: [],
    websiteApplication: "",
    variantOf: "",
    status: "",
    reason: "",
  };
}

/** API product -> form values */
export function fromProduct(product, { asVariant = false } = {}) {
  const form = emptyForm();
  TEXT_FIELDS.forEach((f) => (form[f] = toText(product[f])));
  Object.keys(GROUP_FIELDS).forEach((g) => {
    GROUP_FIELDS[g].forEach((f) => {
      const value = product[g]?.[f];
      if (value !== null && value !== undefined) form[g][f] = toText(value);
    });
  });
  form.category = product.category?._id || product.category || "";
  form.brand = product.brand?._id || product.brand || "";
  form.images = (product.images || []).map((i) => ({ url: i.url, isPrimary: Boolean(i.isPrimary) }));
  form.videos = (product.videos || []).join("\n");
  form.specifications = (product.specifications || []).map((s) => ({ key: s.key, value: s.value }));
  form.isFeatured = Boolean(product.isFeatured);
  form.showOnWebsite = product.showOnWebsite !== false;
  form.websiteRooms = product.websiteRooms || [];
  form.websiteApplication = product.websiteApplication || "";
  form.variantOf = product.variantOf?._id || product.variantOf || "";
  form.status = product.status;

  if (asVariant) {
    // A new variant: same family details, new SKU, barcode and photos.
    form.variantOf = product.variantOf?._id || product._id;
    form.sku = "";
    form.barcode = "";
    form.images = [];
    form.status = "";
  }
  return form;
}

/** Form values -> API body */
export function toPayload(form, { includeStatus = false } = {}) {
  const body = {};
  TEXT_FIELDS.forEach((f) => (body[f] = form[f].trim()));
  Object.keys(GROUP_FIELDS).forEach((g) => {
    body[g] = {};
    GROUP_FIELDS[g].forEach((f) => {
      const raw = form[g][f];
      body[g][f] = (NUMBER_FIELDS[g] || []).includes(f) ? toNumber(raw) : raw === "" ? null : raw;
    });
  });
  body.category = form.category || null;
  body.brand = form.brand || null;
  body.images = form.images;
  body.videos = form.videos.split("\n").map((v) => v.trim()).filter(Boolean);
  body.specifications = form.specifications.filter((s) => s.key.trim());
  body.isFeatured = form.isFeatured;
  body.showOnWebsite = form.showOnWebsite;
  body.websiteRooms = form.websiteRooms;
  body.websiteApplication = form.websiteApplication;
  body.variantOf = form.variantOf || null;
  body.reason = form.reason;
  if (includeStatus && form.status) body.status = form.status;
  return body;
}

/** Box coverage from tile size and pieces per box */
export function tileCoverage(lengthMm, widthMm, pieces) {
  const l = Number(lengthMm);
  const w = Number(widthMm);
  const p = Number(pieces);
  if (!(l > 0 && w > 0 && p > 0)) return null;
  const sqm = (l * w * p) / 1e6;
  return { sqm: Math.round(sqm * 10000) / 10000, sqft: Math.round(sqm * SQFT_PER_SQM * 1000) / 1000 };
}

export function margin(retail, cost) {
  const r = Number(retail);
  const c = Number(cost);
  if (!(r > 0) || cost === "" || cost === null || Number.isNaN(c)) return null;
  return Math.round(((r - c) / r) * 1000) / 10;
}
