// Turns each building footprint from the city data into a believable
// building: a facade style picked by district and height, a ground
// floor of shops, setbacks and rooftop plant on towers, porches on
// houses, roller doors on sheds. Everything lands in shared builders.
import { createRng } from '../core/rng.js';
import { SIDEWALK } from '../world/citygen.js';
import { SHOP_NAMES } from './textures.js';
import { lookOf, CROWN_LIT } from './miamilook.js';
import { floorsOf, useOf, USE_SHOP, USE_MIXED, USE_FOOD } from '../world/buildlook.js';
import { facadeOf, layoutOf, layoutAt, ATLAS } from '../world/facades.js';
import { parkDeck } from '../world/parkdecks.js';
import { softStrip } from './lotmesh.js';
import { LOW_ONLY } from './meshbuilder.js';

export function shade(hex, f) {
  const r = Math.min(255, ((hex >> 16) & 255) * f) | 0;
  const g = Math.min(255, ((hex >> 8) & 255) * f) | 0;
  const b = Math.min(255, (hex & 255) * f) | 0;
  return (r << 16) | (g << 8) | b;
}
export function mixHex(a, b, t) {
  const r = ((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * t;
  const g = ((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t;
  const bl = (a & 255) + ((b & 255) - (a & 255)) * t;
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl);
}

const AWNINGS = [0xb5382f, 0x2f6b4f, 0x2c4a7a, 0xe0b040, 0x6a2a4a, 0xd8d2c0, 0x1f6f78, 0xc86a2a];
const ROOFS = [0xb0614c, 0x868a92, 0x94705a, 0x6d8496, 0x63666c];
const ROOF_FLAT = [0x77736b, 0x56585c, 0x8f8c84, 0x6a6660];
const STONE = 0xb9b4a8;
const WHITE = 0xffffff;

// The four sides of a rectangle, each with a local frame: `a` runs
// along the wall (left to right seen from outside), `o` points out.
// m: 1 north, 2 south, 4 west, 8 east (matches building.street).
export function sidesOf(x0, z0, x1, z1) {
  return [
    { m: 2, ax: x0, az: z1, tx: 1, tz: 0, nx: 0, nz: 1, L: x1 - x0 },
    { m: 1, ax: x1, az: z0, tx: -1, tz: 0, nx: 0, nz: -1, L: x1 - x0 },
    { m: 8, ax: x1, az: z1, tx: 0, tz: -1, nx: 1, nz: 0, L: z1 - z0 },
    { m: 4, ax: x0, az: z0, tx: 0, tz: 1, nx: -1, nz: 0, L: z1 - z0 },
  ];
}
const px = (s, a, o) => s.ax + s.tx * a + s.nx * o;
const pz = (s, a, o) => s.az + s.tz * a + s.nz * o;

// Upright picture on a wall: from a0 to a1 along side s, `o` out from it.
function panel(b, s, a0, a1, y0, y1, o, color, r, sh = 1) {
  if (!r) return; // a picture the atlas could not hold draws nothing
  b.wall(px(s, a0, o), pz(s, a0, o), px(s, a1, o), pz(s, a1, o), y0, y1, color, r.u0, r.v0, r.u1, r.v1, sh);
}
// Axis-aligned box given in a side's frame.
function frameBox(b, s, a0, a1, o0, o1, y0, y1, color, top = color, s0 = 1, s1 = s0) {
  const xa = px(s, a0, o0), xb = px(s, a1, o1), za = pz(s, a0, o0), zb = pz(s, a1, o1);
  b.box(Math.min(xa, xb), Math.min(za, zb), Math.max(xa, xb), Math.max(za, zb), y0, y1, color, top, s0, s1);
}
// Wall section in a side's frame with explicit texture span.
function span(b, s, a0, a1, y0, y1, o, color, u0, v0, u1, v1, s0 = 1, s1 = s0) {
  b.wall(px(s, a0, o), pz(s, a0, o), px(s, a1, o), pz(s, a1, o), y0, y1, color, u0, v0, u1, v1, s0, s1);
}

// Windowed walls: a whole number of bays and floors on every side so
// windows are never cut off. The textures hold 4 bays by 4 floors.
// The texture repeats every whole unit, so whole-number offsets change
// nothing by day; the night shader reads them back as a building number
// (v / 64) and a wall number (u / 16), so each building and floor gets
// its own pattern of lit windows. Taken from the position, not the
// shared random stream, so the rest of the city is unchanged.
function facadeKey(x, z, k) {
  let h = (Math.round(x * 4) * 73856093) ^ (Math.round(z * 4) * 19349663) ^ (k * 83492791);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  return ((h ^ (h >>> 15)) >>> 0);
}
// lay: the building whose real window layouts (world/facades.js) go on the
// sides that have one, in the stucco builder layB: the texture coordinates then
// say which layout, how far along it and how far under the roof (u from
// 1024 up), and the window shader (nightlights.js) sets the windows.
function facadeWalls(fb, x0, z0, x1, z1, y0, y1, color, bay, floorH, rng, s0 = 1, s1 = 1, lay = null, layB = fb, skip = 0, low = 0) {
  const floors = Math.max(1, Math.round((y1 - y0) / floorH));
  const vo = rng.int(0, 3) / 4 + 64 * (facadeKey(x0, z0, Math.round(y0)) & 15);
  let k = 0;
  for (const s of sidesOf(x0, z0, x1, z1)) {
    const n = Math.max(1, Math.round(s.L / bay));
    const uo = rng.int(0, 3) / 4 + 16 * (facadeKey(x1, z1, ++k) & 63);
    if (skip & s.m) continue; // (a single tall shop floor: tower)
    // A side with no shop: its windows go down to the ground floor.
    const yb = low & s.m ? 0.16 : y0, nf = low & s.m ? Math.max(1, Math.round((y1 - yb) / floorH)) : floors;
    const row = lay ? layoutOf(lay.fp, s.m, lay.h) : -1;
    if (row >= 0) {
      const l = layoutAt(row), c = s.nx ? s.az : s.ax, d = s.nx ? s.tz : s.tx;
      const a0 = Math.min(l.w, Math.max(0, c - l.lo)), a1 = Math.min(l.w, Math.max(0, c + d * s.L - l.lo));
      // (A box on the part of the side that no photo saw keeps the plain picture.)
      if (Math.min(l.s1, Math.max(a0, a1)) - Math.max(l.s0, Math.min(a0, a1)) > 0.5 * Math.abs(a1 - a0)) {
        const u = 1024 + l.u / 8 / ATLAS, v = l.v / 8 / ATLAS, t0 = Math.max(0, lay.h - y1), t1 = Math.min(l.h + 0.5, lay.h - yb);
        if (t1 > t0 + 0.1) span(layB, s, 0, s.L, lay.h - t1, y1, 0, color, u + a0 / 8, v + t1 / 8, u + a1 / 8, v + t0 / 8, s0, s1);
        const foot = Math.min(y1, lay.h - Math.max(t1, t0));
        // Under the lowest window: plain wall (the sheet's edge row, stretched).
        if (foot > yb + 0.05) span(layB, s, 0, s.L, yb, foot, 0, color, u + a0 / 8, v + (l.h + 0.5) / 8, u + a1 / 8, v + (l.h + 0.5) / 8, s0, s1);
        continue;
      }
    }
    span(fb, s, 0, s.L, yb, y1, 0, color, uo, vo, uo + n / 4, vo + nf / 4, s0, s1);
  }
  return floors;
}

// Rooftop pools: the pool the map puts on this box (city.roofPools,
// OpenStreetMap leisure=swimming_pool), else, only on a map with no pools
// at all (a test or stand-in city), POOL_SHARE % of the flat-roofed beach
// blocks 15 to 120 m tall. Where the map has pools, a roof without one
// stays without.
const POOL_SHARE = 8;
function roofPool(C, b, h) {
  const RP = C.city && C.city.roofPools;
  if (RP && C.city.pools && C.city.pools.length) return RP.get(b) || 0;
  return b.district === 'beach' && h >= 15 && h <= 120 && ((b.vseed >>> 9) % 100) < POOL_SHARE;
}

// Flat roof sunk behind a parapet, with plant on top. The cornice band
// and the roof plant (bulkhead, air handlers, penthouse, tank) are Normal
// and High detail (builder tier 1): the Low tier's draw range ends before
// them (120k triangles); the roof and its parapet stay on every tier.
function flatRoof(C, b, x0, z0, x1, z1, y, capColor, rng, opts = {}) {
  const P = C.plain.at((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
  const PN = C.plain.at((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 1);
  const e = opts.cornice || 0;
  const drop = 0.7, pw = 0.35;
  const pickRoof = rng.pick(ROOF_FLAT);
  const roofCol = opts.roofCol || pickRoof;
  // Low draws a bare roof at the parapet's top in place of the sunk roof,
  // its inner walls and the parapet cap (18 triangles to 2; seen from the
  // street, neither shows): not where something stands on the sunk roof
  // on every tier (a pool, a mast) or on the parapet (coping, railing).
  const bare = !opts.pool && !opts.mast && !opts.tile && !opts.rail;
  const PS = bare ? PN : P;
  if (bare) C.plain.at((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, LOW_ONLY).flat(x0, z0, x1, z1, y, roofCol, 0.9);
  PS.flat(x0 + pw, z0 + pw, x1 - pw, z1 - pw, y - drop, roofCol, 0.9);
  PS.innerWalls(x0 + pw, z0 + pw, x1 - pw, z1 - pw, y - drop, y, capColor, 0.55, 0.85);
  PS.ring(x0 - e, z0 - e, x1 + e, z1 + e, pw + e, y, capColor);
  if (e > 0) PN.walls(x0 - e, z0 - e, x1 + e, z1 + e, y - 0.6, y, capColor, 1, 1, 0.8, 1);
  if (opts.tile) tileCoping(C, b, x0 - e, z0 - e, x1 + e, z1 + e, y, opts.tile);
  if (opts.rail) railing(C, b, x0 + 0.1, z0 + 0.1, x1 - 0.1, z1 - 0.1, y, 1.0);
  const w = x1 - x0, d = z1 - z0;
  const ry = y - drop;
  if (Math.min(w, d) < 7) return;
  if (opts.plant && Math.min(w, d) > 16) {
    // Mechanical penthouse behind louvred screens.
    const ix = w * 0.28, iz = d * 0.28;
    PN.box(x0 + ix, z0 + iz, x1 - ix, z1 - iz, ry, ry + 4.2, shade(capColor, 0.86), 0x8c8e90, 0.75, 1);
    PN.walls(x0 + ix - 0.1, z0 + iz - 0.1, x1 - ix + 0.1, z1 - iz + 0.1, ry + 3.6, ry + 4.4, capColor, 1, 1, 1, 1);
  }
  // Stair bulkhead in a corner.
  const bx = rng.chance(0.5) ? x0 + 1.4 : x1 - 4.6, bz = rng.chance(0.5) ? z0 + 1.4 : z1 - 5.2;
  PN.box(bx, bz, bx + 3.2, bz + 3.8, ry, ry + 2.7, shade(capColor, 0.85), shade(roofCol, 0.9), 0.7, 1);
  // A pool deck (condos and hotels: the roof of Miami from the air) on the
  // half away from the bulkhead. PD: the deck box (no deck: an empty box).
  const PD = POOL_DECK;
  PD[0] = PD[2] = 0;
  if (opts.pool && typeof opts.pool === 'object') mapPool(C, b, x0, z0, x1, z1, ry, opts.pool, PD);
  else if (opts.pool && !opts.plant && Math.min(w, d) >= 10) poolDeck(C, b, x0, z0, x1, z1, ry, bx, bz, PD);
  // Air handlers.
  const n = Math.min(5, Math.max(1, Math.floor((w * d) / 150)));
  for (let i = 0; i < n; i++) {
    const ax = rng.range(x0 + 1.5, x1 - 4), az = rng.range(z0 + 1.5, z1 - 3.5);
    if (ax < bx + 3.6 && ax + 2.2 > bx - 0.4 && az < bz + 4.2 && az + 1.5 > bz - 0.4) continue;
    const aw = rng.range(1.6, 2.4), ad = rng.range(1.2, 1.6), ah = rng.range(0.9, 1.5);
    if (ax < PD[2] && ax + aw > PD[0] && az < PD[3] && az + ad > PD[1]) continue;
    PN.box(ax, az, ax + aw, az + ad, ry, ry + ah, 0xb4b6b8, 0x8e9092, 0.65, 1);
  }
  if (opts.tank && Math.min(w, d) > 11) {
    // Timber water tank on legs.
    const tx = (x0 + x1) / 2 + rng.range(-2, 2), tz = (z0 + z1) / 2 + rng.range(-2, 2);
    for (const [ox, oz] of [[-0.9, -0.9], [0.9, -0.9], [0.9, 0.9], [-0.9, 0.9]]) PN.box(tx + ox - 0.08, tz + oz - 0.08, tx + ox + 0.08, tz + oz + 0.08, ry, ry + 1.8, 0x3c3c40);
    PN.cyl(tx, tz, ry + 1.8, ry + 4.3, 1.45, 1.45, 8, 0x7a5a40, false, 0.75, 1);
    PN.cyl(tx, tz, ry + 4.3, ry + 5.2, 1.6, 0.05, 8, 0x4c4a48);
  }
  if (opts.mast) {
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, mh = opts.mast;
    P.box(mx - 2.2, mz - 2.2, mx + 2.2, mz + 2.2, ry, ry + 3.4, 0x8c9096, 0x6c7076, 0.7, 1);
    P.cyl(mx, mz, ry + 3.4, ry + 3.4 + mh, 0.22, 0.06, 5, 0xd8d8d8);
    C.glows.push({ x: mx, y: ry + 3.5 + mh, z: mz, r: 1, g: 0.12, b: 0.08, size: 2.6 });
    C.glow.at(mx, mz).box(mx - 0.15, mz - 0.15, mx + 0.15, mz + 0.15, ry + 3.3 + mh, ry + 3.6 + mh, 0xff3020);
  }
}

// A rooftop pool deck: pale pavers, a turquoise pool with a coping, and
// (Normal and High) loungers and an umbrella. On the half of the roof
// (along its long side) away from the stair bulkhead at bx, bz. out:
// the deck box [x0, z0, x1, z1]. The water and deck are on every tier:
// they are what the roof shows from the air.
const POOL_DECK = new Float64Array(4);
const POOL_WATER = 0x35c6cf, POOL_DEEP = 0x1f9fb4, DECK = 0xe8dcc6, COPING = 0xf4efe4;
const LOUNGER = [0xf4efe4, 0xff8a2b, 0x19c3c0, 0xffd23f];
// A pool from the map (city.roofPools, its box q) on this roof: the
// pool where it is, cut to the roof 0.8 m in from the parapet, a deck
// 1.5 m round it, loungers along its longer side where the deck has room.
function mapPool(C, b, x0, z0, x1, z1, ry, q, out) {
  const P = C.plain.at((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
  const PN = C.plain.at((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 1);
  const px0 = Math.max(q.x0, x0 + 0.8), pz0 = Math.max(q.z0, z0 + 0.8), px1 = Math.min(q.x1, x1 - 0.8), pz1 = Math.min(q.z1, z1 - 0.8);
  if (px1 - px0 < 1.5 || pz1 - pz0 < 1.5) return;
  const dx0 = Math.max(px0 - 1.5, x0 + 0.4), dz0 = Math.max(pz0 - 1.5, z0 + 0.4), dx1 = Math.min(px1 + 1.5, x1 - 0.4), dz1 = Math.min(pz1 + 1.5, z1 - 0.4);
  out[0] = dx0; out[1] = dz0; out[2] = dx1; out[3] = dz1;
  const y = ry + 0.12;
  P.flat(dx0, dz0, dx1, dz1, y, DECK, 0.95);
  P.flat(px0 - 0.3, pz0 - 0.3, px1 + 0.3, pz1 + 0.3, y + 0.03, COPING, 1);
  P.flat(px0, pz0, px1, pz1, y + 0.05, (b.vseed & 16) ? POOL_WATER : POOL_DEEP, 1);
  const col = LOUNGER[(b.vseed >>> 6) & 3];
  const alongX = px1 - px0 >= pz1 - pz0, len = alongX ? px1 - px0 : pz1 - pz0;
  const n = Math.min(5, Math.floor(len / 2.2));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    if (alongX) {
      const lx = px0 + t * len, lz = pz1 + 0.6;
      if (lz + 1.9 > z1 - 0.4) break;
      PN.box(lx - 0.33, lz, lx + 0.33, lz + 1.9, y, y + 0.35, col, col, 0.9, 1);
    } else {
      const lz = pz0 + t * len, lx = px1 + 0.6;
      if (lx + 1.9 > x1 - 0.4) break;
      PN.box(lx, lz - 0.33, lx + 1.9, lz + 0.33, y, y + 0.35, col, col, 0.9, 1);
    }
  }
}
// A pool on the ground (city.pools, roof null): a pale coping and the
// water, just over the lot ground (the lot's own features keep off it,
// world/lots.js clearPools).
export function groundPool(C, q) {
  const cx = (q.x0 + q.x1) / 2, cz = (q.z0 + q.z1) / 2;
  const P = C.plain.at(cx, cz);
  const v = (Math.floor(cx * 7.3) ^ Math.floor(cz * 3.1)) & 1;
  P.flat(q.x0 - 0.6, q.z0 - 0.6, q.x1 + 0.6, q.z1 + 0.6, 0.07, COPING, 1);
  P.flat(q.x0, q.z0, q.x1, q.z1, 0.09, v ? POOL_WATER : POOL_DEEP, 1);
}
function poolDeck(C, b, x0, z0, x1, z1, ry, bx, bz, out) {
  const P = C.plain.at((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
  const PN = C.plain.at((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 1);
  const w = x1 - x0, d = z1 - z0, alongX = w >= d;
  // The deck: the half away from the bulkhead, 1.2 m in from the parapet.
  let dx0, dz0, dx1, dz1;
  if (alongX) {
    const west = bx > (x0 + x1) / 2;
    dx0 = west ? x0 + 1.2 : (x0 + x1) / 2 + 0.5; dx1 = west ? (x0 + x1) / 2 - 0.5 : x1 - 1.2;
    dz0 = z0 + 1.2; dz1 = z1 - 1.2;
  } else {
    const north = bz > (z0 + z1) / 2;
    dz0 = north ? z0 + 1.2 : (z0 + z1) / 2 + 0.5; dz1 = north ? (z0 + z1) / 2 - 0.5 : z1 - 1.2;
    dx0 = x0 + 1.2; dx1 = x1 - 1.2;
  }
  out[0] = dx0; out[1] = dz0; out[2] = dx1; out[3] = dz1;
  const y = ry + 0.12;
  P.flat(dx0, dz0, dx1, dz1, y, DECK, 0.95);
  // The pool: a long rectangle down the deck's long axis, 1.5 m of deck round it.
  const dw = dx1 - dx0, dd = dz1 - dz0;
  const pl = Math.min(14, (dw >= dd ? dw : dd) - 3), pw = Math.min(5, (dw >= dd ? dd : dw) * 0.45);
  if (pl < 4 || pw < 2.2) return;
  const cx = (dx0 + dx1) / 2, cz = (dz0 + dz1) / 2;
  const hx = dw >= dd ? pl / 2 : pw / 2, hz = dw >= dd ? pw / 2 : pl / 2;
  P.flat(cx - hx - 0.35, cz - hz - 0.35, cx + hx + 0.35, cz + hz + 0.35, y + 0.03, COPING, 1);
  P.flat(cx - hx, cz - hz, cx + hx, cz + hz, y + 0.05, (b.vseed & 16) ? POOL_WATER : POOL_DEEP, 1);
  // Loungers in a row along one long side of the pool, and an umbrella.
  const col = LOUNGER[(b.vseed >>> 6) & 3];
  const n = Math.min(5, Math.floor(pl / 2.2));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n - 0.5;
    if (dw >= dd) {
      const lx = cx + t * pl, lz = cz + hz + 0.9;
      if (lz + 1.9 > dz1) break;
      PN.box(lx - 0.33, lz, lx + 0.33, lz + 1.9, y, y + 0.35, col, col, 0.9, 1);
    } else {
      const lz = cz + t * pl, lx = cx + hx + 0.9;
      if (lx + 1.9 > dx1) break;
      PN.box(lx, lz - 0.33, lx + 1.9, lz + 0.33, y, y + 0.35, col, col, 0.9, 1);
    }
  }
  const ux = dw >= dd ? cx - pl / 2 + 0.5 : cx + hx + 1.6, uz = dw >= dd ? cz + hz + 1.6 : cz - pl / 2 + 0.5;
  if (ux < dx1 && uz < dz1) {
    PN.cyl(ux, uz, y, y + 2.2, 0.04, 0.04, 4, 0xe8e8e8);
    PN.cyl(ux, uz, y + 2.0, y + 2.45, 1.3, 0.05, 6, (b.vseed & 32) ? 0xff5e5b : 0xffd23f);
  }
}

const SHOP_MIN = 3.3; // m: the lowest shop floor with another floor over it
/**
 * The street floor of a box: { gf: its height, m; single: no floor over it }. A low building is one tall shop
 * floor under a parapet, not two squashed ones (the real shops of Alton Road are 4 to 6 m tall).
 */
export function streetFloor(b, style) {
  const h = b.h, full = style === 'glass' ? 5.2 : 4.2;
  const lv = b.tags ? b.tags.lv || floorsOf(b.tags) : 0;
  const single = h < (lv >= 2 ? 5.4 : 5.9) || (lv === 1 && h < 8);
  return { gf: Math.min(full, single ? h - Math.min(0.5, h * 0.15) : Math.max(h * 0.45, Math.min(SHOP_MIN, h - 2.4))), single };
}
const AWNING_LOW = 2.35; // m: the lowest eave of an awning, over a walker's head
/** Heights over a shop floor `gf` tall: the awning's eave and top, and the sign's foot for a sign `h` tall. */
export function shopHeights(gf, h, out = {}) {
  out.eave = Math.max(AWNING_LOW, gf - 1.85);
  out.top = out.eave + 0.6;
  out.sign = Math.max(gf - 0.12 - h, out.top + 0.05);
  return out;
}
const SHOP_Y = { eave: 0, top: 0, sign: 0 };

// Shop signs and awnings along one street-facing side.
function shopRow(C, b, s, gf, rng) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const D = C.detail.at(cx, cz), P = C.plain.at(cx, cz);
  const n = Math.max(1, Math.floor(s.L / 8));
  const slot = s.L / n;
  for (let i = 0; i < n; i++) {
    const mid = (i + 0.5) * slot;
    if (rng.chance(0.82)) {
      const w = Math.min(5.6, slot - 1.6), h = Math.min(1.05, w / 4);
      const r = C.R['sign' + rng.int(0, SHOP_NAMES.length - 1)];
      // (On a low shop the sign stands up to its parapet.)
      const y = Math.min(shopHeights(gf, h, SHOP_Y).sign, b.h + 0.35 - h);
      panel(D, s, mid - w / 2, mid + w / 2, y, y + h, 0.1, WHITE, r);
    }
    if (rng.chance(0.45) && b.h >= AWNING_LOW + 0.7) {
      const w = Math.min(slot - 1.2, 6.5), col = rng.pick(AWNINGS);
      const a0 = mid - w / 2, a1 = mid + w / 2, yB = shopHeights(gf, 0, SHOP_Y).eave, yT = SHOP_Y.top, out = 1.25;
      const k = Math.hypot(out, yT - yB);
      const ny = out / k, nh = (yT - yB) / k;
      // Sloping top, its underside, the front valance and the two cheeks.
      P.quad(px(s, a0, out), yB, pz(s, a0, out), px(s, a1, out), yB, pz(s, a1, out), px(s, a1, 0.02), yT, pz(s, a1, 0.02), px(s, a0, 0.02), yT, pz(s, a0, 0.02), col, s.nx * nh, ny, s.nz * nh);
      P.quad(px(s, a1, out), yB, pz(s, a1, out), px(s, a0, out), yB, pz(s, a0, out), px(s, a0, 0.02), yT, pz(s, a0, 0.02), px(s, a1, 0.02), yT, pz(s, a1, 0.02), shade(col, 0.5), -s.nx * nh, -ny, -s.nz * nh);
      span(P, s, a0, a1, yB - 0.22, yB, out, shade(col, 0.85), 0, 0, 1, 1);
      P.tri(px(s, a1, out), yB, pz(s, a1, out), px(s, a1, 0.02), yB, pz(s, a1, 0.02), px(s, a1, 0.02), yT, pz(s, a1, 0.02), shade(col, 0.8), s.tx, 0, s.tz);
      P.tri(px(s, a0, 0.02), yB, pz(s, a0, 0.02), px(s, a0, out), yB, pz(s, a0, out), px(s, a0, 0.02), yT, pz(s, a0, 0.02), shade(col, 0.8), -s.tx, 0, -s.tz);
    }
  }
}

function tower(C, b) {
  const rng = createRng(b.vseed);
  const { x0, z0, x1, z1, h } = b;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const P = C.plain.at(cx, cz);
  // The real Miami map: a look from the neighborhood (miamilook.js).
  const L = lookOf(C.city, b);
  const style = L ? L.style : b.style;
  const F = C[style].at(cx, cz);
  const minDim = Math.min(x1 - x0, z1 - z0);
  // A box behind a street front (world/sbfronts.js): the front draws the
  // relief, deco and balconies; the building wears the front's colors.
  const FR = C.city && C.city.frontBoxes ? C.city.frontBoxes.get(b) : null;
  const fronted = !!FR;
  const tint = FR && FR.recipe ? FR.recipe.body : L ? L.tint : b.tint;
  const bay = realBay(b) || (style === 'glass' ? 3 : style === 'office' ? 3.4 : style === 'stucco' || style === 'havana' ? 3.6 : 3.1);
  const floorH = realFloorH(b, style === 'glass' ? 3.7 : style === 'office' ? 3.5 : style === 'havana' ? 3.6 : 3.25);
  const trim = FR && FR.recipe ? FR.recipe.trim : L ? L.trim : style === 'glass' ? 0x7c8288 : style === 'brick' ? STONE : style === 'stucco' ? mixHex(tint, WHITE, 0.6) : mixHex(tint, 0xc0c0c0, 0.5);

  // Downtown towers on the real map: their own skyline kit (skyTower).
  if (L && L.tower && !fronted && !L.roofShape) {
    skyTower(C, b, L, rng);
    if (b.billboard) billboard(C, b, h);
    return;
  }

  // Ground floor: shopfronts onto streets, blank service walls behind.
  // (Miami Beach deco: lobby and shop glass on every side that faces a street.)
  const decoMask = L && L.deco && !fronted ? decoSides(C.city, b, DECO_RUNS) : 0;
  const S = C.shopfront.at(cx, cz);
  // The sides with a shop or lobby front: they set the height of the street floor (streetFloor). A single
  // tall shop floor covers those sides only; the others, and boxes without a shop, keep their windows (gf).
  let glazed = 0;
  if (!b.foot) for (const s of sidesOf(x0, z0, x1, z1)) if (s.L >= 5 && (((b.street & s.m) && b.block >= 0) || (decoMask & s.m))) glazed |= s.m;
  const floor = streetFloor(b, style), single = glazed && floor.single ? glazed : 0;
  const gf = glazed && !single ? floor.gf : Math.min(style === 'glass' ? 5.2 : 4.2, h * 0.45), sf = single ? floor.gf : gf;
  // A part standing inside a lower part's box (b.foot): no ground floor,
  // its walls start on the lower part's roof.
  const foot = b.foot || 0;
  let sideK = -1, low = 0;
  if (!foot) for (const s of sidesOf(x0, z0, x1, z1)) {
    sideK++;
    const shops = (b.street & s.m) && s.L >= 5 && b.block >= 0;
    if (!shops && (decoMask & s.m) && s.L >= 5) {
      const n = Math.max(1, Math.round(s.L / 4));
      const uo = rng.int(0, 3) / 4;
      span(S, s, 0, s.L, 0.16, sf, 0, trim, uo, 0, uo + n / 4, 1, 0.68, 1);
    } else if (shops) {
      const n = Math.max(1, Math.round(s.L / 4));
      const uo = rng.int(0, 3) / 4;
      span(S, s, 0, s.L, 0.16, sf, 0, trim, uo, 0, uo + n / 4, 1, 0.68, 1);
      shopRow(C, b, s, sf, rng);
    } else if (((decoMask >> 8) & s.m) && !(decoMask & s.m)) {
      span(P, s, 0, s.L, 0.16, gf, 0, L ? shade(tint, 0.86) : shade(trim, 0.72), 0, 0, 1, 1, 0.55, 0.92);
      // A blank deco wall with open ground in front (no street, no
      // neighbor): now and then a painted mural (look pass 2026-12-18).
      mural(C, b, s, DECO_RUNS[2 * sideK], DECO_RUNS[2 * sideK + 1], gf, cx, cz);
    } else low |= s.m; // (facadeWalls)
  }
  // The belt course over the ground floor: Normal and High detail (tier 1, see flatRoof).
  if (!foot && !single && (style === 'brick' || style === 'stucco' || style === 'havana')) C.plain.at(cx, cz, 1).walls(x0 - 0.12, z0 - 0.12, x1 + 0.12, z1 + 0.12, gf - 0.05, gf + 0.3, trim, 1, 1, 0.85, 1);
  if (L && !fronted && !foot) groundFloor(C, b, L, style, gf, trim, tint, rng);

  // Upper storeys, stepping back on tall towers.
  const tiers = [];
  if (h > 45 && minDim > 17 && (style === 'glass' || style === 'office')) {
    const i1 = rng.range(2, 3.4), i2 = i1 + rng.range(1.6, 3);
    const y1 = h * rng.range(0.5, 0.68), y2 = h * rng.range(0.84, 0.93);
    tiers.push({ i: 0, y0: gf, y1 });
    if (minDim - 2 * i2 > 8 && rng.chance(0.75)) tiers.push({ i: i1, y0: y1, y1: y2 }, { i: i2, y0: y2, y1: h });
    else tiers.push({ i: i1, y0: y1, y1: h });
  } else tiers.push({ i: 0, y0: Math.max(gf, Math.min(foot, h - 1)), y1: h });

  let floors = 1;
  tiers.forEach((t, k) => {
    const ax0 = x0 + t.i, az0 = z0 + t.i, ax1 = x1 - t.i, az1 = z1 - t.i;
    // Over a single shop floor: the parapet wall, no windows.
    if (single) for (const s of sidesOf(ax0, az0, ax1, az1)) if (single & s.m) span(P, s, 0, s.L, sf, t.y1, 0, tint, 0, 0, 1, 1, 1, 1);
    floors = facadeWalls(F, ax0, az0, ax1, az1, t.y0, t.y1, tint, bay, floorH, rng, k === 0 ? 1 : 0.8, 1, (style === 'stucco' || style === 'havana' || style === 'office') && !fronted ? b : null, C.stucco.at(cx, cz), single, k === 0 ? low : 0);
    if (L && !fronted) relief(C, b, L, style, ax0, az0, ax1, az1, t.y0, t.y1, floors, bay, trim, tint, k === 0);
    if (k < tiers.length - 1) {
      const nx = tiers[k + 1].i - t.i;
      P.ring(ax0, az0, ax1, az1, nx + 0.05, t.y1, L ? L.roof : rng.pick(ROOF_FLAT), 1, 0.6);
      P.walls(ax0 - 0.08, az0 - 0.08, ax1 + 0.08, az1 + 0.08, t.y1 - 0.4, t.y1 + 0.25, trim, 1, 1, 0.9, 1);
      if (L) railing(C, b, ax0 + nx, az0 + nx, ax1 - nx, az1 - nx, t.y1, 1.05);
    } else if (L && L.roofShape) {
      shapedRoof(C, b, ax0, az0, ax1, az1, t.y1, L.roofShape, L.roofH, roofTone(L, b), tint);
    } else if (L && L.tile && minDim < 16 && h < 16) {
      hipRoof(C, b, ax0, az0, ax1, az1, t.y1, terracotta(b), trim);
    } else {
      flatRoof(C, b, ax0, az0, ax1, az1, t.y1, trim, rng, {
        cornice: style === 'brick' ? 0.28 : style === 'stucco' || style === 'havana' ? 0.15 : 0.04,
        tank: (style === 'brick' && h < 40 && rng.chance(0.5)) || (L && h > 12 && h < 45 && (b.vseed & 7) === 3),
        mast: h > 72 ? h * rng.range(0.1, 0.2) : 0,
        roofCol: L ? L.roof : 0,
        tile: L && L.tile ? terracotta(b) : 0,
        rail: L && h >= 20 && !L.tile,
        plant: L && h > 45,
        pool: roofPool(C, b, h),
      });
    }
  });
  if (L && L.deco && !fronted) deco(C, b, L, sf, h, single ? 0 : floors, trim, tint, decoMask, DECO_RUNS);
  if (L && L.balconies && !fronted && !single) balconies(C, b, L, tiers, gf, h, floors, trim);

  // Hotel balconies with solid white fronts.
  if (style === 'stucco' && !L && !fronted) {
    const fh = (h - gf) / floors;
    const sides = sidesOf(x0, z0, x1, z1).filter((s) => s.L >= 8 && (b.street ? b.street & s.m : s.m === 2));
    const col = mixHex(tint, WHITE, 0.75);
    for (const s of sides.slice(0, 2)) {
      for (let f = 1; f < Math.min(floors, 10); f++) {
        const y = gf + f * fh, a0 = 0.9, a1 = s.L - 0.9, o = 1.15;
        span(P, s, a0, a1, y - 0.12, y + 1.0, o, col, 0, 0, 1, 1, 0.9, 1);
        P.wall(px(s, a1, o - 0.08), pz(s, a1, o - 0.08), px(s, a0, o - 0.08), pz(s, a0, o - 0.08), y, y + 1.0, shade(col, 0.8));
        P.wall(px(s, a1, o), pz(s, a1, o), px(s, a1, 0), pz(s, a1, 0), y - 0.12, y + 1.0, shade(col, 0.92));
        P.wall(px(s, a0, 0), pz(s, a0, 0), px(s, a0, o), pz(s, a0, o), y - 0.12, y + 1.0, shade(col, 0.92));
        // Slab underside (seen from the street) and top.
        P.quad(px(s, a0, 0), y - 0.12, pz(s, a0, 0), px(s, a1, 0), y - 0.12, pz(s, a1, 0), px(s, a1, o), y - 0.12, pz(s, a1, o), px(s, a0, o), y - 0.12, pz(s, a0, o), shade(col, 0.6), 0, -1, 0);
        P.quad(px(s, a0, o), y, pz(s, a0, o), px(s, a1, o), y, pz(s, a1, o), px(s, a1, 0), y, pz(s, a1, 0), px(s, a0, 0), y, pz(s, a0, 0), shade(col, 0.75), 0, 1, 0);
      }
    }
  }

  if (b.billboard) billboard(C, b, h);
}

// ---- Downtown towers (L.tower, miamilook.js) ----------------------------
// A modern glass skyline: lobby and shop glass on the street sides under
// a white slab band, a podium the tower steps in from, setbacks,
// chamfered or rounded corners on lone glass towers, wrap-round
// balconies (white slab edges, glass rails) on residential glass, and a
// crown (roof plant and antennas, a glass lantern, a stepped glass
// crown, a glass crown screen or a spire) with a band of light in a
// brand color: lit at night, and glow points carry it across the city.
// The shape is a pure function of the box and its look (towerPlan), so
// the far level (realcity.js) draws the same silhouette.

// The floor height a facade's window rows follow: the map's own floor
// count where it has one (OSM building:levels, b.tags.lv), so a 12 story
// hotel shows 12 rows of windows; else the style's usual height (0.48.2).
export function realFloorH(b, def) {
  // (The storey the photos show, else the map's levels, else the county record's floor count.)
  const fc = b ? facadeOf(b.fp) : null;
  if (fc && fc.storey) return fc.storey;
  const lv = b && b.tags ? b.tags.lv || floorsOf(b.tags) : 0;
  if (!(lv >= 2) || !(b.h > 0)) return def;
  const f = (b.h - (b.foot > 0 ? b.foot : 0)) / lv;
  return f >= 2.7 && f <= 4.8 ? f : def;
}
/** Whether a side of the building shows its real window layout (no ledges are drawn across it). */
const hasLayout = (b) => [8, 4, 2, 1].some((m) => layoutOf(b.fp, m, b.h) >= 0);
/** The real distance from window to window, or 0 (world/facades.js). */
const realBay = (b) => { const f = facadeOf(b.fp); return f ? f.bay : 0; };
const TOWER_RUNS = new Float32Array(8);
const PODIUM = [0xd8d4cc, 0xcfd2d4, 0xe2ddd2, 0xbfc4c8];
const GRANITE = 0x4c5056;

// Tiers ({ i inset, y0, y1, pod }), ground floor height, corner radius
// (rc, nseg segments a corner) and crown sizes of a tower box.
export function towerPlan(b, L) {
  const rng = createRng((b.vseed ^ 0x7a3c19) >>> 0);
  const { x0, z0, x1, z1, h } = b;
  const glass = L.style === 'glass';
  const floorH = realFloorH(b, glass ? 3.7 : L.style === 'office' ? 3.5 : 3.25);
  const minDim = Math.min(x1 - x0, z1 - z0);
  const gf = Math.min(glass ? 5.6 : 4.8, h * 0.3);
  const tiers = [];
  // A part on a lower part's roof (b.foot): its walls start there.
  let y = b.foot > gf && b.foot < h - 1 ? b.foot : gf, i = 0;
  if (L.podium) {
    const top = Math.min(h * 0.32, gf + L.podium * 3.4);
    tiers.push({ i: 0, y0: gf, y1: top, pod: true });
    y = top;
    i = Math.min(4.5, minDim * 0.14);
  }
  const ia = i + rng.range(2, 3.2), ib = ia + rng.range(1.6, 2.6);
  if (L.setback && minDim - 2 * ib > 10) {
    const ya = y + (h - y) * rng.range(0.55, 0.7), yb = y + (h - y) * rng.range(0.82, 0.9);
    tiers.push({ i, y0: y, y1: ya, pod: false }, { i: ia, y0: ya, y1: yb, pod: false }, { i: ib, y0: yb, y1: h, pod: false });
  } else tiers.push({ i, y0: y, y1: h, pod: false });
  const t = tiers[tiers.length - 1];
  const m = Math.min(x1 - x0, z1 - z0) - 2 * t.i;
  const rc = L.corner === 1 ? Math.min(3.2, m * 0.16) : L.corner === 2 ? Math.min(7, m * 0.24) : 0;
  // The lantern a squarish block on the middle of the roof (an
  // elongated roof keeps some length), the second step 60 % of it.
  const w = x1 - x0 - 2 * t.i, d = z1 - z0 - 2 * t.i;
  const f1 = L.crown === 4 ? 0.42 : 0.62;
  const lw = Math.min(w, m * 1.4) * f1, ld = Math.min(d, m * 1.4) * f1;
  const crown = { kind: L.crown, kx1: (w - lw) / 2, kz1: (d - ld) / 2, h1: floorH * (2 + rng.int(0, 1)), kx2: (w - lw * 0.6) / 2, kz2: (d - ld * 0.6) / 2, h2: floorH * 2, spire: 0 };
  if (crown.kind === 3) crown.h1 = floorH * (L.crownH || 2);
  if (crown.kind === 4) { crown.h1 = floorH * 1.5; crown.spire = Math.min(60, h * rng.range(0.12, 0.2)); }
  if (m < 12 && (crown.kind === 1 || crown.kind === 2 || crown.kind === 4)) crown.kind = L.solo ? 3 : 0;
  return { gf, floorH, tiers, rc, nseg: L.corner === 2 ? 3 : 1, crown };
}

// The outline of a rectangle with chamfered (nseg 1) or rounded corners
// of radius rc, as points in wall order (each wall from a point to the
// next is seen from outside, as sidesOf); rc 0: the four corners.
// Into TP (x, z pairs); returns the point count.
export const TP = new Float32Array(2 * 4 * 8);
export function towerOutline(x0, z0, x1, z1, rc, nseg, out = TP) {
  if (!(rc > 0.05)) {
    out[0] = x0; out[1] = z1; out[2] = x1; out[3] = z1; out[4] = x1; out[5] = z0; out[6] = x0; out[7] = z0;
    return 4;
  }
  let n = 0;
  for (let c = 0; c < 4; c++) {
    const cx = c < 2 ? x1 - rc : x0 + rc, cz = c === 0 || c === 3 ? z1 - rc : z0 + rc, a0 = Math.PI / 2 - (c * Math.PI) / 2;
    for (let j = 0; j <= nseg; j++) {
      const a = a0 - ((Math.PI / 2) * j) / nseg;
      out[n++] = cx + rc * Math.cos(a);
      out[n++] = cz + rc * Math.sin(a);
    }
  }
  return n / 2;
}

// Facade walls round an outline: whole bays on every wall (a short
// corner wall gets one), the night windows' building and wall numbers
// in the whole-number offsets (facadeWalls).
function outlineFacade(B, pts, n, y0, y1, color, bay, floorH, rng, s0 = 1, s1 = 1) {
  const floors = Math.max(1, Math.round((y1 - y0) / floorH));
  const vo = rng.int(0, 3) / 4 + 64 * (facadeKey(pts[0], pts[1], Math.round(y0)) & 15);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = pts[2 * i], az = pts[2 * i + 1], bx = pts[2 * j], bz = pts[2 * j + 1];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 0.05) continue;
    const nb = Math.max(1, Math.round(L / bay));
    const uo = (i & 3) / 4 + 16 * (facadeKey(bx, bz, i + 1) & 63);
    B.wall(ax, az, bx, bz, y0, y1, color, uo, vo, uo + nb / 4, vo + floors / 4, s0, s1);
  }
  return floors;
}
// Plain walls round an outline, pushed o out (outward facing), or its
// inside (inward: a parapet's or crown screen's back).
function outlineWalls(B, pts, n, y0, y1, color, o = 0, inward = false, s0 = 1, s1 = s0) {
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = pts[2 * i], az = pts[2 * i + 1], bx = pts[2 * j], bz = pts[2 * j + 1];
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 0.05) continue;
    // Out of the outline: (-dz, dx) / L, as wall() faces.
    const ox = (-(bz - az) / L) * o, oz = ((bx - ax) / L) * o;
    if (inward) B.wall(bx + ox, bz + oz, ax + ox, az + oz, y0, y1, color, 0, 0, 1, 1, s0, s1);
    else B.wall(ax + ox, az + oz, bx + ox, bz + oz, y0, y1, color, 0, 0, 1, 1, s0, s1);
  }
}
// The outline filled at height y, facing up (a fan from its middle).
function outlineFlat(B, pts, n, y, color, s = 1) {
  let mx = 0, mz = 0;
  for (let i = 0; i < n; i++) { mx += pts[2 * i]; mz += pts[2 * i + 1]; }
  mx /= n; mz /= n;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    B.tri(mx, y, mz, pts[2 * i], y, pts[2 * i + 1], pts[2 * j], y, pts[2 * j + 1], color, 0, 1, 0, 0, 0, 0, 0, 0, 0, s);
  }
}
// A band of light round an outline, o out, in one of the details
// atlas's lit cells (brand colors: pale by day, lit at night), and glow
// points along it (the whole-map pass keeps them: realcity.js).
function litBand(C, b, pts, n, y0, y1, k, o = 0.08) {
  if (k < 0) return;
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const r = C.R && C.R['lit' + k];
  if (r) {
    const D = C.detail.at(cx, cz);
    const u = (r.u0 + r.u1) / 2, v = (r.v0 + r.v1) / 2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = pts[2 * i], az = pts[2 * i + 1], bx = pts[2 * j], bz = pts[2 * j + 1];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 0.05) continue;
      const nx = -(bz - az) / L, nz = (bx - ax) / L;
      D.quad(ax + nx * o, y0, az + nz * o, bx + nx * o, y0, bz + nz * o, bx + nx * o, y1, bz + nz * o, ax + nx * o, y1, az + nz * o, WHITE, nx, 0, nz, u, v, u, v);
    }
  }
  if (!C.glows) return;
  const c = CROWN_LIT[k], gr = ((c >> 16) & 255) / 255, gg = ((c >> 8) & 255) / 255, gb = (c & 255) / 255;
  const y = (y0 + y1) / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = pts[2 * i], az = pts[2 * i + 1], bx = pts[2 * j], bz = pts[2 * j + 1];
    const L = Math.hypot(bx - ax, bz - az);
    const m = Math.max(1, Math.round(L / 4.5));
    for (let q = 0; q < m; q++) {
      const t = (q + 0.5) / m;
      C.glows.push({ x: ax + (bx - ax) * t, y, z: az + (bz - az) * t, r: gr, g: gg, b: gb, size: 4.2, sky: true });
    }
  }
}
// Upright light strips up the corners of a crown (the outline's corners
// where the wall turns by more than 30 degrees).
function litCorners(C, b, pts, n, y0, y1, k) {
  if (k < 0 || !C.R || !C.R['lit' + k] || y1 - y0 < 1) return;
  const r = C.R['lit' + k], u = (r.u0 + r.u1) / 2, v = (r.v0 + r.v1) / 2;
  const D = C.detail.at((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
  for (let i = 0; i < n; i++) {
    const p = (i + n - 1) % n, j = (i + 1) % n;
    const x = pts[2 * i], z = pts[2 * i + 1];
    let ux = x - pts[2 * p], uz = z - pts[2 * p + 1], wx = pts[2 * j] - x, wz = pts[2 * j + 1] - z;
    const lu = Math.hypot(ux, uz) || 1, lw = Math.hypot(wx, wz) || 1;
    ux /= lu; uz /= lu; wx /= lw; wz /= lw;
    if (ux * wx + uz * wz > 0.87) continue;
    // A strip 0.5 m wide each way round the corner, 0.1 m out.
    const ax = x - ux * 0.5 - uz * 0.1, az = z - uz * 0.5 + ux * 0.1;
    const bx = x - wz * 0.1 + wx * 0.5, bz = z + wx * 0.1 + wz * 0.5;
    const cx = x + (-uz - wz) * 0.1, cz = z + (ux + wx) * 0.1;
    D.quad(ax, y0, az, cx, y0, cz, cx, y1, cz, ax, y1, az, WHITE, -uz, 0, ux, u, v, u, v);
    D.quad(cx, y0, cz, bx, y0, bz, bx, y1, bz, cx, y1, cz, WHITE, -wz, 0, wx, u, v, u, v);
  }
}

// Antennas and a dish on a roof (Normal and High detail).
function antennas(C, b, x0, z0, x1, z1, y, rng, n) {
  const P = C.plain.at((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 1);
  for (let i = 0; i < n; i++) {
    const ax = rng.range(x0 + 1.5, x1 - 1.5), az = rng.range(z0 + 1.5, z1 - 1.5), ah = rng.range(4, 11);
    P.cyl(ax, az, y, y + ah, 0.12, 0.05, 4, 0xc8ccd0);
    P.box(ax - 0.25, az - 0.25, ax + 0.25, az + 0.25, y + ah * 0.55, y + ah * 0.55 + 0.9, 0xdcdedf);
  }
  if (rng.chance(0.6)) {
    const dx = rng.range(x0 + 2, x1 - 2), dz = rng.range(z0 + 2, z1 - 2);
    P.cyl(dx, dz, y, y + 1.2, 0.12, 0.12, 4, 0x9a9ea2);
    P.cyl(dx, dz, y + 1.2, y + 1.6, 0.2, 1.1, 8, 0xe8e8e6, false);
  }
}

// Street level: shop and lobby glass on the street sides (decoSides: the
// real map's blocks are not citygen's), a lobby canopy on the main one,
// dark granite on the service sides, a white slab band over it all.
function towerBase(C, b, L, gf, rng) {
  const { x0, z0, x1, z1 } = b;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const P = C.plain.at(cx, cz), S = C.shopfront.at(cx, cz), TR = (C.trim || C.plain).at(cx, cz);
  const ds = decoSides(C.city, b, TOWER_RUNS);
  let mask = ds & 15, main = (ds >> 4) & 15;
  const sides = sidesOf(x0, z0, x1, z1);
  if (!mask) {
    const s = sides.reduce((a, q) => (q.L > a.L ? q : a));
    mask = s.m; main = s.m;
  }
  if (!main) for (const s of sides) if (mask & s.m) { main = s.m; break; }
  for (const s of sides) {
    if ((mask & s.m) && s.L >= 5) {
      const n = Math.max(1, Math.round(s.L / 4));
      const uo = rng.int(0, 3) / 4;
      span(S, s, 0, s.L, 0.16, gf, 0, L.trim, uo, 0, uo + n / 4, 1, 0.7, 1);
      if (s.m === main && s.L >= 10) {
        const w = Math.min(s.L * 0.6, 16), mid = s.L / 2;
        slab(P, s, mid - w / 2, mid + w / 2, 3.4, gf - 0.55, gf - 0.15, L.trim, shade(L.trim, 0.5));
        const r = C.R && C.R.glow;
        if (r) {
          const u = (r.u0 + r.u1) / 2, v = (r.v0 + r.v1) / 2, D = C.detail.at(cx, cz);
          // A strip of warm light under the canopy's front edge.
          D.quad(px(s, mid - w / 2 + 0.3, 3.1), gf - 0.56, pz(s, mid - w / 2 + 0.3, 3.1), px(s, mid + w / 2 - 0.3, 3.1), gf - 0.56, pz(s, mid + w / 2 - 0.3, 3.1), px(s, mid + w / 2 - 0.3, 2.8), gf - 0.56, pz(s, mid + w / 2 - 0.3, 2.8), px(s, mid - w / 2 + 0.3, 2.8), gf - 0.56, pz(s, mid - w / 2 + 0.3, 2.8), 0xfff0d8, 0, -1, 0, u, v, u, v);
        }
      } else if (s.L >= 8) shopRow(C, b, s, gf, rng);
    } else span(P, s, 0, s.L, 0.16, gf, 0, GRANITE, 0, 0, 1, 1, 0.6, 0.95);
  }
  // Plinth, and the white slab band over the ground floor.
  TR.walls(x0 - 0.08, z0 - 0.08, x1 + 0.08, z1 + 0.08, 0.16, 0.5, 0x8a8e92, 1, 1, 0.62, 0.9);
  P.walls(x0 - 0.18, z0 - 0.18, x1 + 0.18, z1 + 0.18, gf - 0.05, gf + 0.45, L.trim, 1, 1, 0.82, 1);
  P.ring(x0 - 0.18, z0 - 0.18, x1 + 0.18, z1 + 0.18, 0.2, gf + 0.45, L.trim);
}

// Wrap-round balconies on a residential glass tier: a white slab edge
// and a glass rail every floor on all four sides, each side's run
// carried round the corner at its end (Normal and High detail).
function wrapBalconies(C, b, x0, z0, x1, z1, y0, y1, floors, trim) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const P = C.plain.at(cx, cz, 1), D = C.detail.at(cx, cz, 1);
  const r = C.R && C.R.rail;
  const fh = (y1 - y0) / floors, o = 1.4, under = shade(trim, 0.62);
  const top = Math.min(floors, 48);
  for (const s of sidesOf(x0, z0, x1, z1)) {
    if (s.L < 6) continue;
    for (let f = 1; f < top; f++) {
      const y = y0 + f * fh;
      slab(P, s, 0, s.L + o, o, y - 0.22, y, trim, under, true);
      if (r) panel(D, s, 0, s.L + o, y, y + 1.05, o - 0.04, 0xa8d8e0, r);
    }
  }
}

function skyTower(C, b, L, rng) {
  const { x0, z0, x1, z1, h } = b;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const style = L.style, glass = style === 'glass';
  const F = C[style].at(cx, cz), P = C.plain.at(cx, cz);
  const plan = towerPlan(b, L);
  const { gf, floorH, tiers } = plan;
  const bay = realBay(b) || (glass ? 3 : style === 'office' ? 3.4 : 3.6);
  const trim = L.trim, tint = L.tint;
  if (!b.foot) towerBase(C, b, L, gf, rng);
  const last = tiers.length - 1;
  let floors = 1;
  for (let k = 0; k <= last; k++) {
    const t = tiers[k];
    const ax0 = x0 + t.i, az0 = z0 + t.i, ax1 = x1 - t.i, az1 = z1 - t.i;
    if (t.pod) {
      // Podium: light concrete with ribbon glass (the office facade).
      const col = PODIUM[(b.vseed >>> 4) & 3];
      facadeWalls(C.office.at(cx, cz), ax0, az0, ax1, az1, t.y0, t.y1, col, 3.4, 3.4, rng, 1, 1);
      const nx = tiers[k + 1].i;
      // Roof terrace round the tower: paving, a white edge, glass rail, planters.
      P.ring(ax0, az0, ax1, az1, nx + 0.05, t.y1, 0xcfcac0, 1, 0.75);
      P.walls(ax0 - 0.15, az0 - 0.15, ax1 + 0.15, az1 + 0.15, t.y1 - 0.5, t.y1 + 0.3, trim, 1, 1, 0.85, 1);
      railing(C, b, ax0 + 0.15, az0 + 0.15, ax1 - 0.15, az1 - 0.15, t.y1 + 0.3, 1.0);
      const PN = C.plain.at(cx, cz, 1);
      for (const s of sidesOf(ax0, az0, ax1, az1)) {
        if (s.L < 14) continue;
        for (const a of [s.L * 0.3, s.L * 0.7]) frameBox(PN, s, a - 1.6, a + 1.6, 0.8, 1.9, t.y1, t.y1 + 0.7, 0xa8a49a, 0x5f8a44);
      }
      continue;
    }
    const round = k === last && plan.rc > 0;
    if (round) {
      const n = towerOutline(ax0, az0, ax1, az1, plan.rc, plan.nseg);
      floors = outlineFacade(F, TP, n, t.y0, t.y1, tint, bay, floorH, rng, k === 0 ? 1 : 0.85, 1);
    } else {
      floors = facadeWalls(F, ax0, az0, ax1, az1, t.y0, t.y1, tint, bay, floorH, rng, k === 0 ? 1 : 0.85, 1);
      relief(C, b, L, style, ax0, az0, ax1, az1, t.y0, t.y1, floors, bay, trim, tint, k === 0);
      if (L.balconies === 3) wrapBalconies(C, b, ax0, az0, ax1, az1, t.y0, t.y1, floors, trim);
    }
    if (k < last) {
      const nx = tiers[k + 1].i - t.i;
      P.ring(ax0, az0, ax1, az1, nx + 0.05, t.y1, L.roof, 1, 0.6);
      P.walls(ax0 - 0.1, az0 - 0.1, ax1 + 0.1, az1 + 0.1, t.y1 - 0.45, t.y1 + 0.3, trim, 1, 1, 0.9, 1);
      railing(C, b, ax0 + nx, az0 + nx, ax1 - nx, az1 - nx, t.y1, 1.05);
      if (L.lit >= 0 && k === last - 1) {
        const n = towerOutline(ax0, az0, ax1, az1, 0, 1);
        litBand(C, b, TP, n, t.y1 - 0.4, t.y1 + 0.25, L.lit, 0.14);
      }
    }
  }
  if (L.balconies === 2) balconies(C, b, L, tiers.filter((t) => !t.pod), gf, h, floors, trim);
  towerCrown(C, b, L, plan, rng, F, bay, floorH);
}

// The top: roof, crown and light band (towerPlan's crown).
function towerCrown(C, b, L, plan, rng, F, bay, floorH) {
  const { x0, z0, x1, z1, h } = b;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const P = C.plain.at(cx, cz), PN = C.plain.at(cx, cz, 1);
  const t = plan.tiers[plan.tiers.length - 1], c = plan.crown, trim = L.trim, tint = L.tint;
  const ax0 = x0 + t.i, az0 = z0 + t.i, ax1 = x1 - t.i, az1 = z1 - t.i;
  const roofCol = L.roof, ry = h - 0.7;
  const n = towerOutline(ax0, az0, ax1, az1, plan.rc, plan.nseg);
  if (c.kind === 3) {
    // Crown screen: the facade carries on past the roof, open on top.
    outlineFacade(F, TP, n, h, h + c.h1, tint, bay, floorH, rng, 1, 1.08);
    outlineWalls(P, TP, n, ry, h + c.h1, shade(tint, 0.55), 0.3, true);
    outlineFlat(P, TP, n, ry, roofCol, 0.9);
    outlineWalls(P, TP, n, h + c.h1, h + c.h1 + 0.35, trim, 0.02);
    const m = Math.min(ax1 - ax0, az1 - az0) * 0.22;
    PN.box(cx - m, cz - m, cx + m, cz + m, ry, ry + 3.6, 0xa8aaac, 0x8c8e90, 0.75, 1);
    litBand(C, b, TP, n, h + c.h1 - 1.8, h + c.h1 - 0.15, L.lit);
    litCorners(C, b, TP, n, h + 0.2, h + c.h1 - 1.8, L.lit);
    return;
  }
  if (plan.rc > 0) {
    // A rounded or chamfered roof: parapet, plant, antennas.
    outlineFlat(P, TP, n, ry, roofCol, 0.9);
    outlineWalls(P, TP, n, h - 0.05, h + 0.9, trim, 0.02);
    outlineWalls(P, TP, n, ry, h + 0.9, shade(trim, 0.7), 0.3, true);
    const m = Math.min(ax1 - ax0, az1 - az0) * 0.2;
    PN.box(cx - m, cz - m, cx + m, cz + m, ry, ry + 3.4, 0xa8aaac, 0x8c8e90, 0.75, 1);
    antennas(C, b, cx - m, cz - m, cx + m, cz + m, ry + 3.4, rng, 2);
    litBand(C, b, TP, n, h - 0.6, h + 0.75, L.lit);
    return;
  }
  flatRoof(C, b, ax0, az0, ax1, az1, h, trim, rng, {
    cornice: 0.06,
    plant: c.kind === 0 && h > 45,
    mast: c.kind === 0 && h > 72 ? h * rng.range(0.08, 0.15) : 0,
    roofCol,
    rail: false,
  });
  if (c.kind === 0) {
    antennas(C, b, ax0, az0, ax1, az1, ry, rng, 1 + rng.int(0, 2));
    const n4 = towerOutline(ax0, az0, ax1, az1, 0, 1);
    litBand(C, b, TP, n4, h - 2.1, h - 0.45, L.lit, 0.1);
    return;
  }
  // Glass lantern (1), stepped crown (2), spire on a lantern (4).
  let kx = c.kx1, kz = c.kz1, y = ry, top = h + c.h1;
  for (let step = 0; step < (c.kind === 2 ? 2 : 1); step++) {
    const lx0 = ax0 + kx, lz0 = az0 + kz, lx1 = ax1 - kx, lz1 = az1 - kz;
    facadeWalls(F, lx0, lz0, lx1, lz1, y, top, tint, bay, floorH, rng, 1, 1.1);
    P.ring(lx0 - 0.1, lz0 - 0.1, lx1 + 0.1, lz1 + 0.1, 0.4, top + 0.35, trim);
    P.walls(lx0 - 0.1, lz0 - 0.1, lx1 + 0.1, lz1 + 0.1, top - 0.1, top + 0.35, trim, 1, 1, 0.9, 1);
    P.flat(lx0 + 0.3, lz0 + 0.3, lx1 - 0.3, lz1 - 0.3, top + 0.1, roofCol, 0.9);
    const n4 = towerOutline(lx0, lz0, lx1, lz1, 0, 1);
    litBand(C, b, TP, n4, top - 1.8, top - 0.2, L.lit, 0.08);
    litCorners(C, b, TP, n4, y + 0.3, top - 1.8, L.lit);
    y = top;
    kx = c.kx2; kz = c.kz2;
    top = y + c.h2;
  }
  if (c.kind === 4 && c.spire > 0) {
    const sy = h + c.h1 + 0.35;
    P.cyl(cx, cz, sy, sy + 3, 1.6, 1.1, 8, 0xd0d4d8);
    P.cyl(cx, cz, sy + 3, sy + 3 + c.spire, 0.9, 0.06, 6, 0xe4e6e8);
    if (C.glows) C.glows.push({ x: cx, y: sy + 3 + c.spire, z: cz, r: 1, g: 0.12, b: 0.08, size: 2.8 });
    C.glow.at(cx, cz).box(cx - 0.15, cz - 0.15, cx + 0.15, cz + 0.15, sy + 2.8 + c.spire, sy + 3.2 + c.spire, 0xff3020);
  } else if (c.kind === 1) antennas(C, b, ax0 + kx, az0 + kz, ax1 - kx, az1 - kz, h + c.h1 + 0.1, rng, 1);
}

// ---- Miami map structure (only with a look from miamilook.js) ----------

const terracotta = (b) => [0xb8583a, 0xc0684a, 0xa85034, 0xc4785a][b.vseed & 3];
// A pitched roof with no roof:colo(u)r tag: barrel tile on Mediterranean
// and low buildings, standing-seam gray metal on large ones, copper green
// on a dome.
const roofTone = (L, b) => (b.tags && (b.tags.rc !== undefined || b.tags.rm) ? L.roof : L.roofShape === 5 ? [0x6f9a8a, 0xc8c2b4, 0x8a9aa2][b.vseed % 3] : (b.x1 - b.x0) * (b.z1 - b.z0) > 1500 ? [0x8c9298, 0x9aa0a4][b.vseed & 1] : terracotta(b));

// One face from 3 or 4 points (counter-clockwise seen from the front),
// its normal from the points, texture in meters / k along a and up b.
function face(B, p, color, k = 1.5, s = 1) {
  const [a, b2, c] = p;
  const ux = b2[0] - a[0], uy = b2[1] - a[1], uz = b2[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz) || 1;
  nx /= l; ny /= l; nz /= l;
  const el = Math.hypot(ux, uy, uz) || 1;
  const ex = ux / el, ey = uy / el, ez = uz / el;
  // v axis: in the face, across the first edge.
  const fx = ny * ez - nz * ey, fy = nz * ex - nx * ez, fz = nx * ey - ny * ex;
  const uv = (q) => [((q[0] - a[0]) * ex + (q[1] - a[1]) * ey + (q[2] - a[2]) * ez) / k, ((q[0] - a[0]) * fx + (q[1] - a[1]) * fy + (q[2] - a[2]) * fz) / k];
  if (p.length === 3) {
    const A = uv(a), Bv = uv(b2), Cv = uv(c);
    B.tri(a[0], a[1], a[2], b2[0], b2[1], b2[2], c[0], c[1], c[2], color, nx, ny, nz, A[0], A[1], Bv[0], Bv[1], Cv[0], Cv[1], s);
  } else {
    const d = p[3];
    const A = uv(a), Bv = uv(b2), Cv = uv(c), D = uv(d);
    B.quadUv(a[0], a[1], a[2], b2[0], b2[1], b2[2], c[0], c[1], c[2], d[0], d[1], d[2], color, nx, ny, nz, A[0], A[1], Bv[0], Bv[1], Cv[0], Cv[1], D[0], D[1], s);
  }
}

// A thin slab out from a wall (canopy, balcony, eyebrow): front, top
// (unless noTop: a balcony's floor is hidden by its railing) and the
// underside seen from the street.
function slab(P, s, a0, a1, o, y0, y1, color, under, noTop = false) {
  span(P, s, a0, a1, y0, y1, o, color, 0, 0, 1, 1, 0.92, 1);
  if (!noTop) P.quad(px(s, a0, o), y1, pz(s, a0, o), px(s, a1, o), y1, pz(s, a1, o), px(s, a1, 0), y1, pz(s, a1, 0), px(s, a0, 0), y1, pz(s, a0, 0), color, 0, 1, 0);
  P.quad(px(s, a0, 0), y0, pz(s, a0, 0), px(s, a1, 0), y0, pz(s, a1, 0), px(s, a1, o), y0, pz(s, a1, o), px(s, a0, o), y0, pz(s, a0, o), under, 0, -1, 0);
}

// An upright fin or pier standing out `o` from the wall: front and sides.
function fin(P, s, a0, a1, o, y0, y1, color, s0 = 0.9) {
  span(P, s, a0, a1, y0, y1, o, color, 0, 0, 1, 1, s0, 1);
  P.wall(px(s, a1, o), pz(s, a1, o), px(s, a1, 0), pz(s, a1, 0), y0, y1, shade(color, 0.9), 0, 0, 1, 1, s0, 1);
  P.wall(px(s, a0, 0), pz(s, a0, 0), px(s, a0, o), pz(s, a0, o), y0, y1, shade(color, 0.9), 0, 0, 1, 1, s0, 1);
}

// Stone plinth all round; an entrance canopy on taller buildings.
function groundFloor(C, b, L, style, gf, trim, tint) {
  const { x0, z0, x1, z1 } = b;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const P = C.plain.at(cx, cz), TR = (C.trim || C.plain).at(cx, cz);
  const stone = style === 'glass' || style === 'office' ? 0x8a8e92 : shade(mixHex(tint, 0x9a948a, 0.55), 0.82);
  TR.walls(x0 - 0.08, z0 - 0.08, x1 + 0.08, z1 + 0.08, 0.16, 0.55, stone, 1, 1, 0.62, 0.9);
  TR.ring(x0 - 0.08, z0 - 0.08, x1 + 0.08, z1 + 0.08, 0.1, 0.55, shade(stone, 1.12));
  if (b.h < 24) return;
  let best = null;
  for (const s of sidesOf(x0, z0, x1, z1)) if ((b.street & s.m) && s.L >= 10 && (!best || s.L > best.L)) best = s;
  if (!best) return;
  const w = Math.min(best.L * 0.5, 14), mid = best.L / 2;
  slab(P, best, mid - w / 2, mid + w / 2, 2.8, gf - 0.1, gf + 0.32, trim, shade(trim, 0.55));
  for (const a of [mid - w / 2 + 0.3, mid + w / 2 - 0.5]) frameBox(P, best, a, a + 0.2, 2.45, 2.65, 0.16, gf - 0.1, shade(trim, 0.8));
}

// Fins, piers, corner pilasters and floor lines on one tier.
// Trim: no cast shadow (C.trim, when the caller has it).
function relief(C, b, L, style, x0, z0, x1, z1, y0, y1, floors, bay, trim, tint, first) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const P = (C.trim || C.plain).at(cx, cz);
  const sides = sidesOf(x0, z0, x1, z1);
  const fh = (y1 - y0) / floors;
  if (style === 'glass' || style === 'office') {
    const glass = style === 'glass';
    const every = L.fins || 0;
    const col = glass ? trim : shade(tint, 1.04);
    const w = glass ? 0.08 : 0.22, o = glass ? 0.42 : 0.32;
    for (const s of sides) {
      const n = Math.max(1, Math.round(s.L / bay));
      const st = s.L / n;
      if (every) for (let i = every; i < n; i += every) fin(P, s, i * st - w, i * st + w, o, y0, y1, col);
      // Corner piers.
      fin(P, s, -0.05, glass ? 0.35 : 0.6, glass ? 0.2 : 0.36, y0, y1, glass ? shade(trim, 0.92) : col);
    }
    // A spandrel ledge every few floors on glass towers.
    if (glass) for (let f = 4; f < floors; f += 4) P.walls(x0 - 0.12, z0 - 0.12, x1 + 0.12, z1 + 0.12, y0 + f * fh - 0.06, y0 + f * fh + 0.22, shade(trim, 0.95), 1, 1, 0.85, 1);
    return;
  }
  // Stucco, Havana and brick: corner pilasters and a string course per floor.
  for (const s of sides) fin(P, s, -0.06, 0.55, 0.16, first ? 0.55 : y0, y1, trim);
  if (L.balconies || hasLayout(b)) return;
  const top = Math.min(floors, 14);
  for (let f = 1; f < top; f++) {
    const y = y0 + f * fh;
    P.walls(x0 - 0.07, z0 - 0.07, x1 + 0.07, z1 + 0.07, y - 0.05, y + 0.16, trim, 1, 1, 0.82, 1);
  }
}

// Railing panels (one atlas picture each, see-through) round a roof.
function railing(C, b, x0, z0, x1, z1, y, hgt) {
  const D = C.detail.at((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
  const r = C.R.railing;
  if (!r) return;
  for (const s of sidesOf(x0, z0, x1, z1)) {
    const n = Math.max(1, Math.round(s.L / 9));
    const st = s.L / n;
    for (let i = 0; i < n; i++) panel(D, s, i * st, (i + 1) * st, y, y + hgt, 0, 0xa8aeb4, r);
  }
}

// Terracotta tile coping round a flat roof (mission style).
function tileCoping(C, b, x0, z0, x1, z1, y, col) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const RF = C.roofing.at(cx, cz), P = C.plain.at(cx, cz);
  const oi = -0.2, oo = 0.6, yi = y + 0.42, yo = y + 0.02;
  for (const s of sidesOf(x0, z0, x1, z1)) {
    const P0 = [px(s, -oo, oo), yo, pz(s, -oo, oo)], P1 = [px(s, s.L + oo, oo), yo, pz(s, s.L + oo, oo)];
    const P2 = [px(s, s.L - oi, oi), yi, pz(s, s.L - oi, oi)], P3 = [px(s, oi, oi), yi, pz(s, oi, oi)];
    face(RF, [P0, P1, P2, P3], col, 0.9);
    // Underside (dark) and the edge.
    P.quad(P3[0], yo - 0.14, P3[2], P2[0], yo - 0.14, P2[2], P1[0], yo - 0.14, P1[2], P0[0], yo - 0.14, P0[2], shade(col, 0.45), 0, -1, 0);
    span(P, s, -oo, s.L + oo, yo - 0.14, yo, oo, shade(col, 0.8), 0, 0, 1, 1);
  }
}

// Hipped roof of tiles on a small low-rise building.
function hipRoof(C, b, x0, z0, x1, z1, y, col, trim) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const RF = C.roofing.at(cx, cz), P = C.plain.at(cx, cz);
  const e = 0.5;
  const X0 = x0 - e, Z0 = z0 - e, X1 = x1 + e, Z1 = z1 + e;
  const w = X1 - X0, d = Z1 - Z0;
  const rh = Math.min(3.4, Math.min(w, d) * 0.3);
  const top = y + rh;
  P.walls(x0 - 0.06, z0 - 0.06, x1 + 0.06, z1 + 0.06, y - 0.35, y, trim, 1, 1, 0.9, 1);
  // Eaves underside, seen from the street.
  for (const s of sidesOf(x0, z0, x1, z1)) {
    const o = e + 0.02, yb = y - 0.02;
    P.quad(px(s, -e, 0), yb, pz(s, -e, 0), px(s, s.L + e, 0), yb, pz(s, s.L + e, 0), px(s, s.L + e, o), yb, pz(s, s.L + e, o), px(s, -e, o), yb, pz(s, -e, o), shade(col, 0.42), 0, -1, 0);
  }
  if (w >= d) {
    const r0 = X0 + d / 2, r1 = X1 - d / 2, m = (Z0 + Z1) / 2;
    face(RF, [[X0, y, Z1], [X1, y, Z1], [r1, top, m], [r0, top, m]], col);
    face(RF, [[X1, y, Z0], [X0, y, Z0], [r0, top, m], [r1, top, m]], col, 1.5, 0.86);
    face(RF, [[X1, y, Z1], [X1, y, Z0], [r1, top, m]], col, 1.5, 0.93);
    face(RF, [[X0, y, Z0], [X0, y, Z1], [r0, top, m]], col, 1.5, 0.9);
  } else {
    const r0 = Z0 + w / 2, r1 = Z1 - w / 2, m = (X0 + X1) / 2;
    face(RF, [[X1, y, Z1], [X1, y, Z0], [m, top, r0], [m, top, r1]], col, 1.5, 0.93);
    face(RF, [[X0, y, Z0], [X0, y, Z1], [m, top, r1], [m, top, r0]], col, 1.5, 0.88);
    face(RF, [[X0, y, Z1], [X1, y, Z1], [m, top, r1]], col);
    face(RF, [[X1, y, Z0], [X0, y, Z0], [m, top, r0]], col, 1.5, 0.86);
  }
}

// ---- Roof shapes from the map (OSM roof:shape, miamilook.js L.roofShape) ----
// 2 hipped, 3 gabled, 4 pyramidal, 5 dome, 6 skillion (1 flat stays the
// flat roof). The walls stop at y = the box height and the roof rises
// above it, so the visible building is never lower than its collision
// box. rh: roof:height in m (0: from the footprint). Tiles on the
// roofing builder, gable ends in the wall color.
const DOME_SEG = 10, DOME_RINGS = 3;
function shapedRoof(C, b, x0, z0, x1, z1, y, shape, rhTag, col, wall) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const RF = C.roofing.at(cx, cz), P = C.plain.at(cx, cz);
  const w = x1 - x0, d = z1 - z0, m = Math.min(w, d);
  if (shape === 5) {
    // A dome on a drum-less ring over a flat roof.
    const r = m / 2 - 0.3, hr = rhTag > 0 ? Math.min(rhTag, r * 1.4) : r * 0.85;
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    P.flat(x0, z0, x1, z1, y, shade(wall, 0.9), 0.9);
    P.walls(x0 - 0.06, z0 - 0.06, x1 + 0.06, z1 + 0.06, y - 0.4, y + 0.3, shade(wall, 1.04), 1, 1, 0.9, 1);
    for (let j = 0; j < DOME_RINGS; j++) {
      const a0 = (j / DOME_RINGS) * Math.PI / 2, a1 = ((j + 1) / DOME_RINGS) * Math.PI / 2;
      const r0 = r * Math.cos(a0), r1 = r * Math.cos(a1), y0 = y + hr * Math.sin(a0), y1 = y + hr * Math.sin(a1);
      for (let k = 0; k < DOME_SEG; k++) {
        const t0 = (k / DOME_SEG) * Math.PI * 2, t1 = ((k + 1) / DOME_SEG) * Math.PI * 2;
        const c0 = Math.cos(t0), s0 = Math.sin(t0), c1 = Math.cos(t1), s1 = Math.sin(t1);
        if (j === DOME_RINGS - 1) face(RF, [[mx + c1 * r0, y0, mz + s1 * r0], [mx + c0 * r0, y0, mz + s0 * r0], [mx, y1, mz]], col, 2);
        else face(RF, [[mx + c1 * r0, y0, mz + s1 * r0], [mx + c0 * r0, y0, mz + s0 * r0], [mx + c0 * r1, y1, mz + s0 * r1], [mx + c1 * r1, y1, mz + s1 * r1]], col, 2);
      }
    }
    return;
  }
  const e = m > 30 ? 0.2 : 0.5;
  const X0 = x0 - e, Z0 = z0 - e, X1 = x1 + e, Z1 = z1 + e;
  const W = X1 - X0, D = Z1 - Z0;
  // Eaves underside and a fascia band.
  P.walls(x0 - 0.06, z0 - 0.06, x1 + 0.06, z1 + 0.06, y - 0.3, y, shade(wall, 1.04), 1, 1, 0.9, 1);
  for (const sd of sidesOf(x0, z0, x1, z1)) {
    const o = e + 0.02, yb = y - 0.02;
    P.quad(px(sd, -e, 0), yb, pz(sd, -e, 0), px(sd, sd.L + e, 0), yb, pz(sd, sd.L + e, 0), px(sd, sd.L + e, o), yb, pz(sd, sd.L + e, o), px(sd, -e, o), yb, pz(sd, -e, o), shade(col, 0.42), 0, -1, 0);
  }
  if (shape === 6) {
    // Skillion: one slope rising across the short side.
    const rh = rhTag > 0 ? rhTag : Math.min(3, m * 0.18);
    const top = y + rh;
    if (W >= D) {
      face(RF, [[X0, y, Z1], [X1, y, Z1], [X1, top, Z0], [X0, top, Z0]], col);
      face(P, [[x0, top, z0], [x1, top, z0], [x1, y, z0], [x0, y, z0]], wall);
      face(P, [[x1, y, z1], [x1, y, z0], [x1, top, z0]], wall, 1.5, 0.92);
      face(P, [[x0, y, z0], [x0, y, z1], [x0, top, z0]], wall, 1.5, 0.88);
    } else {
      face(RF, [[X1, y, Z1], [X1, y, Z0], [X0, top, Z0], [X0, top, Z1]], col);
      face(P, [[x0, top, z1], [x0, top, z0], [x0, y, z0], [x0, y, z1]], wall);
      face(P, [[x0, y, z1], [x1, y, z1], [x0, top, z1]], wall, 1.5, 0.92);
      face(P, [[x1, y, z0], [x0, y, z0], [x0, top, z0]], wall, 1.5, 0.88);
    }
    return;
  }
  const pyramid = shape === 4;
  const rh = rhTag > 0 ? rhTag : pyramid ? Math.min(9, m * 0.42) : Math.min(m > 30 ? 6 : 3.6, m * 0.3);
  const top = y + rh;
  if (shape === 3) {
    // Gabled: two slopes along the long side, gable ends in the wall color.
    if (W >= D) {
      const mz = (Z0 + Z1) / 2;
      face(RF, [[X0, y, Z1], [X1, y, Z1], [X1, top, mz], [X0, top, mz]], col);
      face(RF, [[X1, y, Z0], [X0, y, Z0], [X0, top, mz], [X1, top, mz]], col, 1.5, 0.86);
      face(P, [[x1, y, z1], [x1, y, z0], [x1, top, mz]], wall, 1.5, 0.92);
      face(P, [[x0, y, z0], [x0, y, z1], [x0, top, mz]], wall, 1.5, 0.88);
    } else {
      const mx = (X0 + X1) / 2;
      face(RF, [[X1, y, Z1], [X1, y, Z0], [mx, top, Z0], [mx, top, Z1]], col, 1.5, 0.93);
      face(RF, [[X0, y, Z0], [X0, y, Z1], [mx, top, Z1], [mx, top, Z0]], col, 1.5, 0.88);
      face(P, [[x0, y, z1], [x1, y, z1], [mx, top, z1]], wall);
      face(P, [[x1, y, z0], [x0, y, z0], [mx, top, z0]], wall, 1.5, 0.86);
    }
    return;
  }
  // Hipped (a ridge along the long side) or pyramidal (an apex).
  if (W >= D) {
    const m2 = (Z0 + Z1) / 2, r0 = pyramid ? (X0 + X1) / 2 : X0 + D / 2, r1 = pyramid ? r0 : X1 - D / 2;
    face(RF, pyramid ? [[X0, y, Z1], [X1, y, Z1], [r1, top, m2]] : [[X0, y, Z1], [X1, y, Z1], [r1, top, m2], [r0, top, m2]], col);
    face(RF, pyramid ? [[X1, y, Z0], [X0, y, Z0], [r0, top, m2]] : [[X1, y, Z0], [X0, y, Z0], [r0, top, m2], [r1, top, m2]], col, 1.5, 0.86);
    face(RF, [[X1, y, Z1], [X1, y, Z0], [r1, top, m2]], col, 1.5, 0.93);
    face(RF, [[X0, y, Z0], [X0, y, Z1], [r0, top, m2]], col, 1.5, 0.9);
  } else {
    const m2 = (X0 + X1) / 2, r0 = pyramid ? (Z0 + Z1) / 2 : Z0 + W / 2, r1 = pyramid ? r0 : Z1 - W / 2;
    face(RF, pyramid ? [[X1, y, Z1], [X1, y, Z0], [m2, top, r0]] : [[X1, y, Z1], [X1, y, Z0], [m2, top, r0], [m2, top, r1]], col, 1.5, 0.93);
    face(RF, pyramid ? [[X0, y, Z0], [X0, y, Z1], [m2, top, r1]] : [[X0, y, Z0], [X0, y, Z1], [m2, top, r1], [m2, top, r0]], col, 1.5, 0.88);
    face(RF, [[X0, y, Z1], [X1, y, Z1], [m2, top, r1]], col);
    face(RF, [[X1, y, Z0], [X0, y, Z0], [m2, top, r0]], col, 1.5, 0.86);
  }
}

// ---- Miami Beach Art Deco kit (L.deco: low-rise pastel stucco) ----------
// Which sides of a box face a street. The real map's footprints are
// several boxes, and its blocks are not the citygen grid (b.street is
// mostly 0 there), so each side is sampled along its length: the longest
// run of it with no other box right in front is its open run (runs[2k],
// runs[2k + 1]: from and to, m along the side, k in sidesOf order), and the
// side faces a street when a road strip lies within DECO_REACH m straight
// out from the run's middle. Bits 0 to 3: the facing sides (as sidesOf:
// 1 N, 2 S, 4 W, 8 E); bits 4 to 7: the main one, on the widest street
// (the longer run on a tie); bits 8 to 11: the sides with an open run.
const DECO_EN = [];
const DECO_REACH = 20, DECO_MIN_RUN = 6;
export const DECO_RUNS = new Float32Array(8);
export function decoSides(city, b, runs = DECO_RUNS) {
  let mask = 0, main = 0, mainW = -1, mainL = 0, open = 0;
  runs.fill(0);
  if (!city || !city.edgesNear || !city.edges || !city.nodes) {
    let k = 0;
    for (const s of sidesOf(b.x0, b.z0, b.x1, b.z1)) { runs[2 * k] = 0; runs[2 * k + 1] = s.L; k++; }
    return (b.street || 0) | (15 << 8);
  }
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  city.edgesNear(cx, cz, Math.hypot(b.x1 - b.x0, b.z1 - b.z0) / 2 + DECO_REACH + 8, DECO_EN);
  let k = -1;
  for (const s of sidesOf(b.x0, b.z0, b.x1, b.z1)) {
    k++;
    if (s.L < DECO_MIN_RUN) continue;
    // The longest open run, sampled every 2 m or so.
    const n = Math.max(3, Math.min(24, Math.round(s.L / 2))), st = s.L / n;
    let best0 = 0, best1 = 0, run0 = -1;
    for (let i = 0; i <= n; i++) {
      const ok = i < n && !(city.inBuilding && city.inBuilding(px(s, (i + 0.5) * st, 1.2), pz(s, (i + 0.5) * st, 1.2)));
      if (ok && run0 < 0) run0 = i;
      if (!ok && run0 >= 0) {
        if ((i - run0) * st > best1 - best0) { best0 = run0 * st; best1 = i * st; }
        run0 = -1;
      }
    }
    if (best1 - best0 < DECO_MIN_RUN) continue;
    runs[2 * k] = best0; runs[2 * k + 1] = best1;
    open |= s.m;
    const ma = (best0 + best1) / 2, mx = px(s, ma, 0), mz = pz(s, ma, 0);
    let w = -1;
    for (let q = 0; q < DECO_EN.length; q++) {
      const e = city.edges[DECO_EN[q]];
      if (!e || e.bridge) continue;
      const A = city.nodes[e.a], Q = city.nodes[e.b];
      const off = e.off || 0, ox = -e.uz * off, oz = e.ux * off;
      const ax = A.x + ox, az = A.z + oz, dx = Q.x - A.x, dz = Q.z - A.z, l2 = dx * dx + dz * dz || 1;
      let t = ((mx - ax) * dx + (mz - az) * dz) / l2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const vx = ax + dx * t - mx, vz = az + dz * t - mz, d = Math.hypot(vx, vz);
      if (d - e.width / 2 > DECO_REACH || vx * s.nx + vz * s.nz < 0.7 * d) continue;
      if (e.width > w) w = e.width;
    }
    if (w < 0) continue;
    mask |= s.m;
    const rl = best1 - best0;
    if (w > mainW + 0.5 || (Math.abs(w - mainW) <= 0.5 && rl > mainL)) { main = s.m; mainW = w; mainL = rl; }
  }
  DECO_EN.length = 0;
  return mask | (main << 4) | (open << 8);
}

// An eight-sided porthole (dark glass in a trim ring) on a face `o` out.
function porthole(B, s, ca, cy, r, o, glassCol, ringCol) {
  const n = 8;
  for (let i = 0; i < n; i++) {
    const p0 = (i / n) * Math.PI * 2, p1 = ((i + 1) / n) * Math.PI * 2;
    const c0 = Math.cos(p0), s0 = Math.sin(p0), c1 = Math.cos(p1), s1 = Math.sin(p1);
    // Seen from outside, `a` runs to the right: counter-clockwise is (a, y) as drawn.
    B.tri(px(s, ca, o), cy, pz(s, ca, o), px(s, ca + c0 * r, o), cy + s0 * r, pz(s, ca + c0 * r, o), px(s, ca + c1 * r, o), cy + s1 * r, pz(s, ca + c1 * r, o), glassCol, s.nx, 0, s.nz);
    const R = r * 1.28;
    B.quad(px(s, ca + c0 * r, o), cy + s0 * r, pz(s, ca + c0 * r, o), px(s, ca + c0 * R, o), cy + s0 * R, pz(s, ca + c0 * R, o), px(s, ca + c1 * R, o), cy + s1 * R, pz(s, ca + c1 * R, o), px(s, ca + c1 * r, o), cy + s1 * r, pz(s, ca + c1 * r, o), ringCol, s.nx, 0, s.nz);
  }
}

// A thin ledge out from a wall: front and underside (its top is seen
// only from above: left out).
function ledge(B, s, a0, a1, o, y0, y1, color) {
  span(B, s, a0, a1, y0, y1, o, color, 0, 0, 1, 1, 0.95, 1);
  B.quad(px(s, a0, 0), y0, pz(s, a0, 0), px(s, a1, 0), y0, pz(s, a1, 0), px(s, a1, o), y0, pz(s, a1, o), px(s, a0, o), y0, pz(s, a0, o), shade(color, 0.68), 0, -1, 0);
}

const GLASS_BLOCK = 0xcdeeea, CORNER_GLASS = 0x46687a;

// A corner bay's outer arc: the part of a circle (center c.cx, c.cz, set
// 0.6 r in from both faces) that stands outside the box, from 53 degrees
// behind face s's normal round to 53 degrees past the neighbor's.
const ARC_SEG = 6, ARC_A0 = -Math.acos(0.6), ARC_A1 = Math.PI / 2 + Math.acos(0.6);
const ARC_C = new Float32Array(ARC_SEG + 1), ARC_S = new Float32Array(ARC_SEG + 1);
for (let i = 0; i <= ARC_SEG; i++) {
  const a = ARC_A0 + ((ARC_A1 - ARC_A0) * i) / ARC_SEG;
  ARC_C[i] = Math.cos(a); ARC_S[i] = Math.sin(a);
}
// Upright band of the arc at radius r.
function arcBand(B, c, r, y0, y1, color, s0 = 1, s1 = s0) {
  const ux = c.s.nx, uz = c.s.nz, vx = c.nb.nx, vz = c.nb.nz;
  for (let i = 0; i < ARC_SEG; i++) {
    const ax = ARC_C[i] * ux + ARC_S[i] * vx, az = ARC_C[i] * uz + ARC_S[i] * vz;
    const bx = ARC_C[i + 1] * ux + ARC_S[i + 1] * vx, bz = ARC_C[i + 1] * uz + ARC_S[i + 1] * vz;
    const mx = ax + bx, mz = az + bz, ml = Math.hypot(mx, mz) || 1;
    // Counter-clockwise seen from outside: from a to b is to the right when
    // the turn from u to v is to the left (sidesOf's frames), so order by it.
    const cr = ux * vz - uz * vx;
    const [p, q] = cr > 0 ? [[bx, bz], [ax, az]] : [[ax, az], [bx, bz]];
    B.quad(c.cx + p[0] * r, y0, c.cz + p[1] * r, c.cx + q[0] * r, y0, c.cz + q[1] * r, c.cx + q[0] * r, y1, c.cz + q[1] * r, c.cx + p[0] * r, y1, c.cz + p[1] * r, color, mx / ml, 0, mz / ml, 0, 0, 1, 1, s0, s0, s1, s1);
  }
}
// Flat ring of the arc between radii r0 and r1 at height y, facing up (up true) or down.
function arcRing(B, c, r0, r1, y, color, up) {
  const ux = c.s.nx, uz = c.s.nz, vx = c.nb.nx, vz = c.nb.nz;
  const flip = (ux * vz - uz * vx > 0) === up;
  for (let i = 0; i < ARC_SEG; i++) {
    const ax = ARC_C[i] * ux + ARC_S[i] * vx, az = ARC_C[i] * uz + ARC_S[i] * vz;
    const bx = ARC_C[i + 1] * ux + ARC_S[i + 1] * vx, bz = ARC_C[i + 1] * uz + ARC_S[i + 1] * vz;
    const [p, q] = flip ? [[bx, bz], [ax, az]] : [[ax, az], [bx, bz]];
    B.quad(c.cx + p[0] * r1, y, c.cz + p[1] * r1, c.cx + q[0] * r1, y, c.cz + q[1] * r1, c.cx + q[0] * r0, y, c.cz + q[1] * r0, c.cx + p[0] * r0, y, c.cz + p[1] * r0, color, 0, up ? 1 : -1, 0);
  }
}

// A side off the street: an eyebrow band over each floor's windows and
// two speed lines under the roof line along its open run, in the trim builder.
function plainDeco(T, s, r0, r1, gf, h, floors, fh, trim, acc, acc2) {
  for (let f = 0; f < floors; f++) {
    const y = gf + f * fh + fh * 0.8 + 0.07;
    ledge(T, s, r0, r1, 0.45, y, y + 0.1, trim);
  }
  span(T, s, r0, r1, h - 0.5, h - 0.38, 0.03, acc, 0, 0, 1, 1);
  span(T, s, r0, r1, h - 0.3, h - 0.18, 0.03, acc2, 0, 0, 1, 1);
}

// Art Deco street fronts on the low-rise Miami Beach stucco (L.deco):
// symmetrical stepped parapets with a central tower or a name fin,
// eyebrow ledges over the windows, speed lines, rounded corner bays with
// wrap-round glass, portholes and glass-block strips; seeded variety per
// building (its own stream: the rest of the city is unchanged). Laid out
// on each side's open run (decoSides) so a box half behind another does
// not put its tower inside it.
// The silhouette (parapets, towers, fins, corner bays) is in the plain
// builder (tier 0: every tier, casts shadows); the glass of the corner
// bays and the backs of the parapets are Normal and High (tier 1); the
// fine relief (eyebrows, speed lines, portholes, glass-block grid) is
// trim: Normal and High, near only.
// Windows: the stucco texture's bays (L / round(L / 3.6)), a window in the
// middle 60 % of a bay from 14 % to 80 % of the floor.
function deco(C, b, L, gf, h, floors, trim, tint, mask, runs) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const P = C.plain.at(cx, cz), P1 = C.plain.at(cx, cz, 1), T = (C.trim || C.plain).at(cx, cz);
  const rng = createRng(((b.vseed | 0) ^ 0x5dec0) >>> 0 || 1);
  const all = sidesOf(b.x0, b.z0, b.x1, b.z1);
  const fh = (h - gf) / floors;
  const acc = L.accent || mixHex(shade(tint, 0.72), 0x2a8a8a, 0.35), acc2 = L.accent2 || acc;
  const r0Of = (s) => runs[2 * all.indexOf(s)], r1Of = (s) => runs[2 * all.indexOf(s) + 1];
  const open = (mask >> 8) & 15;
  // A side whose real windows are known (facadeWalls) gets nothing that hides or contradicts them.
  const known = (s) => layoutOf(b.fp, s.m, b.h) >= 0;
  let sides = all.filter((s) => (mask & s.m) && r1Of(s) - r0Of(s) >= 7);
  // The main side (on the widest street) first, then the longest run.
  const main = (mask >> 4) & 15;
  sides.sort((p, q) => (q.m === main) - (p.m === main) || r1Of(q) - r0Of(q) - (r1Of(p) - r0Of(p)));
  sides = sides.slice(0, 2);
  const body = shade(tint, 1.03), dark = shade(tint, 0.8);
  const ph = rng.range(0.9, 1.5); // parapet over the roof line
  const top = h + ph;
  const eachBrows = rng.chance(0.5);
  const lines = rng.int(2, 3);
  const glassBlock = rng.chance(0.55), holes = rng.chance(0.6);
  const ziggurat = rng.chance(0.5);
  // Rounded corner bays: where two street sides meet, or now and then at a
  // street side's open end; from the first floor up (the street level
  // keeps its square corner: nothing to drive into).
  const corners = [];
  if (h >= 7) {
    for (const s of sides) {
      for (const end of [0, 1]) {
        if (end ? r1Of(s) < s.L - 0.01 : r0Of(s) > 0.01) continue; // the run must reach the corner
        const ex = px(s, end ? s.L : 0, 0), ez = pz(s, end ? s.L : 0, 0);
        if (corners.some((c) => Math.abs(c.x - ex) < 0.01 && Math.abs(c.z - ez) < 0.01)) continue;
        // The neighbor side at this end: its `a` axis runs along our normal.
        const nb = all.find((q) => q !== s && q.tx === (end ? -s.nx : s.nx) && q.tz === (end ? -s.nz : s.nz));
        if (!nb || nb.L < 7 || s.L < 9 || !(open & nb.m) || known(s) || known(nb)) continue;
        if (end ? r0Of(nb) > 0.01 : r1Of(nb) < nb.L - 0.01) continue;
        if (rng.chance((mask & nb.m) ? 0.5 : 0.12)) {
          const stA = s.L / Math.max(1, Math.round(s.L / 3.6)), stB = nb.L / Math.max(1, Math.round(nb.L / 3.6));
          const r = Math.max(1.5, Math.min(2.5, Math.min(stA, stB) / 1.45));
          // The bay's middle sits inside the box, 0.6 r in from both faces.
          corners.push({ x: ex, z: ez, r, cx: ex - (s.nx + nb.nx) * r * 0.6, cz: ez - (s.nz + nb.nz) * r * 0.6, s, nb });
        }
      }
    }
  }
  // How far along side s from its end 0 or 1 a corner bay covers it.
  const sideCut = (s, end) => {
    const ex = px(s, end ? s.L : 0, 0), ez = pz(s, end ? s.L : 0, 0);
    for (const c of corners) if (Math.abs(c.x - ex) < 0.01 && Math.abs(c.z - ez) < 0.01) return c.r * 1.4;
    return 0;
  };
  // Long open runs off the street (seen at an angle from the avenues,
  // where the blocks turn their narrow ends to the street): eyebrow bands
  // and speed lines only.
  let n2 = 0;
  for (const s of all) {
    if (n2 >= 2 || (mask & s.m) || !(open & s.m) || known(s)) continue;
    const q0 = Math.max(r0Of(s), sideCut(s, 0)), q1 = Math.min(r1Of(s), s.L - sideCut(s, 1));
    if (q1 - q0 < 9) continue;
    n2++;
    plainDeco(T, s, q0, q1, gf, h, Math.min(floors, 8), fh, trim, acc, acc2);
  }
  for (let si = 0; si < sides.length; si++) {
    const s = sides[si];
    const n = Math.max(1, Math.round(s.L / 3.6)), st = s.L / n;
    const c0 = Math.max(r0Of(s), sideCut(s, 0)), c1 = Math.min(r1Of(s), s.L - sideCut(s, 1));
    // The whole bays of the run, and its middle on the bay grid.
    const b0 = Math.ceil(c0 / st - 0.02), b1 = Math.floor(c1 / st + 0.02), nb = b1 - b0;
    const mid = ((b0 + b1) / 2) * st;
    // ---- The central feature (main side): an odd bay count has a middle
    // window column (a projecting tower bay over it), an even one a pier
    // between two windows (a slim pier with a name fin standing out). ----
    const real = known(s), kind = si > 0 || nb < 2 || real ? 'none' : nb % 2 && nb >= 3 ? 'tower' : nb % 2 ? 'none' : 'fin';
    let f0 = mid, f1 = mid;
    if (kind === 'tower') {
      const twr = rng.range(2.2, 3.8);
      const cw = Math.min(st * 0.96, 4.2);
      f0 = mid - cw / 2; f1 = mid + cw / 2;
      const fc = rng.chance(0.5) ? trim : body;
      fin(P, s, f0, f1, 0.4, gf - 0.3, top + twr, fc, 0.95);
      P.quad(px(s, f0, 0.4), top + twr, pz(s, f0, 0.4), px(s, f1, 0.4), top + twr, pz(s, f1, 0.4), px(s, f1, -0.3), top + twr, pz(s, f1, -0.3), px(s, f0, -0.3), top + twr, pz(s, f0, -0.3), shade(fc, 0.9), 0, 1, 0);
      // Two stepped crowns.
      const w1 = cw * 0.32, w2 = cw * 0.14, y1 = top + twr;
      frameBox(P, s, mid - w1, mid + w1, -0.2, 0.32, y1, y1 + 0.8, acc, shade(acc, 0.9));
      frameBox(P, s, mid - w2, mid + w2, -0.1, 0.24, y1 + 0.8, y1 + 2.2, fc);
      // The bay's face: a glass-block strip, or portholes up the bay.
      const g0 = mid - cw * 0.26, g1 = mid + cw * 0.26, gy0 = gf + 0.5, gy1 = h - 0.5;
      if (glassBlock && gy1 - gy0 > 2) {
        span(P, s, g0, g1, gy0, gy1, 0.43, GLASS_BLOCK, 0, 0, 1, 1, 1.05, 1.05);
        const rows = Math.min(14, Math.max(3, Math.round((gy1 - gy0) / 0.55)));
        for (let k = 1; k < rows; k++) {
          const y = gy0 + ((gy1 - gy0) * k) / rows;
          span(T, s, g0, g1, y - 0.035, y + 0.035, 0.45, fc, 0, 0, 1, 1, 0.92, 0.92);
        }
        span(T, s, mid - 0.035, mid + 0.035, gy0, gy1, 0.45, fc, 0, 0, 1, 1, 0.92, 0.92);
      } else if (holes) {
        for (let f = 0; f < floors; f++) porthole(T, s, mid, gf + f * fh + fh * 0.5, Math.min(0.55, cw * 0.17), 0.43, CORNER_GLASS, acc);
      }
      // Accent pinstripes up the bay's edges.
      span(T, s, f0 + 0.18, f0 + 0.32, gf + 0.2, top + twr - 0.3, 0.43, acc, 0, 0, 1, 1);
      span(T, s, f1 - 0.32, f1 - 0.18, gf + 0.2, top + twr - 0.3, 0.43, acc, 0, 0, 1, 1);
    } else if (kind === 'fin') {
      // A slim pier on the line between the middle windows ...
      const pw = Math.min(0.55, st * 0.16);
      f0 = mid - pw; f1 = mid + pw;
      fin(P, s, f0, f1, 0.3, gf - 0.3, top + 0.4, trim, 0.95);
      // ... and the name fin: a blade standing out from it, above the street.
      const bt = 0.16, bo = Math.min(1.7, 0.9 + h * 0.04), by0 = gf + 0.6, by1 = top + rng.range(2.4, 4.2);
      const B0 = mid - bt, B1 = mid + bt;
      // Its two faces, front edge (accent), top and underside.
      P.wall(px(s, B1, bo), pz(s, B1, bo), px(s, B1, 0.3), pz(s, B1, 0.3), by0, by1, trim, 0, 0, 1, 1, 0.96, 1);
      P.wall(px(s, B0, 0.3), pz(s, B0, 0.3), px(s, B0, bo), pz(s, B0, bo), by0, by1, trim, 0, 0, 1, 1, 0.88, 0.92);
      span(P, s, B0, B1, by0, by1, bo, acc, 0, 0, 1, 1);
      P.quad(px(s, B0, bo), by1, pz(s, B0, bo), px(s, B1, bo), by1, pz(s, B1, bo), px(s, B1, 0.3), by1, pz(s, B1, 0.3), px(s, B0, 0.3), by1, pz(s, B0, 0.3), shade(trim, 0.92), 0, 1, 0);
      P.quad(px(s, B0, 0.3), by0, pz(s, B0, 0.3), px(s, B1, 0.3), by0, pz(s, B1, 0.3), px(s, B1, bo), by0, pz(s, B1, bo), px(s, B0, bo), by0, pz(s, B0, bo), shade(trim, 0.55), 0, -1, 0);
      // Accent bands across the blade.
      for (let k = 0; k < 3; k++) {
        const y = by0 + 0.5 + k * 0.45;
        P1.wall(px(s, B1 + 0.01, bo), pz(s, B1 + 0.01, bo), px(s, B1 + 0.01, 0.3), pz(s, B1 + 0.01, 0.3), y, y + 0.18, k === 1 ? acc2 : acc);
        P1.wall(px(s, B0 - 0.01, 0.3), pz(s, B0 - 0.01, 0.3), px(s, B0 - 0.01, bo), pz(s, B0 - 0.01, bo), y, y + 0.18, k === 1 ? shade(acc2, 0.9) : shade(acc, 0.9));
      }
      f0 = mid - Math.max(pw, bt); f1 = mid + Math.max(pw, bt);
    }
    // ---- The parapet: a false front over the roof line with a coping
    // and, stepping up to the middle, a symmetrical ziggurat. ----
    P.wall(px(s, c0, 0), pz(s, c0, 0), px(s, c1, 0), pz(s, c1, 0), h, top, body, 0, 0, 1, 1, 0.98, 1);
    P1.wall(px(s, c1, -0.3), pz(s, c1, -0.3), px(s, c0, -0.3), pz(s, c0, -0.3), h - 0.7, top, dark);
    P.quad(px(s, c0, 0.12), top, pz(s, c0, 0.12), px(s, c1, 0.12), top, pz(s, c1, 0.12), px(s, c1, -0.3), top, pz(s, c1, -0.3), px(s, c0, -0.3), top, pz(s, c0, -0.3), shade(trim, 0.95), 0, 1, 0);
    span(P, s, c0, c1, top - 0.2, top, 0.12, trim, 0, 0, 1, 1);
    // The parapet's ends, seen past a corner (none against a corner bay).
    if (c0 <= r0Of(s) + 0.01) P1.wall(px(s, c0, 0.12), pz(s, c0, 0.12), px(s, c0, -0.3), pz(s, c0, -0.3), h, top, shade(body, 0.86));
    if (c1 >= r1Of(s) - 0.01) P1.wall(px(s, c1, -0.3), pz(s, c1, -0.3), px(s, c1, 0.12), pz(s, c1, 0.12), h, top, shade(body, 0.86));
    if (si === 0 && !real && kind !== 'tower' && (ziggurat || kind === 'none') && c1 - c0 >= 10) {
      const zw = Math.min((c1 - c0) * 0.6, 12);
      for (let k = 0; k < 2; k++) {
        const hw = zw * (0.5 - k * 0.16), y = top + k * 0.55;
        if (hw * 2 < f1 - f0 + 0.6 || mid - hw < c0 || mid + hw > c1) break;
        frameBox(P, s, mid - hw, mid + hw, -0.3, 0.1 + k * 0.04, y, y + 0.55, k % 2 ? trim : body, shade(trim, 0.95));
        span(T, s, mid - hw, mid + hw, y + 0.4, y + 0.52, 0.12 + k * 0.04, k % 2 ? acc : trim, 0, 0, 1, 1);
      }
    }
    // ---- Speed lines: racing stripes along the parapet, both halves
    // alike, round a corner bay too. ----
    for (let k = 0; k < lines; k++) {
      const y = h + 0.12 + k * 0.26;
      if (y + 0.12 > top - 0.22) break;
      const col = k % 2 ? acc2 : acc;
      if (f0 - c0 > 0.1) span(T, s, c0, f0 - 0.02, y, y + 0.12, 0.03, col, 0, 0, 1, 1);
      if (c1 - f1 > 0.1) span(T, s, f1 + 0.02, c1, y, y + 0.12, 0.03, col, 0, 0, 1, 1);
    }
    // ---- Eyebrows over the windows: one each, or a band per floor. ----
    const each = eachBrows && nb <= 5;
    const lastF = real ? 0 : Math.min(floors, 8);
    for (let f = 0; f < lastF; f++) {
      const y = gf + f * fh + fh * 0.8 + 0.07;
      if (each) {
        for (let i = b0; i < b1; i++) {
          const a0 = i * st + st * 0.16, a1 = (i + 1) * st - st * 0.16;
          if (a1 > f0 - 0.05 && a0 < f1 + 0.05) continue;
          ledge(T, s, a0, a1, 0.5, y, y + 0.1, trim);
        }
      } else {
        if (f0 - c0 > 0.3) ledge(T, s, c0, f0, 0.55, y, y + 0.1, trim);
        if (c1 - f1 > 0.3) ledge(T, s, f1, c1, 0.55, y, y + 0.1, trim);
      }
    }
    // ---- The entrance: a deep flat canopy with an accent fascia. ----
    if (si === 0 && c1 - c0 >= 8) {
      const w = Math.min((c1 - c0) * 0.4, 6.5), y0 = gf - 0.45;
      slab(P, s, mid - w / 2, mid + w / 2, 1.5, y0, y0 + 0.22, trim, shade(trim, 0.5));
      span(T, s, mid - w / 2, mid + w / 2, y0 + 0.05, y0 + 0.16, 1.52, acc, 0, 0, 1, 1);
    }
  }
  // ---- Rounded corner bays: a drum from the first floor to the parapet
  // top, a band of wrap-round glass and an eyebrow ledge a floor. ----
  for (const c of corners) {
    arcBand(P, c, c.r, gf - 0.3, top, body, 0.97, 1);
    arcRing(P1, c, 0, c.r + 0.12, top, shade(trim, 0.95), true);
    arcBand(T, c, c.r + 0.12, top - 0.22, top, trim);
    for (let f = 0; f < floors && f < 8; f++) {
      const y0 = gf + f * fh + fh * 0.3, y1 = gf + f * fh + fh * 0.72;
      arcBand(P1, c, c.r + 0.03, y0, y1, CORNER_GLASS, 0.85, 1.1);
      const ey = gf + f * fh + fh * 0.8 + 0.07;
      arcBand(T, c, c.r + 0.5, ey, ey + 0.1, trim);
      arcRing(T, c, c.r, c.r + 0.5, ey, shade(trim, 0.68), false);
    }
    for (let k = 0; k < lines; k++) {
      const y = h + 0.12 + k * 0.26;
      if (y + 0.12 > top - 0.22) break;
      arcBand(T, c, c.r + 0.02, y, y + 0.12, k % 2 ? acc2 : acc);
    }
  }
}

// Balconies: a slab on every floor with a glass railing.
function balconies(C, b, L, tiers, gf, h, floors, trim) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const P = C.plain.at(cx, cz), D = C.detail.at(cx, cz);
  const r = C.R.rail;
  const under = shade(trim, 0.58), glassCol = 0xb8d4dc;
  for (const t of tiers) {
    const nf = Math.max(1, Math.round((t.y1 - t.y0) / 3.25));
    const fh = (t.y1 - t.y0) / nf;
    const all = sidesOf(b.x0 + t.i, b.z0 + t.i, b.x1 - t.i, b.z1 - t.i);
    // The street fronts (or, on a full condo tower, the two longest
    // sides when it has no street front): at most two sides.
    let sides = all.filter((s) => s.L >= 8 && (b.street & s.m));
    if (!sides.length && L.balconies === 2) sides = all.slice().sort((p, q) => q.L - p.L).slice(0, 2);
    if (!sides.length) sides = [all.reduce((a, q) => (q.L > a.L ? q : a))];
    sides = sides.slice(0, 2);
    const maxF = Math.min(nf, 40);
    for (const s of sides) {
      const a0 = 0.8, a1 = s.L - 0.8, o = 1.5;
      for (let f = 1; f < maxF; f++) {
        const y = t.y0 + f * fh;
        slab(P, s, a0, a1, o, y - 0.2, y, trim, under, true);
        if (r) panel(D, s, a0, a1, y, y + 1.05, o - 0.05, glassCol, r);
      }
    }
  }
}

