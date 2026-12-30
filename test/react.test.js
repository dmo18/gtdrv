// People and drivers answer the player (D 2026-12-30: "the way the NPCs act
// and interact... it feels like you're driving through a ghost town").
// Onlookers: walkers near a stunt landing, a crash, the horn or a slide of the
// player's car stop and turn to it. Drivers: one held up behind the player's
// car, or braking hard for it, sounds the horn. Both are logic and events
// only ('pedWatches', 'carHonk'): no new body, no new draw.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { regionFor } from '../src/world/regions.js';
import { createCollisionWorld, fillCollision, attachLotCollision } from '../src/world/collision.js';
import { createPeds, WATCH_HORN_R, WATCH_CRASH_R, WATCH_IMPACT, WATCH_T } from '../src/systems/peds.js';
import { honkKind, HONK_WAIT, HONK_CLOSE_M, HONK_CLOSE_SPEED } from '../src/systems/traffic.js';
import { createRng, angleDiff } from '../src/core/rng.js';

const city = createMiamiCity(JSON.parse(fs.readFileSync(new URL('../src/world/data/south-beach.json', import.meta.url), 'utf8')), { region: regionFor('south-beach') });
const col = createCollisionWorld();
fillCollision(city, col);
const layer = attachLotCollision(city, col);
for (const l of city.lots) layer.prepare(l.x0, l.z0, l.x1, l.z1);

// A parked car on Ocean Drive with the crowd filled in round it.
function scene() {
  const e = city.edges.filter((x) => x.name === 'Ocean Drive' && !x.ped).sort((a, b) => b.length - a.length)[0];
  const a = city.nodes[e.a];
  const x = a.x + e.ux * e.length * 0.5, z = a.z + e.uz * e.length * 0.5;
  const car = { kind: 'car', x, z, y: 0, vx: 0, vz: 0, heading: 0, speed: 0, slip: 0, spec: { length: 4.5, width: 1.9 } };
  const handlers = {}, emitted = [];
  const held = { horn: false };
  const game = {
    city, collision: col, rng: createRng(9), vehicles: [car], actors: [], time: 0, clock: 13, quality: 1,
    scene: { add() {} }, later: () => {}, input: { held: (k) => !!held[k] },
    events: { on: (k, f) => { (handlers[k] || (handlers[k] = [])).push(f); }, emit: (k, ...a2) => { emitted.push([k, ...a2]); for (const f of handlers[k] || []) f(...a2); } },
    player: { x, z, y: 0, heading: 0, vehicle: car, mode: 'car' },
  };
  const peds = createPeds(game);
  const step = (n) => { for (let i = 0; i < n; i++) { game.time += 1 / 60; peds.fixedUpdate(1 / 60); } };
  const near = (r) => peds.slots.map((s) => s.ped).filter((p) => p.active && Math.hypot(p.x - x, p.z - z) < r);
  // People appear 25 m off and further: wait until two are walking past the car.
  step(60 * 12);
  for (let t = 0; t < 240 && near(WATCH_HORN_R - 3).filter((p) => p.state === 'walking' && p.kind === 'loop').length < 2; t++) step(60);
  return { game, peds, car, held, emitted, step, near, x, z };
}

test('the horn: people walking nearby stop and turn to the car, then walk on', () => {
  const S = scene();
  const walking = S.near(WATCH_HORN_R).filter((p) => p.state === 'walking' && p.kind === 'loop');
  assert.ok(walking.length >= 2, `${walking.length} people walking within ${WATCH_HORN_R} m`);
  S.held.horn = true;
  S.step(1);
  const watch = S.emitted.filter((e) => e[0] === 'pedWatches');
  assert.ok(watch.length >= 1 && watch.length <= walking.length, `${watch.length} of ${walking.length} look`);
  assert.ok(watch.every((e) => e[2] === 'horn'));
  assert.equal(S.peds.watched, watch.length);
  S.step(60);
  for (const [, p] of watch) {
    assert.equal(p.state, 'paused');
    assert.ok(p.speed < 0.2, 'standing');
    const to = Math.atan2(S.z - p.z, S.x - p.x);
    assert.ok(Math.abs(angleDiff(to, p.heading)) < 0.2, 'facing the car');
  }
  // Holding the horn down does not call them again; they walk on when the look is over.
  S.step(60 * (WATCH_T[1] + 2));
  assert.equal(S.emitted.filter((e) => e[0] === 'pedWatches').length, watch.length);
  assert.ok(watch.some(([, p]) => p.state === 'walking' || !p.active), 'walking again');
});

test('a hard crash of the player\'s car draws looks; a tap and another car\'s crash do not', () => {
  const S = scene();
  S.game.events.emit('vehicleImpact', S.car, WATCH_IMPACT - 1);
  S.game.events.emit('vehicleImpact', { x: S.x, z: S.z }, 20);
  assert.equal(S.peds.watched, 0);
  S.game.events.emit('vehicleImpact', S.car, WATCH_IMPACT + 3);
  assert.ok(S.peds.watched >= 1, `${S.peds.watched} onlookers within ${WATCH_CRASH_R} m`);
  assert.ok(S.emitted.some((e) => e[0] === 'pedWatches' && e[2] === 'crash'));
});

test('nobody running, crossing, seated or talking is made to watch, and nobody is added', () => {
  const S = scene();
  const before = S.peds.slots.filter((s) => s.ped.active).length;
  const others = S.near(60).filter((p) => p.state !== 'walking');
  const states = others.map((p) => p.state);
  S.peds.watchAround(S.x, S.z, 60, 'stunt');
  assert.deepEqual(others.map((p) => p.state), states);
  assert.equal(S.peds.slots.filter((s) => s.ped.active).length, before);
});

test('honkKind: held up behind the player, or a close call at speed', () => {
  assert.equal(honkKind(false, 99, 1, 20), 0, 'not the player ahead');
  assert.equal(honkKind(true, HONK_WAIT - 0.1, 20, 0), 0, 'not yet');
  assert.equal(honkKind(true, HONK_WAIT + 0.1, 3, 0), 1, 'blocked');
  assert.equal(honkKind(true, 0, HONK_CLOSE_M - 1, HONK_CLOSE_SPEED + 1), 2, 'a close call');
  assert.equal(honkKind(true, 0, HONK_CLOSE_M + 5, HONK_CLOSE_SPEED + 5), 0, 'room enough');
});
