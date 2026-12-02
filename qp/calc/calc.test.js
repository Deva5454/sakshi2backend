// Run with:  npm test      (uses Node's built-in test runner, no extra packages)
//
// The worked example (400 x 300 x 250 mm, C flute 3-ply 150/120/150 gsm) is the
// one in the Quality Packaging plan document; the numbers below were
// hand-checked, not copied from the code's own output.

const test = require("node:test");
const assert = require("node:assert/strict");
const { calculateBox, mckeeEstimate, bestDeckle, CalcError } = require("./index");

const threePly = (rateLiner, rateMedium) => [
  { type: "liner", gsm: 150, rate: rateLiner },
  { type: "medium", gsm: 120, flute: "C", rate: rateMedium },
  { type: "liner", gsm: 150, rate: rateLiner },
];

const base = { style: "RSC", lengthMm: 400, widthMm: 300, heightMm: 250, layers: threePly() };

test("blank size for the worked example", () => {
  const r = calculateBox(base);
  assert.equal(r.geometry.panelLengthMm, 404.8);
  assert.equal(r.geometry.panelWidthMm, 304.8);
  assert.equal(r.geometry.panelHeightMm, 259.5);
  // 2 x 404.8 + 2 x 304.8 + 35 = 1454.2 ;  259.5 + 304.8 = 564.3
  assert.equal(r.geometry.blankLengthMm, 1454.2);
  assert.equal(r.geometry.blankWidthMm, 564.3);
  assert.equal(r.geometry.areaM2, 0.8206);
});

test("board GSM uses the take-up factor on the fluted layer only", () => {
  const r = calculateBox(base);
  // 150 + 150 + 120 x 1.43 = 471.6
  assert.equal(r.board.gsm, 471.6);
});

test("net and gross weight per box", () => {
  const r = calculateBox(base);
  assert.equal(r.weight.netKgPerBox, 0.387); // 0.82061 m2 x 0.4716 kg/m2
  assert.equal(r.weight.grossKgPerBox, 0.4102); // x 1.06 wastage
});

test("paper cost per box adds up layer by layer", () => {
  const r = calculateBox({ ...base, layers: threePly(52, 46) });
  // blended rate 49.82/kg x 0.41022 kg = 20.44
  assert.ok(Math.abs(r.cost.paperPerBox - 20.44) < 0.01, `paper ${r.cost.paperPerBox}`);
});

test("price chain: adhesive, conversion, overhead, margin", () => {
  const r = calculateBox(
    { ...base, layers: threePly(52, 46), quantity: 1000, conversion: { printingPerBox: 2, stitchingPerBox: 1, dieTotal: 5000 } },
    { settings: { adhesiveCostPct: 5, overheadPct: 10, marginPct: 15 } }
  );
  const paper = r.cost.paperPerBox;
  const adhesive = paper * 0.05;
  const conversion = 2 + 1 + 5000 / 1000;
  const cost = (paper + adhesive + conversion) * 1.1;
  const price = cost * 1.15;
  assert.ok(Math.abs(r.cost.costPerBox - cost) < 0.02);
  assert.ok(Math.abs(r.cost.pricePerBox - price) < 0.03);
  assert.equal(r.totals.quantity, 1000);
  assert.ok(Math.abs(r.totals.orderValue - price * 1000) < 40);
});

test("cost is skipped, with a warning, when a layer has no rate", () => {
  const r = calculateBox(base);
  assert.equal(r.cost, null);
  assert.ok(r.warnings.some((w) => w.includes("rate per kg")));
});

test("deckle: picks the reel with least trim, edge trim included", () => {
  const fit = bestDeckle(564.3, [1400, 1600], 20);
  // 1400: floor(1380/564.3) = 2 ups, trim 271.4 mm ; 1600: 2 ups, trim 471.4 mm
  assert.equal(fit.best.reelWidthMm, 1400);
  assert.equal(fit.best.ups, 2);
  assert.ok(Math.abs(fit.best.trimMm - 271.4) < 0.01);
});

