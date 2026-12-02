import mongoose from "mongoose";
import ProductModel from "../models/product.model.js";
import CategoryModel from "../models/category.model.js";
import BrandModel from "../models/brand.model.js";
import ApprovalRequestModel from "../models/approvalRequest.model.js";
import { ProductRevisionModel, PriceHistoryModel } from "../models/productHistory.model.js";
import TileModel from "../../models/tile.model.js";
import { HttpError, ok } from "../utils/http.js";
import { logAudit } from "../utils/audit.js";
import { withTransaction } from "../utils/transaction.js";
import { getPagination, paginated, escapeRegex, getSort } from "../utils/pagination.js";
import { uniqueCode, uniqueSlug } from "../utils/codes.js";
import { getApprovalType } from "../approvalTypes.js";
import * as options from "../catalogOptions.js";
import { WEBSITE_CATALOG } from "../seed/websiteCatalog.js";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { checkApproval, submitApproval, resubmitApproval } from "../services/approvalEngine.js";
import {
  sanitizeProductInput, diffChanges, classifyChanges, pickPrimaryType, toDisplay, pickFields, snapshot,
  resolveRefs, generateSku, assertUniqueCodes, writeRevision, writePriceHistory, applyProductChanges,
  softDeleteProduct, plain, EDIT_TYPES,
} from "../services/productService.js";

// ── Helpers ──

function marginPercent(pricing) {
  const retail = pricing?.retailPrice;
  const cost = pricing?.purchasePrice;
  if (!(retail > 0) || cost === null || cost === undefined) return null;
  return Math.round(((retail - cost) / retail) * 1000) / 10;
}

function primaryImage(product) {
  return product.images?.find((i) => i.isPrimary)?.url || product.images?.[0]?.url || "";
}

function toListRow(p) {
  return {
    _id: p._id,
    name: p.name,
    sku: p.sku,
    barcode: p.barcode || "",
    productType: p.productType,
    category: p.category ? { _id: p.category._id, name: p.category.name } : null,
    brand: p.brand ? { _id: p.brand._id, name: p.brand.name } : null,
    image: primaryImage(p),
    size: p.tileSpecs?.size || "",
    retailPrice: p.pricing?.retailPrice ?? null,
    mrp: p.pricing?.mrp ?? null,
    priceUnit: p.pricing?.priceUnit || "box",
    margin: marginPercent(p.pricing),
    status: p.status,
    pendingAction: p.pendingAction,
    isFeatured: p.isFeatured,
    showOnWebsite: p.showOnWebsite,
    variantOf: p.variantOf || null,
    updatedAt: p.updatedAt,
    deletedAt: p.deletedAt,
  };
}

async function findProduct(id, { includeDeleted = false } = {}) {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new HttpError(400, "Invalid product id");
  const product = await ProductModel.findOne({ _id: id, ...(includeDeleted ? {} : { deletedAt: null }) });
  if (!product) throw new HttpError(404, "Product not found");
  return product;
}

// The product's open request (pending or sent back for changes), if any.
async function openApproval(product) {
  if (!product.activeApproval) return null;
  const approval = await ApprovalRequestModel.findById(product.activeApproval);
  return approval && ["pending", "changes_requested"].includes(approval.status) ? approval : null;
}

// Closes an open request that is no longer needed (e.g. the rule was switched off).
async function closeStaleApproval(approval, actor, note, session) {
  if (!approval) return;
  const doc = await ApprovalRequestModel.findById(approval._id).session(session);
  if (!doc || !["pending", "changes_requested"].includes(doc.status)) return;
  doc.status = "cancelled";
  doc.decidedBy = actor._id;
  doc.decidedAt = new Date();
  doc.history.push({ action: "cancelled", by: actor._id, byName: actor.name, comment: note });
  await doc.save({ session });
}

