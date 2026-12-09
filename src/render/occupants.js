// Drivers, passengers and riders in the traffic (visual QA: "traffic
// drivers, a rider on motorbikes" were missing; the street looked driven by
// ghosts). A small pool of seated figures is handed to the occupied cars
// and bikes nearest the camera: a car someone other than the player sits
// in (core/carjack.js isOccupied: traffic, police, crew, staged drivers,
// occupied parked cars). Each figure rides on its car's rig like the
// player's own seated driver (render/seatdriver.js: the same seat point,
// the same hands on the wheel, the same helmet and saddle pose on a
// motorcycle, leaning with the bike), so it rolls and pitches with the body.
//
// Cheap on purpose: at most POOL figures (fewer on Low), only within RANGE m
// of the camera, one draw call each (a helmet one more on a bike). Inside a
// car the coarse body is drawn past CAR_LOD_M, and always on Low. A fleet
// car drawn as its one-draw L1 body (no see-through glass) gets nobody
// unless it is open. Looks are
// a fixed set of the people looks (render/personmesh.js), dressed in place
// (dressPerson) when a figure moves to another car; bodies not built yet are
// built one every few frames, never on demand. A figure leaves its car when
// the car is wrecked, gone, out of range or its door opens (a carjack: the
// driver the carjack system drags out takes over), and when the driver is
// out (the car is no longer occupied). Nothing is allocated per frame after
// a car is first seen (one small seed per car, in a WeakMap).
import * as THREE from 'three';
import { createPersonMesh, updatePersonMesh, dressPerson, lookReady, personGeometry, PERSON_PALETTES } from './personmesh.js';
import { seatFor, seatKnown, bikeSeat, addHelmet, helmetMaterial, poseAtWheel, posePassenger, poseOnBike } from './seatdriver.js';
import { isOccupied, occupantTeam } from '../core/carjack.js';
import { tierName } from '../core/tiers.js';
import { styleFor } from './carbody.js';

// Per tier: figures in the pool, the range (m) they are handed out in, and
// whether a car may carry a passenger.
export const OCCUPANTS = Object.freeze({
  Low: Object.freeze({ pool: 3, range: 20, passengers: false }),
  Normal: Object.freeze({ pool: 6, range: 30, passengers: true }),
  High: Object.freeze({ pool: 8, range: 35, passengers: true }),
});
export const POOL_MAX = 8;
export const CAR_LOD_M = 14; // inside a car past this the coarse body is enough
export const PASSENGER_SHARE = 0.3; // of the cars (not bikes or buses) carry one
const PASSENGER_BIAS = 15; // m: a passenger ranks behind a driver this much farther away
const WARM_EVERY = 8; // frames between two bodies built ahead

// The looks: officers in police cars, the rival crew in theirs, and a
// spread of the people looks for everybody else.
const POLICE_LOOKS = [
  { shirt: 0x26406b, trousers: 0x1c2433, skin: 0xd9a87e, hair: 0x1a120c },
  { shirt: 0x26406b, trousers: 0x1c2433, skin: 0x7a4b30, hair: 0x0f0c0a },
];
const CREW_LOOKS = [
  { shirt: 0x6e1f4f, trousers: 0x1c1a2c, skin: 0xc68e62, hair: 0xd4a93a },
  { shirt: 0x7a2a5e, trousers: 0x202036, skin: 0x8d5a3b, hair: 0x1b1410 },
];
const CIV_N = 16;
export const CIV_LOOKS = [];
for (let i = 0; i < CIV_N; i++) CIV_LOOKS.push(PERSON_PALETTES[Math.floor((i * PERSON_PALETTES.length) / CIV_N + 3) % PERSON_PALETTES.length]);
const ALL_LOOKS = CIV_LOOKS.concat(POLICE_LOOKS, CREW_LOOKS);

/** Can a figure sit in `v` now? (pure: reads the craft's fields only) */
export function wantsOccupant(v) {
  if (!v || v.kind !== 'car' || v.removed || v.wrecked || v.doorOpen > 0 || !isOccupied(v)) return false;
  const ud = v.mesh && v.mesh.userData;
  if (!ud || !ud.rig || ud.lodFar || v.mesh.visible === false) return false;
  // A fleet car's one-draw L1 body has no see-through glass: only an open top shows somebody in it.
  return !(ud.fleet && ud.nearLevel !== 0 && !openTop(v.spec));
}
const OPEN = new Map();
function openTop(spec) {
  let o = OPEN.get(spec.id);
  if (o === undefined) {
    o = !!styleFor(spec).open;
    OPEN.set(spec.id, o);
  }
  return o;
}

