import mongoose from "mongoose";
import ProductModel from "../models/product.model.js";
import CategoryModel from "../models/category.model.js";
import BrandModel from "../models/brand.model.js";
import { ProductRevisionModel, PriceHistoryModel } from "../models/productHistory.model.js";
import { registerApprovalHandler } from "./approvalEngine.js";
import { nextSequence } from "../utils/sequence.js";
import { HttpError } from "../utils/http.js";
import { WEBSITE_APPLICATIONS } from "../catalogOptions.js";

// Fields a user may send when creating or editing a product.
export const EDITABLE_FIELDS = [
  "name", "sku", "barcode", "category", "brand", "manufacturer", "modelNumber", "collectionName",
  "description", "countryOfOrigin", "supplierName", "hsnCode", "images", "videos", "specifications",
  "units", "pricing", "stockSettings", "tileSpecs", "stoneSpecs", "sanitarySpecs",
  "isFeatured", "showOnWebsite", "variantOf", "websiteRooms", "websiteApplication",
];

const NESTED_FIELDS = ["units", "pricing", "stockSettings", "tileSpecs", "stoneSpecs", "sanitarySpecs"];
const REF_FIELDS = ["category", "brand", "variantOf"];
const EDIT_TYPES = ["product.update", "product.price_change", "product.category_change"];

// Most sensitive first: one request carries the most sensitive type.
const TYPE_PRIORITY = ["product.category_change", "product.price_change", "product.update"];

// ── Small helpers ──

// Mongoose document / ObjectId / Date -> plain JSON values
export const plain = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

function cleanText(value) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const text = String(value).trim();
  return text === "" ? null : text;
}

function cleanNested(value) {
  const out = {};
  for (const [key, raw] of Object.entries(value || {})) {
    if (raw === "" || raw === undefined) out[key] = null;
    else if (typeof raw === "string") out[key] = raw.trim() === "" ? null : raw.trim();
    else out[key] = raw;
  }
  return out;
}

// Removes empty values so { a: null } and {} compare as equal.
function compact(value) {
  if (Array.isArray(value)) return value.map(compact);
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      const c = compact(v);
      if (c !== null && c !== undefined && c !== "" && !(typeof c === "object" && !Array.isArray(c) && Object.keys(c).length === 0)) {
        out[k] = c;
      }
    }
    return out;
  }
  return value;
}

const same = (a, b) => JSON.stringify(compact(plain(a)) ?? null) === JSON.stringify(compact(plain(b)) ?? null);

/**
 * Keeps only allowed fields and tidies values.
 * Nested groups (pricing, tileSpecs...) are merged with the current values,
 * so sending only { pricing: { retailPrice: 500 } } keeps the other prices.
 */
export function sanitizeProductInput(body = {}, current = null) {
  const changes = {};

  for (const field of EDITABLE_FIELDS) {
    if (!(field in body)) continue;
    const value = body[field];

    if (NESTED_FIELDS.includes(field)) {
      const base = current?.[field] ? plain(current[field]) : {};
      changes[field] = cleanNested({ ...base, ...(value || {}) });
    } else if (REF_FIELDS.includes(field)) {
      changes[field] = value ? String(value) : null;
    } else if (field === "images") {
      const images = (Array.isArray(value) ? value : [])
        .filter((img) => img?.url)
        .map((img) => ({ url: String(img.url), isPrimary: Boolean(img.isPrimary) }));
      if (images.length && images.filter((i) => i.isPrimary).length !== 1) {
        images.forEach((img, i) => (img.isPrimary = i === 0));
      }
      changes.images = images;
    } else if (field === "videos") {
      changes.videos = (Array.isArray(value) ? value : []).map((v) => String(v || "").trim()).filter(Boolean);
    } else if (field === "specifications") {
      changes.specifications = (Array.isArray(value) ? value : [])
        .map((s) => ({ key: String(s?.key || "").trim(), value: String(s?.value || "").trim() }))
        .filter((s) => s.key);
    } else if (field === "websiteRooms") {
      changes.websiteRooms = [...new Set((Array.isArray(value) ? value : []).map((r) => String(r || "").trim()).filter(Boolean))].slice(0, 15);
    } else if (field === "websiteApplication") {
      const app = cleanText(value);
      if (app && !WEBSITE_APPLICATIONS.includes(app)) throw new HttpError(400, `Wall / floor must be one of: ${WEBSITE_APPLICATIONS.join(", ")}`);
      changes.websiteApplication = app;
    } else if (field === "isFeatured" || field === "showOnWebsite") {
      changes[field] = Boolean(value);
    } else if (field === "sku") {
      const sku = cleanText(value);
      changes.sku = sku ? sku.toUpperCase() : null;
    } else {
      changes[field] = cleanText(value);
    }
  }

  // An empty barcode must be removed (not stored as null) so the unique index ignores it.
  if ("barcode" in changes && !changes.barcode) changes.barcode = undefined;

  for (const ref of REF_FIELDS) {
    if (changes[ref] && !mongoose.Types.ObjectId.isValid(changes[ref])) throw new HttpError(400, `Invalid ${ref}`);
  }

  return changes;
}

