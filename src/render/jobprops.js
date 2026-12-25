// What a South Beach job shows in the world besides its rings
// (systems/jobs.js): the delivery's package, the taxi fare and the race
// rival's car. Each is one existing kind of mesh (plain unlit boxes as the
// markers' icons are, the shared person body, a car body), so no new shader program.
// The fare and the rival are built the first time their job starts.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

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

// ---- story props (docs/DESIGN_PLAY.md 4, package 4), from the same parts ----

export const CAKE = { tiers: [0.62, 0.5, 0.38, 0.26], tier: 0.17, board: 0.05 }; // m: tier diameters (bottom up), tier height, cake board
const CAKE_COLORS = { cream: 0xfff4e2, trim: 0xf4a6b8, board: 0xc9a06a, top: 0xff9a3c };

// A four-tier wedding cake on a board, made of plain unlit cylinders (the
// material settings of the markers' icons and the parcel: no new program).
// The pivot is the middle of the board's underside.
export function makeCake() {
  const grp = new THREE.Group();
  const mat = (c) => new THREE.MeshBasicMaterial({ color: c, fog: true });
  const cream = mat(CAKE_COLORS.cream), trim = mat(CAKE_COLORS.trim);
  grp.add(new THREE.Mesh(new THREE.BoxGeometry(0.8, CAKE.board, 0.8).translate(0, CAKE.board / 2, 0), mat(CAKE_COLORS.board)));
  let y = CAKE.board;
  for (const d of CAKE.tiers) {
    grp.add(new THREE.Mesh(new THREE.CylinderGeometry(d / 2, d / 2, CAKE.tier, 12).translate(0, y + CAKE.tier / 2, 0), cream));
    grp.add(new THREE.Mesh(new THREE.CylinderGeometry(d / 2 + 0.012, d / 2 + 0.012, 0.035, 12).translate(0, y + 0.02, 0), trim));
    y += CAKE.tier;
  }
  // The topper: a tangerine (the hotel's colors).
  grp.add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6).translate(0, y + 0.07, 0), mat(CAKE_COLORS.top)));
  grp.name = 'story-cake';
  return grp;
}

// A ramp trailer for a tabletop ramp spot (world/stunts.js makeSpot): the
// loading ramp up, the flat bed and the ramp down in rust orange with pale
// chevrons, dark side rails and a row of wheels under the bed, all plain
// unlit boxes and cylinders. It stands where the spot is (the spot is what
// the car drives on; this only shows it). Pivot: the spot's middle on the ground,
// local x along the ramp.
export function makeRampTrailer(spot) {
  const mat = (c) => new THREE.MeshBasicMaterial({ color: c, fog: true });
  // One mesh a color (0.58.87: it was 16 meshes, 14 of them draw calls of
  // their own in a street view; the parts never move against each other).
  const parts = { deck: [], dark: [], pale: [], tire: [] };
  const M = new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
  // A part at (x, y, 0) turned `rz` about z, baked into its geometry.
  const put = (list, geo, x = 0, y = 0, rz = 0) => {
    if (x || y || rz) geo.applyMatrix4(M.compose(P.set(x, y, 0), Q.setFromEuler(E.set(0, 0, rz)), ONE));
    list.push(geo);
  };
  const w = spot.width, t2 = spot.top / 2, h = spot.height, sl = Math.hypot(spot.slope, h);
  const th = 0.12; // deck plate thickness
  put(parts.deck, new THREE.BoxGeometry(spot.top, th, w).translate(0, h - th / 2, 0));
  for (const side of [-1, 1]) {
    put(parts.deck, new THREE.BoxGeometry(sl, th, w), side * (t2 + spot.slope / 2), h / 2 - th / 2, -side * spot.angle);
    for (let k = 0; k < 2; k++) {
      const u = t2 + spot.slope * (0.3 + k * 0.35);
      put(parts.pale, new THREE.BoxGeometry(0.6, 0.03, w * 0.8), side * u, h * (1 - (u - t2) / spot.slope) + 0.01, -side * spot.angle);
    }
    // Side rails along the bed.
    put(parts.dark, new THREE.BoxGeometry(spot.top + 1.2, 0.18, 0.1).translate(0, h + 0.05, side * (w / 2 + 0.05)));
    // Wheels under the bed, both sides.
    for (const x of [-0.7, 0.7]) {
      put(parts.tire, new THREE.CylinderGeometry(0.42, 0.42, 0.3, 10).rotateX(Math.PI / 2).translate(x, 0.42, side * (w / 2 - 0.25)));
    }
  }
  // The frame under the bed.
  put(parts.dark, new THREE.BoxGeometry(spot.top + 1.6, 0.3, w * 0.7).translate(0, h - th - 0.35, 0));
  const grp = new THREE.Group();
  // Sunset orange and brand yellow: reads as a ramp from 200 m.
  const colors = { deck: 0xff6b3d, dark: 0x2a2d31, pale: 0xffd23f, tire: 0x16181b };
  for (const k in parts) {
    const geo = mergeGeometries(parts[k]);
    for (const g of parts[k]) g.dispose();
    grp.add(new THREE.Mesh(geo, mat(colors[k])));
  }
  grp.position.set(spot.x, 0, spot.z);
  grp.rotation.y = -spot.heading;
  grp.name = 'story-ramp-trailer';
  return grp;
}

// The story's race rivals (docs/DESIGN_PLAY.md 4, package 8): up to three
// rival cars at once, each the existing car mesh (no new program), made the
// first time a slot shows a car of that spec and color, kept for the next race.
export const STORY_RIVALS = 3;
export function createRivalCars(scene) {
  const slots = [];
  for (let i = 0; i < STORY_RIVALS; i++) slots.push({ mesh: null, spec: '', color: -1 });
  function meshFor(i, v, color) {
    const sl = slots[i];
    const id = v.spec ? v.spec.id : '';
    if (sl.mesh && (sl.spec !== id || sl.color !== color)) {
      scene.remove(sl.mesh);
      sl.mesh = null;
    }
    if (!sl.mesh) {
      sl.mesh = createVehicleMesh(v.spec, color);
      sl.mesh.name = 'story-rival-' + i;
      sl.spec = id; sl.color = color;
      scene.add(sl.mesh);
    }
    return sl.mesh;
  }
  return {
    slots,
    /** Rival slot i as vehicle `v` (entities/vehicle.js createVehicle) in `color`. */
    show(i, v, alpha, time, color = RIVAL_COLOR) {
      if (i < 0 || i >= STORY_RIVALS || !v || !v.spec) return;
      const m = meshFor(i, v, color);
      m.visible = true;
      updateVehicleMesh(m, v, alpha, time);
    },
    hide(i) { const sl = slots[i]; if (sl && sl.mesh) sl.mesh.visible = false; },
    hideAll() { for (const sl of slots) if (sl.mesh) sl.mesh.visible = false; },
    dispose() { for (const sl of slots) if (sl.mesh && sl.mesh.parent) sl.mesh.parent.remove(sl.mesh); },
  };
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
