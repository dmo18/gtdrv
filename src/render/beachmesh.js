// Beach life meshes (visual round 6): the items of world/beachlife.js,
// the lifeguard towers of the strip's lots, and the horizon pieces
// (sailboats, cruise ships). Everything goes into the tile builders the
// lots already fill (props near, lotSolid at the middle level), in their
// lit vertex-color material: no draw call and no shader program of its
// own. The horizon is one mesh in that same material.
// Fills MeshBuilder-like objects only (node tests run it); buildHorizon
// alone makes a three.js mesh.
import { MeshBuilder } from './meshbuilder.js';
import { BK, beachLife } from '../world/beachlife.js';
import { BEACH_SMASH } from '../world/propsolid.js';
import { SEA_LEVEL } from '../world/ground.js';

// Brand palette (turquoise, coral, sunset orange, yellow, deep purple, sand) and pastels.
const TURQ = 0x19c3c0, CORAL = 0xff5e5b, ORANGE = 0xff8a2b, YELLOW = 0xffd23f, PURPLE = 0x2b1550, SAND = 0xfff6e8;
const PINK = 0xf7a8c4, MINT = 0xa8e6cf, LILAC = 0xc3a6f0, SKY = 0x8fd3f4, WHITE = 0xf6f3ec, GLASS = 0x24354a;
// Umbrella stripes, by block color: [main, stripe].
export const UMB = [[TURQ, SAND], [CORAL, SAND], [YELLOW, TURQ], [LILAC, SAND], [PINK, SAND], [ORANGE, SAND], [SKY, SAND]];
const TOWEL = [CORAL, TURQ, YELLOW, LILAC, ORANGE, PINK, SKY, MINT];
const BOARD = [TURQ, CORAL, YELLOW, ORANGE, PINK, LILAC, YELLOW, CORAL];
// Towers: [body, trim]; the shape is v % 3 (capsule, ziggurat, prow).
export const TOWER = [[TURQ, CORAL], [PINK, YELLOW], [YELLOW, PURPLE], [MINT, ORANGE], [LILAC, TURQ], [CORAL, SAND]];
const GRASS = [0x7d9a4c, 0x8eaa5a, 0x6c8c44, 0x9cb468, 0xa7b86c, 0x86a050, 0x76964a, 0x93a85e];
const WALL = 0xf2937f, COPING = 0xfff0de, WOOD = 0xc99c6a, WOOD_TOP = 0xd9b183;

// ---- Small geometry helpers (scratch numbers only, no objects) ----
let nx = 0, ny = 0, nz = 0;
function normal(ax, ay, az, bx, by, bz, cx, cy, cz) {
  const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
  nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx;
  const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
  nx /= l; ny /= l; nz /= l;
}
// A triangle seen from both sides (the back a little darker).
function tri2(P, ax, ay, az, bx, by, bz, cx, cy, cz, col, back = 0.8) {
  normal(ax, ay, az, bx, by, bz, cx, cy, cz);
  P.tri(ax, ay, az, bx, by, bz, cx, cy, cz, col, nx, ny, nz);
  P.tri(ax, ay, az, cx, cy, cz, bx, by, bz, col, -nx, -ny, -nz, 0, 0, 0, 0, 0, 0, back);
}
// A triangle turned to face (hx, hy, hz).
function tri1(P, ax, ay, az, bx, by, bz, cx, cy, cz, col, hx, hy, hz, s = 1) {
  normal(ax, ay, az, bx, by, bz, cx, cy, cz);
  if (nx * hx + ny * hy + nz * hz < 0) P.tri(ax, ay, az, cx, cy, cz, bx, by, bz, col, -nx, -ny, -nz, 0, 0, 0, 0, 0, 0, s);
  else P.tri(ax, ay, az, bx, by, bz, cx, cy, cz, col, nx, ny, nz, 0, 0, 0, 0, 0, 0, s);
}
// A quad (a b c d round its edge) turned to face (hx, hy, hz); two sided when two.
function quad1(P, ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, col, hx, hy, hz, two = false) {
  normal(ax, ay, az, bx, by, bz, cx, cy, cz);
  const f = nx * hx + ny * hy + nz * hz < 0;
  if (f) { nx = -nx; ny = -ny; nz = -nz; }
  if (!f) P.quad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, col, nx, ny, nz);
  else P.quad(dx, dy, dz, cx, cy, cz, bx, by, bz, ax, ay, az, col, nx, ny, nz);
  if (two) {
    if (f) P.quad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, col, -nx, -ny, -nz, 0, 0, 1, 1, 0.8);
    else P.quad(dx, dy, dz, cx, cy, cz, bx, by, bz, ax, ay, az, col, -nx, -ny, -nz, 0, 0, 1, 1, 0.8);
  }
}
// A flat rectangle on top (hl along the heading, hw across), y up.
function topRect(P, x, z, hl, hw, h, y, col) {
  const c = Math.cos(h), s = Math.sin(h);
  const ax = x - hl * c - hw * s, az = z - hl * s + hw * c, bx = x + hl * c - hw * s, bz = z + hl * s + hw * c;
  const cx = x + hl * c + hw * s, cz = z + hl * s - hw * c, dx = x - hl * c + hw * s, dz = z - hl * s - hw * c;
  P.quad(ax, y, az, bx, y, bz, cx, y, cz, dx, y, dz, col, 0, 1, 0);
}