// A stable number 0..1 per car, from the order cars are first seen (no random source).
const SEEDS = new WeakMap();
let seen = 0;
export function seedOf(v) {
  let s = SEEDS.get(v);
  if (s === undefined) {
    seen++;
    s = (seen * 0.61803398875) % 1;
    SEEDS.set(v, s);
  }
  return s;
}

/** Does this car carry a passenger (stable per car)? */
export function hasPassenger(v, seed) {
  const b = v.spec && v.spec.body;
  if (b === 'bike' || b === 'bus' || b === 'tank') return false;
  return ((seed * 7.31) % 1) < PASSENGER_SHARE;
}

// The look list and index for a seat (pure).
function looksFor(v) {
  const team = occupantTeam(v);
  return team === 'police' ? POLICE_LOOKS : team === 'crew' ? CREW_LOOKS : CIV_LOOKS;
}

/**
 * Pick the nearest seats to fill: writes up to `n` (car, role) pairs into
 * outV / outR (role 0 driver, 1 passenger), nearest first; returns the count.
 * Pure apart from seedOf; allocates nothing.
 */
export function pickSeats(vehicles, cx, cz, range, n, passengers, outV, outR, outD) {
  let k = 0;
  const r2 = range * range;
  for (let i = 0; i < vehicles.length; i++) {
    const v = vehicles[i];
    if (!wantsOccupant(v)) continue;
    const dx = v.x - cx, dz = v.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 > r2) continue;
    const d = Math.sqrt(d2);
    k = insert(outV, outR, outD, k, n, v, 0, d);
    if (passengers && hasPassenger(v, seedOf(v))) k = insert(outV, outR, outD, k, n, v, 1, d + PASSENGER_BIAS);
  }
  return k;
}
function insert(outV, outR, outD, k, n, v, role, d) {
  if (k >= n && d >= outD[k - 1]) return k;
  let j = k < n ? k : n - 1;
  while (j > 0 && outD[j - 1] > d) {
    outV[j] = outV[j - 1];
    outR[j] = outR[j - 1];
    outD[j] = outD[j - 1];
    j--;
  }
  outV[j] = v;
  outR[j] = role;
  outD[j] = d;
  return k < n ? k + 1 : n;
}

