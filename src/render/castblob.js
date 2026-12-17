// The sun-cast blob under a car on the Low tier (no shadow map): a second
// soft footprint, pushed away from the sun as far as the car's own
// shadow would fall, so a car reads as standing on the road instead of
// hovering over its contact patch. Pure numbers, no three.js.

export const CAST_MIN_LY = 0.18; // below this sun height (about 10 degrees) no cast blob
export const CAST_MAX_RATIO = 1.6; // longest push, in car heights (low sun)
export const CAST_OPACITY = 0.36;

/**
 * Fills out { x, z, op } for a car of height h (m) under a sun from
 * direction (lx, ly, lz) (toward the sun, any length). `night` 0 day to 1
 * night, `dim` 0 to 1 (rain or fog). op 0 means draw none.
 */
export function castBlob(lx, ly, lz, h, night, dim, out) {
  const len = Math.hypot(lx, ly, lz);
  out.x = 0; out.z = 0; out.op = 0;
  if (!(len > 0) || !(h > 0)) return out;
  const y = ly / len;
  if (y < CAST_MIN_LY) return out;
  // The shadow of the body's middle (half the height) falls h/2 * cot(elev) away from the sun.
  let r = Math.sqrt(Math.max(0, 1 - y * y)) / y;
  if (r > CAST_MAX_RATIO) r = CAST_MAX_RATIO;
  const hz = Math.hypot(lx, lz);
  if (hz > 1e-6) {
    const push = 0.5 * h * r;
    out.x = (-lx / hz) * push;
    out.z = (-lz / hz) * push;
  }
  // Fade in from the lowest sun, out at night and in rain or fog.
  const rise = Math.min(1, (y - CAST_MIN_LY) / 0.12);
  out.op = CAST_OPACITY * rise * Math.max(0, 1 - night) * Math.max(0, 1 - dim);
  return out;
}
