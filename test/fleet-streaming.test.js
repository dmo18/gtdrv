import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VEHICLE_SPECS, createVehicle } from '../src/entities/vehicle.js';
import { startFleetStreaming, requestVehicleModel, setStreamTimings, createVehicleMesh, updateVehicleMesh, standInRelease, STAND_IN_UNSEEN } from '../src/render/vehiclemesh.js';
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
// until you literally hit them", then on 0.58.99 "cars still switch skins on
// the go". A car drawn on its stand-in body keeps it while it is in the
// picture and takes its own model once it is out of it, or far off.
test('a car drawn on its stand-in keeps it in the picture and takes its model out of it', async () => {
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
    const m = createVehicleMesh(v.spec, v.color), ud = m.userData;
    updateVehicleMesh(m, v, 1, 0);
    assert.ok(!ud.modelFamily, 'the stand-in first');
    ud.body.onBeforeRender(); // drawn on screen
    await requestVehicleModel(v.spec);
    // In the picture every frame: no change.
    for (let f = 0; f < 60; f++) {
      ud.body.onBeforeRender();
      assert.equal(standInRelease(ud, false), false);
      updateVehicleMesh(m, v, 1, 0);
    }
    assert.ok(!ud.modelFamily, 'no change of body while it is drawn');
    // Out of the picture: after STAND_IN_UNSEEN frames in a row.
    let frames = 0;
    while (!standInRelease(ud, false)) frames++;
    assert.equal(frames, STAND_IN_UNSEEN - 1);
    updateVehicleMesh(m, v, 1, 0);
    assert.ok(ud.modelFamily, 'its own model once out of the picture');
    // Far off: at once, drawn or not.
    const far = createVehicleMesh(v.spec, v.color).userData;
    far.fallbackShown = far.standInDrawn = true;
    assert.equal(standInRelease(far, true), true);
  } finally {
    delete globalThis.Worker;
  }
});

test('a model a car on the road needs goes before the models asked for ahead of need', async () => {
  const order = [];
  globalThis.Worker = class {
    postMessage(input) {
      const levels = reduceFleet(input);
      setTimeout(() => this.onmessage({ data: levels }), 0);
    }
    terminate() {}
  };
  try {
    startFleetStreaming(VEHICLE_SPECS.sedan);
    const ids = ['compact', 'midsize', 'crossover'];
    const ps = ids.map((id) => requestVehicleModel(VEHICLE_SPECS[id], false).then(() => order.push(id)));
    requestVehicleModel(VEHICLE_SPECS.crossover); // a crossover is on the road
    await Promise.all(ps);
    assert.equal(order[0], 'crossover');
  } finally {
    delete globalThis.Worker;
  }
});
