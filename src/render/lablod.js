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

// ---- edge collapse ----------------------------------------------------------
// Vertex clustering (above) averages every vertex in a cell, so a thin skin
// and the panel behind it fold into one surface, faces flip and are culled,
// and the silhouette shrinks: at the medium and Low levels 4 to 14 percent
// of a car's pixels showed holes or the inside (owner 0.58: "skins peel",
// "internal frames visible", "transparent roof"; levelcheck.js measures it).
// Edge collapse with quadric error (Garland and Heckbert) removes the edge
// that moves the surface least, refuses a collapse that flips a face, and
// pins open borders and the seams between surface classes (paint to glass,
// lamp to body), so windows, lamps and the outline stay where they were.
const SEAM_W = 8, FLIP_COS = 0.2;
// Paint darker than TONE_SPLIT (luminance) keeps its colors apart as group
// TONE. The edge between the tones is not pinned like a class seam: pinned
// it held the truck's paint (18% to 5% off) but cost every two-tone car
// outline at the far level (levelcheck consistency, 0.58.54).
const TONE_SPLIT = 0.6, TONE = 16;
// Small parts that carry a car's identity cost more to move: lamps (GLOW),
// plates, chrome trim and windows keep their area at the lighter levels.
const CLS_W = [1, 1, 1, 2, 2, 1, 1, 3, 6, 1, 1, 1, 1, 1, 1, 1];

function planeQ(Q, o, a, b, c, d, w) {
  Q[o] += w * a * a; Q[o + 1] += w * a * b; Q[o + 2] += w * a * c; Q[o + 3] += w * a * d;
  Q[o + 4] += w * b * b; Q[o + 5] += w * b * c; Q[o + 6] += w * b * d;
  Q[o + 7] += w * c * c; Q[o + 8] += w * c * d; Q[o + 9] += w * d * d;
}
function qErr(Q, u, v, x, y, z) {
  const a = u * 10, b = v * 10;
  const q = (k) => Q[a + k] + Q[b + k];
  return q(0) * x * x + 2 * q(1) * x * y + 2 * q(2) * x * z + 2 * q(3) * x
    + q(4) * y * y + 2 * q(5) * y * z + 2 * q(6) * y + q(7) * z * z + 2 * q(8) * z + q(9);
}

