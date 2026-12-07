// What chain F shows besides its crafts and cars (systems/storychainf.js):
// the three cases on the F2 tower roof. Plain unlit boxes with fog, the
// kind of mesh the job parcel already is (render/jobprops.js), so no new
// shader program.
import * as THREE from 'three';

export const CASE = { w: 0.7, h: 0.32, d: 0.48 }; // m

let caseGeo = null, bandGeo = null, caseMat = null, bandMat = null;

/** One case (a dark hard case with a violet band), its base at y 0. */
export function makeCase() {
  if (!caseGeo) {
    caseGeo = new THREE.BoxGeometry(CASE.w, CASE.h, CASE.d).translate(0, CASE.h / 2, 0);
    bandGeo = new THREE.BoxGeometry(CASE.w + 0.02, CASE.h * 0.3, CASE.d + 0.02).translate(0, CASE.h / 2, 0);
    caseMat = new THREE.MeshBasicMaterial({ color: 0x23262b, fog: true });
    bandMat = new THREE.MeshBasicMaterial({ color: 0x6a3fa6, fog: true });
  }
  const g = new THREE.Group();
  g.add(new THREE.Mesh(caseGeo, caseMat), new THREE.Mesh(bandGeo, bandMat));
  g.name = 'story-f-case';
  return g;
}
