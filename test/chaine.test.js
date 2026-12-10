// Work package 12 of docs/DESIGN_PLAY.md: chain E, Low Tide
// (src/world/sbchaine.js, src/systems/storychaine.js) on the real South
// Beach map with a fake game (no document, no scene): the real story host,
// the real crew system with boats as crew craft, real boat physics and the
// mission ramps of a stunts stand-in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { planFronts } from '../src/world/sbfronts.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';
import { createRng } from '../src/core/rng.js';
import { createHeat } from '../src/core/heat.js';
import { MAX_TEXT, RETRY_TIME } from '../src/core/mission.js';
import { MISSION_BY_ID } from '../src/world/sbstory.js';
import { regionFor } from '../src/world/regions.js';
import { createCollisionWorld } from '../src/world/collision.js';
import { createBoat, stepBoat, collideBoats } from '../src/entities/boat.js';
import {
  chainELines, e1Layout, e2Layout, e3Layout, kioskStart, crateAt, onBar, isSea, shoreX,
  waveAt, waveStart, ferryRestartHealth, ferryDamage, ferryAt, waveSpawn, WAVES, WAVE_S, WAVE_COUNT,
  FERRY_HEALTH, FERRY_FLOOR, E1_NEED, E1_LIMIT, E2_THIRDS, BOAT_HITS,
} from '../src/world/sbchaine.js';
import { RAMP_WAVE } from '../src/world/stunts.js';
import { createStorySystem } from '../src/systems/story.js';
import { createStoryChainE } from '../src/systems/storychaine.js';
import { createCrew, pilotBoat } from '../src/systems/crew.js';

const DT = 1 / 60;
const city = regionCity('south-beach');
if (!city.fronts) city.fronts = planFronts(city);
const crop = regionFor('south-beach').crop;
const DASH = /[–—]/;
const inCrop = (p) => p.x > crop.x0 && p.x < crop.x1 && p.z > crop.z0 && p.z < crop.z1;

test('chain E places: the kiosk start on land, crates, ramp and routes at sea, the bar across the swim line', () => {
  const st = kioskStart(city);
  assert.ok(st && inCrop(st) && city.isGround(st.x, st.z), 'start at the kiosk');
  const L1 = e1Layout(city);
  assert.ok(L1, 'E1 layout');
  assert.equal(L1.crates.length, E1_NEED);
  const P = { x: 0, z: 0 };
  for (let i = 0; i < L1.crates.length; i++) {
    for (let t = 0; t < 30; t += 2) {
      crateAt(L1, i, t, P);
      assert.ok(isSea(city, P.x, P.z, 20), 'crate ' + i + ' at sea');
      assert.ok(!onBar(L1, P.x, P.z), 'not on the bar');
    }
  }
  assert.ok(isSea(city, L1.ramp.x, L1.ramp.z, 20) && L1.ramp.water, 'the wave ramp floats');
  assert.equal(L1.ramp.height, RAMP_WAVE.height);
  assert.ok(isSea(city, L1.drop.x, L1.drop.z, 20) && isSea(city, L1.round.x, L1.round.z, 20));
  // The bar reaches the shore (no way round inshore) and the last crate is past it.
  assert.ok(L1.bar.x0 < shoreX(city, L1.bar.z), 'bar meets the beach');
  const last = L1.crates[L1.crates.length - 1];
  assert.ok(last.z < L1.bar.z0 && L1.ramp.z > L1.bar.z1, 'ramp, bar, crate in a row going north');
  const L2 = e2Layout(city);
  assert.ok(L2 && L2.thirds.length === E2_THIRDS && L2.total > 3000);
  for (let i = 0; i < L2.line.length; i += 5) assert.ok(isSea(city, L2.line[i].x, L2.line[i].z, 15), 'smuggler line at sea');
  assert.ok(L2.past < L2.eden.z && L2.hotel.z > L2.eden.z, 'Grand Crescent, then Palm Rock, then 46th, going north');
  const L3 = e3Layout(city);
  assert.ok(L3 && L3.total >= WAVE_S * WAVE_COUNT * 5, 'the route lasts the 3 minutes');
  const F = { x: 0, z: 0, heading: 0 };
  for (let t = 0; t <= WAVE_S * WAVE_COUNT; t += 5) {
    ferryAt(L3, t, F);
    assert.ok(isSea(city, F.x, F.z, 20), 'ferry at sea at ' + t);
  }
  for (let w = 0; w < WAVE_COUNT; w++) {
    ferryAt(L3, waveStart(w), F);
    for (let k = 0; k < WAVES[w].boats.length; k++) {
      waveSpawn(city, w, k, F.x, F.z, F.heading, P);
      assert.ok(isSea(city, P.x, P.z, 10), 'wave ' + w + ' boat ' + k + ' at sea');
    }
  }
});