/** Fields whose value really differs from the product. */
export function diffChanges(product, changes) {
  const changed = {};
  for (const [field, value] of Object.entries(changes)) {
    if (!same(product[field], value)) changed[field] = value;
  }
  return changed;
}

/** Which approval types a set of changed fields belongs to. */
export function classifyChanges(changedFields) {
  const types = new Set();
  for (const field of changedFields) {
    if (field === "pricing") types.add("product.price_change");
    else if (field === "category") types.add("product.category_change");
    else types.add("product.update");
  }
  return TYPE_PRIORITY.filter((t) => types.has(t));
}

export function pickPrimaryType(types) {
  return TYPE_PRIORITY.find((t) => types.includes(t)) || "product.update";
}

// "tileSpecs.sqftPerBox" -> "Tile specs · Sqft per box"
function prettyKey(path) {
  return path
    .split(".")
    .map((part) => {
      const words = part.replace(/([A-Z])/g, " $1").toLowerCase().trim();
      return words.charAt(0).toUpperCase() + words.slice(1);
    })
    .join(" · ");
}

function flatten(value, prefix, out) {
  if (value === null || value === undefined || value === "") return;
  if (prefix === "images") {
    if (value.length) out[prettyKey(prefix)] = value.map((img) => `${img.isPrimary ? "★ " : ""}${img.url}`).join("\n");
    return;
  }
  if (prefix === "specifications") {
    if (value.length) out[prettyKey(prefix)] = value.map((s) => `${s.key}: ${s.value}`).join("; ");
    return;
  }
  if (Array.isArray(value)) {
    if (value.length) out[prettyKey(prefix)] = value.join(", ");
    return;
  }
  if (typeof value === "object") {
    for (const [k, v] of Object.entries(value)) flatten(v, prefix ? `${prefix}.${k}` : k, out);
    return;
  }
  out[prettyKey(prefix)] = value;
}

/**
 * Turns product data into readable "Label: value" pairs for approvers.
 * Category, brand and main-variant ids are replaced with their names.
 */
export async function toDisplay(data) {
  if (!data) return null;
  const values = compact(plain(data)) || {};

  const [category, brand, variantOf] = await Promise.all([
    values.category ? CategoryModel.findById(values.category).select("name").lean() : null,
    values.brand ? BrandModel.findById(values.brand).select("name").lean() : null,
    values.variantOf ? ProductModel.findById(values.variantOf).select("name sku").lean() : null,
  ]);
  if (values.category) values.category = category?.name || values.category;
  if (values.brand) values.brand = brand?.name || values.brand;
  if (values.variantOf) values.variantOf = variantOf ? `${variantOf.name} (${variantOf.sku})` : values.variantOf;

  const out = {};
  for (const [k, v] of Object.entries(values)) flatten(v, k, out);
  return out;
}

export function pickFields(product, fields) {
  const out = {};
  for (const f of fields) out[f] = plain(product[f]) ?? null;
  return out;
}

