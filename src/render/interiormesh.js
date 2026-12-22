// The drawn room of a walk-in place (world/interiors.js roomLayout): the
// shell boxes and every prop built from real parts (a palm has a pot, a
// ringed trunk and fronds with leaflets; a paint chip has a frame, a face
// and a label) into two meshes, a clerk and dressed figures that reuse the
// people mesh, and for the showroom one car on a turning plinth.
//
// No new shader program, two draws for the whole room:
//   lit   every solid surface, one vertex colored mesh drawn through an
//         InstancedMesh of one: the material settings of the crowd
//         (render/crowd.js), so it shares that program.
//         The showroom's room and furniture come from Blender with their
//         light baked in (scripts/blender-room/, loadRoomModel): the same
//         mesh and material, its normals all up, so the two lights are one
//         plain gain that BAKE_GAIN takes out again.
//   glow  lamps, neon, the sign's letters, window panes, light shafts and
//         the polished floor's colored reflections: one unlit see-through
//         vertex colored mesh with the settings of the street signs
//         (render/shopsigns.js), so it shares that program.
// People keep the shared person material and the car its own materials.
// Built on entry, disposed on exit; update(dt) only moves what exists.
import * as THREE from 'three';
import { createPersonMesh, updatePersonMesh, releasePersonMesh, PERSON_PALETTES } from './personmesh.js';
import { createVehicleMesh, updateVehicleMesh, releaseVehicleMesh, vehicleModelState } from './vehiclemesh.js';
import { decodeRoom } from './roompack.js';
import { createCarMirror } from './carmirror.js';
import { createWalker } from '../entities/onfoot.js';
import { createVehicle } from '../entities/vehicle.js';
import { toWorld, headingOut, WALL_T, DOOR_HALF } from '../world/interiors.js';
import { glyph } from '../world/sbfronts.js';
import { CAR_PAINTS, outfitLook } from '../core/shopstock.js';
import { createRng } from '../core/rng.js';

export const ROOM_TRIANGLES_MAX = 15000; // lit + glow, every room

// Color names (sRGB). The shell boxes and the props use these.
const HEX = {
  oak: 0xd9b48a, oak2: 0xc9a074, oak3: 0xe3c49c, tile: 0xe9e3d8, tile2: 0xf6f1e8, grout: 0xb9b2a6, concrete: 0x8f9593, concrete2: 0xa4aaa6, wood: 0xb07a4c, wood2: 0x8e5e3a, wood3: 0xc58f5c,
  ceiling: 0xfbf7f0, white: 0xf5efe6, cream: 0xf6e8cf, sea: 0x2c7c80, frame: 0xf7f5f0,
  mint: 0x8fd8c2, coral: 0xf0707e, peach: 0xf7c2a0, teal: 0x22a397, blush: 0xf2b3c0, lime: 0xc4f05a, aqua: 0x35d0c0,
  steel: 0x8c949c, chrome: 0xdfe4e8, navy: 0x24345a, sage: 0xa9c2a0, gold: 0xd8b45a, graphite: 0x2a2d33, dark: 0x17191d,
  terracotta: 0xc86f4a, soil: 0x3a2a1e, trunk: 0x8a6a48, trunk2: 0x6e5236, frond: 0x2f8a46, frond2: 0x4fae5a, leaf: 0x2c7d3e, leaf2: 0x5bbf6a,
  counter: 0x4b3a2c, slate: 0x3b4a52, olive: 0x5f6b45, khaki: 0xb8a77a, crate: 0x9b7a4a, crate2: 0x7a5c34, red: 0xd23a3a, paper: 0xf3eee2,
  cushion: 0xf8f3ea, peg: 0xe4e0d4, glassdark: 0x1d3540, daylight: 0xfff6dc,
};

const col = new THREE.Color();
function rgb(name, k = 1) {
  const h = typeof name === 'number' ? name : HEX[name] !== undefined ? HEX[name] : HEX.white;
  col.setHex(h);
  return [col.r * k, col.g * k, col.b * k];
}

// ---- the geometry kit ------------------------------------------------------------
// Local space: x = u, y up, z = -v (the group turns u along the face).
// Points are [x, y, z]; P(u, y, v) makes one from room coordinates.
const P = (u, y, v) => [u, y, -v];