// ---- The tower frame: u toward the water (the heading), w across. ----
let fx = 0, fz = 0, fc = 1, fs = 0, fy = 0;
const WX = (u, w) => fx + u * fc - w * fs;
const WZ = (u, w) => fz + u * fs + w * fc;
const ob = (P, u, w, hl, hw, y0, y1, col, top = col) => P.obox(WX(u, w), WZ(u, w), hl, hw, fy + y0, fy + y1, Math.atan2(fs, fc), col, top);
const cy = (P, u, w, y0, y1, r0, r1, sides, col, cap = false) => P.cyl(WX(u, w), WZ(u, w), fy + y0, fy + y1, r0, r1, sides, col, cap);
// A quad from four frame points (u, w, y each), facing (hu, hw, hy) in the frame.
function fq(P, a, b, c, d, col, hu, hw2, hy, two = false) {
  quad1(P, WX(a[0], a[1]), fy + a[2], WZ(a[0], a[1]), WX(b[0], b[1]), fy + b[2], WZ(b[0], b[1]), WX(c[0], c[1]), fy + c[2], WZ(c[0], c[1]),
    WX(d[0], d[1]), fy + d[2], WZ(d[0], d[1]), col, hu * fc - hw2 * fs, hy, hu * fs + hw2 * fc, two);
}
const A = [0, 0, 0], B2 = [0, 0, 0], C2 = [0, 0, 0], D = [0, 0, 0];
const p3 = (o, u, w, y) => { o[0] = u; o[1] = w; o[2] = y; return o; };

/**
 * A lifeguard tower at (x, z) on ground y, facing the water along `heading`
 * (about 3.4 by 3.2 m on its posts, the lot's collision box; a ramp behind).
 * S: the builder of the solid parts (drawn at the middle level), ao: contact shadows or null.
 */
