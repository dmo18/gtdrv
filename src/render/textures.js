// Every surface picture in the game is painted here at load time onto
// canvases: no image files, nothing downloaded. Textures tile, are
// mipmapped and are shared by the whole city.
import * as THREE from 'three';
import { createRng } from '../core/rng.js';

const TAU = Math.PI * 2;

// Canvases made ready ahead of time by the texture worker, by size.
const ready = new Map();
let asked = null; // sizes asked for, while a test counts them
export function countCanvases(on) {
  const was = asked;
  asked = on ? [] : null;
  return was;
}
// In a worker the first read of every canvas waits for the page's main
// thread (Chrome sets up its memory there), which is busy with the city for
// seconds on a slow phone. The worker makes the canvases paintBase asks for
// and reads each once before the city starts; blank again, they paint the
// same pixels as new ones. One missing here only waits as before.
// [width, height, how many] (test/texload.test.js counts what paintBase asks for).
export const BASE_CANVASES = [[512, 512, 18], [256, 256, 11], [1024, 1024, 2], [128, 128, 4], [1024, 256, 2], [512, 128, 2]];
export function readyCanvases(sizes = BASE_CANVASES) {
  for (const [w, h, n] of sizes) {
    const key = w + ',' + h, list = ready.get(key) || [];
    for (let i = 0; i < n; i++) {
      const c = canvas(w, h), g = c.getContext('2d');
      g.fillRect(0, 0, 1, 1);
      g.getImageData(0, 0, 1, 1);
      g.clearRect(0, 0, 1, 1);
      list.push(c);
    }
    ready.set(key, list);
  }
}
function canvas(w, h = w) {
  if (asked) asked.push(w + ',' + h);
  const made = ready.get(w + ',' + h);
  if (made && made.length) return made.pop();
  // (In the texture worker, render/texworker.js, there is no document:
  // an OffscreenCanvas paints the same pixels off the main thread.)
  const c = typeof document !== 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(w, h);
  c.width = w;
  c.height = h;
  // Every texture canvas is drawn on, read back (grain, height to normal map)
  // and uploaded once: a CPU canvas makes those reads cheap on a phone, where a
  // GPU canvas stalls on every getImageData. The first getContext call fixes the mode.
  c.getContext('2d', { willReadFrequently: true });
  return c;
}

// The Low tier's texture cap (core/tiers.js textureCap), set before the
// textures are made (main.js, from the saved setting): a picture whose
// longer side is over it is uploaded at half size. The sign atlas (1024 by
// 2048, with its glow map about 22 of the 32 MB of textures at the start)
// goes to 512 by 1024 on Low. 0: no cap (Normal, High, node tests).
let textureCap = 0;
export function setTextureCap(px) {
  textureCap = px > 0 ? px : 0;
}
function capped(c) {
  if (!textureCap || Math.max(c.width, c.height) <= textureCap || (typeof document === 'undefined' && typeof OffscreenCanvas === 'undefined')) return c;
  const h = canvas(Math.max(1, c.width >> 1), Math.max(1, c.height >> 1));
  const g = h.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(c, 0, 0, h.width, h.height);
  return h;
}

function toTexture(c0, { srgb = true, repeat = true, aniso = 8 } = {}) {
  const c = capped(c0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  return t;
}

// Tileable smooth noise, 0..1, as a size*size array. `period` is the
// coarsest lattice; each octave doubles the detail.
function noiseField(size, period, octaves, rng, gain = 0.5) {
  const out = new Float32Array(size * size);
  // Per column, worked out once an octave (the same numbers as per pixel:
  // 0.13.8, texture painting was 1.3 s of a throttled start).
  const XA = new Int32Array(size), XB = new Int32Array(size), SX = new Float64Array(size);
  let amp = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    const p = Math.min(size, period << o);
    const lat = new Float32Array(p * p);
    for (let i = 0; i < lat.length; i++) lat[i] = rng.next();
    const k = p / size;
    for (let x = 0; x < size; x++) {
      const fx = x * k, x0 = fx | 0, tx = fx - x0;
      SX[x] = tx * tx * (3 - 2 * tx);
      XA[x] = x0 % p; XB[x] = (x0 + 1) % p;
    }
    for (let y = 0; y < size; y++) {
      const fy = y * k, y0 = fy | 0, ty = fy - y0;
      const sy = ty * ty * (3 - 2 * ty);
      const r0 = (y0 % p) * p, r1 = ((y0 + 1) % p) * p, row = y * size;
      for (let x = 0; x < size; x++) {
        const sx = SX[x], xa = XA[x], xb = XB[x];
        const a = lat[r0 + xa] + (lat[r0 + xb] - lat[r0 + xa]) * sx;
        const b = lat[r1 + xa] + (lat[r1 + xb] - lat[r1 + xa]) * sx;
        out[row + x] += (a + (b - a) * sy) * amp;
      }
    }
    total += amp;
    amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

// Multiply a canvas by noise: each pixel * (1 + (n - 0.5) * amount),
// plus optional per-pixel grain.
function grain(c, field, fsize, amount, rng, speckle = 0, ox = 0, oy = 0) {
  const g = c.getContext('2d');
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  const w = c.width, h = c.height;
  for (let y = 0; y < h; y++) {
    const fy = ((y + oy) % fsize) * fsize;
    // (The field column without a remainder per pixel.)
    let fx = ox % fsize, i = y * w * 4;
    if (speckle) {
      for (let x = 0; x < w; x++, i += 4) {
        let k = 1 + (field[fy + fx] - 0.5) * amount;
        k += (rng.next() - 0.5) * speckle;
        d[i] *= k; d[i + 1] *= k; d[i + 2] *= k;
        if (++fx === fsize) fx = 0;
      }
    } else {
      for (let x = 0; x < w; x++, i += 4) {
        const k = 1 + (field[fy + fx] - 0.5) * amount;
        d[i] *= k; d[i + 1] *= k; d[i + 2] *= k;
        if (++fx === fsize) fx = 0;
      }
    }
  }
  g.putImageData(img, 0, 0);
}

// Tangent-space normal map from a height array (tileable).
function normalFromHeight(height, size, strength) {
  const c = canvas(size);
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    const yu = ((y + size - 1) % size) * size, yd = ((y + 1) % size) * size, yc = y * size;
    for (let x = 0; x < size; x++) {
      // (The wrapped neighbors without a remainder per pixel: 0.13.9.)
      const xl = x === 0 ? size - 1 : x - 1, xr = x === size - 1 ? 0 : x + 1;
      const dx = (height[yc + xr] - height[yc + xl]) * strength;
      const dy = (height[yd + x] - height[yu + x]) * strength;
      const l = 1 / Math.sqrt(dx * dx + dy * dy + 1); // Math.hypot is several times slower
      const i = (yc + x) * 4;
      d[i] = (-dx * l * 0.5 + 0.5) * 255;
      d[i + 1] = (dy * l * 0.5 + 0.5) * 255;
      d[i + 2] = (l * 0.5 + 0.5) * 255;
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return toTexture(c, { srgb: false });
}

// Luminance of a canvas as a height array.
function heightOf(c) {
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  const out = new Float32Array(c.width * c.height);
  for (let i = 0; i < out.length; i++) out[i] = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 765;
  return out;
}

const gray = (v, a = 1) => `rgba(${v | 0},${v | 0},${v | 0},${a})`;
const rgb = (r, g, b, a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;

// Draw something at every wrapped copy so it tiles across the edges.
function wrapDraw(size, fn) {
  for (let oy = -size; oy <= size; oy += size) for (let ox = -size; ox <= size; ox += size) fn(ox, oy);
}

// A wandering crack as a polyline.
function crack(g, rng, x, y, len, width, style) {
  g.strokeStyle = style;
  g.lineWidth = width;
  g.lineJoin = 'round';
  let a = rng.range(0, TAU);
  g.beginPath();
  g.moveTo(x, y);
  for (let i = 0; i < len; i++) {
    a += rng.range(-0.7, 0.7);
    x += Math.cos(a) * 6;
    y += Math.sin(a) * 6;
    g.lineTo(x, y);
  }
  g.stroke();
}

// Scale a picture so its mean color is `mean` (sRGB 0..1 a channel):
// the far level draws the ground from vertex colors times these means
// (render/lotmesh.js TEX_MEAN), so a richer picture must keep them.
function keepMean(c, mean) {
  const g = c.getContext('2d');
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  let r = 0, gg = 0, b = 0;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
  const n = d.length / 4;
  const kr = (mean[0] * 255 * n) / Math.max(1, r), kg = (mean[1] * 255 * n) / Math.max(1, gg), kb = (mean[2] * 255 * n) / Math.max(1, b);
  for (let i = 0; i < d.length; i += 4) { d[i] *= kr; d[i + 1] *= kg; d[i + 2] *= kb; }
  g.putImageData(img, 0, 0);
}

// Small stones (aggregate) or grains: n dots of radius r0..r1, gray v0..v1.
function speckle(g, rng, S, n, r0, r1, v0, v1, a0, a1) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = gray(rng.range(v0, v1), rng.range(a0, a1));
    const r = rng.range(r0, r1);
    g.fillRect(rng.range(0, S), rng.range(0, S), r, r);
  }
}

// ---------------------------------------------------------------- ground ----
// Asphalt, 8 m a repeat: a dense fine aggregate of pale and dark stones
// in a dark binder, a few sealed (tar) cracks and hairlines. Patches,
// crack fields and tone drift are world-space (citypatch.js GROUND_COLOR).
function makeAsphalt(rng, N) {
  const S = 512;
  const c = canvas(S);
  const g = c.getContext('2d');
  g.fillStyle = gray(196);
  g.fillRect(0, 0, S, S);
  // Binder voids, then the aggregate: many fine stones, fewer coarse ones.
  speckle(g, rng, S, 9000, 0.6, 1.4, 70, 120, 0.25, 0.6);
  speckle(g, rng, S, 22000, 0.5, 1.1, 205, 255, 0.3, 0.75);
  speckle(g, rng, S, 9000, 0.5, 1.2, 120, 170, 0.3, 0.7);
  for (let i = 0; i < 1800; i++) {
    const v = rng.chance(0.6) ? rng.range(218, 250) : rng.range(105, 150);
    g.fillStyle = rgb(v, v * rng.range(0.97, 1.01), v * rng.range(0.93, 1.0), rng.range(0.45, 0.85));
    g.beginPath();
    g.ellipse(rng.range(0, S), rng.range(0, S), rng.range(0.9, 2.0), rng.range(0.7, 1.6), rng.range(0, 3), 0, TAU);
    g.fill();
  }
  // Sealed cracks (a wide soft tar band) and hairlines.
  const seal = [], hair = [];
  for (let i = 0; i < 3; i++) seal.push([rng.range(0, S), rng.range(0, S), rng.int(14, 34), rng.int(1, 1000000)]);
  for (let i = 0; i < 7; i++) hair.push([rng.range(0, S), rng.range(0, S), rng.int(6, 20), rng.int(1, 1000000)]);
  wrapDraw(S, (ox, oy) => {
    for (const p of seal) crack(g, createRng(p[3]), p[0] + ox, p[1] + oy, p[2], 5, gray(60, 0.22));
    for (const p of seal) crack(g, createRng(p[3]), p[0] + ox, p[1] + oy, p[2], 2.2, gray(40, 0.5));
    for (const p of hair) crack(g, createRng(p[3]), p[0] + ox, p[1] + oy, p[2], 1, gray(55, 0.6));
  });
  grain(c, N.fine, 512, 0.3, rng, 0.24);
  grain(c, N.coarse, 512, 0.14, rng);
  keepMean(c, [0.81, 0.81, 0.81]);
  const map = toTexture(c);
  const normalMap = normalFromHeight(heightOf(c), S, 3.2);
  // Puddle mask in the green channel: where water collects in the rain.
  const P = 256;
  const pc = canvas(P);
  const pg = pc.getContext('2d');
  const img = pg.createImageData(P, P);
  const pf = noiseField(P, 4, 4, rng);
  for (let i = 0; i < P * P; i++) {
    const v = Math.min(1, Math.max(0, (pf[i] - 0.42) * 5));
    const k = 70 + 185 * v;
    img.data[i * 4] = k; img.data[i * 4 + 1] = k; img.data[i * 4 + 2] = k; img.data[i * 4 + 3] = 255;
  }
  pg.putImageData(img, 0, 0);
  const wetMap = toTexture(pc, { srgb: false });
  wetMap.repeat.set(0.4, 0.4);
  return { map, normalMap, wetMap };
}

// Sidewalk, 4.8 m: 4 by 4 cast slabs (1.2 m) with tooled joints, a soft
// edge to each slab, broom lines, fine aggregate, stains, a cracked slab
// or two. Each slab's own tone is world-space (GROUND_COLOR).
function makeSidewalk(rng, N) {
  const S = 512, n = 4, cell = S / n;
  const c = canvas(S);
  const g = c.getContext('2d');
  const hc = canvas(S);
  const hg = hc.getContext('2d');
  hg.fillStyle = gray(160);
  hg.fillRect(0, 0, S, S);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const v = rng.range(198, 222);
      g.fillStyle = rgb(v, v * rng.range(0.98, 1.01), v * rng.range(0.95, 1.0));
      g.fillRect(x * cell, y * cell, cell, cell);
      // A slow gradient across the slab (uneven curing).
      const gr = g.createLinearGradient(x * cell, y * cell, x * cell + cell, y * cell + cell);
      gr.addColorStop(0, gray(rng.chance(0.5) ? 255 : 120, rng.range(0.02, 0.07)));
      gr.addColorStop(1, gray(rng.chance(0.5) ? 255 : 120, rng.range(0.02, 0.07)));
      g.fillStyle = gr;
      g.fillRect(x * cell, y * cell, cell, cell);
      // Broom finish across the slab.
      g.strokeStyle = gray(150, 0.05);
      g.lineWidth = 1;
      const across = rng.chance(0.5);
      for (let k = 3; k < cell; k += rng.range(2, 4)) {
        g.beginPath();
        if (across) { g.moveTo(x * cell + 2, y * cell + k); g.lineTo(x * cell + cell - 2, y * cell + k + rng.range(-1, 1)); }
        else { g.moveTo(x * cell + k, y * cell + 2); g.lineTo(x * cell + k + rng.range(-1, 1), y * cell + cell - 2); }
        g.stroke();
      }
      // Slab top in the height: a soft rounded edge.
      hg.fillStyle = gray(200);
      hg.fillRect(x * cell + 4, y * cell + 4, cell - 8, cell - 8);
      hg.fillStyle = gray(228);
      hg.fillRect(x * cell + 7, y * cell + 7, cell - 14, cell - 14);
    }
  }
  speckle(g, rng, S, 9000, 0.5, 1.2, 120, 170, 0.15, 0.4);
  speckle(g, rng, S, 6000, 0.5, 1.1, 230, 255, 0.2, 0.5);
  // Stains, old gum and a drip line or two.
  for (let i = 0; i < 34; i++) {
    g.fillStyle = rgb(rng.range(80, 140), rng.range(78, 132), rng.range(70, 120), rng.range(0.08, 0.26));
    g.beginPath();
    g.ellipse(rng.range(0, S), rng.range(0, S), rng.range(2, 12), rng.range(2, 9), rng.range(0, 3), 0, TAU);
    g.fill();
  }
  for (let i = 0; i < 18; i++) {
    g.fillStyle = gray(rng.range(60, 90), rng.range(0.35, 0.6));
    g.beginPath();
    g.arc(rng.range(0, S), rng.range(0, S), rng.range(0.8, 1.8), 0, TAU);
    g.fill();
  }
  // A cracked slab or two (corner to edge).
  for (let i = 0; i < 2; i++) {
    const x = rng.int(0, n - 1) * cell, y = rng.int(0, n - 1) * cell;
    const r = createRng(rng.int(1, 1000000));
    crack(g, r, x + rng.range(10, cell - 10), y + 3, 12, 1, gray(80, 0.55));
  }
  grain(c, N.fine, 512, 0.22, rng, 0.12);
  grain(c, N.coarse, 512, 0.1, rng);
  hg.drawImage(c, 0, 0);
  hg.globalAlpha = 1;
  for (const [ctx, col, w] of [[g, gray(92), 2.2], [hg, gray(0), 4]]) {
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    for (let i = 0; i <= n; i++) {
      ctx.beginPath(); ctx.moveTo(i * cell, 0); ctx.lineTo(i * cell, S); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i * cell); ctx.lineTo(S, i * cell); ctx.stroke();
    }
  }
  // Dirt along the joints.
  g.strokeStyle = gray(120, 0.18);
  g.lineWidth = 7;
  for (let i = 0; i <= n; i++) {
    g.beginPath(); g.moveTo(i * cell, 0); g.lineTo(i * cell, S); g.stroke();
    g.beginPath(); g.moveTo(0, i * cell); g.lineTo(S, i * cell); g.stroke();
  }
  keepMean(c, [0.807, 0.807, 0.807]);
  return { map: toTexture(c), normalMap: normalFromHeight(heightOf(hc), S, 2.2) };
}