test("trim waste raises gross weight", () => {
  const without = calculateBox(base);
  const withReels = calculateBox(base, { settings: { reelWidthsMm: [1400, 1600] } });
  const trim = 271.4 / 1400;
  const expected = without.weight.netKgPerBox * 1.06 * (1 / (1 - trim));
  assert.ok(Math.abs(withReels.weight.grossKgPerBox - expected) < 0.0005);
  assert.equal(withReels.deckle.reelWidthMm, 1400);
});

test("a blank wider than every reel gives a warning, not a crash", () => {
  const r = calculateBox(base, { settings: { reelWidthsMm: [400, 500] } });
  assert.equal(r.deckle, null);
  assert.ok(r.warnings.some((w) => w.includes("does not fit")));
});

test("5-ply adds the allowance of each fluted layer", () => {
  const five = [
    { type: "liner", gsm: 150 },
    { type: "medium", gsm: 120, flute: "B" },
    { type: "liner", gsm: 120 },
    { type: "medium", gsm: 120, flute: "C" },
    { type: "liner", gsm: 150 },
  ];
  const r = calculateBox({ ...base, layers: five });
  assert.equal(r.board.plyCount, 5);
  assert.equal(r.geometry.allowanceMm.length, 8); // B 3.2 + C 4.8
  assert.equal(r.geometry.allowanceMm.depth, 15.8); // B 6.3 + C 9.5
  // 150 + 120x1.33 + 120 + 120x1.43 + 150 = 751.2
  assert.equal(r.board.gsm, 751.2);
  assert.ok(r.assumptions.some((a) => a.includes("estimate")));
});

test("7-ply is accepted", () => {
  const seven = [];
  for (let i = 0; i < 7; i++) seven.push(i % 2 === 0 ? { type: "liner", gsm: 130 } : { type: "medium", gsm: 100, flute: "C" });
  assert.equal(calculateBox({ ...base, layers: seven }).board.plyCount, 7);
});

test("quantity totals", () => {
  const r = calculateBox({ ...base, quantity: 1000 });
  assert.equal(r.totals.boardKgNet, 387);
  assert.equal(r.totals.boardKgGross, 410.2);
  assert.equal(r.totals.boardAreaM2, 820.6);
});

test("bad input is refused with a precise error", () => {
  const cases = [
    [{ ...base, lengthMm: -5 }, "OUT_OF_RANGE", "lengthMm"],
    [{ ...base, lengthMm: "abc" }, "NOT_A_NUMBER", "lengthMm"],
    [{ ...base, style: "FOL" }, "UNSUPPORTED_STYLE", "style"],
    [{ ...base, layers: threePly().slice(0, 2) }, "BAD_PLY", "layers"],
    [{ ...base, layers: [{ type: "medium", gsm: 120, flute: "C" }, { type: "liner", gsm: 150 }, { type: "liner", gsm: 150 }] }, "BAD_LAYER_ORDER", "layers[0].type"],
    [{ ...base, layers: [{ type: "liner", gsm: 150 }, { type: "medium", gsm: 120, flute: "Z" }, { type: "liner", gsm: 150 }] }, "UNKNOWN_FLUTE", "layers[1].flute"],
    [{ ...base, layers: [{ type: "liner", gsm: 5 }, { type: "medium", gsm: 120, flute: "C" }, { type: "liner", gsm: 150 }] }, "OUT_OF_RANGE", "layers[0].gsm"],
    [{ ...base, layers: threePly(52, 46), conversion: { dieTotal: 5000 } }, "QUANTITY_REQUIRED", "quantity"],
    [{ ...base, quantity: 2.5 }, "NOT_INTEGER", "quantity"],
  ];
  for (const [input, code, field] of cases) {
    assert.throws(
      () => calculateBox(input),
      (e) => e instanceof CalcError && e.code === code && e.field === field,
      `${code} / ${field}`
    );
  }
});

test("McKee estimate is marked advisory and is stable", () => {
  const r = mckeeEstimate({ ectKnPerM: 7, caliperMm: 4, perimeterMm: 1400 });
  assert.equal(r.advisory, true);
  assert.ok(r.bctNewton > 2500 && r.bctNewton < 3500, `bct ${r.bctNewton}`);
});

test("results are deterministic", () => {
  assert.deepEqual(calculateBox(base), calculateBox(base));
});