// Shows only the fields that actually differ between two display objects.
function displayDiff(previous, proposed) {
  const keys = new Set([...Object.keys(previous || {}), ...Object.keys(proposed || {})]);
  const before = {};
  const after = {};
  for (const key of keys) {
    if (String(previous?.[key] ?? "") !== String(proposed?.[key] ?? "")) {
      before[key] = previous?.[key] ?? null;
      after[key] = proposed?.[key] ?? null;
    }
  }
  return { before, after };
}

function openRequestMessage(approval) {
  const label = getApprovalType(approval.type)?.label || "approval";
  return approval.status === "pending"
    ? `This product has a ${label.toLowerCase()} request waiting for approval (${approval.requestNumber}). Wait for the decision or cancel the request first.`
    : `This product has an open ${label.toLowerCase()} request (${approval.requestNumber}). Finish or cancel it first.`;
}

// ── GET /api/erp/products/options ── choices for the product form
export async function productOptions(request, response) {
  const [categories, brands] = await Promise.all([
    CategoryModel.find({ isActive: true }).sort({ sortOrder: 1, name: 1 }).lean(),
    BrandModel.find({ isActive: true }).sort({ name: 1 }).select("name code").lean(),
  ]);
  const nameMap = new Map(categories.map((c) => [String(c._id), c.name]));

  return ok(response, {
    productTypes: options.PRODUCT_TYPES,
    units: options.UNITS,
    statuses: options.PRODUCT_STATUSES,
    tileFinishes: options.TILE_FINISHES,
    tileSizes: options.TILE_SIZES,
    tileEdges: options.TILE_EDGES,
    stoneFinishes: options.STONE_FINISHES,
    grades: options.GRADES,
    gstRates: options.GST_RATES,
    sqftPerSqm: options.SQFT_PER_SQM,
    websiteRooms: options.WEBSITE_ROOMS,
    websiteApplications: options.WEBSITE_APPLICATIONS,
    categories: categories.map((c) => ({
      _id: c._id, name: c.name, code: c.code, productType: c.productType,
      parent: c.parent, parentName: c.parent ? nameMap.get(String(c.parent)) || "" : "",
    })),
    brands,
  });
}

// ── GET /api/erp/products ──
export async function listProducts(request, response) {
  const { page, limit, skip } = getPagination(request.query);
  const sort = getSort(request.query, ["name", "sku", "updatedAt", "createdAt", "pricing.retailPrice"], "updatedAt");
  const q = request.query;
  const can = (p) => request.erpUser.isSuperAdmin || request.erpPermissions.has(p);

  const filter = {};
  filter.deletedAt = q.deleted === "1" && can("products.delete") ? { $ne: null } : null;

  if (q.search) {
    const regex = new RegExp(escapeRegex(q.search), "i");
    filter.$or = [{ name: regex }, { sku: regex }, { barcode: regex }, { collectionName: regex }, { modelNumber: regex }];
  }
  if (q.status === "awaiting_approval") filter.pendingAction = { $ne: null };
  else if (options.PRODUCT_STATUSES.includes(q.status)) filter.status = q.status;
  if (["tile", "stone", "sanitary", "general"].includes(q.productType)) filter.productType = q.productType;
  if (mongoose.Types.ObjectId.isValid(q.brand)) filter.brand = q.brand;
  if (q.featured === "1") filter.isFeatured = true;

  // Choosing a main category also includes its sub-categories.
  if (mongoose.Types.ObjectId.isValid(q.category)) {
    const children = await CategoryModel.find({ parent: q.category }).select("_id").lean();
    filter.category = { $in: [q.category, ...children.map((c) => c._id)] };
  }

  const [items, total] = await Promise.all([
    ProductModel.find(filter)
      .populate("category", "name")
      .populate("brand", "name")
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    ProductModel.countDocuments(filter),
  ]);

  return ok(response, paginated(items.map(toListRow), total, page, limit));
}