test('chain E lines: at most 30 characters, no dash; the table rows are filled', () => {
  for (const l of chainELines()) {
    assert.ok(typeof l === 'string' && l.length > 0 && l.length <= MAX_TEXT, l + ' (' + l.length + ')');
    assert.ok(!DASH.test(l), l);
  }
  for (const id of ['E1', 'E2', 'E3']) {
    const m = MISSION_BY_ID[id];
    assert.equal(m.stub, undefined, id);
    assert.equal(m.brief.length, 2, id);
    for (const l of m.brief) assert.ok(!DASH.test(l), l);
  }
});

test('wave schedule: three waves a minute apart, at most two boats each, the barge last', () => {
  assert.equal(WAVE_COUNT, 3);
  assert.equal(WAVE_S, 60);
  assert.deepEqual(WAVES.map((w) => w.at), [0, 60, 120]);
  assert.deepEqual(WAVES.map((w) => w.side), ['port', 'starboard', 'astern']);
  for (const w of WAVES) assert.ok(w.boats.length >= 1 && w.boats.length <= 2, 'at most 2 boats a wave');
  for (const w of WAVES) for (const b of w.boats) assert.ok(BOAT_HITS[b] >= 1, b);
  assert.equal(WAVES[2].boats[WAVES[2].barge], 'yacht', 'the party barge in the last wave');
  assert.ok(WAVES[0].barge === undefined && WAVES[1].barge === undefined);
  const cases = [[0, 0], [30, 0], [59.99, 0], [60, 1], [119.9, 1], [120, 2], [179, 2], [500, 2]];
  for (const [t, w] of cases) assert.equal(waveAt(t), w, 't ' + t);
  for (let w = 0; w < 3; w++) assert.equal(waveAt(waveStart(w)), w);
  assert.equal(waveStart(-1), 0);
  assert.equal(waveStart(9), 120);
});

test('ferry health floor: a stalled ferry restarts its wave at half health, never lower', () => {
  assert.equal(FERRY_FLOOR, 0.5);
  assert.equal(ferryRestartHealth(0), FERRY_HEALTH * 0.5);
  assert.equal(ferryRestartHealth(-10), FERRY_HEALTH * 0.5);
  assert.equal(ferryRestartHealth(NaN), FERRY_HEALTH * 0.5);
  assert.equal(ferryRestartHealth(20), FERRY_HEALTH * 0.5);
  assert.equal(ferryRestartHealth(80), 80, 'a miss for another reason keeps more');
  assert.equal(ferryRestartHealth(500), FERRY_HEALTH, 'never above full');
  let h = FERRY_HEALTH;
  for (let i = 0; i < 6000; i++) h = ferryDamage(h, 2, DT);
  assert.equal(h, 0, 'damage stops at 0');
  assert.ok(ferryDamage(50, 1, 1, 0.8) > ferryDamage(50, 1, 1, 1), 'mercy: slower damage');
  assert.equal(ferryDamage(50, 0, 1), 50, 'nobody near: no damage');
});

// ---- the systems with a fake game ----

