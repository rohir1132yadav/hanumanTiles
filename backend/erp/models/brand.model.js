import mongoose from "mongoose";

const brandSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Provide brand name"], trim: true, unique: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    manufacturer: { type: String, default: "", trim: true },
    countryOfOrigin: { type: String, default: "India", trim: true },
    website: { type: String, default: "", trim: true },
    description: { type: String, default: "", trim: true },
    logoUrl: { type: String, default: "" },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

const BrandModel = mongoose.model("Brand", brandSchema);

export default BrandModel;
