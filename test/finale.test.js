// Work package 14 of docs/DESIGN_PLAY.md: the finale. The pure rules of
// src/world/sbfinale.js (rams with mercy, the lose clock, the drop, the
// fireworks shows, the last three encounters' rules and unlocks), the A4
// and A5 places on the real South Beach map, src/systems/storyfinale.js
// with a fake game (no document, no scene: A4 and A5 played through, a
// miss and its retry, Marla's taunt), the daynight hour hook and the late
// encounters in src/systems/encounters.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { planFronts } from '../src/world/sbfronts.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';
import { createRng } from '../src/core/rng.js';
import { createHeat, MAX_HEAT } from '../src/core/heat.js';
import { MAX_TEXT } from '../src/core/mission.js';
import { MISSION_BY_ID, clean } from '../src/world/sbstory.js';
import { readFileSync } from 'node:fs';
import { createVehicle } from '../src/entities/vehicle.js';
import { drawnLanePoint } from '../src/world/junctions.js';
import {
  TAUNTS, TAUNT_DELAY, A4_PASSED, A4_RAMS, PULL_S, A4_STARS, LIMO_LOSE, LOSE_S, FIRE_SHOW, FIRE_GAP, FIRE_COLORS,
  LATE_KINDS, LATE_LIMIT, LATE_IGNORE, TIP_R, RAID_CREW,
  ramsNeed, a4RamLine, ramCounts, convoyStart, yachtNeed, loseStep, overBoat, a4Places, a5Places,
  fireworksEarned, crossedHour, createShow, startShow, showStep,
  lateUnlocked, createLate, startLate, createLateFacts, stepLate, inShot, lateLine, finaleLines,
} from '../src/world/sbfinale.js';
import { pointAt } from '../src/world/sbchainf.js';
import { createStorySystem } from '../src/systems/story.js';
import { createStoryFinale } from '../src/systems/storyfinale.js';
import { createDayNight } from '../src/systems/daynight.js';
import { createEncounters } from '../src/systems/encounters.js';
import { createCrew } from '../src/systems/crew.js';

const DT = 1 / 60;
const DASH = /[–—]/;
const city = regionCity('south-beach');
if (!city.fronts) city.fronts = planFronts(city);

// ---- pure rules ----

test('every finale line fits the HUD with no dashes; the A4 and A5 rows are full', () => {
  for (const l of finaleLines()) {
    assert.ok(typeof l === 'string' && l.length > 0 && l.length <= MAX_TEXT, 'too long: ' + l);
    assert.ok(!DASH.test(l), 'dash in: ' + l);
  }
  for (const id of ['A4', 'A5']) {
    const m = MISSION_BY_ID[id];
    assert.ok(m && m.stages && m.stages.length >= 4, id + ' has its stages');
    assert.ok(m.brief && m.brief.length >= 2, id + ' has its brief');
    for (const b of m.brief) assert.ok(!DASH.test(b), b);
  }
  for (const id of Object.keys(TAUNTS)) assert.ok(MISSION_BY_ID[id], 'a taunt for a real mission: ' + id);
});

test('A4 and A5 pars: a time and a clean run, and the seen bot (play-hour) beats the time with 15 percent spare', () => {
  const seen = JSON.parse(readFileSync(new URL('../docs/seen/play-hour.json', import.meta.url), 'utf8')).numbers;
  for (const id of ['A4', 'A5']) {
    const p = MISSION_BY_ID[id].par;
    assert.deepEqual(p, clean(p.time), id + ': a clean run is the second target');
    const t = seen[id + 'Seconds'];
    assert.ok(Number.isFinite(t) && t > 0, id + ' timed in docs/seen/play-hour.json');
    assert.ok(t * 1.15 <= p.time, `${id}: the bot took ${t} s, the par is ${p.time} s`);
  }
  assert.equal(MISSION_BY_ID.A4.par.time, 210, 'the first guess kept');
  assert.equal(MISSION_BY_ID.A5.par.time, 330, 'the first guess kept');
});

