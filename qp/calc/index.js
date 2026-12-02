// Quality Packaging calculation engine.
//
// Pure functions only: no database, no network, no clock. Everything the
// engine needs (settings, flute table) is passed in, so each number can be
// reproduced from its inputs and tested against the factory's own sheets.
//
// Units: lengths in mm, area in m2, paper weight in gsm (g/m2), mass in kg,
// money in rupees. Intermediate values keep full precision; only the values
// returned to the caller are rounded.

const { DEFAULT_FLUTES, DEFAULT_SETTINGS, ALLOWED_PLY, SUPPORTED_STYLES } = require("./constants");
const { CalcError, num, round } = require("./errors");

// ---------------------------------------------------------------- settings
function resolveSettings(overrides = {}) {
  const s = { ...DEFAULT_SETTINGS, ...overrides };
  s.jointMm = num(s.jointMm, "settings.jointMm", { min: 0, max: 200 });
  s.wastagePct = num(s.wastagePct, "settings.wastagePct", { min: 0, max: 50 });
  s.adhesiveCostPct = num(s.adhesiveCostPct, "settings.adhesiveCostPct", { min: 0, max: 50 });
  s.overheadPct = num(s.overheadPct, "settings.overheadPct", { min: 0, max: 200 });
  s.marginPct = num(s.marginPct, "settings.marginPct", { min: 0, max: 500 });
  s.edgeTrimMm = num(s.edgeTrimMm, "settings.edgeTrimMm", { min: 0, max: 200 });
  if (!Array.isArray(s.reelWidthsMm)) {
    throw new CalcError("BAD_SETTING", "settings.reelWidthsMm must be a list", "settings.reelWidthsMm");
  }
  s.reelWidthsMm = s.reelWidthsMm.map((w, i) => num(w, `settings.reelWidthsMm[${i}]`, { min: 100, max: 5000 }));
  return s;
}

// ------------------------------------------------------------------ layers
// A board is an odd number of layers, alternating liner / medium, starting
// and ending with a liner: 3-ply = L M L, 5-ply = L M L M L, 7-ply = L M L M L M L.
function resolveLayers(layers, flutes) {
  if (!Array.isArray(layers)) {
    throw new CalcError("BAD_LAYERS", "layers must be a list", "layers");
  }
  if (!ALLOWED_PLY.includes(layers.length)) {
    throw new CalcError("BAD_PLY", `board must have ${ALLOWED_PLY.join(", ")} layers`, "layers");
  }
  return layers.map((layer, i) => {
    const f = `layers[${i}]`;
    const expected = i % 2 === 0 ? "liner" : "medium";
    if (!layer || layer.type !== expected) {
      throw new CalcError("BAD_LAYER_ORDER", `${f} must be a ${expected} (layers alternate liner, medium, liner...)`, `${f}.type`);
    }
    const gsm = num(layer.gsm, `${f}.gsm`, { min: 40, max: 700 });
    const rate = layer.rate === undefined || layer.rate === null || layer.rate === "" ? null : num(layer.rate, `${f}.rate`, { min: 0, max: 100000 });
    let flute = null;
    let takeUp = 1;
    if (expected === "medium") {
      const name = String(layer.flute || "").toUpperCase();
      flute = flutes[name];
      if (!flute) {
        throw new CalcError("UNKNOWN_FLUTE", `${f}.flute "${layer.flute}" is not a known flute`, `${f}.flute`);
      }
      takeUp = num(flute.takeUp, `flute ${name} takeUp`, { min: 1, max: 3 });
    }
    return { type: expected, gsm, rate, flute, takeUp, effectiveGsm: gsm * takeUp };
  });
}

// ------------------------------------------------------------- blank size
// Regular slotted carton (RSC). Inputs are INSIDE dimensions.
//   panel   = inside size + score allowance (per flute; a multi-wall board
//             adds the allowance of each fluted layer)
//   blank length = 2 x length panel + 2 x width panel + manufacturer's joint
//   blank width  = height panel + 2 flaps, each flap = half the width panel
//                = height panel + width panel
function blankSize({ lengthMm, widthMm, heightMm }, layers, jointMm) {
  const allowance = { length: 0, width: 0, depth: 0 };
  let estimated = false;
  for (const layer of layers) {
    if (!layer.flute) continue;
    allowance.length += layer.flute.scoreAllowance.length;
    allowance.width += layer.flute.scoreAllowance.width;
    allowance.depth += layer.flute.scoreAllowance.depth;
    if (layer.flute.allowanceEstimated) estimated = true;
  }
  const panelLength = lengthMm + allowance.length;
  const panelWidth = widthMm + allowance.width;
  const panelHeight = heightMm + allowance.depth;
  const blankLength = 2 * panelLength + 2 * panelWidth + jointMm;
  const blankWidth = panelHeight + 2 * (panelWidth / 2);
  return { allowance, estimated, panelLength, panelWidth, panelHeight, blankLength, blankWidth, areaM2: (blankLength * blankWidth) / 1e6 };
}

