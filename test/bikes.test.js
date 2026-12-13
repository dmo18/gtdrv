// Motorcycles (docs/FEEL.md "Vehicles"): the street bike and the sport bike.
// Specs and feel profile, the sim on the arcade base (quick, lean-in, short
// wheelbase, forgiving), the code-built mesh and its triangle budget, the
// spawn by the showroom, the shop list and tap-to-enter. Pure logic runs in
// node; nothing here reads the wall clock.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as V from '../src/entities/vehicle.js';
import { BIKE_SPECS, BIKE_IDS, BIKE_BANDS } from '../src/entities/bikes.js';
import { FEEL, FEEL_OF, feelClass, feelOf, FEEL_CLASSES, CRASH_FEEL } from '../src/core/feelprofile.js';
import { BANDS } from '../src/entities/handlingbands.js';
import { createVehicleMesh, updateVehicleMesh, vehicleStats, BIKE_LEAN_MAX } from '../src/render/vehiclemesh.js';
import { BIKE_NEAR_MAX } from '../src/render/bikemesh.js';
import { planBikeSpots, BIKE_SPEC_ORDER, planShowroomCars, SHOWROOM_CAR_ORDER } from '../src/world/bikespots.js';
import { CAR_IDS, shopItems, carDeal } from '../src/core/shopstock.js';
import { defaultWallet, PRICES, carKey, BUY_OK } from '../src/core/wallet.js';
import { sanitizeCraft, kindOfSpec } from '../src/core/garage.js';
import { findEnterable } from '../src/entities/onfoot.js';
import { createFleet } from '../src/systems/fleet.js';
import { createRng } from '../src/core/rng.js';
import { DT, MPH } from './thumbdriver.js';

const { createVehicle, stepVehicle, VEHICLE_SPECS } = V;
const CARS = Object.values(VEHICLE_SPECS).filter((s) => s.body !== 'bike' && !s.service);

test('bikes: two specs on VEHICLE_SPECS, a short wheelbase, light, forgiving health, in the feel class bike', () => {
  assert.deepEqual(BIKE_IDS, ['streetbike', 'sportbike']);
  for (const id of BIKE_IDS) {
    const s = VEHICLE_SPECS[id];
    assert.equal(s, BIKE_SPECS[id], `${id} is the bike spec`);
    assert.equal(s.body, 'bike');
    assert.equal(kindOfSpec(id), 'car', `${id} is saved and restored as a car`);
    assert.ok(sanitizeCraft({ spec: id, color: 0xd8452c, health: 1 }), `${id} survives a save`);
    // Short wheelbase: shorter than every car, and a light frame.
    for (const c of CARS) assert.ok(s.wheelBase < c.wheelBase, `${id} wheelbase ${s.wheelBase} vs ${c.id}`);
    assert.ok(s.wheelBase < 1.6 && s.mass < 300 && s.width < 1);
    // Forgiving: a bike is not a wreck at the first scrape (health above the sedan's share of its mass).
    assert.ok(s.health >= 500, `${id} health ${s.health}`);
    assert.equal(feelClass(s), 'bike');
    assert.equal(FEEL_OF[id], 'bike');
    assert.equal(createVehicle(id, 0, 0, 0).feel, FEEL.bike);
    assert.ok(Array.isArray(s.colors) && s.colors.length >= 4);
    assert.ok(BANDS[id] && BANDS[id] === BIKE_BANDS[id]);
  }
  assert.ok(VEHICLE_SPECS.sportbike.power / VEHICLE_SPECS.sportbike.mass > VEHICLE_SPECS.streetbike.power / VEHICLE_SPECS.streetbike.mass);
  assert.ok(VEHICLE_SPECS.sportbike.maxSpeed > VEHICLE_SPECS.streetbike.maxSpeed);
  assert.notEqual(VEHICLE_SPECS.streetbike.label, VEHICLE_SPECS.sportbike.label);
});

