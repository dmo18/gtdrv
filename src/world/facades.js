// What the public domain photos and the city's survey say about the outside
// of each real Miami Beach building (docs/REAL_BUILDINGS.md "The walls"):
// wall color, storey height, window spacing, style, balconies, window shape. Read
// from the footprint id. Pure data access: no three.js, no DOM.
import { FACADE_CODES, SIDE_CODES, FIRST_FP, FIRST_SIDE_FP } from './facades.gen.js';

/** The kinds of window the photos tell apart. */
export const WIN_SMALL = 1, WIN_TALL = 2, WIN_WIDE = 3, WIN_RIBBON = 4, WIN_BANDS = 5, WIN_GLASS = 6, WIN_BARE = 7;

const DIGIT = new Int16Array(128);
for (let c = 35, k = 0; c < 127; c++) if (c !== 34 && c !== 92) DIGIT[c] = k++;

// Where one entry of a string starts, digit by digit.
let text = '', at = 0;
const take = (n) => { let v = 0; for (let k = 0; k < n; k++) v = v * 90 + DIGIT[text.charCodeAt(at++)]; return v; };

// The footprints in order, and each one's packed value. (Number arrays, not objects: thousands of small objects would
// lengthen every garbage collection in play.)
const FPS = new Int32Array(FACADE_CODES.length / 7), VALUES = new Uint32Array(FPS.length);
text = FACADE_CODES;
for (let k = 0, fp = FIRST_FP; k < FPS.length; k++) { fp += take(2); FPS[k] = fp; VALUES[k] = take(5); }
// The place of n in a rising list, or -1.
function find(list, n) {
  let a = 0, b = list.length - 1;
  while (a <= b) { const m = (a + b) >> 1; if (list[m] === n) return m; if (list[m] < n) a = m + 1; else b = m - 1; }
  return -1;
}
const c8 = (v) => Math.round((v * 255) / 31);

/** The measured facade of a footprint, or null. */
export function facadeOf(fp) {
  const k = fp >= 0 ? find(FPS, fp) : -1;
  if (k < 0) return null;
  const v = VALUES[k], c = v & 0x7fff, s = (v >>> 15) & 31, b = (v >>> 20) & 15;
  return {
    wall: c ? (c8(c >> 10) << 16) | (c8((c >> 5) & 31) << 8) | c8(c & 31) : -1, // -1: not seen in the sun
    storey: s ? 2.4 + s * 0.1 : 0, // m, 0: not known
    bay: b ? 1.8 + b * 0.4 : 0, // m from window to window, 0: not known
    arch: (v >>> 24) & 7, // world/buildlook.js ARCH_*, 0: not surveyed
    balconies: (v >>> 27) & 3, // 0 not known, 1 none, 2 on every floor
    win: v >>> 29, // WIN_*, 0: the game's own window
  };
}
export const facadeCount = () => FPS.length;

// The sides with a real window layout, read when the first wall is drawn (the simulation never needs them). A side's
// key: fp * 4 + side (0 east, 1 south, 2 west, 3 north).
// The layouts are painted on one sheet, ATLAS texels a meter, each with a texel of wall round it (shelves, tallest first).
export const ATLAS = 2, ATLAS_W = 2048;
const FIELDS = 9; // a side's numbers in SIDE: lo, w, s0, s1, h, u, v, roof, and where its windows end in WINS
let KEYS = null, SIDE = null, WINS = null, sheetH = 0;
function readSides() {
  const keys = [], side = [], wins = [];
  text = SIDE_CODES; at = 0;
  let fp = FIRST_SIDE_FP;
  while (at < text.length) {
    fp += take(2);
    keys.push(fp * 4 + take(1));
    const lo = take(3) / 10 - 9000, w = take(2) / 10, roof = take(2) / 10, s0 = (take(1) * w) / 89, s1 = (take(1) * w) / 89;
    let y = 0, h = 0, row = [];
    for (let n = take(1); n > 0; n--) {
      y += take(1) / 5;
      const high = take(1) / 10, m = take(1);
      if (m) { row = []; for (let k = 0; k < m; k++) row.push(take(2) / 10, take(1) / 10); }
      for (let k = 0; k < row.length; k += 2) wins.push(row[k], y, row[k + 1], high);
      h = Math.max(h, y + high);
    }
    side.push(lo, w, s0, s1, h, 0, 0, roof, wins.length);
  }
  KEYS = Int32Array.from(keys); SIDE = Float32Array.from(side); WINS = Float32Array.from(wins);
  let x = 0, y = 0, shelf = 0;
  for (const r of keys.map((_, k) => k * FIELDS).sort((a, b) => SIDE[b + 4] - SIDE[a + 4] || a - b)) {
    const w = Math.ceil(SIDE[r + 1] * ATLAS) + 4, h = Math.ceil(SIDE[r + 4] * ATLAS) + 4;
    if (x + w > ATLAS_W) { x = 0; y += shelf; shelf = 0; }
    SIDE[r + 5] = x + 2; SIDE[r + 6] = y + 2;
    x += w; shelf = Math.max(shelf, h);
  }
  sheetH = y + shelf;
}