function createKit() {
  const lp = [], ln = [], lc = [], gp = [], gc = [];
  const tri = (A, B, C, ca, cb, cc) => {
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return; // a corner on another: nothing to draw
    nx /= l; ny /= l; nz /= l;
    lp.push(A[0], A[1], A[2], B[0], B[1], B[2], C[0], C[1], C[2]);
    ln.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    lc.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cc[0], cc[1], cc[2]);
  };
  // A lit triangle turned to face `hint`.
  const htri = (A, B, C, hint, ca, cb, cc) => {
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) tri(A, C, B, ca, cc, cb);
    else tri(A, B, C, ca, cb, cc);
  };
  // A lit quad A B C D (round its edge), turned to face `hint` (a direction).
  const quad = (A, B, C, D, hint, ca, cb = ca, cc = cb, cd = ca) => {
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (hint && nx * hint[0] + ny * hint[1] + nz * hint[2] < 0) { tri(A, D, C, ca, cd, cc); tri(A, C, B, ca, cc, cb); return; }
    tri(A, B, C, ca, cb, cc);
    tri(A, C, D, ca, cc, cd);
  };
  // Both faces of a thin quad (leaves, cloth).
  const sheet = (A, B, C, D, ca, cb = ca, cc = cb, cd = ca) => {
    tri(A, B, C, ca, cb, cc); tri(A, C, D, ca, cc, cd);
    tri(A, C, B, ca, cc, cb); tri(A, D, C, ca, cd, cc);
  };
  // A box by center and size in room coordinates, turned `rot` about y (u toward v).
  // c: color (a name or [r, g, b]); o.top, o.low: other colors for the top and the foot of the sides.
  const box = (u, v, y, su, sv, sy, c, o = null) => {
    const base = Array.isArray(c) ? c : rgb(c);
    const top = o && o.top ? (Array.isArray(o.top) ? o.top : rgb(o.top)) : base;
    const low = o && o.low ? (Array.isArray(o.low) ? o.low : rgb(o.low)) : base;
    const rot = (o && o.rot) || 0, cs = Math.cos(rot), sn = Math.sin(rot);
    const hu = su / 2, hv = sv / 2, y0 = y - sy / 2, y1 = y + sy / 2;
    const pt = (a, b, yy) => P(u + a * cs - b * sn, yy, v + a * sn + b * cs);
    const c00 = pt(-hu, -hv), c10 = pt(hu, -hv), c11 = pt(hu, hv), c01 = pt(-hu, hv);
    const at = (p, yy) => [p[0], yy, p[2]];
    const ring = [c00, c10, c11, c01];
    for (let k = 0; k < 4; k++) {
      const a = ring[k], b = ring[(k + 1) % 4];
      const mx = (a[0] + b[0]) / 2 - u, mz = (a[2] + b[2]) / 2 + v;
      if (o && o.skip && o.skip[k]) continue;
      quad(at(a, y0), at(b, y0), at(b, y1), at(a, y1), [mx, 0, mz], low, low, base, base);
    }
    if (!(o && o.noTop)) quad(at(c00, y1), at(c10, y1), at(c11, y1), at(c01, y1), [0, 1, 0], top);
    if (o && o.bottom) quad(at(c00, y0), at(c10, y0), at(c11, y0), at(c01, y0), [0, -1, 0], base);
  };
  // A turned shape: profile [[r, y, color?], ...] from the bottom up, n sides, about (u, v).
  // Each ring may carry its own color; a ring of r 0 closes the shape.
  const lathe = (u, v, prof, n, c, o = null) => {
    const base = Array.isArray(c) ? c : rgb(c);
    const a0 = (o && o.a0) || 0, span = (o && o.span) || Math.PI * 2;
    const sx = (o && o.sx) || 1, sz = (o && o.sz) || 1;
    const segs = n;
    for (let i = 0; i + 1 < prof.length; i++) {
      const [r0, y0, k0] = prof[i], [r1, y1, k1] = prof[i + 1];
      const ca = k0 ? (Array.isArray(k0) ? k0 : rgb(k0)) : base, cb = k1 ? (Array.isArray(k1) ? k1 : rgb(k1)) : base;
      for (let s = 0; s < segs; s++) {
        const t0 = a0 + span * s / n, t1 = a0 + span * (s + 1) / n, tm = (t0 + t1) / 2;
        const p = (r, t, yy) => P(u + Math.cos(t) * r * sx, yy, v + Math.sin(t) * r * sz);
        const dy = r0 - r1, dr = y1 - y0; // outward normal of the side in (r, y)
        const hint = [Math.cos(tm) * dr * sx, dy, -Math.sin(tm) * dr * sz];
        if (r0 < 1e-6 && r1 < 1e-6) continue;
        if (r0 < 1e-6) htri(p(0, t0, y0), p(r1, t1, y1), p(r1, t0, y1), hint, ca, cb, cb);
        else if (r1 < 1e-6) htri(p(r0, t0, y0), p(r0, t1, y0), p(0, t0, y1), hint, ca, ca, cb);
        else quad(p(r0, t0, y0), p(r0, t1, y0), p(r1, t1, y1), p(r1, t0, y1), hint, ca, ca, cb, cb);
      }
    }
  };
  const cyl = (u, v, y0, y1, r0, r1, n, c, ctop = null) => lathe(u, v, [[0, y0], [r0, y0], [r1, y1], [0, y1, ctop]], n, c);
  // A bar between two room points (u, y, v), square section `t`.
  const bar = (a, b, t, c) => {
    const du = b[0] - a[0], dy = b[1] - a[1], dv = b[2] - a[2];
    const l = Math.hypot(du, dy, dv) || 1;
    if (Math.abs(dy) > Math.max(Math.abs(du), Math.abs(dv))) { box((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, (a[1] + b[1]) / 2, t, t, l, c); return; }
    const rot = Math.atan2(dv, du);
    const len = Math.hypot(du, dv);
    box((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, (a[1] + b[1]) / 2, len, t, t, c, { rot });
  };

  // ---- glow: see-through unlit quads, colors with alpha ----
  const gtri = (A, B, C, ca, cb, cc) => {
    gp.push(A[0], A[1], A[2], B[0], B[1], B[2], C[0], C[1], C[2]);
    gc.push(ca[0], ca[1], ca[2], ca[3], cb[0], cb[1], cb[2], cb[3], cc[0], cc[1], cc[2], cc[3]);
  };
  const gquad = (A, B, C, D, ca, cb = ca, cc = cb, cd = ca) => { gtri(A, B, C, ca, cb, cc); gtri(A, C, D, ca, cc, cd); };
  // A flat disc (or an ellipse with ru, rv) facing up or down at height y: center color to edge color.
  const gdisc = (u, v, y, ru, rv, cin, cout, n = 16) => {
    for (let s = 0; s < n; s++) {
      const t0 = Math.PI * 2 * s / n, t1 = Math.PI * 2 * (s + 1) / n;
      gtri(P(u, y, v), P(u + Math.cos(t0) * ru, y, v + Math.sin(t0) * rv), P(u + Math.cos(t1) * ru, y, v + Math.sin(t1) * rv), cin, cout, cout);
    }
  };
  // A flat ring at height y.
  const gring = (u, v, y, r0, r1, c0, c1, n = 32) => {
    for (let s = 0; s < n; s++) {
      const t0 = Math.PI * 2 * s / n, t1 = Math.PI * 2 * (s + 1) / n;
      gquad(P(u + Math.cos(t0) * r0, y, v + Math.sin(t0) * r0), P(u + Math.cos(t1) * r0, y, v + Math.sin(t1) * r0), P(u + Math.cos(t1) * r1, y, v + Math.sin(t1) * r1), P(u + Math.cos(t0) * r1, y, v + Math.sin(t0) * r1), c0, c0, c1, c1);
    }
  };
  // An upright band round (u, v) of radius r between y0 and y1.
  const gband = (u, v, r, y0, y1, c0, c1, n = 32) => {
    for (let s = 0; s < n; s++) {
      const t0 = Math.PI * 2 * s / n, t1 = Math.PI * 2 * (s + 1) / n;
      gquad(P(u + Math.cos(t0) * r, y0, v + Math.sin(t0) * r), P(u + Math.cos(t1) * r, y0, v + Math.sin(t1) * r), P(u + Math.cos(t1) * r, y1, v + Math.sin(t1) * r), P(u + Math.cos(t0) * r, y1, v + Math.sin(t0) * r), c0, c0, c1, c1);
    }
  };
  // A cone of light from a lens (top) to a pool (bottom): open, faint, fading down.
  const gcone = (top, rt, bot, rb, ctop, cbot, n = 14) => {
    for (let s = 0; s < n; s++) {
      const t0 = Math.PI * 2 * s / n, t1 = Math.PI * 2 * (s + 1) / n;
      const a = (p, r, t) => [p[0] + Math.cos(t) * r, p[1], p[2] + Math.sin(t) * r];
      gquad(a(top, rt, t0), a(top, rt, t1), a(bot, rb, t1), a(bot, rb, t0), ctop, ctop, cbot, cbot);
    }
  };
  return {
    tri, htri, quad, sheet, box, lathe, cyl, bar, gtri, gquad, gdisc, gring, gband, gcone,
    get litTriangles() { return lp.length / 9; },
    get glowTriangles() { return gp.length / 9; },
    // bakedP, bakedC (optional): triangles that carry their own light, put first with normals straight up.
    build(bakedP = null, bakedC = null) {
      const lit = new THREE.BufferGeometry();
      const nb = bakedP ? bakedP.length : 0;
      const pos = new Float32Array(nb + lp.length), nrm = new Float32Array(nb + ln.length), colr = new Float32Array(nb + lc.length);
      if (nb) {
        pos.set(bakedP);
        colr.set(bakedC);
        for (let i = 1; i < nb; i += 3) nrm[i] = 1;
      }
      pos.set(lp, nb); nrm.set(ln, nb); colr.set(lc, nb);
      lit.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      lit.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
      lit.setAttribute('color', new THREE.BufferAttribute(colr, 3));
      const glow = new THREE.BufferGeometry();
      glow.setAttribute('position', new THREE.BufferAttribute(new Float32Array(gp), 3));
      glow.setAttribute('color', new THREE.BufferAttribute(new Float32Array(gc), 4));
      const nor = new Float32Array(gp.length);
      for (let i = 1; i < nor.length; i += 3) nor[i] = 1; // a normal for every corner, as the street signs have
      glow.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      return { lit, glow };
    },
  };
}

// ---- walls -------------------------------------------------------------------------
// A wall frame: wp(a, y, o) is the point `a` along the wall, `y` up, `o` out into the room.
function wallFrame(layout, wall) {
  const hw = layout.w / 2, d = layout.d;
  if (wall === 'back') return { wp: (a, y, o) => P(a, y, d - o), n: [0, 0, 1], dir: 1, ru: (a, o) => [a, d - o] };
  if (wall === 'left') return { wp: (a, y, o) => P(-hw + o, y, a), n: [1, 0, 0], dir: 1, ru: (a, o) => [-hw + o, a] };
  if (wall === 'right') return { wp: (a, y, o) => P(hw - o, y, a), n: [-1, 0, 0], dir: -1, ru: (a, o) => [hw - o, a] };
  return { wp: (a, y, o) => P(a, y, WALL_T + o), n: [0, 0, -1], dir: -1, ru: (a, o) => [a, WALL_T + o] };
}
// A box standing against a wall: `a` along, `y` center height, sizes along, up, out.
function wallBox(K, F, a, y, sa, sy, so, o, c, opt) {
  const [u, v] = F.ru(a, o + so / 2);
  const alongU = F.n[0] === 0;
  K.box(u, v, y, alongU ? sa : so, alongU ? so : sa, sy, c, opt);
}
// Stroke letters (world/sbfronts.js glyphs) on a wall, centered on `a`, as glow with a soft halo.
function wallText(K, F, a, y, lh, text, ink, o, halo = null) {
  const u = lh / 6, cw = u * 4, gap = u * 1.6, th = Math.max(0.018, u * 1.05);
  const n = text.length, width = n * cw + (n - 1) * gap;
  let s0 = a - F.dir * width / 2;
  const stroke = (x0, y0, x1, y1, t, c, oo) => {
    let dx = x1 - x0, dy = y1 - y0;
    const l = Math.hypot(dx, dy) || 1;
    dx /= l; dy /= l;
    const ex = dx * t / 2, ey = dy * t / 2, wx = -dy * t / 2, wy = dx * t / 2;
    K.gquad(F.wp(x0 - ex - wx, y0 - ey - wy, oo), F.wp(x1 + ex - wx, y1 + ey - wy, oo), F.wp(x1 + ex + wx, y1 + ey + wy, oo), F.wp(x0 - ex + wx, y0 - ey + wy, oo), c);
  };
  for (const ch of text) {
    for (const s of glyph(ch)) {
      const x0 = s0 + F.dir * s[0] * u, x1 = s0 + F.dir * s[2] * u, y0 = y + s[1] * u, y1 = y + s[3] * u;
      if (halo) stroke(x0, y0, x1, y1, th * 3.2, halo, o + 0.004);
      stroke(x0, y0, x1, y1, th, ink, o + 0.008);
    }
    s0 += F.dir * (cw + gap);
  }
  return width;
}
// A neon tube along a wall (a flat strip with a halo).
function wallNeon(K, F, a0, a1, y, t, c, o = 0.02) {
  const halo = [c[0], c[1], c[2], 0.22];
  K.gquad(F.wp(a0, y - t * 2.2, o), F.wp(a1, y - t * 2.2, o), F.wp(a1, y + t * 2.2, o), F.wp(a0, y + t * 2.2, o), halo);
  K.gquad(F.wp(a0, y - t / 2, o + 0.004), F.wp(a1, y - t / 2, o + 0.004), F.wp(a1, y + t / 2, o + 0.004), F.wp(a0, y + t / 2, o + 0.004), c);
}

// ---- floors --------------------------------------------------------------------------
// Baked shade: darker into the corners and along the walls (no light reaches there).
function aoAt(L, u, v) {
  const hw = L.w / 2;
  const e = Math.min(hw - Math.abs(u), L.d - v, v - WALL_T + 0.6);
  return 0.8 + 0.2 * Math.min(1, Math.max(0, e / 1.6));
}
function floor(K, L, kind, rng) {
  const hw = L.w / 2, d = L.d;
  if (kind === 'wood') {
    const pw = 0.2; // planks run into the room
    for (let u = -hw; u < hw - 1e-6; u += pw) {
      let v = WALL_T - rng.range(0, 1.2);
      while (v < d) {
        const len = rng.range(0.9, 1.8), v0 = Math.max(WALL_T - 0.3, v), v1 = Math.min(d, v + len);
        const tone = rng.pick(['oak', 'oak3', 'oak', 'oak2']), k = rng.range(0.95, 1.03);
        const c0 = rgb(tone, k * aoAt(L, u, v0)), c1 = rgb(tone, k * 0.96 * aoAt(L, u, v1));
        K.quad(P(u + 0.008, 0.004, v0 + 0.006), P(u + pw - 0.008, 0.004, v0 + 0.006), P(u + pw - 0.008, 0.004, v1 - 0.006), P(u + 0.008, 0.004, v1 - 0.006), [0, 1, 0], c0, c0, c1, c1);
        v += len;
      }
    }
    return;
  }
  const big = kind === 'concrete' ? 1.6 : 1.0;
  const nu = Math.ceil(L.w / big), nv = Math.ceil((d - WALL_T + 0.3) / big);
  const g = kind === 'concrete' ? 0.012 : 0.018;
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const u0 = -hw + i * big, v0 = WALL_T - 0.3 + j * big, u1 = Math.min(hw, u0 + big), v1 = Math.min(d, v0 + big);
      const name = kind === 'concrete' ? ((i * 7 + j * 3) % 4 === 0 ? 'concrete2' : 'concrete') : (i + j) % 2 ? 'tile' : 'tile2';
      const k = kind === 'concrete' ? rng.range(0.94, 1.04) : 1;
      const c = (uu, vv) => rgb(name, k * aoAt(L, uu, vv));
      outside(L.well, u0, v0, u1, v1, (a0, b0, a1, b1) => {
        // a tile cut by the stage's edge keeps its grout line only on the sides that are its own
        const ga0 = a0 === u0 ? g : 0, ga1 = a1 === u1 ? g : 0, gb0 = b0 === v0 ? g : 0, gb1 = b1 === v1 ? g : 0;
        K.quad(P(a0 + ga0, 0.004, b0 + gb0), P(a1 - ga1, 0.004, b0 + gb0), P(a1 - ga1, 0.004, b1 - gb1), P(a0 + ga0, 0.004, b1 - gb1), [0, 1, 0], c(a0, b0), c(a1, b0), c(a1, b1), c(a0, b1));
      });
    }
  }
}
// The parts of the rectangle u0..u1 x v0..v1 outside `hole` (null: all of it), as up to four rectangles.
function outside(hole, u0, v0, u1, v1, fn) {
  if (!hole || u1 <= hole.u0 || u0 >= hole.u1 || v1 <= hole.v0 || v0 >= hole.v1) { fn(u0, v0, u1, v1); return; }
  if (v0 < hole.v0) fn(u0, v0, u1, hole.v0);
  if (v1 > hole.v1) fn(u0, hole.v1, u1, v1);
  const b0 = Math.max(v0, hole.v0), b1 = Math.min(v1, hole.v1);
  if (u0 < hole.u0) fn(u0, b0, hole.u0, b1);
  if (u1 > hole.u1) fn(hole.u1, b0, u1, b1);
}
// The polished stage (the showroom): a square of black glass over an open well, so the car mirrored
// under it (createInteriorMesh) shows through. Dark walls round the well, a brass inlay and a neon
// line round the edge, stepped Deco corners in gold; the glass clearer near the car, darker out.
function glassStage(K, L) {
  const W = L.well, y = 0.006, D = -W.depth;
  const pl = L.props.find((q) => q.kind === 'plinth');
  const cu = pl ? pl.u : (W.u0 + W.u1) / 2, cv = pl ? pl.v : (W.v0 + W.v1) / 2;
  const pit = [0.018, 0.012, 0.026];
  // the well: four walls facing in, a floor
  K.quad(P(W.u0, 0, W.v0), P(W.u1, 0, W.v0), P(W.u1, D, W.v0), P(W.u0, D, W.v0), [0, 0, -1], pit);
  K.quad(P(W.u0, 0, W.v1), P(W.u1, 0, W.v1), P(W.u1, D, W.v1), P(W.u0, D, W.v1), [0, 0, 1], pit);
  K.quad(P(W.u0, 0, W.v0), P(W.u0, 0, W.v1), P(W.u0, D, W.v1), P(W.u0, D, W.v0), [1, 0, 0], pit);
  K.quad(P(W.u1, 0, W.v0), P(W.u1, 0, W.v1), P(W.u1, D, W.v1), P(W.u1, D, W.v0), [-1, 0, 0], pit);
  K.quad(P(W.u0, D, W.v0), P(W.u1, D, W.v0), P(W.u1, D, W.v1), P(W.u0, D, W.v1), [0, 1, 0], pit);
  // the glass: a grid of cells, its alpha by the distance from the turntable's middle
  const n = 10, du = (W.u1 - W.u0) / n, dv = (W.v1 - W.v0) / n;
  const glass = (u, v) => {
    const r = Math.hypot(u - cu, v - cv), t = Math.min(1, Math.max(0, (r - 2.2) / 2.0));
    return [0.045 + 0.02 * (1 - t), 0.022, 0.07 + 0.025 * (1 - t), 0.5 + 0.4 * t * t * (3 - 2 * t)];
  };
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const u0 = W.u0 + i * du, u1 = u0 + du, v0 = W.v0 + j * dv, v1 = v0 + dv;
      K.gquad(P(u0, y, v0), P(u1, y, v0), P(u1, y, v1), P(u0, y, v1), glass(u0, v0), glass(u1, v0), glass(u1, v1), glass(u0, v1));
    }
  }
  // the edge: a brass band on the tiles, a neon line just inside it and its glow on the glass
  const b = 0.09;
  K.box((W.u0 + W.u1) / 2, W.v0 - b / 2, 0.012, W.u1 - W.u0 + 2 * b, b, 0.024, 'gold');
  K.box((W.u0 + W.u1) / 2, W.v1 + b / 2, 0.012, W.u1 - W.u0 + 2 * b, b, 0.024, 'gold');
  K.box(W.u0 - b / 2, (W.v0 + W.v1) / 2, 0.012, b, W.v1 - W.v0, 0.024, 'gold');
  K.box(W.u1 + b / 2, (W.v0 + W.v1) / 2, 0.012, b, W.v1 - W.v0, 0.024, 'gold');
  const T = [0.1, 0.76, 0.75, 1], T0 = [0.1, 0.76, 0.75, 0.3], Tz = [0.1, 0.76, 0.75, 0];
  const e = 0.05, t = 0.035, y2 = 0.01;
  const line = (a, bq, c, d) => K.gquad(a, bq, c, d, T);
  line(P(W.u0 + e, y2, W.v0 + e), P(W.u1 - e, y2, W.v0 + e), P(W.u1 - e, y2, W.v0 + e + t), P(W.u0 + e, y2, W.v0 + e + t));
  line(P(W.u0 + e, y2, W.v1 - e - t), P(W.u1 - e, y2, W.v1 - e - t), P(W.u1 - e, y2, W.v1 - e), P(W.u0 + e, y2, W.v1 - e));
  line(P(W.u0 + e, y2, W.v0 + e), P(W.u0 + e + t, y2, W.v0 + e), P(W.u0 + e + t, y2, W.v1 - e), P(W.u0 + e, y2, W.v1 - e));
  line(P(W.u1 - e - t, y2, W.v0 + e), P(W.u1 - e, y2, W.v0 + e), P(W.u1 - e, y2, W.v1 - e), P(W.u1 - e - t, y2, W.v1 - e));
  const g = 0.45;
  K.gquad(P(W.u0 + e + t, y2, W.v0 + e + t), P(W.u1 - e - t, y2, W.v0 + e + t), P(W.u1 - e - t, y2, W.v0 + e + t + g), P(W.u0 + e + t, y2, W.v0 + e + t + g), T0, T0, Tz, Tz);
  K.gquad(P(W.u0 + e + t, y2, W.v1 - e - t), P(W.u1 - e - t, y2, W.v1 - e - t), P(W.u1 - e - t, y2, W.v1 - e - t - g), P(W.u0 + e + t, y2, W.v1 - e - t - g), T0, T0, Tz, Tz);
  K.gquad(P(W.u0 + e + t, y2, W.v0 + e + t), P(W.u0 + e + t, y2, W.v1 - e - t), P(W.u0 + e + t + g, y2, W.v1 - e - t), P(W.u0 + e + t + g, y2, W.v0 + e + t), T0, T0, Tz, Tz);
  K.gquad(P(W.u1 - e - t, y2, W.v0 + e + t), P(W.u1 - e - t, y2, W.v1 - e - t), P(W.u1 - e - t - g, y2, W.v1 - e - t), P(W.u1 - e - t - g, y2, W.v0 + e + t), T0, T0, Tz, Tz);
  // stepped Deco corners: three gold L's nested in each corner of the glass
  const G = [1, 0.82, 0.25, 0.9];
  for (const [su, sv, cu0, cv0] of [[1, 1, W.u0, W.v0], [-1, 1, W.u1, W.v0], [1, -1, W.u0, W.v1], [-1, -1, W.u1, W.v1]]) {
    for (let k = 0; k < 3; k++) {
      const o = 0.22 + k * 0.16, len = 0.75 - k * 0.2, w = 0.035;
      const a = cu0 + su * o, c = cv0 + sv * o;
      K.gquad(P(a, 0.011, c), P(a + su * len, 0.011, c), P(a + su * len, 0.011, c + sv * w), P(a, 0.011, c + sv * w), G);
      K.gquad(P(a, 0.011, c), P(a + su * w, 0.011, c), P(a + su * w, 0.011, c + sv * len), P(a, 0.011, c + sv * len), G);
    }
  }
}
// The polished floor: the room's light colors mirrored on it, fading out from where they come from.
function floorShine(K, L, neon) {
  const hw = L.w / 2, d = L.d, y = 0.008;
  const n0 = [neon[0], neon[1], neon[2], L.id === 'clothing' ? 0.1 : 0.2], n1 = [neon[0], neon[1], neon[2], 0];
  // Along the three walls: the neon cove and the wall lights, mirrored.
  K.gquad(P(-hw + 0.1, y, d - 0.05), P(hw - 0.1, y, d - 0.05), P(hw - 0.1, y, d - 1.3), P(-hw + 0.1, y, d - 1.3), n0, n0, n1, n1);
  K.gquad(P(-hw + 0.05, y, WALL_T + 0.6), P(-hw + 0.05, y, d - 0.1), P(-hw + 1.0, y, d - 0.1), P(-hw + 1.0, y, WALL_T + 0.6), n0, n0, n1, n1);
  K.gquad(P(hw - 0.05, y, WALL_T + 0.6), P(hw - 0.05, y, d - 0.1), P(hw - 1.0, y, d - 0.1), P(hw - 1.0, y, WALL_T + 0.6), n0, n0, n1, n1);
}