test('rams: 3, 3 and 2 with mercy; a ram counts when hard enough and not inside the cool down', () => {
  assert.deepEqual([ramsNeed(1), ramsNeed(0.9), ramsNeed(0.8)], [3, 3, 2]);
  assert.deepEqual([yachtNeed(1), yachtNeed(0.9), yachtNeed(0.8)], [3, 3, 2]);
  assert.equal(a4RamLine(5, 3), 'Ram the cash van: 3 of 3');
  assert.ok(ramCounts(4, 2));
  assert.ok(!ramCounts(2, 2), 'a nudge');
  assert.ok(!ramCounts(8, 0.5), 'the same crash again');
  const c = new Float64Array(3);
  convoyStart(70, c);
  assert.deepEqual([...c], [70, 88, 106]);
});

test('the lose clock counts seconds far in a row, longer with mercy; the drop is near and low over the boat', () => {
  const c = { t: 0 };
  let lost = false;
  for (let i = 0; i < LOSE_S * 60 - 1; i++) lost = loseStep(c, true, DT);
  assert.ok(!lost);
  loseStep(c, false, DT);
  assert.equal(c.t, 0, 'near again: the clock starts over');
  for (let i = 0; i < LOSE_S * 60; i++) lost = loseStep(c, true, DT);
  assert.ok(lost);
  c.t = 0;
  for (let i = 0; i < LOSE_S * 60 + 5; i++) lost = loseStep(c, true, DT, LOSE_S, 0.8);
  assert.ok(!lost, 'mercy gives more time');
  assert.ok(overBoat(0, 10, 0, 5, 5));
  assert.ok(!overBoat(0, 30, 0, 0, 0), 'too high');
  assert.ok(!overBoat(30, 5, 0, 0, 0), 'too far');
  assert.ok(overBoat(20, 5, 0, 0, 0, 0, 0.8), 'mercy widens it');
});

test('fireworks: earned by C4 or A5; the hour is crossed once a lap, also over midnight; a show is seeded', () => {
  assert.ok(!fireworksEarned({ done: { A4: 'gold' } }));
  assert.ok(fireworksEarned({ done: { C4: 'bronze' } }));
  assert.ok(fireworksEarned({ done: { A5: 'bronze' } }));
  assert.ok(crossedHour(20.99, 21.01, 21));
  assert.ok(!crossedHour(21.01, 21.02, 21));
  assert.ok(crossedHour(23.99, 0.02, 0), 'over midnight');
  assert.ok(!crossedHour(23.99, 0.02, 21));
  const run = (seed) => {
    const sh = startShow(createShow()), rng = createRng(seed), out = { x: 0, y: 0, z: 0, color: 0 }, got = [];
    for (let i = 0; i < (FIRE_SHOW + 2) * 60; i++) if (showStep(sh, DT, rng, out)) got.push([+out.x.toFixed(3), +out.y.toFixed(3), out.color]);
    return got;
  };
  const a = run(21021);
  assert.deepEqual(a, run(21021), 'the same seed: the same show');
  assert.ok(a.length >= FIRE_SHOW / FIRE_GAP[1] - 1 && a.length <= FIRE_SHOW / FIRE_GAP[0] + 1, 'bursts ' + a.length);
  for (const b of a) assert.ok(FIRE_COLORS.includes(b[2]));
});

test('late encounters: unlocks, win and leave rules, the photo cone, the line', () => {
  assert.deepEqual(LATE_KINDS, ['stagefright', 'tipoff', 'raid']);
  assert.ok(!lateUnlocked('stagefright', { done: {} }));
  assert.ok(lateUnlocked('stagefright', { done: { C1: 'bronze' } }));
  assert.ok(lateUnlocked('tipoff', { done: { D1: 'bronze' } }));
  assert.ok(!lateUnlocked('raid', { done: { C1: 'gold' } }, 99));
  assert.ok(lateUnlocked('raid', { done: {} }, 100));
  for (const k of LATE_KINDS) assert.ok(LATE_LIMIT[k] >= 20 && LATE_LIMIT[k] <= 60, k);
  const e = createLate(), f = createLateFacts();
  const run = (kind, each, n) => { startLate(e, kind); let r = ''; for (let i = 0; i < n && !r; i++) { each(i); r = stepLate(e, DT, f); } return r; };
  f.dist = 100;
  assert.equal(run('stagefright', (i) => { f.jumped = i === 30; f.bad = false; }, 120), 'won');
  assert.equal(run('stagefright', (i) => { f.jumped = false; f.bad = i === 30; }, 120), 'gone', 'a bad landing');
  f.bad = false; f.jumped = false; f.dist = 200;
  assert.equal(run('tipoff', () => {}, LATE_IGNORE * 60 + 5), 'gone', 'ignored');
  f.dist = 20;
  assert.equal(run('tipoff', (i) => { f.shot = i === 600; }, 2000), 'won');
  f.shot = false; f.out = 0;
  assert.equal(run('raid', (i) => { f.out = Math.min(RAID_CREW, i >> 7); }, 2000), 'won');
  f.out = 0;
  assert.equal(run('raid', () => {}, LATE_LIMIT.raid * 60 + 5), 'gone', 'out of time');
  assert.ok(inShot(0, 0, 0, 20, 3));
  assert.ok(!inShot(0, 0, 0, -20, 0), 'behind the camera');
  assert.ok(!inShot(0, 0, 0, TIP_R + 2, 0), 'too far');
  startLate(e, 'tipoff');
  assert.equal(lateLine(e), 'Tip-Off: photo of the Anchor · 0:30');
});

