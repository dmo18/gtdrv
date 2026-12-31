// The door that opens while the player gets in or out of a car
// (core/boarding.js, D 2026-12-30). The production car bodies are one closed
// shell with no separate door, and they are not changed here: for the half
// second of the move, the part of the shell's own skin between the wheels,
// under the belt line, on the door's side is drawn three more times:
//   the opening  the same skin in near black, in place, a hair above the shell,
//   the leaf     the same skin in the car's own paint, swung out on a hinge at its front edge,
//   its inside   the leaf seen from behind (winding reversed), near black.
// The skin is cut from the body's own triangles once per body and side (a few
// hundred corners, kept while the body lives), the paint is the body's own
// material, and the dark is the plain lit color of the helmets and the held
// weapons, so no new program is compiled. Outside the move nothing is in
// the scene and nothing is drawn.
import * as THREE from 'three';
import { measureCabin } from './carinterior.js';
import { BOARD } from '../core/boarding.js';

// Surface classes of render/vehiclemats.js CLS that are never door skin:
// glass, rubber, alloy, shadow, cabin.
const SKIP = [false, false, false, false, true, true, true, false, false, true, true];
export const DOOR_AHEAD = 0.78, DOOR_BEHIND = 0.42; // m of door ahead of and behind the seat point
export const DOOR_MIN_TRIS = 6;

/**
 * The door skin of a car shell on `side` (-1 left, 1 right): its triangles
 * that face outward, lie out past zMin from the center line and are of a
 * painted or trim class, cut clean at x0, x1 and yTop (straight shut lines,
 * not a saw edge along the shell's own triangles). Pure.
 * `attrs` is a list of { name, array, itemSize }, position first, with a
 * 'normal' and optionally 'aCls' among them; `I` the index.
 * Returns { data (Float32Array, `stride` numbers a corner, the attributes in
 * order), count (corners), stride, hx (the front edge), hz (how far out the
 * skin sits there, unsigned) }.
 */
export function doorSkin(attrs, I, side, x0, x1, yTop, zMin) {
  let S = 0, nOff = -1, kOff = -1;
  for (const a of attrs) {
    if (a.name === 'normal') nOff = S;
    if (a.name === 'aCls') kOff = S;
    S += a.itemSize;
  }
  const P = attrs[0].array, N = nOff >= 0 ? attrs.find((a) => a.name === 'normal').array : null;
  const K = kOff >= 0 ? attrs.find((a) => a.name === 'aCls').array : null;
  let A = new Float64Array(10 * S), B = new Float64Array(10 * S);
  const out = [];
  // Cut polygon A (n corners) by the half space axis * sign <= lim * sign, into B.
  const cut = (n, axis, lim, sign) => {
    let m = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = A[i * S + axis], b = A[j * S + axis];
      const ia = (a - lim) * sign <= 0, ib = (b - lim) * sign <= 0;
      if (ia) { for (let q = 0; q < S; q++) B[m * S + q] = A[i * S + q]; m++; }
      if (ia !== ib) {
        const t = (lim - a) / (b - a);
        for (let q = 0; q < S; q++) B[m * S + q] = A[i * S + q] + (A[j * S + q] - A[i * S + q]) * t;
        if (kOff >= 0) B[m * S + kOff] = A[(ia ? i : j) * S + kOff]; // a class is not blended
        m++;
      }
    }
    const T = A; A = B; B = T;
    return m;
  };
  for (let t = 0; t + 2 < I.length; t += 3) {
    let ok = true;
    for (let k = 0; k < 3 && ok; k++) {
      const i = I[t + k];
      ok = P[i * 3 + 2] * side >= zMin && (!N || N[i * 3 + 2] * side > 0.25) && !(K && SKIP[K[i] | 0]);
    }
    if (!ok) continue;
    for (let k = 0; k < 3; k++) {
      const i = I[t + k];
      let q = 0;
      for (const a of attrs) for (let c = 0; c < a.itemSize; c++) A[k * S + q++] = a.array[i * a.itemSize + c];
    }
    let n = cut(3, 0, x0, -1);
    if (n >= 3) n = cut(n, 0, x1, 1);
    if (n >= 3) n = cut(n, 1, yTop, 1);
    for (let k = 1; k + 1 < n; k++) {
      for (let q = 0; q < S; q++) out.push(A[q]);
      for (let q = 0; q < S; q++) out.push(A[k * S + q]);
      for (let q = 0; q < S; q++) out.push(A[(k + 1) * S + q]);
    }
  }
  const data = Float32Array.from(out), count = data.length / S;
  // The hinge line: the skin's outermost point near its front edge.
  let hx = -Infinity, hz = 0;
  for (let i = 0; i < count; i++) if (data[i * S] > hx) hx = data[i * S];
  for (let i = 0; i < count; i++) if (data[i * S] > hx - 0.08 && data[i * S + 2] * side > hz) hz = data[i * S + 2] * side;
  return { data, count, stride: S, hx, hz };
}