// A painted mural on a blank ground-floor wall (textures.js paintMural):
// about one open wall in three, its design and place from the building's
// own seed (the shared random stream is left alone), one or two panels
// along the open run, as tall as the ground floor.
export const MURAL_CHANCE = 0.34;
function mural(C, b, s, r0, r1, gf, cx, cz) {
  if (!C.R || !C.detail) return;
  const run = r1 - r0, hgt = Math.min(gf - 0.55, 4.2);
  if (run < 7 || hgt < 2.2) return;
  let hs = (Math.imul((b.vseed | 0) ^ 0x6d75, 2654435761) + Math.imul(s.m, 40503)) >>> 0;
  const next = () => { hs = (Math.imul(hs ^ (hs >>> 15), 2246822519) + 0x9e37) >>> 0; return hs / 4294967296; };
  if (next() >= MURAL_CHANCE) return;
  const w = hgt * 2, n = run >= 2 * w + 3 ? 2 : 1, D = C.detail.at(cx, cz);
  const mid = (r0 + r1) / 2;
  for (let i = 0; i < n; i++) {
    const r = C.R['mural' + Math.floor(next() * 6)];
    const a = n === 1 ? mid : mid + (i - 0.5) * (w + 1.2);
    panel(D, s, a - w / 2, a + w / 2, 0.45, 0.45 + hgt, -0.04, WHITE, r, 0.9);
  }
}