// Finding the way (owner feedback 2026-12-08): a yellow ring on the floor where the customer stands at
// the counter (the shop HUD's counter color), and green arrows on the floor pointing out of the door.
export const RING_R = [0.5, 0.66];
function floorMarks(K, L) {
  const c = L.customer, y = 0.014, n = 28, Y = [1, 0.83, 0.3, 0.85], Y0 = [1, 0.83, 0.3, 0.35];
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    const p = (r, a) => P(c.u + Math.cos(a) * r, y, c.v + Math.sin(a) * r);
    K.gquad(p(RING_R[0], a0), p(RING_R[1], a0), p(RING_R[1], a1), p(RING_R[0], a1), Y0, Y, Y, Y0);
  }
  const G = [0.5, 0.9, 0.63, 0.8];
  for (const v of [0.95, 1.45, 1.95]) {
    // A chevron pointing to the door (toward v = 0): two arms 0.12 m wide.
    const yy = 0.032, tip = P(0, yy, v - 0.22), w = 0.42, t = 0.13;
    K.gquad(P(-w, yy, v + 0.2), P(-w + t, yy, v + 0.2 + 0.0), P(0, yy, v - 0.22 + t), tip, G, G, G, G);
    K.gquad(tip, P(0, yy, v - 0.22 + t), P(w - t, yy, v + 0.2), P(w, yy, v + 0.2), G, G, G, G);
  }
}

// ---- props ---------------------------------------------------------------------------
function counter(K, L, p) {
  const v = p.v, u0 = p.u0, u1 = p.u1, cu = (u0 + u1) / 2, len = u1 - u0, dep = 0.7, top = 1.0;
  const neon = rgb(L.neon);
  if (p.style === 'gear') {
    // A glass case: steel frame, a lit floor of goods, a glass top.
    K.box(cu, v, 0.35, len, dep, 0.7, 'graphite', { top: 'slate' });
    K.box(cu, v, top - 0.02, len + 0.06, dep + 0.06, 0.04, 'chrome', { noTop: true });
    for (const e of [-1, 1]) K.box(cu + e * len / 2, v, 0.85, 0.05, dep + 0.06, 0.3, 'chrome');
    for (let i = 0; i < 6; i++) {
      const uu = u0 + 0.3 + i * (len - 0.6) / 5;
      K.box(uu, v + (i % 2 ? 0.12 : -0.1), 0.74, 0.32, 0.12, 0.05, i % 3 ? 'dark' : 'olive', { top: i % 3 ? 'steel' : 'khaki' });
    }
    K.gquad(P(u0, top, v - dep / 2), P(u1, top, v - dep / 2), P(u1, top, v + dep / 2), P(u0, top, v + dep / 2), [0.55, 0.85, 0.9, 0.28]);
    K.gquad(P(u0, 0.72, v - dep / 2 - 0.005), P(u1, 0.72, v - dep / 2 - 0.005), P(u1, top, v - dep / 2 - 0.005), P(u0, top, v - dep / 2 - 0.005), [0.6, 0.9, 0.95, 0.2], [0.6, 0.9, 0.95, 0.2], [0.9, 1, 1, 0.35], [0.9, 1, 1, 0.35]);
    K.gquad(P(u0 + 0.05, 0.705, v - 0.3), P(u1 - 0.05, 0.705, v - 0.3), P(u1 - 0.05, 0.705, v + 0.3), P(u0 + 0.05, 0.705, v + 0.3), [neon[0], neon[1], neon[2], 0.25]);
  } else {
    const front = p.style === 'showroom' ? 'coral' : 'teal';
    // The body, rounded ends, a fluted front of chrome lines, a thick light top.
    K.box(cu, v, top / 2 - 0.02, len - dep, dep, top - 0.04, front, { low: rgb(front, 0.7) });
    for (const e of [-1, 1]) K.lathe(cu + e * (len - dep) / 2, v, [[0, 0], [dep / 2, 0, rgb(front, 0.7)], [dep / 2, top - 0.04], [0, top - 0.04]], 12, front, { a0: e > 0 ? -Math.PI / 2 : Math.PI / 2, span: Math.PI });
    for (let k = 0; k < 3; k++) K.box(cu, v - dep / 2 - 0.006, 0.28 + k * 0.2, len - dep, 0.012, 0.035, 'chrome');
    K.box(cu, v, top, len - dep + 0.1, dep + 0.1, 0.06, 'white', { top: rgb('white', 1.05) });
    for (const e of [-1, 1]) K.lathe(cu + e * (len - dep) / 2, v, [[0, top - 0.03], [dep / 2 + 0.05, top - 0.03], [dep / 2 + 0.05, top + 0.03], [0, top + 0.03, rgb('white', 1.05)]], 12, 'white', { a0: e > 0 ? -Math.PI / 2 : Math.PI / 2, span: Math.PI });
    // A light line at the foot (glow), mirrored on the floor.
    K.gquad(P(u0 + dep / 2, 0.05, v - dep / 2 - 0.01), P(u1 - dep / 2, 0.05, v - dep / 2 - 0.01), P(u1 - dep / 2, 0.09, v - dep / 2 - 0.01), P(u0 + dep / 2, 0.09, v - dep / 2 - 0.01), [neon[0], neon[1], neon[2], 1]);
    K.gquad(P(u0 + dep / 2, 0.008, v - dep / 2 - 0.02), P(u1 - dep / 2, 0.008, v - dep / 2 - 0.02), P(u1 - dep / 2, 0.008, v - dep / 2 - 0.7), P(u0 + dep / 2, 0.008, v - dep / 2 - 0.7), [neon[0], neon[1], neon[2], 0.3], [neon[0], neon[1], neon[2], 0.3], [neon[0], neon[1], neon[2], 0], [neon[0], neon[1], neon[2], 0]);
  }
  // The till: a base, a tilted screen that glows, a keypad; a card stand.
  const tu = u1 - 0.45, ty = top + 0.03;
  K.box(tu, v + 0.05, ty + 0.05, 0.36, 0.3, 0.1, 'graphite', { top: 'dark' });
  K.box(tu, v + 0.16, ty + 0.22, 0.05, 0.05, 0.25, 'graphite');
  const sc = [[tu - 0.17, ty + 0.25, v + 0.12], [tu + 0.17, ty + 0.25, v + 0.12], [tu + 0.17, ty + 0.45, v + 0.2], [tu - 0.17, ty + 0.45, v + 0.2]];
  K.quad(P(sc[0][0], sc[0][1], sc[0][2] + 0.03), P(sc[1][0], sc[1][1], sc[1][2] + 0.03), P(sc[2][0], sc[2][1], sc[2][2] + 0.03), P(sc[3][0], sc[3][1], sc[3][2] + 0.03), [0, 0.3, 1], rgb('dark'));
  K.gquad(P(sc[0][0] + 0.02, sc[0][1] + 0.02, sc[0][2]), P(sc[1][0] - 0.02, sc[1][1] + 0.02, sc[1][2]), P(sc[2][0] - 0.02, sc[2][1] - 0.02, sc[2][2]), P(sc[3][0] + 0.02, sc[3][1] - 0.02, sc[3][2]), [0.25, 0.85, 0.8, 1], [0.25, 0.85, 0.8, 1], [0.7, 1, 0.95, 1], [0.7, 1, 0.95, 1]);
  K.box(tu, v - 0.06, ty + 0.11, 0.26, 0.08, 0.012, 'steel', { top: 'chrome' });
  K.box(u0 + 0.75, v - 0.12, ty + 0.06, 0.16, 0.08, 0.12, 'chrome');
  K.box(u0 + 0.75, v - 0.12, ty + 0.14, 0.14, 0.02, 0.06, 'paper');
}

