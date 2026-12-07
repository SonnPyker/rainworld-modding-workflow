/**
 * Helpers for serializing values into Drizzle/Rained-compatible Lingo syntax.
 */

export function lingoString(str) {
  return `"${String(str)}"`;
}

export function lingoFloat4(n) {
  const num = Number.isFinite(n) ? n : 0;
  return num.toFixed(4);
}

export function lingoNum(n) {
  const num = Number.isFinite(n) ? n : 0;
  if (Object.is(num, -0)) return '0';
  return Number.isInteger(num) ? String(num) : String(Number(num.toFixed(6)));
}

export function lingoPoint(x, y, fixed4 = false) {
  if (fixed4) {
    return `point(${lingoFloat4(x)}, ${lingoFloat4(y)})`;
  }
  return `point(${lingoNum(x)}, ${lingoNum(y)})`;
}