function fakeGame(done = {}) {
  const events = createEvents();
  const st = kioskStart(city);
  const toasts = [];
  const progress = defaultProgress();
  progress.story = { ...progress.story, done: { ...done } };
  const waterCollision = createCollisionWorld();
  for (const r of city.piers) waterCollision.addBox(r.x0, r.z0, r.x1, r.z1, 2, 'pier');
  const vehicles = [];
  const game = {
    city, events, time: 0, rng: createRng(5), progress, waterCollision, seaY: -0.6,
    vehicles, actors: [],
    world: { city, waterCollision, collision: null, time: 0, crafts: vehicles },
    hud: { toast: (t) => toasts.push(t), setEvent() {} },
    traffic: { clearNear() {} },
    map: { markers: [], addLayer: () => ({ remove() {} }) },
    police: { heat: createHeat(), cars: [], get stars() { return game.police.heat.level; } },
    stunts: { spots: [] },
    explosions: 0,
    combat: { explode() { game.explosions++; return true; } },
    addVehicle(v) { vehicles.push(v); return v; },
    removeVehicle(v) { v.removed = true; const i = vehicles.indexOf(v); if (i >= 0) vehicles.splice(i, 1); },
    enterVehicle(v) { if (game.player.vehicle) game.player.vehicle.driver = null; v.driver = 'player'; v.asleep = false; game.player.vehicle = v; game.player.mode = v.kind; return true; },
    setPlayerMode(m) { game.player.mode = m; },
    input: { steer: 0, throttle: 0, brake: 0, boost: false },
  };
  const car = { kind: 'car', spec: { id: 'sedan', health: 1000 }, x: st.x, z: st.z, heading: 0, speed: 0, health: 1000, driver: 'player' };
  vehicles.push(car);
  game.player = { mode: 'car', vehicle: car, walker: { x: st.x, z: st.z, heading: 0, speed: 0, life: 'ok' }, x: st.x, z: st.z, heading: 0, wanted: 0 };
  const story = createStorySystem(game, null);
  game.crew = createCrew(game, { ambient: false });
  const chain = createStoryChainE(game);
  const got = {};
  for (const n of ['storyMiss', 'storyRetry', 'storyDone', 'storyStage']) events.on(n, (e) => { (got[n] || (got[n] = [])).push(e); });
  return { game, story, chain, toasts, got };
}
// One step as game.js orders it: boats, boat contacts, crew, the story host, the chain.
function step(f, n = 1) {
  const g = f.game;
  for (let i = 0; i < n; i++) {
    g.time += DT;
    g.world.time = g.time;
    const vs = g.vehicles;
    for (const v of vs) {
      if (v.kind !== 'boat' || v.asleep) continue;
      stepBoat(v, v === g.player.vehicle ? g.input : v.controls || null, DT, g.world);
    }
    for (let a = 0; a < vs.length; a++) {
      for (let b = a + 1; b < vs.length; b++) {
        if (vs[a].kind === 'boat' && vs[b].kind === 'boat' && collideBoats(vs[a], vs[b])) g.events.emit('vehicleCrash', vs[a], vs[b], Math.max(vs[a].impact, vs[b].impact));
      }
    }
    const p = g.player;
    if (p.vehicle) { p.x = p.vehicle.x; p.z = p.vehicle.z; }
    g.crew.fixedUpdate(DT);
    f.story.fixedUpdate(DT);
    f.chain.fixedUpdate(DT);
  }
}
function board(f, v) {
  f.game.enterVehicle(v);
  step(f, 2);
}
function put(f, x, z, heading = 0) {
  const v = f.game.player.vehicle;
  v.x = v.px = x; v.z = v.pz = z; v.heading = v.pheading = heading; v.vx = v.vz = 0; v.speed = 0;
  f.game.player.x = x; f.game.player.z = z;
}
// Drives the player's boat at (x, z) for at most maxS; returns the steps.
function steerTo(f, x, z, maxS = 30, until = () => false, pace = 1) {
  const g = f.game;
  const ctl = { steer: 0, throttle: 0, brake: 0, handbrake: false };
  let n = 0;
  while (n < maxS * 60 && !until()) {
    const v = g.player.vehicle;
    pilotBoat(v, typeof x === 'function' ? x() : x, typeof z === 'function' ? z() : z, pace, 0, city, ctl);
    g.input.steer = ctl.steer; g.input.throttle = ctl.throttle; g.input.brake = 0;
    step(f);
    n++;
  }
  g.input.steer = g.input.throttle = 0;
  return n;
}

