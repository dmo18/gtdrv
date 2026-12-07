// Street life: trees, lamps, traffic lights, benches, signs and the
// island's landmarks. Small things are stamped from a handful of
// template shapes into the per-tile prop meshes, so the whole lot costs
// a few draw calls. Collision is not made here: the street props' shapes
// are world/propsolid.js (fillPropCollision), the landmarks' world/collision.js.
import * as THREE from 'three';
import { MeshBuilder } from './meshbuilder.js';
import { createRng, TAU } from '../core/rng.js';
import { PALM_PLACES, miamiPalmSpots as palmSpots } from '../world/propsolid.js';
import { WALL_H, WALL_R, RAIL_OFF } from '../world/edgelines.js';
import { deadEnds, DEAD_END_BASE } from '../world/deadends.js';
import { SIGN_STYLES } from '../world/sbkit.js';

const GREENS = [0x3f7f3c, 0x4a8a3e, 0x356f38, 0x5a9444, 0x447a4a];
const UMBRELLA = [0xd8452c, 0x2c7fb8, 0xf0c030, 0x2fa88a, 0xf4f0e6, 0xe07aa0];
const BIKE = [0xd8452c, 0x2c7fb8, 0x2f2f33, 0x3f9a5a, 0xe0b030, 0xf2f2f2];
const FLOWERS = [0xd84a6a, 0xf0c030, 0xe8e0f0, 0xd86a2c, 0x9a5ac8];

function hexShade(hex, f) {
  const r = Math.min(255, ((hex >> 16) & 255) * f) | 0;
  const g = Math.min(255, ((hex >> 8) & 255) * f) | 0;
  const b = Math.min(255, (hex & 255) * f) | 0;
  return (r << 16) | (g << 8) | b;
}

// ---- template shapes (built once) ------------------------------------------
function makeTemplates(rng) {
  const T = { trees: [], conifers: [], palms: [] };
  const jit = () => rng.next() - 0.5;
  const bark = 0x6b4a33;
  for (let v = 0; v < 6; v++) {
    const t = new MeshBuilder();
    const g = GREENS[v % GREENS.length];
    if (v % 3 === 0) {
      // Round crown: one big ball and a couple of smaller ones.
      t.cyl(0, 0, 0, 0.45, 0.04, 0.026, 5, bark, false, 0.7, 1);
      t.blob(0, 0.68, 0, 0.26, 0.24, 0.26, g, 6, 4, 0.55, 1.08, jit);
      for (let i = 0; i < 2; i++) {
        const a = rng.range(0, TAU), d = rng.range(0.13, 0.18);
        t.blob(Math.cos(a) * d, rng.range(0.52, 0.62), Math.sin(a) * d, 0.17, 0.15, 0.17, hexShade(g, rng.range(0.85, 1.1)), 5, 3, 0.55, 1.05, jit);
      }
    } else if (v % 3 === 1) {
      // Tall oval crown.
      t.cyl(0, 0, 0, 0.36, 0.035, 0.024, 5, bark, false, 0.7, 1);
      t.blob(0, 0.63, 0, 0.17, 0.36, 0.17, g, 6, 5, 0.55, 1.08, jit);
      t.blob(rng.range(-0.05, 0.05), 0.42, rng.range(-0.05, 0.05), 0.15, 0.14, 0.15, hexShade(g, 0.9), 5, 3, 0.55, 1, jit);
    } else {
      // Wide spreading crown in layers.
      t.cyl(0, 0, 0, 0.5, 0.05, 0.03, 5, bark, false, 0.7, 1);
      t.blob(0, 0.72, 0, 0.3, 0.16, 0.3, g, 7, 3, 0.5, 1.08, jit);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU + rng.range(0, 1), d = rng.range(0.14, 0.2);
        t.blob(Math.cos(a) * d, rng.range(0.56, 0.64), Math.sin(a) * d, 0.2, 0.11, 0.2, hexShade(g, rng.range(0.82, 1.05)), 5, 3, 0.5, 1.05, jit);
      }
    }
    T.trees.push(t);
  }
  for (let v = 0; v < 2; v++) {
    const t = new MeshBuilder();
    const g = v ? 0x2f5f3a : 0x35684a;
    t.cyl(0, 0, 0, 0.22, 0.03, 0.025, 5, bark, false, 0.7, 1);
    t.cyl(0, 0, 0.16, 0.56, 0.25, 0.03, 7, g, false, 0.55, 1);
    t.cyl(0, 0, 0.4, 0.8, 0.19, 0.02, 7, g, false, 0.6, 1.05);
    t.cyl(0, 0, 0.66, 1.0, 0.12, 0, 6, g, false, 0.7, 1.1);
    T.conifers.push(t);
  }
  for (let v = 0; v < 3; v++) {
    const t = new MeshBuilder();
    const lean = rng.range(0.03, 0.09), la = rng.range(0, TAU);
    const lx = Math.cos(la) * lean, lz = Math.sin(la) * lean;
    const trunk = 0x8a7458;
    for (let i = 0; i < 4; i++) {
      const k0 = i / 4, k1 = (i + 1) / 4;
      const ox = lx * k1 * k1, oz = lz * k1 * k1;
      t.cyl(ox, oz, k0 * 0.92, k1 * 0.92 + 0.01, 0.03 - k0 * 0.008, 0.03 - k1 * 0.008, 5, hexShade(trunk, i % 2 ? 0.9 : 1.05), false, 0.8, 1);
    }
    const tx = lx, tz = lz, ty = 0.92;
    t.blob(tx, ty - 0.01, tz, 0.035, 0.03, 0.035, 0x4a3a22, 4, 2, 0.8, 1);
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rng.range(-0.2, 0.2);
      const ca = Math.cos(a), sa = Math.sin(a);
      const droop = rng.range(0.08, 0.2), reach = rng.range(0.34, 0.44), up = rng.range(0.03, 0.1);
      const g = GREENS[(i + v) % GREENS.length];
      // Three ribs along the frond: at the crown, at the arch, at the tip.
      const P = [[0.02, 0, 0.035], [reach * 0.5, up, 0.06], [reach, up - droop, 0.012]];
      for (let s = 0; s < 2; s++) {
        const [d0, h0, w0] = P[s], [d1, h1, w1] = P[s + 1];
        const ax = tx + ca * d0 - sa * w0, az = tz + sa * d0 + ca * w0, bx = tx + ca * d0 + sa * w0, bz = tz + sa * d0 - ca * w0;
        const cx = tx + ca * d1 + sa * w1, cz = tz + sa * d1 - ca * w1, dx = tx + ca * d1 - sa * w1, dz = tz + sa * d1 + ca * w1;
        t.quad(ax, ty + h0, az, bx, ty + h0, bz, cx, ty + h1, cz, dx, ty + h1, dz, g, 0, 1, 0, 0, 0, 1, 1, s ? 1.05 : 0.9, s ? 1.05 : 0.9, s ? 0.8 : 1.05, s ? 0.8 : 1.05);
        t.quad(bx, ty + h0, bz, ax, ty + h0, az, dx, ty + h1, dz, cx, ty + h1, cz, hexShade(g, 0.55), 0, -1, 0);
      }
    }
    T.palms.push(t);
  }

  // Street lamp, 7 m tall, arm along +x.
  const lamp = (T.lamp = new MeshBuilder());
  lamp.cyl(0, 0, 0, 0.9, 0.15, 0.11, 6, 0x3a3e42, false, 0.6, 1);
  lamp.cyl(0, 0, 0.9, 6.7, 0.085, 0.06, 5, 0x4a4e52);
  lamp.box(-0.06, -0.05, 2.0, 0.05, 6.62, 6.72, 0x4a4e52);
  lamp.box(1.35, -0.17, 2.12, 0.17, 6.68, 6.82, 0x3a3e42);
  lamp.quad(1.4, 6.675, -0.13, 2.08, 6.675, -0.13, 2.08, 6.675, 0.13, 1.4, 6.675, 0.13, 0xfff2c4, 0, -1, 0);

  // The South Beach street kit's posts (world/sbkit.js LAMP_STYLES): the
  // post here, the lamp (globe, lantern) in the glow layer (lampHead).
  // Art Deco post, 4.8 m: a stepped cast base, a fluted teal column, a
  // collar and a short neck for the globe.
  const deco = (T.lampDeco = new MeshBuilder());
  deco.cyl(0, 0, 0, 0.32, 0.2, 0.2, 6, 0x1f4a46, true, 0.6, 1);
  deco.cyl(0, 0, 0.32, 0.62, 0.15, 0.12, 6, 0x24564f, false, 0.7, 1);
  deco.cyl(0, 0, 0.62, 4.1, 0.075, 0.06, 6, 0x2a6a62, false, 0.8, 1.05);
  deco.cyl(0, 0, 4.1, 4.22, 0.12, 0.12, 6, 0x1f4a46, true);
  deco.cyl(0, 0, 4.22, 4.5, 0.05, 0.09, 6, 0x1f4a46);
  // Mall post, 4.2 m: a slim white post and a drum lantern's cap.
  const mall = (T.lampMall = new MeshBuilder());
  mall.cyl(0, 0, 0, 0.25, 0.13, 0.13, 6, 0xd8d8d2, true, 0.7, 1);
  mall.cyl(0, 0, 0.25, 3.75, 0.055, 0.05, 6, 0xf2f2ec);
  mall.cyl(0, 0, 4.42, 4.52, 0.26, 0.2, 8, 0xe8e8e2, true);
  // Acorn post, 4.4 m: black, a ribbed base and a crown under the globe.
  const acorn = (T.lampAcorn = new MeshBuilder());
  acorn.cyl(0, 0, 0, 0.55, 0.14, 0.09, 6, 0x1c1e20, false, 0.6, 1);
  acorn.cyl(0, 0, 0.55, 3.75, 0.055, 0.05, 6, 0x24272a);
  acorn.cyl(0, 0, 3.75, 3.9, 0.16, 0.12, 6, 0x1c1e20, true);
  // Cobra head, 7 m, its arm along +x out over the road.
  const cobra = (T.lampCobra = new MeshBuilder());
  cobra.cyl(0, 0, 0, 0.9, 0.15, 0.11, 6, 0x6a6e72, false, 0.6, 1);
  cobra.cyl(0, 0, 0.9, 6.75, 0.085, 0.06, 5, 0x7a7e82);
  cobra.box(0, -0.04, 1.5, 0.04, 6.7, 6.78, 0x7a7e82);
  cobra.box(1.3, -0.2, 2.1, 0.2, 6.66, 6.86, 0x8a8e92, 0x9a9ea2);

  // Bench facing +x.
  const bench = (T.bench = new MeshBuilder());
  bench.box(-0.22, -0.8, 0.22, 0.8, 0.4, 0.47, 0x8a6a48, 0x9a7a55);
  bench.box(-0.27, -0.8, -0.21, 0.8, 0.47, 0.92, 0x8a6a48, 0x9a7a55, 0.85, 1);
  bench.box(-0.2, -0.72, 0.2, -0.64, 0, 0.4, 0x33363a);
  bench.box(-0.2, 0.64, 0.2, 0.72, 0, 0.4, 0x33363a);

  const bin = (T.bin = new MeshBuilder());
  bin.cyl(0, 0, 0, 0.92, 0.25, 0.29, 7, 0x2f4a3a, true, 0.6, 1, 0x1c1e20);

  const hyd = (T.hydrant = new MeshBuilder());
  hyd.cyl(0, 0, 0, 0.52, 0.13, 0.12, 6, 0xc8382c, false, 0.65, 1);
  hyd.cyl(0, 0, 0.52, 0.7, 0.15, 0.05, 6, 0xc8382c, true);
  hyd.box(-0.2, -0.06, 0.2, 0.06, 0.3, 0.42, 0xb0b4b8);

  const mail = (T.mailbox = new MeshBuilder());
  mail.box(-0.22, -0.24, 0.22, 0.24, 0.12, 1.1, 0x2c4f8a, 0x3a62a6, 0.7, 1);
  mail.box(-0.18, -0.2, 0.18, 0.2, 0, 0.12, 0x202428);

  const meter = (T.meter = new MeshBuilder());
  meter.box(-0.035, -0.035, 0.035, 0.035, 0, 1.1, 0x55585c);
  meter.box(-0.07, -0.1, 0.07, 0.1, 1.1, 1.38, 0x30343a, 0x50545a);

  const planter = (T.planter = new MeshBuilder());
  planter.box(-0.6, -0.6, 0.6, 0.6, 0, 0.55, 0xa8a49c, 0x4a3a2c, 0.65, 1);
  planter.blob(0, 0.72, 0, 0.58, 0.34, 0.58, 0x4a8a3e, 6, 3, 0.6, 1.1, jit);

  const barrier = (T.barrier = new MeshBuilder());
  barrier.box(-0.3, -1.0, 0.3, 1.0, 0, 0.3, 0xb8b4ac, 0xb8b4ac, 0.6, 0.9);
  barrier.box(-0.16, -1.0, 0.16, 1.0, 0.3, 0.82, 0xd8762c, 0xc8c4bc);

  // Bus shelter facing +x: roof, glazed back, posts and a seat.
  const sh = (T.shelter = new MeshBuilder());
  sh.box(-0.75, -1.75, 0.8, 1.75, 2.45, 2.56, 0x3c4046, 0x5a5e64);
  sh.box(-0.7, -1.65, -0.64, 1.65, 0.25, 2.3, 0x9fb8c6, 0x9fb8c6, 0.85, 1);
  for (const z of [-1.68, 1.6]) {
    sh.box(-0.72, z, -0.62, z + 0.08, 0, 2.45, 0x3c4046);
    sh.box(0.62, z, 0.72, z + 0.08, 0, 2.45, 0x3c4046);
  }
  sh.box(-0.58, -1.2, -0.2, 1.2, 0.42, 0.5, 0x8a6a48, 0x9a7a55);
  sh.box(-0.5, -1.1, -0.3, -1.0, 0, 0.42, 0x33363a);
  sh.box(-0.5, 1.0, -0.3, 1.1, 0, 0.42, 0x33363a);

  const bol = (T.bollard = new MeshBuilder());
  bol.cyl(0, 0, 0, 0.42, 0.16, 0.14, 6, 0x2a2c30, false, 0.7, 1);
  bol.cyl(0, 0, 0.42, 0.55, 0.22, 0.2, 6, 0x2a2c30, true);

  const rack = (T.rack = new MeshBuilder());
  rack.box(-0.03, -1.3, 0.03, 1.3, 0.72, 0.78, 0x9aa0a6);
  for (const z of [-1.3, 0, 1.27]) rack.box(-0.03, z, 0.03, z + 0.05, 0, 0.72, 0x9aa0a6);

  return T;
}

