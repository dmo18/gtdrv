// What covers the ground of Miami Beach (docs/REAL_BUILDINGS.md "The
// ground"): lawn, planting, sand, asphalt, paving, courts on every 2 m, read
// from the public aerial photo by scripts/real-buildings/cover.py. Pure: no
// three.js, no DOM.
import { eachRealTree } from './realtrees.js';
import { COVER_X0, COVER_Z0, COVER_CELL, COVER_W, COVER_H, COVER_DATA } from './cover.gen.js';

/** The kinds of ground, in the order of the raster's values. */
export const COVER = Object.freeze({ paved: 0, asphalt: 1, lawn: 2, planting: 3, sand: 4, pavers: 5, court: 6, clay: 7 });
const SEG = 16;
let grid = null;

// The adaptive binary range decoder of cover.py `pack`.
function unpack() {
  const S = COVER_DATA, digit = (k) => { const c = S.charCodeAt(k); return c > 92 ? c - 36 : c - 35; };
  let sp = 0, bits = 0, have = 0;
  const byte = () => {
    while (have < 8) {
      if (sp < S.length) { bits = (bits << 13) | (digit(sp) * 91 + digit(sp + 1)); sp += 2; } else bits <<= 13;
      have += 13;
    }
    have -= 8;
    const v = (bits >>> have) & 255;
    bits &= (1 << have) - 1;
    return v;
  };
  const prob = new Uint16Array(2100).fill(2048);
  let code = 0, span = 0xffffffff;
  for (let k = 0; k < 4; k++) code = ((code << 8) | byte()) >>> 0;
  const bit = (ctx) => {
    const p = prob[ctx], cut = Math.imul(span >>> 12, p) >>> 0;
    let b = 0;
    if (code < cut) {
      span = cut;
      prob[ctx] = p + ((4096 - p) >> 5);
    } else {
      code = (code - cut) >>> 0;
      span = (span - cut) >>> 0;
      prob[ctx] = p - (p >> 5);
      b = 1;
    }
    while (span < 16777216) { code = ((code << 8) | byte()) >>> 0; span = (span << 8) >>> 0; }
    return b;
  };
  const W = COVER_W, H = COVER_H, out = new Uint8Array(W * H);
  let up = new Uint8Array(W + 2), cur = new Uint8Array(W + 2);
  const flags = new Uint8Array(Math.ceil(W / SEG) + 1);
  for (let j = 0; j < H; j++) {
    cur[0] = up[1];
    let prev = 1;
    for (let a = 1; a <= W; a += SEG) {
      const b = Math.min(a + SEG, W + 1), q = (a - 1) / SEG;
      const same = bit(prev * 4 + flags[q] * 2 + flags[q + 1]);
      flags[q] = prev = same;
      if (same) { for (let i = a; i < b; i++) cur[i] = up[i]; continue; }
      for (let i = a; i < b; i++) {
        const left = cur[i - 1], top = up[i], tr = up[i + 1], tl = up[i - 1];
        const ctx = 16 + 128 * left + (left === top ? 64 : 0) + (left === tl ? 32 : 0) + (left === tr ? 16 : 0) + (top === tr ? 8 : 0) + (top === tl ? 4 : 0);
        if (!bit(ctx)) { cur[i] = left; continue; }
        if (top !== left && !bit(ctx + 1)) { cur[i] = top; continue; }
        let n = 1;
        for (let k = 0; k < 3; k++) n = n * 2 + bit(2000 + left * 8 + n);
        cur[i] = n - 8;
      }
    }
    out.set(cur.subarray(1, W + 1), j * W);
    const t = up;
    up = cur;
    cur = t;
    cur[W + 1] = 0;
  }
  return out;
}

/** The raster: { x0, z0, cell, w, h, data } (data: a COVER value per cell, row by row). Unpacked on first use. */
export function coverGrid() {
  return grid || (grid = { x0: COVER_X0, z0: COVER_Z0, cell: COVER_CELL, w: COVER_W, h: COVER_H, data: unpack() });
}

/** The kind of ground at (x, z), or -1 outside the raster. */
export function coverAt(x, z) {
  const G = coverGrid(), i = Math.floor((x - G.x0) / G.cell), j = Math.floor((z - G.z0) / G.cell);
  return i < 0 || j < 0 || i >= G.w || j >= G.h ? -1 : G.data[j * G.w + i];
}

