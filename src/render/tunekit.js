// The drawn side of tuning (core/tuning.js): the body kit (spoiler and
// bumpers) and the lowered ride height on a car mesh (render/vehiclemesh.js).
// The whole kit is one extra mesh on the car's rig in the car's own paint
// material: painted parts carry the paint class, the dark parts (struts,
// splitters, diffusers) the trim class of the material's `aCls` attribute,
// so the kit adds one draw call and no shader program. Its shapes are cut
// to the body they go on (render/kitfit.js), once per body geometry and kit,
// and shared by every car with that body.
import * as THREE from 'three';
import { CLS } from './vehiclemats.js';
import { bodyMaps, kitShapes } from './kitfit.js';

// Per body geometry: its outline maps and the kits made for it. A car's
// body geometry changes while it is driven (the traffic level, the full
// model under the chase camera, a model that finished loading), and the
// levels are not the same shape: each gets its own fit.
const fits = new WeakMap();
// (The contact shadow on the road is part of the same geometry: left out, or the car measures as wide as its shadow.)
const flat = (g) => ({ pos: g.attributes.position.array, idx: g.index ? g.index.array : null, cls: g.attributes.aCls ? g.attributes.aCls.array : null, skip: CLS.SHADOW });
function fitOf(ud) {
  const body = ud.body.geometry;
  let f = fits.get(body);
  if (f) return f;
  const geoms = [flat(body)];
  // The glass too (a fastback's struts may stand on its rear window).
  const glass = ud.glassLevels && ud.glassLevels[0] && ud.glassLevels[0].geometry;
  if (glass && glass.attributes && glass.attributes.position) geoms.push(flat(glass));
  f = { maps: bodyMaps(geoms), kits: new Map() };
  fits.set(body, f);
  return f;
}

function kitGeometry(ud, spoiler, bumper) {
  const f = fitOf(ud), key = spoiler * 4 + bumper;
  let g = f.kits.get(key);
  if (g) return g;
  const spec = ud.spec, a = ud.anchors || {};
  const o = kitShapes(f.maps, { ax: a.ax || spec.wheelBase / 2, wr: a.wr || spec.wheelRadius || 0.33, paint: CLS.PAINT, trim: CLS.TRIM }, spoiler, bumper);
  g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(o.nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(o.col, 3));
  g.setAttribute('aCls', new THREE.Float32BufferAttribute(o.cls, 1));
  g.setIndex(o.idx);
  g.computeBoundingSphere();
  f.kits.set(key, g);
  return g;
}

/**
 * Put a kit on a car mesh: spoiler and bumper option indexes (0 = stock)
 * and the ride drop (m). Returns false for a mesh that takes no kit (a
 * bike, a mesh without a body). Called on a change only, never per frame.
 */
export function applyKit(mesh, spoiler, bumper, ride) {
  const ud = mesh && mesh.userData;
  if (!ud || !ud.rig || !ud.body || !ud.spec || ud.bike) return false;
  const drop = ride > 0 ? ride : 0;
  if (drop !== (ud.ride || 0)) {
    // updateVehicleMesh lowers the rig by ud.ride every frame; move it now too (a paused screen draws it at once).
    ud.rig.position.y += (ud.ride || 0) - drop;
    ud.rig.updateMatrix();
    ud.ride = drop;
  }
  const key = (spoiler | 0) * 4 + (bumper | 0);
  if (key === (ud.kitKey || 0)) return true;
  if (ud.kitMesh) {
    ud.rig.remove(ud.kitMesh);
    ud.kitMesh = null;
  }
  ud.kitKey = key;
  if (key === 0) {
    const i = kitted.indexOf(mesh);
    if (i >= 0) kitted.splice(i, 1);
    return true;
  }
  ud.kitBody = ud.body.geometry;
  const m = new THREE.Mesh(kitGeometry(ud, spoiler | 0, bumper | 0), ud.body.material);
  m.castShadow = true;
  m.layers.mask = ud.body.layers.mask; // a showroom draws its own layer only
  m.matrixAutoUpdate = false;
  m.updateMatrix();
  ud.rig.add(m);
  ud.kitMesh = m;
  if (!kitted.includes(mesh)) kitted.push(mesh);
  return true;
}

// The car meshes wearing a kit now (the player's car and the few they left parked).
const kitted = [];

/**
 * Keep a kit with its car: in the body's paint (damage swaps the body's
 * material), hidden on the far level and on a wreck, and cut again when
 * the body under it changed shape. Allocation free unless the body changed.
 */
export function keepKit(mesh) {
  const ud = mesh && mesh.userData;
  const k = ud && ud.kitMesh;
  if (!k) return;
  if (ud.kitBody !== ud.body.geometry) {
    ud.kitBody = ud.body.geometry;
    k.geometry = kitGeometry(ud, ud.kitKey >> 2, ud.kitKey & 3);
  }
  const m = ud.body.visible ? ud.body.material : ud.bodyMid.material;
  if (k.material !== m) k.material = m;
  const show = !ud.lodFar && !ud.wrecked;
  if (k.visible !== show) k.visible = show;
}

/** keepKit for every car that wears one (a car left parked keeps its kit right too); cars taken off the scene drop out. */
export function keepKits() {
  for (let i = kitted.length - 1; i >= 0; i--) {
    const mesh = kitted[i];
    if (!mesh.parent || !mesh.userData.kitMesh) { kitted.splice(i, 1); continue; }
    keepKit(mesh);
  }
}
