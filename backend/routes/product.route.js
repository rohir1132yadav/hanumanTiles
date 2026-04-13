import { Router } from "express";
import mongoose from "mongoose";
import TileModel from "../models/tile.model.js";
import { auth, isAdmin } from "../middleware/auth.js";

const productRouter = Router();

productRouter.get("/", async (request, response) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return response.status(503).json({
        message: "Database is not connected. Please check MongoDB connection.",
        error: true,
        success: false,
      });
    }

    const tiles = await TileModel.find({ isActive: true })
      .select("designName brand type size pricing.pricePerPiece stock.pieces")
      .sort({ createdAt: -1 })
      .lean();

    const products = tiles.map((tile) => ({
      _id: tile._id,
      name: tile.designName,
      brand: tile.brand,
      type: tile.type,
      size: tile.size,
      pricePerPiece: tile?.pricing?.pricePerPiece ?? 0,
      availableQuantity: tile?.stock?.pieces ?? 0,
    }));

    return response.json(products);
  } catch (error) {
    return response.status(500).json({
      message: error?.message || "Failed to fetch products",
      error: true,
      success: false,
    });
  }
});

productRouter.post("/", auth, isAdmin, async (request, response) => {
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
