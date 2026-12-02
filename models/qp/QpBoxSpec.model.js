const mongoose = require("mongoose");

// A saved box specification. It stores the inputs AND the calculation result
// as it was on the day, so a later change to settings never rewrites it.
const layerSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ["liner", "medium"], required: true },
    gsm: { type: Number, required: true },
    flute: { type: String },
    paperGrade: { type: mongoose.Schema.Types.ObjectId, ref: "QpPaperGrade" },
  },
  { _id: false }
);

const schema = new mongoose.Schema(
  {
    code: { type: String, unique: true },
    name: { type: String, required: true, trim: true },
    party: { type: mongoose.Schema.Types.ObjectId, ref: "Party" },
    style: { type: String, default: "RSC" },
    lengthMm: { type: Number, required: true },
    widthMm: { type: Number, required: true },
    heightMm: { type: Number, required: true },
    layers: { type: [layerSchema], required: true },
    printColours: { type: Number, min: 0, max: 8, default: 0 },
    dieNumber: { type: String, default: "" },
    notes: { type: String, default: "" },
    calcSnapshot: { type: mongoose.Schema.Types.Mixed },
    settingsSnapshot: { type: mongoose.Schema.Types.Mixed },
    active: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "Staff" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("QpBoxSpec", schema);