function ceiling(K, L, p) {
  const hw = L.w / 2, d = L.d, h = L.h;
  const neon = rgb(L.neon, 1.1);
  // A stepped soffit round the room (Art Deco), a light cove on its inner edge.
  const sw = 0.55, sd = 0.22, yb = h - sd;
  K.box(0, d - sw / 2, h - sd / 2, L.w, sw, sd, 'ceiling', { bottom: true, noTop: true });
  K.box(-hw + sw / 2, d / 2, h - sd / 2, sw, d, sd, 'ceiling', { bottom: true, noTop: true });
  K.box(hw - sw / 2, d / 2, h - sd / 2, sw, d, sd, 'ceiling', { bottom: true, noTop: true });
  K.box(0, WALL_T + sw / 2, h - sd / 2, L.w, sw, sd, 'ceiling', { bottom: true, noTop: true });
  const ci = [neon[0], neon[1], neon[2], 1], co = [neon[0], neon[1], neon[2], 0];
  const iu = hw - sw - 0.01, v0 = WALL_T + sw + 0.01, v1 = d - sw - 0.01;
  // the strip under the soffit's inner edge and its wash on the ceiling
  K.gquad(P(-iu, yb - 0.01, v0), P(iu, yb - 0.01, v0), P(iu, yb + 0.05, v0), P(-iu, yb + 0.05, v0), ci);
  K.gquad(P(-iu, yb - 0.01, v1), P(iu, yb - 0.01, v1), P(iu, yb + 0.05, v1), P(-iu, yb + 0.05, v1), ci);
  K.gquad(P(-iu, yb - 0.01, v0), P(-iu, yb - 0.01, v1), P(-iu, yb + 0.05, v1), P(-iu, yb + 0.05, v0), ci);
  K.gquad(P(iu, yb - 0.01, v0), P(iu, yb - 0.01, v1), P(iu, yb + 0.05, v1), P(iu, yb + 0.05, v0), ci);
  const w0 = [neon[0], neon[1], neon[2], 0.35];
  K.gquad(P(-iu, h - 0.01, v1), P(iu, h - 0.01, v1), P(iu, h - 0.01, v1 - 1.2), P(-iu, h - 0.01, v1 - 1.2), w0, w0, co, co);
  K.gquad(P(-iu, h - 0.01, v0), P(-iu, h - 0.01, v1), P(-iu + 1.0, h - 0.01, v1), P(-iu + 1.0, h - 0.01, v0), w0, w0, co, co);
  K.gquad(P(iu, h - 0.01, v0), P(iu, h - 0.01, v1), P(iu - 1.0, h - 0.01, v1), P(iu - 1.0, h - 0.01, v0), w0, w0, co, co);
  // Round lights: a lens, a halo on the ceiling, a soft pool mirrored on the floor.
  const nu = L.w > 10 ? 3 : 2, nv = L.d > 9 ? 3 : 2;
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const u = -iu + (2 * iu) * (i + 0.5) / nu, v = v0 + (v1 - v0) * (j + 0.5) / nv;
      if (p.style === 'gear') {
        // industrial pendants: a rod, a steel shade, a warm lens
        K.box(u, v, h - 0.15, 0.02, 0.02, 0.3, 'graphite');
        K.lathe(u, v, [[0.05, h - 0.3], [0.3, h - 0.5, 'sea'], [0.3, h - 0.52, 'chrome'], [0.05, h - 0.32]], 14, 'sea');
        K.gdisc(u, v, h - 0.51, 0.27, 0.27, [1, 0.95, 0.8, 1], [1, 0.88, 0.6, 1], 14);
        K.gdisc(u, v, 0.009, 0.9, 0.9, [1, 0.92, 0.75, 0.22], [1, 0.9, 0.7, 0], 14);
      } else {
        K.cyl(u, v, h - 0.04, h, 0.24, 0.24, 14, 'chrome');
        K.gdisc(u, v, h - 0.045, 0.2, 0.2, [1, 1, 0.94, 1], [1, 0.96, 0.85, 1], 14);
        K.gdisc(u, v, h - 0.012, 0.6, 0.6, [1, 0.97, 0.88, 0.35], [1, 0.95, 0.85, 0], 14);
        K.gdisc(u, v, 0.009, 0.7, 0.7, [1, 0.98, 0.92, 0.24], [1, 0.98, 0.92, 0], 14);
      }
    }
  }
}

// The door wall: glass from floor to soffit either side of the door, white mullions, sun coming in.
function glassfront(K, L, p, night) {
  const hw = L.w / 2, h = L.h, y0 = 0.12, y1 = h - 0.3;
  const sky0 = night ? [0.05, 0.09, 0.2, 0.92] : [0.78, 0.9, 1, 0.92], sky1 = night ? [0.1, 0.12, 0.3, 0.92] : [0.95, 0.98, 1, 0.92];
  const o = WALL_T + 0.005;
  for (const e of [-1, 1]) {
    const a0 = e * (DOOR_HALF + 0.12), a1 = e * (hw - 0.12);
    const lo = Math.min(a0, a1), hi = Math.max(a0, a1);
    K.gquad(P(lo, y0, o), P(hi, y0, o), P(hi, y1, o), P(lo, y1, o), sky1, sky1, sky0, sky0);
    const n = Math.max(2, Math.round((hi - lo) / 1.4));
    for (let k = 0; k <= n; k++) K.box(lo + (hi - lo) * k / n, o + 0.04, (y0 + y1) / 2, 0.07, 0.07, y1 - y0, 'frame');
    K.box((lo + hi) / 2, o + 0.04, 2.45, hi - lo, 0.07, 0.07, 'frame');
    K.box((lo + hi) / 2, o + 0.04, y0, hi - lo, 0.09, 0.1, 'frame');
    if (!night) {
      // A sheet of sun from the glass to the floor, and the patch it lights.
      const s0 = [1, 0.95, 0.78, 0.13], s1 = [1, 0.95, 0.78, 0.02], f0 = [1, 0.96, 0.82, 0.26], f1 = [1, 0.96, 0.82, 0.05];
      const reach = 2.4;
      for (let k = 0; k < n; k++) {
        const b0 = lo + (hi - lo) * k / n + 0.08, b1 = lo + (hi - lo) * (k + 1) / n - 0.08, sk = 0.5;
        const e0 = Math.min(hw - 0.1, b0 + sk), e1 = Math.min(hw - 0.1, b1 + sk);
        K.gquad(P(b0, 2.4, o + 0.02), P(b1, 2.4, o + 0.02), P(e1, 0.01, o + reach), P(e0, 0.01, o + reach), s0, s0, s1, s1);
        K.gquad(P(b0 + 0.05, 0.01, o + 0.2), P(b1 + 0.05, 0.01, o + 0.2), P(e1, 0.01, o + reach), P(e0, 0.01, o + reach), f0, f0, f1, f1);
      }
    }
  }
  // The door frame: chrome posts, a lit transom.
  for (const e of [-1, 1]) K.box(e * (DOOR_HALF + 0.05), o + 0.05, 1.15, 0.1, 0.1, 2.3, 'chrome');
  K.box(0, o + 0.05, 2.35, DOOR_HALF * 2 + 0.2, 0.1, 0.1, 'chrome');
}

function windows(K, L, p, night) {
  const F = wallFrame(L, p.wall);
  const y0 = p.y0, y1 = p.y1;
  for (const [a0, a1] of p.spans) {
    const sky0 = night ? [0.05, 0.09, 0.2, 0.95] : [0.42, 0.7, 0.95, 0.95], sky1 = night ? [0.12, 0.12, 0.3, 0.95] : [0.96, 0.93, 0.86, 0.95];
    const sea0 = night ? [0.04, 0.07, 0.14, 0.95] : [0.25, 0.72, 0.78, 0.95], sea1 = night ? [0.06, 0.1, 0.18, 0.95] : [0.55, 0.88, 0.86, 0.95];
    const m = (a0 + a1) / 2, hw = (a1 - a0) / 2, yh = y0 + 0.32;
    // The view out: a strip of sea, the sky over it, a palm against it; a Deco stepped head.
    K.gquad(F.wp(a0, y0, 0.01), F.wp(a1, y0, 0.01), F.wp(a1, yh, 0.01), F.wp(a0, yh, 0.01), sea0, sea0, sea1, sea1);
    K.gquad(F.wp(a0, yh, 0.01), F.wp(a1, yh, 0.01), F.wp(a1, y1 - 0.3, 0.01), F.wp(a0, y1 - 0.3, 0.01), sky1, sky1, sky0, sky0);
    {
      const pc = night ? [0.02, 0.04, 0.08, 0.9] : [0.12, 0.38, 0.32, 0.85], bu = m + hw * 0.35, top = y1 - 0.55;
      K.gquad(F.wp(bu - 0.035, y0, 0.012), F.wp(bu + 0.035, y0, 0.012), F.wp(bu - 0.12 + 0.025, top, 0.012), F.wp(bu - 0.12 - 0.025, top, 0.012), pc);
      for (let k = 0; k < 6; k++) {
        const t = k / 6 * Math.PI * 2, ex = Math.cos(t) * 0.55, ey = Math.sin(t) * 0.22 - 0.12;
        K.gtri(F.wp(bu - 0.12, top, 0.012), F.wp(bu - 0.12 + ex, top + ey + 0.06, 0.012), F.wp(bu - 0.12 + ex * 0.9, top + ey - 0.05, 0.012), pc, pc, pc);
      }
    }
    K.gquad(F.wp(m - hw * 0.66, y1 - 0.3, 0.01), F.wp(m + hw * 0.66, y1 - 0.3, 0.01), F.wp(m + hw * 0.66, y1 - 0.12, 0.01), F.wp(m - hw * 0.66, y1 - 0.12, 0.01), sky0);
    K.gquad(F.wp(m - hw * 0.33, y1 - 0.12, 0.01), F.wp(m + hw * 0.33, y1 - 0.12, 0.01), F.wp(m + hw * 0.33, y1, 0.01), F.wp(m - hw * 0.33, y1, 0.01), sky0);
    // the frame
    wallBox(K, F, a0, (y0 + y1 - 0.3) / 2, 0.08, y1 - 0.3 - y0, 0.06, 0, 'frame');
    wallBox(K, F, a1, (y0 + y1 - 0.3) / 2, 0.08, y1 - 0.3 - y0, 0.06, 0, 'frame');
    wallBox(K, F, m, (y0 + y1 - 0.3) / 2, 0.05, y1 - 0.3 - y0, 0.05, 0, 'frame');
    wallBox(K, F, m, y0 - 0.04, a1 - a0 + 0.2, 0.08, 0.16, 0, 'frame');
    wallBox(K, F, m, y1 - 0.3, a1 - a0, 0.05, 0.05, 0, 'frame');
    wallBox(K, F, m, 1.9, a1 - a0, 0.04, 0.04, 0, 'frame');
    if (night) continue;
    // Sun shafts: a sheet from the window down across the floor, the bright patch they make.
    const reach = 2.8, sk = -0.7;
    const s0 = [1, 0.94, 0.75, 0.08], s1 = [1, 0.94, 0.75, 0.01], f0 = [1, 0.95, 0.8, 0.3], f1 = [1, 0.95, 0.8, 0.04];
    K.gquad(F.wp(a0, y1 - 0.3, 0.03), F.wp(a1, y1 - 0.3, 0.03), F.wp(a1 + sk, 0.01, reach), F.wp(a0 + sk, 0.01, reach), s0, s0, s1, s1);
    K.gquad(F.wp(a0, 0.01, 0.9), F.wp(a1, 0.01, 0.9), F.wp(a1 + sk, 0.01, reach), F.wp(a0 + sk, 0.01, reach), f0, f0, f1, f1);
  }
}

function sign(K, L, p) {
  const F = wallFrame(L, p.wall);
  const neon = rgb(L.neon, 1.15), ink = [neon[0], neon[1], neon[2], 1], halo = [neon[0], neon[1], neon[2], 0.3];
  const lh = p.lh, n = p.text.length, width = (n * 4 + (n - 1) * 1.6) / 6 * lh;
  if (p.board) {
    wallBox(K, F, p.a, p.y + lh / 2, width + 0.5, lh + 0.44, 0.05, 0, p.boardColor || 'dark');
    wallNeon(K, F, p.a - width / 2 - 0.2, p.a + width / 2 + 0.2, p.y - 0.16, 0.025, [1, 0.96, 0.85, 1], 0.06);
  }
  wallText(K, F, p.a, p.y, lh, p.text, ink, p.board ? 0.06 : p.out || 0.01, halo);
}

function palm(K, L, p, rng) {
  const s = p.s, u = p.u, v = p.v;
  // A Deco pot: a stepped white urn with a colored band, soil in it.
  const pr = 0.34 * s, ph = 0.62 * s;
  K.lathe(u, v, [[0, 0], [pr * 0.7, 0, 'frame'], [pr * 0.78, ph * 0.12], [pr * 0.95, ph * 0.7, 'white'], [pr * 1.05, ph * 0.72, L.accent], [pr * 1.05, ph * 0.86, L.accent], [pr * 1.12, ph * 0.88, 'frame'], [pr * 1.12, ph, 'white'], [pr * 0.95, ph], [pr * 0.95, ph * 0.94, 'soil'], [0, ph * 0.94, 'soil']], 14, 'frame');
  // The trunk: rings that lean a little and thin out.
  const lean = rng.range(-0.25, 0.25), leanV = rng.range(-0.25, 0.25), th = 1.9 * s, nseg = 7;
  let tu = u, tv = v, ty = ph * 0.94;
  for (let i = 0; i < nseg; i++) {
    const t = i / nseg, h = th / nseg;
    const r0 = (0.11 - 0.035 * t) * s, r1 = (0.11 - 0.035 * (t + 1 / nseg)) * s;
    const nu = tu + lean * h * 0.35, nv = tv + leanV * h * 0.35;
    K.lathe(tu, tv, [[r0 * 0.9, ty, 'trunk2'], [r0 * 1.12, ty + h * 0.25, 'trunk'], [r1, ty + h, 'trunk2']], 8, 'trunk', null);
    tu = nu; tv = nv; ty += h;
  }
  // Fronds: a rib arching out and down, leaflets in pairs that hang from it.
  const nf = 9, full = 1.15 * s, hw = L.w / 2;
  // How far a frond may reach before a wall (with its leaflets' width kept inside).
  const room = (ca, sa) => {
    let m = full;
    if (ca > 1e-6) m = Math.min(m, (hw - 0.08 - tu) / ca); else if (ca < -1e-6) m = Math.min(m, (-hw + 0.08 - tu) / ca);
    if (sa > 1e-6) m = Math.min(m, (L.d - 0.08 - tv) / sa); else if (sa < -1e-6) m = Math.min(m, (WALL_T + 0.08 - tv) / sa);
    return Math.max(0.3 * s, m - 0.4 * s);
  };
  for (let f = 0; f < nf; f++) {
    const az = (f / nf) * Math.PI * 2 + rng.range(-0.2, 0.2), rise = rng.range(0.35, 0.9);
    const ca = Math.cos(az), sa = Math.sin(az), len = room(ca, sa);
    const pts = [];
    for (let k = 0; k <= 5; k++) {
      const t = k / 5, r = t * len, y = ty + Math.sin(t * Math.PI * 0.9) * rise * 0.45 * s - t * t * 0.55 * s;
      pts.push([tu + ca * r, y, tv + sa * r]);
    }
    for (let k = 0; k < 5; k++) {
      const a = pts[k], b = pts[k + 1], t = (k + 0.5) / 5;
      const wl = (0.36 - 0.24 * t) * s, drop = 0.16 * s;
      const c0 = rgb(k % 2 ? 'frond' : 'frond2', 0.85 + 0.15 * t), c1 = rgb('frond2', 1.05);
      for (const e of [-1, 1]) {
        const ox = -sa * e * wl, oz = ca * e * wl;
        K.sheet(P(a[0], a[1], a[2]), P(b[0], b[1], b[2]), P(b[0] + ox * 0.9, b[1] - drop, b[2] + oz * 0.9), P(a[0] + ox, a[1] - drop * 0.8, a[2] + oz), c0, c0, c1, c1);
      }
    }
  }
}

