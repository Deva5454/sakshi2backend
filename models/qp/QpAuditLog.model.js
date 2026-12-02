const mongoose = require("mongoose");

// Append-only record of who changed what. The API exposes no update or
// delete for it.
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "Staff" },
    role: { type: String },
    action: { type: String, required: true }, // e.g. "create", "update"
    entity: { type: String, required: true }, // e.g. "QpFlute"
    entityId: { type: String },
    before: { type: mongoose.Schema.Types.Mixed },
    after: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

module.exports = mongoose.model("QpAuditLog", schema);
