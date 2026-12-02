import mongoose from "mongoose";

const categorySchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Provide category name"], trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },

    // Short code used in SKUs, e.g. "VIT" -> VIT-KAJ-00012
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },

    // Parent category (null = top level). Example: Tiles > Vitrified Tiles
    parent: { type: mongoose.Schema.Types.ObjectId, ref: "Category", default: null },

    // Decides which specification fields the product form shows
    productType: {
      type: String,
      enum: ["tile", "stone", "sanitary", "general"],
      default: "general",
    },

    description: { type: String, default: "", trim: true },
    sortOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

const CategoryModel = mongoose.model("Category", categorySchema);

export default CategoryModel;
