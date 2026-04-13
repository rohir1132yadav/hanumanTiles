import mongoose from "mongoose";

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, "Provide name"],
    trim: true
  },

  email: {
    type: String,
    required: [true, "Provide email"],
    unique: true,
    lowercase: true
  },

  password: {
    type: String,
    required: [true, "Provide password"]
  },

  mobile: {
    type: String,
    default: null
  },

  role: {
    type: String,
    enum: ["ADMIN", "STAFF", "PENDING"],
    default: "STAFF"
  },

  status: {
    type: String,
    enum: ["Active", "Inactive"],
    default: "Active"
  },

  avatar: {
    type: String,
    default: ""
  },

  lastLogin: {
    type: Date,
    default: null
  }

}, {
  timestamps: true
});

const UserModel = mongoose.model("User", userSchema);

export default UserModel;
