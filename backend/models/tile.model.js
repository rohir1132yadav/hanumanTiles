import mongoose from "mongoose";

const tileSchema = new mongoose.Schema({
  brand: {
    type: String,
    required: true,
    trim: true,
    index: true
  },

  designName: {
    type: String,
    required: true,
    trim: true
  },

  type: {
    type: String,
    enum: ["Vitrified", "Ceramic", "Porcelain"],
    required: true,
    index: true
  },

  size: {
    type: String,
    required: true
  },

  finish: {
    type: String,
    enum: ["Glossy", "Matte", "Rustic"]
  },

  grade: {
    type: String,
    enum: ["A", "B", "Premium"]
  },

  thickness: String,
  color: String,
  pattern: String,
  imageUrl: String,

  pricing: {
    pricePerPiece: {
      type: Number,
      required: true,
      min: 0
    },
    pricePerBox: Number,
    piecesPerBox: Number
  },

  stock: {
    pieces: {
      type: Number,
      default: 0,
      min: 0
    },
    boxes: {
      type: Number,
      default: 0
    },
    minAlert: {
      type: Number,
      default: 50
    }
  },

  location: {
    godown: String,
    rack: String,
    floor: String
  },

  supplier: {
    type: String,
    trim: true
  },

  isActive: {
    type: Boolean,
    default: true
  }

}, { timestamps: true });

// Index for fast search
tileSchema.index({ brand: 1, designName: 1 });

export default mongoose.model("Tile", tileSchema);
