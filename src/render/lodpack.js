// Traffic car distance levels packed at build time (scripts/bakelods.mjs),
// so a phone does not run the edge collapse (render/lablod.js) while the
// player drives: 0.58.22 kept a worker busy for half a minute or more in the
// first minutes of play. One file per model, lod/<model key>.js (base64).
//
// Smaller than the levels as made (13.6 MB of Float32 for the fleet):
// positions as 16-bit steps of the level's own box (under 0.1 mm on a car),
// normals as 8-bit, colors as 8-bit sRGB (no banding in the darks), classes
// as bytes, indices as made. Decoded to the same arrays reduceFleet returns.
// Pure: no three.js, no DOM (node builds and tests use it too).

const MAGIC = 0x4c4f4450; // 'LODP'
const ATTRS = ['position', 'normal', 'color', 'cls', 'index'];

const toSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const SRGB_TO_LINEAR = new Float32Array(256);
for (let i = 0; i < 256; i++) SRGB_TO_LINEAR[i] = toLinear(i / 255);

const align4 = (n) => (n + 3) & ~3;

/** Levels of one model ({ near, wheel, mid, low, far }) as one buffer. */
export function encodeLevels(levels) {
  const head = { levels: [] };
  const parts = [];
  let size = 0;
  const add = (u8) => { parts.push(u8); size += align4(u8.byteLength); };
  for (const name of Object.keys(levels)) {
    const L = levels[name];
    for (const a of ATTRS) if (!L[a]) throw new Error(`level ${name} has no ${a}`);
    const n = L.cls.length;
    const p = L.position, min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
      const v = p[i * 3 + k];
      if (v < min[k]) min[k] = v;
      if (v > max[k]) max[k] = v;
    }
    if (!n) { min.fill(0); max.fill(0); }
    const qp = new Uint16Array(n * 3);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
      const r = max[k] - min[k];
      qp[i * 3 + k] = r > 0 ? Math.round(((p[i * 3 + k] - min[k]) / r) * 65535) : 0;
    }
    const qn = new Int8Array(n * 3);
    for (let i = 0; i < n * 3; i++) qn[i] = Math.max(-127, Math.min(127, Math.round(L.normal[i] * 127)));
    const qc = new Uint8Array(n * 3);
    for (let i = 0; i < n * 3; i++) qc[i] = Math.round(Math.max(0, Math.min(1, toSrgb(L.color[i]))) * 255);
    const qk = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const k = L.cls[i];
      if (!(k >= 0 && k < 256 && (k | 0) === k)) throw new Error(`level ${name}: class ${k} is not a byte`);
      qk[i] = k;
    }
    const big = L.index instanceof Uint32Array;
    head.levels.push({ name, n, ni: L.index.length, big, min, max });
    add(new Uint8Array(qp.buffer));
    add(new Uint8Array(qn.buffer));
    add(qc);
    add(qk);
    add(new Uint8Array(L.index.buffer, L.index.byteOffset, L.index.byteLength));
  }
  const json = new TextEncoder().encode(JSON.stringify(head));
  const out = new Uint8Array(8 + align4(json.byteLength) + size);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true);
  dv.setUint32(4, json.byteLength, true);
  out.set(json, 8);
  let o = 8 + align4(json.byteLength);
  for (const u8 of parts) { out.set(u8, o); o += align4(u8.byteLength); }
  return out;
}

/** The levels back from encodeLevels' buffer (an ArrayBuffer or Uint8Array). */
export function decodeLevels(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.byteLength < 8 || dv.getUint32(0, true) !== MAGIC) throw new Error('not a level pack');
  const jl = dv.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(u8.subarray(8, 8 + jl)));
  // A copy on a 4-aligned buffer, so the typed views below line up.
  const body = u8.slice(8 + align4(jl));
  let o = 0;
  const take = (bytes) => { const at = o; o += align4(bytes); return at; };
  const levels = {};
  for (const h of head.levels) {
    const { n, ni, big, min, max } = h;
    const qp = new Uint16Array(body.buffer, take(n * 6), n * 3);
    const qn = new Int8Array(body.buffer, take(n * 3), n * 3);
    const qc = new Uint8Array(body.buffer, take(n * 3), n * 3);
    const qk = new Uint8Array(body.buffer, take(n), n);
    const ib = ni * (big ? 4 : 2), io = take(ib);
    const position = new Float32Array(n * 3), normal = new Float32Array(n * 3), color = new Float32Array(n * 3), cls = new Float32Array(n);
    const s = [0, 1, 2].map((k) => (max[k] - min[k]) / 65535);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) position[i * 3 + k] = min[k] + qp[i * 3 + k] * s[k];
      const x = qn[i * 3] / 127, y = qn[i * 3 + 1] / 127, z = qn[i * 3 + 2] / 127, l = Math.hypot(x, y, z) || 1;
      normal[i * 3] = x / l; normal[i * 3 + 1] = y / l; normal[i * 3 + 2] = z / l;
      cls[i] = qk[i];
    }
    for (let i = 0; i < n * 3; i++) color[i] = SRGB_TO_LINEAR[qc[i]];
    const index = big ? new Uint32Array(body.buffer.slice(io, io + ib)) : new Uint16Array(body.buffer.slice(io, io + ib));
    levels[h.name] = { position, normal, color, cls, index };
  }
  return levels;
}
