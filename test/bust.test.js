// A chase that catches the player ends (docs/PLAYTEST.md 2): stopped beside
// a police car, or cornered (stopped in a car with two police units within
// CORNER_DIST m, holding fire). 1 or 2 stars: pulled over with a warning, as
// before. 3 stars: no catch. 4 stars and up: busted, and the player picks
// (owner 2026-12-18): pay BAIL_POINTS (stars cleared, nothing else lost),
// jail (free: the stars clear, a card, the player is let go nearby, home only
// when it is close, never back across the map, and a story mission takes its
// retry path), or keep fighting (REPRIEVE s before the meter can fill again).
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCity } from '../src/world/citygen.js';
import { createCollisionWorld } from '../src/world/collision.js';
import { createVehicle } from '../src/entities/vehicle.js';
import { createRng } from '../src/core/rng.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';
import { defaultWallet, balance, spend } from '../src/core/wallet.js';
import {
  createHeat, updateBust, updateCatch, bustFine, FINE_PER_LEVEL, MAX_HEAT,
  CORNER_TIME, CORNER_DIST, CORNER_UNITS, ARREST_FROM, BUST_NONE, BUST_WARNING, BUST_ARREST,
  BUST_TIME, FOOT_BUST_TIME, BUST_DRAIN, CHASE_GRACE, WARN_UNTIL, BAIL_POINTS, REPRIEVE,
} from '../src/core/heat.js';
import { createPolice } from '../src/systems/police.js';
import { HOME_NEAR } from '../src/core/respawn.js';
import { createStorySystem } from '../src/systems/story.js';
import { RETRY_TIME } from '../src/core/mission.js';
import { regionCity } from './regionfixture.js';
import { planFronts } from '../src/world/sbfronts.js';
import { resolvePlace } from '../src/world/storyplaces.js';

const DT = 1 / 60;
const city = generateCity();
const collision = createCollisionWorld();
for (const b of city.buildings) collision.addBox(b.x0, b.z0, b.x1, b.z1, b.h, b.kind);

// Seconds until updateCatch answers (and what), or Infinity.
function catchTime(level, facts, seconds = 10) {
  const heat = createHeat();
  heat.level = level;
  heat.chase = CHASE_GRACE;
  const f = { playerSpeed: 0, copDist: 30, onFoot: false, inCar: true, units: 0, fighting: false, ...facts };
  for (let k = 1; k <= Math.round(seconds / DT); k++) {
    const r = updateCatch(heat, DT, f);
    if (r !== BUST_NONE) return { t: k * DT, r };
  }
  return { t: Infinity, r: BUST_NONE };
}

// No catch between a warning and an arrest (3 stars).
const noCatch = (level) => level > WARN_UNTIL && level < ARREST_FROM;

test('catch rule: stopped beside a police car fills the bust meter in BUST_TIME s; a warning at 1 and 2 stars, nothing at 3, an arrest from 4', () => {
  assert.equal(WARN_UNTIL, 2);
  assert.equal(ARREST_FROM, 4);
  assert.ok(BUST_TIME >= 4, 'time to see the meter and get moving');
  for (let level = 1; level <= MAX_HEAT; level++) {
    if (noCatch(level)) {
      assert.equal(catchTime(level, { copDist: 4 }, 30).r, BUST_NONE, `level ${level}: no catch beside a car`);
      assert.equal(catchTime(level, { copDist: 4, onFoot: true, inCar: false }, 30).r, BUST_NONE, `level ${level}: none on foot`);
      assert.equal(catchTime(level, { copDist: 14, units: 4 }, 30).r, BUST_NONE, `level ${level}: none cornered`);
      continue;
    }
    const want = level >= ARREST_FROM ? BUST_ARREST : BUST_WARNING;
    const close = catchTime(level, { copDist: 4 });
    assert.ok(Math.abs(close.t - BUST_TIME) < 0.05 && close.r === want, `level ${level}: ${close.t} ${close.r}`);
    const old = createHeat();
    old.level = level;
    old.chase = CHASE_GRACE;
    let k = 1;
    while (k < 600 && !updateBust(old, DT, { playerSpeed: 0, copDist: 4, onFoot: false, inCar: true })) k++;
    assert.ok(Math.abs(k * DT - close.t) < 1e-6, 'the same step as updateBust');
    // On foot within reach: FOOT_BUST_TIME, not at once.
    const foot = catchTime(level, { copDist: 4, onFoot: true, inCar: false });
    assert.ok(Math.abs(foot.t - FOOT_BUST_TIME) < 0.05 && foot.r === want, `level ${level} on foot: ${foot.t}`);
    assert.equal(catchTime(level, { copDist: 6, onFoot: true, inCar: false, units: 9 }).r, BUST_NONE);
  }
  assert.equal(catchTime(0, { copDist: 4, units: 5 }).r, BUST_NONE, 'not wanted');
});

