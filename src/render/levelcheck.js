// Level identity check: does a car's lighter level look like the same car?
// Pure (typed arrays in, numbers out; no three.js), so node tests and the
// CI audit share it. Each level is rasterized orthographically from a ring
// of views (2 cm pixels, front faces only, like the game's paint material)
// and compared pixel by pixel with the full model:
// - holes:  the full model is drawn there, the level is not (a see-through body);
// - deep:   the full model shows an opaque skin there, the level's nearest
//           surface lies DEEP_M or more behind it (a peeled skin, an inner
//           frame or a seat showing through);
// - glass:  the full model shows paint there, the level shows window or cabin
//           (windows moved, a roof turned to glass);
// - extra:  the level covers pixels the full model leaves empty (bloat).
// Shares are of the full model's drawn pixels, summed over every view.
//
// A mesh is { position, cls, index } (cls: vehiclemats CLS per vertex).

const PIX = 0.02, DEEP_M = 0.12;

// Most a level may differ from its full model: [holes, deep] shares. Before
// edge collapse (v0.58.17) the fleet's worst were near 2.9 / 4.2 %, medium
// 6.1 / 8.8, Low medium 12.5 / 26.9, distant 20.3 / 41.6.
export const LEVEL_LIMITS = Object.freeze({ near: [0.01, 0.015], mid: [0.025, 0.035], low: [0.05, 0.08], far: [0.09, 0.14] });
const GLASS = 4, CABIN = 10, SHADOW = 9;
const OPAQUE = (c) => c !== GLASS && c !== CABIN && c !== SHADOW;

// Azimuth and elevation (deg) of each view: the street camera sees a car from
// all round at a low angle, from a little above while chasing, and the roof
// from bridges and the overhead view.
export const VIEWS = Object.freeze([
  [0, 8], [45, 8], [90, 8], [135, 8], [180, 8], [225, 8], [270, 8], [315, 8],
  [30, 35], [150, 35], [210, 35], [330, 35], [0, 85],
]);

function basis(az, el) {
  const a = az * Math.PI / 180, e = el * Math.PI / 180;
  // Direction from the car toward the eye.
  const d = [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)];
  const r = [Math.sin(a), 0, -Math.cos(a)];
  const u = [d[1] * r[2] - d[2] * r[1], d[2] * r[0] - d[0] * r[2], d[0] * r[1] - d[1] * r[0]];
  return { d, r, u };
}

/**
 * Rasterize `mesh` seen along view `v` (basis) into a grid centered on the
 * origin, `w` by `h` pixels. Returns { depth, cls } (depth toward the eye,
 * larger is nearer; -Infinity where nothing is drawn).
 */
function raster(mesh, v, w, h, out) {
  const { position: P, cls: K, index: I, color: C } = mesh;
  const depth = out.depth, cl = out.cls, rgb = C && out.rgb;
  depth.fill(-Infinity);
  cl.fill(-1);
  const sx = new Float64Array(3), sy = new Float64Array(3), sz = new Float64Array(3);
  for (let t = 0; t < I.length; t += 3) {
    for (let j = 0; j < 3; j++) {
      const o = I[t + j] * 3, x = P[o], y = P[o + 1], z = P[o + 2];
      sx[j] = (x * v.r[0] + y * v.r[1] + z * v.r[2]) / PIX + w / 2;
      sy[j] = (x * v.u[0] + y * v.u[1] + z * v.u[2]) / PIX + h / 2;
      sz[j] = x * v.d[0] + y * v.d[1] + z * v.d[2];
    }
    // Counter-clockwise toward the eye is a front face (three.js FrontSide).
    const area = (sx[1] - sx[0]) * (sy[2] - sy[0]) - (sx[2] - sx[0]) * (sy[1] - sy[0]);
    if (area <= 1e-9) continue;
    const c = K[I[t]];
    let cr = 0, cg = 0, cb = 0;
    if (rgb) for (let j = 0; j < 3; j++) { const o = I[t + j] * 3; cr += C[o] / 3; cg += C[o + 1] / 3; cb += C[o + 2] / 3; }
    const x0 = Math.max(0, Math.floor(Math.min(sx[0], sx[1], sx[2]))), x1 = Math.min(w - 1, Math.ceil(Math.max(sx[0], sx[1], sx[2])));
    const y0 = Math.max(0, Math.floor(Math.min(sy[0], sy[1], sy[2]))), y1 = Math.min(h - 1, Math.ceil(Math.max(sy[0], sy[1], sy[2])));
    for (let py = y0; py <= y1; py++) {
      const cy = py + 0.5;
      for (let px = x0; px <= x1; px++) {
        const cx = px + 0.5;
        const b0 = ((sx[1] - cx) * (sy[2] - cy) - (sx[2] - cx) * (sy[1] - cy)) / area;
        const b1 = ((sx[2] - cx) * (sy[0] - cy) - (sx[0] - cx) * (sy[2] - cy)) / area;
        const b2 = 1 - b0 - b1;
        if (b0 < 0 || b1 < 0 || b2 < 0) continue;
        const z = b0 * sz[0] + b1 * sz[1] + b2 * sz[2];
        const k = py * w + px;
        if (z > depth[k]) {
          depth[k] = z; cl[k] = c;
          if (rgb) { rgb[k * 3] = cr; rgb[k * 3 + 1] = cg; rgb[k * 3 + 2] = cb; }
        }
      }
    }
  }
}