// A lit hoarding on posts at the roof edge.
function billboard(C, b, y) {
  const s = sidesOf(b.x0, b.z0, b.x1, b.z1).find((q) => q.m === b.billboard.side);
  if (!s) return;
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const P = C.plain.at(cx, cz), D = C.detail.at(cx, cz);
  const w = Math.min(12, s.L - 2), hgt = w / 2, mid = s.L / 2, o = -0.9;
  for (const a of [mid - w * 0.35, mid + w * 0.35]) {
    const x = px(s, a, o - 0.3), z = pz(s, a, o - 0.3);
    P.box(x - 0.14, z - 0.14, x + 0.14, z + 0.14, y - 0.7, y + 1.6 + hgt, 0x3c3e42);
  }
  panel(D, s, mid - w / 2, mid + w / 2, y + 1.4, y + 1.4 + hgt, o, WHITE, C.R['bill' + b.billboard.ad]);
  P.wall(px(s, mid + w / 2, o - 0.12), pz(s, mid + w / 2, o - 0.12), px(s, mid - w / 2, o - 0.12), pz(s, mid - w / 2, o - 0.12), y + 1.4, y + 1.4 + hgt, 0x55585c);
  span(P, s, mid - w / 2 - 0.1, mid + w / 2 + 0.1, y + 1.25, y + 1.4, o + 0.02, 0x2c2e32, 0, 0, 1, 1);
}