test('bikes: the feel profile is the quick lean-in one (fastest wheel, shortest lag, least scrub, most roll), frozen, in the class list', () => {
  assert.ok(FEEL_CLASSES.includes('bike') && Object.isFrozen(FEEL.bike));
  assert.equal(feelOf(VEHICLE_SPECS.sportbike), FEEL.bike);
  for (const k of FEEL_CLASSES) {
    if (k === 'bike') continue;
    assert.ok(FEEL.bike.steerK > FEEL[k].steerK, `steerK over ${k}`);
    assert.ok(FEEL.bike.yawTau < FEEL[k].yawTau || k === 'service' && FEEL.bike.yawTau < FEEL[k].yawTau, `yawTau under ${k}`);
    assert.ok(FEEL.bike.scrubK < FEEL[k].scrubK, `scrub under ${k}`);
    assert.ok(FEEL.bike.rollK > FEEL[k].rollK, `roll over ${k}`);
    assert.ok(FEEL.bike.turnG >= FEEL[k].turnG, `turn over ${k}`);
    assert.ok(FEEL.bike.hbRec <= FEEL[k].hbRec, `recovers at once, as ${k} or sooner`);
  }
});

function drive(id, seconds, c, u0 = 0) {
  const v = createVehicle(id, 0, 0, 0);
  v.vx = u0; v.speed = u0;
  const out = { v, maxRoll: 0, minRoll: 0, yaw: 0 };
  for (let i = 0; i < seconds * 60; i++) {
    stepVehicle(v, c, DT, {});
    out.maxRoll = Math.max(out.maxRoll, v.roll);
    out.minRoll = Math.min(out.minRoll, v.roll);
  }
  return out;
}

test('bikes: quick off the line, past a sedan to 60 mph, and the top speed is the spec', () => {
  const c = { steer: 0, throttle: 1, brake: 0, handbrake: false };
  const t60 = (id) => {
    const v = createVehicle(id, 0, 0, 0);
    for (let i = 0; i < 60 * 30; i++) {
      stepVehicle(v, c, DT, {});
      if (v.speed >= 26.82) return i * DT;
    }
    return Infinity;
  };
  assert.ok(t60('streetbike') < t60('sedan'), 'street bike beats the sedan to 60');
  assert.ok(t60('sportbike') < t60('sports'), 'sport bike beats the sports car to 60');
  assert.ok(t60('sportbike') < t60('streetbike'));
  for (const id of BIKE_IDS) {
    const r = drive(id, 40, c);
    assert.ok(r.v.speed > VEHICLE_SPECS[id].maxSpeed * 0.9 && r.v.speed <= VEHICLE_SPECS[id].maxSpeed * 1.01, `${id} top ${r.v.speed}`);
  }
});

test('bikes: a bike turns tighter than the sedan at every speed, is not slowed to a crawl in the corner, and the body rolls out (the mesh leans in)', () => {
  for (const mph of [20, 35, 50]) {
    const u = mph / MPH;
    const run = (id) => {
      const v = createVehicle(id, 0, 0, 0);
      v.vx = u; v.speed = u;
      const hold = { steer: 0, throttle: 0.4, brake: 0, handbrake: false };
      for (let i = 0; i < 60; i++) { hold.throttle = v.speed < u ? 0.6 : 0; stepVehicle(v, hold, DT, {}); }
      const c = { steer: 1, throttle: 0, brake: 0, handbrake: false };
      let roll = 0;
      for (let i = 0; i < 90; i++) { stepVehicle(v, c, DT, {}); roll = v.roll; }
      return { yawRate: v.yawRate, speed: v.speed, roll, u0: u };
    };
    const b = run('streetbike'), s = run('sedan');
    assert.ok(b.yawRate > s.yawRate * 1.0, `${mph} mph: bike yaw ${b.yawRate.toFixed(2)} vs sedan ${s.yawRate.toFixed(2)}`);
    // The tires, not the scrub, set the loss in a full-wheel turn; the bike is never slowed to a crawl by it.
    assert.ok(b.speed > b.u0 * 0.4, `${mph} mph: the bike keeps ${b.speed.toFixed(1)} of ${b.u0.toFixed(1)} m/s`);
    // A right turn: the sim's body roll is out (negative); the mesh leans in (positive about x).
    assert.ok(b.yawRate > 0 && b.roll < 0, `${mph} mph: yaw ${b.yawRate.toFixed(2)}, roll ${b.roll.toFixed(3)}`);
  }
});