function makeGrass(rng, N) {
  const S = 512;
  const c = canvas(S);
  const g = c.getContext('2d');
  g.fillStyle = rgb(186, 206, 158);
  g.fillRect(0, 0, S, S);
  // Soil showing through in places.
  for (let i = 0; i < 30; i++) {
    const x = rng.range(0, S), y = rng.range(0, S), r = rng.range(6, 22);
    wrapDraw(S, (ox, oy) => {
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      gr.addColorStop(0, 'rgba(170,150,110,0.3)');
      gr.addColorStop(1, 'rgba(170,150,110,0)');
      g.fillStyle = gr;
      g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    });
  }
  for (let i = 0; i < 16000; i++) {
    const v = rng.range(0.55, 1.2), yel = rng.range(0.9, 1.12);
    g.strokeStyle = rgb(168 * v * yel, 214 * v, 132 * v / yel, rng.range(0.35, 0.6));
    const x = rng.range(0, S), y = rng.range(0, S), a = rng.range(0, TAU), l = rng.range(2, 4.5);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  // Drier, yellower patches.
  for (let i = 0; i < 14; i++) {
    const x = rng.range(0, S), y = rng.range(0, S), r = rng.range(20, 60);
    wrapDraw(S, (ox, oy) => {
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      gr.addColorStop(0, 'rgba(222,208,140,0.26)');
      gr.addColorStop(1, 'rgba(222,208,140,0)');
      g.fillStyle = gr;
      g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    });
  }
  grain(c, N.fine, 512, 0.4, rng, 0.22);
  grain(c, N.coarse, 512, 0.3, rng);
  keepMean(c, [0.77, 0.841, 0.66]);
  return { map: toTexture(c) };
}

// Sand, 6 m: fine pale grains with darker mineral and shell bits, small
// wind ripples (in the normal map too). Dune swells, the wet band and the
// swash at the water are world-space (GROUND_COLOR).
function makeSand(rng, N) {
  const S = 512;
  const c = canvas(S);
  const g = c.getContext('2d');
  g.fillStyle = rgb(236, 226, 204);
  g.fillRect(0, 0, S, S);
  // Wind ripples (about 9 cm apart), wandering with a slow noise.
  const hc = canvas(S);
  const hg = hc.getContext('2d');
  hg.fillStyle = gray(128);
  hg.fillRect(0, 0, S, S);
  const img = hg.getImageData(0, 0, S, S), hd = img.data;
  const cimg = g.getImageData(0, 0, S, S), cd = cimg.data;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const k = y * S + x;
      const warp = N.coarse[k] * 40 + N.fine[k] * 4;
      // 64 ripples across the picture: tiles (a whole number of waves).
      const ph = ((y + x * 0.1875 + warp) / S) * 64 * TAU;
      const r = Math.sin(ph + 0.6 * Math.sin(ph));
      const v = 128 + 70 * r;
      hd[k * 4] = hd[k * 4 + 1] = hd[k * 4 + 2] = v;
      const sh = 1 + 0.035 * r;
      cd[k * 4] *= sh; cd[k * 4 + 1] *= sh; cd[k * 4 + 2] *= sh;
    }
  }
  hg.putImageData(img, 0, 0);
  g.putImageData(cimg, 0, 0);
  // Grains: pale quartz, tan, dark minerals, a few pink shell bits.
  speckle(g, rng, S, 30000, 0.5, 1.0, 245, 255, 0.25, 0.6);
  for (let i = 0; i < 14000; i++) {
    const t = rng.next();
    if (t < 0.55) g.fillStyle = rgb(196, 172, 132, rng.range(0.25, 0.6));
    else if (t < 0.85) g.fillStyle = rgb(120, 104, 84, rng.range(0.2, 0.5));
    else if (t < 0.95) g.fillStyle = rgb(70, 62, 58, rng.range(0.25, 0.55));
    else g.fillStyle = rgb(232, 180, 168, rng.range(0.4, 0.8));
    const r = rng.range(0.5, 1.3);
    g.fillRect(rng.range(0, S), rng.range(0, S), r, r);
  }
  // Shell fragments and small debris.
  for (let i = 0; i < 60; i++) {
    g.fillStyle = rgb(rng.range(225, 250), rng.range(215, 235), rng.range(200, 225), rng.range(0.6, 0.9));
    g.beginPath();
    g.ellipse(rng.range(0, S), rng.range(0, S), rng.range(1, 2.6), rng.range(0.7, 1.6), rng.range(0, 3), 0, TAU);
    g.fill();
  }
  grain(c, N.fine, 512, 0.16, rng, 0.16);
  grain(c, N.coarse, 512, 0.12, rng, 0, 100, 37);
  keepMean(c, [0.927, 0.897, 0.816]);
  return { map: toTexture(c), normalMap: normalFromHeight(heightOf(hc), S, 1.2) };
}

function makeWood(rng, N) {
  const S = 256, n = 8, w = S / n;
  const c = canvas(S);
  const g = c.getContext('2d');
  for (let i = 0; i < n; i++) {
    g.fillStyle = gray(rng.range(170, 230));
    g.fillRect(i * w, 0, w, S);
    g.strokeStyle = gray(90, 0.25);
    g.lineWidth = 1;
    for (let k = 0; k < 5; k++) {
      const x = i * w + rng.range(3, w - 3);
      g.beginPath();
      g.moveTo(x, 0);
      g.bezierCurveTo(x + rng.range(-3, 3), S / 3, x + rng.range(-3, 3), (S * 2) / 3, x, S);
      g.stroke();
    }
    g.fillStyle = gray(40);
    g.fillRect(i * w, 0, 2, S);
    g.fillStyle = gray(60);
    g.fillRect(i * w + w / 2 - 1, 20, 2, 2);
    g.fillRect(i * w + w / 2 - 1, S - 22, 2, 2);
  }
  grain(c, N.fine, 512, 0.22, rng, 0.1);
  return { map: toTexture(c) };
}

// Worn road paint: white with chipped-away holes in the alpha.
function makePaint(rng, N) {
  const S = 256;
  const c = canvas(S);
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  const d = img.data;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const a = N.fine[(y * 2) * 512 + x * 2], b = N.coarse[((y * 2 + 97) % 512) * 512 + ((x * 2 + 31) % 512)];
      const wear = a * 0.6 + b * 0.55;
      const i = (y * S + x) * 4;
      const v = 215 + 40 * a;
      d[i] = v; d[i + 1] = v; d[i + 2] = v;
      // (0.13.2: holes in about 1.6 % of the texture, was 8 %: at street
      // level the old chips read as ragged, broken line edges.)
      d[i + 3] = wear < 0.33 ? 0 : wear < 0.37 ? 150 : 255;
    }
  }
  g.putImageData(img, 0, 0);
  return { map: toTexture(c) };
}

// ------------------------------------------------------------ atlas tool ----
// Packs named pictures onto one canvas in rows and remembers where.
let atlasWarned = false;
// measure: lay out only (no canvas, nothing drawn): `missed` then says
// whether every picture fits (makeDetails sizes its atlas with it).
function createAtlas(size, height = size, measure = false) {
  const c = measure ? null : canvas(size, height), e = measure ? null : canvas(size, height);
  const g = c ? c.getContext('2d') : null, ge = e ? e.getContext('2d') : null;
  if (ge) {
    ge.fillStyle = '#000';
    ge.fillRect(0, 0, size, height);
  }
  let x = 0, y = 0, rowH = 0;
  const rects = {};
  const A = {
    c, e, g, ge, rects, missed: 0,
    // draw(g, ge, w, h) paints at the origin; both contexts are moved.
    add(name, w, h, draw) {
      if (x + w > size) {
        x = 0;
        y += rowH;
        rowH = 0;
      }
      if (y + h > height) {
        A.missed++;
        if (measure) return;
        // Out of room: leave this picture out rather than stop the game.
        // Its users check for the missing entry (props.js, buildings.js).
        if (!atlasWarned) { atlasWarned = true; console.warn('atlas full, skipped: ' + name + ' (further misses not logged)'); }
        return;
      }
      if (measure) {
        rects[name] = { w, h };
        x += w;
        rowH = Math.max(rowH, h);
        return;
      }
      for (const ctx of [g, ge]) {
        ctx.save();
        ctx.translate(x, y);
        ctx.beginPath();
        ctx.rect(0, 0, w, h);
        ctx.clip();
      }
      draw(g, ge, w, h);
      g.restore();
      ge.restore();
      const p = 0.75; // keep clear of the neighbors when mipmapped
      rects[name] = { u0: (x + p) / size, u1: (x + w - p) / size, v0: 1 - (y + h - p) / height, v1: 1 - (y + p) / height, w, h };
      x += w;
      rowH = Math.max(rowH, h);
    },
  };
  return A;
}

