import { LAB_FLEET } from '../entities/labfleet.js';
// Keeps parked cars around the player: cars appear in parking spots a
// little way off and are removed again once far behind, so the city
// feels full without simulating a thousand vehicles.
//
// Cost (docs/PLAN_V2.md 5.3 H1): the spots sit in a grid index
// (core/spatial.js), so a scan looks only at the spots near the player and
// at the ones holding a car, never the whole city list. Spots to fill go on
// a queue that is drained a couple of cars a step through the shared spawn
// gate, so the first fill at the start is spread over the first second
// and no step builds a burst of car meshes.
import * as THREE from 'three';
import { createVehicle, VEHICLE_SPECS } from '../entities/vehicle.js';
import { garageRemove } from '../core/garage.js';
import { starterPaint } from '../core/wallet.js';
import { seenClear } from '../core/viewcheck.js';
import { carOnSpot } from '../core/spawnclear.js';
import { createPointIndex, beginSpawnStep, takeSpawn, belowLiveCap, SPAWNER } from '../core/spatial.js';
import { LOT_CAR_SPECS, LOT_CAR_MIX, LOT_CAR_CAP, LOT_CAR_CAP_MAX, buildLotHull } from '../render/lotmesh.js';
import { createParkedLotField, createParkedCurbField, CURB_MAX, COL_MAX } from '../render/parkedfield.js';
import { mkShape } from '../world/shape.js';
import { lotFill, lotDressCache, blockedBays, bayCount, bayScale } from '../world/lots.js';
import { groundFn } from '../world/ground.js';
import { rampUnder, RAMP_PARK_GAP, RAMP_RUN } from '../world/stunts.js';
import { bayRooms, staticPosts, CAR_BRK } from '../world/collision.js';
import { bayHalfAt, BAY_SIDE } from '../world/baycars.js';
import { footprintInBuilding, footprintInLayer, footprintOnRoad, rectRectDepth, rectCircleDepth } from '../world/footprint.js';
import { createVehicleMesh, fleetShell, labLevels, GLASS_ORDER } from '../render/vehiclemesh.js';
import { specEntry } from '../render/carentry.js';
import { paintColor, paintMaterial, paintIsPhysical, carGlassMaterial, lampMaterial, wheelMaterial, lotShellMaterial, setShellFar, SHELL_NEAR_FLAG, SHELL_FAR_M } from '../render/vehiclemats.js';
import { isFleetModel } from '../render/carbody.js';
import { pickInstances } from '../render/boxcull.js';

const SPAWN_R = 120;
const DESPAWN_R = 170;
const MIN_R = 60; // never pop in right next to the player
const FIRST_FILL_S = 1; // the start fill may use spots inside MIN_R for this long
// Room left under the live cap for moving traffic and the police.
export const PARKED_RESERVE = 24;
// Most curb and listed-bay parked cars (real vehicles) alive at once, all
// within SPAWN_R of the player, by graphics tier (0.13.8: Low phones 30,
// Normal 40, High 48; before, every curb spot in 135 m up to the live cap).
export const PARKED_CAP = [30, 40, 48];
export const PARKED_CAP_DEFAULT = PARKED_CAP[1];
// Static cars (drawn, no vehicle) in the parking lanes in view, by the same
// tier (0.15 roads WP4), on top of the lot cars.
export const CURB_CAP = [14, 24, 32];
// A listed lot bay (city.parkingSpots, lot: true) holds a car when its own
// hash is under its lot's fill at the hour (lots.js lotFill), the same rule
// as the drawn bay cars; one not in a lot box as if its lot were this full.
const LOT_SPOT_FILL = 0.35;
function spotHash(x, z) {
  let h = Math.imul(Math.round(x * 3) * 0x27d4eb2d ^ Math.round(z * 3) * 0x165667b1, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

// Curbside parked cars by district (docs/FLEET.md): SUVs, crossovers and
// pickups about half; convertibles and sports cars at the beach; vans and
// box trucks where work is done. No buses or semis at the curb.
export const PARKED_MIX = {
  downtown: ['vesper', 'midsize', 'midsize', 'sedan', 'compact', 'taxi', 'suv', 'suv', 'crossover', 'crossover', 'crewcab', 'minivan', 'van', 'sports'],
  midtown: ['outlaw', 'midsize', 'sedan', 'compact', 'suv', 'suv', 'crossover', 'crossover', 'crewcab', 'crewcab', 'minivan', 'van', 'muscle'],
  residential: ['midsize', 'compact', 'sedan', 'suv', 'suv', 'crossover', 'crossover', 'crewcab', 'crewcab', 'minivan', 'minivan', 'muscle', 'convertible'],
  docks: ['crewcab', 'pickup', 'van', 'van', 'truck', 'suv', 'midsize'],
  industrial: ['crewcab', 'pickup', 'van', 'van', 'truck', 'truck', 'suv'],
  beach: ['solstice', 'vesper', 'convertible', 'convertible', 'sports', 'sports', 'muscle', 'suv', 'crossover', 'midsize', 'compact', 'crewcab'],
  park: ['suv', 'crossover', 'midsize', 'minivan', 'compact'],
};
for (const [id, car] of Object.entries(LAB_FLEET)) PARKED_MIX[car.district].push(id);

// ---- The room of a live parked car (R6) ----
// A curb spot's car keeps to half the gap to the next spot along its lane
// each way (so two neighbors never overlap, whatever their models); a listed
// lot bay's car to its bay's room (world/collision.js bayRooms: the rows
// behind, the lot's hedges and signs, the paving), standing square at the
// bay center. Of the district's mix only the models that fit, and whose
// footprint is clear of the buildings, the street props and the sea walls,
// are parked there; a spot where none fits stays empty. Pure functions of
// the city (and its collision layers, which are too), cached per city.
const ROOM_CACHE = new WeakMap();
const SPOT_CELL = 8;
const ROOM_GAP = 0.1; // m each car keeps clear of half the gap to its neighbor
const LANE_SIDE = 1.8; // m off a spot's line, another spot is in its lane
function roomOf(city) {
  let R = ROOM_CACHE.get(city);
  if (R) return R;
  const grid = new Map();
  const S = city.parkingSpots || [];
  for (let i = 0; i < S.length; i++) {
    const k = Math.floor(S[i].x / SPOT_CELL) * 65536 + Math.floor(S[i].z / SPOT_CELL);
    let l = grid.get(k);
    if (!l) grid.set(k, (l = []));
    l.push(i);
  }
  // The district mixes, longest model first.
  const sorted = {};
  for (const d of Object.keys(PARKED_MIX)) sorted[d] = [...new Set(PARKED_MIX[d])].sort((a, b) => VEHICLE_SPECS[b].length - VEHICLE_SPECS[a].length);
  R = { grid, sorted, lists: new Map(), posts: staticPosts(city) };
  ROOM_CACHE.set(city, R);
  return R;
}
// Does a car footprint overlap a static post (a barrier, a crane leg)?
export function staticSolidAt(city, x, z, yaw, hl, hw) {
  const P = roomOf(city).posts, e = hl + hw;
  for (let i = Math.floor((x - e) / 32); i <= Math.floor((x + e) / 32); i++) {
    for (let j = Math.floor((z - e) / 32); j <= Math.floor((z + e) / 32); j++) {
      const l = P.get(i * 65536 + j);
      if (!l) continue;
      for (let q = 0; q < l.length; q += 3) if (rectCircleDepth(x, z, yaw, hl, hw, l[q], l[q + 1], l[q + 2]) > 0) return true;
    }
  }
  return false;
}
// Half the gap (less ROOM_GAP) to the nearest other spot of its kind (curb
// or lot) in s's lane: in line with it, within LANE_SIDE of its axis.
export function curbSpotHalf(city, s) {
  const R = roomOf(city), S = city.parkingSpots;
  const c = Math.cos(s.heading), sn = Math.sin(s.heading);
  let best = 2 * 3.8 + 2 * ROOM_GAP;
  const i0 = Math.floor((s.x - 9) / SPOT_CELL), i1 = Math.floor((s.x + 9) / SPOT_CELL);
  const j0 = Math.floor((s.z - 9) / SPOT_CELL), j1 = Math.floor((s.z + 9) / SPOT_CELL);
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      const l = R.grid.get(i * 65536 + j);
      if (!l) continue;
      for (let q = 0; q < l.length; q++) {
        const o = S[l[q]];
        if (!o.lot !== !s.lot || (o.x === s.x && o.z === s.z)) continue;
        if (Math.abs(Math.cos(o.heading - s.heading)) < 0.9) continue;
        const dx = o.x - s.x, dz = o.z - s.z;
        if (Math.abs(-dx * sn + dz * c) > LANE_SIDE) continue;
        const along = Math.abs(dx * c + dz * sn);
        if (along < best) best = along;
      }
    }
  }
  return best / 2 - ROOM_GAP;
}
// The half length a listed lot bay's car may have (-1: a blocked bay, or a
// bay found in neither the lot given nor the lot whose cells hold it).
export function lotSpotHalf(city, s, lot) {
  // A city without lot dressing (the island): the spots' own spacing.
  if (!city.lots || !city.lots.length) return curbSpotHalf(city, s);
  const h = lot ? lotBayHalf(city, s, lot) : NaN;
  if (h === h) return h;
  const own = typeof city.lotAt === 'function' ? city.lotAt(s.x, s.z) : null;
  const h2 = own && own !== lot ? lotBayHalf(city, s, own) : NaN;
  return h2 === h2 ? h2 : -1;
}
function lotBayHalf(city, s, lot) {
  const feats = lotDressCache(city).get(lot);
  const blocked = blockedBays(feats);
  const rooms = bayRooms(city, feats, lot);
  let k = 0;
  for (let q = 0; q < feats.length; q++) {
    const f = feats[q];
    if (f.kind !== 'bay') continue;
    const nb = bayCount(f);
    const ca = Math.cos(f.heading), sa = Math.sin(f.heading);
    const half = (nb * 2.5) / 2;
    for (let b = 0; b < nb; b++, k++) {
      const o = -half + (b + 0.5) * 2.5;
      if (Math.abs(f.x + ca * o - s.x) < 0.3 && Math.abs(f.z + sa * o - s.z) < 0.3) return blocked[k] ? -1 : bayHalfAt(rooms.fwd[k], rooms.back[k]);
    }
  }
  return NaN;
}
const NO_KINDS = Object.freeze([]);
const LANDMARK_BAY_HALF = 2.6; // m, half the length of a landmark lot's marked bay
// The models spot s may hold (a shared list; empty: none fits). lot: the
// listed bay's lot (null for a curb spot, or a bay outside any lot box).
export function spotKinds(city, s, collision = null, lot = null) {
  const R = roomOf(city);
  const bay = s.lot || s.bay; // (s.bay: a marked bay of a landmark's own lot, off the carriageway)
  const half = s.bay ? LANDMARK_BAY_HALF : s.lot ? lotSpotHalf(city, s, lot) : curbSpotHalf(city, s);
  if (!(half > 0)) return NO_KINDS;
  const district = PARKED_MIX[city.districtOf(s.x, s.z)] ? city.districtOf(s.x, s.z) : 'midtown';
  const sorted = R.sorted[district];
  const props = collision && collision.layerNamed ? collision.layerNamed('props') : null;
  const edges = collision && collision.layerNamed ? collision.layerNamed('edges') : null;
  let lim = -1;
  for (let k = 0; k < sorted.length; k++) {
    const sp = VEHICLE_SPECS[sorted[k]], hl = sp.length / 2, hw = sp.width / 2;
    if (hl > half || (bay && hw > BAY_SIDE)) continue;
    if (footprintInBuilding(city, s.x, s.z, s.heading, hl, hw) || staticSolidAt(city, s.x, s.z, s.heading, hl, hw)) continue;
    // A curb car stands on the carriageway, all four corners.
    if (!bay && !footprintOnRoad(city, s.x, s.z, s.heading, hl, hw)) continue;
    if (footprintInLayer(props, s.x, s.z, s.heading, hl, hw) || footprintInLayer(edges, s.x, s.z, s.heading, hl, hw)) continue;
    lim = hl;
    break;
  }
  if (lim < 0) return NO_KINDS;
  const key = district + '|' + lim + '|' + (bay ? 1 : 0);
  let list = R.lists.get(key);
  if (!list) {
    // (No wider than the longest model that passed, within 4 cm.)
    const limW = VEHICLE_SPECS[sorted.find((id) => VEHICLE_SPECS[id].length / 2 === lim)].width / 2 + 0.04;
    list = PARKED_MIX[district].filter((id) => VEHICLE_SPECS[id].length / 2 <= lim && VEHICLE_SPECS[id].width / 2 <= limW && !(bay && VEHICLE_SPECS[id].width / 2 > BAY_SIDE));
    R.lists.set(key, list);
  }
  return list;
}
export const spotFits = (city, s, collision = null, lot = null) => spotKinds(city, s, collision, lot).length > 0;

