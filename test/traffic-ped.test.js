// Ambient traffic keeps off the walking-only streets (edges with ped:
// true: Espanola Way, Lincoln Road). A traffic car drove onto Espanola
// Way and hit the walking courier in D2's foot leg. Crew cars, street
// encounters and the GPS already kept off them; traffic now does too,
// without a junction turning into a trap: a road whose only way on is a
// walking street turns the car round.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { regionFor } from '../src/world/regions.js';
import { canDrive } from '../src/world/citygen.js';
import { createCollisionWorld, fillCollision, attachLotCollision } from '../src/world/collision.js';
import { createDriver, placeDriver, driveStep, createTraffic, deadEndAhead, roadEndAhead } from '../src/systems/traffic.js';
import { createVehicle, stepVehicle, collideVehicles } from '../src/entities/vehicle.js';
import { createRng } from '../src/core/rng.js';
import { makeFightGame } from './fightgame.js';

const DT = 1 / 60;
const read = (id) => JSON.parse(fs.readFileSync(new URL('../src/world/data/' + id + '.json', import.meta.url), 'utf8'));
const cities = new Map();
function cityOf(id) {
  let c = cities.get(id);
  if (!c) {
    const city = createMiamiCity(read(id), { region: regionFor(id) });
    const collision = createCollisionWorld();
    fillCollision(city, collision);
    attachLotCollision(city, collision);
    c = { city, collision };
    cities.set(id, c);
  }
  return c;
}
const otherEnd = (e, from) => (e.a === from ? e.b : e.a);
const PED_REGIONS = ['south-beach', 'miami-beach'];

// Approaches (edge, from) on a road whose far node leads on, legally, only onto walking streets.
function pedOnlyEnds(city) {
  const out = [];
  for (const e of city.edges) {
    if (e.ped) continue;
    for (const from of [e.a, e.b]) {
      if (!canDrive(e, from)) continue;
      const node = otherEnd(e, from);
      let road = false, ped = false;
      for (const id of city.nodes[node].edges) {
        if (id === e.id || !canDrive(city.edges[id], node)) continue;
        if (city.edges[id].ped) ped = true;
        else road = true;
      }
      if (ped && !road) out.push({ edge: e.id, from, node });
    }
  }
  return out;
}

test('no traffic driver picks a walking-only street at any junction (south-beach, miami-beach)', () => {
  for (const id of PED_REGIONS) {
    const { city } = cityOf(id);
    let tried = 0, offered = 0, onto = 0;
    for (const e of city.edges) {
      if (e.ped) continue;
      for (const from of [e.a, e.b]) {
        if (!canDrive(e, from)) continue;
        const node = otherEnd(e, from);
        let pedOut = false;
        for (const q of city.nodes[node].edges) if (q !== e.id && city.edges[q].ped && canDrive(city.edges[q], node)) pedOut = true;
        if (pedOut) offered++;
        for (let s = 0; s < (pedOut ? 24 : 2); s++) {
          const dr = createDriver(city, createRng(7919 * s + 2 * e.id + (from === e.a ? 0 : 1)));
          dr.offWalks = true; // an ambient traffic car (createTraffic sets it)
          placeDriver(dr, null, e.id, from, 1);
          tried++;
          if (city.edges[dr.e1].ped || city.edges[dr.e2].ped) onto++;
        }
      }
    }
    assert.ok(offered >= 10, `${id}: ${offered} approaches with a walking street on offer`);
    assert.equal(onto, 0, `${id}: ${onto} of ${tried} drivers headed onto a walking-only street`);
  }
});

test('a road whose only way on is a walking street counts as ending there for traffic (the shared dead end check is unchanged)', () => {
  for (const id of PED_REGIONS) {
    const { city } = cityOf(id);
    const ends = pedOnlyEnds(city);
    assert.ok(ends.length >= 1, `${id}: ${ends.length} roads ending in a walking street`);
    for (const { edge, from } of ends) assert.equal(roadEndAhead(city, edge, from), 1, `${id} ${city.edges[edge].name}`);
  }
  // Lincoln Court (miami-beach): a barricade at one end, Lincoln Road at the other.
  const { city } = cityOf('miami-beach');
  const lc = city.edges.find((e) => e.name === 'Lincoln Court' && !e.ped);
  assert.ok(lc, 'Lincoln Court');
  const toWalk = city.nodes[lc.a].edges.some((i) => city.edges[i].ped) ? lc.b : lc.a; // leaving from the barricade end
  assert.equal(deadEndAhead(city, lc.id, toWalk), 0, 'the shared check: Lincoln Road leads on');
  assert.equal(roadEndAhead(city, lc.id, toWalk), 1, 'for traffic: it ends');
});

