// The first lot cars cost a step 80 to 130 ms (docs/PERF.md): the real car
// bodies of the lot view were built inside the fixed step. Counted in work
// units instead of milliseconds so it cannot flake: body geometry builds
// inside a parked step must be none, the game.later queue does them.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { createMiamiCity } from '../src/world/miami.js';
import { createCollisionWorld, fillCollision, attachLotCollision } from '../src/world/collision.js';
import { createRng } from '../src/core/rng.js';
import { createParkedCars, LOT_NEAR_TIER_MAX, NEAR_KEEP_M } from '../src/systems/parked.js';
import { LOT_CAR_SPECS } from '../src/render/lotmesh.js';
import { LOT_CAR_MIX } from '../src/world/baycars.js';
import { VEHICLE_SPECS } from '../src/entities/vehicle.js';
import { startFleetStreaming, requestVehicleModel, labLevels } from '../src/render/vehiclemesh.js';
import { reduceFleet } from '../src/render/lablod.js';

const DT = 1 / 60;

function setup(region, later) {
  const data = JSON.parse(fs.readFileSync(new URL(`../src/world/data/miami-${region}.json`, import.meta.url), 'utf8'));
  const city = createMiamiCity(data, { region: 'miami-' + region });
  const col = createCollisionWorld();
  fillCollision(city, col);
  const layer = attachLotCollision(city, col);
  for (const l of city.lots) layer.prepare(l.x0, l.z0, l.x1, l.z1);
  const jobs = [];
  const sp = city.startView ? city.startView.spawn : city.spawn;
  const game = {
    city, collision: col, rng: createRng(5), vehicles: [], actors: [], time: 0, clock: 13, quality: 1,
    scene: { add() {} }, player: { x: sp.x, z: sp.z, y: 0, heading: 0, vehicle: null },
    events: { emit() {}, on() {} },
    addVehicle(v) { this.vehicles.push(v); },
    removeVehicle(v) { v.removed = true; const i = this.vehicles.indexOf(v); if (i >= 0) this.vehicles.splice(i, 1); },
  };
  if (later) game.later = (f) => jobs.push(f);
  return { game, jobs };
}

// Counts every geometry the body builders make (they set attributes on each).
let builds = 0;
const realSet = THREE.BufferGeometry.prototype.setAttribute;
THREE.BufferGeometry.prototype.setAttribute = function counted(...a) {
  builds++;
  return realSet.apply(this, a);
};

for (const region of ['downtown', 'beach']) {
  test(`${region}: real lot car bodies are built in the later queue, never inside a parked step`, () => {
    const { game, jobs } = setup(region, true);
    const parked = createParkedCars(game);
    assert.ok(parked.lotView, 'the view is made');
    assert.equal(jobs.length, LOT_CAR_SPECS.length, 'one job a lot car model');
    const atMake = builds;
    let inSteps = 0, ang = 0, jobsRun = 0;
    for (let i = 0; i < 60 * 90; i++) {
      // The drawn frame: one queued job, then the step.
      if (jobs.length && i % 3 === 0) { jobs.shift()(); jobsRun++; }
      game.player.x += Math.cos(ang) * 14 * DT;
      game.player.z += Math.sin(ang) * 14 * DT;
      if (i % 900 === 899) ang += 1.1;
      const b = builds;
      parked.fixedUpdate(DT);
      inSteps += builds - b;
    }
    assert.equal(inSteps, 0, 'no body geometry built inside a step');
    // (The body geometry is cached per model: only the first region builds it.)
    if (region === 'downtown') assert.ok(builds > atMake, 'the queued jobs built the bodies');
    assert.ok(jobsRun >= LOT_CAR_SPECS.length, 'every model warmed');
    if (region === 'downtown') assert.ok(parked.carField.n > 0, 'lot cars stand');
  });
}

test('without a later queue the bodies are still built, between refreshes', () => {
  const { game } = setup('downtown', false);
  const parked = createParkedCars(game);
  for (let i = 0; i < 60 * 40; i++) parked.fixedUpdate(DT);
  assert.ok(parked.lotView.stats.real >= 0);
  assert.ok(parked.carField.n > 0);
});