// What a product looks like in history snapshots.
export function snapshot(product) {
  return pickFields(product, [...EDITABLE_FIELDS, "status"]);
}

/** Checks category, brand and main variant exist and are usable. */
export async function resolveRefs(changes, { requireBoth = false } = {}) {
  const result = {};

  if (changes.category || requireBoth) {
    result.category = changes.category ? await CategoryModel.findOne({ _id: changes.category, isActive: true }) : null;
    if (!result.category) throw new HttpError(400, "Choose an active category");
  }
  if (changes.brand || requireBoth) {
    result.brand = changes.brand ? await BrandModel.findOne({ _id: changes.brand, isActive: true }) : null;
    if (!result.brand) throw new HttpError(400, "Choose an active brand");
  }
  if (changes.variantOf) {
    const main = await ProductModel.findOne({ _id: changes.variantOf, deletedAt: null }).select("variantOf");
    if (!main) throw new HttpError(400, "The main product for this variant was not found");
    // Always link to the top product so variants form one flat family.
    if (main.variantOf) changes.variantOf = String(main.variantOf);
  }
  return result;
}

/**
 * SKU like VIT-KAJ-00012, numbered per category.
 * Pass the transaction session so a failed save also undoes the number.
 */
export async function generateSku(category, brand, session = null) {
  const seq = await nextSequence(`sku-${category.code}`, session);
  return `${category.code}-${brand.code}-${String(seq).padStart(5, "0")}`;
}

/** Makes sure no other product already uses this SKU or barcode. */
export async function assertUniqueCodes(changes, productId = null) {
  const notMe = productId ? { _id: { $ne: productId } } : {};
  if (changes.sku && (await ProductModel.exists({ sku: changes.sku, ...notMe }))) {
    throw new HttpError(409, `SKU ${changes.sku} is already used by another product`);
  }
  if (changes.barcode && (await ProductModel.exists({ barcode: changes.barcode, ...notMe }))) {
    throw new HttpError(409, `Barcode ${changes.barcode} is already used by another product`);
  }
}

// ── History writers ──

export async function writeRevision({ product, kind, before = null, after = null, note = "", actor = null, approval = null, session = null }) {
  await ProductRevisionModel.create(
    [{
      product: product._id,
      revision: product.revision,
      kind,
      before,
      after,
      note,
      by: actor?._id || null,
      byName: actor?.name || "",
      approvalRequest: approval?._id || null,
      requestNumber: approval?.requestNumber || "",
    }],
    { session }
  );
}

export async function writePriceHistory({ product, previous = null, changedBy = null, approver = null, approval = null, session = null }) {
  await PriceHistoryModel.create(
    [{
      product: product._id,
      previous,
      pricing: plain(product.pricing),
      changedBy: changedBy?._id || null,
      changedByName: changedBy?.name || "",
      approvedBy: approver?._id || null,
      approvedByName: approver?.name || "",
      approvalRequest: approval?._id || null,
      requestNumber: approval?.requestNumber || "",
    }],
    { session }
  );
}

/**
 * Applies changes to a live product (directly, or after approval).
 * requester = who asked for the change, approver = who approved it (or null).
 */
export async function applyProductChanges({ product, changes, requester, approver = null, approval = null, session = null }) {
  const fields = Object.keys(changes);
  const before = pickFields(product, fields);

  for (const [field, value] of Object.entries(changes)) product.set(field, value ?? undefined);

  if (fields.includes("category")) {
    const category = await CategoryModel.findById(changes.category).session(session);
    if (category) product.productType = category.productType;
  }

  product.revision += 1;
  product.updatedBy = requester?._id || product.updatedBy;
  if (approver) {
    product.approvedBy = approver._id;
    product.approvedAt = new Date();
  }
  product.pendingAction = null;
  product.activeApproval = null;
  await product.save({ session });

  await writeRevision({
    product, kind: "updated", before, after: pickFields(product, fields),
    actor: approver || requester, approval, session,
    note: approval ? `Approved via ${approval.requestNumber}` : "Applied directly",
  });

  if (fields.includes("pricing") && !same(before.pricing, product.pricing)) {
    await writePriceHistory({ product, previous: before.pricing, changedBy: requester, approver, approval, session });
  }
}