test('a car on a road whose only way on is a walking street turns round there and drives on (never onto it)', () => {
  let cases = 0;
  for (const id of PED_REGIONS) {
    const { city, collision } = cityOf(id);
    for (const { edge, from, node } of pedOnlyEnds(city)) {
      const e = city.edges[edge];
      for (const spec of ['sedan', 'van']) {
        const rng = createRng(31 + edge);
        const v = createVehicle(spec, 0, 0, 0, rng);
        const dr = createDriver(city, rng);
        dr.offWalks = true;
        placeDriver(dr, v, edge, from, Math.min(10, e.length / 3), 0);
        v.ai = v.driver = dr;
        assert.equal(dr.e1, edge, `${id} ${e.name}: the way on is back`);
        const world = { collision, city, time: 0 };
        const ctx = { time: 0, vehicles: [v] };
        let onPed = 0, turned = false, dist = 0, px = v.x, pz = v.z;
        // 90 s (was 60): a signal's cycle is up to 80 s, so a car that turns
        // round and meets a fresh red waits up to about 40 s (2026-12-13:
        // Jefferson Avenue at 16th Street, 35 s, after the slice grew south
        // and the edge ids that seed each case moved).
        for (let k = 0; k < 60 * 90; k++) {
          world.time += DT;
          ctx.time = world.time;
          stepVehicle(v, v.controls, DT, world);
          driveStep(dr, v, DT, ctx);
          if (city.edges[dr.e0].ped || city.edges[dr.e1].ped) onPed++;
          if (dr.e0 === edge && dr.f0 === node) turned = true;
          dist += Math.hypot(v.x - px, v.z - pz);
          px = v.x;
          pz = v.z;
        }
        cases++;
        assert.equal(onPed, 0, `${id} ${e.name} ${spec}: steps headed onto a walking street`);
        assert.ok(turned, `${id} ${e.name} ${spec}: turned round`);
        assert.ok(!dr.stuck && dist > 250, `${id} ${e.name} ${spec}: drove ${dist.toFixed(0)} m, stuck ${dr.stuck}`);
      }
    }
  }
  assert.ok(cases >= 8, `${cases} cases`);
});

test('traffic around the walking streets never spawns on or drives onto one, and keeps its density on the roads', () => {
  for (const id of PED_REGIONS) {
    const { city, collision } = cityOf(id);
    // The middle of each walking street's first and longest pieces, by name.
    const spots = [];
    for (const name of ['Lincoln Road', 'Española Way', 'Espanola Way']) {
      const es = city.edges.filter((e) => e.ped && e.name === name).sort((a, b) => b.length - a.length);
      if (!es.length) continue;
      const e = es[0], a = city.nodes[e.a];
      spots.push([a.x + (e.ux * e.length) / 2, a.z + (e.uz * e.length) / 2]);
    }
    assert.ok(spots.length >= 2, `${id}: ${spots.length} walking streets`);
    let onPed = 0, sum = 0, n = 0;
    for (const [px, pz] of spots) {
      const game = makeFightGame({ city, collision, px, pz, seed: 5 });
      game.quality = 1;
      game.clock = 13;
      const traffic = createTraffic(game);
      for (let i = 0; i < 60 * 60; i++) {
        game.time += DT;
        game.world.time = game.time;
        traffic.fixedUpdate(DT);
        const vs = game.vehicles;
        for (const v of vs) if (v.controls && v.traffic) stepVehicle(v, v.controls, DT, game.world);
        for (let p = 0; p < vs.length; p++) for (let q = p + 1; q < vs.length; q++) collideVehicles(vs[p], vs[q]);
        let here = 0;
        for (const v of traffic.cars) if (v.ai && v.ai.e0 >= 0 && (city.edges[v.ai.e0].ped || city.edges[v.ai.e1].ped)) here++;
        onPed += here;
        if (i >= 60 * 20) { sum += traffic.count - here; n++; }
      }
    }
    assert.equal(onPed, 0, `${id}: ${onPed} car-steps on or headed onto a walking street`);
    // The cap at quality 1 is 14: the spawns that went onto walking streets now fill the roads.
    assert.ok(sum / n >= 13.5, `${id}: ${(sum / n).toFixed(2)} cars on the roads on average`);
  }
});