function house(C, b) {
  const rng = createRng(b.vseed);
  const { x0, z0, x1, z1, h } = b;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const P = C.plain.at(cx, cz), D = C.detail.at(cx, cz), W = C.siding.at(cx, cz), RF = C.roofing.at(cx, cz);
  const base = 0.6;
  const L = lookOf(C.city, b);
  const tint = L ? L.wall : mixHex(b.color, WHITE, 0.25);
  P.walls(x0 - 0.04, z0 - 0.04, x1 + 0.04, z1 + 0.04, 0.16, base, 0x8f8b84, 1, 1, 0.55, 0.9);
  W.walls(x0, z0, x1, z1, base, h, tint, 2.4, 2.4, 0.86, 1);

  // Pitched roof along the longer side, with shingles.
  const pickRoof = rng.pick(ROOFS);
  const roof = L ? L.roof : pickRoof;
  const rh = Math.min(3, Math.min(x1 - x0, z1 - z0) * 0.3), e = 0.5, k3 = 1 / 3;
  const ex0 = x0 - e, ex1 = x1 + e, ez0 = z0 - e, ez1 = z1 + e;
  const yE = h - 0.12;
  const rs = L ? L.roofShape || 0 : 0;
  if (rs && rs !== 3) {
    // The map's roof shape (OSM roof:shape) in place of the usual gable.
    if (rs === 1) {
      P.flat(x0, z0, x1, z1, h, shade(tint, 0.82), 0.9);
      P.ring(x0 - 0.1, z0 - 0.1, x1 + 0.1, z1 + 0.1, 0.3, h + 0.4, shade(tint, 1.04));
      P.walls(x0 - 0.1, z0 - 0.1, x1 + 0.1, z1 + 0.1, h, h + 0.4, shade(tint, 1.02), 1, 1, 0.9, 1);
    } else shapedRoof(C, b, x0, z0, x1, z1, h, rs, L.roofH, b.tags && b.tags.rc !== undefined ? roof : roofTone(L, b), tint);
  } else if (x1 - x0 >= z1 - z0) {
    const mz = (ez0 + ez1) / 2, sl = Math.hypot(rh, mz - ez0), ny = (mz - ez0) / sl, nz = rh / sl;
    const u1 = (ex1 - ex0) * k3, v1 = sl * k3;
    RF.quadUv(ex0, yE, ez1, ex1, yE, ez1, ex1, yE + rh, mz, ex0, yE + rh, mz, roof, 0, ny, nz, 0, 0, u1, 0, u1, v1, 0, v1);
    RF.quadUv(ex1, yE, ez0, ex0, yE, ez0, ex0, yE + rh, mz, ex1, yE + rh, mz, roof, 0, ny, -nz, 0, 0, u1, 0, u1, v1, 0, v1, 0.85);
    const g = 1 / 2.4;
    W.tri(x1, h, z1, x1, h, z0, x1, yE + rh, mz, tint, 1, 0, 0, z1 * g, h * g, z0 * g, h * g, mz * g, (h + rh) * g);
    W.tri(x0, h, z0, x0, h, z1, x0, yE + rh, mz, tint, -1, 0, 0, z0 * g, h * g, z1 * g, h * g, mz * g, (h + rh) * g);
    P.box(x0 + (x1 - x0) * 0.25 - 0.35, mz - 1.6, x0 + (x1 - x0) * 0.25 + 0.35, mz - 0.9, h, h + rh + 0.5, 0x8a5a48, 0x4a3a34, 0.8, 1);
  } else {
    const mx = (ex0 + ex1) / 2, sl = Math.hypot(rh, mx - ex0), ny = (mx - ex0) / sl, nx = rh / sl;
    const u1 = (ez1 - ez0) * k3, v1 = sl * k3;
    RF.quadUv(ex1, yE, ez1, ex1, yE, ez0, mx, yE + rh, ez0, mx, yE + rh, ez1, roof, nx, ny, 0, 0, 0, u1, 0, u1, v1, 0, v1);
    RF.quadUv(ex0, yE, ez0, ex0, yE, ez1, mx, yE + rh, ez1, mx, yE + rh, ez0, roof, -nx, ny, 0, 0, 0, u1, 0, u1, v1, 0, v1, 0.85);
    const g = 1 / 2.4;
    const top = yE + rh;
    W.tri(x0, h, z1, x1, h, z1, mx, top, z1, tint, 0, 0, 1, x0 * g, h * g, x1 * g, h * g, mx * g, (h + rh) * g);
    W.tri(x1, h, z0, x0, h, z0, mx, top, z0, tint, 0, 0, -1, x1 * g, h * g, x0 * g, h * g, mx * g, (h + rh) * g);
    P.box(mx - 1.6, z0 + (z1 - z0) * 0.25 - 0.35, mx - 0.9, z0 + (z1 - z0) * 0.25 + 0.35, h, h + rh + 0.5, 0x8a5a48, 0x4a3a34, 0.8, 1);
  }

  // Windows on every wall; the front also gets the door and a porch.
  const sides = sidesOf(x0, z0, x1, z1);
  const front = sides.find((s) => b.street & s.m) || sides[0];
  const floors = h >= 6.6 ? 2 : 1;
  const sh = (h - base) / floors;
  for (const s of sides) {
    const n = Math.max(1, Math.floor((s.L - 1.2) / 3));
    const step = s.L / n;
    for (let f = 0; f < floors; f++) {
      for (let i = 0; i < n; i++) {
        const mid = (i + 0.5) * step;
        const y = base + f * sh;
        if (s === front && f === 0 && i === (n >> 1)) {
          panel(D, s, mid - 0.55, mid + 0.55, base, base + 2.15, 0.05, mixHex(roof, WHITE, 0.35), C.R.door);
          // Porch: deck, steps, posts and a little roof.
          frameBox(P, s, mid - 1.7, mid + 1.7, 0, 1.5, 0.16, base, 0x9a958c, 0xa8a297, 0.6, 1);
          frameBox(P, s, mid - 0.8, mid + 0.8, 1.5, 1.9, 0.16, base - 0.22, 0x9a958c, 0xa8a297, 0.6, 1);
          for (const a of [mid - 1.6, mid + 1.5]) frameBox(P, s, a, a + 0.1, 1.38, 1.48, base, base + 2.35, 0xf2f0ea);
          frameBox(P, s, mid - 1.85, mid + 1.85, 0, 1.65, base + 2.35, base + 2.5, 0xf2f0ea, roof);
          continue;
        }
        if (s.L < 3.2) continue;
        panel(D, s, mid - 0.55, mid + 0.55, y + 0.95, y + 2.3, 0.05, WHITE, C.R['hwin' + rng.int(0, 2)]);
      }
    }
  }

  // Yard: hedge or picket fence with a gap at the front path.
  const blk = b.block >= 0 ? C.city.blocks[b.block] : null;
  if (!blk) return;
  const lim = SIDEWALK + 0.4;
  const yx0 = Math.max(blk.x0 + lim, x0 - 2.3), yz0 = Math.max(blk.z0 + lim, z0 - 2.3);
  const yx1 = Math.min(blk.x1 - lim, x1 + 2.3), yz1 = Math.min(blk.z1 - lim, z1 + 2.3);
  const kind = rng.next();
  const nF = Math.max(1, Math.floor((front.L - 1.2) / 3));
  const doorA = ((nF >> 1) + 0.5) * (front.L / nF);
  // Front path from the porch to the sidewalk.
  {
    const gap = front.m === 1 ? z0 - blk.z0 : front.m === 2 ? blk.z1 - z1 : front.m === 4 ? x0 - blk.x0 : blk.x1 - x1;
    const len = gap - SIDEWALK;
    if (len > 2) {
      const xa = px(front, doorA - 0.7, 1.9), xb = px(front, doorA + 0.7, len), za = pz(front, doorA - 0.7, 1.9), zb = pz(front, doorA + 0.7, len);
      C.decal.at(cx, cz).flatRect(Math.min(xa, xb), Math.min(za, zb), Math.max(xa, xb), Math.max(za, zb), 0.175, 0xd8d4cc, C.DR.slab);
    }
  }
  if (kind > 0.8) return;
  const hedge = kind < 0.45;
  const hedgeCol = rng.pick([0x3f7a3a, 0x4a8a44, 0x38703a]);
  for (const s of sidesOf(yx0, yz0, yx1, yz1)) {
    // Stretch of this yard side that the front path cuts through.
    const runs = [];
    if (s.m === front.m) {
      const off = s.m === 2 ? x0 - yx0 : s.m === 1 ? yx1 - x1 : s.m === 8 ? yz1 - z1 : z0 - yz0;
      const d = off + doorA;
      runs.push([0, d - 1.2], [d + 1.2, s.L]);
    } else runs.push([0, s.L]);
    for (const [a0, a1] of runs) {
      if (a1 - a0 < 0.6) continue;
      if (hedge) {
        // A low hedge with a soft top (render/lotmesh.js softStrip), not a box.
        const ax = px(s, a0, -0.25), az = pz(s, a0, -0.25), bx = px(s, a1, -0.25), bz = pz(s, a1, -0.25);
        softStrip(P, (ax + bx) / 2, (az + bz) / 2, Math.atan2(bz - az, bx - ax), Math.hypot(bx - ax, bz - az), 0.55, 0.16, 0.8 + (b.vseed % 5) * 0.025, hedgeCol, 1.6, 0.35);
      } else {
        const r = C.R.fence;
        const n = Math.max(1, Math.round((a1 - a0) / 2));
        const st = (a1 - a0) / n;
        for (let i = 0; i < n; i++) panel(D, s, a0 + i * st, a0 + (i + 1) * st, 0.16, 1.16, 0, WHITE, r);
      }
    }
  }
}

