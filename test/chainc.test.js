// Work package 9 of docs/DESIGN_PLAY.md: chain C, Saturday Smash
// (src/world/sbchainc.js, src/systems/storychainc.js) on the real South
// Beach map with a fake game (no document, no scene), the mission ramps of
// systems/stunts.js and the saved replay clip of systems/replay.js.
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
import {
  chainCLines, c1Layout, c2Layout, c3Place, c4Layout, onBar, boatAt, KIP,
  C1_NEED, C1_LIMIT, C2_CABANAS, DOMINO_S, C2_PROPS, C3_NEED, C3_LIMIT, C4_LAND_HOLD, C4_MERCY_BOOST, BUS_N,
} from '../src/world/sbchainc.js';
import { createStorySystem } from '../src/systems/story.js';
import { createStoryChainC } from '../src/systems/storychainc.js';
import { createStunts } from '../src/systems/stunts.js';
import { makeSpot } from '../src/world/stunts.js';
import { createReplaySystem } from '../src/systems/replay.js';

const DT = 1 / 60;
const city = regionCity('south-beach');
if (!city.fronts) city.fronts = planFronts(city);
const crop = regionFor('south-beach').crop;
const DASH = /[\u2013\u2014]/;
const inCrop = (p) => p.x > crop.x0 && p.x < crop.x1 && p.z > crop.z0 && p.z < crop.z1;

test('chain C places: on the map, the ramps off the road, the bar in the sea, the boat path in the sea', () => {
  const L1 = c1Layout(city);
  assert.ok(L1, 'C1 layout');
  assert.equal(L1.ramps.length, 3);
  assert.equal(L1.buses.length, BUS_N);
  for (const p of [L1.start, ...L1.ramps, ...L1.buses, L1.truck, L1.end]) {
    assert.ok(inCrop(p), 'in the crop');
    assert.ok(city.isLand(p.x, p.z), 'on land');
    assert.ok(!city.onRoad(p.x, p.z), 'off the road');
    assert.ok(!city.inBuilding(p.x, p.z), 'not in a building');
  }
  // In order along the line, south.
  for (let i = 1; i < 3; i++) assert.ok(L1.ramps[i].z > L1.ramps[i - 1].z);
  assert.ok(L1.buses[0].z > L1.ramps[2].z && L1.end.z > L1.buses[BUS_N - 1].z);
  const L2 = c2Layout(city);
  assert.equal(L2.props.filter((p) => p.kind === 'cabana').length, C2_CABANAS);
  assert.ok(L2.props.length >= C2_PROPS, 'enough props for the count');
  for (let i = 0; i < C2_CABANAS; i++) assert.equal(L2.props[i].row, i, 'cabanas first, index is the row');
  for (const p of [...L2.props, ...L2.cars, L2.beach]) assert.ok(city.isLand(p.x, p.z) && !city.onRoad(p.x, p.z), 'C2 on the sand');
  const P3 = c3Place(city);
  assert.ok(P3 && city.onRoad(P3.x, P3.z), 'C3 starts on Collins');
  const L4 = c4Layout(city);
  assert.ok(L4, 'C4 layout');
  assert.ok(city.isGround(L4.ramp.x, L4.ramp.z) && !city.isLand(L4.ramp.x, L4.ramp.z), 'the ramp stands on the pier');
  assert.ok(city.isLand(L4.runup.x, L4.runup.z), 'the run-up is on the beach');
  for (const x of [L4.bar.x0, L4.bar.x, L4.bar.x1]) assert.ok(!city.isGround(x, L4.bar.z), 'the bar is out in the sea');
  assert.ok(onBar(L4, L4.bar.x, L4.bar.z) && !onBar(L4, L4.pier.x1 + 5, L4.bar.z));
  const b = { x: 0, z: 0, heading: 0, speed: 0 };
  for (let t = 0; t < 30; t += 0.5) {
    boatAt(L4, t, b);
    assert.ok(!city.isGround(b.x, b.z), 'the boat stays in the sea');
    assert.ok(b.x > L4.pier.x1 && b.x < L4.bar.x0, 'between the pier and the bar');
  }
});

test('chain C lines: at most 30 characters, no dash; the table rows are filled', () => {
  for (const l of chainCLines()) {
    assert.ok(typeof l === 'string' && l.length > 0 && l.length <= MAX_TEXT, l + ' (' + l.length + ')');
    assert.ok(!DASH.test(l), l);
  }
  for (const id of ['C1', 'C2', 'C3', 'C4']) {
    const m = MISSION_BY_ID[id];
    assert.equal(m.stub, undefined, id);
    assert.equal(m.brief.length, 2, id);
    for (const l of m.brief) assert.ok(!DASH.test(l), l);
  }
});