test('catch rule: never in the first CHASE_GRACE s of a chase; the meter drains while the player gets free', () => {
  assert.ok(CHASE_GRACE >= 5);
  const heat = createHeat();
  heat.level = 4;
  const f = { playerSpeed: 0, copDist: 4, onFoot: false, inCar: true, units: 3, fighting: false };
  for (let k = 0; k < Math.round((CHASE_GRACE - 0.1) / DT); k++) {
    heat.chase += DT;
    assert.equal(updateCatch(heat, DT, f), BUST_NONE);
  }
  assert.equal(heat.bust, 0, 'nothing filled during the grace');
  heat.chase = CHASE_GRACE;
  // Half full, then away: it drains at BUST_DRAIN, and the next squeeze starts from what is left.
  for (let k = 0; k < Math.round(BUST_TIME / 2 / DT); k++) updateCatch(heat, DT, f);
  assert.ok(Math.abs(heat.bust - 0.5) < 0.01, String(heat.bust));
  f.playerSpeed = 8;
  for (let k = 0; k < 30; k++) assert.equal(updateCatch(heat, DT, f), BUST_NONE);
  assert.ok(Math.abs(heat.bust - (0.5 - 0.5 * BUST_DRAIN)) < 0.01, String(heat.bust));
  for (let k = 0; k < 600; k++) updateCatch(heat, DT, f);
  assert.equal(heat.bust, 0);
});

test('catch rule: cornered at every star level, after CORNER_TIME, only stopped, in a car, with two units, holding fire', () => {
  assert.ok(CORNER_TIME >= 4 && CORNER_TIME <= 8, 'a few seconds');
  assert.ok(CORNER_DIST >= 15, 'officers stand 14 m off at 3 stars and up');
  assert.equal(CORNER_UNITS, 2);
  for (let level = 1; level <= MAX_HEAT; level++) {
    if (noCatch(level)) continue;
    const c = catchTime(level, { copDist: 14, units: CORNER_UNITS });
    assert.ok(Math.abs(c.t - CORNER_TIME) < 0.05, `level ${level}: cornered after ${c.t} s`);
    assert.equal(c.r, level >= ARREST_FROM ? BUST_ARREST : BUST_WARNING);
    assert.equal(catchTime(level, { copDist: 14, units: 1 }).r, BUST_NONE, 'one unit far off is no corner');
    assert.equal(catchTime(level, { copDist: 14, units: 4, playerSpeed: 6 }).r, BUST_NONE, 'still driving');
    assert.equal(catchTime(level, { copDist: 14, units: 4, playerSpeed: -6 }).r, BUST_NONE, 'backing out');
    assert.equal(catchTime(level, { copDist: 14, units: 4, fighting: true }).r, BUST_NONE, 'still shooting');
    assert.equal(catchTime(level, { copDist: 14, units: 4, inCar: false }).r, BUST_NONE, 'a boat or an aircraft');
  }
  // Moving off in time drains the meter rather than clearing it.
  const heat = createHeat();
  heat.level = 4;
  heat.chase = CHASE_GRACE;
  const f = { playerSpeed: 0, copDist: 14, onFoot: false, inCar: true, units: 3, fighting: false };
  for (let k = 0; k < Math.round((CORNER_TIME - 0.5) / DT); k++) assert.equal(updateCatch(heat, DT, f), BUST_NONE);
  f.playerSpeed = 5;
  const before = heat.bust;
  assert.equal(updateCatch(heat, DT, f), BUST_NONE);
  assert.ok(heat.bust < before && heat.bust > 0);
  for (let k = 0; k < 600; k++) updateCatch(heat, DT, f);
  assert.equal(heat.bust, 0);
  f.playerSpeed = 0;
  for (let k = 0; k < Math.round((CORNER_TIME - 0.5) / DT); k++) assert.equal(updateCatch(heat, DT, f), BUST_NONE);
});

