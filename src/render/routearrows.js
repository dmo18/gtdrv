// The GPS route drawn on the road (core/roadroute.js lays it out): flat blue
// dots with an arrow every few, lying on the asphalt. Two instanced meshes
// sharing one unlit material (one shader program, two draw calls while a
// route is shown, none otherwise); the marks are moved only when the layout
// changes, nothing is allocated per frame.
import * as THREE from 'three';

import { KIND_ARROW, MAX_MARKS, MAX_TURN_MARKS, TURN_SHAPES } from '../core/roadroute.js';

// The minimap's GPS blue (ui/minimap.js ROUTE_COLOR), a touch lighter for the arrows.
export const DOT_COLOR = 0x3d8bff;
export const ARROW_COLOR = 0x5aa6ff;
export const TURN_COLOR = 0x7cc0ff; // the painted turn arrow, brightest

// Turn arrow shapes, in the ground plane with +x the way the car comes in
// and +z its right: a stem, the arm the way the turn goes and a head. Kept
// inside a lane (about 3.3 m) but for the U-turn, which crosses the road.
const K = 1.25; // overall size
const TURN_PATHS = {
  right: [[-5, 0], [0, 0], [0, 0.55]],
  'slight-right': [[-5, 0], [0, 0], [0.5, 0.5]],
  'sharp-right': [[-5, 0], [0, 0], [-0.45, 0.45]],
  'uturn-left': [[-3.0, 0], [0.5, 0], [1.1, -0.6], [1.1, -1.4], [0.5, -2.0], [-0.4, -2.0]],
};
// The head is wide along the road (HEAD_W): from a low chase camera the road is seen
// end-on, so a shape long along it reads; one wide across it is squashed flat.
const STEM_W = 0.6, HEAD_L = 1.1, HEAD_W = 2.6;

// Triangles (x, 0, z) of a path drawn STEM_W wide with square caps (they
// fill the joints) and a head at the end; mirror: the left-hand twin.
// Every triangle faces up (counter-clockwise seen from above).
export function turnArrowTris(shape) {
  const left = shape.endsWith('left');
  const base = shape === 'uturn-right' ? 'uturn-left' : left && shape !== 'uturn-left' ? shape.replace('left', 'right') : shape;
  const mirror = (shape === 'uturn-right') || (left && shape !== 'uturn-left');
  const path = TURN_PATHS[base];
  const out = [];
  const tri = (ax, az, bx, bz, cx, cz) => {
    if (mirror) { az = -az; bz = -bz; cz = -cz; }
    const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    if (ny < 0) out.push(ax * K, 0, az * K, cx * K, 0, cz * K, bx * K, 0, bz * K);
    else out.push(ax * K, 0, az * K, bx * K, 0, bz * K, cx * K, 0, cz * K);
  };
  const hw = STEM_W / 2;
  for (let i = 0; i + 1 < path.length; i++) {
    const [px, pz] = path[i], [qx, qz] = path[i + 1];
    const L = Math.hypot(qx - px, qz - pz);
    const ux = (qx - px) / L, uz = (qz - pz) / L, nx = -uz * hw, nz = ux * hw;
    const last = i + 2 === path.length;
    const sx = px - (i > 0 ? ux * hw : 0), sz = pz - (i > 0 ? uz * hw : 0);
    const ex = qx + (last ? 0 : ux * hw), ez = qz + (last ? 0 : uz * hw);
    tri(sx + nx, sz + nz, ex + nx, ez + nz, ex - nx, ez - nz);
    tri(sx + nx, sz + nz, ex - nx, ez - nz, sx - nx, sz - nz);
    if (last) {
      const bx = -uz * HEAD_W / 2, bz = ux * HEAD_W / 2;
      tri(qx + bx, qz + bz, qx + ux * HEAD_L, qz + uz * HEAD_L, qx - bx, qz - bz);
    }
  }
  return new Float32Array(out);
}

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

  // The turn arrows: one buffer rewritten at each layout (at most MAX_TURN_MARKS
  // shapes, placed on the CPU), drawn as a single instance with the same
  // material: the same shader program as the dots, one more draw call.
  const shapes = TURN_SHAPES.map(turnArrowTris);
  let most = 0;
  for (const t of shapes) most = Math.max(most, t.length);
  const turnPos = new Float32Array(most * MAX_TURN_MARKS);
  const turnGeo = new THREE.BufferGeometry();
  const turnAttr = new THREE.BufferAttribute(turnPos, 3).setUsage(THREE.DynamicDrawUsage);
  turnGeo.setAttribute('position', turnAttr);
  // Up normals and empty uvs like the dots' and chevrons' geometry: the same attributes keep the
  // same shader program (no 49th program on a Low phone).
  const nVerts = turnPos.length / 3;
  const up = new Float32Array(nVerts * 3);
  for (let i = 1; i < up.length; i += 3) up[i] = 1;
  turnGeo.setAttribute('normal', new THREE.BufferAttribute(up, 3));
  turnGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(nVerts * 2), 2));
  turnGeo.setDrawRange(0, 0);
  const turns = new THREE.InstancedMesh(turnGeo, mat, 1);
  turns.name = 'route-turns';
  turns.frustumCulled = false;
  turns.castShadow = turns.receiveShadow = false;
  turns.renderOrder = 1;
  turns.matrixAutoUpdate = false;
  turns.setMatrixAt(0, new THREE.Matrix4());
  turns.setColorAt(0, new THREE.Color(TURN_COLOR));
  turns.count = 0;
  scene.add(turns);

  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const stats = { dots: 0, arrows: 0, turns: 0, uploads: 0 };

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
    // Turn arrows: each shape turned by its heading, scaled and moved into the buffer.
    let w = 0;
    for (let i = 0; i < L.turnCount; i++) {
      const src = shapes[L.tshape[i]];
      const c = Math.cos(L.tyaw[i]), sn = Math.sin(L.tyaw[i]), sc = L.tscale[i];
      const x0 = L.tx[i], y0 = L.ty[i], z0 = L.tz[i];
      for (let k = 0; k < src.length; k += 3) {
        // local +x along the heading, local +z to its right (heading grows toward +z)
        const lx = src[k] * sc, lz = src[k + 2] * sc;
        turnPos[w++] = x0 + lx * c - lz * sn;
        turnPos[w++] = y0;
        turnPos[w++] = z0 + lx * sn + lz * c;
      }
    }
    turnGeo.setDrawRange(0, w / 3);
    if (w > 0) { turnAttr.clearUpdateRanges(); turnAttr.addUpdateRange(0, w); turnAttr.needsUpdate = true; }
    turns.count = w > 0 ? 1 : 0;
    turns.visible = dots.visible && w > 0;
    stats.dots = nd; stats.arrows = na; stats.turns = L.turnCount; stats.uploads++;
  }
  function setVisible(on) {
    dots.visible = arrows.visible = on;
    turns.visible = on && turns.count > 0;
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
    scene.remove(dots); scene.remove(arrows); scene.remove(turns);
    dotGeo.dispose(); arrowGeo.dispose(); turnGeo.dispose(); mat.dispose();
    dots.dispose(); arrows.dispose(); turns.dispose();
  }
  return { dots, arrows, turns, material: mat, apply, setVisible, warm, dispose, stats };
}
