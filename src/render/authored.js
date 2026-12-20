import { LAB_MODELS } from './labmodels.js';
// Car models built in Blender by script (scripts/blender/*.py, owner
// 2026-12-10: "build our own in Blender"), packed into src/render/models
// by scripts/pack-model.mjs. Each model replaces the near body, glass,
// lamps and wheel of one spec for the hero level (the player's own car on
// Normal and High, the special units such as the SWAT truck, and the
// showroom picture; vehiclemesh.js heroEntry).
// Fleet traffic, Low and the distant levels share reductions of this
// source once ready. The procedural family covers unavailable models.
//
// The geometry carries the same attributes as carbody.js (position,
// normal, color with the baked occlusion, aCls, uv), so it draws with the
// same shared materials: no new shader program.
//
// The data loads on its own (a dynamic import, one chunk per model, no
// network beyond the game's own files) once loadAuthored() is called;
// until then the hero level stays procedural.
import * as THREE from 'three';

const SOURCES = {
  ...LAB_MODELS,
  vesper: () => import('./models/vesper.gen.js'),
  outlaw: () => import('./models/outlaw.gen.js'),
  solstice: () => import('./models/solstice.gen.js'),
  sports: () => import('./models/kestrel.gen.js'),
  sedan: () => import('./models/brigham.gen.js'),
  suv: () => import('./models/tallgrass.gen.js'),
  muscle: () => import('./models/redtail.gen.js'),
  ghostwake: () => import('./models/ghostwake.gen.js'),
  compact: () => import('./models/marlow.gen.js'),
  sunchaser: () => import('./models/sunchaser.gen.js'),
  pickup: () => import('./models/fieldhand.gen.js'),
  tidewinder: () => import('./models/tidewinder.gen.js'),
  van: () => import('./models/cartway.gen.js'),
  convertible: () => import('./models/shoreline.gen.js'),
  crossover: () => import('./models/sandpiper.gen.js'),
  midsize: () => import('./models/avenel.gen.js'),
  minivan: () => import('./models/homestead.gen.js'),
  crewcab: () => import('./models/ironbark.gen.js'),
  nightheron: () => import('./models/nightheron.gen.js'),
  truck: () => import('./models/stockman.gen.js'),
  citybus: () => import('./models/crosstown.gen.js'),
  schoolbus: () => import('./models/larkfield.gen.js'),
  semi: () => import('./models/plainsman.gen.js'),
  taxi: () => import('./models/cab.gen.js'),
  police: () => import('./models/patrol.gen.js'),
  swat: () => import('./models/bulwark.gen.js'), // the SWAT unit's armored truck (spec.model)
  firetruck: () => import('./models/brandwell.gen.js'), // the fire engine (in place of the service kit's near body)
};
const cache = new Map(); // spec id -> { body, glass, lamps, wheel } | null while loading
let version = 0;

export function hasAuthored(specId) {
  return Object.prototype.hasOwnProperty.call(SOURCES, specId);
}

/** Version counter: goes up when a model finishes loading (vehiclemesh re-checks its hero cars). */
export function authoredVersion() {
  return version;
}

/** The decoded parts for a spec, or null (no model, or not loaded yet). */
export function authoredParts(specId) {
  return cache.get(specId) || null;
}

/** Start loading every model (or one). Resolves when done; never throws. */
export function loadAuthored(specId = null) {
  const ids = specId ? [specId] : Object.keys(SOURCES);
  return Promise.all(ids.map((id) => {
    if (!hasAuthored(id) || cache.has(id)) return null;
    cache.set(id, null);
    // Decode a part a task, then the roof pass in its own (together about
    // 100 ms in one task at 4x CPU behind the title: glitch-lab).
    return SOURCES[id]().then(async (m) => {
      const parts = decodeParts(m.HEAD, m.DATA);
      let s = parts.next();
      while (!s.done) {
        await nextTask();
        s = parts.next();
      }
      const roof = opaqueRoofParts(s.value);
      do await nextTask();
      while (!roof.next().done);
      cache.set(id, s.value);
      version++;
    }).catch(() => cache.delete(id));
  }));
}

const nextTask = () => new Promise((r) => (typeof setTimeout === 'function' ? setTimeout(r, 0) : r()));