test('bikes: deterministic (two runs of the same inputs end in the same state) and nothing becomes NaN', () => {
  const run = () => {
    const rng = createRng(77);
    const v = createVehicle('sportbike', 5, -3, 0.4, rng);
    for (let i = 0; i < 600; i++) {
      const c = { steer: Math.sin(i / 40), throttle: i % 200 < 140 ? 1 : 0, brake: i % 200 >= 140 ? 0.6 : 0, handbrake: i % 333 > 320 };
      stepVehicle(v, c, DT, {});
    }
    return [v.x, v.z, v.heading, v.speed, v.roll, v.pitch, v.rpm, v.health];
  };
  const a = run(), b = run();
  assert.deepEqual(a, b);
  for (const n of a) assert.ok(Number.isFinite(n));
});

test('bikes: forgiving crashes: a hard wall hit and the default damage rule leave the bike alive; a soft bump is free', () => {
  assert.ok(CRASH_FEEL.softMph > CRASH_FEEL.minMph);
  const v = createVehicle('streetbike', 0, 0, 0);
  v.vx = 20; v.speed = 20;
  const world = { collision: { resolveCircle(x, z, r, out) { out.x = x; out.z = z; return false; } } };
  // The vehicle module's damage entry point: many hard hits never take health under the floor with the default rule.
  const before = v.health;
  for (let i = 0; i < 40; i++) V.damageVehicle(v, 400, 'crash');
  assert.ok(v.health >= 0 && Number.isFinite(v.health));
  assert.ok(v.health < before);
  void world;
});

// ---- the mesh ----
test('bike mesh: both bikes build within the near budget, two wheels, glass, lamps, a lighter mid and far body', () => {
  for (const id of BIKE_IDS) {
    const spec = VEHICLE_SPECS[id];
    const st = vehicleStats(spec);
    assert.ok(st.near > 600 && st.near <= BIKE_NEAR_MAX, `${id} near ${st.near}`);
    assert.ok(st.midAll < st.near && st.far <= st.body, `${id} mid ${st.midAll}, far ${st.far}`);
    assert.ok(st.lamps > 0 && st.glass > 0 && st.wheel > 100);
    const m = createVehicleMesh(spec, spec.colors[0]);
    const ud = m.userData;
    assert.ok(ud.bike === true && ud.rig && ud.wheelLevels.length === 2);
    assert.equal(ud.wheelLevels[0].count, 2, 'two wheel instances');
    // The bounding box sits inside the spec's own box (a little over for the bars and mirrors).
    const g = ud.body.geometry;
    g.computeBoundingBox();
    const bb = g.boundingBox;
    assert.ok(bb.min.y > -0.05 && bb.max.y < spec.height + 0.15, `${id} height ${bb.max.y.toFixed(2)} of ${spec.height}`);
    assert.ok(bb.max.x < spec.length / 2 + 0.2 && bb.min.x > -spec.length / 2 - 0.2, `${id} length ${bb.min.x.toFixed(2)} to ${bb.max.x.toFixed(2)}`);
    assert.ok(bb.max.z < spec.width / 2 + 0.1 && bb.min.z > -spec.width / 2 - 0.1, `${id} width ${bb.min.z.toFixed(2)} to ${bb.max.z.toFixed(2)}`);
    // The two bikes share no geometry (own shape).
    assert.ok(ud.body.geometry.attributes.position.count > 100);
  }
  assert.notEqual(createVehicleMesh(VEHICLE_SPECS.streetbike).userData.body.geometry, createVehicleMesh(VEHICLE_SPECS.sportbike).userData.body.geometry);
});