test('crew boats: riders aboard, the pilot steers on the water, sunk means out, unload puts them ashore running', () => {
  const f = fakeGame();
  const g = f.game;
  const L3 = e3Layout(city);
  const b = createBoat('speedboat', L3.start.x + 30, L3.start.z, 0, null);
  g.addVehicle(b);
  const grp = g.crew.spawnGroup({ x: b.x, z: b.z, n: 2, tag: 'boat-test', car: b, tx: b.x, tz: b.z - 200, pace: 0.8 });
  assert.ok(grp && grp.pilot, 'a boat group with a pilot');
  assert.equal(grp.members.filter((m) => m.inCar === b).length, 2, 'both ride');
  assert.equal(b.ai, grp.pilot);
  const d0 = Math.hypot(b.x - b.x, b.z - (b.z - 200));
  const tz = b.z - 200, tx = b.x;
  step(f, 600);
  const d1 = Math.hypot(b.x - tx, b.z - tz);
  assert.ok(d1 < d0 * 0.3, 'closer to the goal: ' + d1.toFixed(1));
  assert.ok(isSea(city, b.x, b.z, 2), 'still at sea');
  for (const m of grp.members) assert.equal(m.x, b.x, 'riders move with it');
  // A goal on the land: it stops short at the shore.
  g.crew.steer(grp, shoreX(city, b.z) - 100, b.z, 1);
  step(f, 900);
  assert.ok(city.shoreDist(b.x, b.z) < 0, 'never ashore');
  // Unload: riders on the sand, running.
  const sx = shoreX(city, b.z);
  assert.equal(g.crew.unload(grp, sx - 10, b.z), 2);
  for (const m of grp.members) { assert.equal(m.inCar, null); assert.equal(m.state, 'flee'); }
  // A second boat sunk: its riders are out.
  const c = createBoat('jetski', L3.start.x + 60, L3.start.z, 0, null);
  g.addVehicle(c);
  const g2 = g.crew.spawnGroup({ x: c.x, z: c.z, n: 2, tag: 'boat-test2', car: c, hostile: true, drive: 'chase' });
  assert.equal(g.crew.status(g2).inCar, 2);
  c.wrecked = true;
  step(f, 2);
  assert.equal(g.crew.status(g2).alive, 0, 'sunk: nobody left');
  assert.equal(g.crew.despawn('boat-test2'), 1);
  assert.ok(c.removed, 'despawn takes the boat away');
});

