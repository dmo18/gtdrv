// Street encounters (docs/DESIGN_PLAY.md 3.5 and 4, package 6): the
// director's spacing and hold-off rules, the same seed giving the same
// offers, each kind's win and leave rules (core/encounters.js), the crew's
// flee route on the real South Beach map (systems/crew.js fleePlan), and
// game.encounters run with a fake game on that map (no document, no
// scene): placed 120 to 200 m ahead on the player's street, paid with turf,
// flow and praise, dropped without a word, no allocation in a step.
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { createEvents } from '../src/core/events.js';
import { createVehicle, stepVehicle } from '../src/entities/vehicle.js';
import { canDrive } from '../src/world/citygen.js';
import { drawnLanePoint } from '../src/world/junctions.js';
import { MAX_TEXT } from '../src/core/mission.js';
import {
  ENC_KINDS, GAP_MIN, GAP_MAX, AHEAD_MIN, AHEAD_MAX, LIMIT, IGNORE_T, PAY, PRAISE, ENC_LINE, STILL_T, RAMS_STOP, RAM_MIN, VAN_RAMS, VAN_LEFT, DELIVER_R,
  holdOff, createDirector, stepDirector, offerOrder, aheadDist, offered, missed,
  createEncounter, startEncounter, createFacts, stepEncounter, encounterLine, alongLine,
} from '../src/core/encounters.js';
import { rivalLine } from '../src/core/jobs.js';
import { createCrew, fleePlan } from '../src/systems/crew.js';
import { createEncounters } from '../src/systems/encounters.js';
import { junction } from '../src/world/sbjobs.js';

const DT = 1 / 60;
const DASH = /[\u2013\u2014]/;
const city = regionCity('south-beach');
const FREE = { mission: false, gate: false, job: false, race: false, stars: 0, busy: false };

// Runs a director for `seconds` of free roam, taking the first kind offered each time; returns [{ t, kind, ahead }].
function offersOf(seed, seconds, hold = null) {
  const d = createDirector(seed);
  const out = [];
  const order = new Int8Array(ENC_KINDS.length);
  let t = 0;
  for (let i = 0; i < seconds * 60; i++) {
    t += DT;
    const f = hold ? hold(t) : FREE;
    if (stepDirector(d, DT, f, false)) {
      offerOrder(d, order);
      const k = order[0];
      out.push({ t: +t.toFixed(3), kind: ENC_KINDS[k], ahead: +aheadDist(d).toFixed(3) });
      offered(d, k);
    }
  }
  return out;
}

test('director: one offer every 60 to 90 s of free roam, 120 to 200 m ahead, every kind in each round of four', () => {
  for (const seed of [1, 7, 60606, 123456]) {
    const offers = offersOf(seed, 3600);
    assert.ok(offers.length >= 3600 / GAP_MAX - 1 && offers.length <= 3600 / GAP_MIN, 'offers in an hour: ' + offers.length);
    assert.ok(offers[0].t >= GAP_MIN - DT && offers[0].t <= GAP_MAX + DT, 'first at ' + offers[0].t);
    for (let i = 1; i < offers.length; i++) {
      const gap = offers[i].t - offers[i - 1].t;
      assert.ok(gap >= GAP_MIN - DT && gap <= GAP_MAX + DT, 'gap ' + gap);
    }
    for (const o of offers) assert.ok(o.ahead >= AHEAD_MIN && o.ahead <= AHEAD_MAX);
    for (let r = 0; r + 4 <= offers.length; r += 4) {
      assert.deepEqual(new Set(offers.slice(r, r + 4).map((o) => o.kind)).size, 4, 'round ' + r / 4 + ' has every kind');
    }
  }
});

test('director: the same seed gives the same offers; another seed other ones', () => {
  const a = offersOf(60606, 1200), b = offersOf(60606, 1200), c = offersOf(60607, 1200);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
});