test('A4 and A5 places resolve on South Beach from names and the shore', () => {
  const P4 = a4Places(city), P5 = a5Places(city);
  assert.ok(P4 && P5);
  assert.ok(P4.stopS > 1000 && P4.line.total > P4.stopS, 'the van runs over a km before 23rd');
  assert.ok(P4.vanS < P4.stopS);
  assert.ok(Math.hypot(P4.pier.x - P4.start.x, P4.pier.z - P4.start.z) > 300, 'the pier is a drive away');
  assert.ok(P5.limo.total > 1500 && P5.limo.total < 3000, 'limo run ' + P5.limo.total);
  assert.ok(P5.block.length >= 1, 'the roadblock');
  assert.ok(P5.tow, 'Pip on a side street');
  assert.ok(P5.boat.total > 300 && P5.yacht.total > 600);
  assert.equal(P5.flashes.length, 3);
  assert.equal(P5.fires.length, 3);
});

// ---- the system with a fake game ----

function fakeGame(done, opts = {}) {
  const events = createEvents();
  const toasts = [], lines = [], errs = [];
  const progress = defaultProgress();
  for (const id of done) progress.story.done[id] = 'bronze';
  let hour = 12;
  const game = {
    city, events, time: 0, rng: createRng(5), progress, seaY: -0.6,
    vehicles: [],
    hud: { toast: (t) => toasts.push(t), setEvent: (t) => lines.push(t) },
    traffic: { clearNear() {} },
    map: { markers: [], addLayer: () => ({ remove() {} }) },
    police: { heat: createHeat(), cars: [], get stars() { return game.police.heat.level; } },
    flow: { passes: 0 },
    addVehicle(v) { game.vehicles.push(v); return v; },
    removeVehicle(v) { v.removed = true; const i = game.vehicles.indexOf(v); if (i >= 0) game.vehicles.splice(i, 1); },
    enterVehicle(v) { if (game.player.vehicle) game.player.vehicle.driver = null; v.driver = 'player'; game.player.vehicle = v; game.player.mode = v.kind; return true; },
    setPlayerMode(m) { game.player.mode = m; },
    errors: { report: (w, e) => errs.push(w + ': ' + (e && e.message)) },
    daynight: opts.daynight || { setHour(h) { hour = h; } },
  };
  game.player = { mode: 'foot', vehicle: null, walker: { x: 0, z: 0, y: 0, heading: 0, speed: 0, life: 'ok' }, x: 0, z: 0, heading: 0, wanted: 0 };
  const story = createStorySystem(game, null);
  const f = createStoryFinale(game);
  const got = {};
  for (const n of ['storyMiss', 'storyRetry', 'storyDone', 'storyStage', 'explosion']) events.on(n, (e) => { (got[n] || (got[n] = [])).push(e); });
  return { game, story, f, toasts, lines, got, errs, hour: () => hour };
}
function step(t, n = 1, each = null) {
  for (let i = 0; i < n; i++) {
    if (each) each(i);
    t.game.time += DT;
    t.story.fixedUpdate(DT);
    t.f.fixedUpdate(DT);
  }
}
function put(g, x, z, h = 0, y = 0) {
  const v = g.player.vehicle;
  v.x = v.px = x; v.z = v.pz = z; v.y = v.py = y; v.heading = v.pheading = h;
  v.vx = v.vz = v.vy = 0; v.speed = 0; v.onGround = y <= 0.1;
  g.player.x = x; g.player.z = z;
}
const A4_DONE = ['A1', 'A2', 'A3', 'B1', 'B2', 'E1', 'E2'];
const A5_DONE = ['A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3', 'B4', 'E1', 'E2', 'E3', 'F1', 'F2', 'F3', 'F4', 'D1'];

