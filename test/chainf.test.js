// Work package 13 of docs/DESIGN_PLAY.md: Chain F, Air Mail (Toad): the pure
// rules of src/world/sbchainf.js (the ring rule, the roof hover, the beam
// counter that adds up across gaps, the convoy restart, the paint hit) and
// src/systems/storychainf.js on the real South Beach map with a fake game
// (no document, no scene, no crew; the helicopter is placed by hand).
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { planFronts } from '../src/world/sbfronts.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';
import { createRng } from '../src/core/rng.js';
import { createHeat } from '../src/core/heat.js';
import { MAX_TEXT } from '../src/core/mission.js';
import { MISSION_BY_ID } from '../src/world/sbstory.js';
import {
  chainFPlaces, chainFLines, createRings, resetRings, ringStep, overRoof, holdStep,
  createBeam, beamStep, beamResume, beamMark, beamOnCar, beamSpot, landedAhead,
  convoyRestart, paintHit, pointAt,
  RING_N, HOVER_LOW, HOVER_R, HOVER_SPEED, BEAM_OK, BEAM_DARK, BEAM_OFF, BEAM_MARK, BEAM_NEED, BEAM_TILT,
  CONVOY_BACK, TRUCK_GAP, TRUCKS, PAINT, F_CRAFT, F3_DARK_LINE, F4_ARRIVED_LINE,
} from '../src/world/sbchainf.js';
import { createStorySystem } from '../src/systems/story.js';
import { createStoryChainF } from '../src/systems/storychainf.js';
import { createCombat } from '../src/systems/combat.js';
import { createCollisionWorld } from '../src/world/collision.js';
import { createWalker } from '../src/entities/onfoot.js';

const DT = 1 / 60;
const city = regionCity('south-beach');
if (!city.fronts) city.fronts = planFronts(city);
const P = chainFPlaces(city);

// ---- pure rules ----

test('beam time adds up across gaps; 10 s dark in a row is a miss; a retry starts at the last 15 s mark', () => {
  const b = createBeam();
  const run = (on, s) => { let r = BEAM_OK; for (let i = 0; i < Math.round(s / DT); i++) r = beamStep(b, on, DT); return r; };
  assert.equal(run(true, 5), BEAM_OK);
  assert.equal(run(false, 9), BEAM_OK, 'a 9 s gap is forgiven');
  assert.equal(run(true, 5), BEAM_OK);
  assert.equal(run(false, 3), BEAM_OK);
  assert.equal(run(true, 6), BEAM_OK);
  assert.ok(Math.abs(b.total - 16) < 1e-6, 'the total adds up across gaps: ' + b.total);
  assert.equal(b.off, 0, 'a lit step forgives the dark run');
  assert.equal(run(false, BEAM_OFF - 0.1), BEAM_OK);
  assert.equal(run(false, 0.1), BEAM_DARK, '10 s dark in a row');
  assert.ok(Math.abs(b.total - 16) < 1e-6, 'darkness takes nothing away');
  assert.equal(beamMark(b.total), BEAM_MARK);
  assert.equal(beamMark(14.99), 0);
  assert.equal(beamMark(30), 30);
  beamResume(b, beamMark(b.total));
  assert.deepEqual([b.total, b.off, b.on], [15, 0, false]);
  // Mercy (ease 0.8) gives 12.5 s of darkness.
  const m = createBeam();
  let r = BEAM_OK;
  for (let i = 0; i < 12 * 60; i++) r = beamStep(m, false, DT, 0.8);
  assert.equal(r, BEAM_OK);
  for (let i = 0; i < 31; i++) r = beamStep(m, false, DT, 0.8);
  assert.equal(r, BEAM_DARK);
});