function plant(K, L, p, rng) {
  const s = p.s, u = p.u, v = p.v, y = p.y || 0;
  const pr = 0.26 * s, ph = 0.4 * s;
  K.lathe(u, v, [[0, y], [pr * 0.75, y, 'terracotta'], [pr, y + ph, 'terracotta'], [pr * 1.08, y + ph, 'peach'], [pr * 1.08, y + ph * 1.12, 'peach'], [pr * 0.95, y + ph * 1.12, 'soil'], [0, y + ph * 1.05, 'soil']], 12, 'terracotta');
  // Broad leaves on short stems, each a pointed blade.
  const n = 11;
  for (let i = 0; i < n; i++) {
    const az = i * 2.4 + rng.range(-0.2, 0.2), up = rng.range(0.5, 1.15), len = rng.range(0.42, 0.6) * s, wd = 0.14 * s;
    const ca = Math.cos(az), sa = Math.sin(az), by = y + ph * 1.05;
    const at = (t) => [u + ca * len * t * 0.8, by + Math.sin(t * 1.6) * up * len * 0.8, v + sa * len * t * 0.8];
    const q = [at(0.15), at(0.5), at(1)];
    const side = (w) => [-sa * w, ca * w];
    const c0 = rgb('leaf', 0.9), c1 = rgb('leaf2');
    const [ox, oz] = side(wd);
    K.sheet(P(q[0][0], q[0][1], q[0][2]), P(q[1][0] + ox, q[1][1], q[1][2] + oz), P(q[2][0], q[2][1], q[2][2]), P(q[1][0] - ox, q[1][1], q[1][2] - oz), c0, c1, c1, c1);
  }
}

function plinth(K, L, p) {
  const { u, v, r, h } = p;
  const neon = rgb(L.neon, 1.2);
  if (p.deco) {
    // A low turntable on the black glass: a graphite foot, a chrome rim, open on top (its top is glass too,
    // so the mirrored car shows through), a neon line round the foot.
    K.lathe(u, v, [[r + 0.12, 0, 'dark'], [r + 0.12, 0.05, 'graphite'], [r + 0.06, 0.07, 'graphite'], [r + 0.05, h - 0.02, 'graphite'], [r + 0.03, h, rgb('chrome', 1.08)], [r - 0.04, h, 'chrome'], [r - 0.05, h - 0.03, 'graphite'], [r - 0.05, 0, 'dark']], 64, 'graphite');
    K.gband(u, v, r + 0.125, 0.014, 0.04, [neon[0], neon[1], neon[2], 1], [neon[0], neon[1], neon[2], 1], 64);
    K.gring(u, v, 0.009, r + 0.14, r + 1.0, [neon[0], neon[1], neon[2], 0.34], [neon[0], neon[1], neon[2], 0], 64);
    // its top is the glass of the stage below it (one layer, so the mirrored car reads); a faint sheen ring
    K.gring(u, v, 0.008, r * 0.62, r * 0.64, [1, 1, 1, 0.1], [1, 1, 1, 0.1], 64);
    return;
  }
  K.lathe(u, v, [[r + 0.18, 0, 'graphite'], [r + 0.18, 0.1, 'graphite'], [r + 0.06, 0.12, 'graphite'], [r + 0.02, 0.14, 'white'], [r, h - 0.02, 'white'], [r - 0.06, h, 'frame'], [r * 0.82, h, 'chrome'], [r * 0.8, h + 0.004, 'tile2'], [0, h + 0.004, rgb('white', 1.05)]], 48, 'white');
  // the turntable's seam and the light ring round its foot, mirrored on the floor
  K.gring(u, v, h + 0.008, r * 0.8, r * 0.81, [0.4, 0.4, 0.42, 0.6], [0.4, 0.4, 0.42, 0.6], 48);
  K.gband(u, v, r + 0.07, 0.115, 0.15, [neon[0], neon[1], neon[2], 1], [neon[0], neon[1], neon[2], 1], 48);
  K.gring(u, v, 0.009, r + 0.2, r + 1.3, [neon[0], neon[1], neon[2], 0.32], [neon[0], neon[1], neon[2], 0], 48);
  K.gring(u, v, h + 0.01, r * 0.82, r * 0.98, [1, 1, 1, 0.0], [1, 1, 1, 0.18], 48);
  // the car's shadow on the turntable
  K.gdisc(u, v, h + 0.012, 1.25, 1.25, [0.05, 0.05, 0.06, 0.55], [0.05, 0.05, 0.06, 0], 24);
}

function spot(K, L, p) {
  const h = L.h;
  const top = [p.u, h - 0.05, -p.v];
  const dx = p.tu - p.u, dy = p.ty - (h - 0.25), dz = p.tv - p.v, l = Math.hypot(dx, dy, dz);
  // the can (a short cylinder hung from the ceiling, tilted toward the target)
  K.cyl(p.u, p.v, h - 0.12, h, 0.03, 0.03, 6, 'chrome');
  const cu = p.u + dx / l * 0.12, cv = p.v + dz / l * 0.12;
  K.lathe(cu, cv, [[0, h - 0.34], [0.11, h - 0.34, 'graphite'], [0.12, h - 0.14], [0, h - 0.12]], 12, 'graphite');
  K.gdisc(cu, cv, h - 0.345, 0.095, 0.095, [1, 1, 0.95, 1], [1, 0.95, 0.8, 1], 12);
  // the beam: a faint cone to the pool it lights
  const bot = [p.tu - dx / l * 0.2, p.ty, -(p.tv - dz / l * 0.2)];
  top[0] = cu; top[1] = h - 0.35; top[2] = -cv;
  K.gcone(top, 0.09, bot, 0.95, [1, 0.98, 0.9, 0.16], [1, 0.98, 0.9, 0.0], 14);
}

function sunburst(K, L, p) {
  const F = wallFrame(L, p.wall);
  const { a, y, r } = p;
  const rays = 11, cols = [rgb('coral'), rgb('peach'), rgb('white', 1.04)];
  // Rays fanning up from a gold half sun, two stepped arcs round them.
  for (let i = 0; i < rays; i++) {
    const t0 = Math.PI * i / rays, t1 = Math.PI * (i + 1) / rays;
    const c = cols[i % 3];
    const pa = (t, rr) => F.wp(a + Math.cos(t) * rr * F.dir, y + Math.sin(t) * rr, 0.012);
    K.quad(pa(t0, 0.55), pa(t1, 0.55), pa(t1, r), pa(t0, r), F.n, c, c, c, c);
  }
  for (const [r0, r1, c] of [[r, r + 0.12, 'teal'], [r + 0.22, r + 0.3, 'mint'], [0.5, 0.56, 'gold']]) {
    for (let i = 0; i < 24; i++) {
      const t0 = Math.PI * i / 24, t1 = Math.PI * (i + 1) / 24;
      const pa = (t, rr) => F.wp(a + Math.cos(t) * rr, y + Math.sin(t) * rr, 0.016);
      K.quad(pa(t0, r0), pa(t1, r0), pa(t1, r1), pa(t0, r1), F.n, rgb(c));
    }
  }
  const sun = rgb('gold', 1.1);
  for (let i = 0; i < 16; i++) {
    const t0 = Math.PI * i / 16, t1 = Math.PI * (i + 1) / 16;
    K.tri(F.wp(a, y, 0.018), F.wp(a + Math.cos(t0) * 0.5, y + Math.sin(t0) * 0.5, 0.018), F.wp(a + Math.cos(t1) * 0.5, y + Math.sin(t1) * 0.5, 0.018), sun, sun, sun);
    K.tri(F.wp(a, y, 0.018), F.wp(a + Math.cos(t1) * 0.5, y + Math.sin(t1) * 0.5, 0.018), F.wp(a + Math.cos(t0) * 0.5, y + Math.sin(t0) * 0.5, 0.018), sun, sun, sun);
  }
  // a neon arc outline
  const neon = rgb(L.neon, 1.2);
  for (let i = 0; i < 32; i++) {
    const t0 = Math.PI * i / 32, t1 = Math.PI * (i + 1) / 32, rr = r + 0.4;
    const pa = (t, q) => F.wp(a + Math.cos(t) * q, y + Math.sin(t) * q, 0.03);
    K.gquad(pa(t0, rr - 0.02), pa(t1, rr - 0.02), pa(t1, rr + 0.02), pa(t0, rr + 0.02), [neon[0], neon[1], neon[2], 1]);
    K.gquad(pa(t0, rr - 0.09), pa(t1, rr - 0.09), pa(t1, rr + 0.09), pa(t0, rr + 0.09), [neon[0], neon[1], neon[2], 0.18]);
  }
}

function speedlines(K, L, p) {
  const F = wallFrame(L, p.wall);
  const neon = rgb(L.neon, 1.15), c = [neon[0], neon[1], neon[2], 1];
  const len = p.a1 - p.a0;
  wallNeon(K, F, p.a0, p.a1, p.y, 0.022, c);
  wallNeon(K, F, p.a0 + len * 0.18, p.a1, p.y - 0.11, 0.018, c);
  wallNeon(K, F, p.a0 + len * 0.36, p.a1, p.y - 0.2, 0.014, c);
}

function chips(K, L, p) {
  const F = wallFrame(L, p.wall);
  const { a0, y, cols, rows, step, size } = p;
  const wide = (cols - 1) * step + size + 0.5, mid = a0 + (cols - 1) * step / 2;
  const top = y + (rows - 1) * (size + 0.3) + size + 0.55;
  // The board: a light panel with a mint edge and a header.
  wallBox(K, F, mid, (y - 0.35 + top) / 2, wide, top - y + 0.35, 0.03, 0, 'frame');
  wallBox(K, F, mid, y - 0.33, wide + 0.08, 0.05, 0.05, 0, 'mint');
  wallBox(K, F, mid, top, wide + 0.08, 0.05, 0.05, 0, 'mint');
  const neon = rgb(L.neon, 1.15);
  wallText(K, F, mid, top - 0.34, 0.2, p.title, [neon[0], neon[1], neon[2], 1], 0.035, [neon[0], neon[1], neon[2], 0.25]);
  const ink = [0.12, 0.13, 0.15, 1];
  for (let i = 0; i < rows * cols && i < CAR_PAINTS.length; i++) {
    const r = Math.floor(i / cols), c = i % cols;
    const a = a0 + c * step, yy = y + (rows - 1 - r) * (size + 0.3) + size / 2;
    const [name, hex] = CAR_PAINTS[i];
    // frame, chip (lighter at the top: gloss), a shine stripe, the label plate with the name
    wallBox(K, F, a, yy, size + 0.08, size + 0.08, 0.04, 0.03, 'graphite');
    const lo = rgb(hex, 0.8), hi = rgb(hex, 1.12);
    const h = size / 2;
    K.quad(F.wp(a - h, yy - h, 0.075), F.wp(a + h, yy - h, 0.075), F.wp(a + h, yy + h, 0.075), F.wp(a - h, yy + h, 0.075), F.n, lo, lo, hi, hi);
    K.gquad(F.wp(a - h * 0.9, yy + h * 0.2, 0.08), F.wp(a - h * 0.4, yy + h * 0.9, 0.08), F.wp(a - h * 0.1, yy + h * 0.9, 0.08), F.wp(a - h * 0.9, yy - h * 0.15, 0.08), [1, 1, 1, 0.3]);
    wallBox(K, F, a, yy - h - 0.1, size + 0.08, 0.11, 0.02, 0.03, 'white');
    const label = name.toUpperCase();
    const lh = Math.min(0.06, (size) / ((label.length * 4 + (label.length - 1) * 1.6) / 6));
    wallText(K, F, a, yy - h - 0.1 - lh / 2, lh, label, ink, 0.052);
  }
}

