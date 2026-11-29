// H4: the RESPAWN spot search and the revive it ends in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { findRespawnSpot, legalSpot } from '../src/core/respawn.js';
import { createCollisionWorld } from '../src/world/collision.js';
import { createEvents } from '../src/core/events.js';
import { createInput } from '../src/core/input.js';
import { createWalker } from '../src/entities/onfoot.js';
import { createCombat } from '../src/systems/combat.js';

// Sea for x > 100, a building 20..60 by 20..60, a road along z in [-5, 5].
const fakeCity = () => ({
  isLand: (x) => x < 100,
  mainShore: (x) => 100 - x,
  shoreDist: (x) => 100 - x,
  isGround: (x) => x < 100,
  onRoad: (x, z) => x < 98 && Math.abs(z) <= 5,
  inBuilding: (x, z, m = 0) => x > 20 - m && x < 60 + m && z > 20 - m && z < 60 + m,
});

test('respawn spot: foot lands on a road or sidewalk near the last spot, never in a building or the sea', () => {
  const city = fakeCity();
  const collision = createCollisionWorld();
  const out = { x: 0, z: 0, ok: false };
  findRespawnSpot(city, collision, 40, 40, 'foot', out);
  assert.ok(out.ok);
  assert.ok(!city.inBuilding(out.x, out.z, 0.6), 'not in a building');
  assert.ok(legalSpot(city, collision, out.x, out.z, 'foot'));
  assert.ok(Math.hypot(out.x - 40, out.z - 40) < 40, 'near the last spot');
  findRespawnSpot(city, collision, 140, 0, 'foot', out);
  assert.ok(out.ok && city.isLand(out.x, out.z) && city.mainShore(out.x, out.z) >= 2, 'out of the sea');
});

test('respawn spot: car goes to a road clear of props, boat to open water', () => {
  const city = fakeCity();
  const collision = createCollisionWorld();
  const out = { x: 0, z: 0, ok: false };
  collision.addBox(-2, -2, 2, 2, 3);
  findRespawnSpot(city, collision, 40, 40, 'car', out);
  assert.ok(out.ok && city.onRoad(out.x, out.z));
  findRespawnSpot(city, collision, 0, 0, 'car', out);
  assert.ok(out.ok && !collision.resolveCircle(out.x, out.z, 2.4, 0).hit, 'clear of the prop');
  findRespawnSpot(city, collision, 50, 0, 'boat', out, 200);
  assert.ok(out.ok && city.shoreDist(out.x, out.z) < -6);
  findRespawnSpot(city, collision, 200, 0, 'boat', out);
  assert.ok(out.ok && out.x === 200 && out.z === 0, 'afloat boat stays');
});

test('respawn spot: nothing legal in reach reports not ok at the input point', () => {
  const city = fakeCity();
  const out = { x: 0, z: 0, ok: true };
  findRespawnSpot(city, createCollisionWorld(), 500, 0, 'foot', out, 30);
  assert.equal(out.ok, false);
  assert.equal(out.x, 500);
});

test('revive: full health, knock-down cleared, respawn event fires once (fade, heat reset)', () => {
  const collision = createCollisionWorld();
  const city = { nodes: [{ id: 0, x: 0, z: 0 }], spawn: { x: 0, z: 0, heading: 0 }, isGround: () => true };
  const walker = createWalker(10, 10, 0);
  const g = {
    events: createEvents(), collision, city, world: { collision, city }, seaY: -0.6,
    vehicles: [], actors: [], time: 0,
    player: { mode: 'foot', vehicle: null, walker, x: 10, z: 10, y: 0, health: 100, wanted: 0 },
    input: createInput(),
  };
  createCombat(g, { seed: 3 });
  walker.hp = 7;
  walker.life = 'down';
  let fired = 0;
  g.events.on('respawn', () => fired++);
  g.combat.reviveAt(30, 4);
  assert.equal(walker.hp, walker.maxHp);
  assert.equal(walker.life, 'ok');
  assert.equal(walker.x, 30);
  assert.equal(walker.z, 4);
  assert.equal(g.player.health, walker.maxHp);
  assert.equal(fired, 1);
});