test('catch rule: no fill during a reprieve ("keep fighting"), then the meter works again', () => {
  assert.ok(REPRIEVE >= 8, 'time to break free');
  const heat = createHeat();
  heat.level = 5;
  heat.chase = CHASE_GRACE;
  heat.reprieve = REPRIEVE;
  const f = { playerSpeed: 0, copDist: 4, onFoot: false, inCar: true, units: 3, fighting: false };
  let k = 1;
  for (; k < 60 * 60; k++) if (updateCatch(heat, DT, f) !== BUST_NONE) break;
  assert.ok(Math.abs(k * DT - (REPRIEVE + BUST_TIME)) < 0.1, String(k * DT));
  assert.equal(heat.reprieve, 0);
});

test('fine: FINE_PER_LEVEL a star, never more than the balance', () => {
  assert.ok(FINE_PER_LEVEL > 0 && FINE_PER_LEVEL * MAX_HEAT <= 500, 'a small fine');
  assert.equal(bustFine(3, 1e9), 3 * FINE_PER_LEVEL);
  assert.equal(bustFine(5, 1e9), 5 * FINE_PER_LEVEL);
  assert.equal(bustFine(5, 40), 40);
  assert.equal(bustFine(4, 0), 0);
  assert.equal(bustFine(4, -5), 0);
});

// ---- the police system with a fake game ----

function fakeGame(points = 1e6) {
  const vehicles = [];
  const toasts = [];
  const wallet = Object.assign(defaultWallet(), { grant: points });
  const game = {
    city, collision, rng: createRng(3), events: createEvents(), vehicles, time: 0,
    progress: { money: 0, settings: { police: true }, wallet },
    hud: { toast: (t) => toasts.push(t) },
    toasts,
    addVehicle(v) { vehicles.push(v); return v; },
    removeVehicle(v) {
      const i = vehicles.indexOf(v);
      if (i >= 0) vehicles.splice(i, 1);
      v.removed = true;
    },
  };
  // The wallet system's two entries the police use, on the wallet's own rules (core/wallet.js).
  game.wallet = {
    get balance() { return balance(wallet, 0); },
    spendPoints: (p) => spend(wallet, 0, p),
  };
  const car = createVehicle('sedan', city.spawn.x, city.spawn.z, 0);
  car.driver = 'player';
  vehicles.push(car);
  game.player = { x: car.x, z: car.z, y: 0, heading: 0, mode: 'car', vehicle: car, walker: null, wanted: 0 };
  return game;
}

// Wanted at `level`, stopped, with two police cars held `dist` m off for up
// to `seconds`. Returns the seconds until the stars cleared (Infinity: never).
function corner(game, sys, level, dist, seconds, each) {
  const pv = game.player.vehicle;
  const hold = () => { sys.heat.level = level; sys.heat.unseen = 0; sys.heat.points = 0; sys.heat.grace = 99; };
  // Wait for two chase cars (kept away meanwhile, so nothing is caught early).
  for (let k = 0; k < 60 * 60; k++) {
    hold();
    sys.heat.bust = 0;
    sys.heat.chase = 99;
    game.time += DT;
    sys.fixedUpdate(DT);
    if (sys.cars.filter((v) => v.role === 'chase').length >= 2) break;
  }
  const cops = sys.cars.filter((v) => v.role === 'chase').slice(0, 2);
  assert.equal(cops.length, 2, 'two police cars on the chase');
  const x0 = pv.x, z0 = pv.z;
  for (let k = 1; k <= Math.round(seconds / DT); k++) {
    cops[0].x = x0 + dist; cops[0].z = z0;
    cops[1].x = x0 - dist; cops[1].z = z0;
    for (const c of cops) { c.vx = c.vz = 0; c.speed = 0; }
    pv.speed = 0;
    if (each) each(k);
    game.time += DT;
    sys.fixedUpdate(DT);
    if (sys.heat.level === 0) return k * DT;
    sys.heat.grace = 99;
  }
  return Infinity;
}