// ---- the system with a fake game ----

function fakeGame(done = {}) {
  const events = createEvents();
  const sp = city.spawn;
  const toasts = [];
  const progress = defaultProgress();
  progress.story = { ...progress.story, done: { ...done } };
  const game = {
    city, events, time: 0, rng: createRng(5), progress,
    vehicles: [],
    hud: { toast: (t) => toasts.push(t), setEvent() {} },
    traffic: { clearNear() {} },
    map: { markers: [], addLayer: () => ({ remove() {} }) },
    police: { heat: createHeat(), cars: [], get stars() { return game.police.heat.level; } },
    flow: { passes: 0, headOns: 0, crashes: 0, smashes: 0, rams: 0, wrecks: 0, fed: [], feed(k, p) { this.fed.push([k, p]); return p; } },
    stunts: { spots: [] },
    addVehicle(v) { game.vehicles.push(v); return v; },
    removeVehicle(v) { v.removed = true; const i = game.vehicles.indexOf(v); if (i >= 0) game.vehicles.splice(i, 1); },
    enterVehicle(v) { v.driver = 'player'; v.asleep = false; game.player.vehicle = v; game.player.mode = v.kind; return true; },
    setPlayerMode(m) { game.player.mode = m; },
    replay: { saved: [], save(l) { this.saved.push(l); return 20; } },
    hitStops: [],
    hitStop(n) { game.hitStops.push(n); },
  };
  const car = { kind: 'car', spec: { id: 'sedan', health: 1000 }, x: sp.x, z: sp.z, heading: sp.heading, speed: 0, health: 1000, driver: 'player' };
  game.vehicles.push(car);
  game.player = { mode: 'car', vehicle: car, walker: { x: sp.x, z: sp.z, heading: 0, speed: 0, life: 'ok' }, x: sp.x, z: sp.z, heading: sp.heading, wanted: 0 };
  const story = createStorySystem(game, null);
  const chain = createStoryChainC(game);
  const got = {};
  for (const n of ['storyMiss', 'storyRetry', 'storyDone', 'storyStage', 'splash']) events.on(n, (e) => { (got[n] || (got[n] = [])).push(e); });
  return { game, story, chain, toasts, got };
}
function step(f, n = 1) {
  for (let i = 0; i < n; i++) {
    f.game.time += DT;
    f.story.fixedUpdate(DT);
    f.chain.fixedUpdate(DT);
  }
}
function place(g, x, z, speed = 0, heading = null) {
  const p = g.player, v = p.vehicle;
  if (v) { v.x = x; v.z = z; v.speed = speed; if (heading !== null) v.heading = heading; }
  p.x = x; p.z = z;
}
// Into the mission's own car (Kip's), as ENTER does.
function board(f) {
  const v = f.chain.kipCar;
  assert.ok(v, 'Kip\'s car waits');
  f.game.player.vehicle.driver = null;
  f.game.enterVehicle(v);
  place(f.game, v.x, v.z, 0, v.heading);
  step(f, 2);
}
// The player's landing off `spot` (the stunts system's event) at x, z.
function land(f, spot, points, x, z, ok = true) {
  const v = f.game.player.vehicle;
  v.x = x; v.z = z;
  v.air = { on: false, spot, vy: 0 };
  f.game.events.emit('stunt', { spot, points, ok, medal: null, air: 1, dist: 20, flips: 0, rolls: 0 });
}
const A = { A1: 'gold', A2: 'gold' };

test('chain C registers C1 to C4 as playable content', () => {
  const f = fakeGame({ ...A, C1: 'gold', C2: 'gold', C3: 'gold' });
  assert.deepEqual(f.chain.why, { C1: '', C2: '', C3: '', C4: '' });
  for (const id of ['C1', 'C2', 'C3', 'C4']) assert.ok(f.story.ready(id), id);
});

