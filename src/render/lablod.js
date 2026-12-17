// Lighter levels of a generated (Asset Lab) car, derived from its full
// model when the model loads: vertex clustering per surface class, so paint,
// glass, trim and lamps keep their own vertices and colors. Pure: typed arrays
// in, typed arrays out (no three.js), deterministic, run once per model.
//
// A part is { position, normal, color, cls, index } (Float32Array /
// Uint16|32Array) and an optional list of placements { x, y, z, flip }
// (flip turns it half a turn about y: the left-hand wheels).

const GLOW = 8;
// Faces meeting at more than this angle keep a hard edge (cos 55 degrees).
const CREASE = Math.cos(55 * Math.PI / 180);

// Merge parts into one list of triangles in car space.
function gather(parts) {
  let nv = 0, nt = 0;
  for (const p of parts) {
    const k = p.at ? p.at.length : 1;
    nv += (p.position.length / 3) * k;
    nt += (p.index.length / 3) * k;
  }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), cls = new Float32Array(nv);
  const idx = new Uint32Array(nt * 3);
  let v0 = 0, t0 = 0;
  for (const p of parts) {
    const n = p.position.length / 3;
    for (const at of p.at || [null]) {
      const s = at && at.flip ? -1 : 1;
      for (let i = 0; i < n; i++) {
        const o = (v0 + i) * 3, j = i * 3;
        pos[o] = s * p.position[j] + (at ? at.x : 0);
        pos[o + 1] = p.position[j + 1] + (at ? at.y : 0);
        pos[o + 2] = s * p.position[j + 2] + (at ? at.z : 0);
        nor[o] = s * p.normal[j]; nor[o + 1] = p.normal[j + 1]; nor[o + 2] = s * p.normal[j + 2];
        let c = p.cls ? p.cls[i] : 0;
        if (p.lamps) {
          // The lamp part is white (its look comes from the lamp atlas):
          // as baked glow, the head lamps warm white and the tails red.
          c = GLOW;
          const front = pos[o] > 0;
          col[o] = front ? 0.85 : 0.5; col[o + 1] = front ? 0.82 : 0.02; col[o + 2] = front ? 0.72 : 0.012;
        } else {
          col[o] = p.color[j]; col[o + 1] = p.color[j + 1]; col[o + 2] = p.color[j + 2];
        }
        cls[v0 + i] = c;
      }
      for (let t = 0; t < p.index.length; t++) idx[t0 + t] = p.index[t] + v0;
      v0 += n;
      t0 += p.index.length;
    }
  }
  return { pos, nor, col, cls, idx };
}