function shed(C, b) {
  const rng = createRng(b.vseed);
  const { x0, z0, x1, z1, h } = b;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const P = C.plain.at(cx, cz), D = C.detail.at(cx, cz), K = C.corrugated.at(cx, cz);
  const hangar = b.style === 'hangar';
  const L = lookOf(C.city, b);
  const tint = L && !hangar ? L.wall : mixHex(b.color, WHITE, 0.3);
  const base = 1.1;
  P.walls(x0 - 0.05, z0 - 0.05, x1 + 0.05, z1 + 0.05, 0.16, base, 0x8f8c86, 1, 1, 0.5, 0.9);
  const sides = sidesOf(x0, z0, x1, z1);
  for (const s of sides) span(K, s, 0, s.L, base, h, 0, tint, 0, 0, s.L / 4, 1, 0.9, 1);
  // Low-pitched roof.
  const rh = Math.min(2.4, Math.min(x1 - x0, z1 - z0) * 0.09);
  const roofTint = mixHex(tint, 0xd0d4d8, 0.6);
  const e = 0.4;
  if (x1 - x0 >= z1 - z0) {
    const mz = cz, sl = Math.hypot(rh, mz - z0 + e), ny = (mz - z0 + e) / sl, nz = rh / sl, u1 = (x1 - x0) / 4;
    K.quadUv(x0 - e, h, z1 + e, x1 + e, h, z1 + e, x1 + e, h + rh, mz, x0 - e, h + rh, mz, roofTint, 0, ny, nz, 0, 0, u1, 0, u1, 1, 0, 1);
    K.quadUv(x1 + e, h, z0 - e, x0 - e, h, z0 - e, x0 - e, h + rh, mz, x1 + e, h + rh, mz, roofTint, 0, ny, -nz, 0, 0, u1, 0, u1, 1, 0, 1, 0.85);
    K.tri(x1, h, z1, x1, h, z0, x1, h + rh, mz, tint, 1, 0, 0, 0, 0, (z1 - z0) / 4, 0, (z1 - z0) / 8, 0.2);
    K.tri(x0, h, z0, x0, h, z1, x0, h + rh, mz, tint, -1, 0, 0, 0, 0, (z1 - z0) / 4, 0, (z1 - z0) / 8, 0.2);
  } else {
    const mx = cx, sl = Math.hypot(rh, mx - x0 + e), ny = (mx - x0 + e) / sl, nx = rh / sl, u1 = (z1 - z0) / 4;
    K.quadUv(x1 + e, h, z1 + e, x1 + e, h, z0 - e, mx, h + rh, z0 - e, mx, h + rh, z1 + e, roofTint, nx, ny, 0, 0, 0, u1, 0, u1, 1, 0, 1);
    K.quadUv(x0 - e, h, z0 - e, x0 - e, h, z1 + e, mx, h + rh, z1 + e, mx, h + rh, z0 - e, roofTint, -nx, ny, 0, 0, 0, u1, 0, u1, 1, 0, 1, 0.85);
    K.tri(x0, h, z1, x1, h, z1, mx, h + rh, z1, tint, 0, 0, 1, 0, 0, (x1 - x0) / 4, 0, (x1 - x0) / 8, 0.2);
    K.tri(x1, h, z0, x0, h, z0, mx, h + rh, z0, tint, 0, 0, -1, 0, 0, (x1 - x0) / 4, 0, (x1 - x0) / 8, 0.2);
  }
  // Doors: roller shutters onto the street, or one big hangar door.
  if (hangar) {
    const s = sides.find((q) => q.m === 1);
    panel(D, s, 5, s.L - 5, 0.16, h - 1.6, 0.06, 0xd8dcdf, C.R.roller, 0.95);
    return;
  }
  const facing = sides.filter((s) => (b.street & s.m) && s.L > 9);
  if (!facing.length) facing.push(sides.reduce((a, q) => (q.L > a.L ? q : a)));
  for (const s of facing.slice(0, 2)) {
    const n = Math.max(1, Math.floor(s.L / 13));
    const step = s.L / n;
    for (let i = 0; i < n; i++) {
      const mid = (i + 0.5) * step;
      panel(D, s, mid - 2.1, mid + 2.1, 0.16, Math.min(4.6, h - 1.5), 0.06, mixHex(tint, WHITE, 0.5), C.R.roller);
      if (i === 0 && step > 9) panel(D, s, mid + 2.8, mid + 3.8, 0.16, 2.3, 0.06, 0x9aa0a6, C.R.door);
    }
    if (s === facing[0] && s.L > 14 && h > 8) {
      const w = Math.min(9, s.L - 4);
      panel(D, s, s.L / 2 - w / 2, s.L / 2 + w / 2, h - 0.6 - w / 4, h - 0.6, 0.08, WHITE, C.R['sign' + rng.int(0, SHOP_NAMES.length - 1)]);
    }
  }
}

