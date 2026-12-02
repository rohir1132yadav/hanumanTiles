import mongoose from "mongoose";

// One document per running number, e.g. { _id: "approval-2026", seq: 41 }.
// $inc is atomic, so two requests at the same moment never get the same number.
const counterSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    seq: { type: Number, default: 0 },
  },
  { versionKey: false }
);

const CounterModel = mongoose.model("Counter", counterSchema);

export default CounterModel;