test('director: held off during a mission, a gate, a job, a race, above 2 stars and while busy; the clock waits', () => {
  assert.equal(holdOff(FREE), '');
  assert.equal(holdOff({ ...FREE, mission: true }), 'mission');
  assert.equal(holdOff({ ...FREE, gate: true }), 'gate');
  assert.equal(holdOff({ ...FREE, job: true }), 'job');
  assert.equal(holdOff({ ...FREE, race: true }), 'race');
  assert.equal(holdOff({ ...FREE, stars: 2 }), '', '2 stars is still free roam');
  assert.equal(holdOff({ ...FREE, stars: 3 }), 'stars');
  assert.equal(holdOff({ ...FREE, busy: true }), 'busy');
  assert.equal(holdOff(null), 'busy');
  // 100 s held off at the start (a mission): the first offer is 60 to 90 s after it ends.
  const held = offersOf(60606, 600, (t) => (t < 100 ? { ...FREE, mission: true } : FREE));
  const free = offersOf(60606, 600);
  assert.ok(Math.abs(held[0].t - 100 - free[0].t) < 0.05, held[0].t + ' vs ' + free[0].t);
  // A run of 3 stars in the middle: the roam clock leaves it out, and the offers after it come that much later.
  const stars = offersOf(60606, 900, (t) => (t > 200 && t < 260 ? { ...FREE, stars: 3 } : FREE));
  const dd = createDirector(1);
  for (let i = 0; i < 600; i++) stepDirector(dd, DT, i < 300 ? { ...FREE, stars: 3 } : FREE);
  assert.ok(Math.abs(dd.roam - 5) < 1e-6);
  for (let i = 0; i < free.length && free[i].t < 500; i++) {
    const f0 = free[i], s0 = stars[i];
    if (f0.t < 200) assert.equal(s0.t, f0.t);
    else assert.ok(Math.abs(s0.t - f0.t - 60) < 0.05, f0.t + ' -> ' + s0.t);
  }
  // Nothing placed: another try 2 s on, and the kinds stay in the bag.
  const d = createDirector(5);
  while (!stepDirector(d, DT, FREE)) { /* to the first offer */ }
  const o1 = new Int8Array(4), o2 = new Int8Array(4);
  offerOrder(d, o1);
  missed(d);
  let n = 0;
  while (!stepDirector(d, DT, FREE)) n++;
  assert.ok(Math.abs((n + 1) * DT - 2) < 0.05, 'retry after ' + (n + 1) * DT);
  offerOrder(d, o2);
  assert.deepEqual([...o1], [...o2]);
  // Never while one runs.
  assert.equal(stepDirector(d, DT, FREE, true), false);
});

test('encounters: each lasts 20 to 60 s; lines and praise are short and dash free', () => {
  for (const k of ENC_KINDS) {
    assert.ok(LIMIT[k] >= 20 && LIMIT[k] <= 60, k);
    assert.ok(PAY[k] > 0);
    for (const p of PRAISE[k]) assert.ok(p.length <= MAX_TEXT && !DASH.test(p), p);
  }
  for (const t of Object.values(ENC_LINE)) assert.ok(t.length <= MAX_TEXT && !DASH.test(t), t);
  const e = startEncounter(createEncounter(), 'sprint', '11th Street');
  assert.equal(encounterLine(e), 'Sprint to 11th Street · 0:40');
});