function collapse(src, targets) {
  const outs = [];
  let ti = 0;
  const { pos, col, cls, idx } = src;
  // Weld by position (the source splits vertices at hard edges and classes).
  const nv0 = cls.length, wid = new Int32Array(nv0), keys = new Map();
  const Pl = [];
  for (let i = 0; i < nv0; i++) {
    const key = ((Math.round(pos[i * 3] * 5000) + 65536) * 131072 + Math.round(pos[i * 3 + 1] * 5000) + 65536) * 131072 + Math.round(pos[i * 3 + 2] * 5000) + 65536;
    let k = keys.get(key);
    if (k === undefined) { k = Pl.length / 3; keys.set(key, k); Pl.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); }
    wid[i] = k;
  }
  const nv = Pl.length / 3, P = Float64Array.from(Pl);
  const nt = idx.length / 3, F = new Int32Array(idx.length), FK = new Uint8Array(nt), live = new Uint8Array(nt);
  // Color per (vertex, class): sums, so a merge averages.
  const attr = new Map();
  let faces = 0;
  for (let f = 0; f < nt; f++) {
    const a = wid[idx[f * 3]], b = wid[idx[f * 3 + 1]], c = wid[idx[f * 3 + 2]];
    F[f * 3] = a; F[f * 3 + 1] = b; F[f * 3 + 2] = c;
    FK[f] = cls[idx[f * 3]] | 0;
    // Paint in two tones (a white cab over gray trim) keeps two colors per
    // vertex, so a merge no longer spreads the gray over the white.
    if (FK[f] === 0) {
      let lum = 0;
      for (let j = 0; j < 3; j++) { const s = idx[f * 3 + j] * 3; lum += col[s] * 0.3 + col[s + 1] * 0.59 + col[s + 2] * 0.11; }
      if (lum < 3 * TONE_SPLIT) FK[f] = TONE;
    }
    if (a === b || b === c || a === c) continue;
    live[f] = 1; faces++;
    for (let j = 0; j < 3; j++) {
      const s = idx[f * 3 + j], v = F[f * 3 + j], key = v * 32 + FK[f];
      let e = attr.get(key);
      if (!e) attr.set(key, e = [0, 0, 0, 0]);
      e[0] += col[s * 3]; e[1] += col[s * 3 + 1]; e[2] += col[s * 3 + 2]; e[3]++;
    }
  }
  // Output: one vertex per (vertex, class, smoothed normal), as cluster() does.
  const colorOf = (v, k) => {
    const e = attr.get(v * 32 + k);
    if (e) return e;
    for (let j = 0; j < 32; j++) { const g = attr.get(v * 32 + j); if (g) return g; }
    return [1, 1, 1, 1];
  };
  const Q = new Float64Array(nv * 10), vf = Array.from({ length: nv }, () => []);
  const edges = new Map();
  const nrm = (f, out) => {
    const a = F[f * 3] * 3, b = F[f * 3 + 1] * 3, c = F[f * 3 + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    out[0] = uy * vz - uz * vy; out[1] = uz * vx - ux * vz; out[2] = ux * vy - uy * vx;
    return Math.hypot(out[0], out[1], out[2]);
  };
  const n3 = [0, 0, 0];
  for (let f = 0; f < nt; f++) {
    if (!live[f]) continue;
    const l = nrm(f, n3);
    if (l > 1e-12) {
      const a = n3[0] / l, b = n3[1] / l, c = n3[2] / l, o = F[f * 3] * 3;
      const d = -(a * P[o] + b * P[o + 1] + c * P[o + 2]);
      for (let j = 0; j < 3; j++) planeQ(Q, F[f * 3 + j] * 10, a, b, c, d, (l / 2) * CLS_W[FK[f] & 15]);
    }
    for (let j = 0; j < 3; j++) {
      const u = F[f * 3 + j], v = F[f * 3 + (j + 1) % 3];
      vf[u].push(f);
      const key = u < v ? u * nv + v : v * nv + u;
      const e = edges.get(key);
      if (!e) edges.set(key, [u < v ? u : v, u < v ? v : u, 1, FK[f], f]);
      else { e[2]++; if ((e[3] & 15) !== (FK[f] & 15)) e[3] = 255; }
    }
  }
  // Open borders and class seams: a plane through the edge, upright on its face.
  for (const e of edges.values()) {
    if (e[2] !== 1 && e[3] !== 255) continue;
    const u = e[0] * 3, v = e[1] * 3, f = e[4];
    const ex = P[v] - P[u], ey = P[v + 1] - P[u + 1], ez = P[v + 2] - P[u + 2];
    const el = Math.hypot(ex, ey, ez);
    if (nrm(f, n3) < 1e-12 || el < 1e-9) continue;
    let a = ey * n3[2] - ez * n3[1], b = ez * n3[0] - ex * n3[2], c = ex * n3[1] - ey * n3[0];
    const l = Math.hypot(a, b, c);
    if (l < 1e-12) continue;
    a /= l; b /= l; c /= l;
    const d = -(a * P[u] + b * P[u + 1] + c * P[u + 2]);
    planeQ(Q, e[0] * 10, a, b, c, d, SEAM_W * el * el);
    planeQ(Q, e[1] * 10, a, b, c, d, SEAM_W * el * el);
  }
  // Heap of candidate collapses (lazy: an entry is stale once either end changed).
  const ver = new Int32Array(nv), dead = new Uint8Array(nv);
  let hc = [], hu = [], hv = [], hx = [], hy = [], hz = [], hs = [], ht = [], heap = [];
  // hk[i]: the cost of heap[i], kept beside it (the compare was most of the
  // time through hc[heap[i]]); the same order as before.
  let hk = [];
  const less = (i, j) => hk[i] < hk[j] || (hk[i] === hk[j] && heap[i] < heap[j]);
  const swap = (i, j) => { const t = heap[i]; heap[i] = heap[j]; heap[j] = t; const c = hk[i]; hk[i] = hk[j]; hk[j] = c; };
  const push = (u, v) => {
    const a = u * 3, b = v * 3;
    let bx = P[a], by = P[a + 1], bz = P[a + 2], best = qErr(Q, u, v, bx, by, bz);
    const tryAt = (x, y, z) => { const c = qErr(Q, u, v, x, y, z); if (c < best) { best = c; bx = x; by = y; bz = z; } };
    tryAt(P[b], P[b + 1], P[b + 2]);
    tryAt((P[a] + P[b]) / 2, (P[a + 1] + P[b + 1]) / 2, (P[a + 2] + P[b + 2]) / 2);
    const id = hc.length;
    hc.push(best); hu.push(u); hv.push(v); hx.push(bx); hy.push(by); hz.push(bz); hs.push(ver[u]); ht.push(ver[v]);
    heap.push(id);
    hk.push(best);
    let i = heap.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (!less(i, p)) break; swap(i, p); i = p; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop(), lastK = hk.pop();
    if (heap.length) {
      heap[0] = last;
      hk[0] = lastK;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < heap.length && less(l, m)) m = l;
        if (r < heap.length && less(r, m)) m = r;
        if (m === i) break;
        swap(i, m); i = m;
      }
    }
    return top;
  };
  for (const e of edges.values()) push(e[0], e[1]);
  const o3 = [0, 0, 0];
  // Would moving u (and v) to (x, y, z) flip or crush a face that stays?
  const flips = (w, other, x, y, z) => {
    for (const f of vf[w]) {
      if (!live[f]) continue;
      const a = F[f * 3], b = F[f * 3 + 1], c = F[f * 3 + 2];
      if (a === other || b === other || c === other) continue;
      const l0 = nrm(f, o3);
      if (l0 < 1e-14) continue;
      const ox = o3[0], oy = o3[1], oz = o3[2];
      const s = w * 3;
      const sx = P[s], sy = P[s + 1], sz = P[s + 2];
      P[s] = x; P[s + 1] = y; P[s + 2] = z;
      const l1 = nrm(f, n3);
      P[s] = sx; P[s + 1] = sy; P[s + 2] = sz;
      if (l1 < 1e-14 || (ox * n3[0] + oy * n3[1] + oz * n3[2]) / (l0 * l1) < FLIP_COS) return true;
    }
    return false;
  };
  const snap = () => {
    const tri = [], tk = [];
    for (let f = 0; f < nt; f++) if (live[f]) { tri.push(F[f * 3], F[f * 3 + 1], F[f * 3 + 2]); tk.push(FK[f]); }
    outs.push(finish(P, tri, tk, colorOf));
  };
  for (;;) {
    while (ti < targets.length && (faces <= targets[ti] || !heap.length)) { snap(); ti++; }
    if (ti >= targets.length) break;
    const h = pop();
    const u = hu[h], v = hv[h];
    if (dead[u] || dead[v] || hs[h] !== ver[u] || ht[h] !== ver[v]) continue;
    const x = hx[h], y = hy[h], z = hz[h];
    if (flips(u, v, x, y, z) || flips(v, u, x, y, z)) continue;
    // Collapse u into v.
    P[v * 3] = x; P[v * 3 + 1] = y; P[v * 3 + 2] = z;
    for (let k = 0; k < 10; k++) Q[v * 10 + k] += Q[u * 10 + k];
    for (const f of vf[u]) {
      if (!live[f]) continue;
      const a = F[f * 3], b = F[f * 3 + 1], c = F[f * 3 + 2];
      if (a === v || b === v || c === v) { live[f] = 0; faces--; continue; }
      if (a === u) F[f * 3] = v; else if (b === u) F[f * 3 + 1] = v; else F[f * 3 + 2] = v;
      vf[v].push(f);
    }
    for (let k = 0; k < 32; k++) {
      const eu = attr.get(u * 32 + k);
      if (!eu) continue;
      const ev = attr.get(v * 32 + k);
      if (ev) for (let j = 0; j < 4; j++) ev[j] += eu[j];
      else attr.set(v * 32 + k, eu);
    }
    dead[u] = 1; vf[u] = [];
    ver[v]++;
    const keep = [];
    for (const f of vf[v]) if (live[f]) keep.push(f);
    vf[v] = keep;
    // Only v's quadric changed: re-queue its edges (the rest stay valid;
    // a flip is checked again when an edge comes off the heap).
    for (const f of keep) for (let j = 0; j < 3; j++) {
      const p = F[f * 3 + j], q = F[f * 3 + (j + 1) % 3];
      if (p === v || q === v) push(p, q);
    }
    if (heap.length > 8 * (edges.size + 1024)) {
      // Drop stale entries now and then (memory).
      const ids = heap.filter((i) => !dead[hu[i]] && !dead[hv[i]] && hs[i] === ver[hu[i]] && ht[i] === ver[hv[i]]);
      const nh = [], nc = [], nu = [], nvv = [], nx = [], ny = [], nz = [], ns = [], ntt = [];
      for (const i of ids) { nh.push(nc.length); nc.push(hc[i]); nu.push(hu[i]); nvv.push(hv[i]); nx.push(hx[i]); ny.push(hy[i]); nz.push(hz[i]); ns.push(hs[i]); ntt.push(ht[i]); }
      hc = nc; hu = nu; hv = nvv; hx = nx; hy = ny; hz = nz; hs = ns; ht = ntt;
      heap = [];
      hk = [];
      for (const id of nh) {
        heap.push(id);
        hk.push(hc[id]);
        let i = heap.length - 1;
        while (i > 0) { const p = (i - 1) >> 1; if (!less(i, p)) break; swap(i, p); i = p; }
      }
    }
  }
  return outs;
}