test('the beam spot is ahead of the craft by its tilt; on the car only between 8 and 90 m up', () => {
  const spot = { x: 0, z: 0, r: 0 };
  beamSpot(0, 30, 0, 0, 0, spot);
  assert.ok(Math.abs(spot.x - Math.tan(BEAM_TILT) * 30) < 1e-9 && Math.abs(spot.z) < 1e-9);
  assert.ok(beamOnCar(0, 30, 0, 0, 0, spot.x, 0, spot));
  assert.ok(!beamOnCar(0, 30, 0, 0, 0, spot.x + 40, 0, spot));
  assert.ok(!beamOnCar(0, 5, 0, 0, 0, 2, 0, spot), 'too low');
  assert.ok(!beamOnCar(0, 120, 0, 0, 0, Math.tan(BEAM_TILT) * 120, 0, spot), 'too high');
  assert.ok(landedAhead(true, 50, 5, 0, 0, 0));
  assert.ok(!landedAhead(false, 50, 5, 0, 0, 0), 'in the air');
  assert.ok(!landedAhead(true, -20, 0, 0, 0, 0), 'behind him');
  assert.ok(!landedAhead(true, 50, 40, 0, 0, 0), 'off his line');
});

test('convoy restart: unpainted trucks go 300 m back in order with their gaps; painted ones stay; never before the line', () => {
  const along = Float64Array.from([900, 882, 864, 846, 828]);
  convoyRestart(along, new Uint8Array(TRUCKS));
  assert.deepEqual([...along], [600, 582, 564, 546, 528]);
  // Painted trucks stay where they skidded; the rest keep their gaps.
  const a2 = Float64Array.from([900, 882, 700, 846, 828]);
  const p2 = Uint8Array.from([0, 0, 1, 0, 0]);
  convoyRestart(a2, p2);
  assert.deepEqual([...a2], [600, 582, 700, 546, 528], 'the painted one is skipped');
  // Early on: the last truck would start before the line, so the lot moves up to keep it at 0.
  const a3 = Float64Array.from([300, 282, 264, 246, 228]);
  convoyRestart(a3, new Uint8Array(TRUCKS));
  assert.deepEqual([...a3], [72, 54, 36, 18, 0]);
  for (let i = 1; i < TRUCKS; i++) assert.ok(a3[i - 1] - a3[i] >= TRUCK_GAP - 1e-9);
  assert.equal(CONVOY_BACK, 300);
});

test('paint hit: the nearest unpainted truck within 8 m', () => {
  const xs = [0, 18, 36], zs = [0, 0, 0], painted = Uint8Array.from([0, 1, 0]);
  assert.equal(paintHit(xs, zs, painted, 2, 1), 0);
  assert.equal(paintHit(xs, zs, painted, 18, 0), -1, 'that one is painted already and the others are far');
  assert.equal(paintHit(xs, zs, painted, 30, 0), 2);
  assert.equal(paintHit(xs, zs, painted, 100, 0), -1);
});

test('the ring rule: rings in any order, a missed ring stays lit; the roof hover is close, low and slow', () => {
  const rings = [{ x: 0, y: 10, z: 0, r: 8 }, { x: 100, y: 10, z: 0, r: 8 }, { x: 200, y: 10, z: 0, r: 8 }];
  const st = createRings(3);
  assert.equal(ringStep(st, rings, 195, 10, -20, 195, 10, 20), 2, 'the third ring first');
  assert.equal(ringStep(st, rings, 50, 10, -20, 50, 10, 20), -1);
  assert.equal(ringStep(st, rings, 0, 30, -20, 0, 30, 20), -1, 'over the first ring: missed, still lit');
  assert.equal(ringStep(st, rings, -5, 12, 0, 5, 12, 0), 0);
  assert.equal(st.count, 2);
  assert.equal(ringStep(st, rings, 0, 10, 0, 0, 10, 0.1), -1, 'a passed ring does not count twice');
  resetRings(st);
  assert.equal(st.count, 0);
  const roof = { x: 0, z: 0, h: 20 };
  assert.ok(overRoof(roof, 2, 20 + HOVER_LOW + 1, 2, 1));
  assert.ok(!overRoof(roof, HOVER_R + 1, 25, 0, 1), 'too far out');
  assert.ok(!overRoof(roof, 0, 20.5, 0, 1), 'too low');
  assert.ok(!overRoof(roof, 0, 25, 0, HOVER_SPEED + 1), 'too fast');
  const h = { t: 0 };
  let ok = false;
  for (let i = 0; i < 119; i++) ok = holdStep(h, true, DT, 2);
  assert.ok(!ok);
  holdStep(h, false, DT, 2);
  assert.equal(h.t, 0, 'the hover is unbroken');
});