export function createOccupants(game) {
  const slots = [];
  const candV = new Array(POOL_MAX).fill(null);
  const candR = new Int8Array(POOL_MAX);
  const candD = new Float64Array(POOL_MAX);
  const taken = new Uint8Array(POOL_MAX);
  const SEAT = { x: 0, y: 0, z: 0 };
  let frame = 0, warm = 0;
  const stats = { shown: 0, drivers: 0, passengers: 0, riders: 0, dressed: 0 };

  function makeSlot(i) {
    const holder = new THREE.Group();
    holder.name = 'occupant';
    holder.visible = false;
    const look = CIV_LOOKS[(i * 5) % CIV_LOOKS.length];
    const mesh = createPersonMesh(look);
    holder.add(mesh);
    const P = mesh.userData.person;
    P.anim.sit = 1;
    addHelmet(mesh, i);
    return {
      holder, mesh, P, car: null, rig: null, role: 0, bike: false,
      w: { x: 0, z: 0, px: 0, pz: 0, y: 0, heading: 0, pheading: 0, act: 'sit', life: 'ok', moving: false, speed: 0, stride: 0 },
    };
  }

  function release(s) {
    if (s.rig) s.rig.remove(s.holder);
    s.rig = null;
    s.car = null;
    s.holder.visible = false;
  }

  // A ready look for this seat: the car's own pick, else the next one built.
  function lookFor(v, role) {
    const list = looksFor(v);
    const seed = seedOf(v);
    const start = Math.floor(((seed * 13.7 + role * 0.37) % 1) * list.length);
    for (let i = 0; i < list.length; i++) {
      const L = list[(start + i) % list.length];
      if (lookReady(L)) return L;
    }
    return null;
  }

  function attach(s, v, role) {
    const bike = v.spec && v.spec.body === 'bike';
    const look = lookFor(v, role);
    if (look && s.P.palette !== look) {
      // Dressed at the origin, off any car (the bind matrices are taken in place).
      s.holder.position.set(0, 0, 0);
      s.holder.updateMatrixWorld(true);
      if (dressPerson(s.mesh, look)) stats.dressed++;
    }
    const p = bike ? bikeSeat(v.spec, SEAT) : seatFor(v);
    s.holder.position.set(p.x, p.y, role === 1 ? -p.z : p.z);
    s.rig = v.mesh.userData.rig;
    s.rig.add(s.holder);
    s.car = v;
    s.role = role;
    s.bike = bike;
    s.P.helmet.visible = bike;
    if (bike) s.P.helmet.material = helmetMaterial(Math.floor(seedOf(v) * 97));
    // The coarse body inside a car past CAR_LOD_M (and always on Low); a rider is all on show.
    s.P.lod.levels[1].distance = cheap ? 0 : bike ? 40 : CAR_LOD_M;
  }

  let cheap = false;

  // Build one body of the look list ahead (both levels of one look a call).
  function warmOne() {
    for (let i = 0; i < ALL_LOOKS.length; i++) {
      const L = ALL_LOOKS[(warm + i) % ALL_LOOKS.length];
      if (!lookReady(L)) {
        personGeometry(L, 0);
        personGeometry(L, 1);
        warm = (warm + i + 1) % ALL_LOOKS.length;
        return true;
      }
    }
    return false;
  }

  return {
    slots,
    stats,
    /** Hand out and pose the figures for this drawn frame. `cam` the camera (its world position). */
    update(cam) {
      const scene = game.scene;
      if (!scene) return;
      // The tier the graphics draw at now (it sheds to Low on a slow phone), else the setting's.
      const gt = game.cityMesh && game.cityMesh.userData ? game.cityMesh.userData.tier : undefined;
      const q = Number.isFinite(game.quality) ? game.quality : 1;
      const row = gt === 0 ? OCCUPANTS.Low : gt === 2 ? OCCUPANTS.High : gt === 1 ? OCCUPANTS.Normal : OCCUPANTS[tierName(q)];
      cheap = row === OCCUPANTS.Low;
      while (slots.length < row.pool) slots.push(makeSlot(slots.length));
      frame++;
      if (frame % WARM_EVERY === 0) warmOne();
      const cx = cam ? cam.position.x : game.player.x, cz = cam ? cam.position.z : game.player.z;
      const n = pickSeats(game.vehicles, cx, cz, row.range, row.pool, row.passengers, candV, candR, candD);
      for (let i = 0; i < n; i++) taken[i] = 0;
      // Keep the figures whose seat is still wanted; free the others.
      for (let j = 0; j < slots.length; j++) {
        const s = slots[j];
        if (!s.car) continue;
        let keep = false;
        if (j < row.pool && s.rig === (s.car.mesh && s.car.mesh.userData.rig)) {
          for (let i = 0; i < n; i++) {
            if (!taken[i] && candV[i] === s.car && candR[i] === s.role) { taken[i] = 1; keep = true; break; }
          }
        }
        if (!keep) release(s);
      }
      // New seats to the free figures, nearest first; one cabin measured a frame at most.
      let measured = false;
      for (let i = 0; i < n; i++) {
        if (taken[i]) continue;
        const v = candV[i];
        const bike = v.spec && v.spec.body === 'bike';
        if (!bike && !seatKnown(v)) {
          if (measured) continue;
          measured = true;
        }
        let s = null;
        for (let j = 0; j < row.pool; j++) if (!slots[j].car) { s = slots[j]; break; }
        if (!s) break;
        attach(s, v, candR[i]);
        taken[i] = 1;
      }
      // Pose.
      stats.shown = stats.drivers = stats.passengers = stats.riders = 0;
      for (let j = 0; j < slots.length; j++) {
        const s = slots[j];
        if (!s.car) continue;
        const v = s.car;
        s.holder.visible = true;
        stats.shown++;
        updatePersonMesh(s.mesh, s.w, 1);
        const steer = Math.max(-1, Math.min(1, v.steer || 0));
        const P = s.P;
        if (s.bike) {
          stats.riders++;
          poseOnBike(P, v.spec, steer);
        } else if (s.role === 0) {
          stats.drivers++;
          poseAtWheel(P, steer);
          P.head.rotation.y = P.head.rotation.y * 0.5 - steer * 0.25;
        } else {
          stats.passengers++;
          posePassenger(P);
        }
      }
    },
    /** Free every figure (a map change). */
    clear() {
      for (let j = 0; j < slots.length; j++) if (slots[j].car) release(slots[j]);
    },
  };
}