test('A4 and A5 register over the table rows and open by the chain rules', () => {
  const t = fakeGame(A4_DONE);
  assert.deepEqual(t.f.why, { A4: '', A5: '' });
  assert.ok(t.story.ready('A4') && t.story.ready('A5'));
  assert.ok(t.story.isOpen('A4'));
  assert.ok(!t.story.isOpen('A5'), 'A5 waits for three finished chains');
  const u = fakeGame(A5_DONE);
  assert.ok(u.story.isOpen('A5'));
});

test('A4: night, the convoy rolls, three rams pull the van over, take it, three stars to the pier', () => {
  const t = fakeGame(A4_DONE), g = t.game;
  assert.ok(t.story.start('A4'));
  step(t, 2);
  assert.equal(t.hour(), 22, 'night');
  const car = t.f.a4Car;
  assert.ok(car && car.spec.id === 'muscle');
  g.enterVehicle(car);
  step(t, 3);
  assert.equal(t.f.stage, 'ram');
  const van = t.f.van;
  assert.ok(van && t.f.escorts[0] && t.f.escorts[1]);
  // Behind the van: it sets off; each hard crash a second apart counts.
  const x0 = van.x;
  step(t, 120, () => put(g, van.x - Math.cos(van.heading) * 12, van.z - Math.sin(van.heading) * 12, van.heading));
  assert.ok(Math.hypot(van.x - x0, 0) > 1 || van.speed > 5, 'the van rolls');
  for (let r = 0; r < A4_RAMS; r++) {
    g.events.emit('vehicleCrash', car, van, 6);
    g.events.emit('vehicleCrash', car, van, 6); // the same crash: no count
    step(t, 70, () => put(g, van.x - Math.cos(van.heading) * 12, van.z - Math.sin(van.heading) * 12, van.heading));
  }
  assert.equal(t.f.rams, A4_RAMS);
  assert.ok(van.health <= van.spec.health * 0.5 + 1, 'smoking');
  step(t, Math.ceil(PULL_S * 60) + 5);
  assert.equal(t.f.stage, 'take');
  g.enterVehicle(van);
  step(t, 3);
  assert.equal(t.f.stage, 'pier');
  // One step below with a point pending: the police step it up (the other chains' way).
  assert.equal(g.police.heat.level + g.police.heat.points, A4_STARS, 'three stars');
  assert.equal(g.police.heat.ceiling, A4_STARS);
  const pier = t.f.places.A4.pier;
  put(g, pier.x, pier.z);
  step(t, 30);
  assert.equal(t.story.active, null, 'A4 done');
  assert.ok(g.progress.story.done.A4);
  assert.equal(g.police.heat.ceiling, MAX_HEAT, 'the ceiling is back');
  assert.ok(!g.vehicles.includes(t.f.escorts[0] || {}), 'the escorts are gone');
  // Marla's taunt, a few seconds after the card.
  step(t, Math.ceil(TAUNT_DELAY * 60) + 2);
  assert.ok(t.toasts.includes(TAUNTS.A4), 'taunt: ' + t.toasts.join(' | '));
  assert.deepEqual(t.errs, []);
});

test('A4: the van past 23rd is a miss; the retry puts the convoy back where it waited', () => {
  const t = fakeGame(A4_DONE), g = t.game;
  assert.ok(t.story.start('A4'));
  step(t, 2);
  g.enterVehicle(t.f.a4Car);
  step(t, 3);
  const van = t.f.van, P4 = t.f.places.A4;
  const start = { x: van.x, z: van.z };
  // Follow far behind (no rams) until the van passes 23rd.
  const n = Math.ceil((P4.stopS - P4.vanS) / 11 * 60) + 120;
  for (let i = 0; i < n && !t.got.storyMiss; i++) step(t, 1, () => put(g, van.x - Math.cos(van.heading) * 40, van.z - Math.sin(van.heading) * 40, van.heading));
  const miss = (t.got.storyMiss || []).pop();
  assert.ok(miss && miss.reason === A4_PASSED, 'miss ' + JSON.stringify(miss));
  const at = {};
  g.events.on('storyRetry', () => { at.x = t.f.van.x; at.z = t.f.van.z; at.rams = t.f.rams; });
  step(t, 90);
  assert.equal(t.f.stage, 'ram', 'back at the rams');
  assert.ok(Number.isFinite(at.x), 'retried');
  assert.ok(Math.hypot(at.x - start.x, at.z - start.z) < 2, 'the van waits again');
  assert.equal(at.rams, 0);
  assert.deepEqual(t.errs, []);
});