test('chain F places on South Beach; lines fit the HUD; rows F1 to F4 are full', () => {
  assert.ok(P, 'all places resolve');
  assert.equal(P.f1.rings.length, RING_N);
  assert.equal(P.f1.roofs.length, 3);
  assert.ok(P.tower.h >= 40 && P.tower.x1 - P.tower.x0 >= 30);
  assert.ok(P.chase.total > 2000 && P.convoy.total > 1300);
  for (const l of chainFLines()) {
    assert.ok(l.length <= MAX_TEXT, 'too long: ' + l);
    assert.ok(!/[\u2013\u2014]/.test(l), 'dash in: ' + l);
  }
  for (const id of ['F1', 'F2', 'F3', 'F4']) {
    const m = MISSION_BY_ID[id];
    assert.ok(m && m.stages && m.stages.length >= 3, id + ' has its stages');
    assert.ok(m.brief && m.brief.length >= 2, id + ' has its brief');
  }
});

// ---- the system with a fake game ----

function fakeGame() {
  const events = createEvents();
  const toasts = [];
  const lines = [];
  const errs = [];
  const progress = defaultProgress();
  for (const id of ['A1', 'A2', 'A3', 'D1']) progress.story.done[id] = 'bronze';
  const game = {
    city, events, time: 0, rng: createRng(5), progress,
    vehicles: [],
    hud: { toast: (t) => toasts.push(t), setEvent: (t) => lines.push(t) },
    traffic: { clearNear() {} },
    map: { markers: [], addLayer: () => ({ remove() {} }) },
    police: { heat: createHeat(), cars: [], get stars() { return game.police.heat.level; } },
    flow: { passes: 0 },
    phone: { zoom: 1 },
    addVehicle(v) { game.vehicles.push(v); return v; },
    removeVehicle(v) { v.removed = true; const i = game.vehicles.indexOf(v); if (i >= 0) game.vehicles.splice(i, 1); },
    enterVehicle(v) { v.driver = 'player'; game.player.vehicle = v; game.player.mode = v.kind; return true; },
    setPlayerMode(m) { game.player.mode = m; },
    errors: { report: (w, e) => errs.push(w + ': ' + (e && e.message)) },
  };
  const sp = P.pad.start;
  game.player = { mode: 'foot', vehicle: null, walker: { x: sp.x, z: sp.z, y: 0, heading: 0, speed: 0, life: 'ok' }, x: sp.x, z: sp.z, heading: sp.heading, wanted: 0 };
  const story = createStorySystem(game, null);
  const f = createStoryChainF(game);
  const got = {};
  for (const n of ['storyMiss', 'storyRetry', 'storyDone', 'storyStage']) events.on(n, (e) => { (got[n] || (got[n] = [])).push(e); });
  return { game, story, f, toasts, lines, got, errs };
}
function step(t, n = 1, each = null) {
  for (let i = 0; i < n; i++) {
    if (each) each();
    t.game.time += DT;
    t.story.fixedUpdate(DT);
    t.f.fixedUpdate(DT);
  }
}
// The flown craft to (x, y, z) heading h, still.
function fly(g, x, y, z, h = 0, onGround = false) {
  const v = g.player.vehicle;
  v.x = v.px = x; v.y = v.py = y; v.z = v.pz = z; v.heading = v.pheading = h;
  v.vx = v.vy = v.vz = 0; v.speed = 0; v.onGround = onGround;
  g.player.x = x; g.player.z = z;
}
function boardCraft(t) {
  const c = t.f.craft;
  assert.ok(c, 'the craft waits at the pad');
  t.game.enterVehicle(c);
  step(t, 3);
}

test('chain F registers four playable missions after D1', () => {
  const t = fakeGame();
  assert.deepEqual(t.f.why, { F1: '', F2: '', F3: '', F4: '' });
  for (const id of ['F1', 'F2', 'F3', 'F4']) assert.ok(t.story.ready(id), id);
  assert.ok(t.story.isOpen('F1') && !t.story.isOpen('F2'));
});