test('system: cornered at 4 and 5 stars, jail: free, stars cleared, let go at home, the chase over', () => {
  for (const level of [4, 5]) {
    const game = fakeGame();
    const sys = createPolice(game);
    const got = { fail: [], busted: 0, policeBusted: [] };
    game.events.on('fail', (r) => got.fail.push(r));
    game.events.on('busted', () => { got.busted++; });
    game.events.on('policeBusted', (e) => got.policeBusted.push({ ...e }));
    const cards = [];
    game.story = { active: null, showCard: (info) => { cards.push({ title: info.title, lines: info.lines.slice() }); return true; } };
    // Home: a road spot 150 m up the start street (within HOME_NEAR).
    const home = { x: city.spawn.x + 150, z: city.spawn.z, heading: 0 };
    game.homeSpot = (out) => { out.x = home.x; out.z = home.z + 8; out.heading = 0; out.sx = home.x; out.sz = home.z; out.sh = home.heading; out.house = 'room6'; return true; };
    let snaps = 0;
    game.snapCam = () => { snaps++; };
    const before = game.wallet.balance;
    const t = corner(game, sys, level, 12, CORNER_TIME + 1);
    assert.ok(Math.abs(t - CORNER_TIME) < 0.1, `level ${level}: busted after ${t} s`);
    assert.equal(game.player.wanted, 0);
    assert.equal(before - game.wallet.balance, 0, 'jail is free');
    assert.deepEqual(got.fail, ['Busted']);
    assert.equal(got.busted, 1);
    assert.equal(got.policeBusted.length, 1);
    assert.deepEqual({ ...got.policeBusted[0], time: 0 }, { level, fine: 0, moved: true, home: true, card: true, time: 0, choice: 'jail' });
    assert.equal(sys.lastBust.level, level);
    // The card (the result card's look), no second line as a toast.
    assert.equal(cards.length, 1);
    assert.equal(cards[0].lines[0], 'Busted! A night in jail.');
    assert.equal(cards[0].lines[1], 'Stars cleared.');
    assert.equal(cards[0].lines[2], 'Let out at home.');
    for (const l of [cards[0].title, ...cards[0].lines]) assert.ok(!/[\u2013\u2014]/.test(l) && l.length <= 40, l);
    assert.ok(!game.toasts.some((x) => x.startsWith('Busted')), 'no toast under the card');
    // Let go at home, in the same car, standing still.
    const pv = game.player.vehicle;
    assert.ok(pv && pv.driver === 'player', 'still at the wheel');
    assert.ok(Math.hypot(pv.x - home.x, pv.z - home.z) < 60, `at home (${Math.hypot(pv.x - home.x, pv.z - home.z).toFixed(1)} m off)`);
    assert.ok(Math.hypot(game.player.x - pv.x, game.player.z - pv.z) < 1e-9 && pv.speed === 0 && snaps === 1);
    // Every police car leaves.
    for (let k = 0; k < 300; k++) { game.time += DT; sys.fixedUpdate(DT); }
    assert.equal(sys.heat.level, 0, 'the stars stay cleared');
    // (The helicopter, called in 6 s into four stars, flies off on its own.)
    assert.ok(game.vehicles.filter((v) => v.police && v.kind !== 'heli').every((v) => v.role === 'leave' && !v.siren), JSON.stringify(game.vehicles.filter((v) => v.police).map((v) => [v.kind, v.role, v.siren])));
  }
});

