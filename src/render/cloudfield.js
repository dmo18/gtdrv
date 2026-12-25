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
function valueLayer(rng, n, px, py = px) {
  const g = new Float32Array(px * py);
  for (let i = 0; i < g.length; i++) g[i] = rng.next();
  const out = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    const fy = (y / n) * py, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
    const r0 = (y0 % py) * px, r1 = ((y0 + 1) % py) * px;
    for (let x = 0; x < n; x++) {
      const fx = (x / n) * px, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
      const c0 = x0 % px, c1 = (x0 + 1) % px;
      const a = g[r0 + c0] + (g[r0 + c1] - g[r0 + c0]) * sx;
      const b = g[r1 + c0] + (g[r1 + c1] - g[r1 + c0]) * sx;
      out[y * n + x] = a + (b - a) * sy;
    }
  }
  return out;
}

// Cell noise: 1 at a cell's own point, falling to 0 a cell away (round lumps).
function cellLayer(rng, n, p) {
  const jx = lattice(rng, p), jy = lattice(rng, p);
  const out = new Float32Array(n * n);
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
      out[y * n + x] = v < 0 ? 0 : v;
    }
  }
  return out;
}

function stretch(a) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < a.length; i++) { if (a[i] < lo) lo = a[i]; if (a[i] > hi) hi = a[i]; }
  const k = 1 / (hi - lo || 1);
  for (let i = 0; i < a.length; i++) a[i] = (a[i] - lo) * k;
  return a;
}

// RGBA bytes, n by n.
export function buildCloudField(n = CLOUD_FIELD_SIZE, seed = 1987) {
  const rng = createRng(seed);
  const px = n * n;
  // Cumulus shape.
  const c1 = cellLayer(rng, n, 6), c2 = cellLayer(rng, n, 13), c3 = cellLayer(rng, n, 27);
  const v1 = valueLayer(rng, n, 4), v2 = valueLayer(rng, n, 8), v3 = valueLayer(rng, n, 16), v4 = valueLayer(rng, n, 32);
  const shape = new Float32Array(px);
  for (let i = 0; i < px; i++) {
    const lumps = c1[i] * 0.55 + c2[i] * 0.3 + c3[i] * 0.15;
    const soft = v1[i] * 0.5 + v2[i] * 0.27 + v3[i] * 0.15 + v4[i] * 0.08;
    shape[i] = lumps * 0.62 + soft * 0.5;
  }
  stretch(shape);
  // Edge detail.
  const d1 = cellLayer(rng, n, 10), d2 = cellLayer(rng, n, 21), d3 = cellLayer(rng, n, 43);
  const detail = new Float32Array(px);
  for (let i = 0; i < px; i++) detail[i] = d1[i] * 0.5 + d2[i] * 0.32 + d3[i] * 0.18;
  stretch(detail);
  // Cirrus: noise stretched along x, in patches.
  const w1 = valueLayer(rng, n, 2, 14), w2 = valueLayer(rng, n, 5, 30), w3 = valueLayer(rng, n, 11, 62);
  const patch = valueLayer(rng, n, 3);
  const wisp = new Float32Array(px);
  for (let i = 0; i < px; i++) {
    const f = w1[i] * 0.5 + w2[i] * 0.32 + w3[i] * 0.18;
    const v = f - 0.42;
    wisp[i] = v > 0 ? v * (0.2 + 0.8 * patch[i]) : 0;
  }
  stretch(wisp);
  const out = new Uint8Array(px * 4);
  for (let i = 0; i < px; i++) {
    out[i * 4] = Math.round(shape[i] * 255);
    out[i * 4 + 1] = Math.round(detail[i] * 255);
    out[i * 4 + 2] = Math.round(wisp[i] * 255);
    out[i * 4 + 3] = 255;
  }
  return out;
}
