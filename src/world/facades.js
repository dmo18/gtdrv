// What the public domain photos and the city's survey say about the outside
// of each real Miami Beach building (docs/REAL_BUILDINGS.md "The walls"):
// wall color, storey height, window spacing, style, balconies, window shape. Read
// from the footprint id. Pure data access: no three.js, no DOM.
import { FACADE_CODES } from './facades.gen.js';

/** The kinds of window the photos tell apart. */
export const WIN_SMALL = 1, WIN_TALL = 2, WIN_WIDE = 3, WIN_RIBBON = 4, WIN_BANDS = 5, WIN_GLASS = 6, WIN_BARE = 7;

const DIGIT = new Int16Array(128);
for (let c = 35, k = 0; c < 127; c++) if (c !== 34 && c !== 92) DIGIT[c] = k++;

const FACADES = new Map();
{
  let p = 0, fp = 0;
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

/** The measured facade of a footprint, or null. */
export const facadeOf = (fp) => (fp >= 0 ? FACADES.get(fp) || null : null);
export const facadeCount = () => FACADES.size;
