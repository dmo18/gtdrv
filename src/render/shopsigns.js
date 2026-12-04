// The signs and lit door frames of the walk-in places (world/shopsigns.js)
// as one unlit, vertex colored mesh: the material settings of the markers'
// glow (render/markers.js: see-through pass, both faces, no depth written,
// colors with alpha), so no new shader program, one draw. The quads are
// drawn in the order they are written: the board first, its letters over it.
import * as THREE from 'three';

import { emitSign } from '../world/shopsigns.js';

/** places: world/sbplaces.js planPlaces; fronts: city.fronts; titles: { id: text }. Null when there is nothing to show. */
export function createShopSigns(scene, places, fronts, titles) {
  if (!places || !places.length) return null;
  const pos = [], col = [], idx = [];
  const c = new THREE.Color();
  const quad = (ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, color) => {
    const i = pos.length / 3;
    pos.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
    c.set(color);
    for (let k = 0; k < 4; k++) col.push(c.r, c.g, c.b, 1);
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  for (const pl of places) emitSign(pl, (fronts || []).find((f) => f.id === pl.front) || null, titles[pl.id] || '', quad);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 4));
  // A normal for every corner: the shader program is chosen by it too (the markers' tubes have one).
  const nor = new Float32Array(pos.length);
  for (let i = 1; i < nor.length; i += 3) nor[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1, depthWrite: false, side: THREE.DoubleSide, vertexColors: true, fog: true, forceSinglePass: true });
  mat.name = 'shop-signs';
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'shop-signs';
  mesh.matrixAutoUpdate = false;
  scene.add(mesh);
  return { mesh, triangles: idx.length / 3, dispose() { scene.remove(mesh); g.dispose(); mat.dispose(); } };
}