test('system: busted far from home is let go nearby, never sent back to the start', () => {
  const game = fakeGame();
  const sys = createPolice(game);
  const kinds = [];
  game.events.on('busted', (k) => kinds.push(k));
  // The only safehouse sits at the start, far beyond HOME_NEAR from the bust.
  const start = { x: city.spawn.x, z: city.spawn.z };
  let asked = 0;
  game.homeSpot = (out) => { asked++; out.x = start.x; out.z = start.z; out.heading = 0; out.sx = start.x; out.sz = start.z; out.sh = 0; out.house = 'room6'; return true; };
  // The curbside rule (combat.respawnSpot): the nearest road node.
  game.combat = { respawnSpot: (x, z, out) => {
    let best = Infinity;
    for (const n of city.nodes) { const d = Math.hypot(n.x - x, n.z - z); if (d < best) { best = d; out.x = n.x; out.z = n.z; } }
    return out;
  } };
  // Drive the car far from the start first.
  const pv = game.player.vehicle;
  const far = city.nodes.reduce((a, n) => (Math.hypot(n.x - start.x, n.z - start.z) > HOME_NEAR + 300 && Math.hypot(n.x - start.x, n.z - start.z) < Math.hypot(a.x - start.x, a.z - start.z) ? n : a), { x: 1e9, z: 1e9 });
  assert.ok(far.x < 1e9, 'a road node far from the start');
  pv.x = pv.px = far.x; pv.z = pv.pz = far.z;
  game.player.x = far.x; game.player.z = far.z;
  const t = corner(game, sys, 4, 12, CORNER_TIME + 1);
  assert.ok(t < Infinity, 'busted');
  assert.ok(asked >= 1, 'home was considered');
  assert.equal(sys.lastBust.home, false, 'not taken home');
  assert.equal(sys.lastBust.moved, true);
  assert.deepEqual(kinds, ['arrest']);
  const d = Math.hypot(pv.x - far.x, pv.z - far.z);
  assert.ok(d < 150, `let go near the bust (${d.toFixed(1)} m off)`);
  assert.ok(Math.hypot(pv.x - start.x, pv.z - start.z) > HOME_NEAR, 'not at the start');
  assert.ok(pv.driver === 'player', 'still at the wheel');
});

test('system: busted with the choice to pay: BAIL_POINTS, stars cleared, no move, no mission fail', () => {
  assert.equal(BAIL_POINTS, 150);
  const game = fakeGame(1000);
  const sys = createPolice(game);
  sys.autoBust = 'pay';
  const got = { fail: [], busted: 0, paid: [] };
  game.events.on('fail', (r) => got.fail.push(r));
  game.events.on('busted', () => { got.busted++; });
  game.events.on('policePaid', (n) => got.paid.push(n));
  game.homeSpot = () => { throw new Error('paying moves nobody'); };
  const x0 = game.player.vehicle.x;
  const t = corner(game, sys, 5, 12, CORNER_TIME + 1);
  assert.ok(t < Infinity);
  assert.equal(game.wallet.balance, 1000 - BAIL_POINTS);
  assert.deepEqual(got.paid, [BAIL_POINTS]);
  assert.deepEqual(got.fail, [], 'a mission goes on');
  assert.equal(got.busted, 0);
  assert.equal(game.player.vehicle.x, x0);
  assert.equal(sys.lastBust.choice, 'pay');
  assert.equal(sys.lastBust.fine, BAIL_POINTS);
  assert.ok(game.toasts.some((x) => x.startsWith('Paid 150 points')), game.toasts.join('|'));
});

test('system: too poor to pay goes to jail; with no card the line is a toast', () => {
  const game = fakeGame(100);
  const sys = createPolice(game);
  sys.autoBust = 'pay';
  const t = corner(game, sys, 5, 12, CORNER_TIME + 1);
  assert.ok(t < Infinity, 'pay refused: jail instead');
  assert.equal(sys.bustOpen, false);
  assert.equal(game.wallet.balance, 100, 'jail takes no points');
  assert.equal(sys.lastBust.choice, 'jail');
  assert.ok(game.toasts.includes('Busted! A night in jail.'), game.toasts.join('|'));
  assert.equal(sys.lastBust.moved, false, 'no home and no respawn rule in this fake: the player stays, the police leave');
  assert.equal(sys.chooseBust('jail'), false, 'nothing open');
});

test('system: keep fighting keeps the stars and holds the meter off for REPRIEVE s', () => {
  const game = fakeGame();
  const sys = createPolice(game);
  sys.autoBust = 'fight';
  const fails = [];
  game.events.on('fail', (r) => fails.push(r));
  const before = game.wallet.balance;
  let fought = 0, at = -1;
  game.events.on('policeBusted', (e) => { if (e.choice === 'fight') { fought++; if (at < 0) at = game.time; } });
  const t = corner(game, sys, 4, 12, CORNER_TIME + REPRIEVE + CORNER_TIME + 1);
  assert.equal(t, Infinity, 'the stars stay');
  assert.equal(sys.heat.level, 4);
  assert.equal(fought, 2, 'caught again only after the reprieve and a fresh fill');
  assert.equal(game.wallet.balance, before);
  assert.deepEqual(fails, []);
});