function finish(P, tri, tk, colorOf) {
  const nt = tri.length / 3, n = P.length / 3;
  const Fn = new Float32Array(nt * 3), U = new Float32Array(nt * 3);
  const deg = new Int32Array(n + 1);
  for (let f = 0; f < nt; f++) {
    const a = tri[f * 3] * 3, b = tri[f * 3 + 1] * 3, c = tri[f * 3 + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    Fn[f * 3] = nx; Fn[f * 3 + 1] = ny; Fn[f * 3 + 2] = nz;
    U[f * 3] = nx / l; U[f * 3 + 1] = ny / l; U[f * 3 + 2] = nz / l;
    for (let j = 0; j < 3; j++) deg[tri[f * 3 + j] + 1]++;
  }
  for (let k = 0; k < n; k++) deg[k + 1] += deg[k];
  const inc = new Int32Array(deg[n]), fill = deg.slice(0, n);
  for (let f = 0; f < nt; f++) for (let j = 0; j < 3; j++) inc[fill[tri[f * 3 + j]]++] = f;
  const outP = [], outN = [], outC = [], outK = [], split = new Map(), out = new Array(tri.length);
  for (let f = 0; f < nt; f++) {
    for (let j = 0; j < 3; j++) {
      const k = tri[f * 3 + j];
      let x = 0, y = 0, z = 0;
      for (let q = deg[k]; q < deg[k + 1]; q++) {
        const g = inc[q];
        if ((tk[g] & 15) === (tk[f] & 15) && U[f * 3] * U[g * 3] + U[f * 3 + 1] * U[g * 3 + 1] + U[f * 3 + 2] * U[g * 3 + 2] >= CREASE) { x += Fn[g * 3]; y += Fn[g * 3 + 1]; z += Fn[g * 3 + 2]; }
      }
      let l = Math.hypot(x, y, z);
      if (l < 1e-12) { x = U[f * 3]; y = U[f * 3 + 1]; z = U[f * 3 + 2]; l = Math.hypot(x, y, z) || 1; }
      x /= l; y /= l; z /= l;
      const key = (k * 32 + tk[f]) * 1e6 + Math.round((x + 1) * 49) * 1e4 + Math.round((y + 1) * 49) * 100 + Math.round((z + 1) * 49);
      let v = split.get(key);
      if (v === undefined) {
        v = outK.length;
        split.set(key, v);
        const c = colorOf(k, tk[f]);
        outP.push(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]);
        outC.push(c[0] / c[3], c[1] / c[3], c[2] / c[3]);
        outN.push(x, y, z);
        outK.push(tk[f] & 15);
      }
      out[f * 3 + j] = v;
    }
  }
  const m = outK.length;
  return { position: Float32Array.from(outP), normal: Float32Array.from(outN), color: Float32Array.from(outC), cls: Float32Array.from(outK),
    index: m > 65535 ? Uint32Array.from(out) : Uint16Array.from(out) };
}

/**
 * Reduce `parts` to at most `target` triangles by edge collapse (quadric
 * error, no flipped faces, borders and class seams kept). Deterministic.
 */
export function collapseLod(parts, target) {
  return collapse(gather(parts), [target])[0];
}

