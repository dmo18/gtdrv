// The drawn room of a walk-in place (world/interiors.js roomLayout): boxes
// merged into one mesh per color, a clerk and dressed figures that reuse
// the people mesh, and for the showroom one car on the stand.
//
// No new shader program: every surface is a plain MeshLambertMaterial with
// a color (the program of the held weapons, render/personmesh.js gunMat),
// people keep the shared person material and the car its own car
// materials. The room lights itself through each material's emissive
// color (a uniform), so it reads as lit at night without a new light.
// Built on entry, disposed on exit.
import * as THREE from 'three';
import { createPersonMesh, updatePersonMesh, PERSON_PALETTES } from './personmesh.js';
import { createVehicleMesh, updateVehicleMesh, releaseVehicleMesh } from './vehiclemesh.js';
import { createWalker } from '../entities/onfoot.js';
import { createVehicle } from '../entities/vehicle.js';
import { toWorld, headingOut } from '../world/interiors.js';
import { CAR_PAINTS, outfitLook } from '../core/shopstock.js';

// color name -> [color, share of it that glows].
const COLORS = {
  tile: [0xd9d6cf, 0.45], concrete: [0x8b8d8c, 0.4], wood: [0xb98a5a, 0.4], ceiling: [0xf2f0ea, 0.5],
  white: [0xeeece6, 0.5], olive: [0x6f7558, 0.42], cream: [0xf1e3c6, 0.5],
  coral: [0xe8607a, 0.45], steel: [0x8c949c, 0.4], teal: [0x2a9d9d, 0.45],
  counter: [0x4b3a2c, 0.4], dark: [0x1c1e22, 0.3], stand: [0xbfc4c8, 0.45], board: [0x9a8f7a, 0.42],
  crate: [0x6b5a3a, 0.4], plant: [0x2f7a44, 0.45], mirror: [0xbfd6e2, 0.7],
  daylight: [0xfff6dc, 1], lamp: [0xfffbe8, 1],
};
const colorOf = (name) => {
  if (name.startsWith('paint')) return [CAR_PAINTS[Number(name.slice(5)) % CAR_PAINTS.length][1], 0.45];
  return COLORS[name] || COLORS.white;
};

// The eight corners' faces of a unit box: [normal, four corners].
const FACES = [
  [[1, 0, 0], [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]]],
  [[-1, 0, 0], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]]],
  [[0, 1, 0], [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]]],
  [[0, -1, 0], [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]]],
  [[0, 0, 1], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]]],
  [[0, 0, -1], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]],
];

function boxesGeometry(list) {
  const n = list.length;
  const pos = new Float32Array(n * 72), nor = new Float32Array(n * 72);
  const idx = new Uint16Array(n * 36);
  let p = 0, q = 0;
  for (let i = 0; i < n; i++) {
    const b = list[i];
    // Local x = u, z = -v (so a turn about y lays u along the face and v into the building).
    const cx = b.u, cy = b.y, cz = -b.v, hx = b.su / 2, hy = b.sy / 2, hz = b.sv / 2;
    for (let f = 0; f < 6; f++) {
      const [nm, cs] = FACES[f];
      const base = p / 3;
      for (let k = 0; k < 4; k++) {
        pos[p] = cx + cs[k][0] * hx; pos[p + 1] = cy + cs[k][1] * hy; pos[p + 2] = cz + cs[k][2] * hz;
        nor[p] = nm[0]; nor[p + 1] = nm[1]; nor[p + 2] = nm[2];
        p += 3;
      }
      idx[q++] = base; idx[q++] = base + 1; idx[q++] = base + 2; idx[q++] = base; idx[q++] = base + 2; idx[q++] = base + 3;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

/**
 * Build a room into `scene`. Returns { group, stats, setCar(specId, color),
 * setFigure(i, outfitId), update(time), dispose() }.
 */
export function createInteriorMesh(scene, layout, frame, floorY = 0, layer = 0) {
  const onLayer = (o) => { o.layers.enable(layer); };
  const group = new THREE.Group();
  group.position.set(frame.ox, floorY, frame.oz);
  group.rotation.y = Math.atan2(-frame.tz, frame.tx);
  const byColor = new Map();
  for (const b of layout.boxes) {
    let l = byColor.get(b.color);
    if (!l) byColor.set(b.color, (l = []));
    l.push(b);
  }
  const geos = [], mats = [];
  let triangles = 0;
  for (const [name, list] of byColor) {
    const [hex, glow] = colorOf(name);
    const mat = new THREE.MeshLambertMaterial({ color: hex });
    mat.emissive.setHex(hex).multiplyScalar(glow);
    const geo = boxesGeometry(list);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false; // the camera is always inside the room
    group.add(mesh);
    geos.push(geo);
    mats.push(mat);
    triangles += list.length * 12;
  }
  group.traverse(onLayer);
  scene.add(group);

  // People: the clerk behind the counter and the dressed figures, facing the door.
  const people = [];
  const at = { x: 0, z: 0 };
  const face = headingOut(frame);
  function person(palette, u, v, y) {
    toWorld(frame, u, v, at);
    const mesh = createPersonMesh(palette);
    const w = createWalker(at.x, at.z, face);
    w.y = floorY + y;
    // A copy of the shared person material that glows a little (same program).
    const P = mesh.userData.person;
    const m = P.skin.material.clone();
    m.emissive.setHex(0x3a3632);
    P.skin.material = m;
    P.far.material = m;
    P.own = [m];
    mats.push(m);
    mesh.traverse(onLayer);
    scene.add(mesh);
    updatePersonMesh(mesh, w, 1);
    const rec = { mesh, w };
    people.push(rec);
    return rec;
  }
  const clerkLook = PERSON_PALETTES[layout.id === 'showroom' ? 1 : layout.id === 'gear' ? 8 : 14];
  person(clerkLook, layout.clerk.u, layout.clerk.v, 0);
  for (const f of layout.figures) person(outfitLook(f.outfit), f.u, f.v, f.y);

  // The showroom car.
  let car = null, carMesh = null, carKey = '';
  function setCar(specId, color) {
    if (!layout.display) return false;
    const key = specId + ':' + color;
    if (key === carKey) return true;
    if (carMesh) {
      scene.remove(carMesh);
      releaseVehicleMesh(carMesh);
      carMesh = null;
    }
    const d = layout.display;
    toWorld(frame, d.u, d.v, at);
    car = createVehicle(specId, at.x, at.z, Math.atan2(frame.tz, frame.tx) + d.yaw, null);
    car.color = color;
    car.px = car.x; car.pz = car.z; car.pheading = car.heading;
    car.y = car.py = floorY + d.y;
    carMesh = createVehicleMesh(car.spec, color);
    carMesh.traverse(onLayer);
    scene.add(carMesh);
    updateVehicleMesh(carMesh, car, 1, 0);
    carKey = key;
    return true;
  }

  return {
    group,
    stats: { draws: byColor.size + people.length, triangles, boxes: layout.boxes.length },
    setCar,
    get carKey() { return carKey; },
    get carMesh() { return carMesh; }, // the display car (systems/tuning.js previews a kit on it)
    update() {
      for (let i = 0; i < people.length; i++) updatePersonMesh(people[i].mesh, people[i].w, 1);
    },
    dispose() {
      scene.remove(group);
      for (const g of geos) g.dispose();
      for (const p of people) scene.remove(p.mesh);
      for (const m of mats) m.dispose();
      if (carMesh) {
        scene.remove(carMesh);
        releaseVehicleMesh(carMesh);
        carMesh = null;
      }
      people.length = 0;
    },
  };
}