// ── GET /api/erp/products/:id ──
export async function getProduct(request, response) {
  if (!mongoose.Types.ObjectId.isValid(request.params.id)) throw new HttpError(400, "Invalid product id");

  const product = await ProductModel.findById(request.params.id)
    .populate("category", "name code productType parent")
    .populate("brand", "name code")
    .populate("variantOf", "name sku")
    .populate("createdBy", "name")
    .populate("updatedBy", "name")
    .populate("approvedBy", "name")
    .lean();
  if (!product) throw new HttpError(404, "Product not found");

  const rootId = product.variantOf?._id || product._id;

  const [variants, revisions, priceHistory, approval] = await Promise.all([
    ProductModel.find({ deletedAt: null, _id: { $ne: product._id }, $or: [{ _id: rootId }, { variantOf: rootId }] })
      .select("name sku status tileSpecs.size tileSpecs.finish pricing.retailPrice pricing.priceUnit images variantOf")
      .lean(),
    ProductRevisionModel.find({ product: product._id }).sort({ createdAt: -1 }).limit(50).lean(),
    PriceHistoryModel.find({ product: product._id }).sort({ createdAt: -1 }).limit(50).lean(),
    product.activeApproval ? ApprovalRequestModel.findById(product.activeApproval).select("-payload").lean() : null,
  ]);

  return ok(response, {
    ...product,
    margin: marginPercent(product.pricing),
    variants: variants.map((v) => ({ ...v, isMain: !v.variantOf, image: primaryImage(v) })),
    revisions,
    priceHistory,
    approval,
  });
}

// ── POST /api/erp/products ──
export async function createProduct(request, response) {
  const actor = request.erpUser;
  const reason = String(request.body?.reason || "").trim();
  const changes = sanitizeProductInput(request.body);

  const refs = await resolveRefs(changes, { requireBoth: true });
  await assertUniqueCodes(changes);

  const check = await checkApproval("product.create", actor);

  const { product, approval } = await withTransaction(async (session) => {
    const doc = new ProductModel({
      ...changes,
      // Generated inside the transaction so a failed save does not use up a number.
      sku: changes.sku || (await generateSku(refs.category, refs.brand, session)),
      barcode: changes.barcode || undefined,
      productType: refs.category.productType,
      status: check.needed ? "pending_approval" : "active",
      pendingAction: check.needed ? "create" : null,
      createdBy: actor._id,
      updatedBy: actor._id,
      approvedBy: check.needed ? null : actor._id,
      approvedAt: check.needed ? null : new Date(),
    });
    await doc.validate();

    let request_ = null;
    if (check.needed) {
      request_ = await submitApproval({
        request, rule: check.rule, type: "product.create",
        entityType: "Product", entityId: doc._id,
        title: `New product: ${doc.name}`,
        summary: `${refs.category.name} · ${refs.brand.name} · SKU ${doc.sku}`,
        previousValue: null,
        proposedValue: await toDisplay(snapshot(doc)),
        payload: { productId: doc._id },
        reason, session,
      });
      doc.activeApproval = request_._id;
    }

    await doc.save({ session });
    await writeRevision({
      product: doc, kind: "created", after: snapshot(doc), actor, approval: request_, session,
      note: check.needed ? `Submitted for approval${reason ? `: ${reason}` : ""}` : check.note,
    });
    if (!check.needed) await writePriceHistory({ product: doc, changedBy: actor, approver: actor, session });

    return { product: doc, approval: request_ };
  });

  await logAudit(request, {
    action: "product.create", module: "products", entityType: "Product", entityId: product._id,
    description: approval
      ? `Submitted new product ${product.name} (${product.sku}) for approval ${approval.requestNumber}`
      : `Created product ${product.name} (${product.sku}) - ${check.note}`,
    after: { name: product.name, sku: product.sku, status: product.status },
    status: approval ? "pending" : "success",
  });

  return ok(
    response,
    { _id: product._id, status: product.status, approval: approval ? { _id: approval._id, requestNumber: approval.requestNumber } : null },
    approval ? `Product submitted for approval (${approval.requestNumber})` : "Product created and active",
    201
  );
}

