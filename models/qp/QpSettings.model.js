const mongoose = require("mongoose");

// One document (key "default") holding the factory-wide constants the
// calculation engine uses. Changing it is audited.
const schema = new mongoose.Schema(
  {
    key: { type: String, default: "default", unique: true },
    jointMm: { type: Number, default: 35 },
    wastagePct: { type: Number, default: 6 },
    adhesiveCostPct: { type: Number, default: 5 },
    overheadPct: { type: Number, default: 10 },
    marginPct: { type: Number, default: 15 },
    edgeTrimMm: { type: Number, default: 20 },
    reelWidthsMm: { type: [Number], default: [] },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "Staff" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("QpSettings", schema);