// -------------------------------------------------------- ground decals ----
function makeDecals(rng) {
  const A = createAtlas(1024);
  const C = 256;
  const blot = (g, n, col, rmin, rmax, spread) => {
    for (let i = 0; i < n; i++) {
      const a = rng.range(0, TAU), d = rng.range(0, spread);
      const x = C / 2 + Math.cos(a) * d, y = C / 2 + Math.sin(a) * d, r = rng.range(rmin, rmax);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, col);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  };
  A.add('manhole', C, C, (g) => {
    g.fillStyle = 'rgba(30,30,32,0.9)';
    g.beginPath(); g.arc(128, 128, 118, 0, TAU); g.fill();
    g.fillStyle = gray(88);
    g.beginPath(); g.arc(128, 128, 108, 0, TAU); g.fill();
    g.strokeStyle = gray(50);
    g.lineWidth = 6;
    for (let r = 22; r < 105; r += 20) { g.beginPath(); g.arc(128, 128, r, 0, TAU); g.stroke(); }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      g.beginPath(); g.moveTo(128 + Math.cos(a) * 24, 128 + Math.sin(a) * 24); g.lineTo(128 + Math.cos(a) * 100, 128 + Math.sin(a) * 100); g.stroke();
    }
    g.fillStyle = gray(120, 0.5);
    for (let i = 0; i < 300; i++) g.fillRect(rng.range(30, 226), rng.range(30, 226), 2, 2);
  });
  A.add('grate', C, C, (g) => {
    g.fillStyle = 'rgba(28,28,30,0.92)';
    g.fillRect(20, 50, 216, 156);
    g.fillStyle = gray(84);
    g.fillRect(30, 60, 196, 136);
    g.fillStyle = gray(12);
    for (let x = 44; x < 216; x += 22) g.fillRect(x, 70, 11, 116);
  });
  A.add('stain1', C, C, (g) => blot(g, 16, 'rgba(12,12,14,0.34)', 14, 52, 62));
  A.add('stain2', C, C, (g) => blot(g, 40, 'rgba(16,14,12,0.3)', 5, 26, 96));
  A.add('patch1', C, C, (g) => {
    g.fillStyle = 'rgba(26,27,30,0.62)';
    g.fillRect(14, 30, 228, 196);
    g.strokeStyle = 'rgba(8,8,10,0.75)';
    g.lineWidth = 7;
    g.strokeRect(14, 30, 228, 196);
    g.fillStyle = 'rgba(70,70,74,0.25)';
    for (let i = 0; i < 400; i++) g.fillRect(rng.range(18, 238), rng.range(34, 222), 2, 2);
  });
  A.add('patch2', C, C, (g) => {
    g.fillStyle = 'rgba(96,98,102,0.5)';
    g.beginPath();
    g.moveTo(30, 20); g.lineTo(236, 34); g.lineTo(226, 230); g.lineTo(18, 216);
    g.fill();
    g.strokeStyle = 'rgba(10,10,12,0.6)';
    g.lineWidth = 5;
    g.stroke();
  });
  A.add('crack', C, C, (g) => {
    for (let i = 0; i < 4; i++) crack(g, rng, rng.range(40, 216), rng.range(40, 216), rng.int(10, 22), rng.range(1.5, 3.5), 'rgba(10,10,12,0.7)');
  });
  A.add('skid', C, C, (g) => {
    for (const x of [78, 178]) {
      const gr = g.createLinearGradient(0, 0, 0, C);
      gr.addColorStop(0, 'rgba(8,8,10,0)');
      gr.addColorStop(0.3, 'rgba(8,8,10,0.55)');
      gr.addColorStop(1, 'rgba(8,8,10,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(x - 12, 0);
      g.bezierCurveTo(x - 12 + 16, 90, x - 12 - 8, 170, x - 12 + 22, C);
      g.lineTo(x + 12 + 22, C);
      g.bezierCurveTo(x + 12 - 8, 170, x + 12 + 16, 90, x + 12, 0);
      g.fill();
    }
  });
  A.add('rubber', C, C, (g) => {
    for (let i = 0; i < 70; i++) {
      const x = 128 + (rng.next() + rng.next() - 1) * 100;
      const y0 = rng.range(-40, 160), len = rng.range(60, 200);
      const gr = g.createLinearGradient(0, y0, 0, y0 + len);
      gr.addColorStop(0, 'rgba(6,6,8,0)');
      gr.addColorStop(0.25, 'rgba(6,6,8,0.3)');
      gr.addColorStop(1, 'rgba(6,6,8,0)');
      g.fillStyle = gr;
      g.fillRect(x, y0, rng.range(3, 8), len);
    }
  });
  A.add('arrow', C, C, (g) => {
    g.fillStyle = 'rgba(232,230,220,0.9)';
    g.beginPath();
    g.moveTo(128, 14); g.lineTo(196, 110); g.lineTo(152, 110); g.lineTo(152, 242); g.lineTo(104, 242); g.lineTo(104, 110); g.lineTo(60, 110);
    g.fill();
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(0,0,0,${rng.range(0.3, 1)})`; g.fillRect(rng.range(40, 216), rng.range(0, 256), rng.range(1, 5), rng.range(1, 5)); }
    g.globalCompositeOperation = 'source-over';
  });
  A.add('bus', C, C, (g) => {
    g.fillStyle = 'rgba(222,178,60,0.9)';
    g.font = 'bold 96px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.save(); g.translate(128, 128); g.scale(1, 2.3); g.fillText('BUS', 0, 4); g.restore();
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(0,0,0,${rng.range(0.3, 1)})`; g.fillRect(rng.range(0, 256), rng.range(0, 256), rng.range(1, 5), rng.range(1, 5)); }
    g.globalCompositeOperation = 'source-over';
  });
  A.add('leaves', C, C, (g) => {
    for (let i = 0; i < 90; i++) {
      g.fillStyle = rgb(rng.range(120, 190), rng.range(90, 140), rng.range(30, 60), 0.75);
      g.beginPath();
      g.ellipse(128 + (rng.next() + rng.next() - 1) * 110, 128 + (rng.next() + rng.next() - 1) * 110, 5, 2.5, rng.range(0, 3), 0, TAU);
      g.fill();
    }
  });
  A.add('slab', C, C, (g) => {
    g.fillStyle = 'rgb(214,212,206)';
    g.fillRect(6, 0, C - 12, C);
    g.fillStyle = 'rgba(90,90,90,0.5)';
    for (let y = 0; y < C; y += 64) g.fillRect(6, y, C - 12, 3);
    for (let i = 0; i < 500; i++) { g.fillStyle = gray(rng.range(150, 240), 0.5); g.fillRect(rng.range(6, C - 8), rng.range(0, C), 2, 2); }
  });
  const map = toTexture(A.c, { repeat: false });
  return { map, rects: A.rects };
}

// --------------------------------------------------------------- facades ----
// Window mask: white where the glass is, black on the wall, for one
// facade tile of 4 bays by 4 floors (same layout as the facade picture).
// Which windows are lit, and what the room behind looks like, is decided
// per window in the facade shader (see nightlights.js), so the mask is
// small and the same for every building of a style. `bars` adds the
// mullion (and transom) lines that split each pane.
// The old lit-window picture drew from the shared random stream; the
// same draws are still taken here so every texture painted after this
// one (and so the daytime look) stays exactly as it was.
function windowMask(rng, nx, ny, rectFn, frac, rowRuns, bars) {
  for (let iy = 0; iy < ny; iy++) {
    const rowOn = rowRuns ? rng.chance(0.55) : true;
    let run = 0;
    for (let ix = 0; ix < nx; ix++) {
      let on;
      if (rowRuns) {
        if (run > 0) { on = true; run--; } else {
          on = rowOn && rng.chance(frac);
          if (on) run = rng.int(0, 3);
        }
      } else on = rng.chance(frac);
      if (!on) continue;
      rng.range(0.5, 1); rng.next();
      if (rng.chance(0.5)) rng.range(0.1, 0.5);
      else { rng.range(0, 0.6); }
    }
  }
  const size = 128, cw = size / 4;
  const c = canvas(size);
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, size, size);
  for (let iy = 0; iy < 4; iy++) {
    for (let ix = 0; ix < 4; ix++) {
      const r = rectFn(ix, iy);
      const x = ix * cw + r[0] * cw, y = iy * cw + r[1] * cw, w = r[2] * cw, h = r[3] * cw;
      g.fillStyle = '#fff';
      g.fillRect(x, y, w, h);
      g.fillStyle = 'rgb(40,40,40)';
      if (bars & 1) g.fillRect(ix * cw + cw / 2 - 0.75, y, 1.5, h);
      if (bars & 2) g.fillRect(x, y + h * 0.48, w, 1.2);
    }
  }
  return toTexture(c, { aniso: 4 });
}

// Rooms seen through lit windows at night: one shared 4 x 2 atlas of
// small pictures, each covering one window cell (a bay by a floor).
// 0 warm room, 1 warm with blinds, 2 cool office, 3 dark room lit by a
// television, 4 curtains half drawn, 5 cool blinds, 6 warm white with a
// ceiling lamp, 7 dim amber (a hall or a night light).
export function makeWindowAtlas(seed = 1) {
  const rng = createRng(seed);
  const T = 64, c = canvas(T * 4, T * 2);
  const g = c.getContext('2d');
  const tile = (i, fn) => {
    g.save();
    g.translate((i % 4) * T, Math.floor(i / 4) * T);
    g.beginPath();
    g.rect(0, 0, T, T);
    g.clip();
    fn(g);
    g.restore();
  };
  const vgrad = (top, bottom) => {
    const gr = g.createLinearGradient(0, 0, 0, T);
    gr.addColorStop(0, top);
    gr.addColorStop(1, bottom);
    g.fillStyle = gr;
    g.fillRect(0, 0, T, T);
  };
  const glow = (x, y, r, col) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, col);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, T, T);
  };
  const furniture = (col) => {
    g.fillStyle = col;
    for (let i = 0; i < 3; i++) {
      const w = rng.range(8, 22), h = rng.range(6, 20);
      g.fillRect(rng.range(0, T - w), T * 0.86 - h, w, h + T);
    }
  };
  const slats = (col, from) => {
    g.fillStyle = col;
    for (let y = from; y < T; y += 4) g.fillRect(0, y, T, 2);
  };
  tile(0, () => { vgrad('rgb(255,196,120)', 'rgb(170,96,44)'); glow(T * 0.7, T * 0.25, 26, 'rgba(255,236,190,0.9)'); furniture('rgba(40,18,8,0.7)'); });
  tile(1, () => { vgrad('rgb(255,190,110)', 'rgb(190,110,52)'); slats('rgba(60,26,8,0.55)', T * 0.28); });
  tile(2, () => {
    vgrad('rgb(214,236,255)', 'rgb(120,150,190)');
    g.fillStyle = 'rgba(245,252,255,0.95)';
    g.fillRect(0, T * 0.14, T, 3);
    g.fillStyle = 'rgba(20,30,46,0.6)';
    g.fillRect(0, T * 0.66, T, T);
    for (let x = 4; x < T; x += 16) { g.fillStyle = 'rgba(150,200,255,0.8)'; g.fillRect(x, T * 0.58, 7, 5); }
  });
  tile(3, () => { vgrad('rgb(14,22,52)', 'rgb(8,10,26)'); glow(T * 0.4, T * 0.62, 30, 'rgba(110,150,255,1)'); glow(T * 0.4, T * 0.62, 10, 'rgba(200,220,255,0.8)'); furniture('rgba(4,6,16,0.8)'); });
  tile(4, () => {
    vgrad('rgb(255,206,140)', 'rgb(200,124,64)');
    g.fillStyle = 'rgba(150,60,30,0.75)';
    g.fillRect(0, 0, T * 0.3, T);
    g.fillRect(T * 0.72, 0, T * 0.28, T);
    g.fillStyle = 'rgba(255,255,255,0.12)';
    for (let x = 2; x < T * 0.3; x += 5) g.fillRect(x, 0, 1, T);
  });
  tile(5, () => { vgrad('rgb(206,226,255)', 'rgb(130,156,200)'); slats('rgba(30,40,60,0.5)', 0); });
  tile(6, () => { vgrad('rgb(255,238,214)', 'rgb(196,160,120)'); glow(T * 0.5, T * 0.1, 30, 'rgba(255,250,236,1)'); furniture('rgba(50,34,20,0.6)'); });
  tile(7, () => { vgrad('rgb(150,86,34)', 'rgb(70,34,12)'); glow(T * 0.3, T * 0.5, 22, 'rgba(255,170,80,0.8)'); });
  const t = toTexture(c, { repeat: false, aniso: 2 });
  return t;
}

// Roughness (green) and metalness (blue) picture drawn with rect lists.
function rmCanvas(size, baseRough, baseMetal) {
  const c = canvas(size);
  const g = c.getContext('2d');
  const set = (rough, metal) => { g.fillStyle = rgb(0, rough * 255, metal * 255); };
  set(baseRough, baseMetal);
  g.fillRect(0, 0, size, size);
  return { c, g, set };
}