// ── PATCH /api/erp/products/:id ──
export async function updateProduct(request, response) {
  const actor = request.erpUser;
  const product = await findProduct(request.params.id);
  const reason = String(request.body?.reason || "").trim();
  const open = await openApproval(product);

  if (open?.status === "pending" || product.status === "pending_approval") {
    throw new HttpError(409, open ? openRequestMessage(open) : "This product is waiting for approval");
  }

  const changes = sanitizeProductInput(request.body, product);
  if (!changes.sku) delete changes.sku; // SKU can be changed but never blanked

  // ── A) Not live yet (draft / sent back / rejected): edit it and (re)submit ──
  if (["draft", "rejected", "changes_requested"].includes(product.status)) {
    if (open && open.type !== "product.create") throw new HttpError(409, openRequestMessage(open));

    const refInput = {
      category: changes.category ?? String(product.category),
      brand: changes.brand ?? String(product.brand),
      variantOf: "variantOf" in changes ? changes.variantOf : null,
    };
    const refs = await resolveRefs(refInput, { requireBoth: true });
    if ("variantOf" in changes) changes.variantOf = refInput.variantOf;
    await assertUniqueCodes(changes, product._id);

    const check = await checkApproval("product.create", actor);

    const result = await withTransaction(async (session) => {
      const doc = await ProductModel.findById(product._id).session(session);
      const before = snapshot(doc);
      for (const [field, value] of Object.entries(changes)) doc.set(field, value ?? undefined);
      doc.productType = refs.category.productType;
      doc.updatedBy = actor._id;
      doc.revision += 1;
      await doc.validate();

      let request_ = null;
      if (check.needed) {
        const common = {
          request, rule: check.rule, title: `New product: ${doc.name}`,
          summary: `${refs.category.name} · ${refs.brand.name} · SKU ${doc.sku}`,
          previousValue: null, proposedValue: await toDisplay(snapshot(doc)),
          payload: { productId: doc._id }, session,
        };
        request_ = open
          ? await resubmitApproval({ ...common, approvalId: open._id, comment: reason })
          : await submitApproval({ ...common, type: "product.create", entityType: "Product", entityId: doc._id, reason });
        doc.status = "pending_approval";
        doc.pendingAction = "create";
        doc.activeApproval = request_._id;
      } else {
        await closeStaleApproval(open, actor, "Approval no longer required", session);
        doc.status = "active";
        doc.approvedBy = actor._id;
        doc.approvedAt = new Date();
        doc.pendingAction = null;
        doc.activeApproval = null;
      }

      await doc.save({ session });
      await writeRevision({ product: doc, kind: "revised", before, after: snapshot(doc), actor, approval: request_, session, note: reason });
      if (!check.needed) await writePriceHistory({ product: doc, changedBy: actor, approver: actor, session });
      return { product: doc, approval: request_ };
    });

    await logAudit(request, {
      action: "product.revise", module: "products", entityType: "Product", entityId: product._id,
      description: result.approval
        ? `Revised ${result.product.name} and sent it for approval (${result.approval.requestNumber})`
        : `Revised and activated ${result.product.name}`,
      status: result.approval ? "pending" : "success",
    });

    return ok(
      response,
      { _id: product._id, status: result.product.status, approval: result.approval ? { _id: result.approval._id, requestNumber: result.approval.requestNumber } : null },
      result.approval ? `Sent for approval (${result.approval.requestNumber})` : "Product saved and active"
    );
  }

  // ── B) Live product (active / inactive) ──
  if (open && !EDIT_TYPES.includes(open.type)) throw new HttpError(409, openRequestMessage(open));

  if (request.body?.status !== undefined && request.body.status !== product.status) {
    if (!["active", "inactive"].includes(request.body.status)) throw new HttpError(400, "Status can only be active or inactive");
    changes.status = request.body.status;
  }

  const changed = diffChanges(product, changes);
  if (!Object.keys(changed).length) return ok(response, { _id: product._id, status: product.status }, "No changes to save");

  if ("category" in changed && !changed.category) throw new HttpError(400, "Choose a category");
  if ("brand" in changed && !changed.brand) throw new HttpError(400, "Choose a brand");
  if (changed.variantOf && String(changed.variantOf) === String(product._id)) throw new HttpError(400, "A product cannot be a variant of itself");

  const refInput = {};
  ["category", "brand", "variantOf"].forEach((f) => {
    if (changed[f]) refInput[f] = changed[f];
  });
  await resolveRefs(refInput);
  if (changed.variantOf) changed.variantOf = refInput.variantOf;
  await assertUniqueCodes(changed, product._id);

  // Check the final product would be valid, without saving anything.
  const preview = ProductModel.hydrate(product.toObject());
  for (const [field, value] of Object.entries(changed)) preview.set(field, value ?? undefined);
  await preview.validate();

  const types = classifyChanges(Object.keys(changed));
  const checks = await Promise.all(types.map((t) => checkApproval(t, actor)));
  const neededTypes = types.filter((_, i) => checks[i].needed);

  // No approval needed: apply now.
  if (!neededTypes.length && !open) {
    await withTransaction(async (session) => {
      const doc = await ProductModel.findById(product._id).session(session);
      await applyProductChanges({ product: doc, changes: changed, requester: actor, session });
    });

    await logAudit(request, {
      action: "product.update", module: "products", entityType: "Product", entityId: product._id,
      description: `Updated ${product.name} (${checks[0].note})`,
      before: await toDisplay(pickFields(product, Object.keys(changed))),
      after: await toDisplay(changed),
    });
    return ok(response, { _id: product._id, status: changed.status || product.status }, "Product updated");
  }

  // Approval needed: store the proposal; the live product is not changed yet.
  const primary = pickPrimaryType(neededTypes.length ? neededTypes : types);
  const rule = checks[types.indexOf(primary)].rule;
  const { before: previousValue, after: proposedValue } = displayDiff(
    await toDisplay(pickFields(product, Object.keys(changed))),
    await toDisplay(changed)
  );
  const labels = types.map((t) => getApprovalType(t)?.label).join(" + ");

  const approval = await withTransaction(async (session) => {
    const common = {
      request, rule, type: primary,
      title: `${labels}: ${product.name}`,
      summary: `SKU ${product.sku} · ${Object.keys(proposedValue).length} field(s) changed`,
      previousValue, proposedValue,
      payload: { productId: product._id, changes: plain(changed), changeTypes: types },
      session,
    };
    const request_ = open
      ? await resubmitApproval({ ...common, approvalId: open._id, comment: reason })
      : await submitApproval({ ...common, entityType: "Product", entityId: product._id, reason });

    // Only succeeds if nobody else opened a request on this product meanwhile.
    const guard = open ? { activeApproval: open._id } : { pendingAction: null };
    const result = await ProductModel.updateOne(
      { _id: product._id, ...guard },
      { $set: { pendingAction: "update", activeApproval: request_._id } },
      { session }
    );
    if (result.matchedCount !== 1) throw new HttpError(409, "Someone else just changed this product. Refresh and try again.");
    return request_;
  });

  await logAudit(request, {
    action: "product.change_request", module: "products", entityType: "Product", entityId: product._id,
    description: `Requested ${labels.toLowerCase()} for ${product.name} (${approval.requestNumber})`,
    before: previousValue, after: proposedValue, status: "pending",
  });

  return ok(
    response,
    { _id: product._id, status: product.status, approval: { _id: approval._id, requestNumber: approval.requestNumber } },
    `Changes sent for approval (${approval.requestNumber}). The product keeps its current values until approved.`
  );
}

