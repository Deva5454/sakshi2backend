// A calculation error that names the offending field, so the API can answer
// with a precise 400 instead of a generic failure.
class CalcError extends Error {
  constructor(code, message, field) {
    super(message);
    this.name = "CalcError";
    this.code = code;
    this.field = field;
  }
}

function num(value, field, { min = -Infinity, max = Infinity, integer = false } = {}) {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n)) {
    throw new CalcError("NOT_A_NUMBER", `${field} must be a number`, field);
  }
  if (n < min || n > max) {
    throw new CalcError("OUT_OF_RANGE", `${field} must be between ${min} and ${max}`, field);
  }
  if (integer && !Number.isInteger(n)) {
    throw new CalcError("NOT_INTEGER", `${field} must be a whole number`, field);
  }
  return n;
}

// Round half away from zero to `d` decimals. Used only on values that leave
// the engine; every intermediate step uses full precision.
function round(x, d = 2) {
  if (x === null || x === undefined) return x;
  const f = 10 ** d;
  return Math.sign(x) * Math.round(Math.abs(x) * f + Number.EPSILON) / f;
}

module.exports = { CalcError, num, round };
