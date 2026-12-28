// The city's meshes are cut in tiles and blocks 150 to 600 m wide: the round
// bound three.js tests against the view reaches far past their corners, so
// blocks beside and behind the camera were drawn with nothing of them in the
// picture. A mesh handed to boxCull() is also tested by its own box, for every
// camera (the view, the mirror, the sun). Its vertices are in world space.
import * as THREE from 'three';

const bySphere = THREE.Frustum.prototype.intersectsObject;
THREE.Frustum.prototype.intersectsObject = function (o) {
  if (!bySphere.call(this, o)) return false;
  const box = o.userData.cullBox;
  return box ? this.intersectsBox(box) : true;
};

/** Culls mesh `m` by its geometry's box too, `grow` m wider on the ground. */
export function boxCull(m, grow = 0) {
  const g = m.geometry;
  if (!g.boundingBox) g.computeBoundingBox();
  const b = (m.userData.cullBox = g.boundingBox.clone());
  if (grow) { b.min.x -= grow; b.min.z -= grow; b.max.x += grow; b.max.z += grow; }
  return m;
}

const TALL = 12; // m: a landmark stays in sight
/**
 * Small buildings of their own (the sheds, the secret places) stand all over
 * the map, a few draws each: returns near(camera, r), which hides the ones past
 * r meters. Only the groups in `root` now, and none taller than TALL.
 */
export function hideFar(root) {
  const list = [], c = new THREE.Vector3(), box = new THREE.Box3();
  for (const o of root.children) {
    if (!o.isGroup) continue;
    o.updateMatrixWorld(true);
    box.setFromObject(o);
    if (box.isEmpty() || box.max.y > TALL) continue;
    box.getCenter(c);
    list.push({ o, x: c.x, z: c.z, r: Math.hypot(box.max.x - c.x, box.max.z - c.z) });
  }
  return (camera, r) => {
    const p = camera.position;
    for (let i = 0; i < list.length; i++) {
      const e = list[i], lim = r + e.r + (e.o.visible ? 10 : 0), dx = e.x - p.x, dz = e.z - p.z;
      e.o.visible = dx * dx + dz * dz < lim * lim;
    }
  };
}
/** How far they are drawn (m), by the quality drawn now. */
export const farOut = (quality) => (quality < 1 ? 180 : 400);
