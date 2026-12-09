import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickSeats, wantsOccupant, hasPassenger, OCCUPANTS, POOL_MAX, CIV_LOOKS, createOccupants } from '../src/render/occupants.js';
import { bikeSeat, poseOnBike, createSeatDriver } from '../src/render/seatdriver.js';
import { createPersonMesh } from '../src/render/personmesh.js';
import { BIKE_SPECS } from '../src/entities/bikes.js';
import { BIKE_SHARE, BIKE_MAX } from '../src/systems/traffic.js';

const car = (x, z, extra = {}) => ({
  kind: 'car', x, z, driver: { dead: false }, spec: { id: 'sedan', body: 'sedan' },
  mesh: { visible: true, userData: { rig: {}, lodFar: false, fleet: false } }, ...extra,
});

test('a figure sits only in an occupied, whole, near-drawn car', () => {
  assert.equal(wantsOccupant(car(0, 0)), true);
  assert.equal(wantsOccupant(car(0, 0, { driver: null })), false, 'empty parked car');
  assert.equal(wantsOccupant(car(0, 0, { driver: 'player' })), false, 'the player draws their own');
  assert.equal(wantsOccupant(car(0, 0, { wrecked: true })), false, 'wrecked');
  assert.equal(wantsOccupant(car(0, 0, { doorOpen: 1 })), false, 'carjack: the dragged-out driver takes over');
  assert.equal(wantsOccupant(car(0, 0, { removed: true })), false);
  assert.equal(wantsOccupant(car(0, 0, { kind: 'boat' })), false);
  const far = car(0, 0);
  far.mesh.userData.lodFar = true;
  assert.equal(wantsOccupant(far), false, 'far model');
});

test('the nearest seats are picked, drivers before passengers, within range', () => {
  const vs = [];
  for (let i = 0; i < 12; i++) vs.push(car(i * 4, 0));
  vs.push(car(500, 0));
  const V = new Array(POOL_MAX), R = new Int8Array(POOL_MAX), D = new Float64Array(POOL_MAX);
  const n = pickSeats(vs, 0, 0, 30, 6, false, V, R, D);
  assert.equal(n, 6);
  for (let i = 0; i < n; i++) assert.equal(V[i], vs[i]);
  for (let i = 1; i < n; i++) assert.ok(D[i] >= D[i - 1]);
  const m = pickSeats(vs, 0, 0, 30, 8, true, V, R, D);
  assert.ok(m <= 8);
  for (let i = 0; i < m; i++) assert.ok(D[i] <= 30 + 15 + 1e-9);
  assert.equal(R[0], 0, 'the nearest seat is a driver');
});

test('bikes and buses carry no passenger; the tiers get cheaper', () => {
  assert.equal(hasPassenger({ spec: { body: 'bike' } }, 0.5), false);
  assert.equal(hasPassenger({ spec: { body: 'bus' } }, 0.5), false);
  assert.ok(OCCUPANTS.Low.pool < OCCUPANTS.Normal.pool && OCCUPANTS.Normal.pool <= OCCUPANTS.High.pool);
  assert.ok(OCCUPANTS.Low.range < OCCUPANTS.High.range);
  assert.equal(OCCUPANTS.Low.passengers, false);
  assert.ok(OCCUPANTS.High.pool <= POOL_MAX);
  assert.ok(CIV_LOOKS.length >= 12 && CIV_LOOKS.every(Boolean));
});

test('a rider sits on the saddle between the wheels, hands forward to the bars', () => {
  for (const id in BIKE_SPECS) {
    const spec = BIKE_SPECS[id];
    const s = bikeSeat(spec, {});
    assert.ok(Math.abs(s.x) < spec.wheelBase / 2, id);
    assert.ok(s.y > 0 && s.y < spec.height * 0.5, id);
    assert.equal(s.z, 0);
    const P = createPersonMesh({}).userData.person;
    poseOnBike(P, spec, 0);
    assert.ok(P.armL.rotation.z > 0.4 && P.armR.rotation.z > 0.4, 'arms forward');
    assert.ok(P.torso.rotation.z < 0, 'chest leans forward');
  }
});

test('occupants stay off without a scene', () => {
  const o = createOccupants({ vehicles: [car(0, 0)], player: { x: 0, z: 0 }, quality: 1 });
  o.update(null);
  assert.equal(o.slots.length, 0);
});

test('the player rides a bike in a helmet', () => {
  const d = createSeatDriver({});
  const rig = { children: [], add(h) { this.children.push(h); h.parent = this; }, remove(h) { this.children.splice(this.children.indexOf(h), 1); h.parent = null; } };
  const spec = BIKE_SPECS.streetbike;
  d.update({ kind: 'car', spec, mesh: { userData: { rig } }, steer: 0 }, false);
  assert.equal(d.holder.visible, true);
  assert.equal(d.mesh.userData.person.helmet.visible, true);
  d.update({ kind: 'car', spec, mesh: { userData: { rig } }, steer: 0 }, true);
  assert.equal(d.holder.visible, false, 'hidden at eye level');
});

test('traffic bikes are a small share', () => {
  for (const k in BIKE_SHARE) assert.ok(BIKE_SHARE[k] > 0 && BIKE_SHARE[k] <= 0.12);
  assert.ok(BIKE_MAX >= 1 && BIKE_MAX <= 4);
});
