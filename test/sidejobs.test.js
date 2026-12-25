// Work package 10 of docs/DESIGN_PLAY.md: wanted payoffs and two side jobs.
// The ladders (Fare Streak, Night Shift), the tip math, trophies once only,
// turf from escapes inside the encounter cap, the Most Wanted record and its
// save, the phone's two groups, and the system on the real South Beach map
// with a fake game (no document, no scene).
import test from 'node:test';
import assert from 'node:assert/strict';
import v8 from 'node:v8';
import vm from 'node:vm';
import { regionCity } from './regionfixture.js';
import { planFronts } from '../src/world/sbfronts.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress, sanitizeProgress, sanitizeLoop } from '../src/core/save.js';
import { createRng } from '../src/core/rng.js';
import { createHeat } from '../src/core/heat.js';
import { MAX_TEXT } from '../src/core/mission.js';
import { createStory, defaultStory, sanitizeStory, TURF_CAP } from '../src/core/story.js';
import { defaultLoop, noteWanted, wantedText } from '../src/core/records.js';
import { owns } from '../src/core/wallet.js';
import { RAMS_STOP, STILL_T } from '../src/core/encounters.js';
import {
  fareLimit, farePay, streakFactor, tipStep, createFareRun, startStreak, nextFare, createFareFacts, stepFare,
  createShiftRun, startShift, nextCar, createShiftFacts, stepShift, shiftPace, shiftEscorts, shiftSpec, shiftPay,
  FARE_MIN_S, FARE_MAX_S, FARE_BASE, FARE_PER_M, TIP_TOP, TIP_START, TIP_NEAR, TIP_HIT, FARE_R, SHIFT_LIMIT,
  TROPHIES, trophyFor, trophyOf, trophyCars, trophyCard, escapeTurf, sideLines, bestLine, clockShort,
} from '../src/core/sidejobs.js';
import { JOB_GROUPS, contactRows, contactLine } from '../src/core/phone.js';
import { createStorySystem } from '../src/systems/story.js';
import { createStorySlice } from '../src/systems/storyslice.js';
import { createSideJobs } from '../src/systems/sidejobs.js';
import { createRouter, createRoute } from '../src/core/route.js';
import { VEHICLE_SPECS } from '../src/entities/vehicle.js';
import { TANK_SPECS } from '../src/entities/tank.js';

const DT = 1 / 60;
const DASH = /[\u2013\u2014]/;
const city = regionCity('south-beach');
if (!city.fronts) city.fronts = planFronts(city);

// ---- the tip math ----

test('tip math: base by distance, tip by the meter, 10 percent more for each fare in a row', () => {
  assert.equal(streakFactor(0), 1);
  assert.equal(streakFactor(3), 1.3);
  const p = farePay(300, 0.5, 0);
  assert.deepEqual(p, { base: FARE_BASE + 300 * FARE_PER_M, tip: TIP_TOP * 0.5, total: FARE_BASE + 300 * FARE_PER_M + TIP_TOP * 0.5 });
  const q = farePay(300, 0.5, 2);
  assert.equal(q.base, Math.round((FARE_BASE + 300 * FARE_PER_M) * 1.2));
  assert.equal(q.tip, Math.round(TIP_TOP * 0.5 * 1.2));
  assert.equal(farePay(300, 7, 0).tip, TIP_TOP, 'the meter tops out at 1');
  assert.equal(farePay(-5, NaN, -3).total, FARE_BASE, 'bad input pays the base');
  // The clock: 30 to 60 s, longer for a longer drop.
  assert.equal(fareLimit(0), FARE_MIN_S);
  assert.equal(fareLimit(1e6), FARE_MAX_S);
  assert.ok(fareLimit(380) > fareLimit(200));
  for (let m = 0; m < 2000; m += 37) assert.ok(fareLimit(m) >= 30 && fareLimit(m) <= 60);
  // The meter: speed, near misses and air raise it, hits lower it.
  const f = { speed: 0, near: 0, air: false, hits: 0 };
  assert.equal(tipStep(0.5, f, DT), 0.5, 'a calm step leaves it');
  f.speed = 30;
  assert.ok(tipStep(0.5, f, DT) > 0.5, 'speed');
  f.speed = 0; f.near = 1;
  assert.equal(+tipStep(0.5, f, DT).toFixed(6), 0.5 + TIP_NEAR);
  f.near = 0; f.air = true;
  assert.ok(tipStep(0.5, f, DT) > 0.5, 'air');
  f.air = false; f.hits = 2;
  assert.equal(+tipStep(0.5, f, DT).toFixed(6), +(0.5 - 2 * TIP_HIT).toFixed(6));
  f.hits = 50;
  assert.equal(tipStep(0.5, f, DT), 0, 'never below 0');
  f.hits = 0; f.near = 100;
  assert.equal(tipStep(0.5, f, DT), 1, 'never above 1');
});

