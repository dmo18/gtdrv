// A walker in the road (0.48.1, D's report: "a fire truck ran me over"):
// traffic, a fire truck on call with its siren included, stops for the
// player on foot instead of driving through them, waits without giving up
// (no swing round, no "stuck"), and drives on once they step aside. A walker
// who steps out too close to stop for is still hit: knocked over, not hurt.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCity, lanePoint } from '../src/world/citygen.js';
import { createCollisionWorld } from '../src/world/collision.js';
import { createVehicle, stepVehicle } from '../src/entities/vehicle.js';
import { createRng } from '../src/core/rng.js';
import { createDriver, placeDriver, driveStep } from '../src/systems/traffic.js';

const DT = 1 / 60;
const city = generateCity();
const collision = createCollisionWorld();
for (const b of city.buildings) collision.addBox(b.x0, b.z0, b.x1, b.z1, b.h, b.kind);
const extAt = (n, e) => (e.horizontal ? n.hx : n.hz);

function makeCar(spec, edgeId, from, d, speed) {
  const rng = createRng(7);
  const v = createVehicle(spec, 0, 0, 0, rng);
  const dr = createDriver(city, rng);
  placeDriver(dr, v, edgeId, from, d, 0);
  v.vx = Math.cos(v.heading) * speed;
  v.vz = Math.sin(v.heading) * speed;
  v.speed = speed;
  v.ai = dr;
  v.driver = dr;
  return v;
}

function run(v, walker, seconds, onStep) {
  const world = { collision, city, time: 0 };
  const ctx = { time: 0, vehicles: [v], walker };
  for (let k = 0; k < Math.round(seconds / DT); k++) {
    world.time += DT;
    ctx.time = world.time;
    stepVehicle(v, v.controls, DT, world);
    if (onStep) onStep();
    driveStep(v.ai, v, DT, ctx);
  }
}

const longEdge = () => {
  const list = city.edges.filter((e) => !e.causeway && !e.avenue && e.length > 90);
  list.sort((a, b) => Math.hypot(city.nodes[a.a].x, city.nodes[a.a].z) - Math.hypot(city.nodes[b.a].x, city.nodes[b.a].z));
  return list[0];
};

for (const spec of ['sedan', 'firetruck']) {
  test(`a ${spec}${spec === 'firetruck' ? ' on call' : ''} stops for a walker standing in its lane and goes on once they step aside`, () => {
    const e = longEdge();
    const from = e.a;
    const d0 = extAt(city.nodes[from], e) + 4;
    const v = makeCar(spec, e.id, from, d0, 12);
    if (spec === 'firetruck') { v.siren = true; v.onCall = true; }
    const p = lanePoint(city, e, from, d0 + 40, 0);
    const walker = { x: p.x, z: p.z, y: 0 };
    let closest = Infinity;
    const gapNow = () => Math.hypot(walker.x - v.x, walker.z - v.z) - v.spec.length / 2;
    run(v, walker, 12, () => { closest = Math.min(closest, gapNow()); });
    assert.ok(closest > 1.5, `came within ${closest.toFixed(2)} m of the walker`);
    assert.ok(Math.abs(v.speed) < 0.3, `still moving at ${v.speed.toFixed(2)}`);
    // Waits for them (no swing round them, not marked stuck) ...
    run(v, walker, 25, () => { closest = Math.min(closest, gapNow()); });
    assert.ok(closest > 1.5, `crept within ${closest.toFixed(2)} m while waiting`);
    assert.equal(v.ai.stuck, false);
    assert.equal(v.ai.mode, 0, 'no swing round a person');
    // ... and drives on once they step onto the sidewalk.
    walker.x += Math.cos(p.heading + Math.PI / 2) * -8;
    walker.z += Math.sin(p.heading + Math.PI / 2) * -8;
    const x0 = v.x, z0 = v.z;
    run(v, walker, 6);
    assert.ok(Math.hypot(v.x - x0, v.z - z0) > 15, 'drove on');
  });
}

test('a walker on the sidewalk beside the lane does not stop traffic', () => {
  const e = longEdge();
  const from = e.a;
  const d0 = extAt(city.nodes[from], e) + 4;
  const v = makeCar('sedan', e.id, from, d0, 10);
  const p = lanePoint(city, e, from, d0 + 30, 0);
  const side = p.heading + Math.PI / 2; // right of travel
  const walker = { x: p.x + Math.cos(side) * 4.5, z: p.z + Math.sin(side) * 4.5, y: 0 };
  const x0 = v.x, z0 = v.z;
  run(v, walker, 6);
  assert.ok(Math.hypot(v.x - x0, v.z - z0) > 35, 'drove past');
});

// Too close to stop for: the walker is knocked over (a tumble and a get-up),
// never hurt, in the default cannot-die mode (it used to pass through them).
test('cannot-die mode: a truck that runs into the walker knocks them down, no damage, and they get up', async () => {
  const { RULES } = await import('../src/core/weapons.js');
  const { damage, setPush, DOWN_T, GETUP_T } = await import('../src/systems/combat.js');
  const { makeFightGame } = await import('./fightgame.js');
  const before = RULES.invulnerable;
  RULES.invulnerable = true;
  try {
    const game = makeFightGame();
    const w = game.player.walker;
    w.actor = true;
    if (!game.actors.includes(w)) game.actors.push(w);
    const hp = w.hp;
    const downs = [];
    game.events.on('down', (d) => downs.push(d.target));
    const truck = createVehicle('firetruck', w.x - 6, w.z, 0, createRng(3));
    truck.vx = 15;
    setPush(4, 0);
    damage(game, w, 50, truck, 'ram');
    assert.equal(w.life, 'down', 'knocked over');
    assert.equal(w.hp, hp, 'not hurt');
    assert.deepEqual(downs, [w]);
    // A bullet in the same mode still does nothing.
    for (let i = 0; i < Math.round((DOWN_T + GETUP_T + 0.5) * 60); i++) game.combat.fixedUpdate(DT);
    assert.equal(w.life, 'ok', 'back on their feet');
    damage(game, w, 50, truck, 'bullet');
    assert.equal(w.life, 'ok');
    assert.equal(w.hp, hp);
  } finally {
    RULES.invulnerable = before;
  }
});