/**
 * Compare `level` with the full model `ref`. `size`: half extent (m) of the
 * square the views cover (the car's half length plus a margin).
 * Returns shares { holes, deep, glass, extra } and the worst view's.
 */
export function compareLevels(ref, level, size = 3.2, views = VIEWS) {
  const w = Math.ceil((2 * size) / PIX), h = w, n = w * h;
  const A = { depth: new Float64Array(n), cls: new Int8Array(n) }, B = { depth: new Float64Array(n), cls: new Int8Array(n) };
  let drawn = 0, opaque = 0, holes = 0, deep = 0, glass = 0, extra = 0;
  const worst = { view: null, holes: 0, deep: 0 };
  for (const [az, el] of views) {
    const v = basis(az, el);
    raster(ref, v, w, h, A);
    raster(level, v, w, h, B);
    let vd = 0, vh = 0, vdeep = 0, vo = 0;
    for (let k = 0; k < n; k++) {
      const a = A.depth[k] > -Infinity, b = B.depth[k] > -Infinity;
      if (!a) { if (b) extra++; continue; }
      drawn++; vd++;
      if (!b) { holes++; vh++; continue; }
      if (!OPAQUE(A.cls[k])) continue;
      opaque++; vo++;
      if (A.depth[k] - B.depth[k] >= DEEP_M) { deep++; vdeep++; }
      else if (!OPAQUE(B.cls[k]) && B.cls[k] !== SHADOW) glass++;
    }
    const sh = vd ? vh / vd : 0, sd = vo ? vdeep / vo : 0;
    if (sh + sd > worst.holes + worst.deep) { worst.view = [az, el]; worst.holes = sh; worst.deep = sd; }
  }
  return {
    holes: drawn ? holes / drawn : 0,
    deep: opaque ? deep / opaque : 0,
    glass: opaque ? glass / opaque : 0,
    extra: drawn ? extra / drawn : 0,
    worst,
  };
}

/** Merge parts ({ position, cls, index }, optional placements `at` as in lablod.js) into one mesh. */
export function mergeParts(parts) {
  let nv = 0, nt = 0;
  for (const p of parts) {
    const k = p.at ? p.at.length : 1;
    nv += (p.position.length / 3) * k;
    nt += p.index.length * k;
  }
  const position = new Float32Array(nv * 3), cls = new Float32Array(nv), index = new Uint32Array(nt);
  const color = parts.every((p) => p.color) ? new Float32Array(nv * 3) : null;
  let v0 = 0, t0 = 0;
  for (const p of parts) {
    const n = p.position.length / 3;
    for (const at of p.at || [null]) {
      const s = at && at.flip ? -1 : 1;
      for (let i = 0; i < n; i++) {
        position[(v0 + i) * 3] = s * p.position[i * 3] + (at ? at.x : 0);
        position[(v0 + i) * 3 + 1] = p.position[i * 3 + 1] + (at ? at.y : 0);
        position[(v0 + i) * 3 + 2] = s * p.position[i * 3 + 2] + (at ? at.z : 0);
        cls[v0 + i] = p.lamps ? 8 : p.cls ? p.cls[i] : 0;
        if (color) for (let j = 0; j < 3; j++) color[(v0 + i) * 3 + j] = p.color[i * 3 + j];
      }
      for (let t = 0; t < p.index.length; t++) index[t0 + t] = p.index[t] + v0;
      v0 += n; t0 += p.index.length;
    }
  }
  return color ? { position, cls, index, color } : { position, cls, index };
}