// ---- Static cars in the lot bays (drawn, not simulated) ----
// Real car bodies up close (the mid-level body of vehiclemesh, one instanced
// mesh per model and color, with its glass and wheels; a fleet body's L1,
// one mesh with its glass and wheels in it), a rounded low-poly hull for
// the rest, one instanced mesh per model with the color per instance: the
// fleet bodies' L2 shell (carbody buildCarL2, docs/FLEET.md), the older
// models' lotmesh buildLotHull. Both come from the car's own generated model
// (vehiclemesh labLevels) once it is in; until then from the plainer stand-in
// body, which a car keeps while it is in the picture and nearer than
// OWN_FAR_M: it never changes body in front of the player. No simulation: cars in bays are scenery
// until the player shoots or drives into them (their collision shapes are
// the lot layer's). All made only when the game has a scene.
export const LOT_NEAR_M = 24; // the real body inside this camera distance
export const OWN_FAR_M = 60;
export const LOW_WHEEL_CARS = 2; // Low: this many of the nearest curb cars get real wheels
export const NEAR_KEEP_M = 4; // a car with a near body keeps it against one this much nearer
export const LOT_NEAR_MAX = 8; // at most this many real bodies at once
// Real bodies at once by quality tier (Low, Normal, High): the Low tier
// (120k triangles) keeps the shell on all but the nearest few.
export const LOT_NEAR_TIER_MAX = Object.freeze([3, LOT_NEAR_MAX, LOT_NEAR_MAX]);