/** How many sides have a layout. */
export const layoutCount = () => { if (!KEYS) readSides(); return KEYS.length; };
/** The rows the sheet needs. */
export const atlasH = () => { if (!KEYS) readSides(); return sheetH; };
/** Layout `row`: { lo, w (m along the wall's axis: where the side starts, how long it is), s0, s1 (the part the photos saw), h (m from the roof to the lowest window's foot), u, v (its corner on the sheet, texels), wins: [x, top, wide, high, ...] (m along the side, m under the roof) } */
export function layoutAt(row) {
  if (!KEYS) readSides();
  const r = row * FIELDS;
  return { lo: SIDE[r], w: SIDE[r + 1], s0: SIDE[r + 2], s1: SIDE[r + 3], h: SIDE[r + 4], u: SIDE[r + 5], v: SIDE[r + 6], wins: WINS.subarray(row ? SIDE[r - 1] : 0, SIDE[r + 8]) };
}

/** The sheet: two bytes a texel (how far a window covers it across, and up), so both edges stay sharp; ATLAS_W wide, `height` rows. */
export function paintLayouts(height) {
  const d = new Uint8Array(ATLAS_W * height * 2);
  for (let row = 0; row < layoutCount(); row++) {
    const l = layoutAt(row);
    for (let k = 0; k < l.wins.length; k += 4) {
      const x0 = l.u + l.wins[k] * ATLAS, y0 = l.v + l.wins[k + 1] * ATLAS;
      const x1 = Math.min(x0 + l.wins[k + 2] * ATLAS, l.u + l.w * ATLAS + 1), y1 = y0 + l.wins[k + 3] * ATLAS;
      for (let y = Math.floor(y0) - 1; y < y1 + 1; y++) {
        const cy = 255 * Math.max(0, Math.min(y + 1, y1) - Math.max(y, y0));
        for (let x = Math.floor(x0) - 1; x < x1 + 1; x++) {
          const at = 2 * (y * ATLAS_W + x), cx = 255 * Math.max(0, Math.min(x + 1, x1) - Math.max(x, x0));
          // (Between two windows the nearer one's edge counts.)
          if (cx * cy >= d[at] * d[at + 1] && (cx * cy > 0 || cx + cy > d[at] + d[at + 1])) { d[at] = cx; d[at + 1] = cy; }
        }
      }
    }
  }
  return d;
}

/** The row of a side's window layout, or -1. m: the side as render/buildings.js names it (1 north, 2 south, 4 west, 8 east). h: the height of the box that asks (the photos were read for one roof: a tower does not wear its lower wing's windows). */
export function layoutOf(fp, m, h = 0) {
  if (!(fp >= 0)) return -1;
  if (!KEYS) readSides();
  const row = find(KEYS, fp * 4 + (m === 8 ? 0 : m === 2 ? 1 : m === 4 ? 2 : 3));
  return row >= 0 && h && Math.abs(SIDE[row * FIELDS + 7] - h) > 3.5 ? -1 : row;
}
