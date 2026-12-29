// A pier's deck is ground (D's 0.58.108 report, flags 28 and 31: the car sank
// through the dock at Lummus Landing onto the sea floor under it).
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { groundFn, PIER_TOP, SEA_LEVEL } from '../src/world/ground.js';
import { createVehicle, stepVehicle } from '../src/entities/vehicle.js';
import { createWalker, stepWalker } from '../src/entities/onfoot.js';
import { createCollisionWorld, fillEdgeCollision } from '../src/world/collision.js';

const city = regionCity('south-beach');
const g = groundFn(city), DT = 1 / 60;

test('the ground on every pier is its deck, from the sand to the far end', () => {
  assert.ok(city.piers.length >= 4);
  for (const p of city.piers) {
    let wet = 0;
    for (let i = 0; i <= 40; i++) for (let j = 0; j <= 4; j++) {
      const x = p.x0 + (p.x1 - p.x0) * i / 40, z = p.z0 + (p.z1 - p.z0) * j / 4;
      if (city.shoreDist(x, z) < 0) wet++;
      if (city.shoreDist(x, z) < 0) assert.equal(g(x, z), PIER_TOP, `${p.label} at ${x.toFixed(1)}, ${z.toFixed(1)}`);
    }
    assert.ok(wet > 20, `${p.label} stands over water`);
  }
  const p = city.piers[0];
  assert.ok(g(p.x1 + 3, (p.z0 + p.z1) / 2) < SEA_LEVEL, 'the sea is still deep beside it');
});

test('a car driven out along the pier stays on the deck, and its rails hold it', () => {
  const p = city.piers.find((q) => q.label === 'Lummus Landing'), z = (p.z0 + p.z1) / 2;
  const collision = createCollisionWorld();
  fillEdgeCollision(city, collision);
  const world = { city, collision };
  for (const lean of [0, 0.25]) {
    const v = createVehicle('midsize', p.x0 - 12, z, 0);
    for (let i = 0; i < 60 * 14; i++) {
      stepVehicle(v, { throttle: 0.5, brake: 0, steer: v.x > p.x0 + 14 ? lean : 0, handbrake: false }, DT, world);
      if (v.x < p.x0 + 4) continue;
      assert.ok(v.y > PIER_TOP - 0.05, `step ${i}: the car is at y ${v.y.toFixed(2)}, x ${v.x.toFixed(1)}, z ${v.z.toFixed(1)}`);
      assert.equal(v.wade, 0);
    }
    assert.ok(v.x > p.x0 + 14, `it got onto the deck (x ${v.x.toFixed(1)})`);
  }
});

test('a person walks the pier on its deck', () => {
  const p = city.piers[0], w = createWalker(p.x0 + 20, (p.z0 + p.z1) / 2, 0);
  for (let i = 0; i < 120; i++) stepWalker(w, { moveX: 1, moveY: 0 }, DT, { city, collision: createCollisionWorld() });
  assert.ok(Math.abs(w.y - PIER_TOP) < 1e-6, `feet at ${w.y}`);
});
