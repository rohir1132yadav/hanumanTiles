import { Router } from "express";
import mongoose from "mongoose";
import TileModel from "../models/tile.model.js";
import ProductModel from "../erp/models/product.model.js";
import "../erp/models/category.model.js";
import "../erp/models/brand.model.js";
import { availableByProduct } from "../erp/services/stockService.js";
import { auth, isAdmin } from "../middleware/auth.js";
import { tileUpload } from "../middleware/upload.js";

const productRouter = Router();

// Uploaded files (/uploads/...) are served by this server, so they get its full address.
// Website photos (/images/...) live in the website's own public folder and stay relative.
const toAbsoluteUrl = (request, value) => {
  if (!value || /^https?:\/\//i.test(value)) return value || "";
  if (!value.startsWith("/uploads/")) return value;
  return `${request.protocol}://${request.get("host")}${value}`;
};

// Which website page a product appears on, from its ERP category.
function sectionOf(product) {
  const type = product.category?.productType || product.productType;
  const name = `${product.category?.name || ""} ${product.stoneSpecs?.stoneType || ""}`.toLowerCase();
  if (type === "tile") return "tiles";
  if (type === "stone") return name.includes("granite") ? "granite" : "marble";
  if (type === "sanitary") return "sanitary";
  return "accessories";
}

const prettySize = (size) => (/^\d+x\d+$/.test(size || "") ? `${size.replace("x", " x ")} mm` : size || "");

// ── GET /api/products?section=tiles|marble|granite|sanitary|accessories ── public website catalogue
// Everything marked "Show on website" in the ERP (Products → edit) appears here automatically.
productRouter.get("/", async (request, response) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return response.status(503).json({
        message: "Database is not connected. Please check MongoDB connection.",
        error: true,
        success: false,
      });
    }
    const section = ["tiles", "marble", "granite", "sanitary", "accessories"].includes(request.query.section) ? request.query.section : null;

    const tiles = section && section !== "tiles" ? [] : await TileModel.find({ isActive: true })
      .select("designName brand type size finish color imageUrl pricing.pricePerPiece stock.pieces")
      .sort({ createdAt: -1 })
      .lean();

    const products = tiles.map((tile) => ({
      _id: tile._id,
      section: "tiles",
      name: tile.designName,
      brand: tile.brand,
      type: tile.type,
      material: tile.type,
      size: tile.size,
      finish: tile.finish,
      color: tile.color,
      imageUrl: toAbsoluteUrl(request, tile.imageUrl),
      images: tile.imageUrl ? [toAbsoluteUrl(request, tile.imageUrl)] : [],
      pricePerPiece: tile?.pricing?.pricePerPiece ?? 0,
      price: tile?.pricing?.pricePerPiece ?? 0,
      priceUnit: "piece",
      availableQuantity: tile?.stock?.pieces ?? 0,
      rooms: [],
      application: "",
      source: "website",
    }));

    // Approved ERP products marked "show on website". A product imported
    // from an old tile is skipped while that tile is still active (shown above),
    // so nothing appears twice. Once its stock moves to the ERP, the tile is
    // switched off and the ERP product appears instead.
    const erpProducts = await ProductModel.find({
      status: "active",
      deletedAt: null,
      showOnWebsite: true,
      $or: [{ legacyTileId: null }, { legacyTileId: { $nin: tiles.map((t) => t._id) } }],
    })
      .populate("brand", "name")
      .populate("category", "name productType")
      .sort({ isFeatured: -1, updatedAt: -1 })
      .lean();

    const stock = await availableByProduct(erpProducts.map((p) => p._id));

    for (const product of erpProducts) {
      const productSection = sectionOf(product);
      if (section && productSection !== section) continue;
      // main photo first, then the others (the 2nd is used as the hover photo)
      const ordered = [...(product.images || [])].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary)).map((img) => toAbsoluteUrl(request, img.url));
      const size = product.tileSpecs?.size || product.sanitarySpecs?.dimensions
        || (product.stoneSpecs?.slabLengthMm && product.stoneSpecs?.slabWidthMm ? `${product.stoneSpecs.slabLengthMm}x${product.stoneSpecs.slabWidthMm}` : "")
        || product.specifications?.find((s) => /size/i.test(s.key))?.value || "";
      products.push({
        _id: product._id,
        section: productSection,
        name: product.name,
        sku: product.sku,
        brand: product.brand?.name || "",
        type: product.category?.name || "",
        material: (product.category?.name || "").replace(/ Tiles$/, ""),
        size: prettySize(size),
        finish: product.tileSpecs?.finish || product.stoneSpecs?.surfaceFinish || "",
        color: product.tileSpecs?.color || product.stoneSpecs?.color || product.sanitarySpecs?.color || "",
        imageUrl: ordered[0] || "",
        images: ordered,
        description: product.description || "",
        pricePerPiece: product.pricing?.retailPrice ?? 0,
        price: product.pricing?.retailPrice ?? 0,
        mrp: product.pricing?.mrp ?? null,
        priceUnit: product.pricing?.priceUnit || "box",
        availableQuantity: Math.max(0, stock[String(product._id)] || 0), // good stock minus reserved
        stockUnit: product.units?.base || "box",
        rooms: product.websiteRooms || [],
        application: product.websiteApplication || "",
        featured: Boolean(product.isFeatured),
        source: "erp",
      });
    }

    return response.json(products);
  } catch (error) {
    return response.status(500).json({
      message: error?.message || "Failed to fetch products",
      error: true,
      success: false,
    });
  }
});