test('E1: crates come aboard, land at the pier end, clock out keeps the landed ones; the wave ramp flies the bar', () => {
  const f = fakeGame({ A1: 'gold', A2: 'gold', B1: 'gold' });
  const g = f.game;
  assert.equal(f.chain.why.E1, '', 'E1 playable');
  assert.ok(f.story.isOpen('E1'));
  assert.ok(f.story.start('E1'));
  step(f, 2);
  const boat = f.chain.boat;
  assert.ok(boat && boat.kind === 'boat' && boat.spec.id === 'speedboat', 'Brine\'s speedboat at the pier');
  assert.ok(isSea(city, boat.x, boat.z, 2));
  board(f, boat);
  assert.equal(f.story.stage.key, 'crates');
  assert.ok(g.stunts.spots.includes(f.chain.layouts.e1.ramp), 'the wave ramp is live');
  const L1 = f.chain.layouts.e1;
  // Two crates by hand, then back to the pier end.
  for (let i = 0; i < 2; i++) {
    steerTo(f, () => f.chain.e1.x[i], () => f.chain.e1.z[i], 40, () => f.chain.e1.state[i] !== 0);
    assert.equal(f.chain.e1.state[i], 1, 'crate ' + i + ' aboard');
  }
  assert.equal(f.chain.e1.aboard, 2);
  steerTo(f, L1.drop.x, L1.drop.z, 40, () => f.chain.e1.landed === 2);
  assert.equal(f.chain.e1.landed, 2, 'landed at the pier end');
  // A third aboard, then the clock runs out: landed kept, the one aboard back in the water.
  steerTo(f, () => f.chain.e1.x[2], () => f.chain.e1.z[2], 40, () => f.chain.e1.state[2] !== 0);
  assert.equal(f.chain.e1.aboard, 1);
  const run = f.story.run;
  while (run.phase === 'run') step(f);
  assert.equal(f.got.storyMiss.at(-1).reason, 'Out of time');
  assert.ok(run.ss * DT <= E1_LIMIT + 0.05, 'the two minute clock');
  step(f, Math.ceil(RETRY_TIME * 60) + 2);
  assert.equal(f.story.stage.key, 'crates', 'back at the crates stage');
  assert.equal(f.chain.e1.landed, 2, 'landed crates kept');
  assert.equal(f.chain.e1.aboard, 0);
  assert.equal(f.chain.e1.state[2], 0, 'the crate aboard is back in the water');
  const pv = g.player.vehicle;
  assert.ok(Math.hypot(pv.x - L1.drop.x, pv.z - L1.drop.z) < 1, 'restart at the pier end');
  // The bar is solid to a boat at sea level.
  assert.ok(g.waterCollision.resolveCircle(L1.bar.x, L1.bar.z, 1, 0).hit, 'the bar blocks a boat');
  assert.ok(!g.waterCollision.resolveCircle(L1.bar.x, L1.bar.z, 1, 2).hit, 'a boat in the air passes over');
  f.story.quit();
  step(f, 1);
  assert.ok(!g.stunts.spots.includes(L1.ramp), 'the ramp leaves with the mission');
  assert.ok(!g.waterCollision.resolveCircle(L1.bar.x, L1.bar.z, 1, 0).hit, 'the bar leaves with the mission');
});

test('E2: three rams stop the smuggler, it beaches and the crew run; 46th is a miss that restarts the third', () => {
  const f = fakeGame({ A1: 'gold', A2: 'gold', B1: 'gold', E1: 'gold' });
  const g = f.game;
  assert.equal(f.chain.why.E2, '');
  assert.ok(f.story.start('E2'));
  step(f, 2);
  board(f, f.chain.boat);
  const L2 = f.chain.layouts.e2;
  put(f, L2.start.x, L2.start.z, L2.start.heading);
  step(f, 3);
  assert.equal(f.story.stage.key, 'third0');
  const t = f.chain.e2.target;
  assert.ok(t && t.crewGroup && t.crewGroup.members.length === 2, 'a crew boat with two aboard');
  // Past 46th: put the smuggler there; a miss, then back at the start of the third.
  const misses = (f.got.storyMiss || []).length;
  t.z = L2.past - 5;
  step(f, 2);
  assert.equal(f.got.storyMiss.length, misses + 1);
  assert.equal(f.got.storyMiss.at(-1).reason, 'It got past 46th');
  step(f, Math.ceil(RETRY_TIME * 60) + 2);
  assert.equal(f.story.stage.key, 'third0', 'the same third');
  const t2 = f.chain.e2.target;
  assert.ok(t2 && !t2.removed && t2.z > L2.past + 1000, 'the smuggler back at the third\'s start');
  // Three rams.
  const pv = g.player.vehicle;
  for (let k = 0; k < 3; k++) {
    g.time += 2;
    g.events.emit('vehicleCrash', pv, t2, 8);
  }
  assert.equal(f.chain.e2.rams, 3);
  let n = 0;
  while (f.story.active === 'E2' && n < 60 * 20) { step(f); n++; }
  assert.ok(f.got.storyDone && f.got.storyDone.at(-1).id === 'E2', 'E2 done');
  assert.equal(f.chain.e2.beached, true, 'it beached');
  assert.ok(g.progress.story.granted.includes('boat-fast'), 'the fast boat');
  const fled = t2.crewGroup ? t2.crewGroup.members : [];
  for (const m of fled) assert.equal(m.inCar, null, 'the crew left the boat');
});