test('system: 3 stars, stopped and cornered, is no catch at all', () => {
  const game = fakeGame();
  const sys = createPolice(game);
  let caught = 0;
  game.events.on('busted', () => { caught++; });
  game.events.on('policeBusted', () => { caught++; });
  assert.equal(corner(game, sys, 3, 12, CORNER_TIME * 3), Infinity);
  assert.equal(caught, 0);
});

test('system: cornered at 1 or 2 stars is the old warning, with no fine and no move', () => {
  const game = fakeGame();
  const sys = createPolice(game);
  const fails = [], kinds = [];
  game.events.on('fail', (r) => fails.push(r));
  game.events.on('busted', (k) => kinds.push(k));
  game.homeSpot = () => { throw new Error('a warning moves nobody'); };
  const before = game.wallet.balance;
  const x0 = game.player.vehicle.x;
  const t = corner(game, sys, 2, 12, CORNER_TIME + 1);
  assert.ok(Math.abs(t - CORNER_TIME) < 0.1, String(t));
  assert.equal(game.wallet.balance, before);
  assert.deepEqual(fails, ['Pulled over']);
  assert.deepEqual(kinds, ['warning'], 'a warning, so the flow run is kept');
  assert.ok(game.toasts.some((x) => x.startsWith('Pulled over!')));
  assert.equal(game.player.vehicle.x, x0);
  assert.equal(sys.lastBust.time, -1, 'no arrest');
});

test('system: not cornered while driving, while shooting, or with the police far off', () => {
  // Police cars 40 m off: never.
  let game = fakeGame();
  let sys = createPolice(game);
  assert.equal(corner(game, sys, 4, 40, CORNER_TIME + 4), Infinity);
  // Shooting on: never; holding fire for CORNER_TIME: busted.
  game = fakeGame();
  sys = createPolice(game);
  assert.equal(corner(game, sys, 4, 12, CORNER_TIME + 4, () => { sys.violentAt = game.time; }), Infinity);
  // Shooting for 3 s, then holding fire: the meter starts CORNER_TIME after the last shot.
  game = fakeGame();
  sys = createPolice(game);
  const t = corner(game, sys, 4, 12, 3 + 2 * CORNER_TIME + 2, (k) => { if (k * DT <= 3) sys.violentAt = game.time; });
  assert.ok(Math.abs(t - (3 + 2 * CORNER_TIME)) < 0.2, String(t));
  // Driving (8 m/s): never.
  game = fakeGame();
  sys = createPolice(game);
  const pv = game.player.vehicle;
  const orig = sys.fixedUpdate;
  sys.fixedUpdate = (dt) => { pv.speed = 8; orig.call(sys, dt); };
  assert.equal(corner(game, sys, 4, 12, CORNER_TIME + 4), Infinity);
});

// ---- a story mission in progress takes its retry path ----