test('Fare Streak ladder: fares in a row with the pay rising, the streak ends on a timeout', () => {
  const run = startStreak(createFareRun());
  const F = createFareFacts();
  const tips = [];
  for (let k = 0; k < 3; k++) {
    nextFare(run, 300);
    F.dist = 200; F.speed = 15;
    for (let i = 0; i < 60 * 10; i++) assert.equal(stepFare(run, F, DT), '');
    F.dist = FARE_R - 1; F.speed = 0;
    assert.equal(stepFare(run, F, DT), 'paid');
    tips.push(run.last.tip);
  }
  assert.equal(run.n, 3);
  assert.ok(tips[0] < tips[1] && tips[1] < tips[2], 'the tip rises fare by fare: ' + tips);
  assert.equal(run.total, tips.reduce((a, b) => a + b, 0) + [0, 1, 2].reduce((a, k) => a + Math.round((FARE_BASE + 300 * FARE_PER_M) * streakFactor(k)), 0));
  // Rolling through the drop is not a stop.
  nextFare(run, 300);
  F.dist = 2; F.speed = 8;
  assert.equal(stepFare(run, F, DT), '');
  // Out of time: the streak is over, its level stays.
  F.dist = 300;
  let r = '';
  for (let i = 0; i < 60 * 61 && !r; i++) r = stepFare(run, F, DT);
  assert.equal(r, 'timeout');
  assert.equal(run.on, false);
  assert.equal(run.n, 3);
  assert.equal(stepFare(run, F, DT), '', 'a finished streak does nothing');
  // Leaving the taxi ends it at once.
  startStreak(run); nextFare(run, 250);
  F.inTaxi = false;
  assert.equal(stepFare(run, F, DT), 'timeout');
  assert.equal(run.tip, TIP_START);
});

test('Night Shift ladder: each car faster with more escorts; stopped by rams or a wreck; over when one gets away', () => {
  for (let i = 1; i < 12; i++) assert.ok(shiftPace(i) >= shiftPace(i - 1), 'pace never drops');
  assert.ok(shiftPace(3) > shiftPace(0));
  assert.deepEqual([0, 1, 2, 3, 4, 9].map(shiftEscorts), [0, 1, 1, 2, 2, 2]);
  for (let i = 0; i < 8; i++) assert.ok(Object.hasOwn(VEHICLE_SPECS, shiftSpec(i)), shiftSpec(i));
  assert.ok(shiftPay(2) > shiftPay(1));
  const run = startShift(createShiftRun());
  const F = createShiftFacts();
  // Car 1: two rams, then stopped beside it for STILL_T.
  nextCar(run);
  F.dist = 40; F.targetSpeed = 15; F.rams = 0;
  for (let i = 0; i < 300; i++) assert.equal(stepShift(run, F, DT), '');
  F.rams = RAMS_STOP; F.targetSpeed = 0.5; F.dist = 6;
  let r = '';
  let n = 0;
  for (; n < 600 && !r; n++) r = stepShift(run, F, DT);
  assert.equal(r, 'stopped');
  assert.ok(Math.abs(n * DT - STILL_T) < 0.05, 'held still ' + n * DT);
  assert.equal(run.n, 1);
  // Car 2: wrecked.
  nextCar(run);
  F.rams = 0; F.targetSpeed = 20; F.dist = 30; F.wrecked = true;
  assert.equal(stepShift(run, F, DT), 'stopped');
  assert.equal(run.n, 2);
  assert.equal(run.total, shiftPay(0) + shiftPay(1));
  // Car 3: out of time.
  nextCar(run);
  F.wrecked = false;
  r = '';
  for (let i = 0; i < 60 * (SHIFT_LIMIT + 1) && !r; i++) r = stepShift(run, F, DT);
  assert.equal(r, 'escaped');
  assert.equal(run.n, 2, 'the level is the cars stopped');
  // Too far away, or the player out of the patrol car: over at once.
  startShift(run); nextCar(run);
  F.dist = 400;
  assert.equal(stepShift(run, F, DT), 'escaped');
  startShift(run); nextCar(run);
  F.dist = 30; F.inPatrol = false;
  assert.equal(stepShift(run, F, DT), 'escaped');
});