function createLotCarView(game, field) {
  const scene = game.scene;
  if (!scene || typeof THREE.InstancedMesh !== 'function') return null;
  const root = new THREE.Group();
  root.name = 'lotcars';
  scene.add(root);
  const nSpec = LOT_CAR_SPECS.length;
  const MAXC = field.x.length;
  const tmp = new THREE.Matrix4(), wm = new THREE.Matrix4();
  const col = new THREE.Color();
  // Hulls: one instanced mesh per model, the paint color per instance.
  const hullMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  // hulls[si]: the stand-in's; hulls[nSpec + si]: the own model's far level,
  // made when it is in; hulls[2 * nSpec + si]: its Low level (Low's near cars:
  // the same material and one draw a model, no real body).
  const makeHull = (id, own = null) => {
    const spec = VEHICLE_SPECS[id];
    let g, mat = hullMat;
    if (own) {
      g = own;
      mat = lotShellMaterial();
    } else if (isFleetModel(spec)) {
      g = fleetShell(spec);
      mat = lotShellMaterial();
    } else {
      const h = buildLotHull(spec);
      g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(h.pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(h.nor, 3));
      g.setAttribute('color', new THREE.BufferAttribute(h.col, 3));
      g.setIndex(new THREE.BufferAttribute(h.idx, 1));
    }
    const m = new THREE.InstancedMesh(g, mat, MAXC);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // The color per instance from the start (setColorAt would add it at
    // the first car): the warm-up then compiles the program play uses,
    // not one without instance colors that is never drawn.
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAXC * 3).fill(1), 3);
    m.count = 0;
    m.frustumCulled = false;
    m.castShadow = true;
    m.name = 'lothull-' + id;
    m.userData.rwShell = mat !== hullMat;
    root.add(m);
    return m;
  };
  const hulls = LOT_CAR_SPECS.map((id) => makeHull(id));
  const specs = LOT_CAR_SPECS.map((id) => VEHICLE_SPECS[id]);
  // Real bodies, made on first use per model: the template's shared
  // geometry, and one instanced body per color.
  const real = new Array(nSpec * 3).fill(null);
  // A parked car is never dented nor off the ground, so its parts go without
  // the shape changes (morph targets) of a moving car's; the data is shared.
  const still = (geo) => {
    const g = new THREE.BufferGeometry();
    g.setIndex(geo.index);
    for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
    g.boundingSphere = geo.boundingSphere;
    g.boundingBox = geo.boundingBox;
    return g;
  };
  const pool = (geo, mat, cap, order = 0) => {
    const m = new THREE.InstancedMesh(still(geo), mat, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.count = 0;
    m.frustumCulled = false;
    m.renderOrder = order;
    root.add(m);
    return m;
  };
  // Empty pools of the own models' parts for the start's shader warm-up
  // (graphics.js warmDraw); Low never draws them.
  if (paintIsPhysical()) {
    const e = specEntry(specs[0]);
    pool(e.glass, carGlassMaterial('clean'), 1);
    pool(e.wheel, wheelMaterial(), 4);
    pool(e.lamps, lampMaterial(false, 0), 1);
  }
  const realOf = (si) => {
    let r = real[si];
    if (r) return r;
    if (si >= nSpec) {
      // The near level traffic has (glass with the contact shadow, wheels,
      // lamps). Low draws none of these (sync).
      const spec = specs[si - nSpec], lab = labLevels(spec), a = specEntry(spec).anchors;
      const wheelLocal = new Float32Array(64);
      for (let w = 0; w < 4; w++) {
        const right = w % 2 === 0;
        tmp.makeRotationY(right ? 0 : Math.PI).setPosition(w < 2 ? a.ax : -a.ax, a.wr, right ? a.az : -a.az).toArray(wheelLocal, w * 16);
      }
      return (real[si] = { spec, shell: true, bodyGeo: still(lab.near), byColor: new Map(), n: 0, wheelLocal,
        glass: pool(lab.glass, carGlassMaterial('clean'), LOT_NEAR_MAX, GLASS_ORDER), wheels: pool(lab.wheel, wheelMaterial(), LOT_NEAR_MAX * 4), lamps: pool(lab.lamps, lampMaterial(false, 0), LOT_NEAR_MAX) });
    }
    const spec = specs[si];
    const ud = createVehicleMesh(spec, spec.colors[0]).userData;
    // A fleet body's L1 holds its glass and wheels: one draw per color.
    const own = !ud.fleet;
    r = {
      spec, shell: isFleetModel(spec), bodyGeo: ud.bodyMid.geometry, byColor: new Map(),
      glass: own ? pool(ud.glassLevels[1].geometry, carGlassMaterial('clean'), LOT_NEAR_MAX, 1) : null,
      wheels: own ? pool(ud.wheelLevels[1].geometry, wheelMaterial(), LOT_NEAR_MAX * 4) : null,
      wheelLocal: Float32Array.from(ud.wheelMatrix.array),
      n: 0,
    };
    real[si] = r;
    return r;
  };
  // Low's near body of an own model (real[2 * nSpec + s0]): the Low level in
  // the car's own paint, one draw a paint, as a real parked car beside it is
  // drawn at that distance (its wheels and panes are part of that level).
  // (Until 0.58.109 Low drew its nearest curb cars with the shell material:
  // black panes, flat paint; owner, 0.58.108 phone report: "crude blocks" at
  // 10 to 40 ft.) No more triangles than the shell it replaces.
  const lowRealOf = (s0) => {
    let r = real[s0 + 2 * nSpec];
    if (r) return r;
    const spec = specs[s0], lab = labLevels(spec), e = specEntry(spec), a = e.anchors;
    // (wm, not tmp: tmp holds the car's place when sync makes this.)
    const wheelLocal = new Float32Array(64);
    for (let w = 0; w < 4; w++) {
      const right = w % 2 === 0;
      wm.makeRotationY(right ? 0 : Math.PI).setPosition(w < 2 ? a.ax : -a.ax, a.wr, right ? a.az : -a.az).toArray(wheelLocal, w * 16);
    }
    // The LOW_WHEEL_CARS nearest also get the light wheel a real car has at
    // its middle level, over the lumps the Low level has for wheels.
    return (real[s0 + 2 * nSpec] = { spec, shell: true, bodyGeo: still(lab.low), byColor: new Map(), n: 0, nw: 0, wheelLocal, glass: null,
      wheels: pool(e.wheelMid, wheelMaterial(), LOW_WHEEL_CARS * 4), lamps: null });
  };
  const bodyOf = (r, color) => {
    let b = r.byColor.get(color);
    if (!b) {
      b = new THREE.InstancedMesh(r.bodyGeo, paintMaterial(color), LOT_NEAR_MAX);
      b.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      // White instance colors (times 1: no change): every instanced caster
      // then has them, so the shadow pass needs one depth program for all.
      b.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(LOT_NEAR_MAX * 3).fill(1), 3);
      b.frustumCulled = false;
      // (The shell kept under it casts the same shape at a tenth of the triangles; sync.)
      b.castShadow = !r.shell;
      b.count = 0;
      b.userData.n = 0;
      root.add(b);
      r.byColor.set(color, b);
    }
    return b;
  };
  const hullN = new Int32Array(nSpec * 3);
  // The cars in the picture on their stand-in body (keyAt).
  let held = new Set(), nextHeld = new Set();
  // The near bodies go to the nearest cars (LOT_NEAR_TIER_MAX: "all but the
  // nearest few"). A car that has one keeps it until another car without one
  // is NEAR_KEEP_M nearer, so two cars at the same distance do not trade it
  // back and forth. (Until 0.58.109 a car kept the choice made when it came
  // inside nearM: with three bodies on Low, the fourth car of a curb row
  // stayed on its far shell while the player drove right beside it. Owner,
  // 0.58.108 phone report: "parked cars drawn as crude blocks".)
  let locked = new Map(), nextLocked = new Map();
  const pickI = new Int32Array(LOT_NEAR_MAX), pickD = new Float32Array(LOT_NEAR_MAX);
  const picked = new Uint8Array(MAXC);
  const keyAt = i => field.x[i] + ',' + field.z[i];
  let shellFar = SHELL_FAR_M;
  const view = {
    root, hulls, stats: { hull: 0, real: 0, draws: 0, standIn: 0 },
    // Build the real body of model si ahead of its first use (and its
    // first paint's instanced body): a mesh build left to the first car
    // that comes within LOT_NEAR_M cost a step a few ms.
    warm(si, color) {
      if (si < 0 || si >= nSpec) return;
      const lab = labLevels(specs[si]);
      if (lab && view.nearMax <= LOT_NEAR_TIER_MAX[0]) return; // Low: hulls only (sync)
      const r = realOf(lab ? si + nSpec : si);
      bodyOf(r, color === undefined ? r.spec.colors[0] : color);
    },
    // A real body sync asked for (model, paint), -1 when none.
    wantSi: -1, wantColor: 0,
    // The distance inside which the real body is drawn (a tool may change it),
    // and how many at most (the quality tier's LOT_NEAR_TIER_MAX).
    nearM: LOT_NEAR_M,
    // A start on Low says so by its paint; the tier itself is set a moment later.
    nearMax: paintIsPhysical() ? LOT_NEAR_MAX : LOT_NEAR_TIER_MAX[0],
    // Nothing has been shown yet (the loading screen): every car may take the
    // body it should have in the first picture (main.js).
    release() {
      held.clear();
      locked.clear();
    },
    // Write the field's cars into the instanced meshes.
    sync() {
      // The shells' far dissolve edge: the field's range, or the farthest
      // car a full field keeps; it moves a few meters a refresh, so a car
      // the cap lets in dissolves in instead of popping up.
      // (Along the ground; the shader measures from the camera, so its height counts.)
      const eye = game.camera && game.camera.position ? game.camera.position.y : 0;
      const want = Math.min(SHELL_FAR_M, field.capFar > 0 ? Math.hypot(field.capFar, eye) : SHELL_FAR_M);
      shellFar += Math.max(-8, Math.min(3, want - shellFar));
      setShellFar(shellFar);
      hullN.fill(0);
      for (const r of real) {
        if (!r) continue;
        r.n = 0;
        r.nw = 0;
        for (const b of r.byColor.values()) b.userData.n = 0;
      }
      let nReal = 0, flag = 0;
      nextLocked.clear();
      nextHeld.clear();
      const low = view.nearMax <= LOT_NEAR_TIER_MAX[0];
      // Who gets a near body this time: the nearMax nearest of the cars that
      // can have one, a car that had one counted NEAR_KEEP_M nearer.
      const nMax = Math.min(LOT_NEAR_MAX, view.nearMax);
      let nPick = 0;
      for (let i = 0; i < field.n; i++) {
        picked[i] = 0;
        if (field.dist[i] >= view.nearM || nMax <= 0) continue;
        const s0 = field.spec[i], key = keyAt(i);
        const lab = labLevels(specs[s0]);
        const own = !!lab && !(isFleetModel(specs[s0]) && field.dist[i] < OWN_FAR_M && held.has(key));
        if (!(own && low)) {
          const r0 = real[own ? s0 + nSpec : s0];
          // (Its body is added below when its levels are in; a car without one waits for view.warm.)
          if (!(own && !low) && !(r0 && r0.byColor.get(field.color[i]))) continue;
        }
        const d = field.dist[i] - (locked.get(key) === true ? NEAR_KEEP_M : 0);
        let at = nPick < nMax ? nPick++ : -1;
        if (at < 0) {
          if (d >= pickD[nMax - 1]) continue;
          at = nMax - 1;
        }
        while (at > 0 && pickD[at - 1] > d) { pickI[at] = pickI[at - 1]; pickD[at] = pickD[at - 1]; at--; }
        pickI[at] = i; pickD[at] = d;
      }
      for (let k = 0; k < nPick; k++) picked[pickI[k]] = k + 1; // its rank, the nearest 1
      for (let i = 0; i < field.n; i++) {
        const s0 = field.spec[i];
        // Its own model, unless it stands in the picture on the stand-in.
        const lab = labLevels(specs[s0]);
        let own = !!lab;
        if (isFleetModel(specs[s0]) && field.dist[i] < OWN_FAR_M && (!lab || held.size)) {
          const key = keyAt(i);
          if (lab && held.has(key)) own = false;
          if (!own) nextHeld.add(key);
        }
        const si = own ? s0 + nSpec : s0;
        const lowOwn = own && low;
        if (own) {
          if (!hulls[si]) hulls[si] = makeHull(LOT_CAR_SPECS[s0], lab.far);
          if (low && !hulls[si + nSpec]) hulls[si + nSpec] = makeHull(LOT_CAR_SPECS[s0], lab.low);
          // Its levels are made already: the body costs nothing to add.
          if (!low && field.dist[i] < view.nearM) bodyOf(realOf(si), field.color[i]);
        }
        // Heading h (x ahead, z toward +z) is a turn of -h about y.
        tmp.makeRotationY(-field.yaw[i]);
        // On the ground the moving cars stand on (world/ground.js), the
        // lot's height worked out when the field loaded it.
        tmp.setPosition(field.x[i], field.y[i], field.z[i]);
        // The real body only once it is built (view.warm, between
        // refreshes): a car whose body is not ready is a hull this time.
        const r0 = real[si];
        const b0 = r0 ? r0.byColor.get(field.color[i]) : null;
        // Warm before the next refresh can bring a fast car into view.
        if (!own && field.dist[i] < view.nearM + 16 && !b0 && view.wantSi < 0) {
          view.wantSi = si;
          view.wantColor = field.color[i];
        }
        const key = field.dist[i] < view.nearM ? keyAt(i) : null;
        const keep = !!(key !== null && picked[i] && (b0 || lowOwn));
        if (key !== null) nextLocked.set(key, keep);
        if (keep) nReal++;
        if (keep && !lowOwn) {
          const r = r0;
          const b = b0;
          b.setMatrixAt(b.userData.n++, tmp);
          if (r.glass) {
            r.glass.setMatrixAt(r.n, tmp);
            if (r.lamps) r.lamps.setMatrixAt(r.n, tmp);
            for (let w = 0; w < 4; w++) {
              wm.fromArray(r.wheelLocal, w * 16).premultiply(tmp);
              r.wheels.setMatrixAt(r.n * 4 + w, wm);
            }
          }
          r.n++;
          // A fleet car keeps its shell under the real body, flagged: the
          // shell's material dissolves it as the camera closes in (render/
          // vehiclemats.js lotShellMaterial), so the body does not jump in.
          if (!hulls[si].userData.rwShell) continue;
          flag = SHELL_NEAR_FLAG;
        }
        if (keep && lowOwn) {
          const r = lowRealOf(s0);
          const b = bodyOf(r, field.color[i]);
          b.setMatrixAt(b.userData.n++, tmp);
          if (picked[i] <= LOW_WHEEL_CARS) {
            for (let w = 0; w < 4; w++) {
              wm.fromArray(r.wheelLocal, w * 16).premultiply(tmp);
              r.wheels.setMatrixAt(r.nw * 4 + w, wm);
            }
            r.nw++;
          }
          r.n++;
          continue;
        }
        const hi = si;
        const h = hulls[hi];
        const k = hullN[hi]++;
        h.setMatrixAt(k, tmp);
        if (h.userData.rwShell) paintColor(col, field.color[i]);
        else col.setHex(field.color[i]);
        h.setColorAt(k, col);
        if (flag) { h.instanceColor.array[k * 3] += flag; flag = 0; }
      }
      const old = locked;
      locked = nextLocked;
      nextLocked = old;
      const was = held;
      held = nextHeld;
      nextHeld = was;
      let draws = 0, nh = 0;
      for (let si = 0; si < nSpec * 3; si++) {
        const h = hulls[si];
        if (!h) continue;
        h.count = hullN[si];
        h.visible = h.count > 0;
        if (h.count) {
          h.instanceMatrix.needsUpdate = true;
          if (h.instanceColor) h.instanceColor.needsUpdate = true;
          pickInstances(h);
          draws++;
          nh += h.count;
        }
        const r = real[si];
        if (!r) continue;
        if (!r.glass && r.wheels) {
          // Low's near body: the wheels of its nearest cars.
          r.wheels.count = r.nw * 4;
          r.wheels.visible = r.nw > 0;
          if (r.nw) { r.wheels.instanceMatrix.needsUpdate = true; pickInstances(r.wheels); draws++; }
        } else if (r.glass) {
          const parts = r.n;
          r.glass.count = parts;
          r.wheels.count = parts * 4;
          r.glass.visible = r.wheels.visible = parts > 0;
          if (r.lamps) { r.lamps.count = parts; r.lamps.visible = parts > 0; r.lamps.instanceMatrix.needsUpdate = parts > 0; if (parts) pickInstances(r.lamps); }
          if (parts) { pickInstances(r.glass); pickInstances(r.wheels); r.glass.instanceMatrix.needsUpdate = true; r.wheels.instanceMatrix.needsUpdate = true; draws += r.lamps ? 3 : 2; }
        }
        for (const b of r.byColor.values()) {
          b.count = b.userData.n;
          b.visible = b.count > 0;
          if (b.count) { b.instanceMatrix.needsUpdate = true; pickInstances(b); draws++; }
        }
      }
      view.stats.hull = nh;
      view.stats.real = nReal;
      view.stats.draws = draws;
      view.stats.standIn = held.size;
    },
  };
  return view;
}