function sofa(K, L, p) {
  const { u, v, len } = p, f = p.facing; // faces -u when facing is -1
  const c = p.color;
  const dep = 0.85;
  const bu = u - f * 0.0;
  // base, two seat cushions, a back, round arms; chrome feet
  K.box(bu, v, 0.2, dep, len, 0.24, c, { low: rgb(c, 0.7) });
  for (const e of [-0.25, 0.25]) K.box(bu + f * 0.05, v + e * len * 0.98, 0.39, dep - 0.2, len * 0.47, 0.14, 'cushion', { low: rgb('cushion', 0.85) });
  K.box(bu - f * (dep / 2 - 0.12), v, 0.6, 0.22, len, 0.72, c, { top: rgb(c, 1.1), low: rgb(c, 0.75) });
  for (const e of [-1, 1]) K.lathe(bu, v + e * (len / 2 + 0.06), [[0, 0.08], [0.16, 0.08, rgb(c, 0.75)], [0.16, 0.6], [0, 0.6, rgb(c, 1.1)]], 10, c, { sx: dep / 0.34, sz: 1 });
  for (const e of [-1, 1]) for (const g of [-1, 1]) K.cyl(bu + g * (dep / 2 - 0.1), v + e * (len / 2 - 0.05), 0, 0.08, 0.03, 0.03, 6, 'chrome');
  // two throw pillows
  K.box(bu - f * 0.2, v - len * 0.32, 0.56, 0.12, 0.34, 0.3, 'peach', { rot: 0.1 });
  K.box(bu - f * 0.2, v + len * 0.32, 0.56, 0.12, 0.34, 0.3, 'mint', { rot: -0.1 });
}
function chair(K, L, p) {
  const { u, v } = p, c = p.color;
  // a Deco tub chair: a half drum back, a cushion seat, a plinth base
  K.cyl(u, v, 0, 0.12, 0.3, 0.32, 14, 'chrome');
  K.cyl(u, v, 0.12, 0.42, 0.36, 0.38, 14, c, rgb('cushion'));
  K.lathe(u, v, [[0.38, 0.42, rgb(c, 0.85)], [0.42, 0.8, c], [0.34, 0.82, rgb(c, 1.1)], [0.3, 0.44, rgb(c, 0.8)]], 14, c, { a0: Math.PI * 0.5, span: Math.PI });
}
function table(K, L, p) {
  const { u, v, r } = p;
  K.lathe(u, v, [[0, 0], [0.22, 0, 'chrome'], [0.22, 0.03], [0.05, 0.06], [0.05, 0.5], [r, 0.5, 'white'], [r, 0.54], [0, 0.54, rgb('white', 1.05)]], 16, 'chrome');
  // a vase with a few stems, a stack of brochures
  K.lathe(u + 0.08, v, [[0, 0.54], [0.05, 0.54, 'teal'], [0.07, 0.62], [0.035, 0.72], [0.04, 0.75], [0, 0.75]], 10, 'teal');
  for (let i = 0; i < 4; i++) K.bar([u + 0.08, 0.72, v], [u + 0.08 + Math.cos(i * 1.6) * 0.1, 0.95 + i * 0.02, v + Math.sin(i * 1.6) * 0.1], 0.01, 'leaf');
  for (let i = 0; i < 4; i++) K.box(u + 0.08 + Math.cos(i * 1.6) * 0.1, v + Math.sin(i * 1.6) * 0.1, 0.96 + i * 0.02, 0.05, 0.05, 0.05, i % 2 ? 'coral' : 'peach');
  K.box(u - 0.14, v + 0.05, 0.555, 0.2, 0.26, 0.015, 'coral', { rot: 0.3, top: 'white' });
}
function rug(K, L, p) {
  const { u, v, su, sv } = p;
  K.box(u, v, 0.009, su, sv, 0.01, p.color, { top: p.color });
  K.box(u, v, 0.016, su - 0.25, sv - 0.25, 0.006, 'cream', { top: rgb('cream', 0.95) });
  K.box(u, v, 0.02, su - 0.45, sv - 0.45, 0.006, p.color, { top: rgb(p.color, 1.05) });
}

