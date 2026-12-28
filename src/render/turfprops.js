// The Velvet Anchors' flags and cabanas (docs/DESIGN_PLAY.md 3.2, package 5):
// story props placed by world/turfmap.js, all in one instanced mesh of
// white boxes in the crowd's material settings (render/crowd.js: lit,
// vertex colors, instance colors), so they add no shader program and at
// most one draw call. The system (systems/turf.js) says which still stand.
import * as THREE from 'three';

export const VIOLET = 0x9a5ce6; // brighter than the map's violet: lit cloth reads darker
const VIOLET_DARK = 0x6e3cb4;
const POLE = 0xd8dce0;
const BASE = 0x3a3d42;
const CANVAS = 0xf4efe6;
const GOLD = 0xe8c25a;
// Boxes per prop: a flag is a base, a pole, the cloth and its gold anchor
// band; a cabana is four posts, a white valance, the violet roof and its peak;
// a signboard (Kip's C2 beach, systems/storychainc.js) two legs, the board and its gold rule.
export const PARTS = { flag: 4, cabana: 7, sign: 4 };
export const FLAG_H = 5.6; // m: the top of the pole

export function createTurfProps(scene, props) {
  let max = 0;
  for (const p of props) max += PARTS[p.kind] || 0;
  const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(1), 3));
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, max));
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, max) * 3), 3);
  mesh.frustumCulled = false; // spread over the map; hidden as a whole when none is near (systems/turf.js)
  mesh.castShadow = false;
  mesh.name = 'turf-props';
  mesh.count = 0;
  scene.add(mesh);

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), col = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  const frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), pt = new THREE.Vector3();
  let n = 0;
  let cos = 1, sin = 0, ox = 0, oz = 0;

  // One box: middle of its foot at (fx, fy, fz) in the prop's frame (x toward the road), size sx, sy, sz.
  function box(fx, fy, fz, sx, sy, sz, hex) {
    pos.set(ox + fx * cos - fz * sin, fy, oz + fx * sin + fz * cos);
    scl.set(sx, sy, sz);
    m4.compose(pos, q, scl);
    mesh.setMatrixAt(n, m4);
    mesh.setColorAt(n, col.setHex(hex));
    n++;
  }

  function addProp(p) {
    cos = Math.cos(p.heading); sin = Math.sin(p.heading); ox = p.x; oz = p.z;
    q.setFromAxisAngle(up, -p.heading);
    if (p.kind === 'flag') {
      box(0, 0, 0, 0.6, 0.16, 0.6, BASE);
      box(0, 0.16, 0, 0.11, FLAG_H - 0.16, 0.11, POLE);
      // The cloth hangs off the pole sideways (along the street), facing the road.
      box(0, FLAG_H - 1.5, 1.12, 0.06, 1.4, 2.2, VIOLET);
      box(0, FLAG_H - 0.92, 1.12, 0.07, 0.22, 2.22, GOLD);
    } else if (p.kind === 'sign') {
      box(0, 0, 0.8, 0.1, 1.2, 0.1, POLE);
      box(0, 0, -0.8, 0.1, 1.2, 0.1, POLE);
      box(0, 1.1, 0, 0.08, 1.0, 2.0, VIOLET);
      box(0, 1.85, 0, 0.09, 0.14, 2.02, GOLD);
    } else {
      const h = 2.4, s = 1.35;
      box(s, 0, s, 0.09, h, 0.09, CANVAS);
      box(-s, 0, s, 0.09, h, 0.09, CANVAS);
      box(s, 0, -s, 0.09, h, 0.09, CANVAS);
      box(-s, 0, -s, 0.09, h, 0.09, CANVAS);
      box(0, h - 0.4, 0, 2.9, 0.4, 2.9, CANVAS);
      box(0, h, 0, 3.2, 0.24, 3.2, VIOLET);
      box(0, h + 0.24, 0, 1.9, 0.5, 1.9, VIOLET_DARK);
    }
  }

  return {
    mesh,
    /**
     * Draws the props for which stands(i) is true, those within `reach` m of
     * (x, z) when given (called when turf changes or the player has moved on,
     * not per frame).
     */
    rebuild(stands, x = 0, z = 0, reach = Infinity) {
      n = 0;
      for (let i = 0; i < props.length; i++) if (stands(i) && Math.hypot(props[i].x - x, props[i].z - z) < reach) addProp(props[i]);
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      return n;
    },
    /** How many standing props of `kind` are in the camera's view within `reach` m (seen scripts, tests). */
    countInView(camera, stands, kind = 'flag', reach = 250) {
      camera.updateMatrixWorld();
      pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(pm);
      const cp = camera.position;
      let c = 0;
      for (let i = 0; i < props.length; i++) {
        const p = props[i];
        if (p.kind !== kind || !stands(i)) continue;
        pt.set(p.x, p.kind === 'flag' ? FLAG_H - 0.6 : 1.5, p.z);
        if (pt.distanceTo(cp) <= reach && frustum.containsPoint(pt)) c++;
      }
      return c;
    },
    dispose() {
      scene.remove(mesh);
      geo.dispose();
      mat.dispose();
    },
  };
}
