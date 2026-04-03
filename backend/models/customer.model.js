import mongoose from "mongoose";

const customerSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true
  },

  mobile: {
    type: String,
    required: true,
    unique: true
  },

  address: String,

  totalPurchase: {
    type: Number,
    default: 0
  },

  isActive: {
    type: Boolean,
    default: true
  }

}, { timestamps: true });

export default mongoose.model("Customer", customerSchema);