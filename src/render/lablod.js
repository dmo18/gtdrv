// Lighter levels of a generated (Asset Lab) car, derived from its full
// model when the model loads: vertex clustering per surface class, so paint,
// glass, trim and lamps keep their own vertices and colors. Pure: typed arrays
// in, typed arrays out (no three.js), deterministic, run once per model.
//
// A part is { position, normal, color, cls, index } (Float32Array /
// Uint16|32Array) and an optional list of placements { x, y, z, flip }
// (flip turns it half a turn about y: the left-hand wheels).

const GLOW = 8;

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
  // Area-weighted face normals, with the source normals as the tie-break
  // (a cluster whose faces cancel, a thin fin seen from both sides).
  const N = new Float32Array(n * 3);
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const o of [a, b, c]) { N[o] += nx; N[o + 1] += ny; N[o + 2] += nz; }
  }
  const S = new Float32Array(n * 3);
  for (let i = 0; i < nv; i++) for (let j = 0; j < 3; j++) S[id[i] * 3 + j] += src.nor[i * 3 + j];
  for (let k = 0; k < n; k++) {
    let x = N[k * 3], y = N[k * 3 + 1], z = N[k * 3 + 2];
    let l = Math.hypot(x, y, z);
    const sl = Math.hypot(S[k * 3], S[k * 3 + 1], S[k * 3 + 2]);
    if (l < 1e-9 || (sl > 1e-6 && (x * S[k * 3] + y * S[k * 3 + 1] + z * S[k * 3 + 2]) / (l * sl) < -0.2)) {
      x = S[k * 3]; y = S[k * 3 + 1]; z = S[k * 3 + 2]; l = sl;
    }
    if (l < 1e-9) { x = 0; y = 1; z = 0; l = 1; }
    N[k * 3] = x / l; N[k * 3 + 1] = y / l; N[k * 3 + 2] = z / l;
  }
  return { position: P, normal: N, color: C, cls: K, index: n > 65535 ? Uint32Array.from(tri) : Uint16Array.from(tri) };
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
