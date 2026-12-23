// Shared helpers of the real buildings tools (docs/REAL_BUILDINGS.md).
// Pure: no network, no file access.

/** A delta-encoded outline (decimeters) as a flat [x, z, ...] in meters. */
export function decode(p) {
  const out = new Array(p.length);
  let x = 0, z = 0;
  for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; out[i] = x / 10; out[i + 1] = z / 10; }
  return out;
}
export function bbox(pts) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < pts.length; i += 2) {
    if (pts[i] < x0) x0 = pts[i];
    if (pts[i] > x1) x1 = pts[i];
    if (pts[i + 1] < z0) z0 = pts[i + 1];
    if (pts[i + 1] > z1) z1 = pts[i + 1];
  }
  return [x0, z0, x1, z1];
}
export function area(pts) {
  let a = 0;
  for (let i = 0, n = pts.length; i < n; i += 2) { const j = (i + 2) % n; a += pts[i] * pts[j + 1] - pts[j] * pts[i + 1]; }
  return Math.abs(a) / 2;
}
export function inside(pts, x, z) {
  let c = false;
  for (let i = 0, n = pts.length, j = n - 2; i < n; j = i, i += 2) {
    const xi = pts[i], zi = pts[i + 1], xj = pts[j], zj = pts[j + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
/**
 * About n points inside an outline, on a grid over its box (seedless and
 * the same on every machine): what the overlap of two outlines is
 * measured with.
 */
export function samples(pts, n = 60) {
  const [x0, z0, x1, z1] = bbox(pts);
  const w = x1 - x0, h = z1 - z0;
  if (!(w > 0) || !(h > 0)) return [];
  const step = Math.max(0.5, Math.sqrt((w * h) / n));
  const out = [];
  for (let z = z0 + step / 2; z < z1; z += step) for (let x = x0 + step / 2; x < x1; x += step) if (inside(pts, x, z)) out.push(x, z);
  if (!out.length) {
    let sx = 0, sz = 0;
    for (let i = 0; i < pts.length; i += 2) { sx += pts[i]; sz += pts[i + 1]; }
    out.push(sx / (pts.length / 2), sz / (pts.length / 2));
  }
  return out;
}
/** A grid of item boxes: add(item, box), near(x, z) -> the items of that cell. */
export function grid(cell = 60) {
  const m = new Map();
  const key = (i, j) => i * 100003 + j;
  return {
    add(item, [x0, z0, x1, z1]) {
      for (let i = Math.floor(x0 / cell); i <= Math.floor(x1 / cell); i++) {
        for (let j = Math.floor(z0 / cell); j <= Math.floor(z1 / cell); j++) {
          const k = key(i, j), l = m.get(k);
          if (l) l.push(item); else m.set(k, [item]);
        }
      }
    },
    near(x, z) { return m.get(key(Math.floor(x / cell), Math.floor(z / cell))) || EMPTY; },
  };
}
const EMPTY = [];
/** The most frequent value of a list (ties: the smallest), or undefined. */
export function mode(values) {
  const c = new Map();
  let best, bestN = 0;
  for (const v of values) {
    const n = (c.get(v) || 0) + 1;
    c.set(v, n);
    if (n > bestN || (n === bestN && v < best)) { best = v; bestN = n; }
  }
  return best;
}