// Window glass on a painted facade (stucco, brick, Havana): a 256 px
// roughness (G) and metalness (B) map drawn in the facade's own 512 px
// coordinates. Panes are smooth and glassy, so the city patch's glass
// light (citypatch.js GLASS_LIGHT) shows the sky in them; walls, frames,
// curtains and blinds stay matte. No random draws: the facade picture
// itself is unchanged. (2026-12-20, D's reference videos: windows read
// as glass, not flat gray.)
function paneCanvas(S) {
  const rm = rmCanvas(256, 0.92, 0);
  rm.g.setTransform(256 / S, 0, 0, 256 / S, 0, 0);
  return {
    g: rm.g,
    set(glass) { rm.set(glass ? 0.06 : 0.92, glass ? 1 : 0); },
    pane(x, y, w, h) { rm.set(0.06, 1); rm.g.fillRect(x, y, w, h); },
    wall(x, y, w, h) { rm.set(0.92, 0); rm.g.fillRect(x, y, w, h); },
    maps() {
      const t = toTexture(rm.c, { srgb: false, aniso: 4 });
      return { roughnessMap: t, metalnessMap: t };
    },
  };
}

function makeGlassFacade(rng, N) {
  const S = 512, n = 4, cw = S / n;
  const c = canvas(S);
  const g = c.getContext('2d');
  const rm = rmCanvas(256, 0.5, 0.2);
  const k = 256 / S;
  const sp = 26; // spandrel band at each floor
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const px = x * cw, py = y * cw;
      const v = rng.range(168, 214);
      const gr = g.createLinearGradient(0, py + sp, 0, py + cw);
      gr.addColorStop(0, gray(v + 28));
      gr.addColorStop(1, gray(v - 26));
      g.fillStyle = gr;
      g.fillRect(px, py + sp, cw, cw - sp);
      if (rng.chance(0.22)) {
        g.fillStyle = gray(236, 0.5);
        g.fillRect(px + 4, py + sp, cw - 8, rng.range(14, 60));
      }
      g.fillStyle = gray(rng.range(96, 122));
      g.fillRect(px, py, cw, sp);
      rm.set(0.07, 1);
      rm.g.fillRect(px * k, (py + sp) * k, cw * k, (cw - sp) * k);
      rm.set(0.22, 0.85);
      rm.g.fillRect(px * k, py * k, cw * k, sp * k);
    }
  }
  g.fillStyle = gray(236);
  rm.set(0.45, 0.6);
  for (let i = 0; i < n; i++) {
    g.fillRect(i * cw - 2.5, 0, 5, S);
    g.fillRect(i * cw + cw / 2 - 1, 0, 2, S);
    g.fillRect(0, i * cw + sp - 1.5, S, 3);
    rm.g.fillRect((i * cw - 2.5) * k, 0, 5 * k, 256);
  }
  g.fillRect(S - 2.5, 0, 2.5, S);
  grain(c, N.coarse, 512, 0.1, rng);
  const emissiveMap = windowMask(rng, 8, 8, () => [0.02, sp / cw + 0.02, 0.96, 1 - sp / cw - 0.03], 0.4, true, 1);
  const rmTex = toTexture(rm.c, { srgb: false, aniso: 4 });
  return { map: toTexture(c), emissiveMap, roughnessMap: rmTex, metalnessMap: rmTex, normalMap: normalFromHeight(heightOf(c), S, 0.7) };
}

function brickPattern(g, S, rng, bw, bh) {
  g.fillStyle = gray(150);
  g.fillRect(0, 0, S, S);
  for (let y = 0, row = 0; y < S; y += bh, row++) {
    const off = row % 2 ? bw / 2 : 0;
    for (let x = -bw; x < S; x += bw) {
      const v = rng.range(178, 240);
      const t = rng.range(-10, 10);
      g.fillStyle = rgb(v + t, v, v - t);
      g.fillRect(x + off + 0.6, y + 0.6, bw - 1.2, bh - 1.2);
    }
  }
}

function makeBrickFacade(rng, N) {
  const S = 512, n = 4, cw = S / n;
  const c = canvas(S);
  const g = c.getContext('2d');
  brickPattern(g, S, rng, 16, 6.4);
  const win = [0.26, 0.2, 0.48, 0.58];
  const rm = paneCanvas(S);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const px = x * cw + win[0] * cw, py = y * cw + win[1] * cw, w = win[2] * cw, h = win[3] * cw;
      // Stone lintel and sill.
      g.fillStyle = gray(244);
      g.fillRect(px - 6, py - 10, w + 12, 10);
      g.fillRect(px - 8, py + h, w + 16, 7);
      g.fillStyle = gray(110, 0.5);
      g.fillRect(px - 8, py + h + 7, w + 16, 3);
      // Frame and glass.
      g.fillStyle = gray(250);
      g.fillRect(px, py, w, h);
      const v = rng.range(46, 86);
      const gr = g.createLinearGradient(0, py, 0, py + h);
      gr.addColorStop(0, rgb(v + 30, v + 38, v + 50));
      gr.addColorStop(1, rgb(v - 8, v, v + 10));
      g.fillStyle = gr;
      g.fillRect(px + 4, py + 4, w - 8, h - 8);
      rm.pane(px + 4, py + 4, w - 8, h - 8);
      if (rng.chance(0.4)) {
        g.fillStyle = rgb(226, 220, 204, 0.85);
        const bh = rng.range(8, h * 0.6);
        g.fillRect(px + 4, py + 4, w - 8, bh);
        rm.wall(px + 4, py + 4, w - 8, bh);
      }
      g.fillStyle = gray(250);
      g.fillRect(px + w / 2 - 1.5, py, 3, h);
      g.fillRect(px, py + h * 0.48, w, 3);
      rm.wall(px + w / 2 - 1.5, py, 3, h);
      rm.wall(px, py + h * 0.48, w, 3);
    }
  }
  // Soot streaks under the sills.
  for (let i = 0; i < 16; i++) {
    const x = rng.range(0, S), y = rng.range(0, S);
    const gr = g.createLinearGradient(0, y, 0, y + 50);
    gr.addColorStop(0, 'rgba(40,30,26,0.16)');
    gr.addColorStop(1, 'rgba(40,30,26,0)');
    g.fillStyle = gr;
    g.fillRect(x, y, rng.range(4, 12), 50);
  }
  grain(c, N.fine, 512, 0.16, rng, 0.08);
  grain(c, N.coarse, 512, 0.14, rng);
  const emissiveMap = windowMask(rng, 8, 8, () => [win[0] + 0.03, win[1] + 0.03, win[2] - 0.06, win[3] - 0.06], 0.36, false, 3);
  return { map: toTexture(c), emissiveMap, ...rm.maps(), normalMap: normalFromHeight(heightOf(c), S, 1.6) };
}

function makeConcreteFacade(rng, N) {
  const S = 512, n = 4, cw = S / n;
  const c = canvas(S);
  const g = c.getContext('2d');
  g.fillStyle = gray(226);
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 30; i++) {
    const x = rng.range(0, S), y = rng.range(0, S);
    const gr = g.createLinearGradient(0, y, 0, y + 46);
    gr.addColorStop(0, 'rgba(60,56,50,0.2)');
    gr.addColorStop(1, 'rgba(60,56,50,0)');
    g.fillStyle = gr;
    g.fillRect(x, y, rng.range(3, 10), 46);
  }
  grain(c, N.fine, 512, 0.14, rng, 0.07);
  grain(c, N.coarse, 512, 0.14, rng);
  const rm = rmCanvas(256, 0.85, 0);
  const k = 256 / S;
  const band = [0.2, 0.52]; // ribbon window: top offset and height
  for (let y = 0; y < n; y++) {
    const py = y * cw + band[0] * cw, h = band[1] * cw;
    g.fillStyle = gray(120);
    g.fillRect(0, py - 3, S, h + 6);
    for (let x = 0; x < n; x++) {
      const v = rng.range(52, 92);
      const gr = g.createLinearGradient(0, py, 0, py + h);
      gr.addColorStop(0, rgb(v + 34, v + 42, v + 52));
      gr.addColorStop(1, rgb(v - 6, v, v + 8));
      g.fillStyle = gr;
      g.fillRect(x * cw + 3, py, cw - 6, h);
      if (rng.chance(0.35)) {
        g.fillStyle = rgb(222, 222, 214, 0.8);
        g.fillRect(x * cw + 3, py, cw - 6, rng.range(8, h * 0.7));
      }
      g.fillStyle = gray(150);
      g.fillRect(x * cw + cw / 2 - 1, py, 2, h);
    }
    rm.set(0.12, 0.7);
    rm.g.fillRect(0, py * k, 256, h * k);
    // Panel joint and drip shadow under the ribbon.
    g.fillStyle = gray(120, 0.45);
    g.fillRect(0, y * cw, S, 2);
    g.fillStyle = gray(60, 0.2);
    g.fillRect(0, py + h + 3, S, 6);
  }
  g.fillStyle = gray(140, 0.5);
  for (let x = 0; x < n; x++) g.fillRect(x * cw, 0, 2, S);
  const emissiveMap = windowMask(rng, 8, 8, () => [0.03, band[0] + 0.01, 0.94, band[1] - 0.02], 0.42, true, 1);
  const rmTex = toTexture(rm.c, { srgb: false, aniso: 4 });
  return { map: toTexture(c), emissiveMap, roughnessMap: rmTex, metalnessMap: rmTex, normalMap: normalFromHeight(heightOf(c), S, 1.2) };
}

function makeStuccoFacade(rng, N) {
  const S = 512, n = 4, cw = S / n;
  const c = canvas(S);
  const g = c.getContext('2d');
  g.fillStyle = gray(240);
  g.fillRect(0, 0, S, S);
  grain(c, N.fine, 512, 0.1, rng, 0.05);
  grain(c, N.coarse, 512, 0.1, rng);
  const win = [0.2, 0.2, 0.6, 0.66];
  const rm = paneCanvas(S);
  let clear = null; // a window without curtains: the pane of the real window layouts (nightlights.js)
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const px = x * cw + win[0] * cw, py = y * cw + win[1] * cw, w = win[2] * cw, h = win[3] * cw;
      g.fillStyle = gray(252);
      g.fillRect(px - 3, py - 3, w + 6, h + 3);
      rm.pane(px, py, w, h);
      const v = rng.range(56, 96);
      const gr = g.createLinearGradient(0, py, 0, py + h);
      gr.addColorStop(0, rgb(v + 36, v + 48, v + 60));
      gr.addColorStop(1, rgb(v - 10, v, v + 8));
      g.fillStyle = gr;
      g.fillRect(px, py, w, h);
      if (rng.chance(0.5)) {
        // Curtains drawn part way.
        g.fillStyle = rgb(240, 232, 214, 0.9);
        const k = rng.range(0.2, 0.5);
        g.fillRect(px, py, w * k, h);
        rm.wall(px, py, w * k, h);
        if (rng.chance(0.5)) {
          g.fillRect(px + w * (1 - k), py, w * k, h);
          rm.wall(px + w * (1 - k), py, w * k, h);
        }
      } else clear = clear || [x, n - 1 - y];
      g.fillStyle = gray(250);
      g.fillRect(px + w / 2 - 1.5, py, 3, h);
      rm.wall(px + w / 2 - 1.5, py, 3, h);
      // Recessed: the reveal throws a shadow at the top and one side;
      // a sill stands out below with its own shadow.
      g.fillStyle = gray(20, 0.42);
      g.fillRect(px, py, w, 6);
      g.fillRect(px, py + 6, 4, h - 6);
      g.fillStyle = gray(255);
      g.fillRect(px - 7, py + h, w + 14, 6);
      g.fillStyle = gray(40, 0.32);
      g.fillRect(px - 7, py + h + 6, w + 14, 5);
    }
    // Floor slab line with a soft shadow below it.
    g.fillStyle = gray(255);
    g.fillRect(0, y * cw + 0.9 * cw, S, 0.1 * cw);
    g.fillStyle = gray(40, 0.22);
    g.fillRect(0, y * cw, S, 8);
  }
  const emissiveMap = windowMask(rng, 8, 8, () => [win[0] + 0.01, win[1] + 0.01, win[2] - 0.02, win[3] - 0.03], 0.38, false, 1);
  const map = toTexture(c);
  map.userData.clearPane = clear || [0, 0];
  return { map, emissiveMap, ...rm.maps(), normalMap: normalFromHeight(heightOf(c), S, 1.4) };
}

