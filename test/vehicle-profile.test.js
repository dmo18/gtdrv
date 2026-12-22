// Production-profile fitting for fleet candidates (scripts/vehicle-lab/profile.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import {measureProduction, productionModelFile} from '../scripts/vehicle-lab/profile.mjs';
import {recipe} from '../scripts/asset-lab/auto.mjs';
import {VEHICLE_SPECS} from '../src/entities/vehicle.js';

test('every fitted fleet car has a production model to measure', () => {
  for (const id of ['compact', 'sedan', 'midsize', 'police', 'muscle', 'sunchaser', 'pickup', 'tidewinder', 'suv', 'crewcab', 'nightheron']) {
    assert.ok(productionModelFile(id), id);
  }
});

test('measured profiles are ordered and inside the chassis', async () => {
  for (const id of ['compact', 'sedan', 'pickup', 'suv']) {
    const p = await measureProduction(id), s = VEHICLE_SPECS[id];
    const [rear, back, front, screen] = p.cabin;
    assert.ok(rear < back && back < front && front < screen, id + ' cabin order');
    assert.ok(Math.abs(p.length - s.length) < .15 && Math.abs(p.height - s.height) < .05, id + ' size');
    assert.ok(p.sill < p.belt && p.belt < p.height, id + ' heights');
  }
  // A sedan keeps a trunk, a pickup a bed behind its cab, an SUV glass to the tail.
  assert.ok((await measureProduction('sedan')).ratios.deck > .12);
  assert.ok((await measureProduction('pickup')).ratios.deck > .3);
  assert.equal((await measureProduction('suv')).deck, null);
});

test('a fitted recipe uses the production chassis, cabin and ratios', async () => {
  const fit = {...await measureProduction('midsize'), specId: 'midsize'};
  const seed = Buffer.alloc(32, 7);
  const c = recipe('luxury-sedan', 'refresh-midsize', 0, seed, 'Avenel', 1, fit);
  assert.equal(c.chassis, 'midsize');
  assert.equal(c.doors, 4);
  assert.equal(c.belt, fit.belt);
  const k = VEHICLE_SPECS.midsize.length / fit.length;
  c.cabin.forEach((x, n) => assert.ok(Math.abs(x - fit.cabin[n] * k) < .001, 'cabin ' + n));
  const [lo, hi] = c.targets.roof;
  assert.ok(lo < fit.ratios.roof && fit.ratios.roof < hi);
  // Pickup bed floor stays above the tyres.
  const pf = {...await measureProduction('crewcab'), specId: 'crewcab'};
  const p = recipe('pickup', 'refresh-crewcab', 0, seed, 'Ironbark', 1, pf);
  assert.ok(p.belt - p.accessories.bed > .86);
});

test('fitted hoods drop to production height; dims-only fits keep the design body', async () => {
  const seed = Buffer.alloc(32, 7);
  const prod = await measureProduction('sedan');
  const sedan = recipe('luxury-sedan', 'refresh-sedan', 0, seed, 'Brigham', 1, {...prod, specId: 'sedan'});
  // The generator's hood (0.11 m over its belt) comes down to the production hood.
  assert.ok(sedan.noseDrop > 0 && sedan.noseDrop <= .2);
  assert.ok(Math.abs(sedan.belt + .11 - sedan.noseDrop - prod.hood) < .002, `hood ${prod.hood}, belt ${sedan.belt}, drop ${sedan.noseDrop}`);
  const fit = {...await measureProduction('tidewinder'), specId: 'tidewinder', dimsOnly: true};
  const t = recipe('suv', 'refresh-tidewinder', 0, seed, 'Tidewinder', 1, fit);
  const plain = recipe('suv', 'refresh-tidewinder', 0, seed, 'Tidewinder', 1);
  assert.equal(t.chassis, 'tidewinder');
  assert.equal(t.height, fit.height);
  assert.deepEqual(t.cabin, plain.cabin);
  assert.equal(t.noseDrop, undefined);
});
