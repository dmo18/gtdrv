// Busy main roads, calm side streets (D 2026-12-30: "it feels like you're
// driving through a ghost town", then "busier on bigger streets... on smaller
// streets it should be less busy so you don't keep hitting things"). Before
// this the player driving Collins Avenue at 30 mph had the full 14 cars alive
// and saw 0.8 of them on average, none at all 43 percent of the time: the cars
// were spread evenly over every street within 220 m, most behind buildings or
// behind the player. The cap is the same; the cars are where the player meets
// them. Pure: no three.js, no DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { regionFor } from '../src/world/regions.js';
import { createCollisionWorld, fillCollision, attachLotCollision } from '../src/world/collision.js';
import { createTraffic, isArterial, isSmallStreet, streetShare, MAIN_PULL, COLLECTOR_PULL, SMALL_PULL, BEHIND_M } from '../src/systems/traffic.js';
import { stepVehicle } from '../src/entities/vehicle.js';
import { inView } from '../src/core/viewcheck.js';
import { TIERS } from '../src/core/tiers.js';
import { makeFightGame } from './fightgame.js';

const data = JSON.parse(fs.readFileSync(new URL('../src/world/data/south-beach.json', import.meta.url), 'utf8'));
const city = createMiamiCity(data, { region: regionFor('south-beach') });
const collision = createCollisionWorld();
fillCollision(city, collision);
attachLotCollision(city, collision);
if (collision.landmarkLayer) collision.landmarkLayer.warm();

// The nodes of a named street, south to north.
function pathOf(name) {
  const ns = new Set();
  for (const e of city.edges) if (e.name === name) { ns.add(e.a); ns.add(e.b); }
  const path = [];
  for (const n of [...ns].map((i) => city.nodes[i]).sort((a, b) => b.z - a.z)) {
    if (!path.length || Math.hypot(n.x - path[path.length - 1].x, n.z - path[path.length - 1].z) > 20) path.push(n);
  }
  return path;
}

// The player drives `name` at `speed` m/s for `secs` s; each second after the
// first 20: the moving cars in the picture with a clear line to them, within 150 m.
function drive(name, quality, speed, secs) {
  const path = pathOf(name);
  const game = makeFightGame({ city, collision, px: path[0].x, pz: path[0].z });
  game.quality = quality;
  game.clock = 13;
  game.kinds = { car: {}, boat: {}, plane: {}, heli: {}, tank: {} };
  const traffic = createTraffic(game);
  game.systems = [traffic];
  const p = game.player, car = { x: 0, z: 0, y: 0, vx: 0, vz: 0 };
  p.mode = 'car';
  p.vehicle = car;
  let seg = 0, along = 0, n = 0, seen = 0, none = 0, most = 0, farBehind = 0;
  for (let i = 0; i < 60 * secs && seg + 1 < path.length; i++) {
    const a = path[seg], b = path[seg + 1], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    if (along > l) { along -= l; seg++; continue; }
    p.x = car.x = p.walker.x = a.x + ((b.x - a.x) * along) / l;
    p.z = car.z = p.walker.z = a.z + ((b.z - a.z) * along) / l;
    p.heading = Math.atan2(b.z - a.z, b.x - a.x);
    car.vx = Math.cos(p.heading) * speed;
    car.vz = Math.sin(p.heading) * speed;
    along += speed / 60;
    game.time += 1 / 60;
    game.world.time = game.time;
    traffic.fixedUpdate(1 / 60);
    for (const v of game.vehicles) if (v.controls && v.traffic) stepVehicle(v, v.controls, 1 / 60, game.world);
    if (traffic.count > most) most = traffic.count;
    if (i % 60 || i < 60 * 20) continue;
    n++;
    let s = 0;
    for (const v of game.vehicles) {
      if (!v.traffic) continue;
      const dx = v.x - p.x, dz = v.z - p.z, d = Math.hypot(dx, dz);
      if (d < 150 && inView(game, v.x, v.z, 3) && collision.lineClear(p.x, p.z, v.x, v.z)) s++;
      if (d > BEHIND_M + 60 && dx * car.vx + dz * car.vz < -0.5 * d * speed) farBehind++;
    }
    seen += s;
    if (!s) none++;
  }
  return { seen: seen / n, none: none / n, most, farBehind: farBehind / n };
}

test('street classes: main roads pull traffic, small streets shed it', () => {
  const named = (name) => city.edges.filter((e) => e.name === name && !e.ped);
  assert.ok(named('Collins Avenue').filter(isArterial).length > named('Collins Avenue').length * 0.7);
  // Ocean Drive is a collector, never a small street, though much of it is one lane one way.
  for (const e of named('Ocean Drive')) {
    assert.equal(isSmallStreet(e), false);
    assert.equal(streetShare(e), COLLECTOR_PULL);
  }
  for (const e of named('Pennsylvania Avenue')) assert.equal(streetShare(e), SMALL_PULL);
  assert.ok(MAIN_PULL > COLLECTOR_PULL && COLLECTOR_PULL > 1 && SMALL_PULL < 1);
});

test('a drive up Collins Avenue and Ocean Drive at 30 mph meets traffic nearly all the way, within the same cap', () => {
  for (const name of ['Collins Avenue', 'Ocean Drive']) {
    const r = drive(name, 1, 13, 110);
    console.log(`# ${name}, Normal: ${r.seen.toFixed(1)} moving cars in sight on average, none ${Math.round(r.none * 100)}% of the time, ${r.most} alive at most`);
    assert.ok(r.most <= TIERS.Normal.trafficAlive, `${r.most} alive: the cap is not raised`);
    assert.ok(r.seen >= 3, `${r.seen.toFixed(2)} in sight (0.8 before)`);
    assert.ok(r.none <= 0.1, `${Math.round(r.none * 100)}% of seconds with no car in sight (43 to 57% before)`);
    // Nobody lingers far behind the player's car, using up the cap.
    assert.ok(r.farBehind < 0.5, `${r.farBehind.toFixed(2)} cars far behind`);
  }
});

test('the Low tier keeps its eight cars and still meets traffic on a main road', () => {
  const r = drive('Collins Avenue', 0.75, 13, 110);
  console.log(`# Collins Avenue, Low: ${r.seen.toFixed(1)} in sight, none ${Math.round(r.none * 100)}%, ${r.most} alive at most`);
  assert.ok(r.most <= TIERS.Low.trafficAlive, `${r.most} alive on Low`);
  assert.ok(r.seen >= 2, `${r.seen.toFixed(2)} in sight (0.5 before)`);
});

test('a small street stays calm: fewer cars in sight than on a main road', () => {
  const main = drive('Collins Avenue', 1, 13, 110), small = drive('Pennsylvania Avenue', 1, 13, 110);
  console.log(`# Pennsylvania Avenue, Normal: ${small.seen.toFixed(1)} in sight against ${main.seen.toFixed(1)} on Collins Avenue`);
  assert.ok(small.seen < main.seen * 0.6, `${small.seen.toFixed(2)} on the small street, ${main.seen.toFixed(2)} on the main road`);
});
