// Default constants for the Quality Packaging calculation engine.
//
// EVERY value here is a starting point that the factory can override from the
// Settings and Flute masters. Where a value comes from a published source it
// says so; where it is a placeholder or an estimate it says that too, and the
// calculation result lists it under `assumptions` so nobody mistakes it for a
// confirmed factory figure.

// Flute data. Take-up factors are the mid-points of the FEFCO ranges
// (A 1.50-1.55, B 1.30-1.35, C 1.40-1.45, E 1.20-1.35); C uses 1.43, the
// "typical" figure FEFCO quotes. Flute heights are from FEFCO.
// Score allowances (mm, added to the INSIDE box dimension to get the panel
// width on the flat blank): C-flute values (3/16", 3/16", 3/8") come from
// Atlantic Packaging's "How to Measure a Corrugated Box". A, B and E are
// ESTIMATES scaled from C by flute height and must be confirmed in the
// factory's own tooling rules.
const DEFAULT_FLUTES = {
  A: { name: "A", heightMm: 4.8, flutesPerM: 110, takeUp: 1.53, scoreAllowance: { length: 6.4, width: 6.4, depth: 12.7 }, allowanceEstimated: true },
  B: { name: "B", heightMm: 2.4, flutesPerM: 150, takeUp: 1.33, scoreAllowance: { length: 3.2, width: 3.2, depth: 6.3 }, allowanceEstimated: true },
  C: { name: "C", heightMm: 3.6, flutesPerM: 130, takeUp: 1.43, scoreAllowance: { length: 4.8, width: 4.8, depth: 9.5 }, allowanceEstimated: false },
  E: { name: "E", heightMm: 1.2, flutesPerM: 290, takeUp: 1.28, scoreAllowance: { length: 1.6, width: 1.6, depth: 3.2 }, allowanceEstimated: true },
};

// Factory-wide settings. These are PLACEHOLDERS ("standard practice") until
// the factory's own figures are confirmed in the parallel-run phase.
const DEFAULT_SETTINGS = {
  jointMm: 35, // manufacturer's joint width (typical practice, unsourced)
  wastagePct: 6, // process wastage on top of net board (placeholder)
  adhesiveCostPct: 5, // adhesive cost as % of paper cost (IMARC: adhesive 3-6% of cost vs paper 65-75%)
  overheadPct: 10, // placeholder
  marginPct: 15, // markup on cost incl. overhead (placeholder)
  edgeTrimMm: 20, // total edge trim across the corrugator web
  reelWidthsMm: [], // available reel / web widths; empty = skip deckle optimisation
};

const ALLOWED_PLY = [3, 5, 7];
const SUPPORTED_STYLES = ["RSC"];

module.exports = { DEFAULT_FLUTES, DEFAULT_SETTINGS, ALLOWED_PLY, SUPPORTED_STYLES };