// ── DELETE /api/erp/products/:id ── (soft delete, through approval)
export async function deleteProduct(request, response) {
  const actor = request.erpUser;
  const product = await findProduct(request.params.id);
  const reason = String(request.body?.reason || request.query?.reason || "").trim();
  const open = await openApproval(product);

  if (open?.status === "pending" || product.status === "pending_approval") {
    throw new HttpError(409, open ? openRequestMessage(open) : "This product is waiting for approval");
  }
  if (open && open.type !== "product.delete") throw new HttpError(409, openRequestMessage(open));

  const check = await checkApproval("product.delete", actor);

  if (!check.needed) {
    await withTransaction(async (session) => {
      const doc = await ProductModel.findById(product._id).session(session);
      await closeStaleApproval(open, actor, "Approval no longer required", session);
      await softDeleteProduct({ product: doc, actor, session, note: reason || check.note });
    });
    await logAudit(request, {
      action: "product.delete", module: "products", entityType: "Product", entityId: product._id,
      description: `Deleted (archived) ${product.name} (${product.sku}) - ${check.note}`,
    });
    return ok(response, { _id: product._id, status: "archived" }, "Product deleted. It can be restored by a Super Admin.");
  }

  const approval = await withTransaction(async (session) => {
    const common = {
      request, rule: check.rule, title: `Delete product: ${product.name}`,
      summary: `SKU ${product.sku}`,
      previousValue: { Status: product.status, SKU: product.sku },
      proposedValue: { Status: "archived (deleted, recoverable)" },
      payload: { productId: product._id }, session,
    };
    const request_ = open
      ? await resubmitApproval({ ...common, approvalId: open._id, comment: reason })
      : await submitApproval({ ...common, type: "product.delete", entityType: "Product", entityId: product._id, reason });

    const guard = open ? { activeApproval: open._id } : { pendingAction: null };
    const result = await ProductModel.updateOne(
      { _id: product._id, ...guard },
      { $set: { pendingAction: "delete", activeApproval: request_._id } },
      { session }
    );
    if (result.matchedCount !== 1) throw new HttpError(409, "Someone else just changed this product. Refresh and try again.");
    return request_;
  });

  await logAudit(request, {
    action: "product.delete_request", module: "products", entityType: "Product", entityId: product._id,
    description: `Requested deletion of ${product.name} (${approval.requestNumber})`, status: "pending",
  });

  return ok(response, { _id: product._id, approval: { _id: approval._id, requestNumber: approval.requestNumber } },
    `Deletion sent for approval (${approval.requestNumber})`);
}