test('E3: a stalled ferry restarts the wave only, at half health; rams sink the boats, the barge in ten blasts', () => {
  const f = fakeGame({ A1: 'gold', A2: 'gold', B1: 'gold', E1: 'gold', E2: 'gold' });
  const g = f.game;
  assert.equal(f.chain.why.E3, '');
  assert.ok(f.story.start('E3'));
  step(f, 2);
  board(f, f.chain.boat);
  const L3 = f.chain.layouts.e3;
  put(f, L3.start.x - 20, L3.start.z + 10, 0);
  step(f, 3);
  assert.equal(f.story.stage.key, 'wave0');
  assert.equal(f.chain.e3.wave, 0);
  assert.equal(f.chain.e3.boats.filter(Boolean).length, 2, 'two Anchors boats');
  // Hold still far off: the boats reach the ferry and it stalls.
  put(f, L3.start.x, L3.start.z + 300, 0);
  let n = 0;
  while (!(f.got.storyMiss && f.got.storyMiss.length) && n < 60 * 70) {
    step(f); n++;
  }
  assert.ok(f.got.storyMiss && f.got.storyMiss.at(-1).reason === 'The ferry stalled', 'stalled');
  // Two idle boats wear her down in about a minute, so the stall can land just
  // past the first wave's end (it sat 0.2 s inside it): whichever wave it was, only that one restarts.
  const ftAtStall = f.chain.e3.ft;
  assert.ok(ftAtStall > 0);
  const wStall = waveAt(ftAtStall);
  assert.ok(wStall <= 1, 'stalled in the first or second wave');
  step(f, Math.ceil(RETRY_TIME * 60) + 2);
  assert.equal(f.story.stage.key, 'wave' + wStall, 'the same wave, not a full restart');
  assert.equal(f.story.run.stage, 2 + wStall);
  assert.equal(Math.round(f.chain.e3.health), FERRY_HEALTH * FERRY_FLOOR, 'half health');
  assert.ok(f.chain.e3.ft - waveStart(wStall) < 1, 'the ferry back at the wave start');
  // Rams sink a wave boat (counted by vehicleCrash).
  const pv = g.player.vehicle;
  const b0 = f.chain.e3.boats[0];
  for (let k = 0; k < BOAT_HITS[b0.spec.id]; k++) { g.time += 2; g.events.emit('vehicleCrash', pv, b0, 9); }
  step(f, 1);
  assert.ok(b0.wrecked, 'sunk');
  // The waves pass by their clock while every boat is rammed under; the last one waits for the barge.
  const ram = () => { for (const b of f.chain.e3.boats) if (b && !b.wrecked && b.spec.id !== 'yacht') { g.time += 2; g.events.emit('vehicleCrash', pv, b, 9); } };
  n = 0;
  while (f.story.active === 'E3' && f.story.stage.key !== 'wave2' && n < 60 * 130) { ram(); step(f); n++; }
  assert.equal(f.story.stage.key, 'wave2');
  assert.equal(f.chain.e3.wave, 2);
  n = 0;
  while (f.story.active === 'E3' && n < 60 * 62) { ram(); step(f); n++; }
  assert.equal(f.story.active, 'E3', 'not done while the barge floats');
  assert.ok(f.chain.e3.health > 0);
  const barge = f.chain.e3.boats[WAVES[2].barge];
  assert.equal(barge.spec.id, 'yacht');
  for (let k = 0; k < BOAT_HITS.yacht; k++) { g.time += 2; g.events.emit('vehicleCrash', pv, barge, 9); }
  n = 0;
  while (f.story.active === 'E3' && n < 60 * 5) { step(f); n++; }
  assert.equal(g.explosions, 10, 'ten blasts');
  assert.ok(f.got.storyDone && f.got.storyDone.at(-1).id === 'E3', 'E3 done');
  assert.ok(g.progress.story.granted.includes('boat-big'));
  assert.equal(f.chain.e3.ferry, null, 'the ferry leaves with the mission');
});