const SHARE = new Uint32Array(8);
/** How many cells of each kind lie in the box: a reused array of 8 counts. */
export function coverShare(x0, z0, x1, z1) {
  const G = coverGrid();
  SHARE.fill(0);
  const i0 = Math.max(0, Math.ceil((x0 - G.x0) / G.cell - 0.5)), i1 = Math.min(G.w - 1, Math.floor((x1 - G.x0) / G.cell - 0.5));
  const j0 = Math.max(0, Math.ceil((z0 - G.z0) / G.cell - 0.5)), j1 = Math.min(G.h - 1, Math.floor((z1 - G.z0) / G.cell - 0.5));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) SHARE[G.data[j * G.w + i]]++;
  return SHARE;
}

/** The kind most of the box is, or -1 outside the raster. */
export function coverMost(x0, z0, x1, z1) {
  const n = coverShare(x0, z0, x1, z1);
  let best = -1, most = 0;
  for (let k = 0; k < 8; k++) if (n[k] > most) { most = n[k]; best = k; }
  return best;
}

/** The lot type (world/lots.js) of a lot by what covers it: `type` as the rules have it, built: it holds a building. */
export function coverLotType(type, x0, z0, x1, z1, built) {
  if (type === 'verge' || type === 'wateredge' || type === 'beach' || type === 'airfield' || type === 'park') return type;
  const n = coverShare(x0, z0, x1, z1);
  let all = 0;
  for (let k = 0; k < 8; k++) all += n[k];
  if (!all) return type;
  if (n[COVER.sand] > all * 0.4 && n[COVER.sand] + n[COVER.planting] > all * 0.7) return 'beach';
  const green = n[COVER.lawn] + n[COVER.planting];
  if (green > all * 0.35) return built ? 'yard' : 'grass';
  if (n[COVER.asphalt] > all * 0.45) return 'carpark';
  return 'plaza';
}

const GROWS = new Set(['shrub', 'hedge', 'bed', 'rock']);
const DRAWN = new Set(['drive', 'path', 'loading']);
const ON_SAND = new Set(['umbrella', 'lounger', 'towel', 'lifeguard']);
/** Whether a lot feature (world/lots.js dressLot) stands on the ground it belongs on: plants on green, beach things on sand, cars and fences off the lawn's drive. */
export function coverFits(kind, x, z, heading, l) {
  if (DRAWN.has(kind) || kind === 'tree') return false; // (the real ones are in the raster, and in world/realtrees.js)
  const c = coverAt(x, z);
  if (c < 0) return true;
  if (ON_SAND.has(kind)) return c === COVER.sand;
  const green = c === COVER.lawn || c === COVER.planting;
  if (kind === 'shrub' || kind === 'rock') return green;
  if (kind === 'bay') return c === COVER.asphalt || c === COVER.paved;
  const long = GROWS.has(kind) || kind === 'fence' || kind === 'wall' || kind === 'gate';
  if (!long) return c !== COVER.sand;
  // A row: every 2 m of it.
  const ux = Math.cos(heading || 0), uz = Math.sin(heading || 0), n = Math.max(1, Math.round((l || 0) / 2));
  for (let k = 0; k <= n; k++) {
    const d = ((k / n) - 0.5) * (l || 0), q = coverAt(x + ux * d, z + uz * d), g = q === COVER.lawn || q === COVER.planting;
    if (GROWS.has(kind) ? !g : q === COVER.asphalt || q === COVER.sand) return false;
  }
  return true;
}

// A bit per cell of the raster with a tree trunk in it.
let trunkBits = null;
function trunks() {
  if (trunkBits) return trunkBits;
  const G = coverGrid();
  trunkBits = new Uint8Array((G.w * G.h + 7) >> 3);
  eachRealTree((x, z) => {
    const i = Math.floor((x - G.x0) / G.cell), j = Math.floor((z - G.z0) / G.cell), k = j * G.w + i;
    if (i >= 0 && j >= 0 && i < G.w && j < G.h) trunkBits[k >> 3] |= 1 << (k & 7);
  });
  return trunkBits;
}

/** Whether a parking bay (2.5 by 5 m, its row along x or z) with its middle at (x, z) lies on asphalt or paving, with no tree in it. */
export function bayFits(x, z, alongX) {
  const G = coverGrid(), T = trunks(), hx = alongX ? 1.25 : 2.5, hz = alongX ? 2.5 : 1.25;
  for (let j = Math.floor((z - hz - G.z0) / G.cell); j <= (z + hz - G.z0) / G.cell; j++) {
    for (let i = Math.floor((x - hx - G.x0) / G.cell); i <= (x + hx - G.x0) / G.cell; i++) {
      const k = j * G.w + i;
      if (i >= 0 && j >= 0 && i < G.w && j < G.h && T[k >> 3] & (1 << (k & 7))) return false;
    }
  }
  for (let k = -1; k <= 1; k++) {
    const c = coverAt(alongX ? x : x + k * 1.8, alongX ? z + k * 1.8 : z);
    if (c > COVER.asphalt) return false;
  }
  return true;
}