// The collision shapes of the static curb cars (0.15 roads WP4) as a lazy
// layer of the collision world: three circles a car, for the cars near the
// player. set() moves the pooled shapes to the cars given (x, z, yaw, three
// floats each; hl: their half lengths, so the pair reaches both ends of the
// car, R6; without it 1.2 m off the middle); the cells are lists reused from
// one set to the next.
const CELL = 32;
const NO_ITEMS = Object.freeze([]);
const sh0r = 1.0; // the curb car circles' radius
export function createCurbCarLayer() {
  const shapes = [];
  for (let i = 0; i < COL_MAX * 3; i++) shapes.push(mkShape(1, 0, 0, 0, 0, 0, 0, sh0r, 1.4, 'car'));
  for (let i = 0; i < shapes.length; i++) shapes[i].brk = CAR_BRK; // a hit makes it a real car (shoveStatic)
  const lists = new Map();
  const used = [];
  const key = (cx, cz) => (cx + 32768) * 65536 + (cz + 32768);
  const layer = {
    name: 'curbcars',
    shapes,
    count: 0,
    cell(cx, cz) {
      return lists.get(key(cx, cz)) || NO_ITEMS;
    },
    set(col, n, hl = null) {
      for (let i = 0; i < used.length; i++) used[i].length = 0;
      used.length = 0;
      if (lists.size > 600) lists.clear();
      const m = Math.min(n, COL_MAX);
      for (let i = 0; i < m; i++) {
        const x = col[i * 3], z = col[i * 3 + 1], c = Math.cos(col[i * 3 + 2]), sn = Math.sin(col[i * 3 + 2]);
        // Three circles: both ends and the middle, so a long car has no
        // walk-through gap between its end circles (0.14.3 review).
        for (let h = 0; h < 3; h++) {
          const reach = hl ? Math.max(0, hl[i] - sh0r) : 1.2;
          const sh = shapes[i * 3 + h], o = (h - 1) * reach;
          sh.x = x + c * o;
          sh.z = z + sn * o;
          sh.off = false;
          for (let cx = Math.floor((sh.x - sh.r) / CELL); cx <= Math.floor((sh.x + sh.r) / CELL); cx++) {
            for (let cz = Math.floor((sh.z - sh.r) / CELL); cz <= Math.floor((sh.z + sh.r) / CELL); cz++) {
              const k = key(cx, cz);
              let list = lists.get(k);
              if (!list) lists.set(k, (list = []));
              if (!list.length) used.push(list);
              list.push(sh);
            }
          }
        }
      }
      for (let i = m * 3; i < shapes.length; i++) shapes[i].off = true;
      layer.count = m * 3;
    },
  };
  return layer;
}

// Static cars a hit turned into real ones (shoveStatic): this many places at
// once stay empty of their drawn car; a place is given back once the player
// is TAKEN_FAR m away.
export const TAKEN_MAX = 24, TAKEN_FAR = 220;

