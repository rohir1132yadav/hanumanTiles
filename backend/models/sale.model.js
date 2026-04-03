import mongoose from "mongoose";

const saleSchema = new mongoose.Schema({
  tile: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Tile",
    required: true,
    index: true
  },

  quantity: {
    pieces: {
      type: Number,
      required: true,
      min: 1
    },
    boxes: Number
  },

  pricing: {
    pricePerPiece: Number,
    discount: {
      type: Number,
      default: 0
    },
    tax: {
      type: Number,
      default: 0
    },
    totalAmount: {
      type: Number,
      required: true
    }
  },

  customer: {
    name: String,
    mobile: String
  },

  payment: {
    method: {
      type: String,
      enum: ["Cash", "UPI", "Card"],
      required: true
    },
    status: {
      type: String,
      enum: ["Pending", "Paid"],
      default: "Paid"
    }
  },

  invoiceNumber: {
    type: String,
    unique: true
  }

}, { timestamps: true });

export default mongoose.model("Sale", saleSchema);