export function drawTower(S, ao, x, z, y, heading, v) {
  fx = x; fz = z; fy = y; fc = Math.cos(heading); fs = Math.sin(heading);
  const [body, trim] = TOWER[((v % 6) + 6) % 6], shape = ((v % 3) + 3) % 3;
  const D0 = 1.9; // deck height
  // Posts and braces.
  for (let k = 0; k < 4; k++) cy(S, k & 1 ? 1.25 : -1.25, k & 2 ? 1.25 : -1.25, 0, D0, 0.1, 0.08, 6, WHITE);
  ob(S, 1.25, 0, 0.05, 1.25, 0.8, 0.9, trim);
  ob(S, -1.25, 0, 0.05, 1.25, 0.8, 0.9, trim);
  // The deck, its front band and rail.
  ob(S, 0.35, 0, 1.8, 1.6, D0, D0 + 0.16, WHITE, 0xe9dcc4);
  ob(S, 2.13, 0, 0.04, 1.62, D0 - 0.02, D0 + 0.18, trim);
  for (const w of [-1.5, 0, 1.5]) ob(S, 2.05, w, 0.04, 0.04, D0 + 0.16, D0 + 1.0, WHITE);
  for (const s of [-1, 1]) ob(S, 0.4, s * 1.55, 1.65, 0.035, D0 + 0.9, D0 + 0.98, trim);
  ob(S, 2.05, 0, 0.05, 1.55, D0 + 0.9, D0 + 0.98, trim);
  // The ramp down behind, with rails.
  const r0 = -1.45, r1 = -5.9, rw = 0.6, yt = D0 + 0.14;
  fq(S, p3(A, r0, -rw, yt), p3(B2, r0, rw, yt), p3(C2, r1, rw, 0.03), p3(D, r1, -rw, 0.03), WOOD_TOP, -0.4, 0, 1);
  for (const s of [-1, 1]) {
    fq(S, p3(A, r0, s * rw, yt), p3(B2, r1, s * rw, 0.03), p3(C2, r1, s * rw, -0.03), p3(D, r0, s * rw, yt - 0.22), WHITE, 0, s, 0);
    fq(S, p3(A, r0, s * rw, yt + 0.9), p3(B2, r1, s * rw, 0.95), p3(C2, r1, s * rw, 0.87), p3(D, r0, s * rw, yt + 0.82), trim, 0, s, 0, true);
    cy(S, r1 + 0.1, s * rw, 0, 0.95, 0.04, 0.04, 4, WHITE);
    cy(S, (r0 + r1) / 2, s * rw, 0, (yt + 0.03) / 2 + 0.9, 0.04, 0.04, 4, WHITE);
  }
  // The cabin.
  const c0 = D0 + 0.16;
  let top;
  if (shape === 0) {
    // Streamline capsule: a round cabin with speed stripes, a saucer roof.
    cy(S, -0.2, 0, c0, c0 + 2.0, 1.12, 1.12, 12, body);
    for (const h of [0.45, 0.72]) cy(S, -0.2, 0, c0 + h, c0 + h + 0.1, 1.15, 1.15, 12, trim);
    ob(S, 0.86, 0, 0.06, 0.62, c0 + 1.05, c0 + 1.65, GLASS);
    for (const s of [-1, 1]) ob(S, -0.2, s * 1.1, 0.32, 0.06, c0 + 1.1, c0 + 1.55, GLASS);
    cy(S, -0.2, 0, c0 + 2.0, c0 + 2.3, 1.45, 1.3, 12, trim, true);
    cy(S, -0.2, 0, c0 + 2.3, c0 + 2.62, 0.62, 0.12, 8, SAND);
    top = c0 + 2.3;
  } else if (shape === 1) {
    // Ziggurat: a stepped crown and a fin.
    ob(S, -0.2, 0, 1.0, 1.15, c0, c0 + 1.85, body);
    ob(S, -0.2, 0, 1.03, 1.18, c0 + 0.5, c0 + 0.6, WHITE);
    ob(S, 0.83, 0, 0.04, 0.78, c0 + 0.85, c0 + 1.55, GLASS);
    for (const s of [-1, 1]) ob(S, -0.2, s * 1.17, 0.5, 0.03, c0 + 0.95, c0 + 1.5, GLASS);
    ob(S, -0.2, 0, 1.3, 1.45, c0 + 1.85, c0 + 2.03, trim);
    ob(S, -0.2, 0, 0.95, 1.05, c0 + 2.03, c0 + 2.25, body);
    ob(S, -0.2, 0, 0.6, 0.68, c0 + 2.25, c0 + 2.45, trim);
    ob(S, -0.2, 0, 0.6, 0.07, c0 + 2.45, c0 + 3.15, trim);
    for (const w of [-0.75, 0, 0.75]) ob(S, 0.82, w, 0.03, 0.05, c0, c0 + 0.5, trim);
    top = c0 + 2.25;
  } else {
    // Prow: a cabin with a pointed front and an eyebrow roof, a rising sun over it.
    ob(S, -0.35, 0, 0.9, 1.1, c0, c0 + 1.9, body);
    // The prow: two slanted walls to the point and its top.
    for (const s of [-1, 1]) {
      fq(S, p3(A, 0.55, s * 1.1, c0), p3(B2, 1.35, 0, c0), p3(C2, 1.35, 0, c0 + 1.9), p3(D, 0.55, s * 1.1, c0 + 1.9), body, 1, s, 0);
      fq(S, p3(A, 0.68, s * 0.86, c0 + 0.95), p3(B2, 1.37, s * 0.06, c0 + 0.95), p3(C2, 1.37, s * 0.06, c0 + 1.6), p3(D, 0.68, s * 0.86, c0 + 1.6), GLASS, 1, s * 1.3, 0);
    }
    tri1(S, WX(0.55, -1.1), fy + c0 + 1.9, WZ(0.55, -1.1), WX(1.35, 0), fy + c0 + 1.9, WZ(1.35, 0), WX(0.55, 1.1), fy + c0 + 1.9, WZ(0.55, 1.1), body, 0, 1, 0);
    ob(S, 0.0, 0, 1.7, 1.45, c0 + 1.9, c0 + 2.06, trim);
    ob(S, 1.55, 0, 0.18, 1.45, c0 + 1.78, c0 + 1.9, trim);
    // The sun: a half disc of rays across the roof, facing the water.
    const R = 1.0, yc = fy + c0 + 2.06, n = 7;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI, a1 = ((i + 1) / n) * Math.PI;
      const col = i & 1 ? YELLOW : ORANGE;
      tri2(S, WX(-0.3, 0), yc, WZ(-0.3, 0), WX(-0.3, Math.cos(a0) * R), yc + Math.sin(a0) * R, WZ(-0.3, Math.cos(a0) * R),
        WX(-0.3, Math.cos(a1) * R), yc + Math.sin(a1) * R, WZ(-0.3, Math.cos(a1) * R), col, 0.85);
    }
    top = c0 + 2.06;
  }
  // The flag pole on the roof, two flags across the wind.
  cy(S, -0.2, shape === 2 ? 1.1 : 0, top, top + 2.7, 0.045, 0.035, 4, WHITE);
  const pw = shape === 2 ? 1.1 : 0, fl = v & 1 ? CORAL : 0xffe680;
  for (let k = 0; k < 2; k++) {
    const yA = top + 2.6 - k * 0.75, col = k ? (v & 2 ? TURQ : 0x7a4fd0) : fl;
    fq(S, p3(A, -0.2, pw, yA), p3(B2, -0.2, pw + 0.95, yA - 0.06), p3(C2, -0.2, pw + 0.95, yA - 0.62), p3(D, -0.2, pw, yA - 0.56), col, 1, 0, 0, true);
  }
  if (ao) ao.aoDisc(x - fc * 0.6, z - fs * 0.6, 3.2, y + 0.044, 0.62, 10);
}