// Low-rise Miami stucco (Little Havana and the like): tall windows with
// round arches, louvred shutters, moulded surrounds and sills, some with
// a little iron balconette. Four bays by four floors like the others.
function makeHavanaFacade(rng, N) {
  const S = 512, n = 4, cw = S / n;
  const c = canvas(S), e = canvas(S);
  const g = c.getContext('2d'), ge = e.getContext('2d');
  g.fillStyle = gray(238);
  g.fillRect(0, 0, S, S);
  ge.fillStyle = '#000';
  ge.fillRect(0, 0, S, S);
  grain(c, N.fine, 512, 0.12, rng, 0.05);
  grain(c, N.coarse, 512, 0.12, rng);
  const w = cw * 0.36, top = cw * 0.2, bot = cw * 0.84, r = w / 2;
  const rm = paneCanvas(S);
  const arch = (ctx, x, y0, y1, rr) => {
    ctx.beginPath();
    ctx.moveTo(x - rr, y1);
    ctx.lineTo(x - rr, y0 + rr);
    ctx.arc(x, y0 + rr, rr, Math.PI, 0);
    ctx.lineTo(x + rr, y1);
    ctx.closePath();
  };
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const mx = x * cw + cw / 2, y0 = y * cw + top, y1 = y * cw + bot;
      const closed = rng.chance(0.18);
      // Moulded surround.
      g.fillStyle = gray(252);
      arch(g, mx, y0 - 6, y1, r + 6);
      g.fill();
      // Glass, darker at the top of the arch.
      const v = rng.range(50, 86);
      const gr = g.createLinearGradient(0, y0, 0, y1);
      gr.addColorStop(0, rgb(v - 12, v - 4, v + 6));
      gr.addColorStop(0.4, rgb(v + 30, v + 40, v + 52));
      gr.addColorStop(1, rgb(v - 6, v, v + 8));
      g.fillStyle = gr;
      arch(g, mx, y0, y1, r);
      g.fill();
      if (!closed) {
        ge.fillStyle = '#fff';
        arch(ge, mx, y0 + 2, y1 - 2, r - 2);
        ge.fill();
        rm.set(true);
        arch(rm.g, mx, y0 + 2, y1 - 2, r - 2);
        rm.g.fill();
        // Glazing bars stay frame.
        rm.wall(mx - 1.5, y0 + r, 3, y1 - y0 - r);
        rm.wall(mx - r, y0 + r, w, 3);
      }
      // Reveal shadow, glazing bars.
      g.strokeStyle = gray(20, 0.45);
      g.lineWidth = 5;
      arch(g, mx, y0 + 2, y1 + 3, r - 2.5);
      g.stroke();
      g.fillStyle = gray(245);
      g.fillRect(mx - 1.5, y0 + r, 3, y1 - y0 - r);
      g.fillRect(mx - r, y0 + r, w, 3);
      g.fillRect(mx - r, y0 + r + (y1 - y0 - r) * 0.5, w, 2.5);
      // Louvred shutters (open beside the window, or closed over it).
      const sw = w * 0.5, tone = rng.range(96, 140);
      const shut = (sx, sy, ww, hh) => {
        g.fillStyle = rgb(tone * 0.8, tone, tone * 0.94);
        g.fillRect(sx, sy, ww, hh);
        g.fillStyle = gray(30, 0.4);
        for (let k = sy + 3; k < sy + hh; k += 4) g.fillRect(sx + 2, k, ww - 4, 1.5);
        g.strokeStyle = gray(40, 0.5);
        g.lineWidth = 1.5;
        g.strokeRect(sx + 0.75, sy + 0.75, ww - 1.5, hh - 1.5);
      };
      if (closed) {
        shut(mx - r, y0 + r * 0.7, r, y1 - y0 - r * 0.7);
        shut(mx, y0 + r * 0.7, r, y1 - y0 - r * 0.7);
      } else {
        shut(mx - r - 8 - sw, y0 + r * 0.6, sw, y1 - y0 - r * 0.6);
        shut(mx + r + 8, y0 + r * 0.6, sw, y1 - y0 - r * 0.6);
      }
      // Sill and its shadow.
      g.fillStyle = gray(255);
      g.fillRect(mx - r - 9, y1, w + 18, 6);
      g.fillStyle = gray(40, 0.3);
      g.fillRect(mx - r - 9, y1 + 6, w + 18, 6);
      if (rng.chance(0.35)) {
        // Iron balconette over the lower part of the window.
        g.fillStyle = gray(34);
        const bt = y1 - (y1 - y0) * 0.3;
        g.fillRect(mx - r - 4, bt, w + 8, 2.5);
        g.fillRect(mx - r - 4, y1 - 2, w + 8, 2);
        for (let k = mx - r - 2; k < mx + r + 4; k += 5) g.fillRect(k, bt, 1.5, y1 - bt);
      }
    }
    // Floor band with a soft shadow below it, and grime from the band.
    g.fillStyle = gray(250);
    g.fillRect(0, y * cw + 0.93 * cw, S, 0.07 * cw);
    g.fillStyle = gray(40, 0.2);
    g.fillRect(0, y * cw, S, 7);
  }
  for (let i = 0; i < 22; i++) {
    const x = rng.range(0, S), y = rng.range(0, S);
    const gr = g.createLinearGradient(0, y, 0, y + 60);
    gr.addColorStop(0, 'rgba(70,60,50,0.14)');
    gr.addColorStop(1, 'rgba(70,60,50,0)');
    g.fillStyle = gr;
    g.fillRect(x, y, rng.range(3, 10), 60);
  }
  return { map: toTexture(c), emissiveMap: toTexture(e, { aniso: 4 }), ...rm.maps(), normalMap: normalFromHeight(heightOf(c), S, 1.5) };
}

function makeSiding(rng, N) {
  const S = 256, boards = 12, bh = S / boards;
  const c = canvas(S);
  const g = c.getContext('2d');
  for (let i = 0; i < boards; i++) {
    const v = rng.range(226, 246);
    const gr = g.createLinearGradient(0, i * bh, 0, (i + 1) * bh);
    gr.addColorStop(0, gray(v + 8));
    gr.addColorStop(0.82, gray(v - 12));
    gr.addColorStop(0.86, gray(120));
    gr.addColorStop(1, gray(96));
    g.fillStyle = gr;
    g.fillRect(0, i * bh, S, bh);
    g.fillStyle = gray(150, 0.5);
    g.fillRect(rng.range(0, S), i * bh, 1.5, bh - 3);
  }
  grain(c, N.fine, 512, 0.1, rng, 0.05);
  return { map: toTexture(c) };
}

function makeCorrugated(rng, N) {
  const S = 256, ribs = 16, rw = S / ribs;
  const c = canvas(S);
  const g = c.getContext('2d');
  for (let i = 0; i < ribs; i++) {
    const gr = g.createLinearGradient(i * rw, 0, (i + 1) * rw, 0);
    gr.addColorStop(0, gray(150));
    gr.addColorStop(0.35, gray(250));
    gr.addColorStop(0.7, gray(206));
    gr.addColorStop(1, gray(150));
    g.fillStyle = gr;
    g.fillRect(i * rw, 0, rw, S);
  }
  // Rust and grime running down from the top edge and sheet seams.
  for (let i = 0; i < 26; i++) {
    const x = rng.range(0, S), len = rng.range(40, 200);
    const gr = g.createLinearGradient(0, 0, 0, len);
    gr.addColorStop(0, 'rgba(120,70,36,0.3)');
    gr.addColorStop(1, 'rgba(120,70,36,0)');
    g.fillStyle = gr;
    g.fillRect(x, 0, rng.range(2, 9), len);
  }
  g.fillStyle = gray(70, 0.55);
  g.fillRect(0, 0, S, 3);
  g.fillRect(0, S - 2, S, 2);
  g.fillStyle = gray(90, 0.4);
  g.fillRect(0, 0, 2, S);
  g.fillRect(S / 2, 0, 2, S);
  grain(c, N.coarse, 512, 0.2, rng, 0.05);
  return { map: toTexture(c) };
}

function makeRoofing(rng, N) {
  const S = 256, rows = 10, rh = S / rows, sw = 20;
  const c = canvas(S);
  const g = c.getContext('2d');
  for (let r = 0; r < rows; r++) {
    for (let x = -sw; x < S + sw; x += sw) {
      const px = x + (r % 2 ? sw / 2 : 0);
      const v = rng.range(180, 246);
      const gr = g.createLinearGradient(0, r * rh, 0, (r + 1) * rh);
      gr.addColorStop(0, gray(v * 0.7));
      gr.addColorStop(0.25, gray(v));
      gr.addColorStop(1, gray(v * 0.92));
      g.fillStyle = gr;
      g.fillRect(px + 0.5, r * rh, sw - 1, rh);
      if (px < 0) g.fillRect(px + S + 0.5, r * rh, sw - 1, rh);
    }
  }
  grain(c, N.fine, 512, 0.2, rng, 0.1);
  return { map: toTexture(c) };
}

// One storey of shopfronts: four bays, 16 m by 4 m.
function makeShopfront(rng, N) {
  const W = 1024, H = 256, bw = W / 4;
  const c = canvas(W, H), e = canvas(W, H);
  const g = c.getContext('2d'), ge = e.getContext('2d');
  ge.fillStyle = '#000';
  ge.fillRect(0, 0, W, H);
  g.fillStyle = gray(232);
  g.fillRect(0, 0, W, H);
  const rm = rmCanvas(256, 0.85, 0);
  const kx = 256 / W, ky = 256 / H;
  const fascia = 50, plinth = 26;
  const glass = (x, y, w, h, lit, interior) => {
    const v = rng.range(44, 70);
    const gr = g.createLinearGradient(0, y, 0, y + h);
    gr.addColorStop(0, rgb(v + 40, v + 52, v + 62));
    gr.addColorStop(0.5, rgb(v, v + 6, v + 12));
    gr.addColorStop(1, rgb(v - 14, v - 10, v - 4));
    g.fillStyle = gr;
    g.fillRect(x, y, w, h);
    rm.set(0.1, 0.5);
    rm.g.fillRect(x * kx, y * ky, w * kx, h * ky);
    const warm = rng.chance(0.9);
    if (lit) {
      const eg = ge.createLinearGradient(0, y, 0, y + h);
      eg.addColorStop(0, warm ? 'rgb(255,200,128)' : 'rgb(176,206,246)');
      eg.addColorStop(1, warm ? 'rgb(150,96,50)' : 'rgb(80,104,140)');
      ge.fillStyle = eg;
      ge.fillRect(x, y, w, h);
    }
    if (interior) {
      // Shelves and goods seen through the glass.
      for (let i = 0; i < 3; i++) {
        const sy = y + h * (0.3 + i * 0.22);
        g.fillStyle = gray(30, 0.45);
        g.fillRect(x + 6, sy, w - 12, 3);
        for (let px = x + 8; px < x + w - 16; px += rng.range(9, 20)) {
          const col = rgb(rng.range(60, 230), rng.range(60, 210), rng.range(60, 200), 0.55);
          const bh2 = rng.range(8, 20);
          g.fillStyle = col;
          g.fillRect(px, sy - bh2, rng.range(5, 12), bh2);
          if (lit) { ge.fillStyle = 'rgba(0,0,0,0.45)'; ge.fillRect(px, sy - bh2, 8, bh2 + 3); }
        }
      }
    }
  };
  for (let b = 0; b < 4; b++) {
    const x0 = b * bw;
    const lit = b !== 2;
    // Pilaster between shops.
    g.fillStyle = gray(206);
    g.fillRect(x0, 0, 12, H);
    g.fillRect(x0 + bw - 12, 0, 12, H);
    if (b === 1) {
      // Recessed door with side lights and a transom.
      glass(x0 + 18, fascia + 6, 70, H - fascia - plinth - 6, lit, true);
      glass(x0 + bw - 88, fascia + 6, 70, H - fascia - plinth - 6, lit, true);
      g.fillStyle = gray(70);
      g.fillRect(x0 + 94, fascia + 4, 68, H - fascia - 4);
      glass(x0 + 100, fascia + 40, 56, H - fascia - 62, lit, false);
      glass(x0 + 100, fascia + 8, 56, 26, lit, false);
      g.fillStyle = gray(220);
      g.fillRect(x0 + 146, fascia + 120, 5, 26);
    } else {
      glass(x0 + 18, fascia + 6, bw - 36, H - fascia - plinth - 6, lit, b !== 3);
      g.fillStyle = gray(90);
      g.fillRect(x0 + bw / 2 - 2, fascia + 6, 4, H - fascia - plinth - 6);
      if (b === 3) {
        // Roller shutter half down.
        g.fillStyle = gray(176);
        g.fillRect(x0 + 18, fascia + 6, bw - 36, 70);
        g.fillStyle = gray(120, 0.6);
        for (let y = fascia + 10; y < fascia + 76; y += 7) g.fillRect(x0 + 18, y, bw - 36, 2);
        ge.fillStyle = '#000';
        ge.fillRect(x0 + 18, fascia + 6, bw - 36, 70);
      }
    }
    // Frame, plinth and fascia.
    g.strokeStyle = gray(60);
    g.lineWidth = 4;
    g.strokeRect(x0 + 16, fascia + 4, bw - 32, H - fascia - plinth - 2);
    g.fillStyle = gray(110);
    g.fillRect(x0 + 12, H - plinth, bw - 24, plinth);
    g.fillStyle = gray(150);
    g.fillRect(x0, 0, bw, fascia);
    g.fillStyle = gray(70, 0.5);
    g.fillRect(x0, fascia - 3, bw, 3);
  }
  g.fillStyle = gray(40, 0.35);
  g.fillRect(0, H - 6, W, 6);
  grain(c, N.fine, 512, 0.1, rng, 0.04);
  const rmTex = toTexture(rm.c, { srgb: false, aniso: 4 });
  return { map: toTexture(c), emissiveMap: toTexture(e, { aniso: 4 }), roughnessMap: rmTex, metalnessMap: rmTex };
}