function brickWarehouse(C, b) {
  const rng = createRng(b.vseed);
  const { x0, z0, x1, z1, h } = b;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const P = C.plain.at(cx, cz), D = C.detail.at(cx, cz);
  const tint = mixHex(rng.pick([0xb0705a, 0x9c5f4c, 0xa87f66]), WHITE, 0.1);
  P.walls(x0 - 0.06, z0 - 0.06, x1 + 0.06, z1 + 0.06, 0.16, 1.0, 0x8a8782, 1, 1, 0.5, 0.9);
  facadeWalls(C.brick.at(cx, cz), x0, z0, x1, z1, 1.0, h, tint, 3.3, 3.6, rng);
  flatRoof(C, b, x0, z0, x1, z1, h, STONE, rng, { cornice: 0.2, tank: rng.chance(0.4) });
  const sides = sidesOf(x0, z0, x1, z1);
  const facing = sides.filter((s) => (b.street & s.m) && s.L > 9);
  for (const s of facing.slice(0, 2)) {
    const n = Math.max(1, Math.floor(s.L / 12));
    for (let i = 0; i < n; i++) {
      const mid = (i + 0.5) * (s.L / n);
      panel(D, s, mid - 1.9, mid + 1.9, 0.16, 4.2, 0.06, 0xb9c0c4, C.R.roller);
    }
  }
  if (b.billboard) billboard(C, b, h);
}

