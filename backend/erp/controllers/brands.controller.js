import mongoose from "mongoose";
import BrandModel from "../models/brand.model.js";
import ProductModel from "../models/product.model.js";
import { HttpError, ok } from "../utils/http.js";
import { logAudit, diffFields } from "../utils/audit.js";
import { getPagination, paginated, escapeRegex, getSort } from "../utils/pagination.js";
import { uniqueCode, uniqueSlug, isValidCode } from "../utils/codes.js";

const TEXT_FIELDS = ["manufacturer", "countryOfOrigin", "website", "description", "logoUrl"];

async function findBrand(id) {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new HttpError(400, "Invalid brand id");
  const brand = await BrandModel.findById(id);
  if (!brand) throw new HttpError(404, "Brand not found");
  return brand;
}

// ── GET /api/erp/brands ──
export async function listBrands(request, response) {
  const { page, limit, skip } = getPagination(request.query, 25);
  const sort = getSort(request.query, ["name", "createdAt"], "name");
  if (!request.query.sort) sort.name = 1;

  const filter = {};
  if (request.query.status === "active") filter.isActive = true;
  if (request.query.status === "inactive") filter.isActive = false;
  if (request.query.search) {
    const regex = new RegExp(escapeRegex(request.query.search), "i");
    filter.$or = [{ name: regex }, { code: regex }, { manufacturer: regex }];
  }

  const [brands, total] = await Promise.all([
    BrandModel.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    BrandModel.countDocuments(filter),
  ]);

  const counts = await ProductModel.aggregate([
    { $match: { brand: { $in: brands.map((b) => b._id) }, deletedAt: null } },
    { $group: { _id: "$brand", count: { $sum: 1 } } },
  ]);
  const countMap = new Map(counts.map((c) => [String(c._id), c.count]));

  return ok(response, paginated(brands.map((b) => ({ ...b, productCount: countMap.get(String(b._id)) || 0 })), total, page, limit));
}

// ── POST /api/erp/brands ──
export async function createBrand(request, response) {
  const body = request.body || {};
  const name = String(body.name || "").trim();
  if (!name) throw new HttpError(400, "Provide brand name");
  if (await BrandModel.exists({ name: new RegExp(`^${escapeRegex(name)}$`, "i") })) {
    throw new HttpError(409, "A brand with this name already exists");
  }

  const code = body.code ? String(body.code).toUpperCase() : null;
  if (code && !isValidCode(code)) throw new HttpError(400, "Code must be 2-6 letters or numbers");
  if (code && (await BrandModel.exists({ code }))) throw new HttpError(409, "This code is already used");

  const data = { name, createdBy: request.erpUser._id };
  TEXT_FIELDS.forEach((f) => {
    if (body[f] !== undefined) data[f] = String(body[f] || "").trim();
  });
  data.slug = await uniqueSlug(BrandModel, name);
  data.code = code || (await uniqueCode(BrandModel, name));

  const brand = await BrandModel.create(data);

  await logAudit(request, {
    action: "brand.create", module: "brands", entityType: "Brand", entityId: brand._id,
    description: `Created brand ${brand.name} (${brand.code})`, after: { name: brand.name, code: brand.code },
  });

  return ok(response, brand, "Brand created", 201);
}

// ── PATCH /api/erp/brands/:id ──
export async function updateBrand(request, response) {
  const brand = await findBrand(request.params.id);
  const before = brand.toObject();
  const body = request.body || {};

  if (body.name !== undefined) {
    const name = String(body.name).trim();
    if (!name) throw new HttpError(400, "Name cannot be empty");
    const clash = await BrandModel.exists({ _id: { $ne: brand._id }, name: new RegExp(`^${escapeRegex(name)}$`, "i") });
    if (clash) throw new HttpError(409, "A brand with this name already exists");
    brand.name = name;
    brand.slug = await uniqueSlug(BrandModel, name, brand._id);
  }
  TEXT_FIELDS.forEach((f) => {
    if (body[f] !== undefined) brand[f] = String(body[f] || "").trim();
  });

  if (body.isActive !== undefined && Boolean(body.isActive) !== brand.isActive) {
    if (!body.isActive) await assertCanDeactivate(brand);
    brand.isActive = Boolean(body.isActive);
  }

  await brand.save();

  const { before: oldValues, after: newValues, changed } = diffFields(before, brand.toObject(), ["name", ...TEXT_FIELDS, "isActive"]);
  if (changed) {
    await logAudit(request, {
      action: "brand.update", module: "brands", entityType: "Brand", entityId: brand._id,
      description: `Updated brand ${brand.name}`, before: oldValues, after: newValues,
    });
  }

  return ok(response, brand, "Brand updated");
}

async function assertCanDeactivate(brand) {
  const products = await ProductModel.countDocuments({ brand: brand._id, deletedAt: null });
  if (products) throw new HttpError(400, `${products} product(s) use this brand. Move or delete them first.`);
}

// ── DELETE /api/erp/brands/:id ── (deactivates)
export async function deactivateBrand(request, response) {
  const brand = await findBrand(request.params.id);
  await assertCanDeactivate(brand);
  brand.isActive = false;
  await brand.save();

  await logAudit(request, {
    action: "brand.deactivate", module: "brands", entityType: "Brand", entityId: brand._id,
    description: `Deactivated brand ${brand.name}`,
  });

  return ok(response, null, "Brand deactivated");
}