// A striped umbrella: a pole, eight alternating panels (seen from under
// too) and a short valance. P: builder; P1: the builder of the underside
// and the valance (the Normal tier and up), or P.
export function drawUmbrella(P, x, z, y, v, tilt = 0, P1 = P) {
  const [a, b] = UMB[((v % UMB.length) + UMB.length) % UMB.length];
  const top = y + 2.5, rim = y + 2.02, R = 1.3, n = 8;
  const tx = Math.cos(tilt) * 0.12, tz = Math.sin(tilt) * 0.12;
  P.cyl(x, z, y, top, 0.035, 0.03, 4, WHITE);
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, am = (a0 + a1) / 2;
    const x0 = x + Math.cos(a0) * R + tx, z0 = z + Math.sin(a0) * R + tz, x1 = x + Math.cos(a1) * R + tx, z1 = z + Math.sin(a1) * R + tz;
    const col = i & 1 ? b : a;
    tri1(P, x, top, z, x0, rim, z0, x1, rim, z1, col, Math.cos(am), 1.2, Math.sin(am));
    tri1(P1, x, top - 0.06, z, x0, rim, z0, x1, rim, z1, col, -Math.cos(am) * 0.2, -1, -Math.sin(am) * 0.2, 0.62);
    quad1(P1, x0, rim, z0, x1, rim, z1, x1, rim - 0.16, z1, x0, rim - 0.16, z0, i & 1 ? a : b, Math.cos(am), 0, Math.sin(am));
  }
}

// The color of the smashed sand umbrella, lounge chair or cooler of `type` that stood at (x, z)
// (render/combatfx.js throws it whole in that color), or -1 when none of the sand's stood there.
export function beachSmashColor(city, type, x, z) {
  let best = null, bd = 1.5 * 1.5;
  for (const it of beachLife(city)) {
    if (BEACH_SMASH[it.k] !== type) continue;
    const d = (it.x - x) * (it.x - x) + (it.z - z) * (it.z - z);
    if (d < bd) { bd = d; best = it; }
  }
  if (!best) return -1;
  const v = best.v;
  if (best.k === BK.umbrella) return UMB[((v % UMB.length) + UMB.length) % UMB.length][0];
  if (best.k === BK.lounger) return UMB[(v >> 1) % UMB.length][v & 1];
  return TOWEL[(v + 1) & 7];
}

// v: umbrella scheme * 2 + (0 its main color, 1 its stripe).
export function drawLounger(P, x, z, y, h, l, v) {
  // A white frame, a cushion, and a back raised toward the land (-h).
  const c = Math.cos(h), s = Math.sin(h), hl = l / 2, col = UMB[(v >> 1) % UMB.length][v & 1];
  P.obox(x, z, hl - 0.06, 0.3, y + 0.06, y + 0.27, h, WHITE);
  topRect(P, x + c * 0.28, z + s * 0.28, hl - 0.33, 0.28, h, y + 0.285, col);
  // The back: a slab from the head of the bed up and back, 55 degrees.
  const bx = x - c * (hl - 0.62), bz = z - s * (hl - 0.62), tx = x - c * (hl + 0.05), tz = z - s * (hl + 0.05), w = 0.29;
  quad1(P, bx - s * w, y + 0.3, bz + c * w, bx + s * w, y + 0.3, bz - c * w, tx + s * w, y + 0.9, tz - c * w, tx - s * w, y + 0.9, tz + c * w, col, c * 0.8, 0.6, s * 0.8, true);
}

