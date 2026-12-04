// What a South Beach job shows in the world besides its rings
// (systems/jobs.js): the delivery's package, the taxi fare and the race
// rival's car. Each is one existing kind of mesh (plain unlit boxes as the
// markers' icons are, the shared person body, a car body), so no new shader program.
// The fare and the rival are built the first time their job starts.
import * as THREE from 'three';

import { createPersonMesh, updatePersonMesh } from './personmesh.js';
import { createVehicleMesh, updateVehicleMesh } from './vehiclemesh.js';

export const PARCEL = { w: 0.46, h: 0.34, d: 0.36 }; // meters
const FARE_LOOK = { shirt: 0xf2c14e, trousers: 0x2b3440, skin: 0xd9a87e, hair: 0x2a1c12, outfit: 'tee', hairStyle: 'long', build: 0.3 };
export const RIVAL_COLOR = 0x8f2bd6;

// A cardboard box with a tape band round it: two plain unlit boxes (the
// material settings of the start markers' icons, render/markers.js).
function makeParcel() {
  const grp = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(PARCEL.d, PARCEL.h, PARCEL.w).translate(0, PARCEL.h / 2, 0), new THREE.MeshBasicMaterial({ color: 0xc9a06a, fog: true }));
  const tape = new THREE.Mesh(new THREE.BoxGeometry(PARCEL.d + 0.02, PARCEL.h + 0.02, PARCEL.w / 4).translate(0, PARCEL.h / 2, 0), new THREE.MeshBasicMaterial({ color: 0x5a3d22, fog: true }));
  grp.add(box, tape);
  return grp;
}

export function createJobProps(scene) {
  const parcel = makeParcel();
  parcel.name = 'job-parcel';
  parcel.visible = false;
  scene.add(parcel);
  let fare = null, rival = null;

  return {
    parcel,
    get fare() { return fare; },
    get rival() { return rival; },
    /** The package at a place, turned to `heading`. */
    showParcel(x, y, z, heading) {
      parcel.position.set(x, y, z);
      parcel.rotation.y = -heading;
      parcel.visible = true;
    },
    hideParcel() { parcel.visible = false; },
    /** The fare as walker `w` (entities/onfoot.js createWalker). */
    showFare(w, alpha) {
      if (!fare) {
        fare = createPersonMesh(FARE_LOOK);
        fare.name = 'job-fare';
        scene.add(fare);
      }
      fare.visible = true;
      updatePersonMesh(fare, w, alpha);
    },
    hideFare() { if (fare) fare.visible = false; },
    /** The rival's car as vehicle `v` (entities/vehicle.js createVehicle). */
    showRival(v, alpha, time) {
      if (!rival) {
        rival = createVehicleMesh(v.spec, RIVAL_COLOR);
        rival.name = 'job-rival';
        scene.add(rival);
      }
      rival.visible = true;
      updateVehicleMesh(rival, v, alpha, time);
    },
    hideRival() { if (rival) rival.visible = false; },
  };
}