function container(C, b) {
  const { x0, z0, x1, z1, h } = b;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const K = C.corrugated.at(cx, cz), D = C.detail.at(cx, cz);
  const stack = Math.max(1, Math.round(h / 2.6));
  const tint = mixHex(b.color, WHITE, 0.18);
  const y0 = 0.16;
  for (const s of sidesOf(x0, z0, x1, z1)) {
    span(K, s, 0, s.L, y0, y0 + h, 0, tint, 0, 0, s.L / 2.4, stack, 0.7, 1);
    if (s.L < 4) for (let k = 0; k < stack; k++) panel(D, s, 0.05, s.L - 0.05, y0 + k * 2.6 + 0.05, y0 + (k + 1) * 2.6 - 0.05, 0.03, tint, C.R.cdoor);
  }
  C.plain.at(cx, cz).flat(x0, z0, x1, z1, y0 + h, shade(b.color, 0.8));
}

// An open parking deck (world/parkdecks.js): a concrete rail and a dark
// open storey, level over level, piers between, tube lights under the
// slabs, and marked bays on the roof. Shops at street level where the
// county records list them.
const DECK_DARK = 0x2b2c2e;
function garage(C, b, levels) {
  const { x0, z0, x1, z1, h } = b, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, foot = b.foot || 0;
  const P = C.plain.at(cx, cz), PN = C.plain.at(cx, cz, 1), L = lookOf(C.city, b);
  const wall = L ? mixHex(L.wall, 0xc9c6bf, 0.35) : 0xc9c6bf, under = shade(wall, 0.45);
  const fh = h / levels, use = useOf(b.tags), shops = use === USE_SHOP || use === USE_MIXED || use === USE_FOOD;
  const rail = Math.min(1.05, fh * 0.34), slabH = 0.35;
  for (const s of sidesOf(x0, z0, x1, z1)) {
    const street = !!(b.street & s.m) && s.L >= 5, n = Math.max(1, Math.round(s.L / 8.5)), step = s.L / n;
    span(P, s, 0, s.L, foot || 0.16, h - 0.6, 0, DECK_DARK, 0, 0, 1, 1, 0.8, 0.8);
    for (let k = Math.round(foot / fh); k < levels; k++) {
      const y = k * fh;
      if (k === 0) {
        if (street && shops) {
          const m = Math.max(1, Math.round(s.L / 4));
          span(C.shopfront.at(cx, cz), s, 0, s.L, 0.16, fh - slabH, 0.12, wall, 0, 0, m / 4, 1, 0.68, 1);
          continue;
        }
        // The street wall, with a way in and out in the middle of a street side.
        const gap = street && s.L > 18 ? 3.6 : 0, mid = s.L / 2;
        if (gap) {
          slab(P, s, 0, mid - gap, 0.2, 0.16, rail, wall, under);
          slab(P, s, mid + gap, s.L, 0.2, 0.16, rail, wall, under);
          frameBox(PN, s, mid - gap, mid + gap, 0, 0.24, fh - slabH - 0.55, fh - slabH - 0.2, 0xe0b040);
        } else slab(P, s, 0, s.L, 0.2, 0.16, rail, wall, under);
        continue;
      }
      slab(P, s, 0, s.L, 0.2, y - slabH, y + rail, wall, under);
    }
    slab(P, s, 0, s.L, 0.2, h - slabH - 0.3, h, wall, under);
    for (let k = 0; k <= n; k++) {
      const a = Math.min(s.L - 0.5, Math.max(0, k * step - 0.25));
      fin(k === 0 || k === n ? P : PN, s, a, a + 0.5, 0.28, foot || 0.16, h, shade(wall, 0.94));
    }
    // Tube lights under each slab, seen from the street.
    const G = C.glow.at(cx, cz);
    if (street) {
      for (let k = Math.round(foot / fh) + (shops ? 1 : 0); k < levels; k++) {
        for (let i = 0; i < n; i++) {
          const a = (i + 0.5) * step, y = (k + 1) * fh - slabH - 0.42;
          if (y < h - 0.8) span(G, s, a - 0.7, a + 0.7, y, y + 0.09, 0.03, 0xf2efdc, 0, 0, 1, 1, 1, 1);
        }
      }
    }
  }
  // The roof is the top level: a deck a meter down behind the rail, with its bays marked.
  const deck = 0x9c9a94, y = h - 0.9;
  C.plain.at(cx, cz, LOW_ONLY).flat(x0, z0, x1, z1, h, deck, 0.95);
  PN.flat(x0 + 0.25, z0 + 0.25, x1 - 0.25, z1 - 0.25, y, deck, 0.95);
  PN.innerWalls(x0 + 0.25, z0 + 0.25, x1 - 0.25, z1 - 0.25, y, h, wall, 0.6, 0.9);
  PN.ring(x0 - 0.2, z0 - 0.2, x1 + 0.2, z1 + 0.2, 0.45, h, wall);
  const long = x1 - x0 >= z1 - z0, a0 = (long ? x0 : z0) + 3, a1 = (long ? x1 : z1) - 3, c0 = (long ? z0 : x0) + 0.4, c1 = (long ? z1 : x1) - 0.4;
  if (c1 - c0 < 15) return;
  for (let a = a0; a <= a1; a += 2.7) {
    for (const c of [c0, c1 - 5]) {
      if (long) PN.flat(a - 0.06, c, a + 0.06, c + 5, y + 0.02, 0xeeeeea, 1);
      else PN.flat(c, a - 0.06, c + 5, a + 0.06, y + 0.02, 0xeeeeea, 1);
    }
  }
}

