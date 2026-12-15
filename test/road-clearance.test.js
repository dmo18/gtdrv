// #120. Replay only the approaches that hit solid scenery in longdrive.
// Plans use the same graph IDs as the pinned region fingerprints.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWorld } from '../scripts/collision-sweep.mjs';
import { meshPass } from '../scripts/longdrive.mjs';
import { createRng } from '../src/core/rng.js';
import { createDriver, placeDriver, driveStep } from '../src/systems/traffic.js';
import { createVehicle, stepVehicle } from '../src/entities/vehicle.js';

const cases = [
  ['miami-west', [1275, 1666, 1283], 971, 85, 0, 1666],
  ['miami-beach', [1218, 1224, 1220], 1059, 2, 0, 1220, [4202.89, -3846.14]],
  ['south-beach', [895, 894, 893, 888], 783, 1, 1, 888, [3160.86, 894.44]],
];

for (const [id, plan, from, start, lane, exit, sample] of cases) {
  test(id + ' traffic clears the junction and roadside solids', async (t) => {
    const W = buildWorld(id);
    for (const spec of ['sedan', 'truck']) {
      const dr = createDriver(W.city, createRng(2));
      const v = createVehicle(spec, 0, 0, 0, createRng(1));
      dr.plan = plan;
      dr.planI = 1;
      dr.speedFactor = 1.15;
      placeDriver(dr, v, plan[0], from, start, lane);
      v.vx = Math.cos(v.heading) * 7;
      v.vz = Math.sin(v.heading) * 7;
      const ctx = { vehicles: [v], sirens: [], time: 0 };
      W.world.crafts = ctx.vehicles;
      for (let i = 0; i < 1800 && dr.e0 !== exit; i++) {
        W.world.time = ctx.time = i / 60;
        stepVehicle(v, driveStep(dr, v, 1 / 60, ctx), 1 / 60, W.world);
        assert.ok(v.impact <= 1, spec + ' hit scenery on edge ' + dr.e0);
      }
      assert.equal(dr.e0, exit, spec + ' must clear the turn');
    }
    if (sample) await t.test('drawn curb matches wheel height', async () => {
      const [x, z] = sample;
      assert.deepEqual(await meshPass(W, [{ x, z, g: W.city.groundAt(x, z) }]), []);
    });
  });
}