/** One beach item (world/beachlife.js) into the builders of C (props, solid, paint, ao). */
export function drawBeachItem(C, it) {
  const { x, z } = it;
  // A smashed umbrella, lounge chair or cooler (world/propsolid.js BEACH_SMASH) is left out of a rebuilt tile.
  if (BEACH_SMASH[it.k] && C.city && typeof C.city.propBroken === 'function' && C.city.propBroken(x, z)) return 0;
  const y = 0, h = it.h;
  const near = (q) => C.props.at(x, z, q), far = (q) => C.solid.at(x, z, q);
  switch (it.k) {
    case BK.wall: {
      const P = near(0);
      P.obox(x, z, it.l / 2, 0.17, y - 0.05, y + 0.42, h, WALL, COPING);
      P.obox(x, z, it.l / 2 - 0.02, 0.18, y + 0.26, y + 0.32, h, TURQ);
      break;
    }
    case BK.pillar: {
      const P = near(0);
      P.obox(x, z, 0.24, 0.24, y - 0.05, y + 0.78, h, WALL, COPING);
      P.obox(x, z, 0.3, 0.3, y + 0.78, y + 0.88, h, it.v ? YELLOW : TURQ);
      P.cyl(x, z, y + 0.88, y + 1.05, 0.16, 0.05, 6, it.v ? CORAL : YELLOW);
      break;
    }
    case BK.tuft: {
      const P = near(it.v % 3 ? 1 : 0);
      const n = 6, L = it.l;
      for (let i = 0; i < n; i++) {
        const a = h + i * 1.0472, ca = Math.cos(a), sa = Math.sin(a), len = 0.7 * L * (0.6 + 0.08 * ((i * 3 + it.v) % 5));
        const bx = x + ca * 0.06, bz = z + sa * 0.06, wx = -sa * 0.045, wz = ca * 0.045;
        tri2(P, bx - wx, y, bz - wz, bx + wx, y, bz + wz, x + ca * len * 0.42, y + len, z + sa * len * 0.42, GRASS[(it.v + i) & 7], 0.75);
      }
      break;
    }
    case BK.oats: {
      const P = near(1);
      for (let i = 0; i < 3; i++) {
        const a = h + i * 2.1, ca = Math.cos(a), sa = Math.sin(a), len = 0.75 + 0.14 * i + 0.15 * it.l;
        const tx = x + ca * len * 0.16, tz = z + sa * len * 0.16, wx = -sa * 0.025, wz = ca * 0.025;
        tri2(P, x - wx, y, z - wz, x + wx, y, z + wz, tx, y + len, tz, 0x9aa060, 0.75);
        // The seed head: a golden spike down the top of the stalk.
        tri2(P, tx - wx * 1.6, y + len - 0.3, tz - wz * 1.6, tx + wx * 1.6, y + len - 0.3, tz + wz * 1.6, tx + ca * 0.05, y + len + 0.06, tz + sa * 0.05, 0xd8b45c, 0.8);
      }
      // Low leaves round its foot.
      for (let i = 0; i < 3; i++) {
        const a = h + 0.6 + i * 2.1, ca = Math.cos(a), sa = Math.sin(a);
        tri2(P, x - sa * 0.05, y, z + ca * 0.05, x + sa * 0.05, y, z - ca * 0.05, x + ca * 0.35, y + 0.32, z + sa * 0.35, GRASS[(it.v + i + 2) & 7], 0.75);
      }
      break;
    }
    case BK.walk: {
      const P = near(0), c = Math.cos(h), s = Math.sin(h);
      P.obox(x, z, it.l / 2, 0.9, y - 0.04, y + 0.1, h, WOOD, WOOD_TOP);
      for (let t = -it.l / 2 + 0.3; t < it.l / 2; t += 0.6) topRect(P, x + c * t, z + s * t, 0.02, 0.9, h, y + 0.105, 0x9c7449);
      for (const e of [-1, 1]) {
        const px = x + c * e * (it.l / 2 - 0.1), pz = z + s * e * (it.l / 2 - 0.1);
        for (const w of [-0.85, 0.85]) P.cyl(px - s * w, pz + c * w, y, y + 0.75, 0.06, 0.06, 4, WOOD);
      }
      break;
    }
    case BK.umbrella:
      // (l: the band of rows; on the Low tier only the rows by the hotels.)
      drawUmbrella(far(it.l ? 1 : 0), x, z, y, it.v, it.x * 0.37, far(1));
      if (C.ao) C.ao.at(x, z).aoDisc(x + 0.15, z + 0.1, 1.5, y + 0.044, 0.7, 8);
      break;
    case BK.lounger:
      drawLounger(far(1), x, z, y, h, it.l, it.v);
      break;
    case BK.towel: {
      const P = near(1), col = TOWEL[it.v & 7], st = TOWEL[(it.v + 3) & 7], c = Math.cos(h), s = Math.sin(h);
      topRect(P, x, z, 0.9, 0.45, h, y + 0.02, col);
      for (const e of [-0.62, 0.62]) topRect(P, x + c * e, z + s * e, 0.09, 0.45, h, y + 0.03, st);
      topRect(P, x, z, 0.04, 0.45, h, y + 0.03, SAND);
      break;
    }
    case BK.cooler: {
      const P = near(1), col = TOWEL[(it.v + 1) & 7];
      P.obox(x, z, 0.3, 0.21, y, y + 0.34, h, col);
      P.obox(x, z, 0.32, 0.23, y + 0.34, y + 0.42, h, WHITE);
      break;
    }
    case BK.volley: {
      // h: along the court (16 by 8 m); the net across its middle.
      const P = far(0), Pn = near(0), c = Math.cos(h), s = Math.sin(h), hl = it.l / 2, hw = 4;
      for (const e of [-1, 1]) {
        const px = x - s * e * (hw + 0.6), pz = z + c * e * (hw + 0.6);
        P.cyl(px, pz, y, y + 2.55, 0.07, 0.06, 6, WHITE);
        P.cyl(px, pz, y + 2.2, y + 2.55, 0.08, 0.08, 6, it.v ? CORAL : TURQ);
      }
      P.obox(x, z, 0.02, hw + 0.55, y + 1.6, y + 2.36, h, 0x30305a);
      P.obox(x, z, 0.03, hw + 0.55, y + 2.33, y + 2.43, h, WHITE);
      // The court's rope lines on the sand.
      const L = it.v ? CORAL : TURQ;
      for (const e of [-1, 1]) {
        topRect(Pn, x + c * e * hl, z + s * e * hl, 0.04, hw, h, y + 0.015, L);
        topRect(Pn, x - s * e * hw, z + c * e * hw, hl, 0.04, h, y + 0.015, L);
      }
      break;
    }
    case BK.surf: {
      // A board stuck in the sand, nose up, its flat face across h, leaning a little.
      const P = near(0), L = it.l, c = Math.cos(h), s = Math.sin(h), lean = 0.16;
      const a = BOARD[it.v & 7], b = it.v >= 6 ? 0xd8382c : WHITE;
      // Outline (w across, t up the board): foot, hips, shoulders, nose.
      const W = [0.22, 0.27, 0.2, 0.0], T = [0, 0.45, 0.8, 1.0];
      for (let i = 0; i < 3; i++) {
        const t0 = T[i] * L, t1 = T[i + 1] * L, w0 = W[i], w1 = W[i + 1], col = i === 1 ? b : a;
        const u0 = t0 * lean, u1 = t1 * lean;
        const ax2 = x + c * u0 - s * w0, az2 = z + s * u0 + c * w0, bx2 = x + c * u0 + s * w0, bz2 = z + s * u0 - c * w0;
        const cx2 = x + c * u1 + s * w1, cz2 = z + s * u1 - c * w1, dx2 = x + c * u1 - s * w1, dz2 = z + s * u1 + c * w1;
        tri2(P, ax2, y + t0, az2, bx2, y + t0, bz2, cx2, y + t1, cz2, col, 0.85);
        if (w1 > 0) tri2(P, ax2, y + t0, az2, cx2, y + t1, cz2, dx2, y + t1, dz2, col, 0.85);
      }
      break;
    }
    case BK.kite: {
      // A diamond kite at height it.y, a half in each color, a bow tail.
      const P = far(0), s2 = it.l, c = Math.cos(h), s = Math.sin(h), ky = it.y;
      const [ca, cb] = UMB[it.v % 6];
      // The kite's face leans back 30 degrees: up the face is (lean c, cos, lean s).
      const lu = 0.5, wx = -s, wz = c;
      const pt = (wq, uq, o) => { o[0] = x + wx * wq + c * uq * lu; o[1] = ky + uq * 0.87; o[2] = z + wz * wq + s * uq * lu; return o; };
      const T0 = pt(0, 0.9 * s2, A), L0 = pt(-0.55 * s2, 0.2 * s2, B2), R0 = pt(0.55 * s2, 0.2 * s2, C2), B0 = pt(0, -0.8 * s2, D);
      tri2(P, T0[0], T0[1], T0[2], L0[0], L0[1], L0[2], B0[0], B0[1], B0[2], ca, 0.8);
      tri2(P, T0[0], T0[1], T0[2], B0[0], B0[1], B0[2], R0[0], R0[1], R0[2], cb, 0.8);
      // The tail: four bows, down and off downwind.
      for (let i = 1; i <= 4; i++) {
        const bx = B0[0] - c * 0.25 * i, by = B0[1] - 0.45 * i, bz = B0[2] - s * 0.25 * i, col = i & 1 ? cb : ca;
        tri2(P, bx - wx * 0.14, by + 0.08, bz - wz * 0.14, bx + wx * 0.14, by + 0.08, bz + wz * 0.14, bx, by - 0.12, bz, col, 0.8);
      }
      break;
    }
    case BK.buoy: {
      const P = far(it.v === 1 ? 0 : 1), col = it.v === 1 ? ORANGE : it.v === 2 ? CORAL : YELLOW, r = it.v === 1 ? 0.34 : 0.24;
      P.cyl(x, z, SEA_LEVEL - 0.2, SEA_LEVEL + 0.22, r, r * 0.85, 6, col, true);
      if (it.v === 1) P.cyl(x, z, SEA_LEVEL + 0.22, SEA_LEVEL + 0.75, 0.04, 0.04, 4, WHITE);
      break;
    }
    case BK.rope:
      // A float line: white floats on a rope, riding just over the swell.
      far(1).obox(x, z, it.l / 2 - 0.3, 0.07, SEA_LEVEL + 0.1, SEA_LEVEL + 0.2, h, WHITE);
      break;
    default:
      return 0;
  }
  return 1;
}