test('trophies: one per star level 2 to 5, real things, once only; escape turf 2 per star', () => {
  assert.equal(trophyFor(1), null);
  assert.equal(trophyFor(6), null);
  assert.equal(VEHICLE_SPECS[TROPHIES[2].spec].police, true, 'a patrol car');
  assert.equal(TROPHIES[3].kind, 'outfit');
  assert.ok(Object.hasOwn(VEHICLE_SPECS, TROPHIES[4].spec));
  assert.ok(Object.hasOwn(TANK_SPECS, TROPHIES[5].spec));
  for (const s of [2, 3, 4, 5]) assert.equal(trophyOf(TROPHIES[s].id), TROPHIES[s]);
  assert.equal(trophyOf('car-van'), null);
  assert.deepEqual(trophyCars([2]), ['trophy-patrol']);
  assert.deepEqual(trophyCars([2, 3, 4, 5]), ['trophy-swat', 'trophy-patrol']);
  assert.deepEqual(trophyCars('x'), []);
  assert.deepEqual([1, 2, 3, 4, 5].map(escapeTurf), [2, 4, 6, 8, 10]);
  // core/story.js keeps the list: true the first time only, and the save keeps it.
  const s = createStory(defaultStory());
  assert.equal(s.trophy(2), true);
  assert.equal(s.trophy(2), false);
  assert.equal(s.trophy(5), true);
  assert.deepEqual(sanitizeStory(JSON.parse(JSON.stringify(s.state))).trophies, [2, 5]);
  // Every line is short, with no dash.
  for (const l of sideLines()) assert.ok(l.length <= MAX_TEXT && !DASH.test(l), l);
  assert.equal(bestLine('fare', 0), 'No best yet');
  assert.equal(bestLine('shift', 1), 'Best 1 car');
  assert.equal(trophyCard(2).lines[2], 'Patrol car in your bay');
  assert.equal(clockShort(65), '1:05');
});

test('Most Wanted record: the longest time at 5 stars, kept by the save; an old save reads none', () => {
  const L = defaultLoop();
  assert.equal(L.wanted, 0);
  assert.equal(noteWanted(L, 42.34), true);
  assert.equal(L.wanted, 42.3);
  assert.equal(noteWanted(L, 30), false, 'a shorter run is no record');
  assert.equal(noteWanted(L, -5), false);
  assert.equal(noteWanted(L, NaN), false);
  assert.equal(wantedText(L.wanted), '0:42');
  assert.equal(wantedText(0), '-');
  const p = defaultProgress();
  p.loop.wanted = 75.5;
  assert.equal(sanitizeProgress(JSON.parse(JSON.stringify(p))).loop.wanted, 75.5);
  assert.equal(sanitizeLoop({ wanted: 'long' }).wanted, 0);
  assert.equal(sanitizeLoop({ wanted: 1e99 }).wanted, 1e6);
  assert.equal(sanitizeLoop({ wanted: -3 }).wanted, 0);
  const old = defaultProgress();
  delete old.loop.wanted;
  assert.equal(sanitizeProgress(JSON.parse(JSON.stringify(old))).loop.wanted, 0);
});