/** The same, one pass for several falling targets (each level continues the last). */
export function collapseLevels(parts, targets) {
  return collapse(gather(parts), targets);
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
// The lighter levels are one draw each, but the parts are reduced apart and
// then merged: lamps and wheels are small next to the body, so in one pool
// the lamps were the first thing collapsed away (0.58: a car lost its lamps
// past 28 m) and the wheels went hollow. Shares of each level's target:
const LAMP_SHARE = 0.07, WHEEL_SHARE = 0.16;
function merged(parts) {
  const g = gather(parts);
  const n = g.cls.length;
  return { position: g.pos, normal: g.nor, color: g.col, cls: g.cls, index: n > 65535 ? g.idx : Uint16Array.from(g.idx) };
}
const LEVELS = [LAB_MID_TRIS, LAB_LOW_TRIS, LAB_FAR_TRIS];
// A coarser body bulges over flush lamps (the tail lamps were covered at
// the Low and distant levels), so the lamp lenses stand off it a little,
// along their normals: under the body's own error at each level (m).
const LAMP_LIFT = [0.005, 0.015, 0.03];
function lift(m, d) {
  for (let i = 0; i < m.position.length; i++) m.position[i] += m.normal[i] * d;
  return m;
}
// The lighter levels' wheels, built round instead of collapsed. Collapsing
// a 2,000 to 3,000 triangle wheel (tire, rim, spokes, hub) down to 20 to
// 100 triangles left a few spikes (Low graphics draws the 40-triangle wheel
// on every close traffic car but one: the owner's "triangles" complaint).
// A tire of `s` sides with smooth normals round the tread, a sidewall ring
// in the tire's color down to the rim, and the rim as a flat disc in the
// rim's color, fitted to the source wheel (radius, width, rim radius, the
// tire and rim colors, which side faces out). Triangles: 5s - 2, or 3s - 2
// without the sidewall ring at the smallest budgets.
const TIRE = 5, ALLOY = 6;
export function roundWheel(wheel, budget, { disc = true, sides: fixedSides = 0 } = {}) {
  const P = wheel.position, C = wheel.color, K = wheel.cls, n = P.length / 3;
  let R = 0, z0 = Infinity, z1 = -Infinity, rimR = 0;
  const tire = [0, 0, 0, 0], rim = [0, 0, 0, 0];
  let rimZ = 0, rimN = 0;
  for (let i = 0; i < n; i++) {
    const r = Math.hypot(P[i * 3], P[i * 3 + 1]), z = P[i * 3 + 2];
    if (r > R) R = r;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
    const k = K ? K[i] : r > R * 0.8 ? TIRE : ALLOY;
    const acc = k === TIRE ? tire : k === ALLOY ? rim : null;
    if (!acc) continue;
    acc[0] += C[i * 3]; acc[1] += C[i * 3 + 1]; acc[2] += C[i * 3 + 2]; acc[3]++;
    if (k === ALLOY) { rimZ += z; rimN++; if (r > rimR) rimR = r; }
  }
  for (const a of [tire, rim]) for (let j = 0; j < 3; j++) a[j] /= Math.max(1, a[3]);
  if (!rim[3]) { rim[0] = rim[1] = rim[2] = 0.35; }
  if (!rimR || rimR > R * 0.92) rimR = R * 0.68;
  // The rim's side faces out (+z for a wheel as modeled).
  const out = rimN && rimZ / rimN < (z0 + z1) / 2 ? -1 : 1;
  const zo = out > 0 ? z1 : z0, zi = out > 0 ? z0 : z1;
  // Colors as the wheel is seen from the side: the area-weighted mean of the
  // faces looking out, inside the rim radius (spokes, hub, brake and the
  // gaps between them) and outside it (the sidewall). A plain mean of the
  // rim's vertices turned a dark wheel with red accents brown.
  const I = wheel.index, seen = [[0, 0, 0, 0], [0, 0, 0, 0]];
  if (I) for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const area = Math.hypot(nx, ny, nz) / 2;
    if (!(area > 0) || (nz * out) / (2 * area) < 0.3) continue;
    const r = Math.hypot((P[a] + P[b] + P[c]) / 3, (P[a + 1] + P[b + 1] + P[c + 1]) / 3);
    const acc = seen[r > rimR ? 0 : 1];
    for (let j = 0; j < 3; j++) acc[j] += (area * (C[a + j] + C[b + j] + C[c + j])) / 3;
    acc[3] += area;
  }
  const side = seen[0][3] > 0 ? seen[0].map((x) => x / seen[0][3]) : tire;
  // Spokes cover only part of the rim's disc: the rest shows the dark
  // brake and the gaps behind them, taken here in the tire's color.
  const discA = Math.PI * rimR * rimR, cover = Math.min(seen[1][3], discA);
  if (cover > 0) for (let j = 0; j < 3; j++) rim[j] = (seen[1][j] * (cover / seen[1][3]) + (discA - cover) * tire[j]) / discA;
  // Three shapes by budget: from 60 triangles a sidewall ring in the tire's
  // color and a rim disc (5s - 2); from 30 a fan from a rim-colored hub to
  // tire-colored edges (3s: the tire reads as a dark rim round a lighter
  // center, with twice the sides of the ring shape); below that a plain
  // disc (3s - 2). Sides fit the budget (the ring 1.1 times it: the caller
  // hands the extra back from the body, the level total stays).
  const ring = budget >= 60, fan = !ring && budget >= 30;
  const room = ring ? budget * 1.1 : budget;
  const per = ring ? 5 : 3, fixed = ring || !fan ? 2 : 0;
  let sides = 5;
  while (per * (sides + 1) - fixed <= room) sides++;
  if (fixedSides) sides = fixedSides;
  const pos = [], nor = [], col = [], cls = [], idx = [];
  const vert = (x, y, z, nx, ny, nz, c, k) => {
    pos.push(x, y, z); nor.push(nx, ny, nz); col.push(c[0], c[1], c[2]); cls.push(k);
    return cls.length - 1;
  };
  const tread = [], wall = [], face = [];
  for (let j = 0; j < sides; j++) {
    const a = (2 * Math.PI * j) / sides, x = Math.cos(a), y = Math.sin(a);
    tread.push([vert(R * x, R * y, zi, x, y, 0, tire, TIRE), vert(R * x, R * y, zo, x, y, 0, tire, TIRE)]);
    if (ring) wall.push([vert(R * x, R * y, zo, 0, 0, out, side, TIRE), vert(rimR * x, rimR * y, zo, 0, 0, out, side, TIRE)]);
    if (disc) face.push(ring ? vert(rimR * x, rimR * y, zo, 0, 0, out, rim, ALLOY) : vert(R * x, R * y, zo, 0, 0, out, fan ? side : rim, fan ? TIRE : ALLOY));
  }
  // Winding: faces point out (tread away from the axle, caps along `out`).
  const tri = (a, b, c) => (out > 0 ? idx.push(a, b, c) : idx.push(a, c, b));
  for (let j = 0; j < sides; j++) {
    const k = (j + 1) % sides;
    const [a0, a1] = tread[j], [b0, b1] = tread[k];
    if (out > 0) idx.push(a0, b0, b1, a0, b1, a1); else idx.push(a0, b1, b0, a0, a1, b1);
    if (ring) { const [o0, i0] = wall[j], [o1, i1] = wall[k]; tri(o0, o1, i1); tri(o0, i1, i0); }
  }
  if (disc && fan) {
    const hub = vert(0, 0, zo, 0, 0, out, rim, ALLOY);
    for (let j = 0; j < sides; j++) tri(hub, face[j], face[(j + 1) % sides]);
  } else if (disc) for (let j = 1; j < sides - 1; j++) tri(face[0], face[j], face[j + 1]);
  return { position: Float32Array.from(pos), normal: Float32Array.from(nor), color: Float32Array.from(col), cls: Float32Array.from(cls), index: Uint16Array.from(idx) };
}