// ---- Miami templates (own random stream: the island is unchanged) --------
// Sunlit subtropical greens: light enough that a canopy reads as leaves
// in the sun, not as a dark lump (docs/PLAN_V1.md W2b).
const LEAF = [0x5f9a44, 0x6fa84a, 0x548f42, 0x7cb04c, 0x5a9452, 0x88b44c, 0x66a046];

// One palm frond as a folded strip with the leaflet picture (atlas
// rect r): from (x, y, z) out along heading a, rising at `elev`
// radians and bending down by `droop` toward the tip.
// S: pieces along it; wide: width factor (the far shapes have fewer,
// wider fronds, so the crown keeps its mass where the cut-out leaflets
// thin out with distance).
function frond(B, r, x, y, z, a, elev, len, droop, color, S = 4, wide = 1) {
  const ca = Math.cos(a), sa = Math.sin(a);
  const sx = -sa, sz = ca;
  let px = x, py = y, pz = z;
  const vm = (r.v0 + r.v1) / 2;
  let prev = null;
  for (let k = 0; k <= S; k++) {
    const t = k / S;
    // One piece: a broad strip tapering a little (the curve's middle
    // width, not its pointed ends).
    const w = len * 0.2 * wide * (S === 1 ? (t ? 0.6 : 0.95) : Math.sin(Math.PI * Math.min(1, t * 0.95 + 0.12))) + 0.004;
    const fold = w * 0.45;
    const cur = [px, py, pz, w, fold, r.u0 + (r.u1 - r.u0) * t];
    if (prev) {
      const [ax, ay, az, aw, af, au] = prev;
      const [bx, by, bz, bw, bf, bu] = cur;
      const tx = bx - ax, ty = by - ay, tz = bz - az;
      for (const side of [-1, 1]) {
        // Edge points: out to the side and folded down a little.
        const aex = ax + sx * aw * side, aey = ay - af, aez = az + sz * aw * side;
        const bex = bx + sx * bw * side, bey = by - bf, bez = bz + sz * bw * side;
        const ex = sx * side, ey = -0.45, ez = sz * side;
        let nx = ty * ez - tz * ey, ny = tz * ex - tx * ez, nz = tx * ey - ty * ex;
        if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
        const l = Math.hypot(nx, ny, nz) || 1;
        const ve = side > 0 ? r.v1 : r.v0;
        B.quadUv(ax, ay, az, bx, by, bz, bex, bey, bez, aex, aey, aez, color, nx / l, ny / l, nz / l, au, vm, bu, vm, bu, ve, au, ve);
      }
    }
    prev = cur;
    const e = elev - droop * t * t;
    const step = len / S;
    px += ca * Math.cos(e) * step;
    pz += sa * Math.cos(e) * step;
    py += Math.sin(e) * step;
  }
}

// A canopy cluster with the foliage picture wrapped round it.
function leafy(B, r, cx, cy, cz, rx, ry, rz, color, segs, rings, jit) {
  const n0 = B.count;
  B.blob(cx, cy, cz, rx, ry, rz, color, segs, rings, 0.68, 1.12, jit);
  const uv = B.uv, du = (r.u1 - r.u0) / segs, dv = (r.v1 - r.v0) / rings;
  for (let j = 0, k = n0 * 2; j <= rings; j++) {
    for (let i = 0; i <= segs; i++, k += 2) {
      uv[k] = r.u0 + du * i;
      uv[k + 1] = r.v1 - dv * j;
    }
  }
}

// One round canopy: every foliage normal leans toward the direction from
// the canopy's center (cx, cy, cz; ry its half height), so the clumps
// light as one soft ball instead of a heap of facets, and the side away
// from the sun falls off gently. `k`: how far (0..1).
function roundCanopy(B, n0, cx, cy, cz, k) {
  const P = B.P, N = B.N;
  for (let v = n0, o = n0 * 3; v < B.count; v++, o += 3) {
    let dx = P[o] - cx, dy = P[o + 1] - cy, dz = P[o + 2] - cz;
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    dx /= l; dy /= l; dz /= l;
    const nx = N[o] * (1 - k) + dx * k, ny = N[o + 1] * (1 - k) + dy * k, nz = N[o + 2] * (1 - k) + dz * k;
    const m = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    N[o] = nx / m; N[o + 1] = ny / m; N[o + 2] = nz / m;
  }
}