/** The beach items of a city by the tile (tileOf(x, z)) of their anchor: an array of nTiles lists. */
export function beachByTile(city, tileOf, nTiles) {
  const out = [];
  for (let k = 0; k < nTiles; k++) out.push([]);
  for (const it of beachLife(city)) out[tileOf(it.ax, it.az)].push(it);
  return out;
}

// ---- The horizon: sailboats and cruise ships, far out, one mesh. ----
function sailboat(P, x, z, h, s, v) {
  const c = Math.cos(h), sn = Math.sin(h), L = 9 * s, W = 1.4 * s;
  const hull = v === 2 ? PURPLE : v === 4 ? TURQ : WHITE;
  P.obox(x, z, L / 2, W, SEA_LEVEL - 0.3, SEA_LEVEL + 0.9 * s, h, hull, WHITE);
  // The bow: a wedge forward.
  const bx = x + c * L / 2, bz = z + sn * L / 2, tx = x + c * (L / 2 + 2.2 * s), tz = z + sn * (L / 2 + 2.2 * s);
  for (const e of [-1, 1]) tri1(P, bx - sn * W * e, SEA_LEVEL - 0.3, bz + c * W * e, bx - sn * W * e, SEA_LEVEL + 0.9 * s, bz + c * W * e, tx, SEA_LEVEL + 0.9 * s, tz, hull, -sn * e, 0, c * e);
  tri1(P, bx - sn * W, SEA_LEVEL + 0.9 * s, bz + c * W, bx + sn * W, SEA_LEVEL + 0.9 * s, bz - c * W, tx, SEA_LEVEL + 0.9 * s, tz, WHITE, 0, 1, 0);
  // Mast, mainsail, jib.
  const mx = x + c * L * 0.1, mz = z + sn * L * 0.1, H = 12 * s;
  P.cyl(mx, mz, SEA_LEVEL + 0.9 * s, SEA_LEVEL + H, 0.08 * s, 0.06 * s, 4, WHITE);
  const sail = v === 1 ? CORAL : v === 3 ? YELLOW : WHITE, jib = v === 0 ? TURQ : v === 5 ? ORANGE : WHITE;
  const ax = x - c * L * 0.38, az = z - sn * L * 0.38;
  tri2(P, mx, SEA_LEVEL + H - 0.3, mz, mx, SEA_LEVEL + 1.6 * s, mz, ax + sn * 0.6, SEA_LEVEL + 1.7 * s, az - c * 0.6, sail, 0.85);
  tri2(P, mx, SEA_LEVEL + H - 1.0, mz, tx - c * 0.3, SEA_LEVEL + 1.0 * s, tz - sn * 0.3, mx + c * 0.6 + sn * 0.5, SEA_LEVEL + 1.4 * s, mz + sn * 0.6 - c * 0.5, jib, 0.85);
}

