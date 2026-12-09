// H4: the RESPAWN spot search and the revive it ends in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { findRespawnSpot, legalSpot, respawnHeading } from '../src/core/respawn.js';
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

// Visual QA 2026-12-09: a respawned car faces along its lane, not the curb.
test('respawn heading follows the lane of the nearest road', () => {
  // One east-west street from (0,0) to (100,0); z grows south (right of east).
  const city = {
    nodes: [{ x: 0, z: 0 }, { x: 100, z: 0 }],
    edges: [{ a: 0, b: 1, ux: 1, uz: 0, length: 100, oneway: false }],
    edgesNear(x, z, r, out) { out.push(0); return out; },
  };
  const near = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 1e-6;
  // South half (right of east): eastbound lane, whatever the car faced.
  assert.ok(near(respawnHeading(city, 50, 2, Math.PI / 2), 0));
  // North half: westbound.
  assert.ok(near(respawnHeading(city, 50, -2, Math.PI / 2), Math.PI));
  // On the line: the way closer to the old heading.
  assert.ok(near(respawnHeading(city, 50, 0, 2.8), Math.PI));
  assert.ok(near(respawnHeading(city, 50, 0, 0.3), 0));
  // A one-way only its own way.
  city.edges[0].oneway = true;
  assert.ok(near(respawnHeading(city, 50, -2, Math.PI), 0));
  // No road in reach: unchanged.
  assert.equal(respawnHeading({ nodes: [], edges: [], edgesNear: (x, z, r, o) => o }, 0, 0, 1.25), 1.25);
});
