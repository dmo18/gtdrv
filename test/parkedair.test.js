// The 2 hour burn-in soaks: a car drove straight through a parked helicopter (no crash, the
// helicopter did not move), and when the helicopter got a pilot a car standing inside its
// bounding sphere (5.2 m) was thrown out in one step (5 m in both soaks). On the ground an
// aircraft and a car now meet body to body (collideGrounded), parked or not, and are moved
// apart a little each step.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAircraft, stepAircraft, collideAircraft, collideGrounded, GROUND_SEP } from '../src/entities/aircraft.js';
import { createVehicle, stepVehicle } from '../src/entities/vehicle.js';

const DT = 1 / 60;
const world = {};
const idle = { steer: 0, throttle: 0, brake: 0, handbrake: false };

// The pair rule of src/game.js for one aircraft and one car.
function pair(air, car) {
  if (air.onGround !== false) return collideGrounded(air, car);
  return (air.driver || Math.abs(air.speed) > 1) && collideAircraft(air, car);
}

function driveAt(specId, mps) {
  const air = createAircraft(specId, 0, 0, Math.PI / 2);
  const car = createVehicle('sedan', 30, 0, Math.PI);
  car.vx = -mps;
  car.speed = mps;
  const gas = { steer: 0, throttle: 0.6, brake: 0, handbrake: false };
  let hits = 0, nearest = 99, worst = 0, health = car.health;
  for (let i = 0; i < 60 * 8; i++) {
    const px = car.x, pz = car.z;
    stepVehicle(car, gas, DT, world);
    stepAircraft(air, null, DT, world);
    if (pair(air, car)) hits++;
    nearest = Math.min(nearest, Math.hypot(car.x - air.x, car.z - air.z));
    worst = Math.max(worst, Math.hypot(car.x - px, car.z - pz));
  }
  return { air, car, hits, nearest, worst, hurt: health - car.health };
}

test('a car driven into a parked aircraft hits it: it does not pass through (it did, with no crash)', () => {
  for (const id of ['heli', 'prop']) {
    for (const mps of [6, 15, 30]) {
      const r = driveAt(id, mps);
      const body = r.air.spec.hitRadius;
      assert.ok(r.hits > 0, `${id} at ${mps} m/s: contact`);
      assert.ok(r.nearest > body * 0.5, `${id} at ${mps} m/s: the car's center never reaches the middle of the aircraft (${r.nearest.toFixed(2)} m)`);
      assert.ok(Math.hypot(r.air.x, r.air.z) > 0.05, `${id} at ${mps} m/s: the aircraft was pushed`);
      assert.ok(r.worst <= mps * DT * 1.5 + GROUND_SEP + 0.05, `${id} at ${mps} m/s: the car is never moved in a jump (${r.worst.toFixed(2)} m in a step)`);
      if (mps >= 15) assert.ok(r.hurt > 0, `${id} at ${mps} m/s: the crash costs the car health`);
    }
  }
});

test('a car beside a parked helicopter, under the rotor, is left alone, also when the helicopter gets a pilot (it was thrown 5 m)', () => {
  const air = createAircraft('heli', 0, 0, 0);
  // 3.2 m to the side: clear of the body (1.6 m + half a car's width), well inside the 5.2 m sphere.
  const car = createVehicle('sedan', 0, 3.2, 0);
  for (let i = 0; i < 30; i++) {
    stepVehicle(car, idle, DT, world);
    stepAircraft(air, null, DT, world);
    assert.equal(pair(air, car), false);
  }
  air.driver = 'ai';
  let worst = 0;
  for (let i = 0; i < 60; i++) {
    const px = car.x, pz = car.z;
    stepVehicle(car, idle, DT, world);
    stepAircraft(air, idle, DT, world);
    pair(air, car);
    worst = Math.max(worst, Math.hypot(car.x - px, car.z - pz));
  }
  assert.ok(worst < 0.01, `the car did not move (${worst.toFixed(3)} m in a step)`);
  assert.ok(Math.hypot(car.x, car.z - 3.2) < 0.05);
});

test('a car that stands inside an aircraft\'s body is eased out, at most GROUND_SEP a step', () => {
  const air = createAircraft('heli', 0, 0, 0);
  const car = createVehicle('sedan', 1.0, 0.4, 0.3);
  let worst = 0, steps = 0;
  for (let i = 0; i < 240; i++) {
    const px = car.x, pz = car.z, ax = air.x, az = air.z;
    const hit = collideGrounded(air, car);
    worst = Math.max(worst, Math.hypot(car.x - px, car.z - pz) + Math.hypot(air.x - ax, air.z - az));
    if (!hit) break;
    steps++;
  }
  assert.ok(worst <= GROUND_SEP + 1e-9, `largest move ${worst.toFixed(3)} m`);
  assert.ok(steps > 3 && steps < 240, `apart after ${steps} steps`);
  assert.equal(collideGrounded(air, car), false);
});

test('collideGrounded leaves craft in the air to the sphere test, and a car in the air above', () => {
  const air = createAircraft('heli', 0, 0, 0);
  const car = createVehicle('sedan', 1, 0, 0);
  air.onGround = false;
  air.y = 1;
  assert.equal(collideGrounded(air, car), false);
  air.onGround = true;
  air.y = 0;
  car.y = 3;
  assert.equal(collideGrounded(air, car), false);
  car.y = 0;
  assert.equal(collideGrounded(air, car), true);
});