test('phone: Contacts then Odd jobs; one row per contact, the gold pin first', () => {
  assert.deepEqual(JOB_GROUPS, ['Contacts', 'Odd jobs']);
  const pins = [
    { id: 'B1', contact: 'pip', x: 100, z: 0, type: 'story-face' },
    { id: 'A2', contact: 'oda', x: 900, z: 0, type: 'story-next' },
    { id: 'C1', contact: 'kip', x: 50, z: 0, type: 'story-face' },
    { id: 'C2', contact: 'kip', x: 10, z: 0, type: 'story-face' },
  ];
  const rows = contactRows(pins, { oda: 'Oda Ferro', pip: 'Pip Varga', kip: 'Kip Dufresne' }, { A2: 'Room Service', B1: 'Grid', C1: 'Ramp' }, 0, 0);
  assert.deepEqual(rows.map((r) => r.contact), ['oda', 'kip', 'pip']);
  assert.equal(rows[0].name, 'Oda Ferro');
  assert.equal(contactLine(rows[0]), 'Next: Room Service · 0.6 mi');
  assert.deepEqual(contactRows(null), []);
});

// ---- the system on the real map with a fake game ----

function fakeGame(progress = null) {
  const events = createEvents();
  const sp = city.spawn;
  const toasts = [];
  const lines = [];
  const game = {
    city, events, time: 0, rng: createRng(5), progress: progress || defaultProgress(),
    vehicles: [],
    hud: { toast: (t) => toasts.push(t), setEvent: (t) => lines.push(t) },
    traffic: { clearNear() {} },
    map: { markers: [], addLayer: () => ({ remove() {} }), setWaypoint(p) { game.waypoint = p; }, clearWaypoint() { game.waypoint = null; } },
    police: { heat: createHeat(), cars: [], get stars() { return game.police.heat.level; } },
    flow: { passes: 0 },
    stunts: { spots: [] },
    input: { pressed: new Set(), consume(k) { return game.input.pressed.delete(k); } },
    service: { hudFor: (v, out = { can: false, text: 'EXTRA', fill: -1, weak: false }) => { out.can = !!(v && v.spec && v.spec.extra); out.text = 'EXTRA'; return out; } },
    addVehicle(v) { game.vehicles.push(v); return v; },
    removeVehicle(v) { v.removed = true; const i = game.vehicles.indexOf(v); if (i >= 0) game.vehicles.splice(i, 1); },
    enterVehicle(v) { v.driver = 'player'; game.player.vehicle = v; game.player.mode = v.kind; return true; },
    setPlayerMode(m) { game.player.mode = m; },
  };
  game.turf = { add: (d, s, n) => createStory(game.progress.story).addTurf(d, s, n) };
  const car = { kind: 'car', spec: VEHICLE_SPECS.taxi, x: sp.x, z: sp.z, heading: sp.heading, speed: 0, health: 1000, driver: 'player' };
  game.vehicles.push(car);
  game.player = { mode: 'car', vehicle: car, walker: { x: sp.x, z: sp.z, heading: 0, speed: 0, life: 'ok', arms: { weapon: 'wrench' } }, x: sp.x, z: sp.z, heading: sp.heading, wanted: 0 };
  const story = createStorySystem(game, null);
  const slice = createStorySlice(game);
  const side = createSideJobs(game);
  return { game, story, slice, side, toasts, lines, houses: game.safehouses, car };
}
function step(f, n = 1) {
  for (let i = 0; i < n; i++) {
    f.game.time += DT;
    f.story.fixedUpdate(DT);
    f.slice.fixedUpdate(DT);
    f.side.fixedUpdate(DT);
  }
}
function place(g, x, z, speed = 0) {
  const p = g.player, v = p.vehicle;
  if (v) { v.x = x; v.z = z; v.speed = speed; }
  p.x = x; p.z = z;
}