test('encounters: win and leave rules', () => {
  const f = createFacts();
  const run = (kind, steps, set) => {
    const e = startEncounter(createEncounter(), kind);
    let r = '';
    for (let i = 0; i < steps && !r; i++) { set(f, i * DT, e); r = stepEncounter(e, DT, f); }
    return { r, t: e.t, e };
  };
  const reset = () => Object.assign(f, createFacts());
  // Ignored: gone after IGNORE_T without coming near, without a win.
  reset(); f.dist = 150;
  let o = run('runaway', 60 * 60, () => {});
  assert.equal(o.r, 'gone');
  assert.ok(Math.abs(o.t - IGNORE_T) < 0.05);
  // Followed but never stopped: gone at its limit.
  reset(); f.dist = 40; f.targetSpeed = 12;
  o = run('runaway', 60 * 60, () => {});
  assert.equal(o.r, 'gone');
  assert.ok(Math.abs(o.t - LIMIT.runaway) < 0.05);
  // Rammed twice and held still beside the player: won after STILL_T.
  reset(); f.dist = 8; f.targetSpeed = 0.3; f.rams = RAMS_STOP;
  o = run('runaway', 600, () => {});
  assert.equal(o.r, 'won');
  assert.ok(Math.abs(o.t - STILL_T) < 0.05);
  // One ram only: a pause, not a stop.
  reset(); f.dist = 8; f.targetSpeed = 0.3; f.rams = 1;
  assert.equal(run('runaway', 600, () => {}).r, '');
  // Too far: gone at once.
  reset(); f.dist = 300;
  assert.equal(run('convoy', 2, () => {}).r, 'gone');
  // The convoy: the van wrecked.
  reset(); f.dist = 30;
  assert.equal(run('convoy', 600, (ff, t) => { ff.wrecked = t > 5; }).r, 'won');
  // The hot car: taken, then to the Lift.
  reset(); f.dist = 100;
  o = run('hotcar', 60 * 60, (ff, t, e) => { ff.inTarget = t > 8; ff.destDist = 400 - Math.max(0, t - 8) * 20; ff.dist = ff.inTarget ? ff.destDist : 20; void e; });
  assert.equal(o.r, 'won');
  assert.equal(o.e.phase, 'deliver');
  // The hot car: out of time on the way.
  reset();
  o = run('hotcar', 61 * 60, (ff, t) => { ff.inTarget = t > 8; ff.destDist = 500; ff.dist = ff.inTarget ? 500 : 20; });
  assert.equal(o.r, 'gone');
  assert.ok(Math.abs(o.t - LIMIT.hotcar) < 0.05);
  // The sprint: the player first, or the Dune Rat first.
  reset(); f.dist = 3;
  assert.equal(run('sprint', 3600, (ff, t) => { ff.go = t > 1; ff.meDone = t > 15; ff.rivalDone = t > 16; }).r, 'won');
  reset(); f.dist = 3;
  assert.equal(run('sprint', 3600, (ff, t) => { ff.go = t > 1; ff.meDone = t > 17; ff.rivalDone = t > 16; }).r, 'gone');
  // Never rolled off the line: gone without a word.
  reset(); f.dist = 3;
  o = run('sprint', 3600, () => {});
  assert.equal(o.r, 'gone');
  assert.ok(Math.abs(o.t - IGNORE_T) < 0.05);
  // Along a line.
  const line = rivalLine([{ x: 0, z: 0 }, { x: 100, z: 0 }, { x: 100, z: 50 }]);
  assert.ok(Math.abs(alongLine(line, 40, 3) - 40) < 1e-9);
  assert.ok(Math.abs(alongLine(line, 102, 20) - 120) < 1e-9);
  assert.ok(alongLine(line, 100, 70) > 149, 'past the end counts on');
});

// ---- the flee route ----

test('crew flee route: legal, connected, and away from the threat', () => {
  let checked = 0;
  for (const e of city.edges) {
    if (e.name !== 'Washington Avenue' && e.name !== 'Collins Avenue') continue;
    if (e.ped || e.causeway) continue;
    const from = canDrive(e, e.a) ? e.a : e.b, to = from === e.a ? e.b : e.a;
    const threat = city.nodes[from];
    const plan = fleePlan(city, e.id, to, threat.x, threat.z);
    if (!plan.length) continue;
    let at = to, last = e.id;
    for (const id of plan) {
      const q = city.edges[id];
      assert.ok(q.a === at || q.b === at, 'connected');
      assert.ok(canDrive(q, at), 'legal');
      assert.notEqual(id, last);
      at = q.a === at ? q.b : q.a;
      last = id;
    }
    assert.equal(new Set(plan).size, plan.length, 'no road twice');
    const n0 = city.nodes[to], n1 = city.nodes[at];
    if (plan.length >= 6) assert.ok(Math.hypot(n1.x - threat.x, n1.z - threat.z) > Math.hypot(n0.x - threat.x, n0.z - threat.z) + 150, 'away');
    checked++;
  }
  assert.ok(checked > 40, 'edges checked: ' + checked);
});