function makeMiamiTemplates(rng, R) {
  const T = { canopies: [], foliage: [], palmTrunks: [], palmCrowns: [] };
  const jit = () => rng.next() - 0.5;
  for (let v = 0; v < 6; v++) {
    // Rounded canopy of many overlapping clumps in several greens (the
    // foliage picture on them), on a short trunk with two limbs.
    const t = new MeshBuilder(), f = new MeshBuilder(true);
    const bark = hexShade(0x5e4632, rng.range(0.85, 1.15));
    const g = LEAF[v];
    const th = rng.range(0.3, 0.4);
    t.cyl(0, 0, 0, th + 0.12, 0.05, 0.032, 6, bark, false, 0.65, 1);
    for (const a of [rng.range(0, TAU), rng.range(0, TAU)]) {
      t.cyl(Math.cos(a) * 0.05, Math.sin(a) * 0.05, th, th + 0.18, 0.022, 0.012, 4, bark, false, 0.8, 1);
    }
    // A hidden core, then a dome of smaller clumps round it: reads as
    // foliage, not as one ball.
    leafy(f, R.leaves, 0, th + 0.3, 0, 0.2, 0.15, 0.2, hexShade(g, 0.7), 6, 3, jit);
    // Six to eight clumps (the near shape reaches 64 m now: treebatch.js NO_POP_R).
    const n = 6 + (v % 3);
    const rad = rng.range(0.19, 0.24);
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996 + v;
      const up = (i + 0.5) / n;
      const ring = Math.sqrt(1 - up * up * 0.75);
      const r = rng.range(0.1, 0.135) * (1.1 - up * 0.3);
      leafy(f, R.leaves, Math.cos(a) * rad * ring, th + 0.22 + up * 0.24, Math.sin(a) * rad * ring, r, r * 0.8, r, hexShade(LEAF[(v + i) % LEAF.length], rng.range(0.9, 1.12) * (0.9 + up * 0.18)), 6, 4, jit);
    }
    roundCanopy(f, 0, 0, th + 0.34, 0, 0.7);
    T.canopies.push(t);
    T.foliage.push(f);
  }
  for (let v = 0; v < 4; v++) {
    // Palm: a ringed, slightly leaning trunk (plain mesh) and a crown
    // of leafy fronds (detail mesh, the leaflet picture, see-through).
    const t = new MeshBuilder();
    const lean = rng.range(0.03, 0.1), la = rng.range(0, TAU);
    const lx = Math.cos(la) * lean, lz = Math.sin(la) * lean;
    const SEG = 6, H = 0.95;
    const trunk = v % 2 ? 0x9a8a74 : 0x8c7a62;
    for (let i = 0; i < SEG; i++) {
      const k0 = i / SEG, k1 = (i + 1) / SEG;
      const ox = lx * k1 * k1, oz = lz * k1 * k1;
      const r0 = (i === 0 ? 0.04 : 0.027 - k0 * 0.008), r1 = 0.027 - k1 * 0.008;
      t.cyl(ox, oz, k0 * H, k1 * H + 0.004, r0, r1, 6, hexShade(trunk, i % 2 ? 0.88 : 1.06), false, 0.82, 1);
    }
    // Crown shaft and boot.
    t.cyl(lx, lz, H - 0.01, H + 0.035, 0.021, 0.026, 6, 0x6a7a4a, false, 0.85, 1);
    t.blob(lx, H + 0.03, lz, 0.034, 0.03, 0.034, 0x4a5a30, 5, 3, 0.7, 1);
    for (let i = 0; i < 3; i++) {
      const a = rng.range(0, TAU);
      t.blob(lx + Math.cos(a) * 0.025, H + 0.012, lz + Math.sin(a) * 0.025, 0.012, 0.012, 0.012, 0x6a5228, 4, 2, 0.8, 1);
    }
    T.palmTrunks.push(t);
    const c = new MeshBuilder(true);
    const nF = 11 + (v % 2) * 2;
    for (let i = 0; i < nF; i++) {
      const a = (i / nF) * TAU + rng.range(-0.18, 0.18);
      const tier = i % 3;
      const elev = [0.75, 0.3, -0.15][tier] + rng.range(-0.12, 0.12);
      const len = rng.range(0.3, 0.4) * (tier === 0 ? 0.85 : 1);
      const col = hexShade(0xe8f0d8, rng.range(0.82, 1.05));
      frond(c, R.frond, lx, H + 0.035, lz, a, elev, len, rng.range(1.4, 2.4), col, 3);
    }
    // A couple of old fronds hanging down, browned.
    for (let i = 0; i < 2; i++) {
      frond(c, R.frond, lx, H, lz, rng.range(0, TAU), -1.0, rng.range(0.18, 0.24), 0.6, 0xd8b070);
    }
    T.palmCrowns.push(c);
  }
  return T;
}

// Lighter trees for the lot dressing (there are many more of them than
// street trees): a canopy of four clumps, a palm crown of seven fronds
// and a trunk in three pieces. About a third of the street tree's
// triangles, the same pictures and colors.
function makeLotTemplates(rng, R) {
  const T = { canopies: [], foliage: [], palmTrunks: [], palmCrowns: [] };
  const jit = () => rng.next() - 0.5;
  for (let v = 0; v < 4; v++) {
    const t = new MeshBuilder(), f = new MeshBuilder(true);
    const bark = hexShade(0x5e4632, rng.range(0.85, 1.15));
    const g = LEAF[(v * 2) % LEAF.length];
    const th = rng.range(0.3, 0.4);
    t.cyl(0, 0, 0, th + 0.12, 0.05, 0.032, 5, bark, false, 0.65, 1);
    leafy(f, R.leaves, 0, th + 0.36, 0, 0.22, 0.22, 0.22, hexShade(g, 0.95), 6, 4, jit);
    for (let i = 0; i < 3; i++) {
      const a = i * 2.09 + v;
      const r = rng.range(0.13, 0.16);
      leafy(f, R.leaves, Math.cos(a) * 0.14, th + 0.3 + (i % 2) * 0.15, Math.sin(a) * 0.14, r, r * 0.95, r, hexShade(LEAF[(v + i * 3) % LEAF.length], rng.range(0.95, 1.15)), 5, 3, jit);
    }
    roundCanopy(f, 0, 0, th + 0.36, 0, 0.75);
    T.canopies.push(t);
    T.foliage.push(f);
  }
  for (let v = 0; v < 3; v++) {
    const t = new MeshBuilder();
    const lean = rng.range(0.03, 0.1), la = rng.range(0, TAU);
    const lx = Math.cos(la) * lean, lz = Math.sin(la) * lean;
    const SEG = 3, H = 0.95;
    const trunk = v % 2 ? 0x9a8a74 : 0x8c7a62;
    for (let i = 0; i < SEG; i++) {
      const k0 = i / SEG, k1 = (i + 1) / SEG;
      t.cyl(lx * k1 * k1, lz * k1 * k1, k0 * H, k1 * H + 0.004, i === 0 ? 0.038 : 0.027 - k0 * 0.008, 0.027 - k1 * 0.008, 5, hexShade(trunk, i % 2 ? 0.88 : 1.06), false, 0.82, 1);
    }
    t.blob(lx, H + 0.03, lz, 0.034, 0.03, 0.034, 0x4a5a30, 4, 2, 0.7, 1);
    T.palmTrunks.push(t);
    const c = new MeshBuilder(true);
    const nF = 7;
    for (let i = 0; i < nF; i++) {
      const a = (i / nF) * TAU + rng.range(-0.2, 0.2);
      const elev = [0.6, 0.15][i % 2] + rng.range(-0.12, 0.12);
      frond(c, R.frond, lx, H + 0.035, lz, a, elev, rng.range(0.32, 0.4), rng.range(1.4, 2.2), hexShade(0xe8f0d8, rng.range(0.82, 1.05)), 3);
    }
    T.palmCrowns.push(c);
  }
  return T;
}
const lotTemplateCache = new WeakMap();

