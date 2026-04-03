import mongoose from "mongoose";

const purchaseSchema = new mongoose.Schema({
  tile: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Tile",
    required: true,
    index: true
  },

  supplier: {
    type: String,
    required: true
  },

  quantity: {
    pieces: Number,
    boxes: Number
  },

  pricing: {
    purchasePrice: {
      type: Number,
      required: true
    },
    totalCost: {
      type: Number,
      required: true
    }
  },

  invoiceNumber: String,

  date: {
    type: Date,
    default: Date.now
  }

}, { timestamps: true });

export default mongoose.model("Purchase", purchaseSchema);