// ── POST /api/erp/products/:id/restore ── (Super Admin)
export async function restoreProduct(request, response) {
  const actor = request.erpUser;
  const product = await findProduct(request.params.id, { includeDeleted: true });
  if (!product.deletedAt) throw new HttpError(400, "This product is not deleted");

  await withTransaction(async (session) => {
    const doc = await ProductModel.findById(product._id).session(session);
    doc.deletedAt = null;
    doc.status = "inactive";
    doc.revision += 1;
    doc.updatedBy = actor._id;
    await doc.save({ session });
    await writeRevision({ product: doc, kind: "restored", before: { status: "archived" }, after: { status: "inactive" }, actor, session });
  });

  await logAudit(request, {
    action: "product.restore", module: "products", entityType: "Product", entityId: product._id,
    description: `Restored ${product.name} (${product.sku}) as inactive`,
  });

  return ok(response, { _id: product._id, status: "inactive" }, "Product restored as inactive. Activate it from Edit.");
}

// ── POST /api/erp/products/import-legacy ── (Super Admin)
// Copies the website's existing tiles into the ERP catalog (once each).
export async function importLegacyTiles(request, response) {
  const actor = request.erpUser;
  const tiles = await TileModel.find({}).lean();
  const already = new Set(
    (await ProductModel.find({ legacyTileId: { $ne: null } }).select("legacyTileId").lean()).map((p) => String(p.legacyTileId))
  );

  const typeToSlug = { Vitrified: "vitrified-tiles", Ceramic: "ceramic-tiles", Porcelain: "porcelain-tiles" };
  const fallback = await CategoryModel.findOne({ slug: "tiles" });
  let created = 0;
  let skipped = 0;
  const errors = [];

  for (const tile of tiles) {
    if (already.has(String(tile._id))) {
      skipped += 1;
      continue;
    }
    try {
      const category = (await CategoryModel.findOne({ slug: typeToSlug[tile.type] })) || fallback;
      if (!category) throw new Error("Default tile categories are missing");

      const brandName = String(tile.brand || "Unbranded").trim();
      let brand = await BrandModel.findOne({ name: new RegExp(`^${escapeRegex(brandName)}$`, "i") });
      if (!brand) {
        brand = await BrandModel.create({
          name: brandName,
          slug: await uniqueSlug(BrandModel, brandName),
          code: await uniqueCode(BrandModel, brandName),
          createdBy: actor._id,
        });
      }

      const product = await ProductModel.create({
        name: tile.designName,
        sku: await generateSku(category, brand),
        category: category._id,
        productType: category.productType,
        brand: brand._id,
        supplierName: tile.supplier || null,
        images: tile.imageUrl ? [{ url: tile.imageUrl, isPrimary: true }] : [],
        units: { base: "piece", sale: "piece", purchase: "piece" },
        pricing: { retailPrice: tile.pricing?.pricePerPiece, priceUnit: "piece", taxRate: 18 },
        stockSettings: {
          minLevel: tile.stock?.minAlert ?? null,
          defaultLocation: tile.location?.godown || null,
          defaultRack: tile.location?.rack || null,
        },
        tileSpecs: {
          size: tile.size,
          thicknessMm: Number.parseFloat(tile.thickness) || null,
          finish: tile.finish === "Matte" ? "Matt" : tile.finish || null,
          color: tile.color || null,
          pattern: tile.pattern || null,
          grade: tile.grade || null,
          piecesPerBox: tile.pricing?.piecesPerBox || null,
        },
        status: tile.isActive === false ? "inactive" : "active",
        legacyTileId: tile._id,
        createdBy: actor._id,
        updatedBy: actor._id,
        approvedBy: actor._id,
        approvedAt: new Date(),
      });

      await writeRevision({ product, kind: "imported", after: snapshot(product), actor, note: "Imported from the website's tile list" });
      await writePriceHistory({ product, changedBy: actor, approver: actor });
      created += 1;
    } catch (error) {
      errors.push({ name: tile.designName, message: error.message });
    }
  }

  await logAudit(request, {
    action: "product.import_legacy", module: "products",
    description: `Imported ${created} website tile(s) into the catalog (${skipped} already imported, ${errors.length} failed)`,
    status: errors.length ? "failed" : "success",
  });

  return ok(response, { created, skipped, errors }, `Imported ${created} product(s)`);
}

