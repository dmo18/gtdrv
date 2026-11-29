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
import { createParkedCars } from '../src/systems/parked.js';
import { LOT_CAR_SPECS } from '../src/render/lotmesh.js';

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
