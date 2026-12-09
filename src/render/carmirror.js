// A car mirrored in a polished floor (the showroom's black glass, the
// showroom's pictures): copies of the car's visible meshes that share
// their geometry and materials (so no new shader program and nothing new
// to free), drawn through a mirror about a level plane. sync() follows
// whatever the car shows now (its level of detail, a body kit, a paint or
// a wheel look) and allocates nothing once the pool has grown to the car.
import * as THREE from 'three';

/** layer: the three.js layer the copies are drawn on (-1: leave the default). Returns { group, sync(src, planeY), hide(), dispose() }. */
export function createCarMirror(layer = -1, setOnly = false) {
  const group = new THREE.Group();
  group.name = 'car-mirror';
  group.matrixAutoUpdate = false;
  const meshes = [], inst = [];
  const M = new THREE.Matrix4();
  let nm = 0, ni = 0, skip = null;
  function part(o, isInst) {
    const pool = isInst ? inst : meshes;
    const i = isInst ? ni++ : nm++;
    let m = pool[i];
    if (!m) {
      m = isInst ? new THREE.InstancedMesh(o.geometry, o.material, o.count) : new THREE.Mesh(o.geometry, o.material);
      m.matrixAutoUpdate = false;
      m.matrixWorldAutoUpdate = false;
      m.frustumCulled = false;
      m.castShadow = m.receiveShadow = false;
      if (layer >= 0) { if (setOnly) m.layers.set(layer); else m.layers.enable(layer); }
      pool.push(m);
      group.add(m);
    }
    m.geometry = o.geometry;
    m.material = o.material;
    if (isInst) {
      m.instanceMatrix = o.instanceMatrix;
      m.count = o.count;
    }
    // see-through parts (glass) before the floor's glass is laid over them
    m.renderOrder = o.material && o.material.transparent ? 1 : 0;
    m.matrixWorld.multiplyMatrices(M, o.matrixWorld);
    m.visible = true;
  }
  const add = (o) => {
    if (o !== skip && o.isMesh) part(o, !!o.isInstancedMesh);
  };
  function hide(from = 0, fromInst = 0) {
    for (let i = from; i < meshes.length; i++) meshes[i].visible = false;
    for (let i = fromInst; i < inst.length; i++) inst[i].visible = false;
  }
  return {
    group,
    /** Copy `src` (a vehicle mesh; null hides the copies) mirrored about the level plane y = planeY. */
    sync(src, planeY) {
      nm = ni = 0;
      if (src) {
        M.makeScale(1, -1, 1).setPosition(0, 2 * planeY, 0);
        src.updateMatrixWorld(true);
        skip = (src.userData && src.userData.glowMesh) || null; // a ground glow is not mirrored
        src.traverseVisible(add);
      }
      hide(nm, ni);
    },
    hide: () => hide(0, 0),
    /** Take the copies out (their geometry and materials belong to the car). */
    dispose() {
      if (group.parent) group.parent.remove(group);
      group.clear();
      meshes.length = inst.length = 0;
    },
  };
}
