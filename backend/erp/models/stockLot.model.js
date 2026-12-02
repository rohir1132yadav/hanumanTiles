import mongoose from "mongoose";

const ObjectId = mongoose.Schema.Types.ObjectId;

/**
 * One "lot" = one pile of identical stock:
 *   product × warehouse × batch × shade × calibration × lot/bundle/slab no. × rack location × condition
 *
 * Different shades or batches are ALWAYS different lots, so they can never
 * be mixed by accident. Sales and transfers must pick the exact lot.
 *
 * Quantities are in the product's stock unit (product.units.base).
 */
const stockLotSchema = new mongoose.Schema(
  {
    product: { type: ObjectId, ref: "Product", required: true, index: true },
    warehouse: { type: ObjectId, ref: "Warehouse", required: true, index: true },
    branch: { type: ObjectId, ref: "Branch", required: true, index: true },

    // Identity (tiles: batch/shade/calibration; stone: lot/bundle/slab)
    batchNumber: { type: String, default: "" },
    shadeNumber: { type: String, default: "" },
    calibration: { type: String, default: "" },
    lotNumber: { type: String, default: "" },
    bundleNumber: { type: String, default: "" },
    slabNumber: { type: String, default: "" },
    location: { type: String, default: "" }, // rack/bin code
    condition: { type: String, enum: ["good", "damaged", "returned"], default: "good" },

    // Unique text built from all identity fields (see stockService.lotKey)
    lotKey: { type: String, required: true, unique: true },

    // Extra details (not part of identity)
    manufacturingDate: { type: Date, default: null },
    slabLengthMm: { type: Number, default: null },
    slabWidthMm: { type: Number, default: null },
    thicknessMm: { type: Number, default: null },
    photos: { type: [String], default: [] },

    quantity: { type: Number, default: 0 }, // on hand
    reserved: { type: Number, default: 0 }, // promised to a transfer/order, not yet gone
    unitCost: { type: Number, default: 0 }, // weighted average cost per stock unit

    lastMovementAt: { type: Date, default: null },
  },
  { timestamps: true }
);

stockLotSchema.index({ product: 1, warehouse: 1, condition: 1 });

const StockLotModel = mongoose.model("StockLot", stockLotSchema);

export default StockLotModel;