const skins = new WeakMap(); // body geometry -> [left, right]
let dark = null;

function skinOf(geo, spec, glass, seatX, side) {
  let pair = skins.get(geo);
  if (!pair) skins.set(geo, (pair = [undefined, undefined]));
  const slot = side < 0 ? 0 : 1;
  if (pair[slot] !== undefined) return pair[slot];
  pair[slot] = null;
  const G = geo.attributes;
  if (!geo.index || !G.position || !G.normal) return null;
  const attrs = [];
  for (const name of ['position', 'normal', 'color', 'aCls', 'uv']) {
    const a = G[name];
    if (!a) continue;
    if (a.isInterleavedBufferAttribute) return null;
    attrs.push({ name, array: a.array, itemSize: a.itemSize, normalized: a.normalized, Type: a.array.constructor });
  }
  const cab = measureCabin(spec, geo, glass);
  const W = spec.width, wb = (spec.wheelBase || spec.length * 0.58) / 2, r = (spec.wheelRadius || 0.34) + 0.1;
  const x1 = Math.min(seatX + DOOR_AHEAD, wb - r), x0 = Math.max(seatX - DOOR_BEHIND, -wb + r);
  if (x1 - x0 < 0.6) return null;
  const yTop = cab.at(seatX).beltY + 0.015;
  const s = doorSkin(attrs, geo.index.array, side, x0, x1, yTop, W * 0.27);
  if (s.count < DOOR_MIN_TRIS * 3) return null;
  const out = new THREE.BufferGeometry(), back = new THREE.BufferGeometry();
  let off = 0;
  for (const a of attrs) {
    const fwd = new a.Type(s.count * a.itemSize), rev = new a.Type(s.count * a.itemSize);
    for (let i = 0; i < s.count; i++) {
      // The inside is the same corners wound the other way.
      const j = i % 3 === 1 ? i + 1 : i % 3 === 2 ? i - 1 : i;
      for (let c = 0; c < a.itemSize; c++) {
        const val = s.data[i * s.stride + off + c];
        fwd[i * a.itemSize + c] = val;
        rev[j * a.itemSize + c] = val;
      }
    }
    off += a.itemSize;
    out.setAttribute(a.name, new THREE.BufferAttribute(fwd, a.itemSize, a.normalized));
    back.setAttribute(a.name, new THREE.BufferAttribute(rev, a.itemSize, a.normalized));
  }
  return (pair[slot] = { out, back, hx: s.hx, hz: s.hz * side });
}

export function createCarDoor() {
  if (!dark) {
    dark = new THREE.MeshLambertMaterial({ color: 0x0b0c10 });
    dark.polygonOffset = true;
    dark.polygonOffsetFactor = -2;
    dark.polygonOffsetUnits = -6;
  }
  const root = new THREE.Group();
  root.name = 'car-door';
  const hole = new THREE.Mesh(undefined, dark);
  const pivot = new THREE.Group();
  const leaf = new THREE.Mesh(undefined, dark), inner = new THREE.Mesh(undefined, dark);
  pivot.add(leaf, inner);
  root.add(hole, pivot);
  for (const m of [hole, leaf, inner]) { m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; }
  let on = null, skin = null;

  function hide() {
    if (root.parent) root.parent.remove(root);
    on = null;
    skin = null;
  }

  return {
    root,
    /** Show car `v`'s door on `side` (-1 left, 1 right) `open` 0..1; `seatX` the seat point (car frame). */
    show(v, seatX, side, open) {
      const ud = v && v.mesh && v.mesh.userData;
      const body = ud && (ud.bodyMid && ud.bodyMid.visible && !(ud.body && ud.body.visible) ? ud.bodyMid : ud.body);
      if (!body || !body.geometry || !body.parent || v.wrecked || !(open > 0.002)) return hide();
      const key = body.geometry.uuid + side;
      if (on !== key) {
        const glass = ud.glassLevels && ud.glassLevels[0] && ud.glassLevels[0].geometry;
        skin = skinOf(body.geometry, v.spec || ud.spec, glass || null, seatX, side);
        if (!skin) return hide();
        on = key;
        hole.geometry = leaf.geometry = skin.out;
        inner.geometry = skin.back;
        pivot.position.set(skin.hx, 0, skin.hz);
        leaf.position.set(-skin.hx, 0, -skin.hz);
        inner.position.copy(leaf.position);
      }
      if (root.parent !== body.parent) body.parent.add(root);
      root.position.copy(body.position);
      root.quaternion.copy(body.quaternion);
      root.scale.copy(body.scale);
      leaf.material = body.material;
      pivot.rotation.y = side * open * BOARD.DOOR_OPEN;
    },
    hide,
    get shown() { return !!root.parent; },
  };
}
