// End-to-end test of the /api/qp routes with stubbed database models:
// checks the permission gate and that cost data is hidden from roles that
// may not see it. Run with:  npm test

const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");

// ---- stub the database layer before the controller loads
const QpSettings = require("../models/qp/QpSettings.model");
const QpFlute = require("../models/qp/QpFlute.model");
const QpPaperGrade = require("../models/qp/QpPaperGrade.model");
const QpAuditLog = require("../models/qp/QpAuditLog.model");
const { DEFAULT_SETTINGS, DEFAULT_FLUTES } = require("./calc/constants");

const audits = [];
const gradeLiner = { _id: "g1", name: "Kraft 150", kind: "liner", gsm: 150, ratePerKg: 52, active: true };
const gradeMedium = { _id: "g2", name: "Fluting 120", kind: "medium", gsm: 120, ratePerKg: 46, active: true };

QpSettings.findOne = async () => ({ ...DEFAULT_SETTINGS, toObject() { return { ...DEFAULT_SETTINGS }; } });
QpFlute.find = () => ({ lean: async () => Object.values(DEFAULT_FLUTES) });
QpPaperGrade.findById = (id) => ({ lean: async () => ({ g1: gradeLiner, g2: gradeMedium }[id] || null) });
QpAuditLog.create = async (doc) => { audits.push(doc); };

const router = require("../routes/qp.routes");

function appAs(role) {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => { req.user = role ? { id: "u1", role } : undefined; next(); });
  app.use("/api/qp", router);
  return app;
}

async function call(role, method, path, body) {
  const server = appAs(role).listen(0);
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/qp${path}`, {
      method,
      headers: { "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, json: await res.json() };
  } finally {
    server.close();
  }
}

const withRates = {
  lengthMm: 400, widthMm: 300, heightMm: 250, quantity: 1000,
  layers: [
    { type: "liner", gsm: 150, rate: 52 },
    { type: "medium", gsm: 120, flute: "C", rate: 46 },
    { type: "liner", gsm: 150, rate: 52 },
  ],
  conversion: { printingPerBox: 2 },
};
const withGrades = {
  lengthMm: 400, widthMm: 300, heightMm: 250,
  layers: [
    { type: "liner", paperGrade: "g1" },
    { type: "medium", paperGrade: "g2", flute: "C" },
    { type: "liner", paperGrade: "g1" },
  ],
};

test("no login: 401", async () => {
  const r = await call(null, "POST", "/calc/box", withRates);
  assert.equal(r.status, 401);
});

test("unknown role: 403 everywhere", async () => {
  assert.equal((await call("Cleaner", "POST", "/calc/box", withRates)).status, 403);
  assert.equal((await call("Cleaner", "GET", "/flutes")).status, 403);
});

test("admin sees the full cost breakdown", async () => {
  const r = await call("Admin", "POST", "/calc/box", withRates);
  assert.equal(r.status, 200);
  assert.ok(r.json.data.cost.paperPerBox > 20);
  assert.ok(r.json.data.cost.marginPerBox > 0);
  assert.equal(r.json.data.geometry.blankLengthMm, 1454.2);
});

test("role names match case-insensitively", async () => {
  assert.equal((await call("ADMIN", "POST", "/calc/box", withRates)).status, 200);
});

test("sales gets a price but no cost breakdown, and cannot inject rates", async () => {
  const r = await call("Sales / Party Call", "POST", "/calc/box", withGrades);
  assert.equal(r.status, 200);
  assert.ok(r.json.data.cost.pricePerBox > 0);
  assert.equal(r.json.data.cost.paperPerBox, undefined);
  assert.equal(r.json.data.cost.marginPerBox, undefined);
  // a client-supplied rate is ignored for roles that cannot see costs
  const cheat = await call("Sales / Party Call", "POST", "/calc/box", { ...withRates, layers: withRates.layers.map((l) => ({ ...l, rate: 0.01 })) });
  assert.equal(cheat.json.data.cost, null);
});

test("printer gets weight and size but no cost", async () => {
  const r = await call("Printer", "POST", "/calc/box", withGrades);
  assert.equal(r.status, 200);
  assert.equal(r.json.data.cost, null);
  assert.equal(r.json.data.weight.netKgPerBox, 0.387);
});

test("writes are limited by role", async () => {
  assert.equal((await call("Sales / Party Call", "PUT", "/settings", { marginPct: 1 })).status, 403);
  assert.equal((await call("Printer", "POST", "/flutes", { name: "X" })).status, 403);
  assert.equal((await call("Purchase", "POST", "/machines", { name: "M" })).status, 403);
  assert.equal((await call("Account Master", "GET", "/audit")).status, 403);
});

test("bad calculator input returns a precise 400", async () => {
  const r = await call("Admin", "POST", "/calc/box", { ...withRates, lengthMm: -1 });
  assert.equal(r.status, 400);
  assert.equal(r.json.field, "lengthMm");
  assert.equal(r.json.code, "OUT_OF_RANGE");
});

test("unknown paper grade is refused", async () => {
  const r = await call("Admin", "POST", "/calc/box", { ...withGrades, layers: [{ type: "liner", paperGrade: "nope" }, withGrades.layers[1], withGrades.layers[2]] });
  assert.equal(r.status, 400);
  assert.equal(r.json.code, "UNKNOWN_PAPER");
});
