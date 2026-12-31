// Two cars never stand in each other's bodywork (D 2026-12-31: "cars can
// rub on each others parts"). Each body was a capsule as wide as the car:
// rounder at the nose and tail than the drawn cars, whose corners stand
// 0.27 to 0.43 m in from their box, so corner to corner the drawn bodies
// went up to 0.2 m into each other. The shape is now the box with its
// corners rounded by BODY_ROUND (0.7 m: the corner 0.29 m in, as drawn).
// Measured here on the square boxes: a corner at most 0.6 m inside the
// other's box where the capsules allowed 0.8, and never a gap under zero.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createVehicle, stepVehicle, collideVehicles, sweepVehicles, vehicleCorners, vehicleGap, BODY_ROUND, VEHICLE_SPECS } from '../src/entities/vehicle.js';
import { keepShown } from '../src/core/camfollow.js';

const DT = 1 / 60;
// How far the deepest corner of a's drawn box is inside b's drawn box (0: none is).
const C = new Array(8);
function cornerIn(a, b) {
  vehicleCorners(a, C);
  const c = Math.cos(b.heading), s = Math.sin(b.heading), hl = b.spec.length / 2, hw = b.spec.width / 2;
  let worst = 0;
  for (let k = 0; k < 4; k++) {
    const dx = C[k * 2] - b.x, dz = C[k * 2 + 1] - b.z;
    const lx = dx * c + dz * s, lz = -dx * s + dz * c;
    const d = Math.min(hl - Math.abs(lx), hw - Math.abs(lz));
    if (d > worst) worst = d;
  }
  return worst;
}
const overlap = (a, b) => Math.max(cornerIn(a, b), cornerIn(b, a));
// The most a square corner can stand inside a round one of radius r, each side.
const LIMIT = 2 * BODY_ROUND * (Math.SQRT2 - 1) + 0.02;

test('the corner radius is the drawn cars\' own', () => {
  // The drawn corner stands 0.27 to 0.34 m in on five models (0.43 on the starter): r (sqrt 2 - 1) is 0.29 at 0.7.
  assert.ok(BODY_ROUND >= 0.65 && BODY_ROUND <= 0.8, `BODY_ROUND ${BODY_ROUND}`);
});

test('a car driven into a standing car at any angle and offset never gets a corner into it', () => {
  let worst = 0, where = '', hits = 0;
  for (const [mover, target] of [['sedan', 'sedan'], ['sports', 'suv'], ['truck', 'compact'], ['sedan', 'citybus']]) {
    for (const speed of [3, 10, 25]) {
      for (let ai = 0; ai < 12; ai++) {
        const ang = (ai / 12) * Math.PI * 2;
        for (const off of [-1.6, -0.8, 0, 0.8, 1.6]) {
          const b = createVehicle(target, 0, 0, 0.3);
          // From 12 m out along `ang`, aimed past the middle by `off` m.
          const a = createVehicle(mover, -Math.cos(ang) * 12 - Math.sin(ang) * off, -Math.sin(ang) * 12 + Math.cos(ang) * off, ang);
          a.vx = Math.cos(ang) * speed; a.vz = Math.sin(ang) * speed; a.speed = speed;
          for (let t = 0; t < 150; t++) {
            keepShown(a); keepShown(b);
            stepVehicle(a, { throttle: 0.6, brake: 0, steer: 0 }, DT, null);
            stepVehicle(b, null, DT, null);
            sweepVehicles(a, b, DT, null);
            if (collideVehicles(a, b, null)) hits++;
            const o = overlap(a, b);
            if (o > worst) { worst = o; where = `${mover} into ${target} at ${speed} m/s, angle ${ai}, offset ${off}, step ${t}`; }
            assert.ok(vehicleGap(a, b) > -1e-6, 'the pair is apart after the step');
          }
        }
      }
    }
  }
  assert.ok(hits > 500, `the cars met (${hits})`);
  assert.ok(worst < LIMIT, `a corner stood ${worst.toFixed(2)} m inside the other car (${where})`);
});

test('two cars nose corner to nose corner stop at their corners', () => {
  // Head on, most of a width to the side.
  const w = VEHICLE_SPECS.sedan.width;
  const a = createVehicle('sedan', -6, 0, 0), b = createVehicle('sedan', 6, w - 0.3, Math.PI);
  let worst = 0;
  for (let t = 0; t < 240; t++) {
    keepShown(a); keepShown(b);
    stepVehicle(a, { throttle: 0.4, brake: 0, steer: 0 }, DT, null);
    stepVehicle(b, { throttle: 0.4, brake: 0, steer: 0 }, DT, null);
    sweepVehicles(a, b, DT, null);
    collideVehicles(a, b, null);
    worst = Math.max(worst, overlap(a, b));
  }
  assert.ok(worst < LIMIT, `${worst.toFixed(2)} m`);
});

test('side by side with a hand between them, two cars do not touch; a motorbike is still its capsule', () => {
  const w = VEHICLE_SPECS.sedan.width;
  const a = createVehicle('sedan', 0, 0, 0), b = createVehicle('sedan', 0.4, w + 0.1, 0);
  assert.ok(Math.abs(vehicleGap(a, b) - 0.1) < 1e-6, `gap ${vehicleGap(a, b)}`);
  assert.equal(collideVehicles(a, b, null), false);
  // Nose to tail in line: the gap is the distance between the bumpers.
  const c = createVehicle('sedan', VEHICLE_SPECS.sedan.length + 0.25, 0, 0);
  assert.ok(Math.abs(vehicleGap(a, c) - 0.25) < 1e-6);
  const bike = createVehicle('streetbike', 0, 0, 0), bw = VEHICLE_SPECS.streetbike.width;
  const d = createVehicle('sedan', 0, bw / 2 + w / 2 + 0.05, 0);
  assert.ok(Math.abs(vehicleGap(bike, d) - 0.05) < 1e-6);
});