test('A5: three acts, the cast shows up, Marla goes in the sea; the rewards are granted', () => {
  const t = fakeGame(A5_DONE), g = t.game;
  assert.ok(t.story.start('A5'));
  step(t, 2);
  g.enterVehicle(t.f.a5Car);
  step(t, 3);
  assert.equal(t.f.stage, 'limo');
  assert.ok(t.f.block.length >= 1 && t.f.tow, 'the roadblock and Pip\'s truck');
  const limo = t.f.limo;
  const P5 = t.f.places.A5;
  const n = Math.ceil(P5.limo.total / 20 * 60) + 300;
  let i = 0;
  while (t.f.stage === 'limo' && i++ < n) {
    g.police.heat.level = 2; // stars from the chase
    step(t, 1, () => put(g, limo.x - Math.cos(limo.heading) * 15, limo.z - Math.sin(limo.heading) * 15, limo.heading));
  }
  assert.equal(t.f.stage, 'heli', 'caught at the hotel');
  assert.equal(g.police.heat.level, 0, 'act 2 starts with no stars');
  assert.equal(t.f.stats.flashes, 3, 'Nia flashed');
  assert.equal(t.f.stats.fires, 3, 'Kip fired');
  assert.ok(t.got.explosion.some((e) => e.firework), 'fireworks');
  g.enterVehicle(t.f.heli);
  step(t, 3);
  assert.equal(t.f.stage, 'follow');
  const boat = t.f.marlaBoat;
  i = 0;
  while (t.f.stage === 'follow' && i++ < 60 * 90) step(t, 1, () => put(g, boat.x - 40, boat.z, 0, 30));
  assert.equal(t.f.stage, 'drop');
  const b = t.f.brineBoat;
  assert.ok(b);
  step(t, 3, () => put(g, b.x + 2, b.z, 0, 8));
  assert.equal(t.f.stage, 'yacht');
  assert.equal(g.player.vehicle, b, 'in Brine\'s boat');
  assert.equal(t.f.heli, null, 'the copter is parked away');
  const y = t.f.yacht;
  for (let r = 0; r < 3; r++) {
    g.events.emit('vehicleCrash', b, y, 5);
    step(t, 80);
  }
  assert.equal(t.f.yachtRams, 3);
  step(t, 60 * 3);
  assert.equal(t.story.active, null, 'A5 done');
  assert.ok(g.progress.story.done.A5);
  assert.deepEqual(t.errs, []);
});

test('A5: losing the limo for 8 s is a miss and the retry starts act 1 again', () => {
  const t = fakeGame(A5_DONE), g = t.game;
  assert.ok(t.story.start('A5'));
  step(t, 2);
  g.enterVehicle(t.f.a5Car);
  step(t, 3);
  const p = { x: g.player.vehicle.x, z: g.player.vehicle.z };
  let i = 0;
  while (!(t.got.storyMiss && t.got.storyMiss.length) && i++ < 60 * 60) step(t, 1, () => put(g, p.x, p.z));
  const miss = t.got.storyMiss.pop();
  assert.equal(miss.reason, 'Marla got away');
  assert.ok(i * DT > LOSE_S && i * DT < LOSE_S + (LIMO_LOSE + 100) / 20 + 5);
  step(t, 90);
  assert.equal(t.f.stage, 'limo');
  const L = { x: 0, z: 0, heading: 0 };
  pointAt(t.f.places.A5.limo, 60, L);
  assert.ok(Math.hypot(t.f.limo.x - L.x, t.f.limo.z - L.z) < 2, 'she waits again');
  assert.deepEqual(t.errs, []);
});