export async function softDeleteProduct({ product, actor, approval = null, session = null, note = "" }) {
  const before = { status: product.status };
  product.deletedAt = new Date();
  product.status = "archived";
  product.pendingAction = null;
  product.activeApproval = null;
  product.revision += 1;
  product.updatedBy = actor._id;
  await product.save({ session });
  await writeRevision({ product, kind: "deleted", before, after: { status: "archived" }, actor, approval, note, session });
}

// ── What happens when a product request is decided ──

async function loadProduct(approval, session) {
  const product = await ProductModel.findById(approval.payload?.productId || approval.entityId).session(session);
  if (!product) throw new HttpError(404, "The product for this request no longer exists");
  return product;
}

async function lastComment(approval) {
  return approval.history[approval.history.length - 1]?.comment || "";
}

export function registerProductApprovalHandlers() {
  // New product
  registerApprovalHandler("product.create", {
    async onApproved({ approval, actor, session }) {
      const product = await loadProduct(approval, session);
      product.status = "active";
      product.approvedBy = actor._id;
      product.approvedAt = new Date();
      product.pendingAction = null;
      product.activeApproval = null;
      await product.save({ session });
      await writeRevision({ product, kind: "approved", after: { status: "active" }, actor, approval, session, note: await lastComment(approval) });
      const requester = { _id: approval.submittedBy, name: approval.submittedByName };
      await writePriceHistory({ product, changedBy: requester, approver: actor, approval, session });
    },
    async onRejected({ approval, actor, session }) {
      const product = await loadProduct(approval, session);
      product.status = "rejected";
      product.pendingAction = null;
      product.activeApproval = null;
      await product.save({ session });
      // The rejected version stays in the revision history.
      await writeRevision({ product, kind: "rejected", after: snapshot(product), actor, approval, session, note: await lastComment(approval) });
    },
    async onChangesRequested({ approval, session }) {
      const product = await loadProduct(approval, session);
      product.status = "changes_requested";
      await product.save({ session });
    },
    async onCancelled({ approval, session }) {
      const product = await loadProduct(approval, session);
      product.status = "draft";
      product.pendingAction = null;
      product.activeApproval = null;
      await product.save({ session });
    },
  });

  // Edits of a live product (general edit, price change, category change)
  const clearPending = async ({ approval, session }) => {
    const product = await loadProduct(approval, session);
    product.pendingAction = null;
    product.activeApproval = null;
    await product.save({ session });
    return product;
  };

  const editHandler = {
    async onApproved({ approval, actor, session }) {
      const product = await loadProduct(approval, session);
      await assertUniqueCodes(approval.payload.changes, product._id);
      await applyProductChanges({
        product,
        changes: approval.payload.changes,
        requester: { _id: approval.submittedBy, name: approval.submittedByName },
        approver: actor,
        approval,
        session,
      });
    },
    async onRejected({ approval, actor, session }) {
      const product = await clearPending({ approval, session });
      await writeRevision({
        product, kind: "change_rejected", after: approval.payload?.changes || null,
        actor, approval, session, note: await lastComment(approval),
      });
    },
    // The product keeps its open request; the requester edits again to resubmit.
    async onChangesRequested() {},
    async onCancelled(ctx) {
      await clearPending(ctx);
    },
  };
  EDIT_TYPES.forEach((type) => registerApprovalHandler(type, editHandler));

  // Deletion
  registerApprovalHandler("product.delete", {
    async onApproved({ approval, actor, session }) {
      const product = await loadProduct(approval, session);
      await softDeleteProduct({ product, actor, approval, session, note: `Deletion approved via ${approval.requestNumber}` });
    },
    onRejected: clearPending,
    async onChangesRequested() {},
    onCancelled: clearPending,
  });
}

export { EDIT_TYPES };
