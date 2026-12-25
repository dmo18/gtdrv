// The cloud field: one small tileable texture the sky dome reads instead of
// summing noise in the fragment shader. Pure numbers (no three.js, no DOM),
// seeded, built once at startup.
//   R  cumulus shape: rounded lumps (cell noise) broken up by soft noise
//   G  cauliflower detail that eats the cloud edges
//   B  cirrus: long thin wisps
//   A  unused (255)
// Every layer wraps on both axes, so the dome can repeat it.
import { createRng } from '../core/rng.js';

export const CLOUD_FIELD_SIZE = 256;

function lattice(rng, p) {
  const a = new Float32Array(p * p);
  for (let i = 0; i < a.length; i++) a[i] = rng.next();
  return a;
}

// Smooth value noise with `px` by `py` cells across the tile.
function valueLayer(rng, n, out, w, px, py = px) {
  const g = new Float32Array(px * py);
  for (let i = 0; i < g.length; i++) g[i] = rng.next();
  for (let y = 0; y < n; y++) {
    const fy = (y / n) * py, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
    const r0 = (y0 % py) * px, r1 = ((y0 + 1) % py) * px;
    for (let x = 0; x < n; x++) {
      const fx = (x / n) * px, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
      const c0 = x0 % px, c1 = (x0 + 1) % px;
      const a = g[r0 + c0] + (g[r0 + c1] - g[r0 + c0]) * sx;
      const b = g[r1 + c0] + (g[r1 + c1] - g[r1 + c0]) * sx;
      out[y * n + x] += w * (a + (b - a) * sy);
    }
  }
}

// Cell noise: 1 at a cell's own point, falling to 0 a cell away (round lumps).
function cellLayer(rng, n, out, w, p) {
  const jx = lattice(rng, p), jy = lattice(rng, p);
  for (let y = 0; y < n; y++) {
    const fy = (y / n) * p, cy = Math.floor(fy);
    for (let x = 0; x < n; x++) {
      const fx = (x / n) * p, cx = Math.floor(fx);
      let best = 9;
      for (let j = -1; j <= 1; j++) {
        const yy = cy + j, wy = ((yy % p) + p) % p;
        for (let i = -1; i <= 1; i++) {
          const xx = cx + i, k = wy * p + (((xx % p) + p) % p);
          const dx = xx + jx[k] - fx, dy = yy + jy[k] - fy;
          const d = dx * dx + dy * dy;
          if (d < best) best = d;
        }
      }
      const v = 1 - Math.sqrt(best);
      if (v > 0) out[y * n + x] += w * v;
    }
  }
}

function stretch(a) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < a.length; i++) { if (a[i] < lo) lo = a[i]; if (a[i] > hi) hi = a[i]; }
  const k = 1 / (hi - lo || 1);
  for (let i = 0; i < a.length; i++) a[i] = (a[i] - lo) * k;
  return a;
}

// RGBA bytes, n by n. Every layer adds into one of two scratch arrays, so
// the build leaves little behind for the garbage collector.
export function buildCloudField(n = CLOUD_FIELD_SIZE, seed = 1987) {
  const rng = createRng(seed);
  const px = n * n;
  const acc = new Float32Array(px), aux = new Float32Array(px);
  const out = new Uint8Array(px * 4);
  const store = (c) => {
    stretch(acc);
    for (let i = 0; i < px; i++) out[i * 4 + c] = Math.round(acc[i] * 255);
    acc.fill(0);
  };
  // Cumulus shape: lumps, then soft noise.
  cellLayer(rng, n, acc, 0.62 * 0.55, 6);
  cellLayer(rng, n, acc, 0.62 * 0.3, 13);
  cellLayer(rng, n, acc, 0.62 * 0.15, 27);
  valueLayer(rng, n, acc, 0.5 * 0.5, 4);
  valueLayer(rng, n, acc, 0.5 * 0.27, 8);
  valueLayer(rng, n, acc, 0.5 * 0.15, 16);
  valueLayer(rng, n, acc, 0.5 * 0.08, 32);
  store(0);
  // Edge detail.
  cellLayer(rng, n, acc, 0.5, 10);
  cellLayer(rng, n, acc, 0.32, 21);
  cellLayer(rng, n, acc, 0.18, 43);
  store(1);
  // Cirrus: noise stretched along x, in patches.
  valueLayer(rng, n, acc, 0.5, 2, 14);
  valueLayer(rng, n, acc, 0.32, 5, 30);
  valueLayer(rng, n, acc, 0.18, 11, 62);
  valueLayer(rng, n, aux, 1, 3);
  for (let i = 0; i < px; i++) {
    const v = acc[i] - 0.42;
    acc[i] = v > 0 ? v * (0.2 + 0.8 * aux[i]) : 0;
  }
  store(2);
  for (let i = 0; i < px; i++) out[i * 4 + 3] = 255;
  return out;
}