// Base64 to bytes, a slice at a time (one atob of a whole model was a
// 100 ms task at 4x CPU). Slices are whole 4-character groups.
const B64_SLICE = 4 * 65536;
function* bytesOf(b64) {
  if (typeof atob !== 'function') return new Uint8Array(Buffer.from(b64, 'base64'));
  if (/[^A-Za-z0-9+/=]/.test(b64)) b64 = b64.replace(/[^A-Za-z0-9+/=]/g, '');
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  const u = new Uint8Array((b64.length / 4) * 3 - pad);
  let o = 0;
  for (let at = 0; at < b64.length; at += B64_SLICE) {
    if (at) yield;
    const s = atob(b64.slice(at, at + B64_SLICE));
    for (let i = 0; i < s.length; i++) u[o++] = s.charCodeAt(i);
  }
  return u;
}

/** Decode a packed model (scripts/pack-model.mjs) into BufferGeometries. */
export function decodeModel(head, data) {
  const parts = decodeParts(head, data);
  for (;;) {
    const s = parts.next();
    if (s.done) return s.value;
  }
}
// The same, yielding after the bytes and after each part.
function* decodeParts(head, data) {
  const bytes = yield* bytesOf(data);
  const buf = bytes.buffer;
  const out = {};
  for (const name in head.parts) {
    yield;
    const p = head.parts[name];
    const n = p.n;
    if (!n) continue; // an empty part (a bike has no glass) has no bounds: leave it out
    const qp = new Int16Array(buf, bytes.byteOffset + p.p, n * 3);
    const qn = new Int8Array(buf, bytes.byteOffset + p.nr, n * 3);
    const qc = new Uint8Array(buf, bytes.byteOffset + p.c, n * 3);
    const qk = new Uint8Array(buf, bytes.byteOffset + p.k, n);
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
    const cls = new Float32Array(n);
    for (let i = 0; i < n * 3; i++) {
      pos[i] = qp[i] / head.q;
      const c = qc[i] / 255;
      col[i] = c * c;
    }
    for (let i = 0; i < n; i++) {
      const x = qn[i * 3], y = qn[i * 3 + 1], z = qn[i * 3 + 2];
      const l = Math.hypot(x, y, z) || 1;
      nor[i * 3] = x / l;
      nor[i * 3 + 1] = y / l;
      nor[i * 3 + 2] = z / l;
      cls[i] = qk[i];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aCls', new THREE.BufferAttribute(cls, 1));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    const idx = p.i32 ? new Uint32Array(buf.slice(bytes.byteOffset + p.x, bytes.byteOffset + p.x + p.i * 4))
      : new Uint16Array(buf.slice(bytes.byteOffset + p.x, bytes.byteOffset + p.x + p.i * 2));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    // Negative U encodes a clear screen's opacity. Zero keeps stock glass.
    if (name === 'glass' && p.opacity > 0 && p.opacity <= 1) {
      for (let i = 0; i < n; i++) g.attributes.uv.setX(i, -p.opacity);
    }
    if (name === 'lamps') lampCells(g);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    out[name] = g;
  }
  return out;
}

// Lamp cells of the shared lamp atlas and strip (vehiclemats.js lampMaterial):
// the head lamps take the bright running-lamp cell (u 0.156, lit by day,
// white at night), the tail lamps the tail cell (u 0.531, dim, bright on
// the brake). Class 0 like carbody.js lamps, and the two crumple targets
// (zero: the model's lamps stay put).
export const HEAD_U = 0.156, TAIL_U = 0.531;
function lampCells(g) {
  const p = g.attributes.position, uv = g.attributes.uv, k = g.attributes.aCls;
  for (let i = 0; i < p.count; i++) {
    uv.setXY(i, p.getX(i) > 0 ? HEAD_U : TAIL_U, 0.5);
    k.setX(i, 0);
  }
  g.morphAttributes.position = [new THREE.BufferAttribute(new Float32Array(p.count * 3), 3), new THREE.BufferAttribute(new Float32Array(p.count * 3), 3)];
  g.morphTargetsRelative = true;
}

// A solid roof (owner playtest 0.58: "roofs appear to be transparent
// glass", "internal frames visible"). Most packed cars carry a flat glass
// panel on the roof (0.1 to 0.8 m2: every Asset Lab car, the starter
// Baywood Grand, the patrol car) with nothing but the cabin 0.2 to 1.2 m
// below it, so from any chase camera the roof read as a window onto the
// seats. The roof is cut in one straight strip across the car (QA 0.58.7:
// a cut by triangle left notched paint patches and half the glass roof):
// along the middle of the car (|z| < ROOF_MID_M) the glass that lies within
// ROOF_BAND_M of the body's top gives the strip's front and back x; every
// glass triangle whose middle lies in that strip and that faces up more
// than sideways (normal y over ROOF_NY) moves into the body as paint: class 0
// with the color of the nearest painted roof vertex (a two-tone roof or a
// livery stays). The windshield and back glass past the strip and the side
// windows stay glass. Cars only (the craft canopies are glass on purpose;
// craftmodels.js decodes its own). Returns the number of triangles moved.
export const ROOF_NY = 0.5, ROOF_BAND_M = 0.15, ROOF_MID_M = 0.25;
export function opaqueRoof(model) {
  const r = opaqueRoofParts(model);
  for (;;) {
    const s = r.next();
    if (s.done) return s.value;
  }
}
// The same, yielding between its stages (loadAuthored: a task each).
function* opaqueRoofParts(model) {
  const body = model && model.body, glass = model && model.glass;
  if (!body || !glass || !glass.index || !body.index) return 0;
  const bp = body.attributes.position, bk = body.attributes.aCls, gp = glass.attributes.position;
  const P = bp.array; // plain float arrays from decodeModel: bp.getY(i) === P[i * 3 + 1]
  let top = -Infinity;
  for (let i = 0; i < bp.count; i++) if (P[i * 3 + 1] > top) top = P[i * 3 + 1];
  const gi = glass.index.array, nt = gi.length / 3;
  const cx = new Float32Array(nt), up = new Float32Array(nt);
  let x0 = Infinity, x1 = -Infinity;
  for (let t = 0; t < nt; t++) {
    const a = gi[t * 3], b = gi[t * 3 + 1], c = gi[t * 3 + 2];
    const ax = gp.getX(a), ay = gp.getY(a), az = gp.getZ(a);
    const ux = gp.getX(b) - ax, uy = gp.getY(b) - ay, uz = gp.getZ(b) - az;
    const vx = gp.getX(c) - ax, vy = gp.getY(c) - ay, vz = gp.getZ(c) - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    cx[t] = (ax + gp.getX(b) + gp.getX(c)) / 3;
    up[t] = l > 0 ? ny / l : 0;
    const mz = (az + gp.getZ(b) + gp.getZ(c)) / 3, low = Math.min(ay, gp.getY(b), gp.getY(c));
    if (up[t] > ROOF_NY && Math.abs(mz) < ROOF_MID_M && low > top - ROOF_BAND_M) {
      x0 = Math.min(x0, cx[t]);
      x1 = Math.max(x1, cx[t]);
    }
  }
  yield;
  const move = [], keep = [];
  for (let t = 0; t < nt; t++) (up[t] > ROOF_NY && cx[t] >= x0 && cx[t] <= x1 ? move : keep).push(gi[t * 3], gi[t * 3 + 1], gi[t * 3 + 2]);
  if (!move.length) return 0;
  // Painted vertices near the top: the roof skin around the panel.
  const near = [];
  const K = bk.array;
  for (let i = 0; i < bp.count; i++) if (K[i] < 0.5 && P[i * 3 + 1] > top - 0.25) near.push(i);
  const byX = Uint32Array.from(near).sort((i, j) => P[i * 3] - P[j * 3]);
  const bc = body.attributes.color;
  yield;
  const n0 = bp.count, remap = new Map();
  for (const v of move) if (!remap.has(v)) remap.set(v, n0 + remap.size);
  const n = n0 + remap.size;
  const attrs = {};
  for (const name of ['position', 'normal', 'color', 'aCls', 'uv']) {
    const a = body.attributes[name], s = a.itemSize, arr = new Float32Array(n * s);
    arr.set(a.array.subarray(0, n0 * s));
    attrs[name] = arr;
  }
  const gn = glass.attributes.normal;
  let done = 0;
  for (const [v, at] of remap) {
    if (++done % 1024 === 0) yield;
    const x = gp.getX(v), y = gp.getY(v), z = gp.getZ(v);
    attrs.position.set([x, y, z], at * 3);
    attrs.normal.set([gn.getX(v), gn.getY(v), gn.getZ(v)], at * 3);
    // The nearest painted vertex (the lowest index on a tie, as a plain
    // scan in index order gives), searched outward along x from a sorted
    // list: a full scan per vertex was 70 ms in one task at 4x CPU.
    let best = -1, bd = Infinity;
    let lo = 0, hi = byX.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (P[byX[m] * 3] < x) lo = m + 1;
      else hi = m;
    }
    const test = (i) => {
      const d = (P[i * 3] - x) ** 2 + (P[i * 3 + 1] - y) ** 2 + (P[i * 3 + 2] - z) ** 2;
      if (d < bd || (d === bd && i < best)) { bd = d; best = i; }
    };
    for (let j = lo; j < byX.length && (P[byX[j] * 3] - x) ** 2 <= bd; j++) test(byX[j]);
    for (let j = lo - 1; j >= 0 && (P[byX[j] * 3] - x) ** 2 <= bd; j--) test(byX[j]);
    if (best >= 0) attrs.color.set([bc.getX(best), bc.getY(best), bc.getZ(best)], at * 3);
    else attrs.color.set([1, 1, 1], at * 3);
    attrs.aCls[at] = 0;
  }
  yield;
  for (const name in attrs) body.setAttribute(name, new THREE.BufferAttribute(attrs[name], body.attributes[name].itemSize));
  const bi = body.index.array, I = new Uint32Array(bi.length + move.length);
  I.set(bi);
  for (let i = 0; i < move.length; i++) I[bi.length + i] = remap.get(move[i]);
  body.setIndex(new THREE.BufferAttribute(n > 65535 ? I : new Uint16Array(I), 1));
  glass.setIndex(new THREE.BufferAttribute(gi instanceof Uint32Array ? new Uint32Array(keep) : new Uint16Array(keep), 1));
  yield;
  body.computeBoundingSphere();
  body.computeBoundingBox();
  return move.length / 3;
}

