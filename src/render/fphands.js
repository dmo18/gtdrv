// The driver's hands on the steering wheel (docs/DESIGN_SB.md 2.6, D1): two
// forearms and fists on the rim at 9 and 3 o'clock, children of the wheel's
// spinner, so they turn with it. 48 triangles, flat lit, no textures.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { gripPoint } from '../core/fpview.js';

export const HAND_TRIS = 48;
const SKIN = 0xc68e62;
const CABIN_SHADE = 0.55; // cabin light share, as the interior's SHADE

// The hands are unlit, and their material skips the renderer's tone curve
// (toneMapped: false), so they share the shader program of the game's other
// plain vertex colored things: with the curve on they were a program of their
// own, compiled on the first look through the Cockpit view (58 to 61 with
// the cabin's two; the budget is 60). The look stays: the curve is applied
// here, once, to the two colors (render/graphics.js CustomToneMapping: ACES
// filmic at the day's exposure, then the grade), in linear color.
const EXPOSURE = 1.1;
const fit = (v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
export function graded(col) {
  const k = EXPOSURE / 0.6, r0 = col.r * k, g0 = col.g * k, b0 = col.b * k;
  const r1 = fit(0.59719 * r0 + 0.35458 * g0 + 0.04823 * b0);
  const g1 = fit(0.076 * r0 + 0.90834 * g0 + 0.01566 * b0);
  const b1 = fit(0.0284 * r0 + 0.13383 * g0 + 0.83777 * b0);
  const sat = (v) => Math.min(1, Math.max(0, v));
  let r = sat(1.60475 * r1 - 0.53108 * g1 - 0.07367 * b1);
  let g = sat(-0.10208 * r1 + 1.10813 * g1 - 0.00605 * b1);
  let b = sat(-0.00327 * r1 - 0.07276 * g1 + 1.07602 * b1);
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  r = Math.max(0, mix(l, r, 1.15)); g = Math.max(0, mix(l, g, 1.15)); b = Math.max(0, mix(l, b, 1.15));
  const cool = smooth(0, 0.05, l), warm = smooth(0.04, 0.55, l);
  r *= mix(mix(0.95, 1, cool), 1.07, warm);
  g *= mix(mix(0.985, 1, cool), 1.01, warm);
  b *= mix(mix(1.07, 1, cool), 0.9, warm);
  return col.setRGB(sat(r), sat(g), sat(b));
}

const shade = (hex, k) => graded(new THREE.Color(hex).multiplyScalar(k));

/** Builds the hands for a wheel of `radius`: one mesh (vertex colors), one draw. Returns { group, tris }. */
export function buildHands(radius, rimR, sleeveHex = 0xe2733a) {
  const group = new THREE.Group();
  group.name = 'rw-hands';
  const sleeve = shade(sleeveHex, CABIN_SHADE), skin = shade(SKIN, CABIN_SHADE);
  const pt = { x: 0, y: 0 };
  const parts = [];
  const add = (w, h, d, x, y, z, ry, rx, col) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0)), new THREE.Vector3(1, 1, 1)));
    const n = g.attributes.position.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    parts.push(g);
  };
  for (const side of [-1, 1]) {
    gripPoint(radius, side, 0, pt);
    // Forearm: back toward the driver (+z), a little outward and down; fist wrapped on the rim.
    add(0.08, 0.07, 0.16, pt.x + side * 0.05, pt.y - 0.03 - rimR, 0.11, side * 0.22, 0.15, sleeve);
    add(0.1, 0.075, 0.07, pt.x, pt.y, 0.012, 0, 0, skin);
  }
  const mesh = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  group.add(mesh);
  return { group, tris: HAND_TRIS };
}