function cruiseShip(P, x, z, h, s, v) {
  const c = Math.cos(h), sn = Math.sin(h), L = 150 * s, W = 13 * s;
  const at = (u) => [x + c * u, z + sn * u];
  const y0 = SEA_LEVEL - 1;
  const hullTop = SEA_LEVEL + 9 * s;
  P.obox(x, z, L / 2, W, y0, hullTop, h, WHITE, 0xdcd8cc);
  P.obox(x, z, L / 2 + 0.05, W + 0.05, y0, SEA_LEVEL + 2.2 * s, h, v ? TURQ : PURPLE);
  P.obox(x, z, L / 2 + 0.06, W + 0.06, SEA_LEVEL + 3.2 * s, SEA_LEVEL + 3.8 * s, h, v ? CORAL : TURQ);
  // The bow wedge.
  const [bx, bz] = at(L / 2), [tx, tz] = at(L / 2 + 22 * s);
  for (const e of [-1, 1]) {
    quad1(P, bx - sn * W * e, y0, bz + c * W * e, tx, y0 + 3 * s, tz, tx, hullTop + 1.5 * s, tz, bx - sn * W * e, hullTop, bz + c * W * e, WHITE, -sn * e + c * 0.3, 0, c * e + sn * 0.3);
  }
  tri1(P, bx - sn * W, hullTop, bz + c * W, bx + sn * W, hullTop, bz - c * W, tx, hullTop + 1.5 * s, tz, 0xdcd8cc, 0, 1, 0);
  // Decks: stepped back from the bow, a band of windows each.
  let yd = hullTop;
  for (let k = 0; k < 5; k++) {
    const hl = L / 2 - 8 * s - k * 6 * s, hw = W - 0.8 * s - k * 0.4 * s, [dx, dz] = at(-6 * s - k * 3 * s), dh = 2.8 * s;
    P.obox(dx, dz, hl, hw, yd, yd + dh, h, WHITE);
    P.obox(dx, dz, hl - 0.5, hw + 0.04, yd + dh * 0.35, yd + dh * 0.7, h, GLASS);
    yd += dh;
  }
  // Funnel (raked) in brand colors.
  const [fx2, fz2] = at(-L * 0.28);
  P.obox(fx2, fz2, 7 * s, 3.2 * s, yd, yd + 7 * s, h, v ? CORAL : TURQ, PURPLE);
  P.obox(fx2, fz2, 7.05 * s, 3.25 * s, yd + 4.6 * s, yd + 5.8 * s, h, YELLOW);
}