// A weapon as a silhouette of a few parts on a hook board (original shapes).
const GUNS = [
  [['body', 0.32, 0.07], ['grip', 0.06, 0.16, -0.1, -0.1, 0.25]],
  [['body', 0.5, 0.09], ['grip', 0.06, 0.16, -0.08, -0.11], ['mag', 0.05, 0.18, 0.04, -0.13], ['stock', 0.2, 0.07, -0.33, -0.01]],
  [['body', 0.95, 0.06], ['pump', 0.22, 0.07, 0.15, -0.06], ['stock', 0.3, 0.12, -0.6, -0.03]],
  [['body', 0.7, 0.14], ['grip', 0.07, 0.18, -0.12, -0.14], ['stock', 0.22, 0.1, -0.45, 0]],
  [['body', 0.4, 0.12], ['grip', 0.06, 0.15, -0.05, -0.13]],
  [['body', 1.0, 0.07], ['grip', 0.06, 0.15, -0.15, -0.1], ['mag', 0.05, 0.14, 0.05, -0.1], ['stock', 0.3, 0.1, -0.6, -0.02], ['scope', 0.25, 0.05, 0.05, 0.08]],
];
function weaponwall(K, L, p) {
  const F = wallFrame(L, p.wall);
  const { a0, a1, y0, y1 } = p, mid = (a0 + a1) / 2;
  // a framed slate board with hook rails and a light washing down it
  wallBox(K, F, mid, (y0 + y1) / 2, a1 - a0, y1 - y0, 0.04, 0, 'peg', { low: rgb('peg', 0.86) });
  // the pegboard's holes
  const hole = rgb('steel', 0.7);
  for (let a = a0 + 0.12; a < a1 - 0.08; a += 0.16) {
    for (let y = y0 + 0.12; y < y1 - 0.08; y += 0.16) K.quad(F.wp(a - 0.012, y - 0.012, 0.042), F.wp(a + 0.012, y - 0.012, 0.042), F.wp(a + 0.012, y + 0.012, 0.042), F.wp(a - 0.012, y + 0.012, 0.042), F.n, hole);
  }
  for (const yy of [y0, y1]) wallBox(K, F, mid, yy, a1 - a0 + 0.12, 0.08, 0.07, 0, 'wood2');
  for (const aa of [a0, a1]) wallBox(K, F, aa, (y0 + y1) / 2, 0.08, y1 - y0, 0.07, 0, 'wood2');
  const neon = rgb(L.neon, 1.1);
  K.gquad(F.wp(a0, y1 - 0.05, 0.05), F.wp(a1, y1 - 0.05, 0.05), F.wp(a1, y0 + 0.3, 0.05), F.wp(a0, y0 + 0.3, 0.05), [1, 0.95, 0.85, 0.3], [1, 0.95, 0.85, 0.3], [1, 0.95, 0.85, 0], [1, 0.95, 0.85, 0]);
  const rowsY = [y1 - 0.36, y0 + 0.42];
  let k = 0;
  for (const ry of rowsY) {
    const per = 3, span = a1 - a0;
    for (let i = 0; i < per; i++, k++) {
      const g = GUNS[k % GUNS.length], ca = a0 + span * (i + 0.5) / per;
      wallBox(K, F, ca, ry + 0.12, 0.03, 0.03, 0.08, 0.04, 'chrome');
      for (const part of g) {
        const [nm, sa0, sy0, da0 = 0, dy0 = 0] = part, G = 1.35, sa = sa0 * G, sy = sy0 * G, da = da0 * G, dy = dy0 * G;
        const cc = nm === 'stock' || nm === 'pump' ? 'wood2' : nm === 'scope' ? 'dark' : 'graphite';
        wallBox(K, F, ca + da * F.dir, ry + dy, sa, sy, 0.05, 0.05, cc, { top: rgb(cc, 1.3) });
      }
      // a small lit price tag under it
      K.gquad(F.wp(ca - 0.1, ry - 0.24, 0.05), F.wp(ca + 0.1, ry - 0.24, 0.05), F.wp(ca + 0.1, ry - 0.17, 0.05), F.wp(ca - 0.1, ry - 0.17, 0.05), [neon[0], neon[1], neon[2], 1]);
    }
  }
}
function shelf(K, L, p, rng) {
  const F = wallFrame(L, p.wall);
  const { a0, a1, levels } = p, mid = (a0 + a1) / 2, dep = 0.42, top = 2.3;
  wallBox(K, F, mid, top / 2, a1 - a0, top, 0.02, 0, 'wood2');
  for (const aa of [a0, a1]) wallBox(K, F, aa, top / 2, 0.05, top, dep, 0, 'wood');
  for (let i = 0; i < levels; i++) {
    const yy = 0.12 + i * (top - 0.2) / (levels - 1 + 0.3);
    wallBox(K, F, mid, yy, a1 - a0, 0.04, dep, 0, 'wood', { top: 'wood3' });
    // goods on it
    let a = a0 + 0.08;
    while (a < a1 - 0.25) {
      if (p.items === 'kit') {
        const kind = rng.int(0, 3), w = [0.32, 0.28, 0.24, 0.12][kind];
        if (a + w > a1 - 0.06) break;
        const [u, v] = F.ru(a + F.dir * 0 + w / 2 * (F.dir > 0 ? 1 : 1), dep * 0.5);
        const ua = F.n[0] === 0 ? a + w / 2 : u, va = F.n[0] === 0 ? v : a + w / 2;
        if (kind === 0) { K.box(ua, va, yy + 0.16, F.n[0] === 0 ? w : 0.22, F.n[0] === 0 ? 0.22 : w, 0.28, 'olive', { top: rgb('olive', 1.2) }); K.box(ua, va, yy + 0.31, F.n[0] === 0 ? w * 0.6 : 0.05, F.n[0] === 0 ? 0.05 : w * 0.6, 0.03, 'dark'); }
        else if (kind === 1) K.lathe(ua, va, [[0, yy + 0.02], [0.13, yy + 0.02, 'khaki'], [0.14, yy + 0.08], [0.1, yy + 0.17], [0, yy + 0.2]], 10, 'khaki');
        else if (kind === 2) K.box(ua, va, yy + 0.1, F.n[0] === 0 ? w : 0.18, F.n[0] === 0 ? 0.18 : w, 0.16, 'olive', { top: 'steel' });
        else K.cyl(ua, va, yy + 0.02, yy + 0.26, 0.04, 0.04, 8, rng.pick(['aqua', 'coral', 'steel']), rgb('dark'));
        a += w + 0.06;
      } else {
        const w = rng.range(0.16, 0.3), hgt = rng.range(0.14, (top - 0.2) / levels - 0.08);
        if (a + w > a1 - 0.06) break;
        const [u, v] = F.ru(a, dep * 0.45);
        const ua = F.n[0] === 0 ? a + w / 2 : u, va = F.n[0] === 0 ? v : a + w / 2;
        const c = rng.pick(['coral', 'aqua', 'khaki', 'navy', 'paper', 'olive', 'red']);
        K.box(ua, va, yy + 0.02 + hgt / 2, F.n[0] === 0 ? w : 0.3, F.n[0] === 0 ? 0.3 : w, hgt, c, { top: rgb(c, 1.15) });
        a += w + 0.03;
      }
    }
  }
}
function lockers(K, L, p) {
  const F = wallFrame(L, p.wall);
  for (let i = 0; i < p.n; i++) {
    const a = p.a0 + 0.36 + i * 0.72;
    wallBox(K, F, a, 1.05, 0.7, 2.1, 0.5, 0, i % 2 ? 'steel' : 'sea', { top: 'chrome' });
    for (let k = 0; k < 4; k++) wallBox(K, F, a, 1.75 + k * 0.05, 0.4, 0.015, 0.01, 0.5, 'dark');
    wallBox(K, F, a + 0.24 * F.dir, 1.05, 0.03, 0.22, 0.04, 0.5, 'chrome');
    wallBox(K, F, a, 1.55, 0.14, 0.07, 0.01, 0.5, 'paper');
  }
}
function target(K, L, p) {
  const F = wallFrame(L, p.wall);
  const { a, y, r } = p;
  wallBox(K, F, a, y, r * 2.4, r * 3, 0.01, 0, 'paper');
  const rings = [[r, 'dark'], [r * 0.78, 'paper'], [r * 0.56, 'dark'], [r * 0.34, 'red'], [r * 0.12, 'paper']];
  for (let k = 0; k < rings.length; k++) {
    const [rr, c] = rings[k], cc = rgb(c);
    for (let i = 0; i < 20; i++) {
      const t0 = Math.PI * 2 * i / 20, t1 = Math.PI * 2 * (i + 1) / 20;
      K.quad(F.wp(a, y, 0.012 + k * 0.002), F.wp(a + Math.cos(t0) * rr, y + Math.sin(t0) * rr, 0.012 + k * 0.002), F.wp(a + Math.cos(t1) * rr, y + Math.sin(t1) * rr, 0.012 + k * 0.002), F.wp(a, y, 0.012 + k * 0.002), F.n, cc);
    }
  }
}
function crates(K, L, p) {
  // three wooden crates: slats on two faces, an olive band
  for (const [du, dv, y, sz] of [[0, 0, 0.45, 0.9], [0.05, -0.05, 1.1, 0.4], [0.75, 0.55, 0.35, 0.7]]) {
    const u = p.u + du, v = p.v + dv, s = y === 1.1 ? 0.7 : sz;
    const sy = y === 1.1 ? 0.4 : sz;
    K.box(u, v, y, s, s, sy, 'crate', { top: 'crate2' });
    for (const e of [-1, 1]) K.box(u, v + e * (s / 2 - 0.04), y, s + 0.02, 0.09, sy + 0.02, 'crate2');
    K.box(u, v, y, s + 0.02, s * 0.5, 0.08, 'olive');
  }
}
function garment(K, a, b, y, c) {
  // a shirt on a hanger, its face from a to b (room points [u, v]): shoulders, body, sleeves
  const cc = rgb(c), lo = rgb(c, 0.78);
  const mu = (a[0] + b[0]) / 2, mv = (a[1] + b[1]) / 2, du = (b[0] - a[0]) / 2, dv = (b[1] - a[1]) / 2;
  K.bar([mu, y + 0.07, mv], [mu, y + 0.01, mv], 0.012, 'chrome');
  K.sheet(P(mu - du, y, mv - dv), P(mu + du, y, mv + dv), P(mu + du * 0.85, y - 0.72, mv + dv * 0.85), P(mu - du * 0.85, y - 0.72, mv - dv * 0.85), cc, cc, lo, lo);
  K.sheet(P(mu - du, y, mv - dv), P(mu - du * 1.35, y - 0.32, mv - dv * 1.35), P(mu - du * 1.1, y - 0.36, mv - dv * 1.1), P(mu - du * 0.9, y - 0.08, mv - dv * 0.9), cc, lo, lo, cc);
  K.sheet(P(mu + du, y, mv + dv), P(mu + du * 1.35, y - 0.32, mv + dv * 1.35), P(mu + du * 1.1, y - 0.36, mv + dv * 1.1), P(mu + du * 0.9, y - 0.08, mv + dv * 0.9), cc, lo, lo, cc);
}
const CLOTH = ['coral', 'teal', 'peach', 'navy', 'mint', 'white', 'blush', 'gold', 'sage', 'dark'];
function rail(K, L, p) {
  const F = wallFrame(L, p.wall);
  const { a0, a1, y } = p;
  // a chrome rail on brackets, shirts hung face out, a shelf of folded stacks over it, a low bench of shoes
  for (const aa of [a0, a1]) wallBox(K, F, aa, y, 0.04, 0.04, 0.42, 0, 'chrome');
  const [ru0, rv0] = F.ru(a0, 0.38), [ru1, rv1] = F.ru(a1, 0.38);
  K.bar([ru0, y, rv0], [ru1, y, rv1], 0.03, 'chrome');
  const n = Math.floor((a1 - a0) / 0.3);
  for (let i = 0; i < n; i++) {
    const a = a0 + 0.2 + i * (a1 - a0 - 0.4) / (n - 1);
    const [u0, v0] = F.ru(a - 0.03, 0.15), [u1, v1] = F.ru(a + 0.03, 0.62);
    garment(K, [u0, v0], [u1, v1], y - 0.04, CLOTH[i % CLOTH.length]);
  }
  wallBox(K, F, (a0 + a1) / 2, 2.15, a1 - a0 + 0.2, 0.04, 0.4, 0, 'white');
  for (let i = 0; i < 7; i++) {
    const a = a0 + 0.25 + i * (a1 - a0 - 0.5) / 6;
    for (let k = 0; k < 3; k++) wallBox(K, F, a, 2.2 + k * 0.07, 0.34, 0.065, 0.3, 0.04, CLOTH[(i * 3 + k) % CLOTH.length], { top: rgb(CLOTH[(i * 3 + k) % CLOTH.length], 1.1) });
  }
  wallBox(K, F, (a0 + a1) / 2, 0.2, a1 - a0, 0.4, 0.55, 0, 'wood2', { top: 'wood3' });
  for (let i = 0; i < 6; i++) {
    const a = a0 + 0.35 + i * (a1 - a0 - 0.7) / 5;
    wallBox(K, F, a, 0.46, 0.38, 0.12, 0.4, 0.07, CLOTH[(i + 4) % CLOTH.length], { top: rgb(CLOTH[(i + 4) % CLOTH.length], 1.15) });
  }
}
function rack(K, L, p) {
  const { u, v, r } = p;
  K.cyl(u, v, 0, 0.04, 0.32, 0.32, 14, 'chrome');
  K.cyl(u, v, 0.04, 1.5, 0.025, 0.025, 8, 'chrome');
  K.lathe(u, v, [[r, 1.45], [r + 0.02, 1.47], [r, 1.49], [r - 0.02, 1.47], [r, 1.45]], 24, 'chrome');
  const n = 12;
  for (let i = 0; i < n; i++) {
    const t = Math.PI * 2 * i / n;
    const a = [u + Math.cos(t) * (r - 0.02) - Math.sin(t) * 0.02, v + Math.sin(t) * (r - 0.02) + Math.cos(t) * 0.02];
    const b = [u + Math.cos(t) * (r + 0.42), v + Math.sin(t) * (r + 0.42)];
    garment(K, [a[0] + (b[0] - a[0]) * 0.1, a[1] + (b[1] - a[1]) * 0.1], [a[0] + (b[0] - a[0]) * 0.75, a[1] + (b[1] - a[1]) * 0.75], 1.42, CLOTH[(i * 7) % CLOTH.length]);
  }
}
function mirror(K, L, p) {
  const F = wallFrame(L, p.wall);
  const { a, y0, y1, wa } = p, hw = wa / 2, ya = y1 - hw;
  // a gold frame round an arched glass
  wallBox(K, F, a - hw - 0.05, (y0 + ya) / 2, 0.1, ya - y0, 0.06, 0, 'gold');
  wallBox(K, F, a + hw + 0.05, (y0 + ya) / 2, 0.1, ya - y0, 0.06, 0, 'gold');
  wallBox(K, F, a, y0 - 0.05, wa + 0.2, 0.1, 0.06, 0, 'gold');
  const g0 = [0.62, 0.74, 0.8, 0.95], g1 = [0.92, 0.96, 1, 0.95];
  K.gquad(F.wp(a - hw, y0, 0.03), F.wp(a + hw, y0, 0.03), F.wp(a + hw, ya, 0.03), F.wp(a - hw, ya, 0.03), g0, g0, g1, g1);
  for (let i = 0; i < 12; i++) {
    const t0 = Math.PI * i / 12, t1 = Math.PI * (i + 1) / 12;
    K.gtri(F.wp(a, ya, 0.03), F.wp(a + Math.cos(t0) * hw, ya + Math.sin(t0) * hw, 0.03), F.wp(a + Math.cos(t1) * hw, ya + Math.sin(t1) * hw, 0.03), g1, g1, g1);
    const pa = (t, rr) => F.wp(a + Math.cos(t) * rr, ya + Math.sin(t) * rr, 0.035);
    K.quad(pa(t0, hw), pa(t1, hw), pa(t1, hw + 0.1), pa(t0, hw + 0.1), F.n, rgb('gold'));
  }
  // light streaks across the glass
  K.gquad(F.wp(a - hw * 0.8, y0 + 0.5, 0.035), F.wp(a - hw * 0.5, y0 + 0.5, 0.035), F.wp(a + hw * 0.3, ya, 0.035), F.wp(a, ya, 0.035), [1, 1, 1, 0.22]);
  K.gquad(F.wp(a - hw * 0.3, y0 + 0.2, 0.035), F.wp(a - hw * 0.2, y0 + 0.2, 0.035), F.wp(a + hw * 0.5, ya - 0.3, 0.035), F.wp(a + hw * 0.4, ya - 0.3, 0.035), [1, 1, 1, 0.16]);
}
function form(K, L, p) {
  const { u, v } = p, c = p.color;
  // a dress form: tripod feet, a pole, an hourglass torso, a knob on top
  for (let i = 0; i < 3; i++) {
    const t = i * Math.PI * 2 / 3;
    K.bar([u, 0.12, v], [u + Math.cos(t) * 0.28, 0.02, v + Math.sin(t) * 0.28], 0.025, 'wood2');
  }
  K.cyl(u, v, 0.1, 0.95, 0.018, 0.018, 6, 'gold');
  K.lathe(u, v, [[0, 0.92], [0.17, 0.95, c], [0.2, 1.05], [0.15, 1.25], [0.13, 1.33], [0.17, 1.45], [0.19, 1.55], [0.15, 1.62], [0.05, 1.66, 'gold'], [0.04, 1.75, 'gold'], [0, 1.78, 'gold']], 14, c, { sx: 1.25, sz: 0.85 });
  K.lathe(u, v, [[0.205, 1.2], [0.215, 1.22], [0.205, 1.24]], 14, 'gold', { sx: 0.8, sz: 0.85 });
  if (L.id === 'gear') {
    // a field vest: pouches across the front, straps over the shoulders
    for (const e of [-1, 0, 1]) K.box(u + e * 0.11, v - 0.17, 1.22, 0.09, 0.06, 0.12, 'khaki', { top: rgb('khaki', 1.1) });
    for (const e of [-1, 1]) K.box(u + e * 0.1, v, 1.56, 0.05, 0.36, 0.03, 'dark');
  }
}
function bench(K, L, p) {
  const { u, v, len } = p;
  // a slatted seat on two steel frames
  for (let k = 0; k < 4; k++) K.box(u, v - 0.15 + k * 0.1, 0.44, len, 0.08, 0.04, p.color, { top: rgb(p.color, 1.1) });
  for (const e of [-1, 1]) {
    K.box(u + e * (len / 2 - 0.12), v, 0.21, 0.05, 0.36, 0.42, 'graphite');
    K.box(u + e * (len / 2 - 0.12), v, 0.02, 0.06, 0.42, 0.04, 'graphite');
  }
  K.box(u + 0.3, v - 0.05, 0.53, 0.28, 0.12, 0.14, 'khaki', { top: rgb('khaki', 1.15) });
}
function arches(K, L, p) {
  const F = wallFrame(L, p.wall);
  const cols = ['mint', 'blush', 'peach'];
  const neon = rgb(L.neon, 1.15);
  p.a.forEach((a, i) => {
    const hw = p.wa / 2, ya = p.y1 - hw, c = rgb(cols[i % 3]), c2 = rgb(cols[i % 3], 0.85);
    K.quad(F.wp(a - hw, 0.2, 0.012), F.wp(a + hw, 0.2, 0.012), F.wp(a + hw, ya, 0.012), F.wp(a - hw, ya, 0.012), F.n, c2, c2, c, c);
    for (let k = 0; k < 14; k++) {
      const t0 = Math.PI * k / 14, t1 = Math.PI * (k + 1) / 14;
      const pa = (t, rr, o) => F.wp(a + Math.cos(t) * rr, ya + Math.sin(t) * rr, o);
      K.tri(pa(t0, 0, 0.012), pa(t0, hw, 0.012), pa(t1, hw, 0.012), c, c, c);
      K.tri(pa(t0, 0, 0.012), pa(t1, hw, 0.012), pa(t0, hw, 0.012), c, c, c);
      K.gquad(pa(t0, hw + 0.04, 0.02), pa(t1, hw + 0.04, 0.02), pa(t1, hw + 0.08, 0.02), pa(t0, hw + 0.08, 0.02), [neon[0], neon[1], neon[2], 1]);
      K.gquad(pa(t0, hw, 0.016), pa(t1, hw, 0.016), pa(t1, hw + 0.14, 0.016), pa(t0, hw + 0.14, 0.016), [neon[0], neon[1], neon[2], 0.18]);
    }
    for (const e of [-1, 1]) {
      K.gquad(F.wp(a + e * (hw + 0.04), 0.2, 0.02), F.wp(a + e * (hw + 0.08), 0.2, 0.02), F.wp(a + e * (hw + 0.08), ya, 0.02), F.wp(a + e * (hw + 0.04), ya, 0.02), [neon[0], neon[1], neon[2], 1]);
    }
  });
}
function stage(K, L, p) {
  const { u, v, su, sv } = p;
  K.box(u, v, 0.1, su - sv, sv, 0.2, 'white', { top: 'frame', low: rgb('white', 0.8) });
  for (const e of [-1, 1]) K.lathe(u + e * (su - sv) / 2, v, [[0, 0], [sv / 2, 0, rgb('white', 0.8)], [sv / 2, 0.2], [0, 0.2, 'frame']], 12, 'white', { a0: e > 0 ? -Math.PI / 2 : Math.PI / 2, span: Math.PI });
  const neon = rgb(L.neon, 1.1);
  K.gquad(P(u - (su - sv) / 2, 0.05, v - sv / 2 - 0.005), P(u + (su - sv) / 2, 0.05, v - sv / 2 - 0.005), P(u + (su - sv) / 2, 0.08, v - sv / 2 - 0.005), P(u - (su - sv) / 2, 0.08, v - sv / 2 - 0.005), [neon[0], neon[1], neon[2], 1]);
  K.gquad(P(u - (su - sv) / 2, 0.008, v - sv / 2 - 0.01), P(u + (su - sv) / 2, 0.008, v - sv / 2 - 0.01), P(u + (su - sv) / 2, 0.008, v - sv / 2 - 0.8), P(u - (su - sv) / 2, 0.008, v - sv / 2 - 0.8), [neon[0], neon[1], neon[2], 0.25], [neon[0], neon[1], neon[2], 0.25], [neon[0], neon[1], neon[2], 0], [neon[0], neon[1], neon[2], 0]);
}
function pouf(K, L, p) {
  const { u, v, r } = p;
  K.lathe(u, v, [[0, 0], [r * 0.9, 0, rgb(p.color, 0.7)], [r, 0.12], [r * 1.02, 0.32], [r * 0.9, 0.42, rgb(p.color, 1.1)], [0, 0.44, rgb(p.color, 1.1)]], 16, p.color);
  K.cyl(u, v, 0.43, 0.45, 0.04, 0.04, 8, 'gold');
}