// ------------------------------------------------------------ deckle fit
// How many blanks fit across each available reel width, and how much of the
// reel is trimmed away. Picks the reel with the least trim.
function bestDeckle(blankWidthMm, reelWidthsMm, edgeTrimMm) {
  const options = [];
  for (const reel of reelWidthsMm) {
    const usable = reel - edgeTrimMm;
    const ups = Math.floor(usable / blankWidthMm);
    if (ups < 1) continue;
    const trimMm = reel - ups * blankWidthMm;
    options.push({ reelWidthMm: reel, ups, trimMm, trimPct: trimMm / reel });
  }
  options.sort((a, b) => a.trimPct - b.trimPct || a.reelWidthMm - b.reelWidthMm);
  return { best: options[0] || null, options };
}

// -------------------------------------------------------------- strength
// McKee compression estimate, ADVISORY ONLY. BCT (lbf) = 5.87 x ECT (lbf/in)
// x sqrt(caliper (in) x perimeter (in)). The constants are the widely quoted
// ones but have not been checked against a source page or the factory's lab
// results, so the engine labels the output as an estimate.
function mckeeEstimate({ ectKnPerM, caliperMm, perimeterMm }) {
  const ect = num(ectKnPerM, "ectKnPerM", { min: 0.5, max: 40 });
  const cal = num(caliperMm, "caliperMm", { min: 0.5, max: 20 });
  const per = num(perimeterMm, "perimeterMm", { min: 100, max: 10000 });
  const ectLbfIn = ect * 5.71;
  const bctLbf = 5.87 * ectLbfIn * Math.sqrt((cal / 25.4) * (per / 25.4));
  return { bctNewton: round(bctLbf * 4.44822, 0), bctKgf: round(bctLbf * 0.453592, 0), advisory: true };
}