// ── POST /api/erp/products/import-website ── (Super Admin, safe to run twice)
// Copies the products that were hard-coded in the website pages into the ERP, so from now on
// everything on the website is managed here. Photos stay in frontend/public/images.
const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "frontend", "public");
const ROOM_MAP = { "Living Room": "Living Room", "Bathroom Tiles": "Bathroom", Parking: "Parking", Terrace: "Terrace", "Stair Tiles": "Stairs" };
const cleanSize = (s) => {
  const m = String(s || "").match(/(\d+)\s*(?:mm)?\s*x\s*(\d+)/i);
  return m ? `${m[1]}x${m[2]}` : String(s || "").trim() || null;
};

export async function importWebsiteCatalog(request, response) {
  const actor = request.erpUser;
  const findCategory = async (slugs, productType) => {
    for (const slug of slugs) {
      const c = await CategoryModel.findOne({ slug, isActive: true });
      if (c) return c;
    }
    return CategoryModel.findOne({ productType, isActive: true });
  };
  let brand = await BrandModel.findOne({ name: /^hanuman tiles$/i });
  if (!brand) {
    brand = await BrandModel.create({ name: "Hanuman Tiles", slug: await uniqueSlug(BrandModel, "Hanuman Tiles"), code: await uniqueCode(BrandModel, "Hanuman Tiles"), createdBy: actor._id });
  }
  const photoExists = (url) => Boolean(url) && fs.existsSync(path.join(PUBLIC_DIR, url.replace(/^\//, "")));
  const seen = new Set();
  let created = 0;
  let skipped = 0;
  const hidden = [];
  const errors = [];

  for (const [section, items] of Object.entries(WEBSITE_CATALOG)) {
    for (const item of items) {
      const key = `${section}|${item.name}|${item.img}`;
      if (seen.has(key)) continue;
      seen.add(key);
      try {
        const importRef = `website:${section}:${item.name}:${item.img}`;
        if (await ProductModel.exists({ $or: [{ importRef }, { name: item.name, "images.url": item.img }] })) {
          skipped += 1;
          continue;
        }
        const productType = { tiles: "tile", marble: "stone", granite: "stone", sanitary: "sanitary" }[section];
        const category = section === "tiles"
          ? await findCategory([`${String(item.material || "").toLowerCase()}-tiles`, "floor-tiles", "tiles"], "tile")
          : section === "marble" ? await findCategory(["marble"], "stone")
            : section === "granite" ? await findCategory(["granite"], "stone")
              : await findCategory(["sanitary-ware", "wash-basins"], "sanitary");
        if (!category) throw new Error(`No ${productType} category exists`);
        const images = [item.img, item.hoverImg].filter(photoExists).map((url, i) => ({ url, isPrimary: i === 0 }));
        if (!images.length) hidden.push(item.name);
        const unit = section === "tiles" ? "box" : section === "sanitary" ? "piece" : "sqft";
        await ProductModel.create({
          name: item.name,
          sku: await generateSku(category, brand),
          category: category._id, productType: category.productType, brand: brand._id,
          images,
          units: { base: unit, sale: unit, purchase: unit },
          pricing: { retailPrice: item.price ?? null, mrp: item.price ?? null, priceUnit: unit, taxRate: 18 },
          ...(section === "tiles"
            ? { tileSpecs: { size: cleanSize(item.size), finish: item.finish === "Matte" ? "Matt" : item.finish || null, color: item.color || null } }
            : section === "sanitary" ? { sanitarySpecs: { dimensions: item.size || null } }
              : { stoneSpecs: { stoneType: section === "granite" ? "Granite" : "Marble" } }),
          specifications: section !== "tiles" && item.size ? [{ key: "Size", value: item.size }] : [],
          websiteRooms: item.area ? [ROOM_MAP[item.area] || item.area] : [],
          websiteApplication: item.wallFloor || null,
          showOnWebsite: images.length > 0, // products without a photo stay hidden until one is added
          status: "active",
          importRef,
          createdBy: actor._id, updatedBy: actor._id,
        });
        created += 1;
      } catch (error) {
        errors.push({ name: item.name, message: error.message });
      }
    }
  }
  await logAudit(request, {
    action: "product.import_website", module: "products",
    description: `Imported ${created} website product(s) into the ERP (${skipped} already there, ${hidden.length} hidden for missing photos)`,
    after: { created, skipped, hidden, errors: errors.length },
  });
  return ok(response, { created, skipped, hidden, errors },
    `${created} website product(s) imported${skipped ? `, ${skipped} were already there` : ""}${hidden.length ? `. ${hidden.length} have no photo and stay hidden until you add one.` : ""}`);
}