// The crumple of a packed car's lamps (owner playtest 0.58: "headlights
// float about two feet in front of cars"). The body's damage shader moves
// the nose back by uCrush.x * smoothstep(h - 1.2, h, x) and the tail
// forward by uCrush.y * smoothstep(-h + 1.2, -h, x) (vehiclemats.js
// VERT_BODY, h half the spec's length); vehiclemesh applyDamage drives the
// lamps' two morph targets with the same two weights. lampCells left the
// targets zero, so after a front hit the lamps stayed where the nose had
// been. This writes the same shift into them. Idempotent for one h.
export function crumpleLamps(lamps, h) {
  if (!lamps || !lamps.morphAttributes.position || !(h > 0)) return false;
  if (lamps.userData.crumpleH === h) return false;
  const p = lamps.attributes.position, [f, r] = lamps.morphAttributes.position;
  const ss = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    f.setX(i, -ss(h - 1.2, h, x));
    r.setX(i, ss(-h + 1.2, -h, x));
  }
  f.needsUpdate = r.needsUpdate = true;
  lamps.userData.crumpleH = h;
  return true;
}

/** The model's glass with the procedural glass's contact shadow (class 9 triangles, their lift morph). */
export function withShadow(glass, procGlass) {
  const K = procGlass.attributes.aCls, idx = procGlass.index.array;
  const keep = [];
  for (let t = 0; t < idx.length; t += 3) if (K.getX(idx[t]) > 8.5) keep.push(idx[t], idx[t + 1], idx[t + 2]);
  const n0 = glass.attributes.position.count;
  const remap = new Map();
  for (const v of keep) if (!remap.has(v)) remap.set(v, n0 + remap.size);
  const n = n0 + remap.size;
  const g = new THREE.BufferGeometry();
  const lift = new Float32Array(n * 3);
  for (const name of ['position', 'normal', 'color', 'aCls', 'uv']) {
    const a = glass.attributes[name], b = procGlass.attributes[name], s = a.itemSize;
    const arr = new Float32Array(n * s);
    arr.set(a.array.subarray(0, n0 * s));
    for (const [v, at] of remap) for (let j = 0; j < s; j++) arr[at * s + j] = b.array[v * s + j];
    g.setAttribute(name, new THREE.BufferAttribute(arr, s));
  }
  for (const [, at] of remap) lift[at * 3 + 1] = 1;
  g.morphAttributes.position = [new THREE.BufferAttribute(lift, 3)];
  g.morphTargetsRelative = true;
  const gi = glass.index.array;
  const I = new Uint32Array(gi.length + keep.length);
  I.set(gi);
  for (let i = 0; i < keep.length; i++) I[gi.length + i] = remap.get(keep[i]);
  g.setIndex(new THREE.BufferAttribute(n > 65535 ? I : new Uint16Array(I), 1));
  g.computeBoundingSphere();
  return g;
}