test('Fare Streak in a taxi: the EXTRA button offers it, three fares in a row, the best is saved', () => {
  const f = fakeGame();
  const g = f.game, S = f.side;
  assert.equal(S.on, true);
  assert.equal(S.offer, 'fare');
  assert.equal(g.service.hudFor(f.car).text, 'FARES', 'the EXTRA button in a stopped taxi');
  f.car.speed = 10;
  assert.equal(g.service.hudFor(f.car).can, false, 'not while moving');
  f.car.speed = 0;
  g.input.pressed.add('extra');
  step(f, 1);
  assert.equal(S.active, 'fare');
  assert.ok(g.waypoint && S.drop.on, 'the GPS on the drop');
  // The drop is the GPS objective (systems/missions.js reads it before a tracked gate).
  assert.ok(S.objective && S.objective.x === S.drop.x && S.objective.z === S.drop.z && S.objective.direct === false);
  const tips = [];
  for (let k = 0; k < 3; k++) {
    const d = Math.hypot(S.drop.x - g.player.x, S.drop.z - g.player.z);
    assert.ok(d >= 200 && d <= 380, 'a drop 200 to 380 m away: ' + d);
    assert.ok(S.fare.limit >= 30 && S.fare.limit <= 60);
    f.car.speed = 14;
    step(f, 120);
    place(g, S.drop.x, S.drop.z, 0);
    step(f, 1);
    tips.push(S.stats.fares[k].tip);
  }
  assert.equal(S.fare.n, 3);
  assert.ok(tips[0] < tips[1] && tips[1] < tips[2], 'tips ' + tips);
  assert.equal(g.progress.story.side.fare, 3, 'saved as it grows');
  assert.equal(g.service.hudFor(f.car).can, false, 'no offer while it runs');
  // Out of time: over, the best stays.
  step(f, 60 * 61);
  assert.equal(S.active, null);
  assert.equal(g.waypoint, null);
  assert.ok(f.toasts.some((t) => /^Streak over: 3 fares/.test(t)), f.toasts.join(' | '));
  assert.equal(S.best('fare'), 3);
  // The save keeps it; a shorter streak does not replace it.
  assert.equal(sanitizeProgress(JSON.parse(JSON.stringify(g.progress))).story.side.fare, 3);
  assert.deepEqual(S.start('fare'), { ok: true, msg: '' });
  S.quit();
  assert.equal(g.progress.story.side.fare, 3);
  // The wrong car says why.
  f.car.spec = VEHICLE_SPECS.sedan;
  assert.deepEqual(S.start('fare'), { ok: false, msg: 'Get in a taxi first' });
  assert.deepEqual(S.start('shift'), { ok: false, msg: 'Get in a patrol car first' });
  assert.equal(S.rows().length, 2);
  assert.equal(S.rows()[0].best, 'Best 3 fares');
});

test('the same seed picks the same fares', () => {
  const pick = () => {
    const f = fakeGame();
    f.side.start('fare');
    return [Math.round(f.side.drop.x), Math.round(f.side.drop.z), f.side.fare.limit];
  };
  assert.deepEqual(pick(), pick());
});

test('a fare is never across the water from the taxi: its drive fits its clock', () => {
  // Places round the bay islands and Indian Creek, where a 300 m line was a 3 km drive (up to 75 m/s to make the clock).
  const router = createRouter(city), route = createRoute();
  const spots = [[3484, -2188], [3570, -2116], [3651, -2506], [5379, -2470], [3344, -2499], [4300, -720], [4880, 300], [5300, -3600]];
  let worst = 0, fares = 0;
  for (const [x, z] of spots) {
    const f = fakeGame();
    const e = router.nearestEdge(x, z);
    const a = city.nodes[city.edges[e.edge].a];
    place(f.game, a.x, a.z);
    for (let k = 0; k < 4; k++) {
      if (!f.side.active && !f.side.start('fare').ok) break; // no curb in range here
      const S = f.side, p = f.game.player;
      fares++;
      assert.ok(router.search(p.x, p.z, p.heading, S.drop.x, S.drop.z, route));
      const need = route.length / S.fare.limit;
      worst = Math.max(worst, need);
      assert.ok(need <= 16, `fare from ${Math.round(p.x)},${Math.round(p.z)}: ${Math.round(route.length)} m in ${S.fare.limit} s`);
      place(f.game, S.drop.x, S.drop.z, 0);
      step(f, 90);
    }
  }
  assert.ok(fares >= 8 && worst > 3, fares + ' fares, worst ' + worst.toFixed(1) + ' m/s');
});