export function addBuilding(C, b) {
  if (b.style === 'house') house(C, b);
  else if (b.style === 'container') container(C, b);
  else if (b.style === 'shed' || b.style === 'hangar') shed(C, b);
  else if (b.kind === 'warehouse') brickWarehouse(C, b);
  else if (parkDeck(b.fp, b.h) && C.city && C.city.map === 'miami' && !(C.city.frontBoxes && C.city.frontBoxes.get(b))) garage(C, b, parkDeck(b.fp, b.h));
  else tower(C, b);
  // Contact shadow on the ground all round the footprint; on the Low tier
  // the same frame becomes the building's sun-cast shadow (castshade.js).
  const h = Math.max(0, b.h || 0);
  // (A part on a lower part's roof has no frame: its podium's shadow
  // stands for it, and Low has no triangles to spare for more.)
  if (b.foot) return;
  // Frames that cast (h > 0) go to their own mesh when there is one (citymesh.js makeAoCastMaterial).
  const aoB = (h > 0 && C.aoCast) || C.ao;
  if (b.style !== 'container') aoB.at((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2).aoSkirt(b.x0, b.z0, b.x1, b.z1, b.h > 20 ? 2.4 : 1.5, 0.17, 0.52, h);
  else aoB.at((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2).aoSkirt(b.x0, b.z0, b.x1, b.z1, 0.8, 0.17, 0.55, h);
}