const BUILD = {
  counter, ceiling, glassfront, windows, sign, palm, plant, plinth, spot, sunburst, chips, sofa, chair, table, weaponwall, shelf, lockers, target, crates,
  rail, rack, mirror, form, arches, stage, pouf, rug, speedlines, bench,
};
const FLOORS = { tile: 1, concrete: 1, wood: 1 };

// ---- the room made in Blender --------------------------------------------------------
// What the game still draws itself in a modeled room: the parts that move, glow or mirror the car.
const OWN = new Set(['plinth', 'spot', 'sign']);
// The showroom's lights on a surface facing up (systems/interiors.js KEY, FILL_I), over pi: baked light
// is divided by this, so it shows as it was baked.
const BAKE_GAIN = [1 / 1.2, 1 / 1.17, 1 / 1.15];
const MODELS = { showroom: () => import('./rooms/showroom.gen.js') };
const models = new Map();
/** Load the modeled room of a shop ahead of the first visit (a file of the game's own, kept offline). True when it is in. */
export function loadRoomModel(id) {
  if (models.get(id)) return Promise.resolve(true);
  if (!MODELS[id]) return Promise.resolve(false);
  return MODELS[id]().then((m) => { models.set(id, m); return true; }, () => false);
}

/**
 * The room's two meshes as geometry (no scene needed): { lit, glow,
 * litTriangles, glowTriangles }. `night` (0..1) closes the windows to the dark.
 */
export function buildRoomGeometry(layout, night = 0) {
  const K = createKit();
  const rng = createRng(4021 + layout.id.length * 31);
  const dark = night > 0.5;
  const model = models.get(layout.id);
  if (model) {
    const { positions, colors, triangles } = decodeRoom(model.HEAD, model.DATA, night);
    for (let i = 0; i < colors.length; i++) colors[i] = Math.min(1.5, colors[i] * BAKE_GAIN[i % 3]);
    glassStage(K, layout);
    for (const p of layout.props) if (OWN.has(p.kind)) BUILD[p.kind](K, layout, p.kind === 'sign' ? { ...p, board: false, out: 0.1 } : p, rng);
    floorMarks(K, layout);
    const g = K.build(positions, colors);
    return { lit: g.lit, glow: g.glow, litTriangles: K.litTriangles + triangles, glowTriangles: K.glowTriangles, modeled: true };
  }
  for (const b of layout.boxes) {
    if (FLOORS[b.color] && b.y < 0) {
      outside(layout.well, b.u - b.su / 2, b.v - b.sv / 2, b.u + b.su / 2, b.v + b.sv / 2, (u0, v0, u1, v1) => K.box((u0 + u1) / 2, (v0 + v1) / 2, b.y, u1 - u0, v1 - v0, b.sy, 'grout'));
      floor(K, layout, b.color, rng);
      if (layout.well) glassStage(K, layout);
      continue;
    }
    if (b.color === 'daylight') {
      const c0 = dark ? [0.08, 0.12, 0.25, 1] : [1, 0.98, 0.9, 1], c1 = dark ? [0.05, 0.08, 0.2, 1] : [0.85, 0.93, 1, 1];
      const y0 = b.y - b.sy / 2, y1 = b.y + b.sy / 2, u0 = b.u - b.su / 2, u1 = b.u + b.su / 2;
      K.gquad(P(u0, y0, b.v), P(u1, y0, b.v), P(u1, y1, b.v), P(u0, y1, b.v), c0, c0, c1, c1);
      continue;
    }
    // the walls darken a little toward the floor; nothing else is shaded
    const tall = b.sy > 1;
    K.box(b.u, b.v, b.y, b.su, b.sv, b.sy, b.color, tall ? { low: rgb(b.color, 0.82), bottom: b.color === 'ceiling' } : { bottom: b.color === 'ceiling' });
  }
  for (const p of layout.props) {
    const f = BUILD[p.kind];
    if (f) f(K, layout, p, f === glassfront || f === windows ? dark : rng);
  }
  // The showroom's second neon: a turquoise line along the top of the wainscot on the three walls.
  if (layout.well) {
    const T = [0.1, 0.76, 0.75, 1];
    for (const wall of ['back', 'left', 'right']) wallNeon(K, wallFrame(layout, wall), wall === 'back' ? -layout.w / 2 + 0.1 : WALL_T + 0.6, wall === 'back' ? layout.w / 2 - 0.1 : layout.d - 0.1, 0.99, 0.03, T, 0.075);
  }
  floorShine(K, layout, rgb(layout.neon || 'coral', 1.1));
  floorMarks(K, layout);
  const g = K.build();
  return { lit: g.lit, glow: g.glow, litTriangles: K.litTriangles, glowTriangles: K.glowTriangles };
}

const _box = new THREE.Box3(), _v = new THREE.Vector3();

/**
 * Build a room into `scene`. Returns { group, stats, setCar(specId, color),
 * update(dt), counterPoint, dispose() }. opts: { night (0..1) }.
 */
export function createInteriorMesh(scene, layout, frame, floorY = 0, layer = 0, opts = {}) {
  const onLayer = (o) => { o.layers.enable(layer); };
  const group = new THREE.Group();
  group.position.set(frame.ox, floorY, frame.oz);
  group.rotation.y = Math.atan2(-frame.tz, frame.tx);
  const geo = buildRoomGeometry(layout, opts.night || 0);
  // Lit: the crowd's material settings through an InstancedMesh of one (render/crowd.js), one program.
  const litMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const lit = new THREE.InstancedMesh(geo.lit, litMat, 1);
  lit.setMatrixAt(0, new THREE.Matrix4());
  lit.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array([1, 1, 1]), 3);
  lit.castShadow = false;
  lit.frustumCulled = false; // the camera is always inside the room
  lit.name = 'room-lit';
  // Glow: the street signs' material settings (render/shopsigns.js), one program.
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1, depthWrite: false, side: THREE.DoubleSide, vertexColors: true, fog: true, forceSinglePass: true });
  const glow = new THREE.Mesh(geo.glow, glowMat);
  glow.frustumCulled = false;
  glow.renderOrder = 2;
  glow.name = 'room-glow';
  group.add(lit, glow);
  group.traverse(onLayer);
  scene.add(group);
  const geos = [geo.lit, geo.glow], mats = [litMat, glowMat];
  const triangles = geo.litTriangles + geo.glowTriangles;

  // People: the clerk behind the counter and the dressed figures, facing the door.
  const people = [];
  const at = { x: 0, z: 0 };
  const face = headingOut(frame);
  function person(palette, u, v, y) {
    toWorld(frame, u, v, at);
    const mesh = createPersonMesh(palette);
    const w = createWalker(at.x, at.z, face);
    w.y = floorY + y;
    // A copy of the shared person material that glows a little (same program).
    const PP = mesh.userData.person;
    const m = PP.skin.material.clone();
    m.emissive.setHex(0x3a3632);
    PP.skin.material = m;
    PP.far.material = m;
    PP.own = [m];
    mats.push(m);
    mesh.traverse(onLayer);
    scene.add(mesh);
    updatePersonMesh(mesh, w, 1);
    const rec = { mesh, w };
    people.push(rec);
    return rec;
  }
  const clerkLook = PERSON_PALETTES[layout.id === 'showroom' ? 1 : layout.id === 'gear' ? 8 : 14];
  person(clerkLook, layout.clerk.u, layout.clerk.v, 0);
  for (const f of layout.figures) person(outfitLook(f.outfit), f.u, f.v, f.y);

  // Where the HUD hangs the counter's tag: over the counter, in the world.
  const c = layout.counter;
  toWorld(frame, (c.u0 + c.u1) / 2, c.v, at);
  const counterPoint = { x: at.x, y: floorY + 1.75, z: at.z };

  // The showroom car, centered on the plinth by its own drawn middle, turning slowly.
  let car = null, carMesh = null, carKey = '', spin = 0, cx = 0, cz = 0, lx = 0, lz = 0, shape = 2;
  const base = Math.atan2(frame.tz, frame.tx);
  function placeCar() {
    const h = car.heading, cs = Math.cos(h), sn = Math.sin(h);
    car.x = car.px = cx - (lx * cs - lz * sn);
    car.z = car.pz = cz - (lx * sn + lz * cs);
    car.pheading = h;
    updateVehicleMesh(carMesh, car, 1, 0);
  }
  // The car mirrored in the black glass (layout.well), about the turntable's top (render/carmirror.js).
  const carMirror = layout.well && layout.display ? createCarMirror(layer) : null;
  if (carMirror) scene.add(carMirror.group);
  const syncMirror = () => { if (carMesh.visible) carMirror.sync(carMesh, floorY + layout.display.y); else carMirror.hide(); };
  // dress(mesh): the player's own look and kit on it (systems/interiors.js); dressKey names them, so a change redraws.
  function setCar(specId, color, dress = null, dressKey = '') {
    if (!layout.display) return false;
    const key = specId + ':' + color + (dressKey ? ':' + dressKey : '');
    if (key === carKey) return true;
    if (carMesh) {
      scene.remove(carMesh);
      releaseVehicleMesh(carMesh);
      carMesh = null;
    }
    const d = layout.display;
    toWorld(frame, d.u, d.v, at);
    cx = at.x; cz = at.z;
    car = createVehicle(specId, at.x, at.z, base + d.yaw + spin, null);
    car.color = color;
    // The finest model the tier allows, as in the panel's pictures (render/carthumbs.js): one car everywhere.
    car.driver = 'player';
    shape = vehicleModelState(car.spec);
    car.px = car.x; car.pz = car.z; car.pheading = car.heading;
    car.y = car.py = floorY + d.y;
    carMesh = createVehicleMesh(car.spec, color);
    if (dress) dress(carMesh);
    carMesh.traverse(onLayer);
    scene.add(carMesh);
    center();
    carMesh.visible = shape > 0;
    carKey = key;
    if (carMirror) syncMirror();
    return true;
  }
  function center() {
    updateVehicleMesh(carMesh, car, 1, 0);
    // The drawn middle of the car, in its own frame: the turn is about it.
    carMesh.updateMatrixWorld(true);
    _box.setFromObject(carMesh);
    _box.getCenter(_v);
    const ox = _v.x - car.x, oz = _v.z - car.z, h = car.heading, cs = Math.cos(h), sn = Math.sin(h);
    lx = ox * cs + oz * sn;
    lz = -ox * sn + oz * cs;
    placeCar();
  }
  // The car's own model came in: it takes the stand-in's place, about its own middle again.
  function settle() {
    const s = vehicleModelState(car.spec);
    if (s === shape) return;
    shape = s;
    center();
    carMesh.visible = true;
    if (carMirror) syncMirror();
  }

  return {
    group,
    stats: { draws: 2 + people.length, triangles, litTriangles: geo.litTriangles, glowTriangles: geo.glowTriangles, boxes: layout.boxes.length, props: layout.props.length },
    modeled: !!geo.modeled,
    counterPoint,
    setCar,
    get carKey() { return carKey; },
    get carMesh() { return carMesh; }, // the display car (systems/tuning.js previews a kit on it)
    /** Every drawn frame, the game paused or not: the car's own model goes on as soon as it is loaded. */
    settle() { if (carMesh && shape < 2) settle(); },
    /** Turn the car on its turntable by hand (radians), all the way round. */
    turn(a) {
      if (!carMesh || !Number.isFinite(a)) return;
      spin += a;
      car.heading += a;
      placeCar();
      if (carMirror) syncMirror();
    },
    /** Point the car's nose at a heading (radians, world). */
    aim(h) { if (carMesh) this.turn(h - car.heading); },
    get carHeading() { return car ? car.heading : 0; },
    update(dt = 0) {
      for (let i = 0; i < people.length; i++) updatePersonMesh(people[i].mesh, people[i].w, 1);
      if (carMesh && layout.display && dt > 0) {
        const step = (layout.display.spin || 0) * Math.min(dt, 0.1);
        spin += step;
        car.heading += step;
        placeCar();
      }
      if (carMirror) syncMirror();
    },
    dispose() {
      scene.remove(group);
      for (const g of geos) g.dispose();
      lit.dispose();
      for (const p of people) releasePersonMesh(p.mesh);
      for (const m of mats) m.dispose();
      if (carMesh) {
        scene.remove(carMesh);
        releaseVehicleMesh(carMesh);
        carMesh = null;
      }
      if (carMirror) carMirror.dispose();
      people.length = 0;
    },
  };
}