// ---- Miami trees as instances (render/treebatch.js) ----
// With C.treeSink a Miami tree or palm is not stamped into the tile
// builders: the sink gets (species, x, y, z, rot, sx, sy, sz, shade) and
// the tree batch draws it, near in full and far as a low shape. Species:
// the street canopies, street palms, lot canopies, lot palms.
export const SP_TREE = 0, SP_PALM = 6, SP_LOT_TREE = 10, SP_LOT_PALM = 14, SP_COUNT = 17;
// Crown color over the trunk's, by kind (the builders' per-call tints).
const LEAF_TINT = [0.96, 1, 0.92], FROND_TINT = [1, 1.02, 0.95];
// The frond picture's mean color (linear), when the atlas cannot be read.
const FROND_AVG = [0.16, 0.3, 0.07];
function lotTemplates(city, R) {
  let MT = lotTemplateCache.get(city);
  if (!MT) lotTemplateCache.set(city, (MT = makeLotTemplates(createRng(city.seed + 7373), R)));
  return MT;
}
// Trunk and crown in one shape: the trunk takes the atlas's white cell
// (no picture), the crown keeps its picture and gets its tint.
function joinTree(trunk, crown, tint, white) {
  const B = new MeshBuilder(true);
  B.add(trunk, 0, 0, 0);
  whiteUv(B, 0, white);
  B.add(crown, 0, 0, 0, 0, 1, 1, 1, tint[0], tint[1], tint[2]);
  return B;
}
function whiteUv(B, n0, white) {
  const wu = white ? (white.u0 + white.u1) / 2 : 0, wv = white ? (white.v0 + white.v1) / 2 : 0;
  for (let v = n0; v < B.count; v++) { B.U[v * 2] = wu; B.U[v * 2 + 1] = wv; }
}
// Bounds of a template: center and half sizes, and its mean color.
function boundsOf(B) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, r = 0, g = 0, b = 0;
  for (let v = 0; v < B.count; v++) {
    const o = v * 3, x = B.P[o], y = B.P[o + 1], z = B.P[o + 2];
    x0 = Math.min(x0, x); x1 = Math.max(x1, x);
    y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    r += B.C[o]; g += B.C[o + 1]; b += B.C[o + 2];
  }
  const n = Math.max(1, B.count);
  return { c: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], r: [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], y0, col: [r / n, g / n, b / n] };
}
// A linear color (times k) as the sRGB hex the builders take.
const _hc = new THREE.Color();
const hexOf = (c, k = 1) => _hc.setRGB(c[0] * k, c[1] * k, c[2] * k, THREE.LinearSRGBColorSpace).getHex(THREE.SRGBColorSpace);
// A leaning post of four sides from (x0, y0, z0) to (x1, y1, z1).
function post(B, x0, y0, z0, x1, y1, z1, r0, r1, color) {
  B.ensure(10, 24);
  _hc.setHex(color, THREE.SRGBColorSpace);
  const n0 = B.count;
  for (let i = 0; i <= 4; i++) {
    const a = (i / 4) * TAU + 0.6, ca = Math.cos(a), sa = Math.sin(a);
    B._vert(n0 + i * 2, x0 + ca * r0, y0, z0 + sa * r0, _hc.r * 0.8, _hc.g * 0.8, _hc.b * 0.8, ca, 0, sa);
    B._vert(n0 + i * 2 + 1, x1 + ca * r1, y1, z1 + sa * r1, _hc.r, _hc.g, _hc.b, ca, 0, sa);
  }
  let k = B.ni;
  for (let i = 0; i < 4; i++) {
    const a = n0 + i * 2;
    B.I[k] = a; B.I[k + 1] = a + 1; B.I[k + 2] = a + 3; B.I[k + 3] = a; B.I[k + 4] = a + 3; B.I[k + 5] = a + 2;
    k += 6;
  }
  B.ni = k;
  B.count += 10;
}
// The far shape of a canopy tree: a four-sided trunk and two leafy balls
// in the crown's bounds and mean color (64 triangles, against 150 to 470
// near).
function farCanopy(trunk, crown, tint, R, rng, distant = false) {
  const B = new MeshBuilder(true);
  const t = boundsOf(trunk), c = boundsOf(crown);
  post(B, 0, 0, 0, 0, c.c[1], 0, Math.max(0.03, t.r[0] * 0.7), Math.max(0.014, t.r[0] * 0.4), hexOf(t.col, 1.15));
  whiteUv(B, 0, R.white);
  const col = hexOf([c.col[0] * tint[0], c.col[1] * tint[1], c.col[2] * tint[2]], 1.12);
  const jit = () => rng.next() - 0.5;
  const n0 = B.count;
  if (distant) {
    leafy(B, R.leaves, c.c[0], c.c[1], c.c[2], c.r[0] * 0.95, c.r[1] * 0.9, c.r[2] * 0.95, col, 5, 3, jit);
    roundCanopy(B, n0, c.c[0], c.c[1], c.c[2], 0.8);
    return B;
  }
  leafy(B, R.leaves, c.c[0] - c.r[0] * 0.08, c.c[1] - c.r[1] * 0.05, c.c[2] + c.r[2] * 0.06, c.r[0] * 0.86, c.r[1] * 0.92, c.r[2] * 0.86, col, 6, 4, jit);
  leafy(B, R.leaves, c.c[0] + c.r[0] * 0.3, c.c[1] + c.r[1] * 0.25, c.c[2] - c.r[2] * 0.25, c.r[0] * 0.6, c.r[1] * 0.62, c.r[2] * 0.6, hexShade(col, 1.06), 5, 3, jit);
  roundCanopy(B, n0, c.c[0], c.c[1], c.c[2], 0.8);
  return B;
}
// The far shape of a palm: a leaning four-sided trunk and a crown of
// eight wide two-piece fronds (72 triangles, against 160 to 420 near).
function farPalm(trunk, crown, R, rng, distant = false, frondAvg = null) {
  const B = new MeshBuilder(true);
  const c = boundsOf(crown), t = boundsOf(trunk);
  // The crown's foot is the trunk top (the first frond starts there).
  const H = 0.95, lx = crown.P[0], lz = crown.P[2];
  const col = hexOf(t.col, 1.1);
  post(B, 0, 0, 0, lx, H + 0.03, lz, 0.034, 0.02, col);
  whiteUv(B, 0, R.white);
  // Solid fronds (the white cell, the leaflet picture's mean color in
  // the vertices): far off, the cut-out leaflets thin away to nothing
  // under the alpha test, a solid strip keeps the crown's mass.
  const fa = frondAvg || FROND_AVG;
  const fc = hexOf([c.col[0] * FROND_TINT[0] * fa[0], c.col[1] * FROND_TINT[1] * fa[1], c.col[2] * FROND_TINT[2] * fa[2]], 1.05);
  const reach = Math.max(c.r[0], c.r[2]);
  const n = distant ? 6 : 8;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rng.range(-0.2, 0.2);
    if (distant) frond(B, R.white, lx, H + 0.03, lz, a, i % 2 ? -0.15 : 0.2, reach, 0.9, fc, 1, 0.9);
    else frond(B, R.white, lx, H + 0.03, lz, a, [0.65, 0.2, -0.1][i % 3], reach * 1.05, 1.8, fc, 2, 0.8);
  }
  return B;
}
const speciesCache = new WeakMap();
// The mean color (linear rgb, weighted by its alpha) of the atlas rect r
// of a canvas texture; null without a readable canvas (node tests).
export function rectColor(texture, r) {
  try {
    const img = texture && texture.image;
    if (!img || !img.getContext || !r) return null;
    const x0 = Math.floor(r.u0 * img.width), x1 = Math.ceil(r.u1 * img.width);
    const y0 = Math.floor((1 - r.v1) * img.height), y1 = Math.ceil((1 - r.v0) * img.height);
    const d = img.getContext('2d').getImageData(x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0)).data;
    let cr = 0, cg = 0, cb = 0, a = 0;
    for (let i = 0; i < d.length; i += 4) {
      const w = d[i + 3] / 255;
      cr += d[i] * w; cg += d[i + 1] * w; cb += d[i + 2] * w; a += w;
    }
    if (a < 1) return null;
    _hc.setRGB(cr / a / 255, cg / a / 255, cb / a / 255, THREE.SRGBColorSpace);
    return [_hc.r, _hc.g, _hc.b];
  } catch {
    return null;
  }
}
// Every tree species of a Miami city: { near, far, distant } builders
// (position, normal, color, uv), species ids as SP_*. R: the detail atlas
// rects. distant: 28 or 32 triangles (one leafy ball, or six one-piece
// fronds).
// frondAvg: the frond picture's mean color, linear rgb (frondColor).
export function treeSpecies(city, R, frondAvg = null) {
  let S = speciesCache.get(city);
  if (S) return S;
  const MT = miamiTemplates(city, R), LT = lotTemplates(city, R);
  const rng = createRng(city.seed + 5151);
  S = [];
  const W = R.white;
  const canopy = (t, f) => ({ near: joinTree(t, f, LEAF_TINT, W), far: farCanopy(t, f, LEAF_TINT, R, rng), distant: farCanopy(t, f, LEAF_TINT, R, rng, true) });
  const palm = (t, c) => ({ near: joinTree(t, c, FROND_TINT, W), far: farPalm(t, c, R, rng, false, frondAvg), distant: farPalm(t, c, R, rng, true, frondAvg) });
  for (let i = 0; i < 6; i++) S.push(canopy(MT.canopies[i], MT.foliage[i]));
  for (let i = 0; i < 4; i++) S.push(palm(MT.palmTrunks[i], MT.palmCrowns[i]));
  for (let i = 0; i < 4; i++) S.push(canopy(LT.canopies[i], LT.foliage[i]));
  for (let i = 0; i < 3; i++) S.push(palm(LT.palmTrunks[i], LT.palmCrowns[i]));
  speciesCache.set(city, S);
  return S;
}

// The Miami avenue and seawall palms: world/propsolid.js (their trunks are
// solid there). Kept for the callers' argument order.
const templateCache = new WeakMap();
function miamiPalmSpots(city) {
  return palmSpots(city);
}

// Upright picture centered at (x, z), facing direction `rot`.
// r: an atlas rect; a picture the atlas left out (render/textures.js
// createAtlas: out of room) is no sign at all, never a throw.
function sign(D, x, z, rot, w, y0, y1, r, color = 0xffffff, sh = 1) {
  if (!r) return;
  const dx = Math.sin(rot) * w * 0.5, dz = -Math.cos(rot) * w * 0.5;
  D.wall(x - dx, z - dz, x + dx, z + dz, y0, y1, color, r.u0, r.v0, r.u1, r.v1, sh);
}

// A street kit lamp (world/sbkit.js): its post in the plain layer, its
// globe or lantern in the glow layer (lit at night), on the post's top
// (deco, mall, acorn) or at the end of the arm (cobra).
function kitLamp(C, T, p, gy) {
  const { x, z } = p, rot = p.rot || 0, P = C.plain.at(x, z), G = C.glow ? C.glow.at(x, z) : null;
  switch (p.style) {
    case 'deco':
      P.add(T.lampDeco, x, gy, z, rot);
      if (G) G.blob(x, gy + 4.72, z, 0.25, 0.25, 0.25, 0xfff4d8, 6, 3, 1, 1);
      break;
    case 'mall':
      P.add(T.lampMall, x, gy, z, rot);
      if (G) G.cyl(x, z, gy + 3.75, gy + 4.42, 0.19, 0.19, 6, 0xfff0cc);
      break;
    case 'acorn':
      P.add(T.lampAcorn, x, gy, z, rot);
      if (G) G.blob(x, gy + 4.12, z, 0.17, 0.3, 0.17, 0xffe8c0, 6, 3, 1, 1);
      break;
    default: {
      P.add(T.lampCobra, x, gy, z, rot);
      const ca = Math.cos(rot), sa = Math.sin(rot);
      if (G) G.obox(x + ca * 1.7, z + sa * 1.7, 0.36, 0.16, gy + 6.6, gy + 6.66, rot, 0xfff2c4);
    }
  }
}