// The near wheel (Low's closest car, traffic inside the L0 range): the
// tire is built round (NEAR_TIRE_SIDES, tread and sidewall ring) and only
// the rim, spokes and hub are collapsed into what is left of the budget, so
// the outline stays a circle while the spoke design is kept (collapsing
// the whole wheel left a polygon outline).
const NEAR_TIRE_SIDES = 24;
export function nearWheel(wheel, budget) {
  const tire = roundWheel(wheel, budget, { disc: false, sides: NEAR_TIRE_SIDES });
  const K = wheel.cls, I = wheel.index, keep = [];
  for (let t = 0; t < I.length; t += 3) if (!K || K[I[t]] !== TIRE) keep.push(I[t], I[t + 1], I[t + 2]);
  const rim = collapseLod([{ ...wheel, index: Uint32Array.from(keep) }], budget - tire.index.length / 3);
  return merged([rim, tire]);
}

// The Low and distant levels can draw a lamp from its outline instead of
// its collapse. A thin lamp strip collapsed to a few triangles shrank to a
// sliver, often under the coarser body (Kestrel: the head lamps all but
// vanished past 30 m, Codex review 2026-12-21). For each flat lamp island
// (normals mostly agree, convex outline seen along the mean normal close to
// the lamp's own area) the outline is trimmed to the triangles the collapse
// gave that island (smallest corner first), moved clear of the level's body
// and fanned. It replaces the collapse only where a street camera sees
// clearly more lamp: the triangle count never grows, and wrap-around tails,
// marker rows and lamps the collapse already kept stay as they were.
// Build time only; deterministic.
const FLAT_NORMAL = 0.6, FLAT_FILL = 1.25, OUTLINE_GAIN = 1.15;
function lampIslands(lamps) {
  const g = gather([lamps]);
  const P = g.pos, I = g.idx, nv = P.length / 3;
  const root = new Int32Array(nv);
  for (let i = 0; i < nv; i++) root[i] = i;
  const find = (i) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; };
  const join = (a, b) => { a = find(a); b = find(b); if (a !== b) root[Math.max(a, b)] = Math.min(a, b); };
  const seen = new Map();
  for (let i = 0; i < nv; i++) {
    const key = Math.round(P[i * 3] * 500) + ',' + Math.round(P[i * 3 + 1] * 500) + ',' + Math.round(P[i * 3 + 2] * 500);
    if (seen.has(key)) join(i, seen.get(key)); else seen.set(key, i);
  }
  for (let t = 0; t < I.length; t += 3) { join(I[t], I[t + 1]); join(I[t], I[t + 2]); }
  const isl = new Map();
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const ar = Math.hypot(nx, ny, nz) / 2;
    const r = find(I[t]);
    let s = isl.get(r);
    if (!s) isl.set(r, (s = { r, area: 0, n: [0, 0, 0], col: [0, 0, 0], verts: new Set(), lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] }));
    s.area += ar; s.n[0] += nx / 2; s.n[1] += ny / 2; s.n[2] += nz / 2;
    for (const k of [I[t], I[t + 1], I[t + 2]]) {
      s.verts.add(k);
      for (let j = 0; j < 3; j++) {
        s.col[j] += (g.col[k * 3 + j] * ar) / 3;
        s.lo[j] = Math.min(s.lo[j], P[k * 3 + j]); s.hi[j] = Math.max(s.hi[j], P[k * 3 + j]);
      }
    }
  }
  const flat = [];
  for (const s of [...isl.values()].sort((a, b) => b.area - a.area || a.r - b.r)) {
    const nl = Math.hypot(...s.n);
    if (!(s.area > 1e-6) || nl < FLAT_NORMAL * s.area) continue;
    const n = s.n.map((v) => v / nl);
    const ax = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u = [n[1] * ax[2] - n[2] * ax[1], n[2] * ax[0] - n[0] * ax[2], n[0] * ax[1] - n[1] * ax[0]];
    const ul = Math.hypot(...u); u[0] /= ul; u[1] /= ul; u[2] /= ul;
    const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    const pts = [...s.verts].sort((a, b) => a - b).map((k) => {
      const x = P[k * 3], y = P[k * 3 + 1], z = P[k * 3 + 2];
      return { k, a: x * u[0] + y * u[1] + z * u[2], b: x * v[0] + y * v[1] + z * v[2] };
    }).sort((p, q) => p.a - q.a || p.b - q.b || p.k - q.k);
    // Convex outline (monotone chain), counter-clockwise around n.
    const lo = [], hi = [];
    for (const p of pts) { while (lo.length > 1 && cross2(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (hi.length > 1 && cross2(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); }
    const hull = lo.slice(0, -1).concat(hi.slice(0, -1));
    if (hull.length < 3) continue;
    let hullArea = 0;
    for (let i = 1; i < hull.length - 1; i++) hullArea += cross2(hull[0], hull[i], hull[i + 1]) / 2;
    if (hullArea > FLAT_FILL * nl) continue;
    // Seen from a street camera: straight ahead or behind (or from the side
    // for a side lamp), a little from above.
    const side = Math.abs(n[2]) > Math.abs(n[0]);
    const view = side ? [0, 0.1, Math.sign(n[2])] : [Math.sign(n[0]), 0.1, 0];
    const vl = Math.hypot(...view);
    flat.push({ ...s, n, hull, view: view.map((x) => x / vl), corners: hull.map((p) => [P[p.k * 3], P[p.k * 3 + 1], P[p.k * 3 + 2]]) });
  }
  return flat;
}
const cross2 = (o, p, q) => (p.a - o.a) * (q.b - o.b) - (p.b - o.b) * (q.a - o.a);

// Area of triangles `tris` (flat list of 9 numbers each) a camera along
// `view` sees past `body`, from 10 samples per triangle.
const SEE = [];
for (let p = 0; p < 4; p++) for (let q = 0; q < 4 - p; q++) SEE.push([(p + 1 / 3) / 4, (q + 1 / 3) / 4]);
function seenArea(tris, view, body) {
  let seen = 0;
  const o = [0, 0, 0];
  for (let t = 0; t < tris.length; t += 9) {
    const ux = tris[t + 3] - tris[t], uy = tris[t + 4] - tris[t + 1], uz = tris[t + 5] - tris[t + 2];
    const vx = tris[t + 6] - tris[t], vy = tris[t + 7] - tris[t + 1], vz = tris[t + 8] - tris[t + 2];
    const area = ((uy * vz - uz * vy) * view[0] + (uz * vx - ux * vz) * view[1] + (ux * vy - uy * vx) * view[2]) / 2;
    if (area <= 0) continue;
    let hits = 0;
    for (const [e, f] of SEE) {
      o[0] = tris[t] + ux * e + vx * f; o[1] = tris[t + 1] + uy * e + vy * f; o[2] = tris[t + 2] + uz * e + vz * f;
      if (rayToBody(o, view, body) > 1) hits++;
    }
    seen += (area * hits) / SEE.length;
  }
  return seen;
}

// Distance along `d` from `o` to the nearest body triangle (Infinity if none).
function rayToBody(o, d, body) {
  const BP = body.position, BI = body.index;
  let best = Infinity;
  for (let t = 0; t < BI.length; t += 3) {
    const a = BI[t] * 3, b = BI[t + 1] * 3, c = BI[t + 2] * 3;
    const e1x = BP[b] - BP[a], e1y = BP[b + 1] - BP[a + 1], e1z = BP[b + 2] - BP[a + 2];
    const e2x = BP[c] - BP[a], e2y = BP[c + 1] - BP[a + 1], e2z = BP[c + 2] - BP[a + 2];
    const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) continue;
    const sx = o[0] - BP[a], sy = o[1] - BP[a + 1], sz = o[2] - BP[a + 2];
    const u = (sx * px + sy * py + sz * pz) / det;
    if (u < 0 || u > 1) continue;
    const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
    const v = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
    if (v < 0 || u + v > 1) continue;
    const dist = (e2x * qx + e2y * qy + e2z * qz) / det;
    if (dist > 0 && dist < best) best = dist;
  }
  return best;
}

// One level's lamps: the collapse `lamp`, with each flat island whose
// outline (same triangle count) is seen clearly better swapped in.
function levelLamps(lamp, islands, body, d) {
  lift(lamp, d);
  const P = lamp.position, I = lamp.index, own = new Int32Array(I.length / 3).fill(-1);
  // The level's box stays as it was: the review studio and the gameplay
  // views frame a car by it, so a lamp moved past the old outline would move
  // every camera that frames this car.
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const Q of [P, body.position]) for (let i = 0; i < Q.length; i++) { lo[i % 3] = Math.min(lo[i % 3], Q[i]); hi[i % 3] = Math.max(hi[i % 3], Q[i]); }
  for (let t = 0; t < I.length; t += 3) {
    const c = [0, 1, 2].map((j) => (P[I[t] * 3 + j] + P[I[t + 1] * 3 + j] + P[I[t + 2] * 3 + j]) / 3);
    own[t / 3] = islands.findIndex((s) => c.every((x, j) => x >= s.lo[j] - 0.01 && x <= s.hi[j] + 0.01));
  }
  const pos = [], nor = [], col = [], cls = [], idx = [], drop = new Set();
  islands.forEach((s, w) => {
    const mine = [];
    for (let t = 0; t < I.length; t += 3) if (own[t / 3] === w) for (let j = 0; j < 3; j++) mine.push(P[I[t + j] * 3], P[I[t + j] * 3 + 1], P[I[t + j] * 3 + 2]);
    const k = mine.length / 9;
    if (!k) return;
    const hull = s.hull.map((p, h) => ({ ...p, h }));
    while (hull.length > k + 2) {
      let w2 = 0, wa = Infinity;
      for (let i = 0; i < hull.length; i++) {
        const ar = Math.abs(cross2(hull[(i + hull.length - 1) % hull.length], hull[i], hull[(i + 1) % hull.length]));
        if (ar < wa) { wa = ar; w2 = i; }
      }
      hull.splice(w2, 1);
    }
    const position = Float32Array.from(hull.flatMap((p) => s.corners[p.h]));
    const normal = Float32Array.from(hull.flatMap(() => s.n));
    clearOfBody(lift({ position, normal }, d), body, 0.08);
    for (let i = 0; i < position.length; i++) position[i] = Math.min(hi[i % 3], Math.max(lo[i % 3], position[i]));
    const fan = [];
    for (let i = 1; i < hull.length - 1; i++) for (const h of [0, i, i + 1]) fan.push(position[h * 3], position[h * 3 + 1], position[h * 3 + 2]);
    if (seenArea(fan, s.view, body) < OUTLINE_GAIN * seenArea(mine, s.view, body) + 1e-5) return;
    for (let t = 0; t < I.length; t += 3) if (own[t / 3] === w) drop.add(t);
    const base = pos.length / 3, c = s.col.map((x) => x / s.area);
    for (let h = 0; h < hull.length; h++) { pos.push(position[h * 3], position[h * 3 + 1], position[h * 3 + 2]); nor.push(...s.n); col.push(...c); cls.push(GLOW); }
    for (let i = 1; i < hull.length - 1; i++) idx.push(base, base + i, base + i + 1);
  });
  if (!drop.size) return lamp;
  const keep = [];
  for (let t = 0; t < I.length; t += 3) if (!drop.has(t)) keep.push(I[t], I[t + 1], I[t + 2]);
  return merged([{ ...lamp, index: Uint32Array.from(keep) },
    { position: Float32Array.from(pos), normal: Float32Array.from(nor), color: Float32Array.from(col), cls: Float32Array.from(cls), index: Uint32Array.from(idx) }]);
}