test('the nightly show starts at 9 once earned, through the daynight hour hook', () => {
  const dnGame = { clock: 20.99, progress: { settings: { reduceMotion: true } } };
  const dn = createDayNight(dnGame);
  const t = fakeGame(['A1'], { daynight: dn });
  // The hook needs the clock on the game the finale reads.
  dnGame.clock = 20.98;
  let i = 0;
  while (dnGame.clock < 21.05 && i++ < 60 * 120) dn.fixedUpdate(DT);
  assert.equal(t.f.stats.shows, 0, 'not earned yet');
  t.game.progress.story.done.A5 = 'gold';
  dnGame.clock = 20.98;
  i = 0;
  while (dnGame.clock < 21.05 && i++ < 60 * 120) dn.fixedUpdate(DT);
  assert.equal(t.f.stats.shows, 1);
  step(t, 60 * 10);
  assert.ok(t.f.stats.bursts > 3, 'bursts ' + t.f.stats.bursts);
  const e = t.got.explosion.find((x) => x.firework);
  assert.ok(e && e.puff && e.paint && !e.source, 'a colored puff without a source');
  // A lap later it fires again.
  const before = t.f.stats.shows;
  dnGame.clock = 21.5;
  i = 0;
  while (!(dnGame.clock > 21.02 && dnGame.clock < 21.5) && i++ < 60 * 60 * 30) dn.fixedUpdate(DT);
  assert.equal(t.f.stats.shows, before + 1, 'once a lap');
});

test('daynight onHour: once as the clock passes; never on setHour; removable', () => {
  const g = { clock: 8.9 };
  const dn = createDayNight(g, { dayMinutes: 14 });
  const hits = [];
  const off = dn.onHour(9, (h) => hits.push(h));
  dn.onHour(0, () => hits.push(0));
  for (let i = 0; i < 60 * 30; i++) dn.fixedUpdate(DT);
  assert.deepEqual(hits, [9]);
  dn.setHour(10);
  dn.setHour(8.5);
  assert.deepEqual(hits, [9]);
  g.clock = 23.99;
  for (let i = 0; i < 60 * 10; i++) dn.fixedUpdate(DT);
  assert.deepEqual(hits, [9, 0], 'over midnight');
  off();
  g.clock = 8.99;
  for (let i = 0; i < 60 * 10; i++) dn.fixedUpdate(DT);
  assert.deepEqual(hits, [9, 0], 'removed');
});

// ---- the last three encounters in game.encounters ----

function startOn(name, zLo, zHi) {
  for (const e of city.edges) {
    if (e.name !== name || e.length < 80 || !e.oneway) continue;
    const a = city.nodes[e.a], b = city.nodes[e.b];
    if (a.z < zLo || a.z > zHi || !(b.z < a.z)) continue;
    const lp = drawnLanePoint(city, e, e.a, 20, 0, { x: 0, z: 0, heading: 0 });
    return { x: lp.x, z: lp.z, heading: lp.heading };
  }
  return null;
}
const WASH = startOn('Washington Avenue', -900, -300);
function encGame(done, turf = 0) {
  const events = createEvents();
  const car = createVehicle('sedan', WASH.x, WASH.z, WASH.heading, null);
  car.driver = 'player';
  const vehicles = [car];
  const toasts = [], fed = [], spots = [];
  const progress = defaultProgress();
  for (const id of done) progress.story.done[id] = 'bronze';
  const game = {
    city, events, vehicles, actors: [], time: 0, world: { city, time: 0 }, progress,
    player: { mode: 'car', vehicle: car, x: car.x, z: car.z, y: 0, heading: car.heading, wanted: 0 },
    hud: { toast: (t) => toasts.push(t), setEvent() {} },
    flow: { feed: (k, n, text) => fed.push([n, text]) },
    turf: { districtOf: () => 'washington', turf: () => turf, add: () => 1 },
    stunts: { addSpot: (s) => { spots.push(s); return s; }, removeSpot: (s) => { const i = spots.indexOf(s); if (i >= 0) spots.splice(i, 1); return i >= 0; } },
    story: { active: null, onPhoto() { game.shots = (game.shots || 0) + 1; } },
    addVehicle(v) { vehicles.push(v); return v; },
    removeVehicle(v) { const i = vehicles.indexOf(v); if (i >= 0) vehicles.splice(i, 1); v.removed = true; },
  };
  game.crew = createCrew(game, { ambient: false });
  const sys = createEncounters(game);
  return { game, car, sys, toasts, fed, spots };
}