test('F1: six rings in any order, then three slow roof hovers', () => {
  const t = fakeGame(), g = t.game;
  assert.ok(t.story.start('F1'));
  step(t, 2);
  boardCraft(t);
  assert.equal(g.player.vehicle.spec.id, F_CRAFT.F1);
  assert.equal(t.story.run.stage, 1, 'aboard: the rings');
  const R = P.f1.rings;
  for (const i of [5, 4, 3, 2, 1, 0]) {
    fly(g, R[i].x - 30, R[i].y, R[i].z);
    step(t, 1);
    fly(g, R[i].x + 30, R[i].y, R[i].z);
    step(t, 2);
  }
  assert.equal(t.f.rings.count, RING_N);
  step(t, 2);
  assert.equal(t.story.run.stage, 2, 'the roofs');
  for (let k = 0; k < 3; k++) {
    const roof = P.f1.roofs[k];
    fly(g, roof.x, roof.h + 4, roof.z);
    step(t, 125);
  }
  step(t, 3);
  assert.equal(t.story.active, null, 'F1 done');
  assert.ok(g.progress.story.done.F1);
  assert.equal(t.f.stats.hovers, 3);
  assert.deepEqual(t.errs, []);
});

test('F3: the car goes back to the 15 s mark position after 10 s dark; the beam total resumes at 15', () => {
  const t = fakeGame(), g = t.game;
  g.progress.story.done.F1 = g.progress.story.done.F2 = 'bronze';
  assert.ok(t.story.start('F3'));
  step(t, 2);
  boardCraft(t);
  assert.equal(g.player.vehicle.spec.id, F_CRAFT.F3);
  const car = t.f.getaway.v;
  fly(g, car.x - 50, 30, car.z);
  step(t, 3);
  assert.equal(t.f.stage, 'b1', 'found: the beam stage');
  const up = 30, ahead = Math.tan(BEAM_TILT) * up;
  const follow = () => fly(g, car.x - Math.cos(car.heading) * ahead, up, car.z - Math.sin(car.heading) * ahead, car.heading);
  // 10 s on, 5 s off, 10 s on: 20 s in all (the gap does not reset it), so b2.
  let sB2 = -1;
  g.events.on('storyStage', () => { if (t.f.stage === 'b2' && sB2 < 0) sB2 = t.f.getaway.s; });
  step(t, 600, follow);
  step(t, 300, () => fly(g, car.x, 200, car.z));
  step(t, 600, follow);
  assert.equal(t.f.stage, 'b2');
  assert.ok(Math.abs(t.f.beam.total - 20) < 0.1, 'beam ' + t.f.beam.total);
  // Dark for 10 s: a miss, back at b2 with 15 s and the car where it was at the mark.
  step(t, Math.ceil(BEAM_OFF / DT) + 2, () => fly(g, car.x + 400, 60, car.z));
  const miss = (t.got.storyMiss || []).pop();
  assert.ok(miss && miss.reason === F3_DARK_LINE, 'miss ' + JSON.stringify(miss));
  const sMiss = t.f.getaway.s;
  const at = {};
  g.events.on('storyRetry', () => { at.total = t.f.beam.total; at.s = t.f.getaway.s; at.stage = t.f.stage; });
  step(t, 90);
  assert.equal(at.stage, 'b2', 'the retry is at the 15 s mark');
  assert.ok(Math.abs(at.total - BEAM_MARK) < 1e-6, 'beam ' + at.total);
  assert.ok(Math.abs(at.s - sB2) < 1e-6, 'the car is back where it was at the mark: ' + at.s + ' vs ' + sB2);
  assert.ok(at.s < sMiss - 100, 'the car went back: ' + at.s + ' < ' + sMiss);
  assert.ok(g.player.vehicle.y >= 29, 'back in the air');
  // On it again: 30 more seconds and land ahead of him.
  step(t, Math.ceil((BEAM_NEED - BEAM_MARK) / DT) + 5, follow);
  assert.equal(t.f.stage, 'land');
  const a = { x: 0, z: 0, heading: 0 };
  pointAt(P.chase, t.f.getaway.s + 40, a);
  fly(g, a.x, 0, a.z, 0, true);
  step(t, 3);
  assert.equal(t.story.active, null, 'F3 done');
  assert.deepEqual(t.errs, []);
});