test('wanted payoffs: turf where the stars were lost, a trophy once per level, the patrol car in the bay', () => {
  const f = fakeGame();
  const g = f.game, S = f.side, H = f.houses;
  f.story.grant('safehouse-1');
  f.story.grant('car-sports');
  step(f, 31);
  const bays = H.places.room6.bays;
  assert.equal(H.craftAt('room6', 0).spec.id, 'sports');
  // A 2 star escape far from home, in Washington's streets.
  const door = H.places.room6.door;
  const d = S.stats; // (stats arrays)
  g.police.heat.level = 2;
  step(f, 2);
  g.police.heat.level = 0;
  g.events.emit('policeEscaped', 2);
  assert.deepEqual(d.escapes, [2]);
  assert.deepEqual(d.trophies, [2]);
  assert.deepEqual(g.progress.story.trophies, [2]);
  const where = d.turf[0];
  assert.ok(where && where.gain === 4, 'turf 4 in ' + JSON.stringify(where));
  assert.equal(g.progress.story.extra[where.d].enc, 4);
  // Once only: another 2 star escape pays turf but no second trophy.
  g.time += 5;
  g.events.emit('policeEscaped', 2);
  assert.deepEqual(d.trophies, [2]);
  assert.equal(g.progress.story.extra[where.d].enc, 8);
  g.time += 5;
  g.events.emit('policeEscaped', 2);
  assert.equal(g.progress.story.extra[where.d].enc, TURF_CAP.enc, 'inside the encounter cap');
  // Twice within a second counts once.
  const n = d.escapes.length;
  g.events.emit('policeEscaped', 1);
  assert.equal(d.escapes.length, n);
  // The patrol car stands in Room 6's last bay once the player is away; the sports car keeps bay 0.
  place(g, door.x + 300, door.z);
  step(f, 31);
  const pc = H.craftAt('room6', bays.length - 1);
  assert.ok(pc && pc.spec.id === 'police' && pc.reward === 'trophy-patrol', 'the patrol car in the bay');
  assert.ok(Math.hypot(pc.x - bays[bays.length - 1].x, pc.z - bays[bays.length - 1].z) < 0.5);
  assert.equal(H.craftAt('room6', 0).spec.id, 'sports');
  // 3 stars: the shirt, owned and worn. 4: the SWAT truck (the SUV) in its paint. 5: the tank on the lawn.
  g.time += 5; g.events.emit('policeEscaped', 3);
  assert.ok(owns(g.progress.wallet, 'outfit-mostwanted'));
  assert.equal(g.progress.wallet.outfit, 'mostwanted');
  g.time += 5; g.events.emit('policeEscaped', 4);
  g.time += 5; g.events.emit('policeEscaped', 5);
  assert.deepEqual(d.trophies, [2, 3, 4, 5]);
  step(f, 31);
  const vs = g.vehicles.filter((v) => v.bay && !v.removed);
  const swat = vs.find((v) => v.reward === 'trophy-swat');
  assert.ok(swat && swat.spec.unit === 'swat' && swat.spec.id === 'suv', 'the SWAT truck');
  const tank = vs.find((v) => v.reward === 'trophy-tank');
  assert.ok(tank && tank.kind === 'tank', 'the tank');
  assert.ok(!(city.onRoad && city.onRoad(tank.x, tank.z)) && !(city.inBuilding && city.inBuilding(tank.x, tank.z)), 'on the lawn');
  assert.ok(Math.hypot(tank.x - door.x, tank.z - door.z) < 80, 'across from the hotel');
  // A reload: the trophies stand again, never handed over twice.
  const saved = sanitizeProgress(JSON.parse(JSON.stringify(g.progress)));
  const r = fakeGame(saved);
  place(r.game, door.x + 300, door.z);
  step(r, 2);
  assert.equal(r.game.vehicles.filter((v) => v.bay && /^trophy-/.test(v.reward)).length, 3);
  r.game.time += 5;
  r.game.events.emit('policeEscaped', 2);
  assert.deepEqual(r.side.stats.trophies, []);
});