// The coarser body closes the pocket a lamp is set into (the Kestrel's head
// lamps sat up to 6 cm under the distant body). Each outline corner whose
// outward ray meets the level's body within `cap` m moves out past it
// (+4 mm). Hits further out are other parts of the car, not the pocket.
function clearOfBody(lamp, body, cap) {
  const LP = lamp.position, LN = lamp.normal, o = [0, 0, 0], d = [0, 0, 0];
  for (let i = 0; i < LP.length; i += 3) {
    for (let j = 0; j < 3; j++) { o[j] = LP[i + j]; d[j] = LN[i + j]; }
    const best = rayToBody(o, d, body);
    if (best <= cap) { const m = best + 0.004; for (let j = 0; j < 3; j++) LP[i + j] += d[j] * m; }
  }
  return lamp;
}

// Check bands and other rows of small dark squares along the flanks (the
// taxi: 30 squares a side, about 12 cm each) collapsed to a few stray
// triangles at the Low and distant levels, so the band vanished (D
// 2026-12-22, taxi). Each cluster of small flat trim or livery squares
// facing sideways is drawn there as one band: the rectangle around the
// cluster in its plane, in its average shade. When the squares fill the
// band (black and white checks) it keeps their color; when they are dark
// squares on the paint, it is the paint darkened by their share. Two
// triangles per band, reserved from the body.
const DECAL_AREA = 0.015, DECAL_MIN = 6, DECAL_GAP = 0.06, DECAL_ASPECT = 4;
function decalBands(body) {
  const P = body.position, I = body.index, K = body.cls, C = body.color;
  if (!K) return [];
  // Small flat islands of dark trim or livery (each square its own island;
  // corners welded to 1 mm).
  const isDecal = (k) => k === 1 || k === 2;
  const nv = P.length / 3, root = new Int32Array(nv);
  for (let i = 0; i < nv; i++) root[i] = i;
  const find = (i) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; };
  const join = (a, b) => { a = find(a); b = find(b); if (a !== b) root[Math.max(a, b)] = Math.min(a, b); };
  const weld = new Map();
  for (let t = 0; t < I.length; t += 3) {
    if (!isDecal(K[I[t]])) continue;
    for (let j = 0; j < 3; j++) {
      const k = I[t + j], key = Math.round(P[k * 3] * 1000) + ',' + Math.round(P[k * 3 + 1] * 1000) + ',' + Math.round(P[k * 3 + 2] * 1000);
      if (weld.has(key)) join(k, weld.get(key)); else weld.set(key, k);
    }
    join(I[t], I[t + 1]); join(I[t], I[t + 2]);
  }
  const isl = new Map();
  for (let t = 0; t < I.length; t += 3) {
    if (!isDecal(K[I[t]])) continue;
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, ar = Math.hypot(nx, ny, nz) / 2;
    const r = find(I[t]);
    let s = isl.get(r);
    if (!s) isl.set(r, (s = { r, area: 0, n: [0, 0, 0], col: [0, 0, 0], verts: new Set(), lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] }));
    s.area += ar; s.n[0] += nx / 2; s.n[1] += ny / 2; s.n[2] += nz / 2;
    for (const k of [I[t], I[t + 1], I[t + 2]]) {
      s.verts.add(k);
      for (let j = 0; j < 3; j++) { s.col[j] += (C[k * 3 + j] * ar) / 3; s.lo[j] = Math.min(s.lo[j], P[k * 3 + j]); s.hi[j] = Math.max(s.hi[j], P[k * 3 + j]); }
    }
  }
  const sq = [...isl.values()].filter((s) => s.area > 1e-6 && s.area < DECAL_AREA && Math.hypot(...s.n) > 0.9 * s.area).sort((a, b) => a.r - b.r);
  for (const s of sq) { const l = Math.hypot(...s.n); s.u = s.n.map((x) => x / l); }
  // Clusters: same facing, gaps under DECAL_GAP.
  const grp = sq.map((_, i) => i);
  const gf = (i) => { while (grp[i] !== i) i = grp[i] = grp[grp[i]]; return i; };
  for (let i = 0; i < sq.length; i++) for (let j = i + 1; j < sq.length; j++) {
    const A = sq[i], B2 = sq[j];
    if (A.u[0] * B2.u[0] + A.u[1] * B2.u[1] + A.u[2] * B2.u[2] < 0.9) continue;
    let gap = 0;
    for (let k = 0; k < 3; k++) gap = Math.max(gap, A.lo[k] - B2.hi[k], B2.lo[k] - A.hi[k]);
    if (gap < DECAL_GAP) { const x = gf(i), y = gf(j); if (x !== y) grp[Math.max(x, y)] = Math.min(x, y); }
  }
  const clusters = new Map();
  sq.forEach((s, i) => { const g = gf(i); if (!clusters.has(g)) clusters.set(g, []); clusters.get(g).push(s); });
  const bands = [];
  for (const list of clusters.values()) {
    if (list.length < DECAL_MIN) continue;
    const nSum = [0, 0, 0], col = [0, 0, 0], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    let area = 0;
    const verts = [];
    for (const s of list) {
      area += s.area;
      for (let j = 0; j < 3; j++) { nSum[j] += s.n[j]; col[j] += s.col[j]; lo[j] = Math.min(lo[j], s.lo[j]); hi[j] = Math.max(hi[j], s.hi[j]); }
      for (const k of s.verts) verts.push(k);
    }
    const nl = Math.hypot(...nSum), n = nSum.map((v) => v / nl);
    // On the flanks only: rows of slats in a grille or a vent read as
    // openings, not as paint, and stay with the collapse.
    if (Math.abs(n[2]) < 0.8) continue;
    const ax = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u = [n[1] * ax[2] - n[2] * ax[1], n[2] * ax[0] - n[0] * ax[2], n[0] * ax[1] - n[1] * ax[0]];
    const ul = Math.hypot(...u); u[0] /= ul; u[1] /= ul; u[2] /= ul;
    const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    const pts = verts.sort((a, b) => a - b).map((k) => ({ k, a: P[k * 3] * u[0] + P[k * 3 + 1] * u[1] + P[k * 3 + 2] * u[2], b: P[k * 3] * v[0] + P[k * 3 + 1] * v[1] + P[k * 3 + 2] * v[2] }));
    const sa = pts.reduce((q, p) => [Math.min(q[0], p.a), Math.max(q[1], p.a), Math.min(q[2], p.b), Math.max(q[3], p.b)], [Infinity, -Infinity, Infinity, -Infinity]);
    const w = sa[1] - sa[0], h = sa[3] - sa[2];
    // A band is long and thin; a grille or a vent grid is left to the collapse.
    if (!(Math.min(w, h) > 0) || Math.max(w, h) < DECAL_ASPECT * Math.min(w, h)) continue;
    const fill = Math.min(1, area / (w * h));
    const want = [[sa[0], sa[2]], [sa[1], sa[2]], [sa[1], sa[3]], [sa[0], sa[3]]];
    const corners = want.map(([wa, wb]) => {
      let best = pts[0], bd = Infinity;
      for (const p of pts) { const d = (p.a - wa) ** 2 + (p.b - wb) ** 2; if (d < bd) { bd = d; best = p; } }
      const depth = P[best.k * 3] * n[0] + P[best.k * 3 + 1] * n[1] + P[best.k * 3 + 2] * n[2];
      return [0, 1, 2].map((j) => wa * u[j] + wb * v[j] + depth * n[j]);
    });
    const avg = col.map((x) => x / area);
    // Squares that fill the band keep their own shade (class LIVERY); sparse
    // dark squares darken the paint instead (class PAINT multiplies by it).
    const luma = 0.2126 * avg[0] + 0.7152 * avg[1] + 0.0722 * avg[2];
    const shade = fill > 0.85 ? avg : Array(3).fill(1 - fill + fill * luma);
    bands.push({ lo, hi, n, corners, color: shade, cls: fill > 0.85 ? 1 : 0 });
  }
  return bands;
}

