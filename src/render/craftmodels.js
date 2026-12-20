// Generated boats, aircraft and bikes (scripts/craft-lab) in the game: the
// generated shell takes the place of the craft's static body at every level,
// while everything the rig moves (rotor blades, propellers, control surfaces,
// gear, wheels: hullkit RIG codes other than NONE) stays the game's own, so
// handling, collision, camera and animation are unchanged. The far level is
// a reduction of the shell (lablod.js). Nothing here runs until a model is
// promoted into LAB_CRAFT (empty in the repository).
import * as THREE from 'three';
import { LAB_CRAFT } from './labcraft.js';
import { decodeModel } from './authored.js';
import { clusterLod } from './lablod.js';

const bySpec = new Map(); // spec id -> decoded { body, glass, lamps }
const grafts = new Map();

let off = false;
export function craftFor(specId) {
  return off ? null : bySpec.get(specId) || null;
}
/** Tools (the gameplay lab's before/after shots): build new meshes without the generated crafts. */
export function setCraftsOff(v) {
  off = !!v;
}

/** Load every promoted craft model; resolves when done, never throws. */
export function loadCrafts() {
  return Promise.all(Object.values(LAB_CRAFT).map((c) => c.load().then((m) => { bySpec.set(c.spec, decodeModel(m.HEAD, m.DATA)); }, () => {})));
}

function arr(g, name, n) {
  return g.attributes[name] ? g.attributes[name].array : new Float32Array(n);
}

// Average color of the donor's paint (class 0) vertices: the craft's own paint.
function paintOf(g) {
  const k = g.attributes.aCls.array, c = g.attributes.color.array;
  let r = 0, gg = 0, b = 0, n = 0;
  for (let i = 0; i < k.length; i++) if (k[i] < 0.5) { r += c[i * 3]; gg += c[i * 3 + 1]; b += c[i * 3 + 2]; n++; }
  return n ? [r / n, gg / n, b / n] : [1, 1, 1];
}

/**
 * The donor geometry with its static triangles replaced by the generated
 * shell, fitted to the donor's static bounding box. Rig attributes (aHng,
 * aHax) are kept when the donor has them. Cached per donor geometry.
 */