test('mission: busted during a story mission is a miss with the line "Busted" and a retry at the checkpoint; the police move nobody', () => {
  const sb = regionCity('south-beach');
  if (!sb.fronts) sb.fronts = planFronts(sb);
  const events = createEvents();
  const s0 = resolvePlace(sb, { street: 'Ocean Drive', cross: '8th Street' });
  const car = { kind: 'car', spec: { id: 'sedan', health: 1000 }, x: s0.x, z: s0.z, heading: s0.heading, speed: 0, health: 1000, color: 1 };
  const lines = [];
  const game = {
    city: sb, events, time: 0, rng: createRng(5), progress: defaultProgress(),
    player: { mode: 'car', vehicle: car, walker: { x: s0.x, z: s0.z, heading: 0, speed: 0, life: 'ok' }, x: s0.x, z: s0.z, heading: s0.heading, wanted: 0 },
    vehicles: [car],
    hud: { toast() {}, setEvent: (t) => lines.push(t) },
    traffic: { clearNear() {} },
    map: { markers: [], addLayer: () => ({ remove() {} }) },
    addVehicle(v) { game.vehicles.push(v); return v; },
    enterVehicle(v) { v.driver = 'player'; game.player.vehicle = v; game.player.mode = v.kind; return true; },
    setPlayerMode(m) { game.player.mode = m; },
  };
  const story = createStorySystem(game, null);
  const got = { miss: [], retry: [] };
  events.on('storyMiss', (e) => got.miss.push(e));
  events.on('storyRetry', (e) => got.retry.push(e));
  story.register('A1', { start: { x: s0.x, z: s0.z, heading: s0.heading }, stages: [{ kind: 'go', text: 'Far away', x: s0.x + 900, z: s0.z }] });
  assert.ok(story.start('A1'));
  const step = (n) => { for (let i = 0; i < n; i++) { game.time += DT; story.fixedUpdate(DT); } };
  step(30);
  // Driven off, then caught: the police system says 'busted' and, with a mission on, leaves the player where they are.
  car.x = game.player.x = s0.x + 200;
  step(2);
  events.emit('busted');
  step(1);
  assert.equal(got.miss.length, 1);
  assert.equal(got.miss[0].reason, 'Busted');
  assert.ok(lines.includes('Busted'), 'the miss line is shown');
  assert.equal(story.active, 'A1', 'the mission is still on');
  step(Math.ceil((RETRY_TIME + 0.1) / DT));
  assert.equal(got.retry.length, 1);
  assert.ok(got.retry[0].seconds < 2);
  assert.ok(Math.hypot(game.player.vehicle.x - s0.x, game.player.vehicle.z - s0.z) < 0.01, 'back at the checkpoint');
  assert.equal(story.run.phase, 'run');
  // And the police system does not move a player whose mission is on.
  const pg = fakeGame();
  const sys = createPolice(pg);
  pg.story = { active: 'A3', showCard: () => false };
  pg.homeSpot = () => { throw new Error('the mission places the player'); };
  let busted = 0;
  pg.events.on('busted', () => { busted++; });
  const x0 = pg.player.vehicle.x;
  assert.ok(corner(pg, sys, 4, 12, CORNER_TIME + 1) < Infinity);
  assert.equal(busted, 1);
  assert.equal(pg.player.vehicle.x, x0);
  assert.equal(sys.lastBust.moved, false);
  assert.ok(pg.toasts.some((t) => t.startsWith('Busted!')), 'a line, since no card can show during a mission');
});

test('system: the lawyer video clears the stars free; closed early it gives nothing and the choice comes back', async () => {
  const { createFakeAds, AD_REWARDED, AD_CANCELED } = await import('../src/core/rewarded.js');
  const flush = () => new Promise((r) => setTimeout(r, 0));
  // Watched to the end: stars cleared, no points taken, nobody moved, counted once.
  let game = fakeGame(1000);
  game.ads = createFakeAds([AD_REWARDED]);
  game.adDay = () => 20261230;
  let sys = createPolice(game);
  sys.autoBust = 'video';
  const x0 = game.player.vehicle.x;
  corner(game, sys, 5, 12, CORNER_TIME + 1, () => (sys.bustOpen ? false : undefined)); // the video is still to answer when the corner closes
  assert.equal(sys.bustOpen, true, 'waiting for the video');
  await flush();
  assert.equal(sys.bustOpen, false);
  assert.equal(sys.heat.level, 0);
  assert.equal(game.wallet.balance, 1000, 'free');
  assert.equal(game.player.vehicle.x, x0);
  assert.equal(sys.lastBust.fine, 0);
  assert.equal(game.progress.ads.used.lawyer, 1);
  assert.ok(game.toasts.some((x) => x.startsWith('Your lawyer got you off')), game.toasts.join('|'));
  // Closed early: nothing given; with no card to ask again, jail (free).
  game = fakeGame(1000);
  game.ads = createFakeAds([AD_CANCELED]);
  game.adDay = () => 20261230;
  sys = createPolice(game);
  sys.autoBust = 'video';
  corner(game, sys, 5, 12, CORNER_TIME + 1, () => (sys.bustOpen ? false : undefined));
  await flush();
  assert.equal(game.progress.ads.used.lawyer, 0);
  assert.equal(sys.lastBust.choice, 'jail');
  assert.equal(game.wallet.balance, 1000);
  // No provider or the testing profile: the lawyer is not a choice.
  game = fakeGame(1000);
  sys = createPolice(game);
  sys.autoBust = 'video';
  assert.ok(corner(game, sys, 5, 12, CORNER_TIME + 1) < Infinity);
  assert.equal(sys.lastBust.choice, 'jail');
});
