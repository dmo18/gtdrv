// Light and night rules (docs/DESIGN_SB.md B4). Pure numbers: no three.js,
// no DOM, so the lamp switch hours, the shadow settings of each tier, the
// neon halo placement and the brightness floor run in node tests.
// daynight.js and graphics.js read these; nothing here draws.

// ---- street lamps -----------------------------------------------------------
// The lamps come on while the sun is still a hand above the horizon (the
// golden hour picture has lamps, neon halos and long shadows together) and
// go off a little after sunrise. Each switch is a short ramp, not a step:
// the night layers turn on one a frame (daynight.js revealNext) and their
// brightness follows this ramp, so no frame carries the whole switch.
export const LAMP_ON_HOUR = 18.6;
export const LAMP_OFF_HOUR = 6.9;
export const LAMP_RAMP_H = 0.25; // hours from off to full (about 9 s of the 14 minute day)

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const wrap24 = (hour) => {
  const h = +hour;
  if (!Number.isFinite(h)) return 0;
  return h >= 0 && h < 24 ? h : ((h % 24) + 24) % 24;
};

/** True when street lamps, headlights and neon halos are switched on at this hour. */
export function lampsOn(hour) {
  const h = wrap24(hour);
  return h >= LAMP_ON_HOUR || h < LAMP_OFF_HOUR;
}

/** Lamp brightness 0..1 at an hour: ramps up from LAMP_ON_HOUR, down to LAMP_OFF_HOUR. */
export function lampLevel(hour) {
  const h = wrap24(hour);
  if (h >= LAMP_ON_HOUR) return clamp01((h - LAMP_ON_HOUR) / LAMP_RAMP_H);
  if (h < LAMP_OFF_HOUR) return clamp01((LAMP_OFF_HOUR - h) / LAMP_RAMP_H);
  return 0;
}

// ---- lamp tones ----------------------------------------------------------------
// Most streets keep warm sodium lamps; some districts have been refitted
// with cool white LED heads. Decided per 240 m cell of the city, so a
// stretch of street is one tone and the next district may be the other.
export const LED_SHARE = 0.32;
export const LAMP_SODIUM = Object.freeze([1, 0.8, 0.52]);
export const LAMP_LED = Object.freeze([0.86, 0.93, 1]);

/** True when the street lamp at (x, z) is a cool LED head, false for sodium. */
export function lampIsLed(x, z) {
  const cx = Math.floor(x / 240), cz = Math.floor(z / 240);
  // Integer hash (no Math.random: the same city lights the same way).
  let h = (Math.imul(cx | 0, 73856093) ^ Math.imul(cz | 0, 19349663)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  return h / 4294967296 < LED_SHARE;
}

// ---- shadows per tier (docs/DESIGN_SB.md 2.2, the `shadows` column) ----------
// map: shadow map size in texels (0: no shadow map is drawn; cars and people
// keep their contact blobs). radius: the PCF blur in texels (soft edges).
const SHADOWS = Object.freeze({
  Low: Object.freeze({ map: 0, radius: 0, soft: false }),
  Normal: Object.freeze({ map: 1024, radius: 2.0, soft: true }),
  High: Object.freeze({ map: 2048, radius: 3.4, soft: true }),
});

/** Shadow settings of a tier name ('Low', 'Normal', 'High'); unknown names get Normal. */
export function shadowSettings(tier) {
  return SHADOWS[tier] || SHADOWS.Normal;
}

/**
 * How long a shadow is for a light at `dirY` (the y of the unit vector
 * toward the light): meters of shadow per meter of height, capped at the
 * lowest sun the shadow frame takes (shadowframe.js MIN_LY).
 */
export function shadowLength(dirY, minLy = 0.15) {
  const y = Math.max(minLy, Math.min(1, dirY));
  return Math.sqrt(Math.max(0, 1 - y * y)) / y;
}

// ---- playability floor --------------------------------------------------------
// A phone in daylight glare loses the bottom of its range, so the night
// street may not go darker than this. Measured in the proof (scripts/seen/
// b4.mjs) as the mean of the drawn picture's luma (Rec. 601, 0..1) with the
// HUD off. The design band for the night street is 18 to 35 percent.
export const NIGHT_FLOOR = 0.18;
export const NIGHT_CEIL = 0.35;

/** Luma 0..1 of an sRGB color given as 0..255 channels (Rec. 601). */
export function luma(r, g, b) {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

// ---- neon halos -----------------------------------------------------------------
// A soft additive glow point at each lit sign of the B3 fronts, written
// into the existing lamp glow cloud (one draw, the lamps' own program). No
// full-screen pass. The lit set repeats frontmesh.js: map names first, then
// by id, up to the tier's litNeonSigns.
export const HALO_SIZE = 6.5; // the name; a lamp head is 2.2
export const HALO_BLADE_SIZE = 5; // the vertical blade on a fin
export const HALO_DIM = 0.27; // color scale: a haze around the tubes, not a blob over them
export const HALOS_PER_FRONT = 4;

/** The fronts whose signs are lit at a cap, in the order frontmesh.js uses. */
export function litFronts(fronts, cap) {
  return fronts.slice().sort((a, b) => (b.real ? 1 : 0) - (a.real ? 1 : 0) || a.id - b.id).slice(0, Math.max(0, cap | 0));
}

/**
 * Halo points of one front, appended to `out` as { x, y, z, r, g, b, size }.
 * Two points along the name (on the porch edge or under the parapet), two
 * up the blade when the front has a fin with a name on it.
 */
export function frontHalos(front, out = []) {
  const { ox, oz, tx, tz, nx, nz, w, h, recipe: R } = front;
  if (!R) return out;
  const put = (a, o, y, hex, size) => {
    out.push({
      x: ox + tx * a + nx * o, y, z: oz + tz * a + nz * o,
      r: ((hex >> 16) & 255) / 255 * HALO_DIM, g: ((hex >> 8) & 255) / 255 * HALO_DIM, b: (hex & 255) / 255 * HALO_DIM,
      size,
    });
  };
  const mid = w / 2;
  const onPorch = R.porch && R.porchD >= 1.5;
  const blade = !!(R.fin && R.blade);
  const top = h - (R.parapet || 0) * 0.3;
  if (onPorch) {
    put(mid - w * 0.16, R.porchD + 0.35, R.gf + 0.55, R.neon, HALO_SIZE);
    put(mid + w * 0.16, R.porchD + 0.35, R.gf + 0.55, R.neon, HALO_SIZE);
  } else if (blade) {
    // The name sits beside the fin, low on the face.
    put(mid * 0.5, 0.5, R.gf + 0.6, R.neon, HALO_SIZE);
    put(mid * 1.5, 0.5, top - 0.4, R.neon2, HALO_SIZE * 0.8);
  } else {
    put(mid - w * 0.16, 0.5, top - 1.0, R.neon, HALO_SIZE);
    put(mid + w * 0.16, 0.5, top - 1.0, R.neon, HALO_SIZE);
  }
  if (blade) {
    const finTop = h + 2.6, span = finTop - R.gf;
    put(mid, 0.95, R.gf + span * 0.38, R.neon, HALO_BLADE_SIZE);
    put(mid, 0.95, R.gf + span * 0.78, R.neon, HALO_BLADE_SIZE);
  }
  return out;
}

/** Halo points of every lit front at a cap (0 on a tier without neon glow). */
export function neonHalos(fronts, cap) {
  const out = [];
  if (!fronts || !(cap > 0)) return out;
  const lit = litFronts(fronts, cap);
  for (let i = 0; i < lit.length; i++) frontHalos(lit[i], out);
  return out;
}
