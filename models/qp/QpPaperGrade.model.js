const mongoose = require("mongoose");

// A paper the factory buys: one mill's liner or fluting medium.
const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true }, // e.g. "Kraft liner 150 gsm 18 BF"
    mill: { type: String, trim: true, default: "" },
    kind: { type: String, enum: ["liner", "medium"], required: true },
    gsm: { type: Number, required: true, min: 40, max: 700 },
    bf: { type: Number, min: 0 }, // bursting factor
    ratePerKg: { type: Number, min: 0, default: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

schema.index({ name: 1, mill: 1 }, { unique: true });

module.exports = mongoose.model("QpPaperGrade", schema);
