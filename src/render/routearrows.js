// The GPS route drawn on the road (core/roadroute.js lays it out): flat blue
// dots with an arrow every few, lying on the asphalt. Two instanced meshes
// sharing one unlit material (one shader program, two draw calls while a
// route is shown, none otherwise); the marks are moved only when the layout
// changes, nothing is allocated per frame.
import * as THREE from 'three';

import { KIND_ARROW, MAX_MARKS } from '../core/roadroute.js';

// The minimap's GPS blue (ui/minimap.js ROUTE_COLOR), a touch lighter for the arrows.
export const DOT_COLOR = 0x3d8bff;
export const ARROW_COLOR = 0x5aa6ff;

// A flat chevron pointing +x, in the ground plane (y up): two arms, each a
// quad, `w` across, `l` long, arms `t` thick.
function chevron(w = 2.6, l = 2.0, t = 0.7) {
  const hw = w / 2;
  // Tip at (l / 2, 0); the arms run back to (-l / 2, +-hw).
  const tip = l / 2, back = -l / 2;
  const p = [
    // left arm (z < 0)
    back, 0, -hw, back + t, 0, -hw, tip, 0, 0,
    back + t, 0, -hw, tip + t, 0, 0, tip, 0, 0,
    // right arm (z > 0)
    back, 0, hw, tip, 0, 0, back + t, 0, hw,
    back + t, 0, hw, tip, 0, 0, tip + t, 0, 0,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  // Wound so the face looks up (+y) from both arms.
  const idx = g.attributes.position;
  for (let i = 0; i < idx.count; i += 3) {
    const ax = idx.getX(i), az = idx.getZ(i);
    const bx = idx.getX(i + 1), bz = idx.getZ(i + 1);
    const cx = idx.getX(i + 2), cz = idx.getZ(i + 2);
    // y of (b - a) x (c - a) must be positive (counter-clockwise seen from above); else swap b and c.
    const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    if (ny < 0) {
      idx.setXYZ(i + 1, cx, 0, cz);
      idx.setXYZ(i + 2, bx, 0, bz);
    }
  }
  g.computeVertexNormals();
  return g;
}

export function createRouteArrows(scene, max = MAX_MARKS) {
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff, depthWrite: false, fog: true, // opaque: no blending, and the arms' overlap at the tip does not show
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  mat.name = 'route-arrows';
  // A dot drawn long along the road (1.4 m by 0.6 m): seen from a low chase camera it reads round.
  const dotGeo = new THREE.CircleGeometry(0.3, 10).rotateX(-Math.PI / 2).scale(2.3, 1, 1);
  const arrowGeo = chevron();
  const dots = new THREE.InstancedMesh(dotGeo, mat, max);
  const arrows = new THREE.InstancedMesh(arrowGeo, mat, max);
  const dotC = new THREE.Color(DOT_COLOR), arrowC = new THREE.Color(ARROW_COLOR);
  for (const [m, c, name] of [[dots, dotC, 'route-dots'], [arrows, arrowC, 'route-arrows']]) {
    m.name = name;
    m.frustumCulled = false; // a handful of marks around the car; bounds would need updating each layout
    m.castShadow = m.receiveShadow = false;
    m.renderOrder = 1; // after the road (no depth written: the road under it never fights it)
    m.matrixAutoUpdate = false;
    for (let i = 0; i < max; i++) m.setColorAt(i, c);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.count = 0;
    scene.add(m);
  }

  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const stats = { dots: 0, arrows: 0, uploads: 0 };

  // Copy a layout (core/roadroute.js) into the instances.
  function apply(L) {
    let nd = 0, na = 0;
    for (let i = 0; i < L.count; i++) {
      // Heading 0 faces +x and grows toward +z; a rotation about +y by -yaw turns +x toward +z.
      Q.setFromAxisAngle(UP, -L.yaw[i]);
      V.set(L.x[i], L.y[i], L.z[i]);
      const s = L.scale[i];
      S.set(s, 1, s);
      M.compose(V, Q, S);
      if (L.kind[i] === KIND_ARROW) arrows.setMatrixAt(na++, M);
      else dots.setMatrixAt(nd++, M);
    }
    dots.count = nd; arrows.count = na;
    dots.instanceMatrix.needsUpdate = true;
    arrows.instanceMatrix.needsUpdate = true;
    stats.dots = nd; stats.arrows = na; stats.uploads++;
  }
  function setVisible(on) {
    dots.visible = arrows.visible = on;
  }
  // One mark far under the ground, drawn on the first frames: the shader
  // program is built during loading, not on the first route.
  function warm() {
    M.makeTranslation(0, -500, 0);
    dots.setMatrixAt(0, M); arrows.setMatrixAt(0, M);
    dots.count = arrows.count = 1;
    dots.instanceMatrix.needsUpdate = arrows.instanceMatrix.needsUpdate = true;
    setVisible(true);
  }
  function dispose() {
    scene.remove(dots); scene.remove(arrows);
    dotGeo.dispose(); arrowGeo.dispose(); mat.dispose();
    dots.dispose(); arrows.dispose();
  }
  return { dots, arrows, material: mat, apply, setVisible, warm, dispose, stats };
}
