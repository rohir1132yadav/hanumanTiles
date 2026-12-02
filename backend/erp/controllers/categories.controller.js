import mongoose from "mongoose";
import CategoryModel from "../models/category.model.js";
import ProductModel from "../models/product.model.js";
import { HttpError, ok } from "../utils/http.js";
import { logAudit, diffFields } from "../utils/audit.js";
import { uniqueCode, uniqueSlug, isValidCode } from "../utils/codes.js";

const PRODUCT_TYPES = ["tile", "stone", "sanitary", "general"];

async function findCategory(id) {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new HttpError(400, "Invalid category id");
  const category = await CategoryModel.findById(id);
  if (!category) throw new HttpError(404, "Category not found");
  return category;
}

// Categories are two levels deep: a parent must itself be top-level.
async function resolveParent(parentId, selfId = null) {
  if (!parentId) return null;
  if (selfId && String(parentId) === String(selfId)) throw new HttpError(400, "A category cannot be its own parent");
  const parent = await CategoryModel.findById(parentId);
  if (!parent) throw new HttpError(400, "Parent category not found");
  if (parent.parent) throw new HttpError(400, "Choose a main category as the parent (only two levels are allowed)");
  return parent;
}

// ── GET /api/erp/categories ──
export async function listCategories(request, response) {
  const filter = request.query.includeInactive === "1" ? {} : { isActive: true };

  const [categories, counts] = await Promise.all([
    CategoryModel.find(filter).sort({ sortOrder: 1, name: 1 }).lean(),
    ProductModel.aggregate([{ $match: { deletedAt: null } }, { $group: { _id: "$category", count: { $sum: 1 } } }]),
  ]);

  const countMap = new Map(counts.map((c) => [String(c._id), c.count]));
  const nameMap = new Map(categories.map((c) => [String(c._id), c.name]));

  return ok(response, categories.map((c) => ({
    ...c,
    parentName: c.parent ? nameMap.get(String(c.parent)) || "" : "",
    productCount: countMap.get(String(c._id)) || 0,
  })));
}

// ── POST /api/erp/categories ──
export async function createCategory(request, response) {
  const { name, parent, productType, code, description = "", sortOrder = 0 } = request.body || {};
  if (!String(name || "").trim()) throw new HttpError(400, "Provide category name");

  const parentDoc = await resolveParent(parent);
  const type = productType || parentDoc?.productType || "general";
  if (!PRODUCT_TYPES.includes(type)) throw new HttpError(400, "Invalid product type");

  if (code && !isValidCode(String(code).toUpperCase())) throw new HttpError(400, "Code must be 2-6 letters or numbers");
  if (code && (await CategoryModel.exists({ code: String(code).toUpperCase() }))) throw new HttpError(409, "This code is already used");

  const category = await CategoryModel.create({
    name: String(name).trim(),
    slug: await uniqueSlug(CategoryModel, name),
    code: code ? String(code).toUpperCase() : await uniqueCode(CategoryModel, name),
    parent: parentDoc?._id || null,
    productType: type,
    description: String(description).trim(),
    sortOrder: Number(sortOrder) || 0,
    createdBy: request.erpUser._id,
  });

  await logAudit(request, {
    action: "category.create", module: "categories", entityType: "Category", entityId: category._id,
    description: `Created category ${category.name} (${category.code})`,
    after: { name: category.name, code: category.code, parent: parentDoc?.name || null, productType: category.productType },
  });

  return ok(response, category, "Category created", 201);
}

// ── PATCH /api/erp/categories/:id ──
export async function updateCategory(request, response) {
  const category = await findCategory(request.params.id);
  const before = category.toObject();
  const { name, parent, productType, description, sortOrder, isActive } = request.body || {};

  if (name !== undefined) {
    if (!String(name).trim()) throw new HttpError(400, "Name cannot be empty");
    category.name = String(name).trim();
    category.slug = await uniqueSlug(CategoryModel, name, category._id);
  }
  if (description !== undefined) category.description = String(description).trim();
  if (sortOrder !== undefined) category.sortOrder = Number(sortOrder) || 0;

  if (parent !== undefined) {
    const hasChildren = await CategoryModel.exists({ parent: category._id });
    if (parent && hasChildren) throw new HttpError(400, "This category has sub-categories, so it must stay a main category");
    const parentDoc = await resolveParent(parent, category._id);
    category.parent = parentDoc?._id || null;
  }

  let typeChanged = false;
  if (productType !== undefined && productType !== category.productType) {
    if (!PRODUCT_TYPES.includes(productType)) throw new HttpError(400, "Invalid product type");
    category.productType = productType;
    typeChanged = true;
  }

  if (isActive !== undefined && Boolean(isActive) !== category.isActive) {
    if (!isActive) await assertCanDeactivate(category);
    category.isActive = Boolean(isActive);
  }

  await category.save();

  // Products copy their category's type, so keep them in step.
  if (typeChanged) await ProductModel.updateMany({ category: category._id }, { productType: category.productType });

  const { before: oldValues, after: newValues, changed } = diffFields(
    before, category.toObject(), ["name", "parent", "productType", "description", "sortOrder", "isActive"]
  );
  if (changed) {
    await logAudit(request, {
      action: "category.update", module: "categories", entityType: "Category", entityId: category._id,
      description: `Updated category ${category.name}`, before: oldValues, after: newValues,
    });
  }

  return ok(response, category, "Category updated");
}

async function assertCanDeactivate(category) {
  const [products, children] = await Promise.all([
    ProductModel.countDocuments({ category: category._id, deletedAt: null }),
    CategoryModel.countDocuments({ parent: category._id, isActive: true }),
  ]);
  if (products) throw new HttpError(400, `${products} product(s) use this category. Move them first.`);
  if (children) throw new HttpError(400, "Deactivate its sub-categories first");
}

// ── DELETE /api/erp/categories/:id ── (deactivates; records are never erased)
export async function deactivateCategory(request, response) {
  const category = await findCategory(request.params.id);
  await assertCanDeactivate(category);
  category.isActive = false;
  await category.save();

  await logAudit(request, {
    action: "category.deactivate", module: "categories", entityType: "Category", entityId: category._id,
    description: `Deactivated category ${category.name}`,
  });

  return ok(response, null, "Category deactivated");
}