export function graftCraft(donor, model, keepMoving = true, color = null, glassApart = false) {
  let out = grafts.get(donor);
  if (out) return out;
  const dp = donor.attributes.position.array, nv = dp.length / 3;
  const hng = donor.attributes.aHng ? donor.attributes.aHng.array : null;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < nv; i++) {
    if (hng && Math.round(hng[i * 4]) !== 0) continue;
    for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], dp[i * 3 + k]); hi[k] = Math.max(hi[k], dp[i * 3 + k]); }
  }
  // Generated parts in one list, scaled into the donor's box.
  const all = ['body', 'glass', 'lamps'].map((n) => model[n]).filter(Boolean);
  // glassApart: the generated glass becomes its own see-through mesh
  // (out.userData.glass, same fit) instead of opaque glass-class triangles.
  const parts = glassApart ? all.filter((g) => g !== model.glass) : all;
  const glo = [Infinity, Infinity, Infinity], ghi = [-Infinity, -Infinity, -Infinity];
  for (const g of all) {
    const p = g.attributes.position.array;
    for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) { glo[k] = Math.min(glo[k], p[i + k]); ghi[k] = Math.max(ghi[k], p[i + k]); }
  }
  const s = [0, 1, 2].map((k) => (hi[k] - lo[k]) / Math.max(1e-6, ghi[k] - glo[k]));
  // The craft's own paint (its color code), else the donor's painted vertices.
  const paint = color != null ? (() => { const c = new THREE.Color().setHex(color); return [c.r, c.g, c.b]; })() : paintOf(donor);
  // Donor triangles that move (any vertex with a rig code) are kept.
  const di = donor.index.array, keep = [];
  if (hng && keepMoving) for (let t = 0; t < di.length; t += 3) if (Math.round(hng[di[t] * 4]) || Math.round(hng[di[t + 1] * 4]) || Math.round(hng[di[t + 2] * 4])) keep.push(di[t], di[t + 1], di[t + 2]);
  let gv = 0, gi = 0;
  for (const g of parts) { gv += g.attributes.position.count; gi += g.index.count; }
  const n = nv + gv;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), K = new Float32Array(n);
  const H4 = hng ? new Float32Array(n * 4) : null, AX = hng ? new Float32Array(n * 3) : null;
  P.set(dp); N.set(arr(donor, 'normal', nv * 3)); C.set(arr(donor, 'color', nv * 3)); K.set(arr(donor, 'aCls', nv));
  if (hng) { H4.set(hng); AX.set(arr(donor, 'aHax', nv * 3)); }
  const I = new Uint32Array(keep.length + gi);
  I.set(keep);
  let v0 = nv, i0 = keep.length;
  for (const g of parts) {
    const p = g.attributes.position.array, q = g.attributes.normal.array, c = g.attributes.color.array, k = g.attributes.aCls.array, idx = g.index.array;
    const m = p.length / 3;
    for (let i = 0; i < m; i++) {
      for (let a = 0; a < 3; a++) {
        P[(v0 + i) * 3 + a] = lo[a] + (p[i * 3 + a] - glo[a]) * s[a];
        N[(v0 + i) * 3 + a] = q[i * 3 + a] / s[a];
      }
      const l = Math.hypot(N[(v0 + i) * 3], N[(v0 + i) * 3 + 1], N[(v0 + i) * 3 + 2]) || 1;
      for (let a = 0; a < 3; a++) N[(v0 + i) * 3 + a] /= l;
      const cls = k[i];
      K[v0 + i] = cls;
      for (let a = 0; a < 3; a++) C[(v0 + i) * 3 + a] = cls < 0.5 ? paint[a] : c[i * 3 + a];
    }
    for (let t = 0; t < idx.length; t++) I[i0 + t] = idx[t] + v0;
    v0 += m; i0 += idx.length;
  }
  out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  out.setAttribute('color', new THREE.BufferAttribute(C, 3));
  out.setAttribute('aCls', new THREE.BufferAttribute(K, 1));
  if (hng) { out.setAttribute('aHng', new THREE.BufferAttribute(H4, 4)); out.setAttribute('aHax', new THREE.BufferAttribute(AX, 3)); }
  if (donor.attributes.uv) out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  out.setIndex(new THREE.BufferAttribute(I, 1));
  out.computeBoundingSphere();
  out.userData.generated = true;
  out.userData.genStart = keep.length / 3; // triangles before this index are the donor's moving parts
  if (glassApart && model.glass) {
    const g = model.glass, p = g.attributes.position.array, q = g.attributes.normal.array, m = p.length / 3;
    const GP = new Float32Array(m * 3), GN = new Float32Array(m * 3);
    for (let i = 0; i < m; i++) {
      let l = 0;
      for (let a = 0; a < 3; a++) { GP[i * 3 + a] = lo[a] + (p[i * 3 + a] - glo[a]) * s[a]; GN[i * 3 + a] = q[i * 3 + a] / s[a]; l += GN[i * 3 + a] ** 2; }
      l = Math.sqrt(l) || 1;
      for (let a = 0; a < 3; a++) GN[i * 3 + a] /= l;
    }
    const gg = new THREE.BufferGeometry();
    gg.setAttribute('position', new THREE.BufferAttribute(GP, 3));
    gg.setAttribute('normal', new THREE.BufferAttribute(GN, 3));
    gg.setIndex(new THREE.BufferAttribute(g.index.array, 1));
    gg.computeBoundingSphere();
    out.userData.glass = gg;
  }
  grafts.set(donor, out);
  return out;
}

/** A one-draw reduction of a grafted shell (far level), with the same attributes. */
export function craftFar(grafted, target = 500) {
  const key = grafted.uuid + ':' + target;
  let g = grafts.get(key);
  if (g) return g;
  const a = grafted.attributes, start = grafted.userData.genStart * 3;
  const r = clusterLod([{ position: a.position.array, normal: a.normal.array, color: a.color.array, cls: a.aCls.array, index: grafted.index.array.subarray(start) }], target);
  g = new THREE.BufferGeometry();
  const n = r.position.length / 3;
  g.setAttribute('position', new THREE.BufferAttribute(r.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(r.normal, 3));
  g.setAttribute('color', new THREE.BufferAttribute(r.color, 3));
  g.setAttribute('aCls', new THREE.BufferAttribute(r.cls, 1));
  for (const [name, size] of [['aHng', 4], ['aHax', 3], ['uv', 2]]) if (a[name]) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * size), size));
  g.setIndex(new THREE.BufferAttribute(r.index, 1));
  g.computeBoundingSphere();
  g.userData.generated = true;
  grafts.set(key, g);
  return g;
}