test('the hideout counts as an escape at the stars it cleared; the Most Wanted run is timed at 5 stars', () => {
  const f = fakeGame();
  const g = f.game, S = f.side;
  g.police.heat.level = 5;
  step(f, 60 * 12);
  assert.ok(Math.abs(S.heldAtFive - 12) < 0.05);
  g.police.heat.level = 0;
  step(f, 1);
  assert.equal(g.progress.loop.wanted, 12);
  assert.ok(f.toasts.includes('Five-star record: 0:12'));
  g.police.heat.level = 2;
  step(f, 3);
  g.police.heat.level = 0;
  g.events.emit('hideout', 'line');
  assert.deepEqual(S.stats.escapes, [2]);
  assert.deepEqual(g.progress.story.trophies, [2]);
});

// A full collection between the counts (the flag set here, as the test runner gives none).
v8.setFlagsFromString('--expose-gc');
const gc = vm.runInNewContext('gc');

test('side jobs hold off during a story mission and do not allocate a step', () => {
  const f = fakeGame();
  const g = f.game, S = f.side;
  f.story.grant('safehouse-1');
  S.start('fare');
  S.fare.limit = 1e9;
  for (let i = 0; i < 3000; i++) step(f, 1);
  // Warm, collect, warm again, collect: the step code is optimized in the first warm-up, but
  // it can depend on objects of the tests above (the games of "Fare Streak in a taxi"). A full
  // collection that frees them throws that code away ("weak objects"); after one collection
  // only, the count below then ran unoptimized until the code was made again and boxed every
  // fraction (2 to 6 MB of short-lived garbage, PR #127). The second warm-up remakes it.
  for (let round = 0; round < 2; round++) {
    for (let i = 0; i < 60000; i++) S.fixedUpdate(DT); // warm (optimized code is made once)
    gc();
  }
  // Heap growth over n steps, the least of three counts, each after a short
  // warm-up and a full collection. A step that allocates grows the heap in
  // every count; a count run while the optimized code is still being made
  // again (a busy machine compiles it later: 3 MB in one CI count of 0.58.31)
  // does not repeat. The limit stays as it was.
  const growth = (n) => {
    let least = Infinity;
    for (let k = 0; k < 3 && least >= 1.5e6; k++) {
      for (let i = 0; i < 20000; i++) S.fixedUpdate(DT);
      gc();
      const before = process.memoryUsage().heapUsed;
      for (let i = 0; i < n; i++) S.fixedUpdate(DT);
      least = Math.min(least, process.memoryUsage().heapUsed - before);
    }
    return least;
  };
  let grew = growth(100000);
  assert.ok(grew < 1.5e6, 'running: heap grew ' + grew);
  S.quit();
  gc();
  grew = growth(200000);
  assert.ok(grew < 1.5e6, 'idle: heap grew ' + grew);
  // A story mission running: no offer, and a running side job ends.
  S.start('fare');
  assert.equal(S.active, 'fare');
  Object.defineProperty(g.story, 'active', { get: () => 'A2', configurable: true });
  step(f, 1);
  assert.equal(S.active, null);
  assert.equal(S.offer, '');
  assert.deepEqual(S.start('fare'), { ok: false, msg: 'Finish what runs first' });
});

test('other maps have no side jobs', () => {
  const events = createEvents();
  const g = { city: { mapId: 'island', edges: [], nodes: [] }, events, player: { x: 0, z: 0 } };
  const S = createSideJobs(g);
  assert.equal(S.on, false);
  assert.deepEqual(S.start('fare'), { ok: false, msg: 'Not on this map' });
  S.fixedUpdate(DT);
});
