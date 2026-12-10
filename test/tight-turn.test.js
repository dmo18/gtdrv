// Owner 2026-12-10 22:19 UTC: "steering is still not enough, need to turn
// on a dime if needed". Full wheel with the gas held: the Real car points
// 90 degrees round within a tight box at town speeds (REAL.cityGrip and
// the corner assist's REAL.cornerR), and a handbrake flick at full wheel
// pivots it round (REAL.hbYaw). Before 0.46.4: 30 mph took 9.7 m on and
// 8.4 m across, 45 mph 18.6 m on and 11.8 m across (sedan).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../src/entities/vehicle.js';
import { BENCH_CARS } from './realbench.js';

const DT = 1 / 60, MPH = 2.23694;

function quarter(id, mph, handbrake) {
  const u = mph / MPH, v = V.createVehicle(id, 0, 0, 0);
  v.vx = u; v.speed = u;
  const c = { steer: 0, throttle: 0.3, brake: 0, handbrake: false, steerShape: true };
  for (let i = 0; i < 20; i++) V.stepVehicle(v, c, DT, {});
  const x0 = v.x, z0 = v.z, h0 = v.heading;
  c.steer = 1; c.throttle = 1; c.handbrake = handbrake;
  for (let i = 1; i <= 360; i++) {
    V.stepVehicle(v, c, DT, {});
    if (v.heading - h0 >= Math.PI / 2) return { on: v.x - x0, across: v.z - z0, t: i * DT };
  }
  return { on: Infinity, across: Infinity, t: Infinity };
}

function real(fn) {
  V.setHandlingMode('real'); V.setHandlingPreset('standard');
  try { fn(); } finally { V.setHandlingMode('arcade'); }
}

test('Real: full wheel turns 90 degrees inside 6.5 m at 10 to 30 mph and 13 m at 45 mph', () => {
  real(() => {
    for (const id of BENCH_CARS) for (const [mph, box] of [[10, 6.5], [20, 6.5], [30, 6.5], [45, 13]]) {
      const r = quarter(id, mph, false);
      assert.ok(r.on < box && r.across < box, `${id} ${mph} mph: ${r.on.toFixed(1)} m on, ${r.across.toFixed(1)} m across`);
    }
  });
});

test('Real: handbrake at full wheel pivots the car 90 degrees in under 0.85 s at 20 to 45 mph', () => {
  real(() => {
    for (const id of BENCH_CARS) for (const mph of [20, 30, 45]) {
      const r = quarter(id, mph, true);
      assert.ok(r.t < 0.85 && r.across < 2, `${id} ${mph} mph: ${r.t.toFixed(2)} s, ${r.across.toFixed(1)} m across`);
    }
  });
});