export function createParkedCars(game) {
  // The designed start street's curb spaces (`start`, docs/REVAMP.md 6.8)
  // come first, so the first scan fills them before any other.
  const spots = game.city.parkingSpots.map((s) => ({ ...s, vehicle: null, used: false, lane: 0, lotU: -1, lotRef: null, kinds: null, kHl: 0, kHw: 0 }));
  spots.sort((a, b) => (b.start ? 1 : 0) - (a.start ? 1 : 0));
  const index = createPointIndex(spots.length, (i) => spots[i].x, (i) => spots[i].z, 64);
  const nearIds = [];
  const live = []; // spots holding a car of ours
  // The spots to fill, nearest first: a scan keeps the nearest PICK_MAX
  // empty ones it may fill (bounded insertion, no sort of every spot in
  // reach); the drain takes them a car a step.
  const PICK_MAX = 64;
  const pick = new Int32Array(PICK_MAX), pickD = new Float64Array(PICK_MAX);
  let nPick = 0, pHead = 0;
  let timer = 0;
  let first = true; // the start fill (spots inside MIN_R allowed)
  let firstLeft = FIRST_FILL_S;
  let garageWait = false;
  let cap = PARKED_CAP_DEFAULT;
  const stats = { scans: 0, looked: 0, spawned: 0, deferred: 0, evicted: 0, noLane: 0, noRoom: 0, lotEmpty: 0, capped: 0, relocated: 0, offRamp: 0 };
  // Static cars in the lot bays: a field of picked bays near the camera
  // (render/parkedfield.js, loaded a few lots a step) and, when the game
  // draws, the instanced meshes.
  const city = game.city;
  // The tiles dress the lots near the camera when the game draws: the
  // parked cars wait for them rather than dress a lot in a step themselves.
  const tilesDress = !!(city.lots && city.lots.length && game.scene);
  const lotField = city.lots && city.lots.length ? createParkedLotField(city, { quick: tilesDress, ground: tilesDress ? groundFn(city) : null }) : null;
  // The static cars of the parking lanes (0.15 roads WP4), where the city
  // has street geometry and lots. A curb station near a curb spot stays
  // empty: the live cars keep the spots.
  const spotTmp = [];
  // R6: a station stays empty where its car would overlap a curb spot's car
  // (the longest model the spot may hold) or a solid prop or sea wall.
  const col = game.collision && typeof game.collision.layerNamed === 'function' ? game.collision : null;
  const spotBlock = (x, z, yaw, hl, hw) => {
    index.near(x, z, 9, spotTmp);
    for (let q = 0; q < spotTmp.length; q++) {
      const o = spots[spotTmp[q]];
      if (o.lot || !laneOk(o)) continue;
      if (!kindsOf(o).length) continue;
      if (rectRectDepth(x, z, yaw, hl, hw, o.x, o.z, o.heading, o.kHl, o.kHw) > 0) return true;
    }
    return false;
  };
  const solidAt = (x, z, yaw, hl, hw) => staticSolidAt(city, x, z, yaw, hl, hw) || (col ? footprintInLayer(col.layerNamed('props'), x, z, yaw, hl, hw) || footprintInLayer(col.layerNamed('edges'), x, z, yaw, hl, hw) : false);
  const curbField = lotField && city.roadGeo && city.edges && city.edges.length
    ? createParkedCurbField(city, { spotNear: (x, z, r) => index.near(x, z, r, spotTmp).length > 0, spotBlock, solidAt })
    : null;
  const curbLayer = curbField ? createCurbCarLayer() : null;
  if (curbLayer && game.collision && typeof game.collision.addLayer === 'function') game.collision.addLayer(curbLayer);
  // What the view draws: the lot cars and the curb cars in one set.
  let lotWant = Infinity, curbWant = Infinity;
  const carField = lotField ? {
    n: 0, capFar: Infinity, x: new Float32Array(LOT_CAR_CAP_MAX + CURB_MAX), z: new Float32Array(LOT_CAR_CAP_MAX + CURB_MAX), yaw: new Float32Array(LOT_CAR_CAP_MAX + CURB_MAX),
    y: new Float32Array(LOT_CAR_CAP_MAX + CURB_MAX), spec: new Uint8Array(LOT_CAR_CAP_MAX + CURB_MAX), color: new Uint32Array(LOT_CAR_CAP_MAX + CURB_MAX), dist: new Float32Array(LOT_CAR_CAP_MAX + CURB_MAX),
  } : null;
  function mergeCars() {
    let n = 0;
    const f = lotField, c = curbField;
    for (let i = 0; i < f.n; i++, n++) {
      carField.x[n] = f.x[i]; carField.z[n] = f.z[i]; carField.yaw[n] = f.yaw[i]; carField.y[n] = f.y[i];
      carField.spec[n] = f.spec[i]; carField.color[n] = f.color[i]; carField.dist[n] = f.dist[i];
    }
    for (let i = 0; c && i < c.n; i++, n++) {
      carField.x[n] = c.x[i]; carField.z[n] = c.z[i]; carField.yaw[n] = c.yaw[i]; carField.y[n] = c.y[i];
      carField.spec[n] = c.spec[i]; carField.color[n] = c.color[i]; carField.dist[n] = c.dist[i];
    }
    carField.n = n;
    // When a field is full to its cap (always on the Low tier), its next car
    // turns up wherever the cap ends, well inside the view: the view pulls
    // the shells' dissolve edge in to the farthest car kept (sync below).
    let far = Infinity;
    if (f.n >= lotWant && f.n > 0) {
      let m = 0;
      for (let i = 0; i < f.n; i++) if (f.dist[i] > m) m = f.dist[i];
      far = m;
    }
    // The curb cars' cap only when no lot car is drawn: one edge serves
    // both, and the curb cap ends much nearer than the lots'.
    if (c && f.n === 0 && c.n >= curbWant && c.n > 0) {
      let m = 0;
      for (let i = 0; i < c.n; i++) if (c.dist[i] > m) m = c.dist[i];
      if (m < far) far = m;
    }
    carField.capFar = far;
  }
  const lotView = lotField && game.scene ? createLotCarView(game, carField) : null;
  const lotCache = lotField ? lotDressCache(city) : null;
  // Lots a bay of was picked (lot -> game time of the first pick); see drain.
  const LOT_DRESS_WAIT_S = 1.5;
  const lotAsked = new Map();
  function lotDressDue(lot) {
    const t = lotAsked.get(lot);
    if (t === undefined) {
      lotAsked.set(lot, game.time);
      return false;
    }
    return game.time - t >= LOT_DRESS_WAIT_S;
  }
  let lotTimer = 0;
  let warmAt = 0; // the next lot car model the view builds ahead
  // With a later queue (game.js: one job a drawn frame) the real bodies are
  // built there, never inside a step: every model ahead, the start district's
  // first, then any (model, paint) a refresh asked for. Without one (node
  // tests) they are built between refreshes as before. A real body costs
  // 20 to 110 ms to build (PERF.md: the first lot cars, 80 to 130 ms).
  const queued = !!(lotView && typeof game.later === 'function');
  let warmBusy = false, jobSi = -1, jobColor = 0;
  const runWarm = () => {
    try {
      lotView.warm(jobSi, jobColor);
    } finally {
      warmBusy = false;
    }
  };
  if (queued) {
    const first = LOT_CAR_MIX[city.districtOf ? city.districtOf(game.player.x, game.player.z) : 'downtown'] || [];
    const order = [];
    for (const id of first) { const si = LOT_CAR_SPECS.indexOf(id); if (si >= 0 && order.indexOf(si) < 0) order.push(si); }
    for (let si = 0; si < LOT_CAR_SPECS.length; si++) if (order.indexOf(si) < 0) order.push(si);
    for (const si of order) game.later(() => lotView.warm(si));
    warmAt = LOT_CAR_SPECS.length;
  }
  const blockers = new Float32Array(6 * (48 + TAKEN_MAX));
  const nearEdges = [];
  // True when the curb spot s lies where its street has a parking lane. The
  // streets say so with parkL / parkR (the side the spot is on, left or
  // right of a -> b) once the map has them; until then every street that is
  // not an avenue, bridge or causeway has one, as the city generator
  // placed its curb spots. Start spots (the designed first view) always do.
  // A listed lot bay is fine unless its car would stand on a lot feature
  // (lots.js blockedBays).
  function laneOk(s) {
    if (s.start || s.bay) return true; // (bay: a marked bay of a landmark's own lot, world/miami.js LANDMARK_BAYS)
    if (s.lane) return s.lane === 1;
    if (s.lot) {
      s.lane = lotBayBlocked(s) ? 2 : 1;
      return s.lane === 1;
    }
    let best = null, bd = 1e9;
    // The island city has no edge index: every edge is looked at.
    const listed = typeof city.edgesNear === 'function';
    if (listed) city.edgesNear(s.x, s.z, 14, nearEdges);
    const nE = listed ? nearEdges.length : city.edges.length;
    for (let k = 0; k < nE; k++) {
      const e = city.edges[listed ? nearEdges[k] : k];
      const a = city.nodes[e.a];
      const { ux, uz } = edgeDir(e);
      const t = Math.max(0, Math.min(e.length, (s.x - a.x) * ux + (s.z - a.z) * uz));
      const d = Math.hypot(s.x - (a.x + ux * t), s.z - (a.z + uz * t));
      if (d < bd) { bd = d; best = e; }
    }
    let ok = true;
    if (best) {
      if (best.parkL !== undefined || best.parkR !== undefined) {
        const a = city.nodes[best.a];
        const { ux, uz } = edgeDir(best);
        // Right of a -> b is (-uz, ux).
        const right = (s.x - a.x) * -uz + (s.z - a.z) * ux > 0;
        ok = !!(right ? best.parkR : best.parkL);
      } else ok = !best.avenue && !best.bridge && !best.causeway;
    }
    s.lane = ok ? 1 : 2;
    return ok;
  }
  // The listed bay s: its lot (once) and whether its bay is a blocked one.
  function lotBayBlocked(s) {
    if (!lotField) return false;
    if (s.lotU < 0) hourWants(s, 12);
    const lot = s.lotRef;
    if (!lot) return false;
    const feats = lotCache.get(lot);
    const blocked = blockedBays(feats);
    let k = 0;
    for (let q = 0; q < feats.length; q++) {
      const f = feats[q];
      if (f.kind !== 'bay') continue;
      const nb = bayCount(f);
      const ca = Math.cos(f.heading), sa = Math.sin(f.heading);
      const half = (nb * 2.5) / 2;
      for (let b = 0; b < nb; b++, k++) {
        const o = -half + (b + 0.5) * 2.5;
        if (Math.abs(f.x + ca * o - s.x) < 0.3 && Math.abs(f.z + sa * o - s.z) < 0.3) return blocked[k] === 1;
      }
    }
    return false;
  }
  // A listed lot bay wants a car at this hour (by its lot's fill), a curb
  // spot always does.
  function hourWants(s, hour) {
    if (!s.lot) return true;
    if (s.lotU < 0) {
      s.lotRef = lotField ? lotField.lotAt(s.x, s.z) : null;
      s.lotU = spotHash(s.x, s.z) * bayScale(s.lotRef, s.x, s.z);
    }
    const fill = s.lotRef ? lotFill(s.lotRef, hour) : LOT_SPOT_FILL;
    return s.lotU < fill;
  }
  // The models spot s may hold (spotKinds, once per spot), with the half
  // length and width of the longest.
  function kindsOf(s) {
    if (s.kinds) return s.kinds;
    if (s.lot && s.lotU < 0) hourWants(s, 12);
    s.kinds = spotKinds(city, s, game.collision || null, s.lot ? s.lotRef : null);
    for (let k = 0; k < s.kinds.length; k++) {
      const sp = VEHICLE_SPECS[s.kinds[k]];
      if (sp.length / 2 > s.kHl) s.kHl = sp.length / 2;
      if (sp.width / 2 > s.kHw) s.kHw = sp.width / 2;
    }
    return s.kinds;
  }
  // An edge's unit direction (island edges carry no ux, uz).
  const DIR = { ux: 0, uz: 0 };
  function edgeDir(e) {
    if (e.ux !== undefined) { DIR.ux = e.ux; DIR.uz = e.uz; return DIR; }
    const a = city.nodes[e.a], b = city.nodes[e.b], l = e.length || 1;
    DIR.ux = (b.x - a.x) / l; DIR.uz = (b.z - a.z) / l;
    return DIR;
  }

  // Under the cap: the parked car farthest behind (outside the spawn
  // ring) makes way for a spot nearer the player. True when one went.
  // Seen now: in the picture with a clear line to it (core/viewcheck.js; a
  // line over collision cells not filled yet counts as clear, so as seen).
  const seeLine = (x0, z0, x1, z1) => {
    const col = game.collision;
    if (!col) return true;
    if (col.lineClearTry) return col.lineClearTry(x0, z0, x1, z1) !== 0;
    return col.lineClear ? col.lineClear(x0, z0, x1, z1) : true;
  };
  const seen = (x, z) => seenClear(game, x, z, seeLine, 3);

  function evictFar(px, pz, nearer, beyond = SPAWN_R) {
    let far = -1, fd = beyond;
    for (let i = 0; i < live.length; i++) {
      const s = live[i];
      const d = Math.hypot(s.x - px, s.z - pz);
      if (d > fd && d > nearer + 20 && !seen(s.x, s.z)) { fd = d; far = i; }
    }
    if (far < 0) return false;
    const s = live[far];
    if (s.vehicle && !s.vehicle.removed) game.removeVehicle(s.vehicle);
    s.vehicle = null;
    live[far] = live[live.length - 1];
    live.length--;
    stats.evicted++;
    return true;
  }

  // The live parked car farthest behind, past SPAWN_R + 5 m and more than
  // 20 m farther than the spot, untouched (full health, never hit, asleep)
  // and of a model the spot's district parks: moved to spot s. True when one
  // was.
  function relocate(s, px, pz, d, kinds) {
    let far = -1, fd = Math.max(SPAWN_R + 5, d + 20);
    for (let i = 0; i < live.length; i++) {
      const o = live[i], v = o.vehicle;
      if (!v || v.removed || !v.asleep || v.driver || v.wrecked || v.onFire || v.garageEntry) continue;
      if (v.health !== v.spec.health || v.propHits || v.lastHitBy || v.combatHit) continue;
      const dd = Math.hypot(o.x - px, o.z - pz);
      if (dd <= fd || kinds.indexOf(v.spec.id) < 0 || seen(o.x, o.z)) continue;
      fd = dd;
      far = i;
    }
    if (far < 0) return false;
    const old = live[far], v = old.vehicle;
    old.vehicle = null;
    live[far] = s;
    s.vehicle = v;
    v.x = v.px = s.x;
    v.z = v.pz = s.z;
    v.heading = v.pheading = s.heading;
    v.y = v.py = 0; v.vy = 0;
    v.vx = v.vz = 0; v.speed = 0; v.yawRate = 0;
    v.roll = v.pitch = v.proll = v.ppitch = 0; v.rollV = v.pitchV = 0;
    v.gPitch = v.gRoll = v.pgPitch = v.pgRoll = 0;
    v.grounded = false;
    v.wg.fill(0);
    v.wheelDy.fill(0);
    v.meshDirty = true;
    stats.relocated++;
    return true;
  }

  // Cars the player left behind (core/garage.js, kept by systems/session.js)
  // are parked exactly where they were left whenever the player is near.
  function scanGarage() {
    const list = game.garage;
    garageWait = false;
    if (!list) return;
    const px = game.player.x, pz = game.player.z;
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      const v = e.vehicle;
      if (v && !v.removed) {
        if (v.driver || v.wrecked) {
          // Taken by somebody else, or destroyed: no longer parked here.
          v.garageEntry = null;
          garageRemove(list, e);
        } else {
          e.x = v.x;
          e.z = v.z;
          e.heading = v.heading;
          if (v.spec && v.spec.health > 0) e.health = Math.max(0.05, Math.min(1, v.health / v.spec.health));
          if (v.parked && Math.hypot(v.x - px, v.z - pz) > DESPAWN_R && !seen(v.x, v.z)) {
            game.removeVehicle(v);
            e.vehicle = null;
          }
        }
        continue;
      }
      e.vehicle = null;
      const d = Math.hypot(e.x - px, e.z - pz);
      if (d < SPAWN_R && (first || (d > MIN_R && !seen(e.x, e.z))) && !carOnSpot(game, e.x, e.z, e.heading, SPOT_HL, SPOT_HW)) {
        // The player's own cars always come back (no live cap), but at
        // most a couple a step like everything else.
        if (!takeSpawn(game)) {
          garageWait = true;
          continue;
        }
        const c = createVehicle(e.spec, e.x, e.z, e.heading, game.rng);
        c.color = starterPaint(e.spec, e.color);
        c.health = Math.max(1, e.health * c.spec.health);
        c.parked = true;
        c.asleep = true;
        c.garageEntry = e;
        if (e.bought) c.bought = true;
        e.vehicle = c;
        game.addVehicle(c);
      }
    }
  }

  function nearGarage(x, z) {
    const list = game.garage;
    if (!list) return false;
    for (let i = 0; i < list.length; i++) {
      if (Math.abs(list[i].x - x) < 3.2 && Math.abs(list[i].z - z) < 3.2) return true;
    }
    return false;
  }

  // The cap of this tier (graphics.tierNow when the game has one).
  function readCap() {
    const g = game.graphics;
    let c = PARKED_CAP_DEFAULT;
    if (g && typeof g.tierNow === 'function') {
      const t = g.tierNow();
      c = t && t.name === 'Low' ? PARKED_CAP[0] : t && t.name === 'High' ? PARKED_CAP[2] : PARKED_CAP[1];
      if (lotView && t) lotView.nearMax = LOT_NEAR_TIER_MAX[t.name === 'Low' ? 0 : t.name === 'High' ? 2 : 1];
    }
    if (g && g.parkedLive > 0) c = g.parkedLive | 0;
    return c;
  }

  function scan() {
    const px = game.player.x, pz = game.player.z;
    stats.scans++;
    // The tier changes rarely: read it every eighth scan.
    if ((stats.scans & 7) === 1) cap = readCap();
    scanGarage();
    // The spots holding a car: driven off, shunted, or left far behind.
    for (let i = live.length - 1; i >= 0; i--) {
      const s = live[i];
      const v = s.vehicle;
      let drop = false;
      if (!v) drop = true;
      else if (v.removed) {
        s.vehicle = null;
        drop = true;
      } else if (v.driver || Math.hypot(v.x - s.x, v.z - s.z) > 1.5) {
        // Once somebody has driven or shunted it, it is no longer ours.
        v.parked = false;
        s.vehicle = null;
        s.used = true;
        drop = true;
      } else if (Math.hypot(s.x - px, s.z - pz) > DESPAWN_R && !seen(s.x, s.z)) {
        game.removeVehicle(v);
        s.vehicle = null;
        drop = true;
      }
      if (drop) {
        live[i] = live[live.length - 1];
        live.length--;
      }
    }
    // Over the live cap (the berthed craft came in, say) or over the parked
    // cap: the parked cars farthest behind go first.
    let trims = 4;
    while (trims-- > 0 && (!belowLiveCap(game, PARKED_RESERVE - 1) || live.length > cap) && evictFar(px, pz, 0, MIN_R));
    // The nearest empty spots in reach (start curb spots before all), so
    // the first view is full within a few steps and, under the cap, the
    // cars stand where the player looks.
    index.near(px, pz, SPAWN_R, nearIds);
    stats.looked += nearIds.length;
    const hour = game.clock ?? 12;
    nPick = 0;
    pHead = 0;
    for (let j = 0; j < nearIds.length; j++) {
      const i = nearIds[j];
      const s = spots[i];
      if (s.vehicle || s.used || s.lane === 2) continue;
      const dx = s.x - px, dz = s.z - pz;
      const d2 = dx * dx + dz * dz - (s.start ? 1e9 : 0);
      if (nPick === PICK_MAX && d2 >= pickD[nPick - 1]) continue;
      if (!hourWants(s, hour)) { stats.lotEmpty++; continue; }
      let at = nPick < PICK_MAX ? nPick++ : PICK_MAX - 1;
      while (at > 0 && (pickD[at - 1] > d2 || (pickD[at - 1] === d2 && pick[at - 1] > i))) {
        pick[at] = pick[at - 1]; pickD[at] = pickD[at - 1];
        at--;
      }
      pick[at] = i; pickD[at] = d2;
    }
  }

  // The start spot kept clear for the quiet first minute (core/quietstart.js):
  // no curb car, live or drawn, within the zone until its time is up.
  const zone = { x: 0, z: 0, r: 0, until: -1 };
  const inClear = (x, z) => zone.until > (game.time || 0) && (x - zone.x) * (x - zone.x) + (z - zone.z) * (z - zone.z) < zone.r * zone.r;
  function keepClear(x, z, r, seconds) {
    zone.x = x; zone.z = z; zone.r = r;
    zone.until = (game.time || 0) + seconds;
    let n = 0;
    for (let i = live.length - 1; i >= 0; i--) {
      const s = live[i];
      if (!inClear(s.x, s.z)) continue;
      if (s.vehicle && !s.vehicle.removed && !s.vehicle.driver) game.removeVehicle(s.vehicle);
      s.vehicle = null;
      live[i] = live[live.length - 1];
      live.length--;
      n++;
    }
    lotTimer = 0; // the drawn curb cars follow at the next step
    return n;
  }

  // No parked car, live or drawn, stands on a stunt ramp (the owner's 0.19.0
  // report: on Ocean Drive the jump event's ramp lies over the parking lane,
  // and an SUV parked in the lane stood inside the ramp, its roof through
  // the deck; a car going over met it). The ramps are the stunt system's
  // list as it is now (a mission's ramp comes and goes), else the city's.
  const SPOT_HL = 2.6, SPOT_HW = 1.0; // the longest curb car's footprint
  const rampList = () => (game.stunts && Array.isArray(game.stunts.spots) ? game.stunts.spots : city.rampSpots) || null;
  // On a ramp or in its landing run (world/stunts.js RAMP_RUN).
  const onRamp = (x, z, yaw) => rampUnder(rampList(), x, z, yaw, SPOT_HL, SPOT_HW, RAMP_PARK_GAP, RAMP_RUN) !== null;
  // A live car of ours standing on a ramp that has appeared goes.
  function clearRamps() {
    const ramps = rampList();
    if (!ramps || !ramps.length) return;
    for (let i = live.length - 1; i >= 0; i--) {
      const s = live[i], v = s.vehicle;
      if (!v || v.removed || v.driver || !v.parked) continue;
      if (!rampUnder(ramps, v.x, v.z, v.heading, v.spec.length / 2, v.spec.width / 2, RAMP_PARK_GAP, RAMP_RUN)) continue;
      game.removeVehicle(v);
      s.vehicle = null;
      live[i] = live[live.length - 1];
      live.length--;
      stats.offRamp++;
    }
  }

  // One car a step from the picked spots (and only through the shared
  // spawn gate); a spot no longer in reach is skipped (a later scan picks
  // it again when the player is back).
  function drain() {
    const px = game.player.x, pz = game.player.z;
    let made = 0;
    while (pHead < nPick && made < 1) {
      const i = pick[pHead];
      const s = spots[i];
      const d = Math.hypot(s.x - px, s.z - pz);
      // Never in plain sight once play is on (core/viewcheck.js), and never
      // on top of any vehicle (core/spawnclear.js).
      const ok = !s.vehicle && !s.used && d < SPAWN_R && (first || (d > MIN_R && !seen(s.x, s.z))) && !nearGarage(s.x, s.z) && !inClear(s.x, s.z) && !onRamp(s.x, s.z, s.heading) &&
        !carOnSpot(game, s.x, s.z, s.heading, SPOT_HL, SPOT_HW);
      // A listed lot bay waits LOT_DRESS_WAIT_S from the first time it is
      // picked, so the tiles can dress its lot first (its blocked-bay test
      // would dress the lot in this step); a later scan picks it again. The
      // wait is game time, not "until a tile has dressed it": tiles are
      // built in draws, as fast as the machine allows, and on identical
      // inputs a car appeared a step apart (0.58 getaway chase). The start
      // fill does not wait: a lot no tile has dressed yet is dressed then.
      if (ok && s.lot && !s.lane && s.lotRef && tilesDress && !first && !lotDressDue(s.lotRef)) {
        pHead++;
        continue;
      }
      if (ok && !laneOk(s)) {
        // No parking lane on that street (or the bay is on a lot feature): never a car there.
        s.used = true;
        stats.noLane++;
        pHead++;
        continue;
      }
      if (!ok) {
        pHead++;
        continue;
      }
      // The models that fit the spot's room (R6); none: never a car there.
      const kinds = kindsOf(s);
      if (!kinds.length) {
        s.used = true;
        stats.noRoom++;
        pHead++;
        continue;
      }
      // A car of ours far behind, as new, moves here: no new vehicle, no
      // new mesh (the record and its mesh are reused).
      if (relocate(s, px, pz, d, kinds)) {
        pHead++;
        made++;
        continue;
      }
      if (live.length >= cap && !evictFar(px, pz, d)) {
        stats.capped++;
        pHead = nPick;
        break;
      }
      if (!belowLiveCap(game, PARKED_RESERVE) && !evictFar(px, pz, d)) {
        stats.deferred++;
        return;
      }
      if (!takeSpawn(game)) {
        stats.deferred++;
        return;
      }
      pHead++;
      const v = createVehicle(game.rng.pick(kinds), s.x, s.z, s.heading, game.rng);
      v.parked = true;
      v.asleep = true;
      v.streetCar = true; // a premium model stays shut until it is owned (core/carlock.js)
      s.vehicle = v;
      live.push(s);
      game.addVehicle(v);
      stats.spawned++;
      made++;
    }
    if (first && pHead >= nPick) first = false;
  }

  // The lot cars: a few lots loaded a step, the field refreshed a few
  // times a second from the camera and the clock. The cap counts every
  // static parked car in view, the curb cars (real vehicles) first.
  function updateLotCars(dt) {
    if (!lotField) return;
    lotTimer -= dt;
    if (lotTimer > 0) {
      // Between refreshes: a few lots loaded, and at most one real body
      // built (the one a refresh asked for, else the next model ahead),
      // never in the step that refreshes (each costs a step a few ms).
      // (A lot the tiles have not dressed waits for them up to 1.5 s.)
      lotField.step(undefined, false, tilesDress ? Math.min(255, Math.ceil(1.5 / Math.max(dt, 1e-3))) : 0);
      if (curbField) curbField.step();
      if (lotView && lotTimer < 0.2 && lotTimer > 0.05) {
        if (queued) {
          // One paint at a time, through the queue.
          if (lotView.wantSi >= 0 && !warmBusy) {
            warmBusy = true;
            jobSi = lotView.wantSi;
            jobColor = lotView.wantColor;
            game.later(runWarm);
          }
          lotView.wantSi = -1;
        } else if (lotView.wantSi >= 0) {
          lotView.warm(lotView.wantSi, lotView.wantColor);
          lotView.wantSi = -1;
        } else if (warmAt < LOT_CAR_SPECS.length && stats.scans > 2 && (stats.scans & 1) === 0) lotView.warm(warmAt++);
      }
      return;
    }
    lotTimer = 0.25;
    const cam = game.camera;
    let cx = game.player.x, cz = game.player.z, fx = 1, fz = 0;
    if (cam && cam.matrixWorld) {
      const e = cam.matrixWorld.elements;
      cx = cam.position.x; cz = cam.position.z;
      fx = -e[8]; fz = -e[10];
      const l = Math.hypot(fx, fz) || 1;
      fx /= l; fz /= l;
    }
    const tier = game.graphics && game.graphics.parkedCars;
    const lotCap = Math.min(LOT_CAR_CAP_MAX, tier > 0 ? tier : LOT_CAR_CAP);
    const curbCap = Math.min(CURB_MAX, cap <= PARKED_CAP[0] ? CURB_CAP[0] : cap >= PARKED_CAP[2] ? CURB_CAP[2] : CURB_CAP[1]);
    let curb = 0;
    for (let i = 0; i < live.length; i++) {
      const v = live[i].vehicle;
      if (!v) continue;
      const dx = v.x - cx, dz = v.z - cz, d = Math.hypot(dx, dz);
      if (d < 150 && (d < 14 || dx * fx + dz * fz > 0.54 * d)) curb++;
    }
    // Real vehicles standing near (not ones of the lot's own listed bays,
    // which the field never fills): their bays stay empty.
    let nb = 0;
    if (zone.until > (game.time || 0)) {
      // The clear zone as one square blocker: the drawn curb cars keep out too.
      blockers[0] = zone.x; blockers[1] = zone.z; blockers[2] = 1; blockers[3] = 0; blockers[4] = zone.r; blockers[5] = zone.r;
      nb = 1;
    }
    // The stunt ramps near: no drawn curb car on one or in its landing run (and no live one).
    clearRamps();
    const ramps = rampList();
    for (let i = 0; ramps && i < ramps.length && nb < 16; i++) {
      const r = ramps[i];
      if (r.water || Math.abs(r.x - cx) > 190 + RAMP_RUN || Math.abs(r.z - cz) > 190 + RAMP_RUN) continue;
      const o = nb++ * 6;
      blockers[o] = r.x; blockers[o + 1] = r.z;
      blockers[o + 2] = r.ax; blockers[o + 3] = r.az;
      blockers[o + 4] = r.half + RAMP_RUN; blockers[o + 5] = r.width / 2;
    }
    const vs = game.vehicles;
    for (let i = 0; vs && i < vs.length && nb < 48; i++) {
      const v = vs[i];
      // A driver braking against a solid parked car can dip below 2 m/s.
      // Contact must not vacate the bay or remove its curb collider.
      if (!v || v.removed || !v.spec || v.driver || v.ai || v === game.player.vehicle) continue;
      if (Math.abs(v.x - cx) > 170 || Math.abs(v.z - cz) > 170 || Math.abs(v.speed || 0) > 2) continue;
      const o = nb++ * 6;
      blockers[o] = v.x; blockers[o + 1] = v.z;
      blockers[o + 2] = Math.cos(v.heading); blockers[o + 3] = Math.sin(v.heading);
      blockers[o + 4] = (v.spec.length || 4.5) / 2; blockers[o + 5] = (v.spec.width || 1.8) / 2;
    }
    // The places of the static cars a hit made real stay empty (their real cars drive or lie elsewhere).
    releaseTaken(game.player.x, game.player.z);
    for (let i = 0; i < nTaken; i++) {
      // A lot whose shapes were made again (the lot layer lets far lots go, a new
      // layer after a reset) has its bay box back: no wall where no car is drawn.
      if (takenShape[i] && col) {
        const hit = col.resolveCircle(takenX[i], takenZ[i], 0.3, 0).brk;
        if (hit && hit !== takenShape[i] && hit.kind === 0 && hit.brk.car) {
          takenShape[i] = hit;
          takenH[i] = hit.h;
          hit.h = 0;
        }
      }
      const o = nb++ * 6;
      blockers[o] = takenX[i]; blockers[o + 1] = takenZ[i];
      blockers[o + 2] = takenC[i]; blockers[o + 3] = takenS[i];
      blockers[o + 4] = 0.1; blockers[o + 5] = 0.1;
    }
    lotWant = Math.max(8, lotCap - curb);
    // Every filled bay near the player is drawn, cap or not (they all collide).
    lotField.update(cx, cz, fx, fz, game.clock ?? 12, lotWant, blockers, nb, game.player.x, game.player.z);
    if (curbField) {
      curbWant = curbCap;
      curbField.update(cx, cz, fx, fz, game.player.x, game.player.z, curbCap, blockers, nb);
      curbLayer.set(curbField.col, curbField.nCol, curbField.colHl);
    }
    if (carField) mergeCars();
    if (lotView) lotView.sync();
  }

  // ---- A drawn car that is hit becomes a real one ----
  // The owner, 2026-12-25: "you hit a car that's locked and unavailable,
  // they're invincible and your car gets destroyed no matter how hard you
  // hit them". The cars drawn in the lot bays and the parking lanes had no
  // vehicle behind them: their shapes were walls. Now a vehicle that meets
  // one above CAR_SHOVE_V (collision.js breakShape) gets a real car of the
  // same model, paint and place, at rest and unlocked like any parked car;
  // the drawn one and its shapes go, and the same step's collideVehicles
  // throws the real one. It is taken away again far behind, out of sight.
  const takenX = new Float32Array(TAKEN_MAX), takenZ = new Float32Array(TAKEN_MAX);
  const takenC = new Float32Array(TAKEN_MAX), takenS = new Float32Array(TAKEN_MAX), takenH = new Float32Array(TAKEN_MAX);
  const takenShape = new Array(TAKEN_MAX).fill(null);
  let nTaken = 0;
  const shoved = [];
  function releaseTaken(px, pz) {
    for (let i = nTaken - 1; i >= 0; i--) {
      const dx = takenX[i] - px, dz = takenZ[i] - pz;
      if (dx * dx + dz * dz < TAKEN_FAR * TAKEN_FAR) continue;
      // A lot bay's box stands again (the curb field hands its cars their shapes itself).
      const sh = takenShape[i];
      if (sh && sh.h === 0) sh.h = takenH[i];
      const l = --nTaken;
      takenX[i] = takenX[l]; takenZ[i] = takenZ[l]; takenC[i] = takenC[l]; takenS[i] = takenS[l]; takenH[i] = takenH[l];
      takenShape[i] = takenShape[l];
      takenShape[l] = null;
    }
  }
  // The field's car nearest (x, z) within 1 m: its index, or -1.
  function fieldCarAt(f, x, z) {
    let best = -1, bd = 1;
    for (let i = 0; i < f.n; i++) {
      const dx = f.x[i] - x, dz = f.z[i] - z, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  function shoveStatic(shape, vx, vz, by) {
    if (!by || by.removed || !game.addVehicle) return false;
    let f = null, at = -1, x, z, ci = -1;
    if (shape.kind === 0 && lotField) {
      x = (shape.x0 + shape.x1) / 2;
      z = (shape.z0 + shape.z1) / 2;
      f = lotField;
      at = fieldCarAt(f, x, z);
    } else if (shape.kind === 1 && curbLayer && curbField) {
      const k = curbLayer.shapes.indexOf(shape);
      if (k < 0 || k >= curbLayer.count) return false;
      ci = (k / 3) | 0;
      x = curbField.col[ci * 3];
      z = curbField.col[ci * 3 + 1];
      f = curbField;
      at = fieldCarAt(f, x, z);
    }
    if (at < 0) return false;
    const px = game.player.x, pz = game.player.z;
    if (nTaken >= TAKEN_MAX) releaseTaken(px, pz);
    if (nTaken >= TAKEN_MAX) return false;
    if (!belowLiveCap(game, 0) && !evictFar(px, pz, 0)) return false;
    const yaw = f.yaw[at];
    const v = createVehicle(LOT_CAR_SPECS[f.spec[at]], f.x[at], f.z[at], yaw, null);
    v.color = f.color[at];
    if (f.y[at] > 0) v.y = f.y[at];
    v.parked = true;
    v.shoved = true;
    game.addVehicle(v);
    shoved.push(v);
    takenX[nTaken] = f.x[at]; takenZ[nTaken] = f.z[at];
    takenC[nTaken] = Math.cos(yaw); takenS[nTaken] = Math.sin(yaw);
    if (ci >= 0) {
      for (let h = 0; h < 3; h++) curbLayer.shapes[ci * 3 + h].off = true;
      takenShape[nTaken] = null;
      takenH[nTaken] = 0;
    } else {
      // Height 0: nothing meets it, and the lot layer's hour switch (shape.off) leaves it so.
      takenShape[nTaken] = shape;
      takenH[nTaken] = shape.h;
      shape.h = 0;
    }
    nTaken++;
    stats.shoved = (stats.shoved || 0) + 1;
    lotTimer = 0; // the drawn car goes in this step's refresh
    return true;
  }
  if (game.collision && typeof game.collision.setCarBreak === 'function' && lotField) game.collision.setCarBreak(shoveStatic);
  // The real cars made by a hit: gone far behind and out of sight (a driver's car is theirs).
  function sweepShoved(px, pz) {
    for (let i = shoved.length - 1; i >= 0; i--) {
      const v = shoved[i];
      let drop = v.removed || !!v.driver || v === game.player.vehicle || !!v.garageEntry;
      if (!drop && Math.hypot(v.x - px, v.z - pz) > DESPAWN_R && !seen(v.x, v.z)) {
        game.removeVehicle(v);
        drop = true;
      }
      if (drop) {
        shoved[i] = shoved[shoved.length - 1];
        shoved.length--;
      }
    }
  }

  return {
    name: 'parked',
    spots,
    stats,
    lotField,
    curbField,
    carField,
    // The models of carField.spec (the lot car spec indices), for tools.
    carSpecs: LOT_CAR_SPECS,
    curbLayer,
    lotView,
    // The models of the drawn cars round (x, z), and the picture's cars put on
    // them before anything is shown (main.js, behind the loading screen).
    modelsAt(x, z) {
      const mix = LOT_CAR_MIX[game.city.districtOf ? game.city.districtOf(x, z) : 'downtown'] || LOT_CAR_MIX.midtown;
      return lotView ? [...new Set(mix)].map((id) => VEHICLE_SPECS[id]) : [];
    },
    showOwnModels() {
      if (!lotView) return;
      lotView.release();
      lotView.sync();
    },
    keepClear,
    get cap() {
      return cap;
    },
    // Live parked cars of ours (curb spots and listed lot bays).
    get live() {
      return live.length;
    },
    // Indices of the spots within r of (x, z), ascending (grid index).
    spotsNear(x, z, r, out = []) {
      return index.near(x, z, r, out);
    },
    get pending() {
      return nPick - pHead;
    },
    fixedUpdate(dt) {
      beginSpawnStep(game, SPAWNER.parked);
      // The lot bay cars that collide are the ones drawn at this hour.
      if (game.collision && game.collision.setLotHour) game.collision.setLotHour(game.clock ?? 12);
      timer -= dt;
      if (timer <= 0) {
        timer = 0.5;
        scan();
        if (shoved.length) sweepShoved(game.player.x, game.player.z);
      } else if (garageWait) scanGarage();
      drain();
      updateLotCars(dt);
      if (first) {
        firstLeft -= dt;
        if (firstLeft <= 0) first = false;
      }
    },
  };
}