// The street templates are built once per city. Their random numbers
// come first from the props stream; later calls skip the same count so
// the rest of the stream (park flower beds) is unchanged.
const baseCache = new WeakMap();
function baseTemplates(city) {
  let base = baseCache.get(city);
  if (base) {
    const rng = createRng(city.seed + 4242);
    for (let i = 0; i < base.n; i++) rng.next();
    return { T: base.T, rng };
  }
  const src = createRng(city.seed + 4242);
  let n = 0;
  const next = () => { n++; return src.next(); };
  const rng = {
    next,
    range: (a, b) => a + (b - a) * next(),
    int: (a, b) => Math.floor(a + (b - a + 1) * next()),
    chance: (p) => next() < p,
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    sign: () => (next() < 0.5 ? -1 : 1),
  };
  const T = makeTemplates(rng);
  baseCache.set(city, { T, n });
  return { T, rng };
}
function miamiTemplates(city, R) {
  let MT = templateCache.get(city);
  if (!MT) templateCache.set(city, (MT = makeMiamiTemplates(createRng(city.seed + 9191), R)));
  return MT;
}
const hash2 = (x, z) => {
  const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

// Stamps for the lot dressing (lotmesh.js): the same trees, palms, lamps
// and street furniture as the streets, into the builders of C (plain,
// detail, trees, treesDetail, ao, glow). v (0..1) picks a variant.
export function lotStamps(C) {
  const { city } = C;
  const { T } = baseTemplates(city);
  let MT = null;
  if (city.map === 'miami' && C.R && C.R.frond) MT = lotTemplates(city, C.R);
  const trees = C.trees || C.plain, treesDetail = C.treesDetail || C.detail;
  return {
    tree(x, z, y, h, v) {
      const k = v;
      const s = 0.95 + hash2(x + 3, z) * 0.25;
      if (MT) {
        const w = h * (0.95 + hash2(x, z + 1) * 0.25);
        const i = (k * MT.canopies.length) | 0;
        if (C.treeSink) C.treeSink(SP_LOT_TREE + i, x, y - 0.04, z, k * TAU * 7, w, h, w, s);
        else {
          trees.at(x, z).add(MT.canopies[i], x, y - 0.04, z, k * TAU * 7, w, h, w, s, s, s);
          treesDetail.at(x, z).add(MT.foliage[i], x, y - 0.04, z, k * TAU * 7, w, h, w, s * 0.96, s, s * 0.92);
        }
      } else {
        trees.at(x, z).add(T.trees[(k * T.trees.length) | 0], x, y - 0.04, z, k * TAU * 7, h, h, h, s, s, s);
      }
      C.ao.at(x, z).aoDisc(x, z, h * 0.36, y + 0.044, 0.55, 6);
    },
    palm(x, z, y, h, v) {
      const s = 0.85 + hash2(x + 3, z) * 0.3;
      if (MT) {
        const i = (v * MT.palmTrunks.length) | 0, w = h * (0.9 + hash2(z, x) * 0.2);
        if (C.treeSink) C.treeSink(SP_LOT_PALM + i, x, y - 0.04, z, v * TAU * 7, w, h, w, s);
        else {
          trees.at(x, z).add(MT.palmTrunks[i], x, y - 0.04, z, v * TAU * 7, h, h, h, s, s, s);
          treesDetail.at(x, z).add(MT.palmCrowns[i], x, y - 0.04, z, v * TAU * 7, w, h, w, s, s * 1.02, s * 0.95);
        }
      } else {
        trees.at(x, z).add(T.palms[(v * 3) | 0], x, y - 0.04, z, v * TAU * 7, h * 1.15, h, h * 1.15, s, s, s);
      }
      C.ao.at(x, z).aoDisc(x, z, h * 0.3, y + 0.044, 0.66, 6);
    },
    // A light pole of a lot: a four-sided pole and one box head on a short
    // arm (about 22 triangles; the street lamp has 60, and a parking lot
    // has many more of them).
    lamp(x, z, y, rot, h = 7) {
      const P = trees.at(x, z), ca = Math.cos(rot), sa = Math.sin(rot);
      P.cyl(x, z, y - 0.02, y + h - 0.1, 0.09, 0.06, 4, 0x4a4e52);
      P.obox(x + ca * 0.85, z + sa * 0.85, 0.95, 0.05, y + h - 0.16, y + h - 0.08, rot, 0x4a4e52);
      P.obox(x + ca * 1.74, z + sa * 1.74, 0.34, 0.16, y + h - 0.28, y + h - 0.1, rot, 0x3a3e42, 0x3a3e42);
      // A small lit head (night): the glow layer.
      if (C.glow) C.glow.at(x, z).box(x + Math.cos(rot) * 1.74 - 0.25, z + Math.sin(rot) * 1.74 - 0.25, x + Math.cos(rot) * 1.74 + 0.25, z + Math.sin(rot) * 1.74 + 0.25, y + (6.6 * h) / 7, y + (6.66 * h) / 7, 0xfff2c4);
    },
    bench(x, z, y, rot) {
      C.plain.at(x, z).add(T.bench, x, y, z, rot);
      C.ao.at(x, z).aoDisc(x, z, 1.0, y + 0.044, 0.7, 6);
    },
    bin(x, z, y, rot, v) {
      C.plain.at(x, z).add(T.bin, x, y, z, rot, 1, 1, 1, v < 0.5 ? 1 : 1.6, v < 0.5 ? 1 : 1.2, 1);
    },
    // A plain post (the street bollard has twice the triangles; lots
    // have many more of them).
    bollard(x, z, y) {
      C.plain.at(x, z).cyl(x, z, y, y + 0.9, 0.11, 0.1, 5, 0x2a2c30, true, 0.7, 1, 0x4a4c50);
    },
    planter(x, z, y, rot, v) {
      const fl = v < 0.35;
      C.plain.at(x, z).add(T.planter, x, y, z, rot, 1, 1, 1, fl ? 1.5 : 1, fl ? 0.9 : 1, fl ? 1.3 : 1);
      C.ao.at(x, z).aoDisc(x, z, 1.15, y + 0.044, 0.68, 6);
    },
    // A bike rack (the street one: hoops on a rail), along `rot`.
    rack(x, z, y, rot) {
      C.plain.at(x, z).add(T.rack, x, y, z, rot - Math.PI / 2);
    },
    umbrella(x, z, y, v) {
      const col = UMBRELLA[(v * UMBRELLA.length) | 0];
      const P = C.plain.at(x, z);
      P.cyl(x, z, y, y + 2.25, 0.03, 0.03, 4, 0xe8e4dc);
      P.cyl(x, z, y + 1.9, y + 2.35, 1.45, 0.04, 8, col, false, 0.8, 1.1);
      C.ao.at(x, z).aoDisc(x, z, 1.7, y + 0.044, 0.66, 8);
    },
  };
}

// ---- Region edges (docs/PLAN_V2.md 3.4) ----
// A road cut by a region's sea edge ends in a striped barrier across the
// lanes (the collision posts are world/collision.js fillRoadEndCollision) and
// a round turning pad just inside it. `re`: a city.roadEnds entry. P is the
// plain builder of the tile that holds the end.
const END_STRIPE = [0xd8762c, 0xf2efe6];
function drawRoadEnd(P, re) {
  const b = re.barrier, h = b.heading;
  // The turning pad: a worn patch with a pale rim.
  const pd = re.pad;
  P.cyl(pd.x, pd.z, 0, 0.026, pd.r, pd.r, 20, 0xc9c5b8, true);
  P.cyl(pd.x, pd.z, 0, 0.034, pd.r - 0.35, pd.r - 0.35, 20, 0x45484d, true);
  drawBarrier(P, b.x, b.z, h, b.w);
}

// A low concrete base across the road, striped rails above it, a post at
// each end: the barrier of a road end, and of a dead end inside a region
// (world/deadends.js, 0.13.2).
function drawBarrier(P, bx, bz, h, w) {
  const px = -Math.sin(h), pz = Math.cos(h);
  P.obox(bx, bz, DEAD_END_BASE, w / 2, 0, 0.5, h, 0xb8b4ac, 0xc8c4bc, 0.6, 0.95);
  const n = Math.max(2, Math.round(w / 1.5)), seg = w / n;
  for (let k = 0; k < n; k++) {
    const t = -w / 2 + seg * (k + 0.5);
    P.obox(bx + px * t, bz + pz * t, 0.14, seg / 2, 0.5, 0.98, h, END_STRIPE[k & 1], END_STRIPE[k & 1]);
  }
  for (const t of [-w / 2, w / 2]) {
    const x = bx + px * t, z = bz + pz * t;
    P.cyl(x, z, 0, 1.7, 0.1, 0.1, 5, 0xe8e4dc, true);
    P.cyl(x, z, 1.25, 1.7, 0.12, 0.12, 5, 0xd8762c, true);
  }
}

// The color of the sign for the region a pad leads to.
const PAD_COLOR = { 'miami-downtown': 0x1f6f78, 'miami-beach': 0xe39b25, 'miami-north': 0xc8402e, 'miami-west': 0x2d8a5f, 'miami-south': 0x3a7bd5 };
// A travel pad (city.travelPads entry): the turning pad painted in the
// destination's color with arrows pointing out of the region, and a
// sign on the curb facing the traffic. The words ("To Miami Beach") are in
// render/markers.js createTravelMarkers.
function drawTravelPad(P, pad) {
  const col = PAD_COLOR[pad.to] || 0x1f6f78;
  const h = pad.heading, ux = Math.cos(h), uz = Math.sin(h), px = -uz, pz = ux;
  const r = pad.r;
  P.cyl(pad.x, pad.z, 0, 0.04, r, r, 24, 0xf2efe6, true);
  P.cyl(pad.x, pad.z, 0, 0.05, r - 0.4, r - 0.4, 24, col, true);
  // Two arrows pointing out (toward the region edge).
  for (const k of [-0.32, 0.34]) {
    const cx = pad.x + ux * r * k, cz = pad.z + uz * r * k;
    const tip = [cx + ux * r * 0.34, cz + uz * r * 0.34];
    const l = [cx - ux * r * 0.1 + px * r * 0.34, cz - uz * r * 0.1 + pz * r * 0.34];
    const rr = [cx - ux * r * 0.1 - px * r * 0.34, cz - uz * r * 0.1 - pz * r * 0.34];
    P.tri(tip[0], 0.056, tip[1], rr[0], 0.056, rr[1], l[0], 0.056, l[1], 0xf2efe6, 0, 1, 0);
  }
  // The sign: two posts and a board on the right-hand curb, face to the
  // approaching traffic, in the destination's color with a white band.
  const half = r + 1.6;
  const sx = pad.x - ux * 6 + px * half, sz = pad.z - uz * 6 + pz * half;
  for (const t of [-1.0, 1.0]) P.cyl(sx + px * t, sz + pz * t, 0, 2.6, 0.06, 0.06, 4, 0x4a4c50);
  P.obox(sx, sz, 0.05, 1.4, 1.5, 2.9, h, col, 0xf2efe6, 0.9, 1);
  P.obox(sx - ux * 0.06, sz - uz * 0.06, 0.02, 1.25, 2.15, 2.4, h, 0xf2efe6, 0xf2efe6);
}

// own(x, z): emit geometry only for items it accepts (a streamed tile of
// the real map; null: everything). side: also add the collision circles
// (the real map does that once, for the whole map, with no geometry).
// lists: the items of one streamed tile ({ props, furniture, signals,
// palms }); null: the whole city.
export function addProps(C, own = null, side = true, lists = null) {
  const { city } = C;
  const mine = (x, z) => !own || own(x, z);
  const { T, rng } = baseTemplates(city);
  const R = C.R;
  const miami = city.map === 'miami' && R && R.frond;
  const MT = miami ? miamiTemplates(city, R) : null;
  const L = city.landmarks || { cranes: [], billboards: [], runwayLights: [] };
  const hash = (x, z) => {
    const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
    return v - Math.floor(v);
  };
  // A Miami street tree that is a palm: most of them in the palm
  // neighborhoods and by the water, a few elsewhere.
  const streetPalm = (x, z) => {
    const k = hash(z + 7, x);
    const shore = city.mainShore ? city.mainShore(x, z) : 999;
    if (shore < 90) return k < 0.8;
    return k < (PALM_PLACES.has(city.placeOf(x, z)) ? 0.7 : 0.18);
  };
  // Keep trees off the landmarks.
  const blocked = (x, z) => {
    for (const c of L.cranes) if (Math.abs(x - c.x) < 11 && z > c.z - 18 && z < c.z + 42) return true;
    if (L.lighthouse && Math.hypot(x - L.lighthouse.x, z - L.lighthouse.z) < 8) return true;
    return false;
  };

  function tree(x, z, h, q, autumn) {
    const P = C.plain.at(x, z, q);
    const k = hash(x, z);
    if (MT) {
      const v = 0.86 + hash(x + 3, z) * 0.3;
      const gy = C.groundY(x, z);
      const w = h * (1.15 + hash(x, z + 1) * 0.3);
      const i = (k * MT.canopies.length) | 0;
      if (C.treeSink) C.treeSink(SP_TREE + i, x, gy - 0.04, z, k * TAU, w, h, w, v);
      else {
        (C.trees || C.plain).at(x, z, q).add(MT.canopies[i], x, gy - 0.04, z, k * TAU, w, h, w, v, v, v);
        (C.treesDetail || C.detail).at(x, z, q).add(MT.foliage[i], x, gy - 0.04, z, k * TAU, w, h, w, v * 0.96, v, v * 0.92);
      }
      C.ao.at(x, z).aoDisc(x, z, w * 0.32, gy + 0.012, 0.5, 8);
      return;
    }
    const conifer = hash(z, x) < 0.14;
    const t = conifer ? T.conifers[(k * 2) | 0] : T.trees[(k * T.trees.length) | 0];
    const v = 0.82 + hash(x + 3, z) * 0.36;
    const warm = autumn && hash(x, z + 9) < 0.12 ? 1.5 : 1;
    const gy = C.groundY(x, z);
    P.add(t, x, gy - 0.04, z, k * TAU, h, h * (0.9 + hash(x, z + 1) * 0.2), h, v * warm, v * (warm > 1 ? 1.05 : 1), v * (warm > 1 ? 0.55 : 1));
    C.ao.at(x, z).aoDisc(x, z, h * (conifer ? 0.2 : 0.3), gy + 0.012, 0.6, 6);
  }
  function palm(x, z, h, q) {
    const k = hash(x, z);
    const v = 0.85 + hash(x + 3, z) * 0.3;
    const gy = C.groundY(x, z);
    if (MT) {
      const i = (k * MT.palmTrunks.length) | 0, s = h * (0.9 + hash(z, x) * 0.2);
      if (C.treeSink) C.treeSink(SP_PALM + i, x, gy - 0.04, z, k * TAU, s, h, s, v);
      else {
        (C.trees || C.plain).at(x, z, q).add(MT.palmTrunks[i], x, gy - 0.04, z, k * TAU, h, h, h, v, v, v);
        (C.treesDetail || C.detail).at(x, z, q).add(MT.palmCrowns[i], x, gy - 0.04, z, k * TAU, s, h, s, v, v * 1.02, v * 0.95);
      }
      C.ao.at(x, z).aoDisc(x, z, h * 0.3, gy + 0.012, 0.66, 8);
      return;
    }
    C.plain.at(x, z, q).add(T.palms[(k * 3) | 0], x, gy - 0.04, z, k * TAU, h * 1.15, h, h * 1.15, v, v, v);
    C.ao.at(x, z).aoDisc(x, z, h * 0.22, gy + 0.012, 0.72, 6);
  }

  // A prop a car sheared off is left out of a tile built (or rebuilt)
  // while it lies broken (world/collision.js isBroken, through the city).
  const gone = typeof city.propBroken === 'function' ? city.propBroken : null;

  // ---- the original scattered trees, palms and lamps ----
  const lamps = [];
  for (const p of lists ? lists.props : city.props) {
    if (p.type === 'lamp') {
      lamps.push(p);
      if (mine(p.x, p.z) && !(gone && gone(p.x, p.z))) {
        const gy = C.groundY(p.x, p.z) - 0.02;
        if (p.style) kitLamp(C, T, p, gy);
        else C.plain.at(p.x, p.z).add(T.lamp, p.x, gy, p.z, p.rot || 0, 1, (p.h || 7) / 7, 1);
      }
      continue;
    }
    if (blocked(p.x, p.z)) continue;
    if (p.type === 'tree') {
      if (mine(p.x, p.z)) tree(p.x, p.z, p.h, 0, true);
    } else if (p.type === 'palm') {
      if (mine(p.x, p.z)) palm(p.x, p.z, p.h, 0);
    }
  }

  // ---- Miami: palms down the avenues and along the seawalls ----
  if (MT) {
    const spots = lists ? lists.palms : miamiPalmSpots(city);
    for (let i = 0; i < spots.length; i += 3) {
      const x = spots[i], z = spots[i + 1], h = spots[i + 2];
      if (mine(x, z)) palm(x, z, h, 0);
    }
  }

  // ---- street furniture ----
  for (const f of lists ? lists.furniture : city.furniture || []) {
    const { x, z, rot, q, v } = f;
    if (!mine(x, z)) continue;
    if (gone && f.type !== 'streettree' && f.type !== 'palmtree' && gone(x, z)) continue;
    const P = C.plain.at(x, z, q), D = C.detail.at(x, z, q);
    const y = C.groundY(x, z);
    const ay = y + 0.012;
    switch (f.type) {
      case 'streettree':
        if (MT && streetPalm(x, z)) palm(x, z, 7 + v * 4, 0);
        else tree(x, z, 5 + v * 3, 0, false);
        // Tree pit: a square of bare earth in the sidewalk.
        if (y > 0) C.decal.at(x, z).flatRect(x - 0.7, z - 0.7, x + 0.7, z + 0.7, y + 0.015, 0x6a5a48, C.DR.stain1);
        break;
      case 'palmtree':
        palm(x, z, 6.5 + v * 3, 0);
        break;
      case 'bench':
        P.add(T.bench, x, y, z, rot);
        C.ao.at(x, z).aoDisc(x, z, 1.0, ay, 0.7, 6);
        break;
      case 'bin':
        P.add(T.bin, x, y, z, rot, 1, 1, 1, v < 0.5 ? 1 : 1.6, v < 0.5 ? 1 : 1.2, 1);
        break;
      case 'hydrant':
        P.add(T.hydrant, x, y, z, rot, 1, 1, 1, 1, v < 0.3 ? 2.6 : 1, 1);
        break;
      case 'mailbox':
        P.add(T.mailbox, x, y, z, rot);
        break;
      case 'meter':
        P.add(T.meter, x, y, z, rot);
        break;
      case 'planter': {
        const fl = v < 0.35;
        P.add(T.planter, x, y, z, rot, 1, 1, 1, fl ? 1.5 : 1, fl ? 0.9 : 1, fl ? 1.3 : 1);
        C.ao.at(x, z).aoDisc(x, z, 1.15, ay, 0.68, 6);
        break;
      }
      case 'barrier':
        P.add(T.barrier, x, y, z, rot + Math.PI / 2);
        break;
      case 'shelter':
        P.add(T.shelter, x, y, z, rot);
        C.ao.at(x, z).aoDisc(x, z, 2.2, ay, 0.66, 8);
        // Advert on the end panel and a stop flag on a post.
        sign(D, x + Math.sin(rot) * 1.72, z - Math.cos(rot) * 1.72, rot + Math.PI / 2, 1.2, y + 0.5, y + 2.2, R['poster' + ((v * 4) | 0)]);
        P.box(x - Math.sin(rot) * 2.3 - 0.04, z + Math.cos(rot) * 2.3 - 0.04, x - Math.sin(rot) * 2.3 + 0.04, z + Math.cos(rot) * 2.3 + 0.04, y, y + 2.7, 0x55585c);
        sign(D, x - Math.sin(rot) * 2.3 + Math.cos(rot) * 0.05, z + Math.cos(rot) * 2.3 + Math.sin(rot) * 0.05, rot, 0.5, y + 2.15, y + 2.65, R.busstop);
        break;
      case 'bikes': {
        P.add(T.rack, x, y, z, rot);
        const n = 1 + ((v * 3) | 0);
        for (let i = 0; i < n; i++) {
          const o = -0.85 + i * 0.75 + (v - 0.5) * 0.2;
          const bx = x - Math.sin(rot) * o, bz = z + Math.cos(rot) * o;
          sign(D, bx, bz, rot + Math.PI / 2 + (i - 1) * 0.12, 1.75, y, y + 0.98, R.bike, BIKE[(i + ((v * 17) | 0)) % BIKE.length]);
        }
        break;
      }
      case 'stopsign': {
        P.box(x - 0.035, z - 0.035, x + 0.035, z + 0.035, y, y + 2.65, 0x8a9096);
        const ox = Math.cos(rot) * 0.045, oz = Math.sin(rot) * 0.045;
        sign(D, x + ox, z + oz, rot, 0.76, y + 1.95, y + 2.71, R.stop);
        sign(D, x - ox * 0.6, z - oz * 0.6, rot + Math.PI, 0.7, y + 1.98, y + 2.68, R.white, 0x8a9096);
        break;
      }
      case 'namesign': {
        P.box(x - 0.04, z - 0.04, x + 0.04, z + 0.04, y, y + 3.4, 0x6a7076);
        // The plate for the north-south road runs north-south, and so on.
        sign(D, x + 0.05, z, 0, 1.0, y + 3.1, y + 3.35, R['plate' + f.nx]);
        sign(D, x - 0.05, z, Math.PI, 1.0, y + 3.1, y + 3.35, R['plate' + f.nx]);
        sign(D, x, z + 0.05, Math.PI / 2, 1.0, y + 2.8, y + 3.05, R['plate' + (16 + f.nz)]);
        sign(D, x, z - 0.05, -Math.PI / 2, 1.0, y + 2.8, y + 3.05, R['plate' + (16 + f.nz)]);
        break;
      }
      case 'streetsign': {
        // A real-map corner sign: one plate along each road (f.ra, f.rb
        // its directions), names f.a and f.b from the plate atlas. South
        // Beach: the post, finial and plate tint of its district's sign
        // style (world/sbkit.js SIGN_STYLES).
        const S = SIGN_STYLES[f.style] || SIGN_STYLES.standard;
        P.box(x - 0.045, z - 0.045, x + 0.045, z + 0.045, y, y + 3.4, S.post);
        if (S.band !== S.post) P.box(x - 0.055, z - 0.055, x + 0.055, z + 0.055, y + 2.3, y + 2.55, S.band);
        if (S.finial) {
          P.box(x - 0.07, z - 0.07, x + 0.07, z + 0.07, y + 3.4, y + 3.48, S.band);
          if (f.style === 'deco') P.cyl(x, z, y + 3.48, y + 3.62, 0.07, 0.02, 5, S.band, true);
        }
        const plates = [[f.a, f.ra, y + 3.1], [f.b, f.rb, y + 2.78]];
        for (const [k, r, py] of plates) {
          const fx = -Math.sin(r) * 0.05, fz = Math.cos(r) * 0.05;
          sign(D, x + fx, z + fz, r + Math.PI / 2, 1.05, py, py + 0.26, R['plate' + k], S.tint);
          sign(D, x - fx, z - fz, r - Math.PI / 2, 1.05, py, py + 0.26, R['plate' + k], S.tint);
        }
        break;
      }
      case 'bollard':
        P.add(T.bollard, x, y, z, 0);
        break;
      case 'umbrella': {
        const col = UMBRELLA[(v * UMBRELLA.length) | 0];
        const yy = -0.1;
        P.cyl(x, z, yy, yy + 2.15, 0.03, 0.03, 4, 0xe8e4dc);
        P.cyl(x, z, yy + 1.8, yy + 2.25, 1.45, 0.04, 8, col, false, 0.8, 1.1);
        for (const s of [-1, 1]) {
          const lx = x + Math.cos(rot) * 0.2 - Math.sin(rot) * s * 0.75, lz = z + Math.sin(rot) * 0.2 + Math.cos(rot) * s * 0.75;
          P.obox(lx, lz, 0.95, 0.3, yy + 0.05, yy + 0.32, rot, 0xf4f0e6, s > 0 ? col : 0xf4f0e6, 0.7, 1);
        }
        C.ao.at(x, z).aoDisc(x, z, 1.7, -0.1, 0.66, 8);
        break;
      }
      default:
    }
  }

  // ---- traffic lights: poles here, the lamps as one instanced mesh ----
  const bulbs = [];
  for (const s of lists ? lists.signals : city.signals || []) {
    if (!mine(s.x, s.z)) continue;
    const P = C.plain.at(s.x, s.z);
    const y = C.groundY(s.x, s.z);
    P.cyl(s.x, s.z, y, y + 0.8, 0.16, 0.12, 6, 0x2c3034, false, 0.6, 1);
    P.cyl(s.x, s.z, y + 0.8, y + 5.7, 0.09, 0.07, 5, 0x3a3e42);
    const ax = Math.cos(s.armDir), az = Math.sin(s.armDir);
    P.obox(s.x + ax * s.armLen * 0.5, s.z + az * s.armLen * 0.5, s.armLen * 0.5, 0.05, y + 5.4, y + 5.52, s.armDir, 0x3a3e42);
    const fx = Math.cos(s.face), fz = Math.sin(s.face);
    const heads = [
      [s.x + fx * 0.2, s.z + fz * 0.2, y + 3.05],
      [s.x + ax * s.armLen, s.z + az * s.armLen, y + 4.86],
    ];
    for (const [hx, hz, hy] of heads) {
      P.obox(hx, hz, 0.13, 0.18, hy - 0.52, hy + 0.52, s.face, 0x1c1e20, 0x1c1e20);
      P.obox(hx - fx * 0.02, hz - fz * 0.02, 0.02, 0.27, hy - 0.62, hy + 0.62, s.face, 0xd8b030, 0xd8b030);
      for (let k = 0; k < 3; k++) {
        bulbs.push({ x: hx + fx * 0.14, y: hy + 0.33 - k * 0.33, z: hz + fz * 0.14, face: s.face, node: s.node, horizontal: s.horizontal, lamp: k });
      }
    }
  }

  // The rest is drawn once per call set: a streamed tile that hands its
  // items over in pieces passes extras: false for all but one piece.
  if (lists && lists.extras === false) return { lamps, bulbs, palms: [] };

  // ---- parks: a fountain and benches where the paths cross ----
  for (const b of city.blocks) {
    if (b.district !== 'park') continue;
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    if (!mine(cx, cz)) {
      // Not drawn here: the flower beds' random numbers are still used up,
      // so every park gets the same beds whichever tile draws it.
      for (let i = 0; i < 6; i++) {
        const fx = rng.range(b.x0 + 8, b.x1 - 8), fz = rng.range(b.z0 + 8, b.z1 - 8);
        if (Math.abs(fx - cx) < 6 || Math.abs(fz - cz) < 6) continue;
        rng.pick(FLOWERS);
        rng.range(1, 2);
        rng.range(1, 2);
      }
      continue;
    }
    const P = C.plain.at(cx, cz);
    P.cyl(cx, cz, 0.16, 0.62, 3.3, 3.3, 12, 0xb4b0a6, false, 0.6, 1);
    P.cyl(cx, cz, 0.16, 0.5, 3.0, 3.0, 12, 0x3f8fae, true, 1, 1, 0x4fa6c4);
    P.cyl(cx, cz, 0.5, 0.62, 3.0, 3.3, 12, 0xc4c0b6);
    P.cyl(cx, cz, 0.16, 1.5, 0.45, 0.3, 8, 0xb4b0a6, true, 0.7, 1);
    P.cyl(cx, cz, 1.5, 1.62, 0.9, 1.0, 8, 0xc4c0b6, true);
    C.ao.at(cx, cz).aoDisc(cx, cz, 4.6, 0.172, 0.6, 12);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      const bx = cx + Math.cos(a) * 5.6, bz = cz + Math.sin(a) * 5.6;
      C.plain.at(bx, bz, i % 2).add(T.bench, bx, 0.16, bz, a + Math.PI);
    }
    // Flower beds.
    for (let i = 0; i < 6; i++) {
      const fx = rng.range(b.x0 + 8, b.x1 - 8), fz = rng.range(b.z0 + 8, b.z1 - 8);
      if (Math.abs(fx - cx) < 6 || Math.abs(fz - cz) < 6) continue;
      const col = rng.pick(FLOWERS);
      C.plain.at(fx, fz, 1).blob(fx, 0.2, fz, rng.range(1, 2), 0.3, rng.range(1, 2), col, 6, 3, 0.7, 1.1);
    }
  }

  // ---- region edges: generated road ends and travel pads (PLAN_V2 3.4) ----
  for (const re of city.roadEnds || []) {
    if (mine(re.barrier.x, re.barrier.z) || mine(re.pad.x, re.pad.z)) drawRoadEnd(C.plain.at(re.barrier.x, re.barrier.z), re);
  }
  for (const de of deadEnds(city)) {
    if (mine(de.x, de.z)) drawBarrier(C.plain.at(de.x, de.z), de.x, de.z, de.heading, de.w);
  }
  for (const pad of city.travelPads || []) {
    if (mine(pad.x, pad.z)) drawTravelPad(C.plain.at(pad.x, pad.z), pad);
  }

  // ---- piers: mooring bollards ----
  for (const r of city.piers || []) {
    if (!mine((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2)) continue;
    const alongX = r.x1 - r.x0 > r.z1 - r.z0;
    const len = alongX ? r.x1 - r.x0 : r.z1 - r.z0;
    for (let d = 6; d < len; d += 8) {
      for (const side of [0, 1]) {
        const bx = alongX ? r.x0 + d : side ? r.x1 - 0.45 : r.x0 + 0.45;
        const bz = alongX ? (side ? r.z1 - 0.45 : r.z0 + 0.45) : r.z0 + d;
        C.plain.at(bx, bz).add(T.bollard, bx, 0.1, bz, 0);
      }
    }
  }

  // ---- dock cranes (their legs' collision: world/collision.js fillLandmarkCollision) ----
  for (const c of L.cranes) {
    if (!mine(c.x, c.z)) continue;
    const P = C.plain.at(c.x, c.z);
    const col = c.v < 0.5 ? 0xc8502c : 0xd8a030, dark = hexShade(col, 0.7);
    const H = 27;
    for (const ox of [-7, 7]) {
      for (const oz of [-6, 6]) {
        P.box(c.x + ox - 0.6, c.z + oz - 0.6, c.x + ox + 0.6, c.z + oz + 0.6, -0.3, H, col, col, 0.6, 1);
        C.ao.at(c.x, c.z).aoDisc(c.x + ox, c.z + oz, 2.2, C.groundY(c.x + ox, c.z + oz) + 0.012, 0.6, 6);
      }
      P.box(c.x + ox - 0.4, c.z - 6, c.x + ox + 0.4, c.z + 6, 11.5, 12.5, dark);
      P.box(c.x + ox - 0.5, c.z - 6.6, c.x + ox + 0.5, c.z + 6.6, H - 1.2, H, dark);
    }
    for (const oz of [-6, 6]) P.box(c.x - 7, c.z + oz - 0.4, c.x + 7, c.z + oz + 0.4, H - 1.2, H, dark);
    // Boom out over the water, machinery house, A-frame and cab.
    P.box(c.x - 1.1, c.z - 16, c.x + 1.1, c.z + 40, H, H + 2.2, col, dark, 0.8, 1);
    P.box(c.x - 3.5, c.z - 13, c.x + 3.5, c.z - 5, H + 2.2, H + 6, 0xd8d4c8, 0x9a968c, 0.8, 1);
    P.box(c.x - 0.7, c.z - 0.7, c.x + 0.7, c.z + 0.7, H + 2.2, H + 12, col);
    P.box(c.x - 1.4, c.z + 14, c.x + 1.4, c.z + 17.5, H - 3.2, H, 0xe8e4d8, 0x8a8880, 0.8, 1);
    P.box(c.x - 0.12, c.z + 30, c.x + 0.12, c.z + 30.24, H - 12, H, 0x2a2c30);
    P.box(c.x - 1.3, c.z + 28.9, c.x + 1.3, c.z + 31.3, H - 12.6, H - 12, 0x8a2c22);
    if (side) C.glows.push({ x: c.x, y: H + 12.3, z: c.z, r: 1, g: 0.12, b: 0.08, size: 2.6 });
  }

  // ---- lighthouse ----
  if (L.lighthouse && side) {
    const { x, z } = L.lighthouse;
    C.glows.push({ x, y: 24 + 1.9, z, r: 1, g: 0.92, b: 0.7, size: 7 });
  }
  if (L.lighthouse && mine(L.lighthouse.x, L.lighthouse.z)) {
    const { x, z } = L.lighthouse;
    const P = C.plain.at(x, z);
    P.cyl(x, z, -0.2, 1.2, 4.6, 4.4, 12, 0x9a968c, true, 0.6, 1);
    const bands = 5, H = 24;
    for (let i = 0; i < bands; i++) {
      const k0 = i / bands, k1 = (i + 1) / bands;
      P.cyl(x, z, 1.2 + k0 * (H - 1.2), 1.2 + k1 * (H - 1.2), 3.4 - k0 * 1.3, 3.4 - k1 * 1.3, 12, i % 2 ? 0xc03a2e : 0xf2efe6, false, i === 0 ? 0.7 : 1, 1);
    }
    P.cyl(x, z, H, H + 0.4, 3.0, 3.0, 12, 0x33363a, true);
    P.cyl(x, z, H + 0.4, H + 1.4, 2.9, 2.9, 12, 0x33363a);
    P.cyl(x, z, H + 0.4, H + 3.2, 1.7, 1.7, 10, 0xa8c4d0);
    P.cyl(x, z, H + 3.2, H + 5.4, 2.0, 0.1, 10, 0xc03a2e);
    C.glow.at(x, z).cyl(x, z, H + 0.9, H + 2.8, 0.7, 0.7, 6, 0xfff0c0);
    C.ao.at(x, z).aoDisc(x, z, 7.5, C.groundY(x, z) + 0.012, 0.55, 12);
  }

  // ---- airfield: runway edge lights and the windsock pole ----
  for (const l of L.runwayLights) {
    if (mine(l.x, l.z)) C.glow.at(l.x, l.z).box(l.x - 0.14, l.z - 0.14, l.x + 0.14, l.z + 0.14, 0.02, 0.3, l.color);
    if (side) C.glows.push({ x: l.x, y: 0.4, z: l.z, r: ((l.color >> 16) & 255) / 255, g: ((l.color >> 8) & 255) / 255, b: (l.color & 255) / 255, size: 1.5 });
  }
  if (L.windsock && mine(L.windsock.x, L.windsock.z)) {
    const { x, z } = L.windsock;
    C.plain.at(x, z).cyl(x, z, -0.1, 6.2, 0.09, 0.06, 5, 0xe8e4dc);
  }

  return { lamps, bulbs, palms: MT ? miamiPalmSpots(city) : [] };
}

// ---- Sea walls and bridge rails (docs/PLAN_V3.md 2.2 item 4) ----
// Drawn on exactly the collision lines of world/edgelines.js: a concrete
// cap wall on the shore, a Jersey barrier with a steel rail on bridges,
// causeways, water-side roads and piers. One instanced mesh round the
// camera (the same program as the wreck debris), refilled when the camera
// moves to another 64 m square; new edge cells are traced a few per frame.
export const EDGE_VIEW_R = 260, EDGE_VIEW_MAX = 4000, EDGE_CELLS_PER_FRAME = 10;
const EDGE_COLORS = { seawall: 0xbdb7aa, rail: 0xa9aaa6, steel: 0x8d949b };

// The wall pieces of the edge lines in a rectangle, as flat numbers in
// `out` (x0, z0, x1, z1, kind) with kind 0 sea wall, 1 rail. Only cells
// already traced are read unless `trace` (cells to trace now) allows more;
// returns the number of cells still untraced. Pure (no three.js).
// `sides` (optional): per piece the unit normal toward the road (x, z) and
// the ledge's reach (railInward) for a rail, 0, 0, 0 for a sea wall.
// `city`: for the reach (the drawn deck's edge).
export function edgeLinePieces(layer, x0, z0, x1, z1, out, trace = Infinity, sides = null, city = null) {
  out.length = 0;
  if (sides) sides.length = 0;
  let missing = 0, budget = trace;
  const C = 32;
  for (let cz = Math.floor(z0 / C); cz <= Math.floor(z1 / C); cz++) {
    for (let cx = Math.floor(x0 / C); cx <= Math.floor(x1 / C); cx++) {
      if (!layer.hasCell(cx, cz)) {
        if (budget <= 0) { missing++; continue; }
        budget--;
      }
      const r = layer.rawCell(cx, cz);
      for (let s = 0, t = 0; s < r.segs.length; s += 4, t++) {
        const tag = r.tags[t];
        if (tag !== 'seawall' && tag !== 'rail') continue;
        out.push(r.segs[s], r.segs[s + 1], r.segs[s + 2], r.segs[s + 3], tag === 'rail' ? 1 : 0);
        if (sides) {
          const io = railInward(layer, r, city);
          sides.push(io[t * 3], io[t * 3 + 1], io[t * 3 + 2]);
        }
      }
    }
  }
  return missing;
}

// The road side of each rail segment of a traced cell (0.13.9), and how
// far toward the road the ledge must reach. The rail line runs RAIL_OFF
// outside the road's half width from its center line (world/edgelines.js),
// but the deck is drawn round the lanes, shifted by the edge's `off`
// (render/citymesh.js: half + off on the right, half - off on the left),
// and the barrier (2 WALL_R thick) stood centered on the line: a slot of
// sea 0.25 m wide, up to 0.9 m beside a shifted deck (MacArthur Causeway,
// off -0.65), showed between the deck and the barrier along every bridge.
// The normal toward the higher edge field (the road) and the distance to
// the drawn deck's edge (city.streetAt, the edge's off) are worked out once
// per cell and kept with it: 3 numbers a segment. Pure (no three.js).
const INWARD = new WeakMap();
const AT = { edge: -1, name: '', cross: '', d: 0, side: 1 };
export const LEDGE_IN = WALL_R - 0.05, LEDGE_TOP = 0.12;
// Past the deck's edge onto the deck (the traced line runs a little oblique
// on bends), and the longest reach.
export const LEDGE_OVER = 0.3, LEDGE_MAX = 2.5;
export function railInward(layer, r, city = null) {
  let io = INWARD.get(r);
  if (io) return io;
  io = new Float32Array(r.tags.length * 3);
  for (let s = 0, t = 0; s < r.segs.length; s += 4, t++) {
    if (r.tags[t] !== 'rail' || typeof layer.fieldAt !== 'function') continue;
    const dx = r.segs[s + 2] - r.segs[s], dz = r.segs[s + 3] - r.segs[s + 1], L = Math.hypot(dx, dz);
    if (L < 1e-6) continue;
    const nx = -dz / L, nz = dx / L, mx = (r.segs[s] + r.segs[s + 2]) / 2, mz = (r.segs[s + 1] + r.segs[s + 3]) / 2;
    // (A pier's rails, whose field is flat, get no ledge.)
    const fa = layer.fieldAt(mx + nx * 0.75, mz + nz * 0.75), fb = layer.fieldAt(mx - nx * 0.75, mz - nz * 0.75);
    if (!(Math.abs(fa - fb) > 0.5)) continue;
    const k = fa > fb ? 1 : -1;
    const ix = nx * k, iz = nz * k;
    io[t * 3] = ix;
    io[t * 3 + 1] = iz;
    // The gap from the line to the drawn deck: the line's side of the edge
    // under it, that side's deck edge.
    let gap = RAIL_OFF;
    if (city && typeof city.streetAt === 'function' && city.edges && city.nodes) {
      AT.edge = -1;
      const st = city.streetAt(mx + ix * 1.5, mz + iz * 1.5, AT);
      const e = st && st.edge >= 0 ? city.edges[st.edge] : null;
      if (e && e.length > 0) {
        const a = city.nodes[e.a], b = city.nodes[e.b];
        const ux = (b.x - a.x) / e.length, uz = (b.z - a.z) / e.length;
        const lat = (mx - a.x) * -uz + (mz - a.z) * ux; // + right (citymesh rx = -uz, rz = ux)
        const half = e.width / 2, off = e.off || 0;
        const deck = lat > 0 ? half + off : half - off;
        const g = Math.abs(lat) - deck;
        if (g > 0 && g < LEDGE_MAX) gap = Math.max(gap, g);
      }
    }
    io[t * 3 + 2] = Math.min(LEDGE_MAX, gap + LEDGE_OVER);
  }
  INWARD.set(r, io);
  return io;
}

export function createEdgeLineView(game) {
  const scene = game && game.scene, city = game && game.city;
  const layer = city && city.edgeLines;
  if (!scene || !layer || typeof document === 'undefined') return null;
  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.translate(0, 0.5, 0);
  // White vertex colors: one program with the blast debris (combatfx.js).
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(1), 3));
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }), EDGE_VIEW_MAX);
  mesh.name = 'edge-walls';
  mesh.frustumCulled = false;
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  for (let i = 0; i < EDGE_VIEW_MAX; i++) { mesh.setMatrixAt(i, zero); mesh.setColorAt(i, col.setHex(EDGE_COLORS.seawall)); }
  mesh.count = 0;
  scene.add(mesh);
  const pieces = [], sides = [];
  let lastKey = null, pending = 0;
  const ground = city.groundAt || (() => 0);
  function put(i, x0, z0, x1, z1, y0, h, w, hex) {
    const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz);
    p.set((x0 + x1) / 2, y0, (z0 + z1) / 2);
    q.setFromAxisAngle(up, -Math.atan2(dz, dx));
    sc.set(L + 0.06, h, w);
    m.compose(p, q, sc);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, col.setHex(hex));
  }
  function refill(cx, cz) {
    pending = edgeLinePieces(layer, cx - EDGE_VIEW_R, cz - EDGE_VIEW_R, cx + EDGE_VIEW_R, cz + EDGE_VIEW_R, pieces, EDGE_CELLS_PER_FRAME, sides, city);
    let n = 0;
    for (let k = 0, j = 0; k < pieces.length && n < EDGE_VIEW_MAX - 2; k += 5, j += 3) {
      const x0 = pieces[k], z0 = pieces[k + 1], x1 = pieces[k + 2], z1 = pieces[k + 3], rail = pieces[k + 4] === 1;
      const y = Math.min(ground(x0, z0), ground(x1, z1)) - 0.05;
      if (rail) {
        put(n++, x0, z0, x1, z1, y, 0.82, 0.5, EDGE_COLORS.rail);
        put(n++, x0, z0, x1, z1, y + 0.82, 0.08, 0.12, EDGE_COLORS.steel);
        // The ledge over the slot between the deck and the barrier.
        const ix = sides[j], iz = sides[j + 1], reach = sides[j + 2];
        if (ix || iz) {
          const o = (LEDGE_IN + reach) / 2;
          put(n++, x0 + ix * o, z0 + iz * o, x1 + ix * o, z1 + iz * o, y, LEDGE_TOP + 0.05, reach - LEDGE_IN, EDGE_COLORS.rail);
        }
      } else put(n++, x0, z0, x1, z1, -0.95, 0.95 + WALL_H, 0.5, EDGE_COLORS.seawall); // from below the water to the cap
    }
    // Only the instances in use go to the GPU, and nothing while it stays
    // empty (0.13.8: a refill runs every frame while cells are still
    // missing, and uploaded all EDGE_VIEW_MAX slots, 300 KB, each time).
    const was = mesh.count;
    mesh.count = n;
    if (!n && !was) return;
    const up = Math.max(n, was);
    mesh.instanceMatrix.clearUpdateRanges();
    mesh.instanceMatrix.addUpdateRange(0, up * 16);
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.clearUpdateRanges();
      mesh.instanceColor.addUpdateRange(0, up * 3);
      mesh.instanceColor.needsUpdate = true;
    }
  }
  return {
    mesh,
    update(x, z) {
      const kx = Math.floor(x / 64), kz = Math.floor(z / 64);
      const key = kx * 100003 + kz;
      if (key === lastKey && pending === 0) return;
      lastKey = key;
      refill((kx + 0.5) * 64, (kz + 0.5) * 64);
    },
    get pieces() { return pieces; },
    dispose() {
      scene.remove(mesh);
      geo.dispose();
      mesh.material.dispose();
    },
  };
}
