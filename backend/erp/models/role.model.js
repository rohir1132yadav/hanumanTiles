import mongoose from "mongoose";

const roleSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, "Provide role name"],
    trim: true,
    unique: true
  },

  // URL-safe identifier, e.g. "store-manager"
  slug: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true
  },

  description: {
    type: String,
    default: "",
    trim: true
  },

  // List of "module.action" strings from erp/permissions.js
  permissions: [{
    type: String
  }],

  // System roles are created automatically and cannot be deleted.
  isSystem: {
    type: Boolean,
    default: false
  },

  isActive: {
    type: Boolean,
    default: true
  },

  // Which ROLE_UPGRADES have been applied to this built-in role
  seedVersion: {
    type: Number,
    default: 1
  },

  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null
  }
}, { timestamps: true });

const RoleModel = mongoose.model("Role", roleSchema);

export default RoleModel;