test('C1: three jumps, the style total across them; short at the bus jump restarts at the run-up, mercy lowers the need', () => {
  const f = fakeGame(A);
  assert.ok(f.story.start('C1'));
  const L1 = f.chain.layouts.c1;
  assert.equal(f.game.stunts.spots.length, 3, 'the three mission ramps are live');
  assert.equal(f.chain.c1.buses.filter((b) => b && b.flyOver).length, BUS_N, 'four buses, passed over in the air');
  board(f);
  assert.equal(f.story.stage.key, 'runup');
  place(f.game, L1.start.x, L1.start.z, 0, L1.start.heading);
  step(f, 2);
  assert.equal(f.story.stage.key, 'jumps');
  const sp = f.chain.c1.spots;
  // A short run: 800 + 900 + 1000 = 2,700.
  land(f, sp[0], 800, L1.ramps[0].x, L1.ramps[0].z);
  step(f, 1);
  land(f, sp[1], 900, L1.ramps[1].x, L1.ramps[1].z);
  step(f, 1);
  assert.match(f.story.stage.text, /^Jumps 2 of 3: 1,700 points$/);
  land(f, sp[2], 1000, L1.ramps[2].x, L1.ramps[2].z);
  step(f, 1);
  assert.equal(f.got.storyMiss.length, 1);
  assert.equal(f.got.storyMiss[0].reason, 'Short: 2,700 of 3,000');
  step(f, Math.round(RETRY_TIME / DT) + 1);
  const v = f.game.player.vehicle;
  assert.ok(Math.hypot(v.x - L1.start.x, v.z - L1.start.z) < 1e-6, 'back at the run-up');
  assert.ok(Math.abs(v.heading - L1.start.heading) < 1e-9);
  assert.deepEqual(f.chain.c1.tried, [0, 0, 0], 'a fresh try');
  // A second short try: the need drops by mercy (2 misses: 10 percent).
  for (let i = 0; i < 3; i++) { land(f, sp[i], 850, L1.ramps[i].x, L1.ramps[i].z); step(f, 1); }
  assert.equal(f.got.storyMiss.length, 2);
  step(f, Math.round(RETRY_TIME / DT) + 1);
  for (let i = 0; i < 3; i++) { land(f, sp[i], 900, L1.ramps[i].x, L1.ramps[i].z); step(f, 1); }
  step(f, 2);
  assert.equal(f.got.storyDone.length, 1, '2,700 passes at the first mercy step');
  assert.equal(f.got.storyDone[0].id, 'C1');
  assert.equal(f.game.stunts.spots.length, 0, 'the ramps are gone after the mission');
  assert.ok(f.toasts.includes(KIP.c1silver) || f.toasts.includes(KIP.c1bronze) || f.toasts.includes(KIP.c1gold), 'Kip says the medal line');
  assert.ok(f.game.progress.story.granted.includes('bike-street'));
});

test('C1: gold with 3,000 in time; the clock runs out at 90 s', () => {
  const f = fakeGame(A);
  f.story.start('C1');
  const L1 = f.chain.layouts.c1;
  board(f);
  place(f.game, L1.start.x, L1.start.z, 0, L1.start.heading);
  step(f, 2);
  step(f, Math.round(C1_LIMIT / DT) + 2);
  assert.equal(f.got.storyMiss.length, 1, 'out of time');
  step(f, Math.round(RETRY_TIME / DT) + 1);
  const sp = f.chain.c1.spots;
  const pts = [900, 1000, 1200];
  for (let i = 0; i < 3; i++) { land(f, sp[i], pts[i], L1.ramps[i].x, L1.ramps[i].z); step(f, 1); }
  step(f, 2);
  assert.equal(f.got.storyDone[0].id, 'C1');
  assert.equal(f.story.lastResult.medal, 'gold', 'style and time pars met (a retry counts from its checkpoint)');
  assert.ok(pts.reduce((a, b) => a + b) >= C1_NEED);
});

test('C2: an end cabana takes the row down like dominoes; 25 props and 3 cars in 60 s', () => {
  const f = fakeGame({ ...A, C1: 'gold' });
  assert.ok(f.story.start('C2'));
  board(f);
  const L2 = f.chain.layouts.c2;
  place(f.game, L2.beach.x, L2.beach.z, 0, 0);
  step(f, 2);
  assert.equal(f.story.stage.key, 'smash');
  assert.equal(f.chain.c2.carList.filter((c) => c && c.health < c.spec.health).length, 3, 'three weakened Anchors cars');
  // Drive into the row's first cabana.
  const c0 = L2.props[0];
  place(f.game, c0.x, c0.z, 10, Math.PI / 2);
  step(f, 1);
  assert.equal(f.chain.c2.count, 1);
  assert.equal(f.chain.c2.domino, 1);
  place(f.game, L2.beach.x, L2.beach.z, 0);
  step(f, Math.ceil((C2_CABANAS * DOMINO_S) / DT) + 2);
  assert.equal(f.chain.c2.count, C2_CABANAS, 'the whole row is down');
  assert.equal(f.game.flow.fed.filter((x) => x[0] === 'other').length, C2_CABANAS, 'each pays flow');
  for (let i = C2_CABANAS; i < L2.props.length; i++) {
    const p = L2.props[i];
    place(f.game, p.x, p.z, 8);
    step(f, 1);
  }
  place(f.game, L2.beach.x, L2.beach.z, 0);
  step(f, 2);
  assert.ok(f.chain.c2.count >= C2_PROPS);
  assert.equal(f.got.storyDone, undefined, 'the cars are still standing');
  for (const c of f.chain.c2.carList) c.wrecked = true;
  step(f, 3);
  assert.equal(f.got.storyDone[0].id, 'C2');
  assert.ok(f.game.progress.story.granted.includes('weapon-thumper'));
});

