const mongoose = require("mongoose");

const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    type: {
      type: String,
      required: true,
      enum: ["corrugator", "flexo-printer-slotter", "die-cutter", "folder-gluer", "stitcher", "pasting", "slitter-scorer", "other"],
    },
    maxWidthMm: { type: Number, min: 0 },
    maxLengthMm: { type: Number, min: 0 },
    speedPerHour: { type: Number, min: 0 },
    notes: { type: String, default: "" },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model("QpMachine", schema);