// ---- the system with a fake game on the South Beach map ----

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
function fakeGame(at, opts = {}) {
  const events = createEvents();
  const car = createVehicle('sedan', at.x, at.z, at.heading, null);
  car.driver = 'player';
  const vehicles = [car];
  const toasts = [], fed = [], turf = [], lines = [];
  const game = {
    city, events, vehicles, actors: [], time: 0, world: { city, time: 0 },
    player: { mode: 'car', vehicle: car, x: car.x, z: car.z, y: 0, heading: car.heading, wanted: 0 },
    progress: {},
    hud: { toast: (t) => toasts.push(t), setEvent: (t) => lines.push(t) },
    flow: { feed: (k, n, text) => fed.push([n, text]) },
    turf: { districtOf: () => 'washington', add: (d, src, n) => { turf.push([d, src, n]); return n; } },
    addVehicle(v) { vehicles.push(v); return v; },
    removeVehicle(v) { const i = vehicles.indexOf(v); if (i >= 0) vehicles.splice(i, 1); v.removed = true; },
  };
  game.crew = createCrew(game, { ambient: false });
  const sys = createEncounters(game, opts);
  return { game, car, sys, toasts, fed, turf, lines };
}
function steps(g, sys, n, each) {
  for (let i = 0; i < n; i++) {
    g.game.time += DT;
    if (each) each(i);
    for (const v of g.game.vehicles) if (v !== g.car && v.controls) stepVehicle(v, v.controls, DT, g.game.world);
    g.game.crew.fixedUpdate(DT);
    sys.fixedUpdate(DT);
    sys.render(1);
  }
}
// Drops the running encounter and everything it left in the street.
function clearStreet(g) {
  g.sys.cancel();
  g.game.crew.clear();
  for (const v of g.game.vehicles.slice()) if (v !== g.car) g.game.removeVehicle(v);
}
// Offers until `kind` comes (each try on an empty street).
function offerKind(g, kind) {
  for (let i = 0; i < 12 && g.sys.active !== kind; i++) {
    clearStreet(g);
    g.sys.offerNow();
    g.sys.fixedUpdate(DT);
  }
  return g.sys.active;
}
const WASH = startOn('Washington Avenue', -900, -300);

test('system: placed 120 to 200 m ahead on the player\'s street; a runaway runs, ignored it goes without a word', () => {
  assert.ok(WASH, 'a Washington Avenue start');
  const g = fakeGame(WASH);
  const { sys, game, car } = g;
  assert.equal(sys.on, true);
  let placed = 0;
  for (let k = 0; k < 4; k++) {
    clearStreet(g);
    sys.offerNow();
    steps(g, sys, 1);
    const kind = sys.active;
    assert.ok(kind, 'offered');
    const t = sys.target;
    const d = Math.hypot(t.x - car.x, t.z - car.z);
    if (kind === 'sprint') assert.ok(d < 8, 'the bike beside: ' + d);
    else {
      assert.ok(d >= AHEAD_MIN - 25 && d <= AHEAD_MAX + 5, kind + ' at ' + d);
      const at = city.streetAt(t.x, t.z);
      assert.ok(at && (at.name === 'Washington Avenue'), kind + ' on ' + (at && at.name));
      placed++;
    }
    if (kind === 'runaway') {
      const x0 = t.x, z0 = t.z;
      steps(g, sys, 60 * 8);
      assert.ok(Math.hypot(t.x - car.x, t.z - car.z) > Math.hypot(x0 - car.x, z0 - car.z) + 30, 'it ran');
    }
    const toasts = g.toasts.length;
    steps(g, sys, 60 * 62);
    assert.equal(sys.active, null, 'gone in time');
    assert.equal(g.toasts.length, toasts, 'without a word');
    assert.equal(g.lines[g.lines.length - 1], null, 'the line cleared');
  }
  assert.ok(placed >= 2);
  assert.equal(sys.stats.wins, 0);
  assert.equal(g.fed.length, 0);
  assert.equal(g.turf.length, 0);
  void game;
});