// One clustering pass with cell size `cell` (m). Returns the reduced mesh.
function cluster(src, cell) {
  const { pos, col, cls, idx } = src;
  const nv = cls.length;
  const id = new Int32Array(nv);
  const keys = new Map();
  let n = 0;
  const inv = 1 / cell;
  for (let i = 0; i < nv; i++) {
    const qx = Math.floor(pos[i * 3] * inv) + 1024, qy = Math.floor(pos[i * 3 + 1] * inv) + 1024, qz = Math.floor(pos[i * 3 + 2] * inv) + 1024;
    const key = ((qx * 2048 + qy) * 2048 + qz) * 16 + (cls[i] | 0);
    let k = keys.get(key);
    if (k === undefined) { k = n++; keys.set(key, k); }
    id[i] = k;
  }
  const P = new Float32Array(n * 3), C = new Float32Array(n * 3), K = new Float32Array(n), cnt = new Float32Array(n);
  for (let i = 0; i < nv; i++) {
    const k = id[i];
    cnt[k]++;
    K[k] = cls[i];
    for (let j = 0; j < 3; j++) { P[k * 3 + j] += pos[i * 3 + j]; C[k * 3 + j] += col[i * 3 + j]; }
  }
  for (let k = 0; k < n; k++) for (let j = 0; j < 3; j++) { P[k * 3 + j] /= cnt[k]; C[k * 3 + j] /= cnt[k]; }
  const tri = [];
  const seen = new Set();
  for (let t = 0; t < idx.length; t += 3) {
    const a = id[idx[t]], b = id[idx[t + 1]], c = id[idx[t + 2]];
    if (a === b || b === c || a === c) continue;
    const lo = Math.min(a, b, c), hi = Math.max(a, b, c), mid = a + b + c - lo - hi;
    const key = (lo * n + mid) * n + hi;
    if (seen.has(key)) continue;
    seen.add(key);
    tri.push(a, b, c);
  }
  // Normals per corner, smoothed only across faces within CREASE of each
  // other (v0.58: welding by position alone averaged a box's three faces at
  // every corner, so flat panels, bumpers and lamp housings shaded like
  // domes). A vertex is split where its faces meet at a hard edge; the
  // source normals stay the tie-break (a cluster whose faces cancel, a thin
  // fin seen from both sides).
  const nt = tri.length / 3;
  const F = new Float32Array(nt * 3), U = new Float32Array(nt * 3);
  const deg = new Int32Array(n + 1);
  for (let f = 0; f < nt; f++) {
    const a = tri[f * 3] * 3, b = tri[f * 3 + 1] * 3, c = tri[f * 3 + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    F[f * 3] = nx; F[f * 3 + 1] = ny; F[f * 3 + 2] = nz;
    U[f * 3] = nx / l; U[f * 3 + 1] = ny / l; U[f * 3 + 2] = nz / l;
    for (let j = 0; j < 3; j++) deg[tri[f * 3 + j] + 1]++;
  }
  for (let k = 0; k < n; k++) deg[k + 1] += deg[k];
  const inc = new Int32Array(deg[n]), fill = deg.slice(0, n);
  for (let f = 0; f < nt; f++) for (let j = 0; j < 3; j++) inc[fill[tri[f * 3 + j]]++] = f;
  const S = new Float32Array(n * 3);
  for (let i = 0; i < nv; i++) for (let j = 0; j < 3; j++) S[id[i] * 3 + j] += src.nor[i * 3 + j];
  const outP = [], outN = [], outC = [], outK = [], split = new Map(), out = new Array(tri.length);
  for (let f = 0; f < nt; f++) {
    for (let j = 0; j < 3; j++) {
      const k = tri[f * 3 + j];
      let x = 0, y = 0, z = 0;
      for (let q = deg[k]; q < deg[k + 1]; q++) {
        const g = inc[q];
        if (U[f * 3] * U[g * 3] + U[f * 3 + 1] * U[g * 3 + 1] + U[f * 3 + 2] * U[g * 3 + 2] >= CREASE) { x += F[g * 3]; y += F[g * 3 + 1]; z += F[g * 3 + 2]; }
      }
      let l = Math.hypot(x, y, z);
      const sx = S[k * 3], sy = S[k * 3 + 1], sz = S[k * 3 + 2], sl = Math.hypot(sx, sy, sz);
      if (l < 1e-9 || (sl > 1e-6 && (x * sx + y * sy + z * sz) / (l * sl) < -0.2)) { x = sx; y = sy; z = sz; l = sl; }
      if (l < 1e-9) { x = 0; y = 1; z = 0; l = 1; }
      x /= l; y /= l; z /= l;
      // One output vertex per cluster and normal (rounded), so smooth surfaces stay shared.
      const key = k * 1e6 + Math.round((x + 1) * 49) * 1e4 + Math.round((y + 1) * 49) * 100 + Math.round((z + 1) * 49);
      let v = split.get(key);
      if (v === undefined) {
        v = outK.length;
        split.set(key, v);
        outP.push(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]);
        outC.push(C[k * 3], C[k * 3 + 1], C[k * 3 + 2]);
        outN.push(x, y, z);
        outK.push(K[k]);
      }
      out[f * 3 + j] = v;
    }
  }
  const m = outK.length;
  return { position: Float32Array.from(outP), normal: Float32Array.from(outN), color: Float32Array.from(outC), cls: Float32Array.from(outK),
    index: m > 65535 ? Uint32Array.from(out) : Uint16Array.from(out) };
}

/**
 * Reduce `parts` to about `target` triangles (within the band [lo, hi]).
 * A few clustering passes, the cell size scaled by the square root of the
 * triangle ratio. Deterministic for the same input.
 */
export function clusterLod(parts, target, lo = target * 0.7, hi = target * 1.3) {
  const src = gather(parts);
  const tris = src.idx.length / 3;
  if (tris <= hi) return cluster(src, 1e-4);
  // A first guess from the bounding size and the triangle count.
  let cell = 0.04 * Math.sqrt(tris / target);
  let best = null;
  for (let pass = 0; pass < 6; pass++) {
    const out = cluster(src, cell);
    const t = out.index.length / 3;
    if (!best || Math.abs(t - target) < Math.abs(best.index.length / 3 - target)) best = out;
    if (t >= lo && t <= hi) break;
    cell *= Math.sqrt(Math.max(t, 1) / target);
  }
  return best;
}

/** Triangle count of a reduced mesh. */
export function lodTris(m) {
  return m.index.length / 3;
}

// Targets (triangles): the medium level stands in for the full model past
// the hero slot, the distant one past FLEET_L2_M.
// Budgets (docs: 40 parked cars stay inside Low 120k / Normal 330k scene triangles).
export const LAB_NEAR_TRIS = 5200, LAB_MID_TRIS = 2600, LAB_LOW_TRIS = 1000, LAB_FAR_TRIS = 500, LAB_WHEEL_TRIS = 420;

// Every distance uses the same body, paint, lamp and wheel locations.
// Runs in the model worker in play, or directly in headless asset tests.
export function reduceFleet({ body, glass, lamps, wheel, at }) {
  const all = [body, glass, lamps, { ...wheel, at }];
  return {
    near: clusterLod([body, glass], LAB_NEAR_TRIS),
    wheel: clusterLod([wheel], LAB_WHEEL_TRIS),
    mid: clusterLod(all, LAB_MID_TRIS),
    low: clusterLod(all, LAB_LOW_TRIS),
    far: clusterLod(all, LAB_FAR_TRIS),
  };
}
