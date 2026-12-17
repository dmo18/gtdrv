import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VEHICLE_SPECS, createVehicle } from '../src/entities/vehicle.js';
import { startFleetStreaming, requestVehicleModel, setStreamTimings, createVehicleMesh, updateVehicleMesh } from '../src/render/vehiclemesh.js';
import { reduceFleet } from '../src/render/lablod.js';

// Play Lab, Android 13 compact emulator: a reduction slower than the
// worker's limit left a sedan on its fallback body for good, since nothing
// asked again for the cars already on the road. A timed-out model is tried
// again with a longer limit, and the cars that asked first get it.
test('a timed-out model reduction is retried and reaches the cars already spawned', async () => {
  let posts = 0;
  globalThis.Worker = class {
    postMessage(input) {
      posts++;
      if (posts === 1) return; // the first attempt never answers (a slow phone)
      const levels = reduceFleet(input);
      setTimeout(() => this.onmessage({ data: levels }), 0);
    }
    terminate() {}
  };
  setStreamTimings({ limit: [30, 5000, 5000], pause: [10, 10] });
  try {
    const v = createVehicle('sedan', 0, 0, 0);
    const m = createVehicleMesh(v.spec, v.color);
    const first = startFleetStreaming(VEHICLE_SPECS.sedan);
    assert.ok(first === requestVehicleModel(v.spec), 'every car of a model shares one request');
    await first;
    assert.equal(posts, 2, 'tried again after the time limit');
    updateVehicleMesh(m, v, 1, 0);
    assert.ok(m.userData.modelFamily, 'the car spawned before the retry has its model family');
  } finally {
    delete globalThis.Worker;
    setStreamTimings({ limit: [20000, 45000, 90000], pause: [3000, 15000] });
  }
});
