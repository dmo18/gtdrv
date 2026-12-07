// A fast drive north on South Beach (0.18.0 phone report: "slowest part:
// traffic 31.8 ms in one call" at 97 mph). The traffic spawn's look from the
// player to each spawn spot (and the jammed car's look) asked lineClear, which
// fills every lazy collision cell on a 90 to 220 m line: lots dressed, sea
// wall cells made, ten to thirty a step in new streets. Now the look asks
// lineClearTry (fills nothing) and a line over cold cells is warmed a few
// pieces a step (counted, not timed). Pure: no three.js, no DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { regionFor } from '../src/world/regions.js';
import { createCollisionWorld, fillCollision, attachLotCollision } from '../src/world/collision.js';
import { createTraffic, WARM_PIECES_PER_STEP } from '../src/systems/traffic.js';
import { stepVehicle } from '../src/entities/vehicle.js';
import { createRng } from '../src/core/rng.js';
import { makeFightGame } from './fightgame.js';

const data = JSON.parse(fs.readFileSync(new URL('../src/world/data/south-beach.json', import.meta.url), 'utf8'));
const city = createMiamiCity(data, { region: regionFor('south-beach') });
function world() {
  const collision = createCollisionWorld();
  fillCollision(city, collision);
  attachLotCollision(city, collision);
  if (collision.landmarkLayer) collision.landmarkLayer.warm();
  return collision;
}
// Work the lazy layers have done so far: lots dressed, sea wall raw cells, cells filled.
function work(col) {
  const lot = col.lotLayer, edges = col.layerNamed('edges'), props = col.layerNamed('props');
  return {
    pieces: lot.cache.stats.dressed + lot.stats.lots + (edges ? edges.stats.cells : 0) + (props ? props.stats.cells : 0),
    cells: lot.stats.cells + (props ? props.stats.made : 0),
  };
}
// Collins Avenue from 5th Street north: its nodes, south to north (north is -z).
const ns = new Set();
for (const e of city.edges) if (e.name === 'Collins Avenue') { ns.add(e.a); ns.add(e.b); }
const path = [];
for (const n of [...ns].map((i) => city.nodes[i]).sort((a, b) => b.z - a.z)) if (!path.length || n.z < path[path.length - 1].z - 20) path.push(n);

test('lineClearTry fills no lazy cell and agrees with lineClear wherever it answers; warmLine fills a piece at a time', () => {
  const col = world(), ref = world();
  const rng = createRng(17);
  let unknown = 0, answered = 0;
  for (let k = 0; k < 400; k++) {
    const n = path[rng.int(0, path.length - 1)];
    const a = rng.next() * Math.PI * 2, r = 90 + rng.next() * 130;
    const x0 = n.x, z0 = n.z, x1 = x0 + Math.cos(a) * r, z1 = z0 + Math.sin(a) * r;
    const before = work(col);
    const t = col.lineClearTry(x0, z0, x1, z1);
    assert.deepEqual(work(col), before, 'the try fills nothing');
    const truth = ref.lineClear(x0, z0, x1, z1);
    if (t < 0) {
      unknown++;
      // Warmed a piece at a time, then known, and the same as lineClear.
      let calls = 0;
      for (;;) {
        const w0 = work(col).pieces;
        const n1 = col.warmLine(x0, z0, x1, z1, 1);
        assert.ok(n1 <= 1);
        assert.ok(work(col).pieces - w0 <= 2, 'one piece: one lot (dressed and shaped), one sea wall cell or one cell');
        if (!n1) break;
        assert.ok(++calls < 2000);
      }
      const t2 = col.lineClearTry(x0, z0, x1, z1);
      assert.notEqual(t2, -1, 'known once warmed');
      assert.equal(t2 === 1, truth);
    } else {
      answered++;
      assert.equal(t === 1, truth, `line ${k}`);
    }
  }
  assert.ok(unknown > 10 && answered > 10, `${unknown} unknown, ${answered} answered`);
});

test('fast drive north (44 m/s): a traffic step fills at most a few lazy collision pieces, and traffic stays as dense', () => {
  const collision = world();
  const game = makeFightGame({ city, collision, px: path[0].x, pz: path[0].z });
  game.quality = 1;
  game.clock = 13;
  game.kinds = { car: {}, boat: {}, plane: {}, heli: {}, tank: {} };
  const traffic = createTraffic(game);
  game.systems = [traffic];
  const p = game.player;
  let seg = 0, along = 0, most = 0, mostCars = 0, sumCars = 0, steps = 0;
  for (let i = 0; i < 60 * 70 && seg + 1 < path.length; i++) {
    const a = path[seg], b = path[seg + 1], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    if (along > l) { along -= l; seg++; continue; }
    p.x = p.walker.x = a.x + ((b.x - a.x) * along) / l;
    p.z = p.walker.z = a.z + ((b.z - a.z) * along) / l;
    p.heading = Math.atan2(b.z - a.z, b.x - a.x);
    along += 44 / 60;
    game.time += 1 / 60;
    game.world.time = game.time;
    const w0 = work(collision).pieces;
    traffic.fixedUpdate(1 / 60);
    const d = work(collision).pieces - w0;
    if (d > most) most = d;
    for (const v of game.vehicles) if (v.controls && v.traffic) stepVehicle(v, v.controls, 1 / 60, game.world);
    if (traffic.count > mostCars) mostCars = traffic.count;
    sumCars += traffic.count;
    steps++;
  }
  console.log(`# fast drive: most lazy pieces in a traffic step ${most}, cars at most ${mostCars}, on average ${(sumCars / steps).toFixed(2)}, warm ${JSON.stringify(traffic.warmStats)}`);
  assert.ok(steps > 60 * 50, `${steps} steps driven`);
  // A piece: one lot dressed (counted twice: dressed and shaped), a sea wall raw cell, a cell of props.
  assert.ok(most <= 2 * WARM_PIECES_PER_STEP, `${most} lazy collision pieces in one traffic step`);
  assert.ok(traffic.warmStats.unknown > 0 && traffic.warmStats.filled > 0, JSON.stringify(traffic.warmStats));
  // The cap on the real map at quality 1 is 14: spawns still keep up at 44 m/s.
  assert.ok(mostCars >= 10, `${mostCars} cars at most`);
  assert.ok(sumCars / steps >= 6, `${(sumCars / steps).toFixed(1)} cars on average`);
});
