// The driver's hands on the steering wheel (docs/DESIGN_SB.md 2.6, D1): two
// forearms and fists on the rim at 9 and 3 o'clock, children of the wheel's
// spinner, so they turn with it. 48 triangles, flat lit, no textures.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { gripPoint } from '../core/fpview.js';

export const HAND_TRIS = 48;
const SKIN = 0xc68e62;
const CABIN_SHADE = 0.55; // cabin light share, as the interior's SHADE

const shade = (hex, k) => new THREE.Color(hex).multiplyScalar(k);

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
  const mesh = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshBasicMaterial({ vertexColors: true }));
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;
  group.add(mesh);
  return { group, tris: HAND_TRIS };
}