/** One mesh of the horizon pieces (world/beachlife.js horizonLife) in `material`, or null. */
export function buildHorizon(items, material) {
  if (!items || !items.length) return null;
  const P = new MeshBuilder(false);
  for (const it of items) {
    if (it.k === 'ship') cruiseShip(P, it.x, it.z, it.h, it.s, it.v);
    else sailboat(P, it.x, it.z, it.h, it.s, it.v);
  }
  const m = P.build(material);
  if (m) { m.name = 'beach-horizon'; m.castShadow = false; m.receiveShadow = false; }
  return m;
}

/**
 * A promenade lamp: a slim turquoise post on a coral base, a stepped Deco
 * collar and a pale globe (about 90 triangles); its globe glows at night
 * (G: the glow builder or null).
 */
export function decoLamp(P, G, x, z, y) {
  P.cyl(x, z, y, y + 0.5, 0.17, 0.13, 6, CORAL, true);
  P.cyl(x, z, y + 0.5, y + 3.9, 0.075, 0.06, 6, TURQ);
  P.cyl(x, z, y + 3.9, y + 4.0, 0.16, 0.16, 6, CORAL, true);
  P.cyl(x, z, y + 4.0, y + 4.08, 0.11, 0.11, 6, YELLOW, true);
  // The globe: two cones, and a little finial.
  P.cyl(x, z, y + 4.08, y + 4.36, 0.12, 0.26, 8, 0xfff4d6);
  P.cyl(x, z, y + 4.36, y + 4.66, 0.26, 0.06, 8, 0xfff4d6, true);
  P.cyl(x, z, y + 4.66, y + 4.8, 0.03, 0.01, 4, CORAL);
  if (G) G.box(x - 0.2, z - 0.2, x + 0.2, z + 0.2, y + 4.12, y + 4.6, 0xfff2c4);
}
