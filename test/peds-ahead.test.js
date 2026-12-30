// People where the player looks (D 2026-12-30: "it feels like you're driving
// through a ghost town"). Driving Ocean Drive at 30 mph on the Low tier, 12
// people were alive and 1.8 of them in sight: they stood all round the car.
// From a moving car the people are now put ahead and those left behind give
// up their place; the number alive is still the tier's row. Pure logic with
// the node stand-ins the other peds tests use.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { regionFor } from '../src/world/regions.js';
import { createCollisionWorld, fillCollision, attachLotCollision } from '../src/world/collision.js';
import { createPeds, RECYCLE_BEHIND } from '../src/systems/peds.js';
import { createRng } from '../src/core/rng.js';
import { inView } from '../src/core/viewcheck.js';
import { TIERS } from '../src/core/tiers.js';

const city = createMiamiCity(JSON.parse(fs.readFileSync(new URL('../src/world/data/south-beach.json', import.meta.url), 'utf8')), { region: regionFor('south-beach') });
const col = createCollisionWorld();
fillCollision(city, col);
const layer = attachLotCollision(city, col);
for (const l of city.lots) layer.prepare(l.x0, l.z0, l.x1, l.z1);

function pathOf(name) {
  const ns = new Set();
  for (const e of city.edges) if (e.name === name) { ns.add(e.a); ns.add(e.b); }
  const path = [];
  for (const n of [...ns].map((i) => city.nodes[i]).sort((a, b) => b.z - a.z)) {
    if (!path.length || Math.hypot(n.x - path[path.length - 1].x, n.z - path[path.length - 1].z) > 20) path.push(n);
  }
  return path;
}

// The player's car goes up `name` at `speed` m/s (0: parked at its south end).
function drive(name, quality, speed, secs) {
  const path = pathOf(name);
  const car = { kind: 'car', x: 0, z: 0, y: 0, vx: 0, vz: 0, heading: 0, speed, spec: { length: 4.5, width: 1.9 } };
  const game = {
    city, collision: col, rng: createRng(5), vehicles: [car], actors: [], time: 0, clock: 13, quality,
    scene: { add() {} }, later: () => {}, events: { emit() {}, on() {} },
    player: { x: path[0].x, z: path[0].z, y: 0, heading: 0, vehicle: car, mode: 'car' },
  };
  const peds = createPeds(game), p = game.player;
  let seg = 0, along = 0, n = 0, seen = 0, most = 0, farBehind = 0;
  for (let i = 0; i < 60 * secs && seg + 1 < path.length; i++) {
    const a = path[seg], b = path[seg + 1], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    if (along > l) { along -= l; seg++; continue; }
    p.x = car.x = a.x + ((b.x - a.x) * along) / l;
    p.z = car.z = a.z + ((b.z - a.z) * along) / l;
    p.heading = car.heading = Math.atan2(b.z - a.z, b.x - a.x);
    car.vx = Math.cos(p.heading) * speed;
    car.vz = Math.sin(p.heading) * speed;
    along += speed / 60;
    game.time += 1 / 60;
    peds.fixedUpdate(1 / 60);
    if (i % 60 || i < 60 * 15) continue;
    n++;
    let alive = 0;
    for (const s of peds.slots) {
      const q = s.ped;
      if (!q.active) continue;
      alive++;
      const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
      if (d < 100 && inView(game, q.x, q.z, 1) && col.lineClear(p.x, p.z, q.x, q.z)) seen++;
      if (speed > 0 && d > RECYCLE_BEHIND + 30 && dx * car.vx + dz * car.vz < -0.6 * d * speed) farBehind++;
    }
    if (alive > most) most = alive;
  }
  return { seen: seen / n, most, farBehind: farBehind / n };
}

test('driving Ocean Drive on Low: the same twelve people at most, twice as many in sight', () => {
  const r = drive('Ocean Drive', 0.75, 13, 100);
  console.log(`# Ocean Drive, Low, 30 mph: ${r.seen.toFixed(1)} people in sight, ${r.most} alive at most`);
  assert.ok(r.most <= TIERS.Low.peopleAlive, `${r.most} alive on Low`);
  assert.ok(r.seen >= 3, `${r.seen.toFixed(2)} in sight (1.8 before)`);
  assert.ok(r.farBehind < 1, `${r.farBehind.toFixed(2)} people far behind the car`);
});

test('driving Collins Avenue on Normal: within the tier row, more in sight than before', () => {
  const r = drive('Collins Avenue', 1, 13, 100);
  console.log(`# Collins Avenue, Normal, 30 mph: ${r.seen.toFixed(1)} people in sight, ${r.most} alive at most`);
  assert.ok(r.most <= TIERS.Normal.peopleAlive, `${r.most} alive on Normal`);
  assert.ok(r.seen >= 4.4, `${r.seen.toFixed(2)} in sight (4.2 before)`);
});

test('a parked car changes nothing: people stay all round it', () => {
  const r = drive('Ocean Drive', 1, 0, 40);
  assert.ok(r.most > 8, `${r.most} alive round a parked car`);
  assert.equal(r.farBehind, 0);
});
