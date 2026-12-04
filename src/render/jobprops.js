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
export const RACK = { bar: 0.05, gap: 0.5 }; // m: the roof rack's two bars
export const SEATED = { head: 0.24, torsoW: 0.62, torsoH: 0.5, torsoD: 0.24 }; // m: the fare seen in the car (shoulders wider than a seat back, so the shirt shows from behind)

// A cardboard box with a tape band round it: two plain unlit boxes (the
// material settings of the start markers' icons, render/markers.js).
function makeParcel() {
  const grp = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(PARCEL.d, PARCEL.h, PARCEL.w).translate(0, PARCEL.h / 2, 0), new THREE.MeshBasicMaterial({ color: 0xc9a06a, fog: true }));
  const tape = new THREE.Mesh(new THREE.BoxGeometry(PARCEL.d + 0.02, PARCEL.h + 0.02, PARCEL.w / 4).translate(0, PARCEL.h / 2, 0), new THREE.MeshBasicMaterial({ color: 0x5a3d22, fog: true }));
  // The roof rack it rides on in a car: two bars across the roof, shown only then.
  const rack = new THREE.Group();
  const barMat = new THREE.MeshBasicMaterial({ color: 0x2a2d31, fog: true });
  for (const x of [-RACK.gap / 2, RACK.gap / 2]) rack.add(new THREE.Mesh(new THREE.BoxGeometry(RACK.bar, RACK.bar, 1).translate(x, -RACK.bar / 2, 0), barMat));
  rack.name = 'job-parcel-rack';
  rack.visible = false;
  grp.add(box, tape, rack);
  grp.userData.rack = rack;
  return grp;
}

// The fare in the car: head, hair and shoulders, plain unlit boxes in the
// colors of the walking fare, so it is seen through the glass.
function makeSeated() {
  const grp = new THREE.Group();
  const mat = (c) => new THREE.MeshBasicMaterial({ color: c, fog: true });
  const S = SEATED;
  grp.add(
    new THREE.Mesh(new THREE.BoxGeometry(S.torsoD, S.torsoH, S.torsoW).translate(0, -S.head / 2 - 0.06 - S.torsoH / 2, 0), mat(FARE_LOOK.shirt)),
    new THREE.Mesh(new THREE.BoxGeometry(S.head, S.head, S.head * 0.86), mat(FARE_LOOK.skin)),
    new THREE.Mesh(new THREE.BoxGeometry(S.head * 1.08, S.head * 0.5, S.head * 0.94).translate(-S.head * 0.06, S.head * 0.36, 0), mat(FARE_LOOK.hair)),
  );
  return grp;
}

export function createJobProps(scene) {
  const parcel = makeParcel();
  parcel.name = 'job-parcel';
  parcel.visible = false;
  scene.add(parcel);
  let fare = null, rival = null, seated = null;

  return {
    parcel,
    get fare() { return fare; },
    get rival() { return rival; },
    get seated() { return seated; },
    /** The package at a place, turned to `heading`; rackW > 0: on a roof rack that wide (m). */
    showParcel(x, y, z, heading, rackW = 0) {
      parcel.position.set(x, y, z);
      parcel.rotation.y = -heading;
      parcel.visible = true;
      const rack = parcel.userData.rack;
      rack.visible = rackW > 0;
      if (rackW > 0) rack.scale.z = rackW;
    },
    /** The fare seated in the car: the middle of the head at a place. */
    showSeated(x, y, z, heading) {
      if (!seated) {
        seated = makeSeated();
        seated.name = 'job-fare-seated';
        scene.add(seated);
      }
      seated.position.set(x, y, z);
      seated.rotation.y = -heading;
      seated.visible = true;
    },
    hideSeated() { if (seated) seated.visible = false; },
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