/** One view of a mesh (tools: pictures of where two levels differ). */
export function rasterView(mesh, az, el, size = 3.2) {
  const w = Math.ceil((2 * size) / PIX), n = w * w;
  const out = { w, h: w, depth: new Float64Array(n), cls: new Int8Array(n) };
  raster(mesh, basis(az, el), w, w, out);
  return out;
}

// ---- consistency between levels (owner directive, section 10) ----------------
// Does a car stay the same car as it swaps level? For two meshes seen from
// the same views (a level and the full model, or two neighbouring levels:
// the swap the player watches), per view and then the worst view:
// - silhouette: 1 - intersection / union of the drawn pixels (outline change);
// - shift:      distance (m) between the two outlines' centers (position jump);
// - paint:      mean color difference (0..1, RGB distance / sqrt 3) where both
//               draw paint, linear colors (needs mesh.color on both);
// - parts:      share of pixels drawn by both where the part changes between
//               paint, window, lamp and wheel (lamps or windows moving).
const PAINT = 0, LIVERY = 1, GLOW = 8, TIRE_C = 5, ALLOY_C = 6;
const family = (c) => (c === PAINT || c === LIVERY ? 0 : c === GLASS || c === CABIN ? 1 : c === GLOW ? 2 : c === TIRE_C || c === ALLOY_C ? 3 : 4);
export function levelConsistency(a, b, size = 3.2, views = VIEWS) {
  const w = Math.ceil((2 * size) / PIX), n = w * w;
  const colors = !!(a.color && b.color);
  const mk = () => ({ depth: new Float64Array(n), cls: new Int8Array(n), rgb: colors ? new Float32Array(n * 3) : null });
  const A = mk(), B = mk();
  const out = { silhouette: 0, shift: 0, paint: 0, parts: 0, worst: { view: null, silhouette: 0 } };
  let paintN = 0, paintSum = 0, bothN = 0, partsN = 0;
  for (const [az, el] of views) {
    const v = basis(az, el);
    raster(a, v, w, w, A);
    raster(b, v, w, w, B);
    let inter = 0, uni = 0, ax = 0, ay = 0, an = 0, bx = 0, by = 0, bn = 0;
    for (let k = 0; k < n; k++) {
      const da = A.depth[k] > -Infinity, db = B.depth[k] > -Infinity;
      if (!da && !db) continue;
      uni++;
      const px = k % w, py = (k - px) / w;
      if (da) { ax += px; ay += py; an++; }
      if (db) { bx += px; by += py; bn++; }
      if (!da || !db) continue;
      inter++; bothN++;
      const fa = family(A.cls[k]), fb = family(B.cls[k]);
      if (fa !== fb && fa !== 4 && fb !== 4) partsN++;
      if (colors && fa === 0 && fb === 0) {
        const dr = A.rgb[k * 3] - B.rgb[k * 3], dg = A.rgb[k * 3 + 1] - B.rgb[k * 3 + 1], dbl = A.rgb[k * 3 + 2] - B.rgb[k * 3 + 2];
        paintSum += Math.sqrt(dr * dr + dg * dg + dbl * dbl) / Math.sqrt(3); paintN++;
      }
    }
    const sil = uni ? 1 - inter / uni : 0;
    const shift = an && bn ? Math.hypot(ax / an - bx / bn, ay / an - by / bn) * PIX : 0;
    if (sil > out.silhouette) { out.silhouette = sil; out.worst = { view: [az, el], silhouette: sil }; }
    if (shift > out.shift) out.shift = shift;
  }
  out.paint = paintN ? paintSum / paintN : 0;
  out.parts = bothN ? partsN / bothN : 0;
  return out;
}