productRouter.post("/", auth, isAdmin, tileUpload.single("image"), async (request, response) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return response.status(503).json({
        message: "Database is not connected. Please check MongoDB connection.",
        error: true,
        success: false,
      });
    }

    const {
      name,
      brand,
      type = "Ceramic",
      size = "600x600",
      finish,
      color,
      pricePerPiece,
      totalQuantity = 0,
    } = request.body;

    if (!name || !brand || !pricePerPiece) {
      return response.status(400).json({
        message: "Provide name, brand, and pricePerPiece",
        error: true,
        success: false,
      });
    }

    const tile = await TileModel.create({
      designName: name,
      brand,
      type,
      size,
      finish: finish || undefined,
      color: color || undefined,
      imageUrl: request.file ? `/uploads/tiles/${request.file.filename}` : undefined,
      pricing: {
        pricePerPiece: Number(pricePerPiece),
      },
      stock: {
        pieces: Number(totalQuantity) || 0,
      },
      isActive: true,
    });

    return response.status(201).json({
      message: "Tile added successfully",
      success: true,
      error: false,
      data: {
        _id: tile._id,
        imageUrl: toAbsoluteUrl(request, tile.imageUrl),
      },
    });
  } catch (error) {
    return response.status(500).json({
      message: error?.message || "Failed to add tile",
      error: true,
      success: false,
    });
  }
});

productRouter.put("/:id/stock", auth, isAdmin, async (request, response) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return response.status(503).json({
        message: "Database is not connected. Please check MongoDB connection.",
        error: true,
        success: false,
      });
    }

    const { id } = request.params;
    const { quantityChange } = request.body;
    const delta = Number(quantityChange);

    if (!Number.isFinite(delta) || delta === 0) {
      return response.status(400).json({
        message: "quantityChange must be a non-zero number",
        error: true,
        success: false,
      });
    }

    const tile = await TileModel.findById(id);
    if (!tile) {
      return response.status(404).json({
        message: "Tile not found",
        error: true,
        success: false,
      });
    }

    const currentPieces = Number(tile?.stock?.pieces || 0);
    const newPieces = Math.max(0, currentPieces + delta);
    tile.stock.pieces = newPieces;
    await tile.save();

    return response.json({
      message: "Stock updated successfully",
      success: true,
      error: false,
      data: {
        _id: tile._id,
        availableQuantity: newPieces,
      },
    });
  } catch (error) {
    return response.status(500).json({
      message: error?.message || "Failed to update stock",
      error: true,
      success: false,
    });
  }
});

productRouter.put("/:id/price", auth, isAdmin, async (request, response) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return response.status(503).json({
        message: "Database is not connected. Please check MongoDB connection.",
        error: true,
        success: false,
      });
    }

    const { id } = request.params;
    const { pricePerPiece } = request.body;
    const nextPrice = Number(pricePerPiece);

    if (!Number.isFinite(nextPrice) || nextPrice < 0) {
      return response.status(400).json({
        message: "pricePerPiece must be a valid non-negative number",
        error: true,
        success: false,
      });
    }

    const tile = await TileModel.findById(id);
    if (!tile) {
      return response.status(404).json({
        message: "Tile not found",
        error: true,
        success: false,
      });
    }

    tile.pricing = tile.pricing || {};
    tile.pricing.pricePerPiece = nextPrice;
    await tile.save();

    return response.json({
      message: "Price updated successfully",
      success: true,
      error: false,
      data: {
        _id: tile._id,
        pricePerPiece: tile.pricing.pricePerPiece,
      },
    });
  } catch (error) {
    return response.status(500).json({
      message: error?.message || "Failed to update price",
      error: true,
      success: false,
    });
  }
});

export default productRouter;
