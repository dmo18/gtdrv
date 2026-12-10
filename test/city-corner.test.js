// Owner 2026-12-10: "you turn the wheel all the way, but you still can't
// clear the corner". A 90 degree city corner at full lock, entered at
// 15 to 30 mph with the gas held or lifted: the Real car must point down
// the cross street within a normal intersection (12 m on, 12 m across),
// and with the gas held come out no faster than 22 mph (the corner speed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as V from '../src/entities/vehicle.js';
import { BENCH_CARS } from './realbench.js';

const DT = 1 / 60, MPH = 2.23694, BOX = 12;

function corner(id, mph, gas) {
  const u = mph / MPH, v = V.createVehicle(id, 0, 0, 0);
  v.vx = u; v.speed = u;
  const c = { steer: 0, throttle: 0.3, brake: 0, handbrake: false, steerShape: true };
  for (let i = 0; i < 20; i++) V.stepVehicle(v, c, DT, {});
  const x0 = v.x, z0 = v.z, h0 = v.heading;
  c.steer = 1; c.throttle = gas;
  for (let i = 0; i < 360; i++) {
    V.stepVehicle(v, c, DT, {});
    if (v.heading - h0 >= Math.PI / 2) return { on: v.x - x0, across: v.z - z0, out: Math.hypot(v.vx, v.vz) * MPH };
  }
  return { on: Infinity, across: Infinity, out: Infinity };
}

test('Real: full lock clears a 90 degree city corner at 15 to 30 mph, gas held or lifted', () => {
  V.setHandlingMode('real'); V.setHandlingPreset('standard');
  try {
    for (const id of BENCH_CARS) for (const mph of [15, 20, 25, 30]) for (const gas of [1, 0]) {
      const r = corner(id, mph, gas);
      const at = `${id} ${mph} mph gas ${gas}: 90 deg after ${r.on.toFixed(1)} m on, ${r.across.toFixed(1)} m across`;
      assert.ok(r.on < BOX && r.across < BOX, at);
      if (gas) assert.ok(r.out < 22, `${at}, came out at ${r.out.toFixed(1)} mph`);
    }
  } finally { V.setHandlingMode('arcade'); }
});