test('F4: paint bombs mark trucks; a truck at the rally is a miss and the convoy restarts 300 m back with gaps', () => {
  const t = fakeGame(), g = t.game;
  for (const id of ['F1', 'F2', 'F3']) g.progress.story.done[id] = 'bronze';
  assert.ok(t.story.start('F4'));
  step(t, 2);
  boardCraft(t);
  assert.equal(g.player.vehicle.paintBomb, PAINT, 'the bombs carry paint');
  const tr = t.f.trucks;
  fly(g, tr[0].v.x, 40, tr[0].v.z);
  step(t, 3);
  assert.equal(t.f.stage, 'p1');
  g.events.emit('paintBomb', { x: tr[1].v.x + 2, y: 0, z: tr[1].v.z, color: PAINT });
  step(t, 2);
  assert.equal(t.f.painted, 1);
  assert.equal(tr[1].v.color, PAINT);
  assert.equal(t.f.stage, 'p2');
  // The rest reach the rally.
  const along = t.f.along, total = P.convoy.total;
  const before = [...along];
  for (let i = 0; i < TRUCKS; i++) if (i !== 1) along[i] = total - 1 - i * TRUCK_GAP;
  step(t, 60);
  const miss = (t.got.storyMiss || []).pop();
  assert.ok(miss && miss.reason === F4_ARRIVED_LINE, 'miss ' + JSON.stringify(miss));
  const lead = along[0];
  let at = null;
  g.events.on('storyRetry', () => { at = [...along]; });
  step(t, 90);
  assert.equal(t.f.stage, 'p2', 'back at the paint count');
  assert.ok(at, 'retried');
  assert.ok(Math.abs(at[0] - (lead - CONVOY_BACK)) < 1e-6, 'lead 300 m back: ' + at[0] + ' from ' + lead);
  assert.equal(at[1], before[1], 'the painted truck stays');
  for (const [a, b] of [[0, 2], [2, 3], [3, 4]]) assert.ok(at[a] - at[b] >= TRUCK_GAP - 1e-6, 'gap ' + a + ' ' + b);
  assert.equal(t.f.painted, 1, 'the painted one still counts');
  for (const i of [0, 2, 3, 4]) {
    g.events.emit('paintBomb', { x: tr[i].v.x, y: 0, z: tr[i].v.z, color: PAINT });
    step(t, 2);
  }
  step(t, 3);
  assert.equal(t.story.active, null, 'F4 done');
  assert.deepEqual(t.errs, []);
});

test('a paint bomb from the heavy helicopter makes a paint event and no blast', () => {
  const collision = createCollisionWorld();
  const nodes = [{ id: 0, x: 0, z: 0 }];
  const tc = { nodes, spawn: { x: 0, z: 0, heading: 0 }, isGround: () => true };
  const g = {
    events: createEvents(), collision, city: tc, world: { collision, city: tc }, seaY: -0.6,
    vehicles: [], actors: [], time: 0,
    player: { mode: 'foot', vehicle: null, walker: createWalker(0, 0, 0), x: 0, z: 0, y: 0, health: 100, wanted: 0 },
  };
  createCombat(g, { seed: 1 });
  const spec = { id: 'testheli', kind: 'heli', length: 10, width: 9, height: 3.2, health: 360, mounts: ['drop'] };
  const c = { kind: 'heli', spec, x: 0, y: 30, z: 0, heading: 0, pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0, speed: 0, health: 360, wrecked: false, radius: 4, onGround: false, paintBomb: PAINT };
  g.vehicles.push(c);
  const car = { kind: 'car', spec: { id: 'sedan', health: 1000 }, x: 0, z: 0, y: 0, heading: 0, speed: 0, health: 1000, radius: 2, vx: 0, vz: 0 };
  g.vehicles.push(car);
  const paint = [], ex = [];
  g.events.on('paintBomb', (e) => paint.push({ ...e }));
  g.events.on('explosion', (e) => ex.push({ ...e }));
  assert.ok(g.combat.fireMount(c, 'drop', 1, 0, 0));
  for (let i = 0; i < 400 && !paint.length; i++) g.combat.fixedUpdate(DT);
  assert.equal(paint.length, 1);
  assert.equal(paint[0].color, PAINT);
  assert.ok(Math.hypot(paint[0].x, paint[0].z) < 3);
  for (let i = 0; i < 30; i++) g.combat.fixedUpdate(DT);
  assert.equal(ex.filter((e) => !e.paint).length, 0, 'no blast');
  assert.equal(car.health, 1000, 'no damage');
});
