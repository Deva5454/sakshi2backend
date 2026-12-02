// Quality Packaging controller: calculator, masters, box specs, audit log.
// All routes are guarded by requirePerm() in routes/qp.routes.js.

const mongoose = require("mongoose");
const { calculateBox, resolveSettings, CalcError, DEFAULT_FLUTES, DEFAULT_SETTINGS } = require("../../qp/calc");
const { can } = require("../../middleware/qpPermissions");
const QpSettings = require("../../models/qp/QpSettings.model");
const QpFlute = require("../../models/qp/QpFlute.model");
const QpPaperGrade = require("../../models/qp/QpPaperGrade.model");
const QpMachine = require("../../models/qp/QpMachine.model");
const QpBoxSpec = require("../../models/qp/QpBoxSpec.model");
const QpAuditLog = require("../../models/qp/QpAuditLog.model");

// ------------------------------------------------------------------ helpers
// Maps known errors to 400 and hides everything else behind a generic 500.
const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err instanceof CalcError) {
      return res.status(400).json({ success: false, message: err.message, code: err.code, field: err.field });
    }
    if (err instanceof mongoose.Error.ValidationError || err instanceof mongoose.Error.CastError) {
      return res.status(400).json({ success: false, message: err.message });
    }
    if (err && err.code === 11000) {
      return res.status(409).json({ success: false, message: "A record with the same unique value already exists" });
    }
    console.error("[qp]", err);
    return res.status(500).json({ success: false, message: "Something went wrong" });
  }
};

// Never lets an audit failure break the actual change.
async function audit(req, action, entity, entityId, before, after) {
  try {
    await QpAuditLog.create({
      user: req.user && req.user.id,
      role: req.user && req.user.role,
      action,
      entity,
      entityId: entityId ? String(entityId) : undefined,
      before: before ? JSON.parse(JSON.stringify(before)) : undefined,
      after: after ? JSON.parse(JSON.stringify(after)) : undefined,
    });
  } catch (e) {
    console.error("[qp] audit write failed", e.message);
  }
}

async function loadSettings() {
  let doc = await QpSettings.findOne({ key: "default" });
  if (!doc) doc = await QpSettings.create({ key: "default", ...DEFAULT_SETTINGS });
  return doc;
}

async function loadFlutes() {
  let flutes = await QpFlute.find({ active: true }).lean();
  if (flutes.length === 0) {
    await QpFlute.insertMany(Object.values(DEFAULT_FLUTES));
    flutes = await QpFlute.find({ active: true }).lean();
  }
  return Object.fromEntries(flutes.map((f) => [f.name, f]));
}

function settingsForEngine(doc) {
  const { jointMm, wastagePct, adhesiveCostPct, overheadPct, marginPct, edgeTrimMm, reelWidthsMm } = doc.toObject ? doc.toObject() : doc;
  return { jointMm, wastagePct, adhesiveCostPct, overheadPct, marginPct, edgeTrimMm, reelWidthsMm };
}

// A layer may name a paper grade; the server then fills its gsm and rate, so a
// user who may not see rates (sales) can still get a price. A rate typed in by
// the client is honoured only for roles allowed to see costs.
async function prepareLayers(layers, role) {
  if (!Array.isArray(layers)) return layers;
  const allowRate = can(role, "qp.cost.view");
  const out = [];
  for (const raw of layers) {
    const layer = { ...raw };
    if (layer.paperGrade) {
      const grade = await QpPaperGrade.findById(layer.paperGrade).lean();
      if (!grade || !grade.active) {
        throw new CalcError("UNKNOWN_PAPER", "Paper grade not found or inactive", "layers.paperGrade");
      }
      layer.gsm = grade.gsm;
      layer.rate = grade.ratePerKg;
    } else if (!allowRate) {
      delete layer.rate;
    }
    out.push(layer);
  }
  return out;
}

// What this role may see of a cost block.
function shapeCost(result, role) {
  if (!result.cost) return result;
  if (can(role, "qp.cost.view")) return result;
  if (can(role, "qp.price.view")) {
    const { pricePerBox, pricePerKgBoard, pricePerSheet } = result.cost;
    return { ...result, cost: { pricePerBox, pricePerKgBoard, pricePerSheet }, totals: result.totals ? { ...result.totals, paperCost: null } : null };
  }
  return { ...result, cost: null, totals: result.totals ? { ...result.totals, paperCost: null, orderValue: null } : null };
}

async function runCalc(body, role) {
  const [settingsDoc, flutes, layers] = await Promise.all([loadSettings(), loadFlutes(), prepareLayers(body.layers, role)]);
  const input = { ...body, layers };
  // Conversion costs and margin are cost data; only cost-viewing roles may supply them.
  if (!can(role, "qp.cost.view")) delete input.conversion;
  const settings = settingsForEngine(settingsDoc);
  const result = calculateBox(input, { settings, flutes });
  return { result, settings };
}

// ------------------------------------------------------------------- calc
exports.calcBox = handle(async (req, res) => {
  const { result } = await runCalc(req.body || {}, req.user.role);
  res.json({ success: true, data: shapeCost(result, req.user.role) });
});