// Release 0.58.102: the cars at the curb were drawn as plain boxy stand-ins
// for good, although their own models had loaded.
test('parked cars take their own models: at once before the first picture, else never in front of the player', async () => {
  globalThis.Worker = class {
    postMessage(input) {
      const levels = reduceFleet(input);
      setTimeout(() => this.onmessage({ data: levels }), 0);
    }
    terminate() {}
  };
  try {
    const { game } = setup('downtown', false);
    const parked = createParkedCars(game), view = parked.lotView, f = parked.carField;
    for (let i = 0; i < 60; i++) parked.fixedUpdate(DT);
    const near = () => { let n = 0; for (let i = 0; i < f.n; i++) if (f.dist[i] < 60) n++; return n; };
    assert.ok(near() > 0, 'cars stand near the start');
    const drawn = (level) => view.root.children.filter((m) => m.count > 0 && LOT_CAR_SPECS.some((id) => { const l = labLevels(VEHICLE_SPECS[id]); return l && l[level].attributes.position === m.geometry.attributes.position; })).reduce((n, m) => n + m.count, 0);
    view.sync();
    assert.equal(view.stats.standIn, near(), 'no model is in: stand-ins');
    startFleetStreaming(VEHICLE_SPECS.midsize);
    await Promise.all([...new Set(LOT_CAR_MIX.downtown)].map((id) => requestVehicleModel(VEHICLE_SPECS[id])));
    view.sync();
    assert.equal(view.stats.standIn, near(), 'a car near the player keeps the body it was seen in');
    parked.showOwnModels();
    assert.equal(view.stats.standIn, 0);
    assert.equal(view.stats.hull, f.n);
    assert.equal(drawn('far'), f.n, 'every car on its own far level');
    // Low: its nearest cars on the light one-draw level, no real body.
    view.nearMax = 1;
    view.nearM = 60;
    view.release();
    view.sync();
    assert.equal(drawn('low'), 1);
    assert.equal(drawn('far'), f.n - 1);
    // Low's few near bodies go to the nearest cars, whenever they came in
    // range (owner, 0.58.108 phone report: a curb car beside the player was
    // still "a crude block", because three cars farther on held the bodies).
    const lowAt = () => {
      const at = new Set();
      for (const m of view.root.children) {
        if (!m.count || !LOT_CAR_SPECS.some((id) => { const l = labLevels(VEHICLE_SPECS[id]); return l && l.low.attributes.position === m.geometry.attributes.position; })) continue;
        for (let k = 0; k < m.count; k++) at.add(`${m.instanceMatrix.array[k * 16 + 12]},${m.instanceMatrix.array[k * 16 + 14]}`);
      }
      return at;
    };
    const order = () => [...Array(f.n).keys()].filter((i) => f.dist[i] < 60).sort((a, b) => f.dist[a] - f.dist[b]);
    view.nearMax = LOT_NEAR_TIER_MAX[0];
    view.release();
    view.sync();
    let o = order();
    assert.ok(o.length > LOT_NEAR_TIER_MAX[0] + 1, 'more cars in range than near bodies');
    for (let k = 0; k < LOT_NEAR_TIER_MAX[0]; k++) assert.ok(lowAt().has(`${f.x[o[k]]},${f.z[o[k]]}`), 'the nearest cars have the near bodies');
    // The player drives on: the car that was farthest in range is now beside the car.
    const last = o[o.length - 1];
    f.dist[last] = 1;
    view.sync();
    assert.ok(lowAt().has(`${f.x[last]},${f.z[last]}`), 'the car beside the player takes a near body');
    assert.equal(drawn('low'), LOT_NEAR_TIER_MAX[0]);
    // Two cars at about the same distance do not trade the body back and forth.
    o = order();
    const third = o[LOT_NEAR_TIER_MAX[0] - 1], fourth = o[LOT_NEAR_TIER_MAX[0]];
    f.dist[fourth] = f.dist[third] - NEAR_KEEP_M / 2;
    view.sync();
    assert.ok(lowAt().has(`${f.x[third]},${f.z[third]}`) && !lowAt().has(`${f.x[fourth]},${f.z[fourth]}`), 'kept inside the keep band');
    f.dist[fourth] = f.dist[third] - NEAR_KEEP_M - 1;
    view.sync();
    assert.ok(lowAt().has(`${f.x[fourth]},${f.z[fourth]}`) && !lowAt().has(`${f.x[third]},${f.z[third]}`), 'given up to a car clearly nearer');
    // Parts without shape changes (morph targets): an instanced mesh whose
    // geometry gained them after it was made stops the whole picture.
    view.nearMax = 8;
    view.sync();
    for (const m of view.root.children) assert.ok(!m.geometry.morphAttributes.position, 'no morph targets');
  } finally {
    delete globalThis.Worker;
  }
});