// ----------------------------------------------------------- detail atlas ----
// Invented shop names: none is a real brand.
export const SHOP_NAMES = [
  ["MOLA'S BAKERY", '#f3e2c0', '#7a2e1a', 'serif'], ['TIDEWATER BOOKS', '#1f3a4a', '#f0e6c8', 'serif'],
  ['PALMJACK HARDWARE', '#b5381f', '#fff4dc', 'sans-serif'], ['GULLWING CAFE', '#f6f1e4', '#2c5a6a', 'serif'],
  ['PALE SHORE SURF', '#27a3a8', '#fffbe8', 'sans-serif'], ['CINDER ROW TOOLS', '#30312f', '#f2b632', 'sans-serif'],
  ['FERNSIDE FLORIST', '#2f6b3f', '#fbe9ef', 'serif'], ['SALTYARD FISH CO', '#e8eef2', '#1d4f7a', 'sans-serif'],
  ['MARROW ST DELI', '#7c1f2b', '#f8e8c8', 'serif'], ['GLASSWELL OPTICS', '#f4f6f8', '#22303c', 'sans-serif'],
  ['BRINE & BARREL', '#3a2a1c', '#e8c27a', 'serif'], ['LANTERN NOODLES', '#c8321e', '#ffe9a8', 'sans-serif'],
  ['COPPER KETTLE', '#b0683a', '#fff3e0', 'serif'], ['HARBOR PAWN', '#f2c230', '#1c1c1c', 'sans-serif'],
  ['NIGHTJAR RECORDS', '#1b1b2c', '#f25fa8', 'sans-serif'], ['VELA PHARMACY', '#ffffff', '#1e8a4c', 'sans-serif'],
  ['OTTER LAUNDRY', '#5aa9d6', '#ffffff', 'sans-serif'], ['DRIFT DINER', '#f6e9d0', '#c2372b', 'serif'],
  ['QUILL STATIONERS', '#2c3e2e', '#e9dfc0', 'serif'], ['HALYARD OUTFITTERS', '#d8d2c0', '#2d3a2a', 'sans-serif'],
  ['PICO TACOS', '#f08a24', '#3a1808', 'sans-serif'], ['EMBERLINE GRILL', '#201814', '#ff7a2e', 'serif'],
  ['MOTH & MOON TAILOR', '#2a2440', '#e6dcb8', 'serif'], ['ZEPHYR CYCLES', '#eaf2f0', '#d2452c', 'sans-serif'],
  ['KELP SUSHI', '#18332c', '#eaf6e2', 'sans-serif'], ['COPPER KETTLE CAFE', '#3c2414', '#f0d48a', 'serif'],
  ['HERON SAVINGS', '#0f3050', '#dfe9f2', 'serif'], ['SUNDIAL WATCHES', '#f0ead8', '#6a4a1c', 'serif'],
  ['JUNIPER MARKET', '#3f7a3a', '#ffffff', 'sans-serif'], ['ANCHOR BARBER', '#ffffff', '#b02a2a', 'sans-serif'],
  ['MIRELA SHOES', '#f2d8de', '#5a2038', 'serif'], ['FOXGLOVE TEA', '#6a3f7a', '#f6ecd8', 'serif'],
];
const BILLBOARDS = [
  ['VISIT PALE SHORE', 'sun, sand, bad ideas', '#2aa6c8', '#ffe27a', '#fff'],
  ['GULLWING AIR TOURS', 'see it all from above', '#f4efe2', '#c2452b', '#22303c'],
  ['BRINE SODA', 'salty. fizzy. why not.', '#d23c2a', '#fff3d8', '#fff'],
  ['RADIO RUST 99.9', 'the sound of the island', '#1c1830', '#f25fa8', '#ffe27a'],
];

