// Chain C's own props (docs/DESIGN_PLAY.md 2.4 chain C, package 9): the
// marked sand bar of C4 The Big Splash. Plain unlit boxes (the material
// settings of the markers' icons and render/jobprops.js), so no new shader
// program. The ramps are render/jobprops.js makeRampTrailer; the cabanas,
// flags and signboards render/turfprops.js; the buses, cars and the boat are
// the game's own bodies.
import * as THREE from 'three';

const SAND = 0xe6d3a3, SAND_WET = 0xc9b27f, KIP = 0xf2cf3a, POLE = 0xf4efe6;

/**
 * The sand bar of world/sbchainc.js c4Layout: a flat sand top `bar.shape.height`
 * above the street level, its sides down under the sea (seaY), Kip yellow
 * marker poles with flags at the four corners and a stripe across the near end.
 */
export function makeSandBar(bar, seaY = -0.6) {
  const grp = new THREE.Group();
  const mat = (c) => new THREE.MeshBasicMaterial({ color: c, fog: true });
  const top = bar.shape.height, depth = top - seaY + 1.2;
  const w = bar.x1 - bar.x0, d = bar.z1 - bar.z0;
  grp.add(new THREE.Mesh(new THREE.BoxGeometry(w + 3, depth - 0.6, d + 3).translate(0, top - 0.25 - (depth - 0.6) / 2, 0), mat(SAND_WET)));
  grp.add(new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, d).translate(0, top - 0.15, 0), mat(SAND)));
  const yellow = mat(KIP), pole = mat(POLE);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * (w / 2 - 0.5), z = sz * (d / 2 - 0.5);
      grp.add(new THREE.Mesh(new THREE.BoxGeometry(0.14, 3.2, 0.14).translate(x, top + 1.6, z), pole));
      grp.add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.9, 1.3).translate(x, top + 2.7, z + 0.7 * -sz), yellow));
    }
  }
  // The landing stripe across the near end.
  grp.add(new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.04, d - 1).translate(-w / 2 + 3, top + 0.02, 0), yellow));
  grp.position.set(bar.x, 0, bar.z);
  grp.name = 'story-sand-bar';
  return grp;
}
