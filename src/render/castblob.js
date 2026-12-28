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

// A car in the air (a jump, a launch off a curb at speed): its ground blobs
// stay on the road under it, but fade and spread with the clearance, the
// way its own contact shadow (carbody.js, SHADOW_FULL_M to SHADOW_GONE_M)
// does. Full strength up to BLOB_FULL_M, BLOB_FAINT of it from BLOB_FAINT_M.
// Owner phone report 0.58.32 flag 2: a car about 2 m up left a hard dark
// car-sized slab on the road, read as a shadow lagging a length behind.
export const BLOB_FULL_M = 0.3, BLOB_FAINT_M = 2.5, BLOB_FAINT = 0.2, BLOB_GROW = 0.12;

/** Opacity factor (BLOB_FAINT..1) for a blob under a car c m above the ground. */
export function liftFade(c) {
  if (!(c > BLOB_FULL_M)) return 1;
  const t = Math.min(1, (c - BLOB_FULL_M) / (BLOB_FAINT_M - BLOB_FULL_M));
  return 1 - (1 - BLOB_FAINT) * t * t * (3 - 2 * t);
}

/** Size factor (1..1 + BLOB_GROW) for the blob's softer, wider spread. */
export function liftGrow(c) {
  if (!(c > 0)) return 1;
  return 1 + BLOB_GROW * Math.min(1, c / BLOB_FAINT_M);
}

// The ground blob's footprint (effects.js makes its 64 px texture from
// this): a soft rounded oblong, not a box. The quad is 1.08 car lengths by
// 1.2 car widths; u, v run -1..1 across it. Full over the middle of the
// car, then a smooth fall to nothing at the quad's edge (about 0.35 m of
// soft edge across a car's width), with round corners (exponent 4).
// D 2026-12-20: the old texture, a rounded rectangle whose blur a phone
// may not apply, drew a hard car-sized box, most of all the Low tier's
// sun-cast blob.
export const BLOB_EXP = 4, BLOB_IN = 0.7;
export function blobAlpha(u, v) {
  const d = Math.pow(Math.pow(Math.abs(u), BLOB_EXP) + Math.pow(Math.abs(v), BLOB_EXP), 1 / BLOB_EXP);
  if (d >= 1) return 0;
  if (d <= BLOB_IN) return 1;
  const t = (d - BLOB_IN) / (1 - BLOB_IN);
  return 1 - t * t * (3 - 2 * t);
}

// The blob under a car drawn without its own contact shadow (the middle and
// far levels): as dark as the near level's two layers together (0.62 under
// carbody.js CONTACT_CORE), and wider by part of that shadow's long tail.
export const BARE_SHADOW = 0.95, BARE_SPREAD_M = 0.25;
