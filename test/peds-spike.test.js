// The worst single peds step (the 12.8 ms slowsys of the 0.14.0 phone check on
// Downtown), counted in work units instead of milliseconds so it cannot flake:
// body geometry builds inside a step, and map or collision queries per step.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { createMiamiCity } from '../src/world/miami.js';
import { createCollisionWorld, fillCollision, attachLotCollision } from '../src/world/collision.js';
import { createRng } from '../src/core/rng.js';
import { createPeds, LINE_CHECKS_PER_STEP, SPAWN_TRIES_PER_STEP } from '../src/systems/peds.js';
import { PERSON_PALETTES } from '../src/render/personmesh.js';

const DT = 1 / 60;
// Queries of one step at most: LINE_CHECKS_PER_STEP sidewalk lines of up to
// about 200 m (a probe every 6 m, two tests each), the placement tries (ten
// sight lines each) and one collision query per walking ped. Generous: the
// count is a bound on work, a regression would add a per-step sweep.
const QUERY_BOUND = LINE_CHECKS_PER_STEP * 2 * 40 + SPAWN_TRIES_PER_STEP * 12 + 40;

function setup() {
  const data = JSON.parse(fs.readFileSync(new URL('../src/world/data/miami-downtown.json', import.meta.url), 'utf8'));
  const city = createMiamiCity(data, { region: 'miami-downtown' });
  const col = createCollisionWorld();
  fillCollision(city, col);
  const layer = attachLotCollision(city, col);
  // The renderer's tile job fills the lot cells ahead of play (realcity.js).
  for (const l of city.lots) layer.prepare(l.x0, l.z0, l.x1, l.z1);
  const jobs = [];
  const sp = city.startView.spawn;
  const game = {
    city, collision: col, rng: createRng(5), vehicles: [], actors: [], time: 0, clock: 13, quality: 1,
    scene: { add() {} }, later: (f) => jobs.push(f),
    player: { x: sp.x, z: sp.z, y: 0, heading: 0, vehicle: null }, events: { emit() {}, on() {} },
  };
  return { game, city, col, jobs };
}

// Counts every geometry the body builder makes (it sets attributes on each).
let builds = 0;
const realSet = THREE.BufferGeometry.prototype.setAttribute;
THREE.BufferGeometry.prototype.setAttribute = function counted(...a) {
  builds++;
  return realSet.apply(this, a);
};

test('the person bodies are built in the later queue, never inside a peds step', () => {
  const { game, city, col, jobs } = setup();
  const peds = createPeds(game);
  assert.equal(jobs.length, PERSON_PALETTES.length * 2, 'one job a look and level');
  assert.equal(builds, 0, 'nothing is built while the system is made');
  for (const j of jobs) j();
  assert.ok(builds > 0, 'the queued jobs build the bodies');
  const built = builds;

  // Count the map and collision queries of each step.
  let q = 0;
  for (const k of ['inBuilding', 'onRoad', 'lotAt', 'isLand']) {
    const f = city[k];
    city[k] = (...a) => { q++; return f.apply(city, a); };
  }
  for (const k of ['lineClear', 'resolveCircle']) {
    const f = col[k];
    col[k] = (...a) => { q++; return f.apply(col, a); };
  }
  let worstQ = 0, ang = 0;
  const sp = city.startView.spawn;
  for (let i = 0; i < 60 * 150; i++) {
    game.player.x += Math.cos(ang) * 20 * DT;
    game.player.z += Math.sin(ang) * 20 * DT;
    if (i % 600 === 599) ang += 1.1;
    if (i === 60 * 90) { game.player.x = sp.x + 400; game.player.z = sp.z - 300; } // a teleport: the crowd refills
    q = 0;
    peds.fixedUpdate(DT);
    if (q > worstQ) worstQ = q;
  }
  assert.ok(peds.count > 4, `a crowd stands (${peds.count})`);
  assert.equal(builds, built, 'no body geometry built inside a step');
  assert.ok(worstQ <= QUERY_BOUND, `worst step ${worstQ} queries, bound ${QUERY_BOUND}`);
});