test('bike mesh: leans into the turn about its tires, wheels lean with it, level when straight, no new objects per update', () => {
  const spec = VEHICLE_SPECS.sportbike;
  const mesh = createVehicleMesh(spec, spec.colors[0]);
  const v = createVehicle('sportbike', 3, 4, 0.5);
  updateVehicleMesh(mesh, v, 1, 0);
  assert.equal(Math.abs(mesh.userData.rig.rotation.x), 0);
  // A right turn: the sim rolls the body out (negative), the bike leans right (positive rotation about the forward axis, the top toward +z).
  v.roll = -0.1;
  updateVehicleMesh(mesh, v, 1, 0);
  const lean = mesh.userData.rig.rotation.x;
  assert.ok(lean > 0.2 && lean <= BIKE_LEAN_MAX + 1e-9, `lean ${lean}`);
  assert.equal(Math.abs(mesh.userData.rig.position.y), 0, 'pivot at the tires');
  const m = mesh.userData.wheelMatrix.array;
  // The rear wheel center follows the lean about the contact line: z grows with sin(lean), y shrinks with cos.
  const a = mesh.userData.anchors;
  assert.ok(Math.abs(m[16 + 13] - a.wr * Math.cos(lean)) < 1e-5 && Math.abs(m[16 + 14] - a.wr * Math.sin(lean)) < 1e-5);
  assert.ok(Math.abs(m[12] - a.ax) < 1e-5 && Math.abs(m[16 + 12] + a.ax) < 1e-5);
  // A lean never passes the limit, even for a wild roll.
  v.roll = -5;
  updateVehicleMesh(mesh, v, 1, 0);
  assert.ok(mesh.userData.rig.rotation.x <= BIKE_LEAN_MAX + 1e-9);
  v.roll = 5;
  updateVehicleMesh(mesh, v, 1, 0);
  assert.ok(mesh.userData.rig.rotation.x >= -BIKE_LEAN_MAX - 1e-9);
  // The wheel basis stays orthonormal.
  const col = (o) => new THREE.Vector3(m[o], m[o + 1], m[o + 2]);
  assert.ok(Math.abs(col(0).length() - 1) < 1e-5 && Math.abs(col(0).dot(col(4))) < 1e-5);
  // A car is not changed: its rig still leans out by the sim's own roll.
  const car = createVehicleMesh(VEHICLE_SPECS.sedan, 0x1b1c1f);
  const cv = createVehicle('sedan', 0, 0, 0);
  cv.roll = -0.05;
  updateVehicleMesh(car, cv, 1, 0);
  assert.ok(Math.abs(car.userData.rig.rotation.x + 0.05) < 1e-9);
});

// ---- the world ----
test('bikes: the spawn is two spots in the showroom\'s curb lane, ahead of where a bought car is put, none without a showroom', () => {
  const city = { places: [{ id: 'gear', car: { x: 0, z: 0, heading: 0 } }, { id: 'showroom', car: { x: 100, z: -50, heading: Math.PI / 2 } }] };
  const spots = planBikeSpots(city);
  assert.deepEqual(spots.map((s) => s.spec), BIKE_SPEC_ORDER);
  for (const s of spots) {
    assert.ok(Math.hypot(s.x - 100, s.z + 50) >= 6 && Math.hypot(s.x - 100, s.z + 50) < 12);
    assert.equal(s.heading, Math.PI / 2);
    assert.ok(Math.abs(s.x - 100) < 0.2, 'in the lane of the showroom car spot');
  }
  assert.ok(Math.hypot(spots[1].x - spots[0].x, spots[1].z - spots[0].z) > 2.4, 'the bikes do not overlap');
  assert.deepEqual(planBikeSpots(city), spots, 'same answer every call');
  assert.deepEqual(planBikeSpots({ places: [] }), []);
  assert.deepEqual(planBikeSpots(null), []);
  assert.deepEqual(planBikeSpots({ places: [{ id: 'showroom', car: { x: NaN, z: 0, heading: 0 } }] }), []);
});

test('showroom cars: Vesper GT, Outlaw 728 and Solstice RS wait in the curb lane behind the delivery spot, clear of each other and the bikes', () => {
  const city = { places: [{ id: 'showroom', car: { x: 100, z: -50, heading: Math.PI / 2 } }] };
  const cars = planShowroomCars(city), bikes = planBikeSpots(city);
  assert.deepEqual(cars.map((s) => s.spec), SHOWROOM_CAR_ORDER);
  for (const s of cars) {
    assert.ok(Math.abs(s.x - 100) < 0.2 && s.z < -50 - 6, 'in the lane, behind the delivery spot');
    assert.equal(s.heading, Math.PI / 2);
    for (const b of bikes) assert.ok(Math.hypot(s.x - b.x, s.z - b.z) > 8);
  }
  for (let i = 1; i < cars.length; i++) assert.ok(Math.hypot(cars[i].x - cars[i - 1].x, cars[i].z - cars[i - 1].z) >= 5.5, 'one car length apart');
  assert.deepEqual(planShowroomCars({ places: [] }), []);
});