test('C3: head-on misses count, a hard crash costs two (never the run), ten wins; the clock restarts at the top', () => {
  const f = fakeGame({ ...A, C1: 'gold', C2: 'gold' });
  assert.ok(f.story.start('C3'));
  board(f);
  assert.equal(f.story.stage.key, 'derby');
  const P3 = f.chain.layouts.c3;
  const fl = f.game.flow;
  for (let i = 0; i < 4; i++) { fl.headOns++; step(f, 10); }
  assert.equal(f.chain.c3, 4);
  fl.crashes++;
  step(f, 1);
  assert.equal(f.chain.c3, 2, 'a hard crash costs two');
  assert.equal(f.got.storyMiss, undefined, 'never the run');
  step(f, Math.round(C3_LIMIT / DT));
  assert.equal(f.got.storyMiss.length, 1, 'clock out');
  step(f, Math.round(RETRY_TIME / DT) + 1);
  const v = f.game.player.vehicle;
  assert.ok(Math.hypot(v.x - P3.x, v.z - P3.z) < 1e-6, 'back at the top of Collins');
  assert.equal(f.chain.c3, 0);
  for (let i = 0; i < C3_NEED; i++) { fl.headOns++; step(f, 5); }
  step(f, 2);
  assert.equal(f.got.storyDone[0].id, 'C3');
});

test('C4: short is a splash and back at the run-up in under 2.5 s; a landing on the bar is held, then done with the clip saved', () => {
  const f = fakeGame({ ...A, C1: 'gold', C2: 'gold', C3: 'gold' });
  assert.ok(f.story.start('C4'));
  const L4 = f.chain.layouts.c4;
  const c4 = f.chain.c4;
  assert.ok(f.game.stunts.spots.includes(c4.ramp) && f.game.stunts.spots.includes(c4.bar), 'the pier ramp and the bar are live');
  assert.ok(c4.boat && f.game.vehicles.includes(c4.boat), 'Brine\'s boat is out');
  const b0 = c4.boat.z;
  board(f);
  place(f.game, L4.runup.x, L4.runup.z, 0, 0);
  step(f, 2);
  assert.equal(f.story.stage.key, 'jump');
  assert.notEqual(c4.boat.z, b0, 'the boat moves');
  assert.equal(c4.ramp.boost, C4_MERCY_BOOST[0]);
  // Short: down in the water between the pier and the bar.
  const t0 = f.game.time;
  land(f, c4.ramp, 600, L4.pier.x1 + 12, L4.bar.z);
  assert.equal(f.got.splash.length, 1, 'a splash');
  let n = 0;
  const v = f.game.player.vehicle;
  while (Math.hypot(v.x - L4.runup.x, v.z - L4.runup.z) > 1e-6 && n < 600) { step(f, 1); n++; }
  assert.ok(f.game.time - t0 < 2.5, 'back at the run-up in ' + (f.game.time - t0).toFixed(2) + ' s');
  assert.equal(f.got.storyMiss[0].reason, 'Splash! Short of the sand bar');
  assert.equal(f.story.stage.key, 'jump');
  // The apex hold: 3 frames at the top of the arc.
  v.air = { on: true, spot: c4.ramp, vy: 3 };
  step(f, 1);
  v.air.vy = -0.1;
  step(f, 1);
  assert.deepEqual(f.game.hitStops, [3]);
  // On the bar.
  land(f, c4.ramp, 1800, L4.bar.x0 + 20, L4.bar.z + 1);
  step(f, 1);
  assert.equal(f.story.stage.key, 'land');
  step(f, 30);
  assert.ok(Math.abs(v.x - (L4.bar.x0 + 20)) < 1e-9, 'the car sticks to the bar');
  step(f, Math.round(C4_LAND_HOLD / DT) + 2);
  assert.equal(f.got.storyDone[0].id, 'C4');
  assert.deepEqual(f.game.replay.saved, ['The Big Splash']);
  assert.ok(f.toasts.includes(KIP.clip));
  assert.ok(Math.hypot(v.x - L4.runup.x, v.z - L4.runup.z) < 1e-6, 'back on the beach after');
  assert.equal(f.game.stunts.spots.length, 0);
  assert.ok(c4.boat.removed, 'the boat goes');
  assert.ok(f.game.progress.story.granted.includes('car-tidewinder'));
});