function fitText(g, text, w, h, family, weight = 'bold') {
  let px = h;
  g.font = `${weight} ${px}px ${family}`;
  const m = g.measureText(text).width;
  if (m > w) px = Math.max(6, (px * w) / m);
  g.font = `${weight} ${px | 0}px ${family}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
}

// ---- wall murals ----
// Six original designs, flat paint with a worn edge: a sunset with palms,
// rolling waves, a deco sunburst, big tropical leaves, a striped wave
// band and a school of fish. Brand colors: turquoise, coral, sunset
// orange, yellow, deep purple.
export const MURALS = 6;
const MP = { teal: '#27b5b0', coral: '#f0705a', orange: '#f49a3c', yellow: '#f7d046', purple: '#4a2a6e', cream: '#f6ecd8', deep: '#1e5e66', leaf: '#1f7a55' };
function paintMural(g, i, w, h) {
  const fillPath = (pts, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(pts[0], pts[1]); for (let k = 2; k < pts.length; k += 2) g.lineTo(pts[k], pts[k + 1]); g.closePath(); g.fill(); };
  if (i === 0) {
    // Sunset: bands from purple to orange, a sun, two palms.
    const bands = [MP.purple, '#7a3a7e', MP.coral, MP.orange, MP.yellow];
    for (let k = 0; k < 5; k++) { g.fillStyle = bands[k]; g.fillRect(0, (k * h) / 5, w, h / 5 + 1); }
    g.fillStyle = '#ffe9a8'; g.beginPath(); g.arc(w * 0.62, h * 0.72, h * 0.3, Math.PI, 0); g.fill();
    for (let k = 0; k < 4; k++) { g.fillStyle = MP.purple; g.fillRect(w * 0.4, h * (0.74 + k * 0.06), w * 0.45, h * 0.025); }
    for (const [x, t] of [[0.18, 0.12], [0.86, 0.2]]) {
      g.strokeStyle = '#2a1840'; g.lineWidth = 5; g.beginPath(); g.moveTo(w * x, h); g.quadraticCurveTo(w * (x + 0.03), h * 0.6, w * (x - 0.02), h * t + 8); g.stroke();
      for (let a = 0; a < 6; a++) {
        const ang = -Math.PI + (a / 5) * Math.PI, cx = w * (x - 0.02), cy = h * t + 8;
        fillPath([cx, cy, cx + Math.cos(ang - 0.15) * 30, cy + Math.sin(ang - 0.15) * 16 + 10, cx + Math.cos(ang) * 34, cy + Math.sin(ang) * 18 + 14], '#2a1840');
      }
    }
  } else if (i === 1) {
    // Waves: teal sea, rolling crests, a yellow sun.
    g.fillStyle = MP.cream; g.fillRect(0, 0, w, h);
    g.fillStyle = MP.yellow; g.beginPath(); g.arc(w * 0.82, h * 0.26, h * 0.16, 0, TAU); g.fill();
    const rows = [[MP.teal, 0.42], [MP.deep, 0.6], [MP.teal, 0.78]];
    for (const [col, y0] of rows) {
      g.fillStyle = col; g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= w; x += 4) g.lineTo(x, h * y0 + Math.sin(x * 0.07 + y0 * 9) * 9 - Math.max(0, Math.sin(x * 0.035 + y0 * 5)) * 10);
      g.lineTo(w, h); g.closePath(); g.fill();
      g.strokeStyle = MP.cream; g.lineWidth = 3; g.beginPath();
      for (let x = 0; x <= w; x += 4) { const y = h * y0 + Math.sin(x * 0.07 + y0 * 9) * 9 - Math.max(0, Math.sin(x * 0.035 + y0 * 5)) * 10; if (x === 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke();
    }
  } else if (i === 2) {
    // Deco sunburst from the bottom middle.
    g.fillStyle = MP.cream; g.fillRect(0, 0, w, h);
    const cols = [MP.coral, MP.yellow, MP.teal, MP.orange, MP.purple];
    for (let k = 0; k < 15; k++) {
      const a0 = Math.PI + (k / 15) * Math.PI, a1 = Math.PI + ((k + 0.55) / 15) * Math.PI;
      fillPath([w / 2, h, w / 2 + Math.cos(a0) * w, h + Math.sin(a0) * w, w / 2 + Math.cos(a1) * w, h + Math.sin(a1) * w], cols[k % 5]);
    }
    g.fillStyle = MP.purple; g.beginPath(); g.arc(w / 2, h, h * 0.34, Math.PI, 0); g.fill();
    g.fillStyle = MP.yellow; g.beginPath(); g.arc(w / 2, h, h * 0.24, Math.PI, 0); g.fill();
  } else if (i === 3) {
    // Big tropical leaves on coral.
    g.fillStyle = MP.coral; g.fillRect(0, 0, w, h);
    const leaf = (x, y, r, rot, col) => {
      g.save(); g.translate(x, y); g.rotate(rot); g.fillStyle = col;
      g.beginPath(); g.ellipse(0, 0, r, r * 0.55, 0, 0, TAU); g.fill();
      g.strokeStyle = MP.coral; g.lineWidth = 2.5;
      for (let k = -3; k <= 3; k++) { g.beginPath(); g.moveTo(0, 0); g.lineTo(r * Math.cos(k * 0.38), r * 0.55 * Math.sin(k * 0.38) * 1.6); g.stroke(); }
      g.beginPath(); g.moveTo(-r, 0); g.lineTo(r, 0); g.stroke();
      g.restore();
    };
    leaf(40, 70, 44, -0.5, MP.leaf); leaf(120, 40, 40, 0.4, '#2a9a6a'); leaf(200, 80, 48, -0.2, MP.leaf); leaf(150, 110, 34, 0.9, '#2a9a6a'); leaf(240, 20, 30, 1.2, MP.leaf);
    g.fillStyle = MP.yellow; for (const [x, y] of [[90, 100], [178, 30], [20, 20]]) { g.beginPath(); g.arc(x, y, 7, 0, TAU); g.fill(); }
  } else if (i === 4) {
    // A striped wave band.
    g.fillStyle = MP.purple; g.fillRect(0, 0, w, h);
    const cols = [MP.teal, MP.cream, MP.coral, MP.yellow, MP.orange];
    for (let k = 0; k < 5; k++) {
      g.fillStyle = cols[k]; g.beginPath(); g.moveTo(0, h);
      for (let x = 0; x <= w; x += 4) g.lineTo(x, h * (0.2 + k * 0.15) + Math.sin(x * 0.045 + k * 0.6) * 12);
      g.lineTo(w, h); g.closePath(); g.fill();
    }
  } else {
    // A school of fish on deep purple.
    g.fillStyle = '#2c1c52'; g.fillRect(0, 0, w, h);
    g.fillStyle = MP.deep; g.beginPath(); g.ellipse(w / 2, h * 1.05, w * 0.6, h * 0.35, 0, 0, TAU); g.fill();
    const cols = [MP.yellow, MP.orange, MP.teal, MP.coral];
    for (let k = 0; k < 16; k++) {
      const x = 14 + ((k * 53) % 230), y = 16 + ((k * 37) % 92), s = 6 + (k % 4) * 2;
      g.fillStyle = cols[k % 4];
      g.beginPath(); g.ellipse(x, y, s * 1.5, s * 0.75, 0, 0, TAU); g.fill();
      fillPath([x - s * 1.2, y, x - s * 2.4, y - s * 0.8, x - s * 2.4, y + s * 0.8], cols[k % 4]);
      g.fillStyle = '#1a1030'; g.beginPath(); g.arc(x + s * 0.8, y - s * 0.15, 1.6, 0, TAU); g.fill();
    }
  }
  // Weather: a soft worn edge and a few chips, so it reads as paint on a wall.
  const vg = g.createLinearGradient(0, 0, 0, h);
  vg.addColorStop(0, 'rgba(255,255,255,0.08)'); vg.addColorStop(0.85, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(40,30,20,0.18)');
  g.fillStyle = vg; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(240,232,214,0.55)';
  for (let k = 0; k < 14; k++) { const x = (k * 97) % w, y = (k * 61) % h; g.fillRect(x, y, 2 + (k % 3), 1 + (k % 2)); }
}

function makeDetails(rng, streetNames, layoutOnly = false) {
  // The sign atlas holds every street name of the region (docs/PLAN_V3.md
  // 2.1 item 11): past 32 names the atlas doubles in height and the
  // plates (white on green, drawn last) get a little lower.
  // The atlas is 1024 tall when everything fits (the island), else 2048:
  // a first pass lays it out without drawing (A1b: South Beach's 27 names
  // overflowed 1024 and the posters were left out).
  const many = streetNames.length > 32;
  const fill = (A) => {
  const addPlates = () => {
    const ph = many ? 24 : 32;
    streetNames.forEach((name, i) => {
      A.add('plate' + i, 128, ph, (g, ge, w, h) => {
        g.fillStyle = '#1f5a3c';
        g.fillRect(0, 0, w, h);
        g.strokeStyle = '#f4f4ec';
        g.lineWidth = 2;
        g.strokeRect(2, 2, w - 4, h - 4);
        g.fillStyle = '#f4f4ec';
        fitText(g, name, w - 12, many ? 16 : 19, 'sans-serif');
        g.fillText(name, w / 2, h / 2 + 1);
        ge.fillStyle = '#000';
      });
    });
  };
  // Shop signs: lit box signs, so the same art goes on the glow layer.
  SHOP_NAMES.forEach(([name, bg, fg, family], i) => {
    A.add('sign' + i, 256, 64, (g, ge, w, h) => {
      for (const ctx of [g, ge]) {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = fg;
        ctx.lineWidth = 3;
        ctx.strokeRect(5, 5, w - 10, h - 10);
        ctx.fillStyle = fg;
        fitText(ctx, name, w - 28, 34, family);
        ctx.fillText(name, w / 2, h / 2 + 2);
      }
      ge.fillStyle = 'rgba(0,0,0,0.3)';
      ge.fillRect(0, 0, w, h);
    });
  });
  BILLBOARDS.forEach(([title, sub, bg, accent, fg], i) => {
    A.add('bill' + i, 256, 128, (g, ge, w, h) => {
      for (const ctx of [g, ge]) {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = accent;
        if (i === 0) { ctx.beginPath(); ctx.arc(200, 44, 26, 0, TAU); ctx.fill(); ctx.fillRect(0, 96, w, 32); }
        else if (i === 1) { ctx.beginPath(); ctx.moveTo(20, 96); ctx.lineTo(236, 60); ctx.lineTo(236, 72); ctx.lineTo(20, 108); ctx.fill(); }
        else if (i === 2) { for (let k = 0; k < 9; k++) { ctx.beginPath(); ctx.arc(24 + k * 26, 104 - (k % 3) * 9, 6 + (k % 2) * 3, 0, TAU); ctx.fill(); } }
        else { for (let k = 0; k < 16; k++) ctx.fillRect(12 + k * 15, 100 - Math.abs(Math.sin(k * 1.3)) * 30, 8, 60); }
        ctx.fillStyle = fg;
        fitText(ctx, title, w - 30, 34, 'sans-serif');
        ctx.fillText(title, w / 2, 36);
        fitText(ctx, sub, w - 50, 17, 'serif', 'italic');
        ctx.fillText(sub, w / 2, 68);
      }
      ge.fillStyle = 'rgba(0,0,0,0.5)';
      ge.fillRect(0, 0, w, h);
    });
  });
  // Street name plates (the island's 32 here, as before).
  if (!many) addPlates();
  // House window: white trim, two sashes. Lit warm at night.
  const houseWindow = (lit, curtain) => (g, ge, w, h) => {
    g.fillStyle = '#f6f4ee';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#c9c6bd';
    g.fillRect(0, h - 10, w, 10);
    const gr = g.createLinearGradient(0, 12, 0, h - 16);
    gr.addColorStop(0, '#7f96ac');
    gr.addColorStop(1, '#2c3a48');
    g.fillStyle = gr;
    g.fillRect(12, 12, w - 24, h - 30);
    if (curtain) {
      g.fillStyle = 'rgba(240,232,214,0.92)';
      g.fillRect(12, 12, 26, h - 30);
      g.fillRect(w - 38, 12, 26, h - 30);
    }
    g.fillStyle = '#f6f4ee';
    g.fillRect(w / 2 - 3, 12, 6, h - 30);
    g.fillRect(12, h / 2 - 6, w - 24, 5);
    if (lit) {
      ge.fillStyle = 'rgb(255,204,132)';
      ge.fillRect(12, 12, w - 24, h - 30);
      ge.fillStyle = 'rgba(0,0,0,0.5)';
      ge.fillRect(12, 12, w - 24, 20);
      ge.fillStyle = '#000';
      ge.fillRect(w / 2 - 3, 12, 6, h - 30);
      ge.fillRect(12, h / 2 - 6, w - 24, 5);
    }
  };
  A.add('hwin0', 128, 128, houseWindow(true, true));
  A.add('hwin1', 128, 128, houseWindow(false, false));
  A.add('hwin2', 128, 128, houseWindow(true, false));
  A.add('door', 64, 128, (g, ge, w, h) => {
    g.fillStyle = '#f6f4ee';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#b8b0a0';
    g.fillRect(6, 6, w - 12, h - 6);
    g.strokeStyle = 'rgba(0,0,0,0.3)';
    g.lineWidth = 2;
    g.strokeRect(13, 14, w - 26, 40);
    g.strokeRect(13, 64, w - 26, 50);
    g.fillStyle = '#3a4654';
    g.fillRect(17, 18, w - 34, 22);
    g.fillStyle = '#d8c070';
    g.fillRect(w - 18, 66, 5, 5);
    ge.fillStyle = 'rgb(200,160,100)';
    ge.fillRect(17, 18, w - 34, 22);
  });
  A.add('garage', 128, 128, (g, ge, w, h) => {
    g.fillStyle = '#f6f4ee';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#d8d6d0';
    g.fillRect(6, 8, w - 12, h - 8);
    g.fillStyle = 'rgba(0,0,0,0.22)';
    for (let y = 8; y < h; y += 30) g.fillRect(6, y, w - 12, 3);
    for (let x = 6 + (w - 12) / 4; x < w - 8; x += (w - 12) / 4) g.fillRect(x, 8, 2, h - 8);
  });
  A.add('roller', 128, 128, (g, ge, w, h) => {
    g.fillStyle = '#5c5f63';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#b9bcc0';
    g.fillRect(8, 10, w - 16, h - 10);
    for (let y = 10; y < h; y += 6) {
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.fillRect(8, y + 4, w - 16, 2);
      g.fillStyle = 'rgba(255,255,255,0.25)';
      g.fillRect(8, y, w - 16, 1);
    }
    g.fillStyle = '#d9a833';
    for (let x = 8; x < w - 8; x += 16) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 8, h); g.lineTo(x + 16, h - 8); g.lineTo(x + 8, h - 8); g.fill(); }
    g.fillStyle = 'rgba(90,50,24,0.25)';
    for (let i = 0; i < 8; i++) g.fillRect(rng.range(8, w - 12), rng.range(10, 60), rng.range(2, 5), rng.range(20, 60));
  });
  A.add('cdoor', 128, 128, (g, ge, w, h) => {
    // Shipping container end: two doors with locking bars.
    g.fillStyle = '#e8e8e8';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(0,0,0,0.5)';
    g.lineWidth = 3;
    g.strokeRect(3, 3, w - 6, h - 6);
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.fillRect(w / 2 - 1.5, 3, 3, h - 6);
    g.fillStyle = '#9a9a9a';
    for (const x of [22, 46, 80, 104]) g.fillRect(x, 6, 4, h - 12);
    g.fillStyle = 'rgba(0,0,0,0.18)';
    for (let y = 16; y < h; y += 14) g.fillRect(4, y, w - 8, 2);
  });
  // Picket fence: see-through between the pales.
  A.add('fence', 128, 64, (g, ge, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#f2f0e8';
    for (let x = 2; x < w; x += 16) {
      g.fillRect(x, 10, 11, h - 10);
      g.beginPath(); g.moveTo(x, 10); g.lineTo(x + 5.5, 1); g.lineTo(x + 11, 10); g.fill();
    }
    g.fillRect(0, 20, w, 6);
    g.fillRect(0, 46, w, 6);
    g.fillStyle = 'rgba(0,0,0,0.12)';
    for (let x = 12; x < w; x += 16) g.fillRect(x, 10, 1.5, h - 10);
  });
  const roundSign = (bg, ring, text, fg, shape = 'circle') => (g, ge, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = ring;
    g.beginPath();
    if (shape === 'oct') {
      for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU; g.lineTo(w / 2 + Math.cos(a) * 31, h / 2 + Math.sin(a) * 31); }
    } else if (shape === 'rect') g.rect(8, 2, w - 16, h - 4);
    else g.arc(w / 2, h / 2, 30, 0, TAU);
    g.fill();
    g.fillStyle = bg;
    g.beginPath();
    if (shape === 'oct') {
      for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU; g.lineTo(w / 2 + Math.cos(a) * 27, h / 2 + Math.sin(a) * 27); }
    } else if (shape === 'rect') g.rect(12, 6, w - 24, h - 12);
    else g.arc(w / 2, h / 2, 23, 0, TAU);
    g.fill();
    g.fillStyle = fg;
    fitText(g, text, w - 28, shape === 'rect' ? 30 : 20, 'sans-serif');
    g.fillText(text, w / 2, h / 2 + 2);
  };
  A.add('stop', 64, 64, roundSign('#c42a22', '#f4f4f0', 'STOP', '#fff', 'oct'));
  // Chain-link fence for yards.
  A.add('mesh', 128, 64, (g, ge, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(170,176,180,0.95)';
    g.lineWidth = 1.6;
    for (let k = -h; k < w + h; k += 9) {
      g.beginPath(); g.moveTo(k, 0); g.lineTo(k + h, h); g.stroke();
      g.beginPath(); g.moveTo(k + h, 0); g.lineTo(k, h); g.stroke();
    }
    g.fillStyle = '#8f969b';
    g.fillRect(0, 0, w, 4);
    g.fillRect(0, h - 3, w, 3);
    g.fillRect(0, 0, 4, h);
  });
  A.add('bike', 128, 64, (g, ge, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#1c1c1e';
    g.lineWidth = 4;
    g.beginPath(); g.arc(26, 40, 20, 0, TAU); g.stroke();
    g.beginPath(); g.arc(100, 40, 20, 0, TAU); g.stroke();
    g.strokeStyle = '#ffffff';
    g.lineWidth = 4.5;
    g.beginPath();
    g.moveTo(26, 40); g.lineTo(50, 14); g.lineTo(88, 14); g.lineTo(100, 40);
    g.moveTo(50, 14); g.lineTo(62, 40); g.lineTo(88, 14);
    g.moveTo(26, 40); g.lineTo(62, 40);
    g.stroke();
    g.strokeStyle = '#1c1c1e';
    g.lineWidth = 4;
    g.beginPath(); g.moveTo(42, 8); g.lineTo(58, 8); g.moveTo(86, 16); g.lineTo(84, 4); g.lineTo(96, 4); g.stroke();
  });
  A.add('speed', 64, 64, roundSign('#f6f6f2', '#c42a22', '50', '#111'));
  A.add('park', 64, 64, roundSign('#1f55a8', '#f4f4f0', 'P', '#fff', 'rect'));
  A.add('busstop', 64, 64, roundSign('#f2c230', '#1c1c1c', 'BUS', '#1c1c1c', 'rect'));
  for (let i = 0; i < 4; i++) {
    A.add('poster' + i, 64, 64, (g, ge, w, h) => {
      const cols = [['#e8d8b0', '#b5381f'], ['#20303c', '#f2c230'], ['#f0f0ea', '#27a3a8'], ['#5a2038', '#f6ecd8']][i];
      for (const ctx of [g, ge]) {
        ctx.fillStyle = cols[0];
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = cols[1];
        ctx.beginPath(); ctx.arc(32, 24, 13, 0, TAU); ctx.fill();
        ctx.fillRect(8, 44, 48, 5);
        ctx.fillRect(14, 53, 36, 3);
      }
      ge.fillStyle = 'rgba(0,0,0,0.45)';
      ge.fillRect(0, 0, w, h);
    });
  }
  A.add('vent', 64, 64, (g, ge, w, h) => {
    g.fillStyle = '#c8cacc';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#3c3e42';
    for (let y = 8; y < h - 6; y += 8) g.fillRect(6, y, w - 12, 4);
    g.strokeStyle = '#8e9094';
    g.lineWidth = 3;
    g.strokeRect(1.5, 1.5, w - 3, h - 3);
  });
  // Glass balcony front: frosted panels, posts and a handrail.
  A.add('rail', 64, 16, (g, ge, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h);
    gr.addColorStop(0, 'rgb(214,232,240)');
    gr.addColorStop(0.45, 'rgb(170,196,210)');
    gr.addColorStop(0.55, 'rgb(236,246,250)');
    gr.addColorStop(1, 'rgb(150,176,192)');
    g.fillStyle = gr;
    g.fillRect(0, 4, w, h - 4);
    g.fillStyle = 'rgb(96,102,108)';
    g.fillRect(0, 0, w, 4);
    for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 2.5, h);
  });
  // Roof railing: posts and two rails, see-through.
  A.add('railing', 64, 16, (g, ge, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgb(150,156,162)';
    g.fillRect(0, 0, w, 3.5);
    g.fillRect(0, h * 0.5, w, 2.5);
    g.fillRect(0, h - 3, w, 3);
    for (let x = 1; x < w; x += 21.3) g.fillRect(x, 0, 3, h);
  });
  // Palm frond seen from above: a rib along +u (v = 0.5) with tapered
  // leaflets swept toward the tip, deep green at the rib, lighter out
  // along each leaflet and yellowed at the tips, a few torn or missing;
  // gaps between them cut out. Its own number stream.
  A.add('frond', 256, 64, (g, ge, w, h) => {
    g.clearRect(0, 0, w, h);
    let q = 4711;
    const rnd = () => ((q = (Math.imul(q, 1103515245) + 12345) >>> 0) / 4294967296);
    // (2026-12-20, D's reference videos: fine, dark feathery leaflets with
    // sky between them, not broad lime fans.)
    // (2026-12-23: a living green, a coconut palm's long feather; and a
    // faint green film under the leaflets, out to their tips. Alone, the
    // leaflets are a texel or two wide: a few meters off their smaller
    // copies of the picture fell under the alpha cut and the whole feather
    // went, leaving a bare rib that grew its leaflets as the camera came
    // up to it. With the film the gaps stay under the cut up close (sky
    // between the leaflets) and the averaged picture stays over it far off
    // (a solid feather): a frond never loses its leaflets.)
    const N = 44, cy = h / 2;
    const reach = (t) => (cy - 1.5) * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.06 + 0.05)), 0.65);
    // The whole cell in the leaf green, all but clear: the smaller copies
    // average green with green, not with black (no dark far fronds).
    g.fillStyle = 'rgba(52,104,38,0.04)';
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(52,104,38,0.41)';
    for (const sgn of [-1, 1]) {
      g.beginPath();
      g.moveTo(0, cy);
      for (let i = 0; i <= 32; i++) {
        const t = i / 32, len = reach(t) * 0.9;
        g.lineTo(3 + t * (w - 6) + len * (0.75 + t * 0.35) * 0.9, cy + sgn * len);
      }
      g.lineTo(w, cy);
      g.closePath();
      g.fill();
    }
    for (const sgn of [-1, 1]) {
      for (let i = 0; i < N; i++) {
        const t = (i + rnd() * 0.6) / N;
        if (rnd() < 0.05) continue; // a torn-out leaflet
        const x0 = 3 + t * (w - 6);
        const len = reach(t) * (0.86 + rnd() * 0.14);
        if (len < 2) continue;
        // Swept forward, more so toward the tip; a slight droop curve.
        const sweep = 0.75 + t * 0.35 + (rnd() - 0.5) * 0.2;
        const ex = x0 + len * sweep, ey = cy + sgn * len;
        const mx = x0 + len * sweep * 0.35, my = cy + sgn * len * 0.62;
        const bw = 2.1 + (1 - t) * 0.7;
        const k = 0.85 + rnd() * 0.3;
        // Three pieces: rib green, leaf green, yellowed tip.
        const cols = [[34 * k, 80 * k, 30 * k], [58 * k, 114 * k, 40 * k], [124 * k, 136 * k, 60 * k]];
        const seg = [[0, 0.45], [0.45, 0.82], [0.82, 1]];
        for (let s = 0; s < 3; s++) {
          const [a, b] = seg[s];
          const P = (u) => {
            const iu = 1 - u;
            return [iu * iu * x0 + 2 * iu * u * mx + u * u * ex, iu * iu * cy + 2 * iu * u * my + u * u * ey];
          };
          const [ax, ay] = P(a), [bx, by] = P(b), [cx2, cy2] = P((a + b) / 2);
          const wa = bw * (1 - a * 0.5), wb = bw * (1 - b * 0.5);
          g.fillStyle = rgb(cols[s][0], cols[s][1], cols[s][2]);
          g.beginPath();
          g.moveTo(ax - wa * 0.5, ay);
          g.quadraticCurveTo(cx2 - (wa + wb) * 0.25, cy2, bx - wb * 0.5, by);
          g.lineTo(bx + wb * 0.5, by);
          g.quadraticCurveTo(cx2 + (wa + wb) * 0.25, cy2, ax + wa * 0.5, ay);
          g.closePath();
          g.fill();
        }
      }
    }
    // The rib: pale yellow-green, thinning toward the tip.
    g.fillStyle = 'rgb(132,128,80)';
    g.beginPath();
    g.moveTo(0, cy - 2.2); g.lineTo(w, cy - 0.5); g.lineTo(w, cy + 0.5); g.lineTo(0, cy + 2.2);
    g.closePath();
    g.fill();
  });
  // A fan palm leaf seen from above: stiff segments radiating from the
  // stalk (bottom middle), split at their tips, over half a circle.
  A.add('fanleaf', 128, 64, (g, ge, w, h) => {
    g.clearRect(0, 0, w, h);
    let q = 9137;
    const rnd = () => ((q = (Math.imul(q, 1103515245) + 12345) >>> 0) / 4294967296);
    const ox = w / 2, oy = h - 1.5, R = h - 3;
    const N = 36;
    for (let i = 0; i < N; i++) {
      const a = Math.PI * (1.04 + (i / (N - 1)) * 0.92) + (rnd() - 0.5) * 0.04;
      const r = R * (0.84 + rnd() * 0.16) * (0.82 + 0.18 * Math.sin((i / (N - 1)) * Math.PI));
      const ca = Math.cos(a), sa = Math.sin(a), px = -sa, pz = ca;
      const k = 0.85 + rnd() * 0.3;
      const hw = 1.25;
      // Joined blade to 62 %, then a split, yellowed tip.
      const pt = (d, s) => [ox + ca * d + px * s, oy + sa * d + pz * s];
      g.fillStyle = rgb(30 * k, 70 * k, 34 * k);
      g.beginPath();
      let p = pt(1, 0); g.moveTo(p[0], p[1]);
      p = pt(r * 0.62, hw); g.lineTo(p[0], p[1]);
      p = pt(r * 0.62, -hw); g.lineTo(p[0], p[1]);
      g.closePath(); g.fill();
      for (const s of [-1, 1]) {
        g.fillStyle = rgb(52 * k, 88 * k, 40 * k);
        g.beginPath();
        p = pt(r * 0.6, s * hw); g.moveTo(p[0], p[1]);
        p = pt(r * 0.6, 0); g.lineTo(p[0], p[1]);
        p = pt(r * (0.92 + rnd() * 0.08), s * (hw + 0.8)); g.lineTo(p[0], p[1]);
        g.closePath(); g.fill();
      }
    }
  });
  // Palm bark, one trunk piece: gray-tan with leaf-scar rings (each a
  // dark line over a light lip), fine vertical fibers. The vertex color
  // gives the hue (light: the picture only darkens).
  A.add('palmbark', 32, 64, (g, ge, w, h) => {
    let q = 2027;
    const rnd = () => ((q = (Math.imul(q, 1103515245) + 12345) >>> 0) / 4294967296);
    g.fillStyle = gray(212);
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = gray(170 + rnd() * 60, 0.5);
      g.fillRect(rnd() * w, 0, 1, h);
    }
    const n = 6;
    for (let i = 0; i < n; i++) {
      const y = (i + 0.5) * (h / n);
      g.fillStyle = gray(236, 0.9);
      g.fillRect(0, y + 1.2, w, 2);
      g.fillStyle = gray(118);
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= w; x += 4) g.lineTo(x, y + Math.sin(x * 0.4 + i) * 0.6);
      for (let x = w; x >= 0; x -= 4) g.lineTo(x, y + 1.6 + Math.sin(x * 0.4 + i) * 0.6);
      g.closePath();
      g.fill();
    }
  });
  // Foliage for round canopies: overlapping leaf dabs, light on top of
  // dark, gray so the vertex color sets the green. Its own number
  // stream (the shared one is left alone).
  A.add('leaves', 64, 32, (g, ge, w, h) => {
    let q = 12345;
    const rnd = () => ((q = (Math.imul(q, 1103515245) + 12345) >>> 0) / 4294967296);
    // Light overall (the vertex color carries the green and the shade):
    // the leaf dabs only break the surface up.
    g.fillStyle = gray(178);
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 300; i++) {
      const x = rnd() * w, y = rnd() * h, v = 135 + rnd() * 120 * (0.6 + 0.4 * (1 - y / h));
      g.fillStyle = gray(v);
      g.beginPath();
      g.ellipse(x, y, 1 + rnd() * 1.6, 0.7 + rnd() * 1, rnd() * TAU, 0, TAU);
      g.fill();
    }
  });
  // A cluster of leaves on clear ground, for the leaf cards round a
  // canopy (props.js leafCards): pale (the vertex color carries the green
  // and the shade), lighter toward the top, thinning out to a ragged edge
  // the alpha test cuts. Its own number stream.
  A.add('leafcard', 128, 128, (g, ge, w, h) => {
    g.clearRect(0, 0, w, h);
    let q = 90210;
    const rnd = () => ((q = (Math.imul(q, 1103515245) + 12345) >>> 0) / 4294967296);
    for (let i = 0; i < 230; i++) {
      // Denser in the middle: a radius from the sum of two draws.
      const a = rnd() * TAU, d = (rnd() + rnd()) * 0.5 * w * 0.46;
      const x = w / 2 + Math.cos(a) * d, y = h / 2 + Math.sin(a) * d * 0.92;
      const v = 150 + rnd() * 80 + (1 - y / h) * 30 - (d / w) * 40;
      const l = 5 + rnd() * 5, bw = l * (0.38 + rnd() * 0.12), ang = a + (rnd() - 0.5) * 1.6;
      g.save();
      g.translate(x, y);
      g.rotate(ang);
      g.fillStyle = gray(Math.min(250, v));
      g.beginPath();
      g.moveTo(-l, 0);
      g.quadraticCurveTo(0, -bw, l, 0);
      g.quadraticCurveTo(0, bw, -l, 0);
      g.fill();
      // The midrib, a little darker.
      g.strokeStyle = gray(Math.max(0, v - 40), 0.6);
      g.lineWidth = 0.6;
      g.beginPath(); g.moveTo(-l * 0.8, 0); g.lineTo(l * 0.8, 0); g.stroke();
      g.restore();
    }
  });
  A.add('white', 64, 64, (g, ge, w, h) => {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
  });
  A.add('glow', 64, 64, (g, ge, w, h) => {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, w, h);
    ge.fillStyle = '#fff';
    ge.fillRect(0, 0, w, h);
  });
  // Crown light bands of the downtown towers (buildings.js litBand): one
  // flat cell per brand color (miamilook.js CROWN_LIT), read at its
  // middle; by day a pale frosted strip, at night the color itself.
  ['#19c3c0', '#ff5e5b', '#ff8a2b', '#ffd23f', '#8a4fe0'].forEach((col, k) => {
    A.add('lit' + k, 8, 8, (g, ge, w, h) => {
      g.fillStyle = '#fff';
      g.fillRect(0, 0, w, h);
      g.fillStyle = col;
      g.globalAlpha = 0.35;
      g.fillRect(0, 0, w, h);
      g.globalAlpha = 1;
      ge.fillStyle = col;
      ge.fillRect(0, 0, w, h);
    });
  });
  // Wall murals (look pass, owner 2026-12-18): original art in the brand
  // palette for blank ground-floor walls (buildings.js mural). Never lit.
  for (let i = 0; i < MURALS; i++) A.add('mural' + i, 256, 128, (g, ge, w, h) => { paintMural(g, i, w, h); ge.fillStyle = '#000'; ge.fillRect(0, 0, w, h); });
  // Every name of a Miami region: in the added rows below.
  if (many) addPlates();
  };
  const probe = createAtlas(1024, many ? 2048 : 1024, true);
  fill(probe);
  const height = many || probe.missed ? 2048 : 1024;
  if (layoutOnly) {
    const fit = createAtlas(1024, height, true);
    fill(fit);
    return { height, missed: fit.missed, rects: fit.rects };
  }
  const A = createAtlas(1024, height);
  fill(A);
  return {
    // (missed: pictures left out even at 2048; 0 for every map today.)
    missed: A.missed,
    map: toTexture(A.c, { repeat: false }),
    emissiveMap: toTexture(A.e, { repeat: false, aniso: 4 }),
    rects: A.rects,
  };
}

// The sign atlas a set of plate names gets, laid out without drawing (node
// tests: every region's set fits). { height, missed, rects }.
export const detailsLayout = (streetNames = []) => makeDetails(null, streetNames, true);

// Builds every texture once. streetNames: plate labels, in atlas order.
// (In two parts, so the texture worker paints the first while the main
// thread builds the city: paintBase needs only the seed; paintNamed the
// street names, with the generator where paintBase left it.)
export function createTextures(seed, streetNames = []) {
  const b = paintBase(seed);
  return paintNamed(b.textures, b.rng, b.N, streetNames);
}
export function paintBase(seed) {
  const rng = createRng(seed);
  const N = { fine: noiseField(512, 32, 4, rng, 0.6), coarse: noiseField(512, 4, 4, rng) };
  const textures = {
    asphalt: makeAsphalt(rng, N),
    sidewalk: makeSidewalk(rng, N),
    grass: makeGrass(rng, N),
    sand: makeSand(rng, N),
    wood: makeWood(rng, N),
    paint: makePaint(rng, N),
    decals: makeDecals(rng),
    glass: makeGlassFacade(rng, N),
    brick: makeBrickFacade(rng, N),
    office: makeConcreteFacade(rng, N),
    stucco: makeStuccoFacade(rng, N),
    siding: makeSiding(rng, N),
    corrugated: makeCorrugated(rng, N),
    roofing: makeRoofing(rng, N),
    shopfront: makeShopfront(rng, N),
  };
  return { textures, rng, N };
}
export function paintNamed(textures, rng, N, streetNames = []) {
  textures.details = makeDetails(rng, streetNames);
  textures.havana = makeHavanaFacade(rng, N);
  return textures;
}