// --------------------------------------------------------------- settings
exports.getSettings = handle(async (req, res) => {
  res.json({ success: true, data: await loadSettings() });
});

exports.updateSettings = handle(async (req, res) => {
  const doc = await loadSettings();
  const before = doc.toObject();
  const merged = resolveSettings({ ...settingsForEngine(doc), ...(req.body || {}) }); // validates ranges
  Object.assign(doc, merged, { updatedBy: req.user.id });
  await doc.save();
  await audit(req, "update", "QpSettings", doc._id, before, doc.toObject());
  res.json({ success: true, data: doc });
});

// ---------------------------------------------------- simple master CRUD
function crud(Model, entity, { hideForNonCost = [] } = {}) {
  const strip = (doc, role) => {
    if (can(role, "qp.cost.view")) return doc;
    const o = doc.toObject ? doc.toObject() : { ...doc };
    hideForNonCost.forEach((f) => delete o[f]);
    return o;
  };
  return {
    list: handle(async (req, res) => {
      const filter = req.query.all === "true" ? {} : { active: true };
      const rows = await Model.find(filter).sort({ createdAt: 1 });
      res.json({ success: true, data: rows.map((r) => strip(r, req.user.role)) });
    }),
    create: handle(async (req, res) => {
      const doc = await Model.create(req.body || {});
      await audit(req, "create", entity, doc._id, null, doc.toObject());
      res.status(201).json({ success: true, data: doc });
    }),
    update: handle(async (req, res) => {
      const doc = await Model.findById(req.params.id);
      if (!doc) return res.status(404).json({ success: false, message: "Not found" });
      const before = doc.toObject();
      doc.set(req.body || {});
      await doc.save();
      await audit(req, "update", entity, doc._id, before, doc.toObject());
      res.json({ success: true, data: doc });
    }),
  };
}

exports.flutes = crud(QpFlute, "QpFlute");
exports.paperGrades = crud(QpPaperGrade, "QpPaperGrade", { hideForNonCost: ["ratePerKg"] });
exports.machines = crud(QpMachine, "QpMachine");

// Flute table lists defaults on first use.
exports.flutes.list = handle(async (req, res) => {
  await loadFlutes();
  const rows = await QpFlute.find(req.query.all === "true" ? {} : { active: true }).sort({ name: 1 });
  res.json({ success: true, data: rows });
});

// -------------------------------------------------------------- box specs
async function nextSpecCode() {
  const last = await QpBoxSpec.findOne({}, { code: 1 }).sort({ createdAt: -1 }).lean();
  const n = last && last.code ? parseInt(last.code.replace(/\D/g, ""), 10) + 1 : 1;
  return `QPB-${String(n).padStart(4, "0")}`;
}

exports.createSpec = handle(async (req, res) => {
  const body = req.body || {};
  if (!body.name || !String(body.name).trim()) {
    return res.status(400).json({ success: false, message: "name is required", field: "name" });
  }
  const { result, settings } = await runCalc(body, req.user.role);
  let spec;
  // The code is derived from the newest record; retry if two saves race.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      spec = await QpBoxSpec.create({
        code: await nextSpecCode(),
        name: String(body.name).trim(),
        party: body.party || undefined,
        style: result.style,
        lengthMm: result.inputs.lengthMm,
        widthMm: result.inputs.widthMm,
        heightMm: result.inputs.heightMm,
        layers: (await prepareLayers(body.layers, req.user.role)).map((l) => ({ type: l.type, gsm: l.gsm, flute: l.flute, paperGrade: l.paperGrade })),
        printColours: body.printColours,
        dieNumber: body.dieNumber,
        notes: body.notes,
        calcSnapshot: result,
        settingsSnapshot: settings,
        createdBy: req.user.id,
      });
      break;
    } catch (e) {
      if (!(e && e.code === 11000) || attempt === 2) throw e;
    }
  }
  await audit(req, "create", "QpBoxSpec", spec._id, null, { code: spec.code, name: spec.name });
  res.status(201).json({ success: true, data: spec });
});

exports.listSpecs = handle(async (req, res) => {
  const rows = await QpBoxSpec.find(req.query.all === "true" ? {} : { active: true }).sort({ createdAt: -1 }).limit(200).populate("party", "partyName name");
  res.json({ success: true, data: rows.map((r) => ({ ...r.toObject(), calcSnapshot: shapeCost(r.calcSnapshot || {}, req.user.role) })) });
});

exports.getSpec = handle(async (req, res) => {
  const row = await QpBoxSpec.findById(req.params.id).populate("party", "partyName name");
  if (!row) return res.status(404).json({ success: false, message: "Not found" });
  const o = row.toObject();
  o.calcSnapshot = shapeCost(o.calcSnapshot || {}, req.user.role);
  res.json({ success: true, data: o });
});

// -------------------------------------------------------------- audit log
exports.listAudit = handle(async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit, 10) || 100, 500);
  const filter = {};
  if (req.query.entity) filter.entity = String(req.query.entity);
  const rows = await QpAuditLog.find(filter).sort({ createdAt: -1 }).limit(limit);
  res.json({ success: true, data: rows });
});

// exported for tests
exports._internal = { shapeCost, prepareLayers };
