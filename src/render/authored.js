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
    return SOURCES[id]().then((m) => {
      cache.set(id, decodeModel(m.HEAD, m.DATA));
      version++;
    }, () => cache.delete(id));
  }));
}

function bytesOf(b64) {
  if (typeof atob === 'function') {
    const s = atob(b64);
    const u = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return u;
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}

/** Decode a packed model (scripts/pack-model.mjs) into BufferGeometries. */
export function decodeModel(head, data) {
  const bytes = bytesOf(data);
  const buf = bytes.buffer;
  const out = {};
  for (const name in head.parts) {
    const p = head.parts[name];
    const n = p.n;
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