test('late encounters: none before their unlocks; the first four\'s offers are unchanged', () => {
  const log = (done) => {
    const g = encGame(done);
    const out = [];
    for (let k = 0; k < 6; k++) {
      g.sys.cancel();
      g.game.crew.clear();
      for (const v of g.game.vehicles.slice()) if (v !== g.car) g.game.removeVehicle(v);
      g.sys.offerNow();
      g.sys.fixedUpdate(DT);
      out.push(g.sys.active);
    }
    return { out, rolls: g.sys.stats.late.rolls };
  };
  const a = log([]);
  assert.equal(a.rolls, 0, 'no draw while nothing is open');
  for (const k of a.out) assert.ok(!LATE_KINDS.includes(k), k);
  const b = log(['C1', 'D1']);
  assert.ok(b.rolls > 0);
  assert.ok(b.out.some((k) => LATE_KINDS.includes(k)), 'a late one comes: ' + b.out.join(','));
});

test('Stage Fright: a ramp ahead; a clean landing off it wins and pays', () => {
  const g = encGame(['C1']);
  g.sys.only = 'stagefright';
  g.sys.offerNow();
  g.sys.fixedUpdate(DT);
  assert.equal(g.sys.active, 'stagefright');
  const spot = g.sys.lateSpot;
  assert.ok(spot && g.spots.includes(spot));
  const d = Math.hypot(spot.x - g.car.x, spot.z - g.car.z);
  assert.ok(d > 100 && d < 220, 'ahead ' + d);
  g.car.air = { on: false, spot };
  g.game.events.emit('stunt', { spot, ok: true, points: 100 });
  g.sys.fixedUpdate(DT);
  assert.equal(g.sys.active, null);
  assert.equal(g.sys.stats.late.won.stagefright, 1);
  assert.equal(g.fed.length, 1);
  assert.equal(g.spots.length, 0, 'the ramp is taken away');
});

test('Tip-Off: an Anchor on the sidewalk; a photo of them from near enough wins', () => {
  const g = encGame(['D1']);
  g.sys.only = 'tipoff';
  g.sys.offerNow();
  g.sys.fixedUpdate(DT);
  assert.equal(g.sys.active, 'tipoff');
  const m = g.sys.target;
  assert.ok(m && m.active);
  g.game.story.onPhoto();
  g.sys.fixedUpdate(DT);
  assert.equal(g.sys.active, 'tipoff', 'too far for the photo');
  assert.equal(g.game.shots, 1, 'the story host still hears the shutter');
  g.car.x = g.game.player.x = m.x - 15; g.car.z = g.game.player.z = m.z;
  g.game.camHeading = 0;
  g.game.story.onPhoto();
  g.sys.fixedUpdate(DT);
  assert.equal(g.sys.active, null);
  assert.equal(g.sys.stats.late.won.tipoff, 1);
});

test('Raid: three hostile Anchors by their van where the turf is 100; all out wins', () => {
  const g = encGame([], 100);
  assert.deepEqual(g.sys.lateOpen(), ['raid']);
  g.sys.only = 'raid';
  g.sys.offerNow();
  g.sys.fixedUpdate(DT);
  assert.equal(g.sys.active, 'raid');
  const grp = g.sys.lateGroup;
  assert.equal(grp.members.length, RAID_CREW);
  assert.ok(grp.hostile);
  for (const m of grp.members) m.life = 'out';
  g.sys.fixedUpdate(DT);
  assert.equal(g.sys.active, null);
  assert.equal(g.sys.stats.late.won.raid, 1);
});

test('a running late encounter does not allocate in a step', () => {
  const g = encGame(['D1']);
  g.sys.only = 'tipoff';
  g.sys.offerNow();
  g.sys.fixedUpdate(DT);
  g.sys.late.limit = 1e9;
  const m = g.sys.target;
  g.car.x = g.game.player.x = m.x - 40; g.car.z = g.game.player.z = m.z;
  if (global.gc) global.gc();
  for (let i = 0; i < 60000; i++) g.sys.fixedUpdate(DT);
  if (global.gc) global.gc();
  const before = process.memoryUsage().heapUsed;
  for (let i = 0; i < 300000; i++) g.sys.fixedUpdate(DT);
  const grew = process.memoryUsage().heapUsed - before;
  assert.equal(g.sys.active, 'tipoff');
  assert.ok(grew < 1.5e6, 'heap grew ' + grew);
});
