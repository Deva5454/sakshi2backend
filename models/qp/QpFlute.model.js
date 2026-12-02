const mongoose = require("mongoose");

const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, uppercase: true, trim: true },
    heightMm: { type: Number, required: true, min: 0.1 },
    flutesPerM: { type: Number, min: 1 },
    takeUp: { type: Number, required: true, min: 1, max: 3 },
    scoreAllowance: {
      length: { type: Number, required: true, min: 0 },
      width: { type: Number, required: true, min: 0 },
      depth: { type: Number, required: true, min: 0 },
    },
    allowanceEstimated: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model("QpFlute", schema);