// A level's body with each band's stray livery triangles removed and the
// band drawn over it (lifted 4 mm, moved clear of the body, kept inside the
// level's box).
function bandLevel(B, bands) {
  if (!bands.length) return B;
  const P = B.position, I = B.index, K = B.cls, keep = [];
  const inBand = (t) => {
    if (K[I[t]] !== 1 && K[I[t]] !== 2) return false;
    const c = [0, 1, 2].map((j) => (P[I[t] * 3 + j] + P[I[t + 1] * 3 + j] + P[I[t + 2] * 3 + j]) / 3);
    return bands.some((b) => c.every((x, j) => x >= b.lo[j] - 0.01 && x <= b.hi[j] + 0.01));
  };
  for (let t = 0; t < I.length; t += 3) if (!inBand(t)) keep.push(I[t], I[t + 1], I[t + 2]);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i++) { lo[i % 3] = Math.min(lo[i % 3], P[i]); hi[i % 3] = Math.max(hi[i % 3], P[i]); }
  const pos = [], nor = [], col = [], cls = [], idx = [];
  for (const b of bands) {
    const position = Float32Array.from(b.corners.flat()), normal = Float32Array.from(b.corners.flatMap(() => b.n));
    clearOfBody(lift({ position, normal }, 0.004), { position: P, index: Uint32Array.from(keep) }, 0.08);
    for (let i = 0; i < position.length; i++) position[i] = Math.min(hi[i % 3], Math.max(lo[i % 3], position[i]));
    const base = pos.length / 3;
    for (let h = 0; h < 4; h++) { pos.push(position[h * 3], position[h * 3 + 1], position[h * 3 + 2]); nor.push(...b.n); col.push(...b.color); cls.push(b.cls); }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return merged([{ ...B, index: Uint32Array.from(keep) },
    { position: Float32Array.from(pos), normal: Float32Array.from(nor), color: Float32Array.from(col), cls: Float32Array.from(cls), index: Uint32Array.from(idx) }]);
}

