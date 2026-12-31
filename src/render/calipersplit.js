// A brake caliper is bolted to the car: it steers with the wheel but does not
// go round with it (detail review 2026-12-30: on the Blender made cars the red
// caliper is part of the wheel model, scripts/blender-kit/kit.py, and circled
// with the rim). This takes the caliper's triangles out of a wheel so the
// game can draw them on the hub, standing still.
//
// Pure arrays in and out: no three.js, runs in node tests.

/** A caliper's paint: the generator's brake red (0.55, 0.02, 0.01), with the baked shade on it (down to 0.26, 0.03, 0.01 on the Kestrel). */
export function caliperRed(r, g, b) {
  return r > 0.2 && g < 0.07 && b < 0.07 && r > 5 * g && r > 5 * b;
}

/**
 * Split an indexed wheel. `col` is 3 floats a vertex, `idx` the triangle
 * list. Returns { wheel, caliper } index lists (same vertices), or null when
 * the wheel has no caliper. A triangle is the caliper's when all three of its
 * corners wear the caliper's paint.
 */
export function splitCaliper(col, idx) {
  let n = 0;
  for (let t = 0; t < idx.length; t += 3) if (isCal(col, idx[t]) && isCal(col, idx[t + 1]) && isCal(col, idx[t + 2])) n++;
  if (n === 0 || n * 3 === idx.length) return null;
  const Arr = idx.constructor;
  const wheel = new Arr(idx.length - n * 3), caliper = new Arr(n * 3);
  let w = 0, c = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const cal = isCal(col, idx[t]) && isCal(col, idx[t + 1]) && isCal(col, idx[t + 2]);
    const out = cal ? caliper : wheel;
    let o = cal ? c : w;
    out[o++] = idx[t]; out[o++] = idx[t + 1]; out[o++] = idx[t + 2];
    if (cal) c = o; else w = o;
  }
  return { wheel, caliper };
}

function isCal(col, i) {
  return caliperRed(col[i * 3], col[i * 3 + 1], col[i * 3 + 2]);
}