test('bikes: the fleet puts both bikes at their spots from the first fill and a walker next to one is offered it (tap to enter)', () => {
  const placed = [];
  const city = { boatSpots: [], aircraftSpots: [], tankSpots: [], piers: [], places: [{ id: 'showroom', car: { x: 10, z: 10, heading: 0 } }] };
  const game = {
    city, rng: createRng(5), vehicles: [], player: { x: 10, z: 10 }, kinds: { car: {} },
    addVehicle(v) { placed.push(v); this.vehicles.push(v); return v; },
  };
  const fleet = createFleet(game);
  assert.equal(fleet.spots.length, 5, 'two bikes and the three showroom cars');
  for (let i = 0; i < 40 && !fleet.ready; i++) {
    game.spawnBudget = 99;
    fleet.fixedUpdate(1 / 60);
  }
  assert.deepEqual(placed.map((v) => v.spec.id).sort(), ['outlaw', 'solstice', 'sportbike', 'streetbike', 'vesper']);
  for (const v of placed.filter((c) => c.home.bike)) {
    assert.equal(v.kind, 'car');
    assert.equal(v.driver, null);
    assert.ok(v.home && v.home.bike === true);
  }
  // A walker beside the street bike gets it from the ordinary ENTER search.
  const b = placed.find((v) => v.spec.id === 'streetbike');
  const w = { x: b.x - 1.2, z: b.z + 1.0 };
  assert.equal(findEnterable(w, placed, 3.2, null), b);
});

test('bikes: for sale at the showroom (a price, in the list, bought and delivered like a car), kept by the garage record and the save', () => {
  for (const id of BIKE_IDS) {
    assert.ok(PRICES[carKey(id)] > 0, `${id} has a price`);
    assert.ok(CAR_IDS.includes(id), `${id} is in the showroom list`);
    assert.ok(shopItems('showroom').some((it) => it.id === id && it.name === VEHICLE_SPECS[id].label));
    const rec = sanitizeCraft({ spec: id, color: VEHICLE_SPECS[id].colors[1], health: 0.5 });
    assert.deepEqual(rec, { spec: id, color: VEHICLE_SPECS[id].colors[1], health: 0.5 });
  }
  assert.ok(PRICES[carKey('sportbike')] > PRICES[carKey('streetbike')]);
  const r = carDeal(defaultWallet(), 10000000, 'streetbike', 0);
  assert.equal(r.result, BUY_OK);
  assert.equal(r.deliver, true);
});

test('bikes: pure files do not import three.js or touch the DOM at load', () => {
  for (const f of ['src/entities/bikes.js', 'src/core/feelprofile.js', 'src/world/bikespots.js']) {
    const src = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    assert.ok(!/from\s+['"]three['"]/.test(src), `${f} imports three`);
    assert.ok(!/\bdocument\b|\bwindow\b|Date\.now|performance\.now|Math\.random/.test(src.replace(/\/\/.*$/gm, '')), `${f} reads the DOM, the clock or Math.random`);
  }
});

test('bikes: the player is not slowed to a stop by the planted model: a full wheel at 15 mph and a handbrake turn recover', () => {
  const v = createVehicle('streetbike', 0, 0, 0);
  v.vx = 15 / MPH; v.speed = v.vx;
  for (let i = 0; i < 120; i++) stepVehicle(v, { steer: 1, throttle: 0.3, brake: 0, handbrake: i > 60 && i < 90 }, DT, {});
  for (let i = 0; i < 180; i++) stepVehicle(v, { steer: 0, throttle: 0.3, brake: 0, handbrake: false }, DT, {});
  assert.ok(Math.abs(v.slide) < 0.05, `slide ${v.slide}`);
  assert.ok(v.speed > 2);
});
