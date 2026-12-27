// What the public domain photos and the city's survey say about the outside
// of each real Miami Beach building (docs/REAL_BUILDINGS.md "The walls"):
// wall color, storey height, window spacing, style, balconies, window shape. Read
// from the footprint id. Pure data access: no three.js, no DOM.
import { FACADE_CODES, SIDE_CODES, FIRST_FP, FIRST_SIDE_FP } from './facades.gen.js';

/** The kinds of window the photos tell apart. */
export const WIN_SMALL = 1, WIN_TALL = 2, WIN_WIDE = 3, WIN_RIBBON = 4, WIN_BANDS = 5, WIN_GLASS = 6, WIN_BARE = 7;

const DIGIT = new Int16Array(128);
for (let c = 35, k = 0; c < 127; c++) if (c !== 34 && c !== 92) DIGIT[c] = k++;

const FACADES = new Map();
{
  let p = 0, fp = FIRST_FP;
  const take = (n) => { let v = 0; for (let k = 0; k < n; k++) v = v * 90 + DIGIT[FACADE_CODES.charCodeAt(p++)]; return v; };
  const c8 = (v) => Math.round((v * 255) / 31);
  while (p < FACADE_CODES.length) {
    fp += take(2);
    const v = take(5), c = v & 0x7fff, s = (v >>> 15) & 31, b = (v >>> 20) & 15;
    FACADES.set(fp, {
      wall: c ? (c8(c >> 10) << 16) | (c8((c >> 5) & 31) << 8) | c8(c & 31) : -1, // -1: not seen in the sun
      storey: s ? 2.4 + s * 0.1 : 0, // m, 0: not known
      bay: b ? 1.8 + b * 0.4 : 0, // m from window to window, 0: not known
      arch: (v >>> 24) & 7, // world/buildlook.js ARCH_*, 0: not surveyed
      balconies: (v >>> 27) & 3, // 0 not known, 1 none, 2 on every floor
      win: v >>> 29, // WIN_*, 0: the game's own window
    });
  }
}

// Sides with a real window layout: key fp * 4 + side (0 east, 1 south, 2 west, 3 north) -> its place in LAYOUTS.
const SIDES = new Map();
/** { lo, w (m along the wall's axis: where the side starts, how long it is), s0, s1 (the part the photos saw), h (m from the roof to the lowest window's foot), wins: [x, top, wide, high, ...] (m along the side, m under the roof) } */
export const LAYOUTS = [];
{
  let p = 0, fp = FIRST_SIDE_FP;
  const take = (n) => { let v = 0; for (let k = 0; k < n; k++) v = v * 90 + DIGIT[SIDE_CODES.charCodeAt(p++)]; return v; };
  while (p < SIDE_CODES.length) {
    fp += take(2);
    const side = take(1), l = { lo: take(3) / 10 - 9000, w: take(2) / 10, s0: 0, s1: 0, h: 0, wins: [] };
    l.s0 = (take(1) * l.w) / 89; l.s1 = (take(1) * l.w) / 89;
    let y = 0, row = [];
    for (let n = take(1); n > 0; n--) {
      y += take(1) / 5;
      const high = take(1) / 10, m = take(1);
      if (m) { row = []; for (let k = 0; k < m; k++) row.push(take(2) / 10, take(1) / 10); }
      for (let k = 0; k < row.length; k += 2) l.wins.push(row[k], y, row[k + 1], high);
      l.h = Math.max(l.h, y + high);
    }
    SIDES.set(fp * 4 + side, LAYOUTS.length);
    LAYOUTS.push(l);
  }
}

// The layouts painted on one sheet, ATLAS texels a meter, each with a texel
// of wall round it (shelves, tallest first). l.u, l.v: its corner in texels.
export const ATLAS = 2, ATLAS_W = 2048;
export const atlasH = (() => {
  let x = 0, y = 0, shelf = 0;
  for (const l of LAYOUTS.slice().sort((a, b) => b.h - a.h || a.lo - b.lo)) {
    const w = Math.ceil(l.w * ATLAS) + 4, h = Math.ceil(l.h * ATLAS) + 4;
    if (x + w > ATLAS_W) { x = 0; y += shelf; shelf = 0; }
    l.u = x + 2; l.v = y + 2;
    x += w; shelf = Math.max(shelf, h);
  }
  return y + shelf;
})();

/** The sheet: two bytes a texel (how far a window covers it across, and up), so both edges stay sharp; ATLAS_W wide, `height` rows. */
export function paintLayouts(height) {
  const d = new Uint8Array(ATLAS_W * height * 2);
  for (const l of LAYOUTS) {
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

/** The row of a side's window layout, or -1. m: the side as render/buildings.js names it (1 north, 2 south, 4 west, 8 east). */
export function layoutOf(fp, m) {
  if (!(fp >= 0)) return -1;
  const r = SIDES.get(fp * 4 + (m === 8 ? 0 : m === 2 ? 1 : m === 4 ? 2 : 3));
  return r === undefined ? -1 : r;
}

/** The measured facade of a footprint, or null. */
export const facadeOf = (fp) => (fp >= 0 ? FACADES.get(fp) || null : null);
export const facadeCount = () => FACADES.size;