export function reduceFleet({ body, glass, lamps, wheel, at }) {
  const lampN = LEVELS.map((t) => Math.round(t * LAMP_SHARE)), wheelN = LEVELS.map((t) => Math.floor((t * WHEEL_SHARE) / at.length));
  // One collapse per part for all its levels (each level continues the last,
  // so the near level is the same as a pass of its own): 0.58.22 ran the body
  // and the wheel down from full detail twice, most of a model's time.
  const W = wheelN.map((t) => roundWheel(wheel, t));
  // The body takes what the lamps and the round wheels leave of each level.
  // Bands of livery squares take two triangles each at Low and distant.
  const gb = gather([body]);
  const bands = decalBands({ position: gb.pos, index: gb.idx, cls: gb.cls, color: gb.col }), bandN = [0, 2 * bands.length, 2 * bands.length];
  const [near, ...B] = collapseLevels([body, glass], [LAB_NEAR_TRIS, ...LEVELS.map((t, i) => t - lampN[i] - bandN[i] - (W[i].index.length / 3) * at.length)]);
  for (const i of [1, 2]) B[i] = bandLevel(B[i], bands);
  // The medium level keeps a collapse of the lamps (182 triangles hold their
  // shape); the Low and distant levels draw their outlines.
  const Lp = collapseLevels([lamps], lampN), islands = lampIslands(lamps);
  // Lifted here (each level its own LAMP_LIFT), the medium one below.
  for (const i of [1, 2]) Lp[i] = levelLamps(Lp[i], islands, B[i], LAMP_LIFT[i]);
  const wheelNear = nearWheel(wheel, LAB_WHEEL_TRIS);
  const [mid, low, far] = LEVELS.map((t, i) => merged([B[i], i ? Lp[i] : lift(Lp[i], LAMP_LIFT[i]), { ...W[i], at }]));
  return { near, wheel: wheelNear, mid, low, far };
}