// ---------------------------------------------------------- main function
function calculateBox(input, { settings, flutes } = {}) {
  if (!input || typeof input !== "object") {
    throw new CalcError("BAD_INPUT", "input is required", "input");
  }
  const style = String(input.style || "RSC").toUpperCase();
  if (!SUPPORTED_STYLES.includes(style)) {
    throw new CalcError("UNSUPPORTED_STYLE", `style ${style} is not supported yet (supported: ${SUPPORTED_STYLES.join(", ")})`, "style");
  }
  const dims = {
    lengthMm: num(input.lengthMm, "lengthMm", { min: 20, max: 3000 }),
    widthMm: num(input.widthMm, "widthMm", { min: 20, max: 3000 }),
    heightMm: num(input.heightMm, "heightMm", { min: 10, max: 3000 }),
  };
  const s = resolveSettings(settings);
  const fluteTable = { ...DEFAULT_FLUTES, ...(flutes || {}) };
  const layers = resolveLayers(input.layers, fluteTable);
  const quantity = input.quantity === undefined || input.quantity === null || input.quantity === "" ? null : num(input.quantity, "quantity", { min: 1, max: 1e8, integer: true });

  const assumptions = [];
  const warnings = [];

  // 1. blank size
  const blank = blankSize(dims, layers, s.jointMm);
  assumptions.push(`Manufacturer's joint ${s.jointMm} mm (factory setting).`);
  if (blank.estimated) {
    assumptions.push("Score allowance for at least one flute is an estimate scaled from the C flute; confirm it against your tooling rules.");
  }

  // 2. board GSM = liners + medium x take-up (each fluted layer)
  const boardGsm = layers.reduce((sum, l) => sum + l.effectiveGsm, 0);

  // 3. net weight per box
  const netKg = blank.areaM2 * (boardGsm / 1000);

  // 4. reel / deckle fit and trim
  let deckle = null;
  let trimFactor = 1;
  if (s.reelWidthsMm.length > 0) {
    const fit = bestDeckle(blank.blankWidth, s.reelWidthsMm, s.edgeTrimMm);
    if (fit.best) {
      deckle = { ...fit.best, trimMm: round(fit.best.trimMm, 1), trimPct: round(fit.best.trimPct * 100, 2) };
      trimFactor = 1 / (1 - fit.best.trimPct);
    } else {
      warnings.push(`Blank width ${round(blank.blankWidth, 1)} mm does not fit any available reel width.`);
    }
  } else {
    assumptions.push("No reel widths set, so trim waste is not calculated; only the process wastage % is applied.");
  }

  // 5. gross weight = net x (1 + process wastage) x trim factor
  const wasteFactor = (1 + s.wastagePct / 100) * trimFactor;
  const grossKg = netKg * wasteFactor;
  assumptions.push(`Process wastage ${s.wastagePct}% (factory setting).`);

  const layerOut = layers.map((l) => {
    const kg = blank.areaM2 * (l.effectiveGsm / 1000) * wasteFactor;
    return {
      type: l.type,
      gsm: l.gsm,
      flute: l.flute ? l.flute.name : null,
      takeUp: l.flute ? l.takeUp : null,
      effectiveGsm: round(l.effectiveGsm, 2),
      grossKgPerBox: round(kg, 4),
      rate: l.rate,
      _kg: kg,
    };
  });

  // 6. cost and price (only when every layer has a rate)
  let cost = null;
  let rawPaper = 0; // unrounded, so order totals do not inherit rounding error
  let rawPrice = 0;
  const allRated = layers.every((l) => l.rate !== null);
  if (allRated) {
    const paper = layerOut.reduce((sum, l) => sum + l._kg * l.rate, 0);
    const adhesive = paper * (s.adhesiveCostPct / 100);
    const c = input.conversion || {};
    const per = (k) => num(c[k] === undefined || c[k] === "" ? 0 : c[k], `conversion.${k}`, { min: 0, max: 1e7 });
    const dieTotal = per("dieTotal");
    if (dieTotal > 0 && quantity === null) {
      throw new CalcError("QUANTITY_REQUIRED", "quantity is required to spread the die cost over the order", "quantity");
    }
    const dieShare = dieTotal > 0 ? dieTotal / quantity : 0;
    const conversion = {
      printing: per("printingPerBox"),
      die: dieShare,
      stitching: per("stitchingPerBox"),
      labour: per("labourPerBox"),
      power: per("powerPerBox"),
      packing: per("packingPerBox"),
      transport: per("transportPerBox"),
      other: per("otherPerBox"),
    };
    const conversionTotal = Object.values(conversion).reduce((a, b) => a + b, 0);
    const direct = paper + adhesive + conversionTotal;
    const overhead = direct * (s.overheadPct / 100);
    const costPerBox = direct + overhead;
    const margin = costPerBox * (s.marginPct / 100);
    const pricePerBox = costPerBox + margin;
    rawPaper = paper;
    rawPrice = pricePerBox;
    cost = {
      paperPerBox: round(paper, 2),
      adhesivePerBox: round(adhesive, 2),
      conversionPerBox: round(conversionTotal, 2),
      conversionBreakdown: Object.fromEntries(Object.entries(conversion).map(([k, v]) => [k, round(v, 2)])),
      overheadPerBox: round(overhead, 2),
      costPerBox: round(costPerBox, 2),
      marginPerBox: round(margin, 2),
      pricePerBox: round(pricePerBox, 2),
      pricePerKgBoard: round(pricePerBox / netKg, 2),
      pricePerSheet: round(pricePerBox, 2), // one blank sheet makes one box
    };
    assumptions.push(`Overhead ${s.overheadPct}% and margin ${s.marginPct}% (markup on cost) are factory settings.`);
  } else {
    warnings.push("Cost not calculated: enter a rate per kg for every layer.");
  }

  // 7. order totals
  let totals = null;
  if (quantity !== null) {
    totals = {
      quantity,
      boardKgNet: round(netKg * quantity, 1),
      boardKgGross: round(grossKg * quantity, 1),
      boardAreaM2: round(blank.areaM2 * quantity, 1),
      paperCost: cost ? round(rawPaper * quantity, 2) : null,
      orderValue: cost ? round(rawPrice * quantity, 2) : null,
    };
  }

  return {
    style,
    inputs: { ...dims, quantity, layers: input.layers },
    geometry: {
      allowanceMm: { length: round(blank.allowance.length, 2), width: round(blank.allowance.width, 2), depth: round(blank.allowance.depth, 2) },
      panelLengthMm: round(blank.panelLength, 1),
      panelWidthMm: round(blank.panelWidth, 1),
      panelHeightMm: round(blank.panelHeight, 1),
      jointMm: s.jointMm,
      blankLengthMm: round(blank.blankLength, 1),
      blankWidthMm: round(blank.blankWidth, 1),
      areaM2: round(blank.areaM2, 4),
    },
    board: {
      plyCount: layers.length,
      gsm: round(boardGsm, 1),
      layers: layerOut.map(({ _kg, ...rest }) => rest),
    },
    weight: {
      netKgPerBox: round(netKg, 4),
      wastagePct: s.wastagePct,
      trimPct: deckle ? deckle.trimPct : null,
      grossKgPerBox: round(grossKg, 4),
    },
    deckle,
    cost,
    totals,
    assumptions,
    warnings,
  };
}

module.exports = { calculateBox, mckeeEstimate, bestDeckle, blankSize, resolveSettings, resolveLayers, DEFAULT_FLUTES, DEFAULT_SETTINGS, CalcError };
