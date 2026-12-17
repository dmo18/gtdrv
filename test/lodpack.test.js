// Traffic car levels made at build time (scripts/bakelods.mjs) and packed
// (render/lodpack.js): what the phone decodes is the worker's levels, within
// the pack's steps, with the same triangles and classes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { VEHICLE_SPECS } from '../src/entities/vehicle.js';
import { startFleetStreaming, requestVehicleModel } from '../src/render/vehiclemesh.js';
import { reduceFleet } from '../src/render/lablod.js';
import { encodeLevels, decodeLevels } from '../src/render/lodpack.js';

test('packed car levels decode to the made levels (same indices and classes, under 0.2 mm, 1 degree, 1% color)', async () => {
  let made = null;
  globalThis.Worker = class {
    postMessage(input) { made = reduceFleet(input); setTimeout(() => this.onmessage({ data: made }), 0); }
    terminate() {}
  };
  try {
    startFleetStreaming(null);
    const p = requestVehicleModel(VEHICLE_SPECS.sedan);
    assert.ok(p, 'the sedan is a fleet model');
    await p;
    assert.ok(made, 'its levels were made');
    const back = decodeLevels(encodeLevels(made));
    assert.deepEqual(Object.keys(back), Object.keys(made));
    for (const k of Object.keys(made)) {
      const A = made[k], B = back[k];
      assert.equal(B.index.constructor, A.index.constructor, k);
      assert.deepEqual([...B.index], [...A.index], k + ' indices');
      assert.deepEqual([...B.cls], [...A.cls], k + ' classes');
      let ep = 0, ec = 0, en = 0;
      for (let i = 0; i < A.position.length; i++) {
        ep = Math.max(ep, Math.abs(A.position[i] - B.position[i]));
        ec = Math.max(ec, Math.abs(A.color[i] - B.color[i]));
      }
      for (let i = 0; i < A.normal.length; i += 3) {
        const l = Math.hypot(A.normal[i], A.normal[i + 1], A.normal[i + 2]) || 1;
        const dot = (A.normal[i] * B.normal[i] + A.normal[i + 1] * B.normal[i + 1] + A.normal[i + 2] * B.normal[i + 2]) / l;
        en = Math.max(en, (Math.acos(Math.min(1, dot)) * 180) / Math.PI);
      }
      assert.ok(ep < 0.0002, `${k} position error ${ep}`);
      assert.ok(en < 1, `${k} normal error ${en} deg`);
      assert.ok(ec < 0.01, `${k} color error ${ec}`);
    }
  } finally {
    delete globalThis.Worker;
  }
});