test('C4 mercy: after two splashes the ramp throws faster', () => {
  const f = fakeGame({ ...A, C1: 'gold', C2: 'gold', C3: 'gold' });
  f.story.start('C4');
  const L4 = f.chain.layouts.c4, c4 = f.chain.c4;
  board(f);
  place(f.game, L4.runup.x, L4.runup.z, 0, 0);
  step(f, 2);
  for (let k = 0; k < 2; k++) {
    land(f, c4.ramp, 500, L4.pier.x1 + 10, L4.bar.z);
    step(f, Math.round(RETRY_TIME / DT) + 3);
  }
  assert.equal(f.got.storyMiss.length, 2);
  assert.equal(c4.ramp.boost, C4_MERCY_BOOST[1]);
});

test('stunts: a mission ramp is added and removed, scores without a medal, and its boost scales the launch', () => {
  const events = createEvents();
  const got = [];
  events.on('stunt', (e) => got.push({ ...e }));
  const v = { kind: 'car', x: -20, z: 0, px: -20, pz: 0, y: 0, vx: 20, vz: 0, heading: 0, speed: 20, spec: { health: 900 }, health: 900 };
  const game = { events, vehicles: [v], player: { vehicle: v }, progress: { medals: {} }, score: { add() {} } };
  const st = createStunts(game, { spots: [] });
  const sp = makeSpot('m1', 'Mission ramp', 0, 0, 0, { slope: 6, top: 4, height: 2, width: 6 }, false);
  st.addSpot(sp);
  assert.equal(sp.mission, true);
  sp.boost = 1.25;
  // Drive at 20 m/s up the ramp until it flies.
  let launched = null;
  for (let i = 0; i < 120 && !launched; i++) {
    v.px = v.x; v.pz = v.z;
    if (!(v.air && v.air.on)) { v.x += v.vx * DT; v.z += v.vz * DT; }
    st.fixedUpdate(DT);
    if (v.air && v.air.on) launched = { vx: v.air.vx, vy: v.air.vy };
  }
  assert.ok(launched, 'it flies');
  assert.ok(Math.abs(launched.vx - 20 * 1.25) < 1e-9, 'the boost scales the throw');
  for (let i = 0; i < 600 && v.air.on; i++) st.fixedUpdate(DT);
  assert.equal(got.length, 1);
  assert.ok(got[0].points > 0);
  assert.deepEqual(game.progress.medals, {}, 'no medal kept for a mission ramp');
  assert.ok(st.removeSpot(sp));
  assert.equal(st.spots.length, 0);
  st.fixedUpdate(DT);
});

test('replay: save keeps a copy of the clip; the live record goes on; openSaved plays the copy', () => {
  const events = createEvents();
  const saved = [];
  events.on('replaySaved', (l, s) => saved.push([l, s]));
  const v = { kind: 'car', x: 0, z: 0, y: 0, heading: 0 };
  const game = { events, vehicles: [v], player: { vehicle: v }, time: 0, paused: false };
  const r = createReplaySystem(game, null);
  for (let i = 0; i < 180; i++) { game.time += DT; v.x += 0.5; r.fixedUpdate(); }
  const secs = r.save('The Big Splash');
  assert.ok(secs > 2.9 && secs < 3.1, 'about three seconds kept: ' + secs);
  assert.equal(r.savedLabel, 'The Big Splash');
  assert.deepEqual(saved, [['The Big Splash', secs]]);
  for (let i = 0; i < 300; i++) { game.time += DT; v.x += 0.5; r.fixedUpdate(); }
  assert.ok(r.seconds > secs, 'the live record goes on');
  assert.equal(r.savedSeconds, secs, 'the copy does not move');
  assert.ok(r.openSaved());
  assert.ok(r.active);
  assert.ok(Math.abs(r.player.k) < 1e-9);
  r.always(1);
  assert.ok(r.player.t > 0.9 && r.player.t < secs);
  r.close();
  assert.equal(r.active, false);
});