test('system: a won encounter pays turf, flow and one line of praise', () => {
  const g = fakeGame(WASH, { seed: 3 });
  const { sys, car } = g;
  // A runaway: offer until one comes, then park the player against it after two rams.
  assert.equal(offerKind(g, 'runaway'), 'runaway');
  const t = sys.target;
  for (let r = 0; r < 2; r++) g.game.events.emit('vehicleCrash', car, t, 8);
  assert.equal(sys.rams, 2);
  steps(g, sys, 120, () => {
    t.speed = 0; t.vx = t.vz = 0;
    if (t.controls) { t.controls.throttle = 0; t.controls.brake = 1; }
    car.x = g.game.player.x = t.x - 6; car.z = g.game.player.z = t.z;
  });
  assert.equal(sys.active, null);
  assert.equal(sys.stats.won.runaway, 1);
  assert.deepEqual(g.turf, [['washington', 'enc', 1]]);
  assert.deepEqual(g.fed, [[PAY.runaway, 'Runaway']]);
  assert.equal(g.toasts.length, 1);
  assert.ok(PRAISE.runaway.includes(g.toasts[0]));
});

test('system: the convoy is won by ramming the van: each ram at the counting speed takes a share, VAN_RAMS of them break it', () => {
  const g = fakeGame(WASH, { seed: 5 });
  const { sys, car } = g;
  assert.equal(offerKind(g, 'convoy'), 'convoy');
  const van = sys.target;
  assert.equal(van.health, van.spec.health, 'a whole van');
  for (let r = 0; r < VAN_RAMS - 1; r++) g.game.events.emit('vehicleCrash', car, van, RAM_MIN);
  steps(g, sys, 2);
  assert.equal(van.wrecked, false, 'not yet');
  assert.equal(sys.active, 'convoy');
  g.game.events.emit('vehicleCrash', car, van, RAM_MIN - 0.1);
  assert.equal(van.wrecked, false, 'a touch is no ram');
  g.game.events.emit('vehicleCrash', van, car, RAM_MIN);
  assert.ok(Math.abs(van.health - van.spec.health * VAN_LEFT) < 1, 'battered to ' + VAN_LEFT + ': ' + van.health);
  assert.equal(van.wrecked, false, 'battered, not a wreck');
  steps(g, sys, 2);
  assert.equal(sys.active, null);
  assert.equal(sys.stats.won.convoy, 1);
  assert.deepEqual(g.fed, [[PAY.convoy, 'Convoy']]);
});

