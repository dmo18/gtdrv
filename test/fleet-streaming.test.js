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

// Owner 2026-12-27: "cars show up as their lower end version of themselves
// until you literally hit them". A car drawn once with the stand-in body
// was locked to it until it left sight; it takes its model when it is in.
test('a car already drawn with its stand-in takes its own model once that is loaded', async () => {
  globalThis.Worker = class {
    postMessage(input) {
      const levels = reduceFleet(input);
      setTimeout(() => this.onmessage({ data: levels }), 0);
    }
    terminate() {}
  };
  try {
    startFleetStreaming(VEHICLE_SPECS.sedan);
    const v = createVehicle('sports', 0, 0, 0);
    const m = createVehicleMesh(v.spec, v.color);
    updateVehicleMesh(m, v, 1, 0);
    assert.ok(!m.userData.modelFamily, 'the stand-in first');
    m.userData.body.onBeforeRender(); // drawn on screen
    assert.equal(m.userData.fallbackShown, true);
    await requestVehicleModel(v.spec);
    updateVehicleMesh(m, v, 1, 0);
    assert.ok(m.userData.modelFamily, 'its own model while still in view');
    assert.equal(m.userData.fallbackShown, false);
  } finally {
    delete globalThis.Worker;
  }
});
