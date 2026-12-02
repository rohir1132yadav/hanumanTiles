import mongoose from "mongoose";

const ObjectId = mongoose.Schema.Types.ObjectId;

// A rack/bin position inside a warehouse, e.g. code "A-02-3" (rack A-02, bin 3)
const locationSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, trim: true, uppercase: true },
    rack: { type: String, default: "", trim: true },
    bin: { type: String, default: "", trim: true },
    description: { type: String, default: "", trim: true },
    isActive: { type: Boolean, default: true },
  },
  { _id: false }
);

const warehouseSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Provide warehouse name"], trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    branch: { type: ObjectId, ref: "Branch", required: [true, "Choose a branch"], index: true },
    type: { type: String, enum: ["warehouse", "godown", "showroom", "yard"], default: "warehouse" },
    address: { type: String, default: "", trim: true },
    manager: { type: ObjectId, ref: "User", default: null },
    locations: { type: [locationSchema], default: [] },

    // Stock may never go below zero unless this is switched on
    allowNegativeStock: { type: Boolean, default: false },

    status: {
      type: String,
      enum: ["pending_approval", "changes_requested", "active", "inactive", "rejected", "cancelled"],
      default: "active",
      index: true,
    },
    approval: { type: ObjectId, ref: "ApprovalRequest", default: null },
    createdBy: { type: ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

const WarehouseModel = mongoose.model("Warehouse", warehouseSchema);

export default WarehouseModel;