test('system: the hot car is placed near Varga\'s Lift (Washington Avenue at 10th Street) and delivered there', () => {
  const lift = createEncounters({ city, events: createEvents(), vehicles: [], player: { mode: 'car', x: 0, z: 0 } }).lift;
  const n = junction(city, 'Washington Avenue', '10th Street');
  assert.ok(n >= 0 && lift, 'the junction and the lift');
  assert.ok(Math.hypot(lift.x - city.nodes[n].x, lift.z - city.nodes[n].z) < 30, 'the lift at the junction');
  assert.equal(lift.how, 'cross');
  const at = startOn('Washington Avenue', 200, 700);
  assert.ok(at, 'a start south of 10th Street');
  const g = fakeGame(at, { seed: 9 });
  const { sys } = g;
  assert.equal(offerKind(g, 'hotcar'), 'hotcar', 'placed: ' + sys.why);
  const hot = sys.target;
  const far = Math.hypot(hot.x - lift.x, hot.z - lift.z);
  assert.ok(far >= 120 && far <= 650, 'near the lift: ' + far);
  // Take it and drive it to the lift.
  g.game.player.vehicle = hot; g.game.player.x = hot.x; g.game.player.z = hot.z;
  steps(g, sys, 30);
  assert.equal(sys.active, 'hotcar');
  hot.x = g.game.player.x = lift.x + DELIVER_R / 2; hot.z = g.game.player.z = lift.z;
  hot.speed = 0;
  steps(g, sys, 30);
  assert.equal(sys.active, null);
  assert.equal(sys.stats.won.hotcar, 1);
  assert.deepEqual(g.fed, [[PAY.hotcar, 'Hot car']]);
});

test('system: a mission, a gate, a job or 3 stars drop a running encounter without a word and hold the clock', () => {
  for (const set of [(gm) => { gm.story = { active: 'A2' }; }, (gm) => { gm.streetEvents = { active: {} }; }, (gm) => { gm.jobs = { active: 'valet' }; }, (gm) => { gm.police = { stars: 3 }; }]) {
    const g = fakeGame(WASH);
    g.sys.offerNow();
    steps(g, g.sys, 1);
    assert.ok(g.sys.active);
    set(g.game);
    steps(g, g.sys, 1);
    assert.equal(g.sys.active, null);
    assert.equal(g.toasts.length, 0);
    const w = g.sys.wait;
    steps(g, g.sys, 600);
    assert.equal(g.sys.wait, w, 'the clock waits');
    assert.equal(g.sys.stats.offers, 1);
  }
});

test('system: the same seed gives the same offers in the same places', () => {
  const log = () => {
    const g = fakeGame(WASH, { seed: 99 });
    const out = [];
    for (let k = 0; k < 5; k++) {
      clearStreet(g);
      g.sys.offerNow();
      steps(g, g.sys, 1);
      const t = g.sys.target;
      out.push([g.sys.active, t ? Math.round(t.x * 10) : 0, t ? Math.round(t.z * 10) : 0, g.sys.enc.cross]);
      g.sys.cancel();
    }
    return out;
  };
  assert.deepEqual(log(), log());
});

test('system: a running step does not allocate (heap under 1.5 MB over 300,000 steps)', () => {
  const g = fakeGame(WASH);
  const { sys } = g;
  assert.equal(offerKind(g, 'runaway'), 'runaway');
  sys.enc.limit = 1e9;
  const t = sys.target;
  g.car.x = g.game.player.x = t.x - 30; g.car.z = g.game.player.z = t.z;
  // The first gc drops the earlier tests' systems, and optimized code that
  // held them is thrown away (V8 deopt reason 'weak objects'): the step then
  // runs in the interpreter, which boxes every double, until it is optimized
  // again. So: gc, warm up, gc, then measure.
  if (global.gc) global.gc();
  for (let i = 0; i < 60000; i++) sys.fixedUpdate(DT);
  assert.equal(sys.active, 'runaway');
  if (global.gc) global.gc();
  const before = process.memoryUsage().heapUsed;
  for (let i = 0; i < 300000; i++) sys.fixedUpdate(DT);
  const grew = process.memoryUsage().heapUsed - before;
  assert.equal(sys.active, 'runaway', 'still running');
  assert.ok(grew < 1.5e6, 'heap grew ' + grew);
});

test('system: inert on another map', () => {
  const events = createEvents();
  const game = { city: { mapId: 'island', edges: [], nodes: [] }, events, vehicles: [], player: { mode: 'car', x: 0, z: 0 } };
  const sys = createEncounters(game);
  assert.equal(sys.on, false);
  sys.offerNow();
  for (let i = 0; i < 100; i++) sys.fixedUpdate(DT);
  assert.equal(sys.active, null);
});
