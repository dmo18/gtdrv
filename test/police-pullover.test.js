// The stop (finish list F6, owner 2026-12-30: the police "don't really come
// after you, interact with you ... it also needs to not kill the fun because
// the cops are always after you"). core/heat.js "The stop": the first star is
// a pull-over with a choice (stay, talk, drive off), running makes it a
// pursuit of two stars and no more, and the player is left alone for a while
// after a chase and in the quiet opening.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCity } from '../src/world/citygen.js';
import { createCollisionWorld } from '../src/world/collision.js';
import { createVehicle } from '../src/entities/vehicle.js';
import { createRng } from '../src/core/rng.js';
import { createEvents } from '../src/core/events.js';
import { defaultWallet, balance, spend } from '../src/core/wallet.js';
import {
  createHeat, updateHeat, resetHeat, stopDeal, isFleeing, TICKET_POINTS, BAIL_POINTS, TALK_CHANCE, FLEE_TIME, FLEE_TO,
  FLEE_SPEED, FLEE_FOOT, FLEE_DECAY, DRIVE_MAX, WAVE_S, RAM_POLICE_STOP, STOP_BELOW, blockDue, pursuitOn, BLOCK_AFTER_2, LULL, RECORD_S, REPRIEVE, BUST_TIME, STOP_STAY, STOP_TALK, STOP_RUN,
} from '../src/core/heat.js';
import { createPolice } from '../src/systems/police.js';
import { stopSpec } from '../src/ui/bustprompt.js';

const DT = 1 / 60;
const run = (heat, seconds, facts) => {
  const out = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) { const r = updateHeat(heat, DT, facts); if (r) out.push(r); }
  return out;
};

test('running: FLEE_TIME s on the move with a unit on the player turns one star into a pursuit, and running alone goes no higher', () => {
  const heat = createHeat();
  assert.deepEqual(run(heat, DT, { crashedTraffic: true, inCar: true, seenByPolice: true }), ['up']);
  assert.equal(heat.level, 1);
  assert.deepEqual(run(heat, FLEE_TIME - 0.5, { inCar: true, seenByPolice: true, fleeing: true }), [], 'not yet');
  assert.deepEqual(run(heat, 1, { inCar: true, seenByPolice: true, fleeing: true }), ['fled']);
  assert.equal(heat.level, FLEE_TO);
  assert.equal(heat.ran, true);
  assert.deepEqual(run(heat, 120, { inCar: true, seenByPolice: true, fleeing: true }), [], 'two minutes of running: still two stars');
  assert.equal(heat.level, FLEE_TO);
});

test('running: stopping in time is no pursuit, an event ceiling holds it, and there is none at no stars', () => {
  const heat = createHeat();
  run(heat, DT, { crashedTraffic: true, seenByPolice: true });
  run(heat, FLEE_TIME - 2, { seenByPolice: true, fleeing: true });
  assert.deepEqual(run(heat, FLEE_TIME / FLEE_DECAY, { seenByPolice: true, fleeing: false }), [], 'pulled over: the clock runs back');
  assert.deepEqual(run(heat, FLEE_TIME - 2, { seenByPolice: true, fleeing: true }), []);
  assert.equal(heat.level, 1);
  const capped = createHeat();
  run(capped, DT, { crashedTraffic: true, seenByPolice: true });
  capped.ceiling = 1;
  assert.deepEqual(run(capped, 60, { seenByPolice: true, fleeing: true }), []);
  assert.equal(capped.level, 1);
  const clean = createHeat();
  assert.deepEqual(run(clean, 60, { fleeing: true }), []);
  assert.equal(clean.level, 0);
  assert.equal(isFleeing(FLEE_SPEED + 1, true, true), true);
  assert.equal(isFleeing(FLEE_SPEED - 1, true, true), false, 'slowing down is not running');
  assert.equal(isFleeing(FLEE_FOOT + 1, false, true), true);
  assert.equal(isFleeing(30, true, false), false, 'no unit has found the player yet: nothing to run from');
});

test('left alone: for LULL s after a chase, and in the quiet opening, bumps, scares and speeding raise nothing; violence still does', () => {
  for (const mode of ['lull', 'quiet']) {
    const heat = createHeat();
    const base = { inCar: true, seenByPolice: true, quiet: mode === 'quiet' };
    if (mode === 'lull') heat.lull = LULL;
    assert.deepEqual(run(heat, LULL - 1, { ...base, crashedTraffic: true, startledPed: true, passedCop: true, speeding: 20 }), [], mode);
    assert.equal(heat.level, 0, mode);
    assert.equal(heat.points, 0, mode + ': nothing pending either');
    assert.deepEqual(run(heat, DT, { ...base, violence: 1 }), ['up'], mode + ': a shot is still a star');
    resetHeat(heat);
    if (mode === 'lull') {
      assert.ok(heat.lull > 0, 'resetHeat keeps the lull');
      run(heat, 2, base);
      assert.equal(heat.lull, 0);
      assert.deepEqual(run(heat, DT, { ...base, crashedTraffic: true }), ['up'], 'after the lull a ram is a star again');
    }
  }
});

test('the deal: a warning first, the ticket on a repeat, double for a failed talk (never more than bail, never more than the player has)', () => {
  assert.equal(stopDeal(STOP_STAY, false, 0.5, 1000).fine, 0);
  assert.equal(stopDeal(STOP_STAY, true, 0.5, 1000).fine, TICKET_POINTS);
  let d = stopDeal(STOP_TALK, false, TALK_CHANCE[0] - 0.01, 1000);
  assert.equal(d.ok, true);
  assert.equal(d.fine, 0);
  d = stopDeal(STOP_TALK, false, TALK_CHANCE[0] + 0.01, 1000);
  assert.equal(d.ok, false);
  assert.equal(d.fine, TICKET_POINTS);
  d = stopDeal(STOP_TALK, true, TALK_CHANCE[1] + 0.01, 1000);
  assert.equal(d.fine, 2 * TICKET_POINTS);
  assert.ok(d.fine <= BAIL_POINTS, 'a ticket is never worse than an arrest');
  assert.equal(stopDeal(STOP_TALK, true, 0.99, 20).fine, 20, 'capped at the balance');
  assert.equal(stopDeal(STOP_STAY, true, 0, 0).fine, 0, 'no points: a warning, nobody is stranded');
  assert.equal(stopDeal(STOP_STAY, true, 0, NaN).fine, 0);
  assert.match(stopDeal(STOP_STAY, true, 0, 0).line, /warning/);
});

test('the card: three answers by touch, with what staying costs', () => {
  const a = stopSpec(0, 2500, false), b = stopSpec(TICKET_POINTS, 2500, true);
  assert.deepEqual(a.buttons.map((x) => x.choice), [STOP_STAY, STOP_TALK, STOP_RUN]);
  assert.equal(a.buttons[0].sub, 'A warning this time');
  assert.ok(b.buttons[0].sub.includes(String(TICKET_POINTS)));
  assert.equal(a.buttons[2].label, 'Drive off');
  assert.equal(b.buttons[2].label, 'Run for it');
  for (const x of [...a.buttons, ...b.buttons]) assert.ok(!x.disabled, 'no dead button');
});

// --- the police system ---
const city = generateCity();
const collision = createCollisionWorld();
function fakeGame(points = 1000) {
  const vehicles = [], toasts = [];
  const wallet = Object.assign(defaultWallet(), { grant: points });
  const game = {
    city, collision, rng: createRng(3), events: createEvents(), vehicles, time: 0, toasts,
    progress: { money: 0, settings: { police: true }, wallet },
    hud: { toast: (t) => toasts.push(t) },
    addVehicle(v) { vehicles.push(v); return v; },
    removeVehicle(v) { const i = vehicles.indexOf(v); if (i >= 0) vehicles.splice(i, 1); v.removed = true; },
  };
  game.wallet = { get balance() { return balance(wallet, 0); }, spendPoints: (p) => spend(wallet, 0, p) };
  const car = createVehicle('sedan', city.spawn.x, city.spawn.z, 0);
  car.driver = 'player';
  vehicles.push(car);
  game.player = { x: car.x, z: car.z, y: 0, heading: 0, mode: 'car', vehicle: car, walker: null, wanted: 0 };
  return game;
}
// Wanted at `level`, stopped, a police car held 5 m beside until the stop is settled. Returns the level after.
function pullOver(game, sys, level) {
  const pv = game.player.vehicle;
  const hold = () => { sys.heat.level = level; sys.heat.unseen = 0; sys.heat.points = 0; sys.heat.grace = 99; sys.heat.lull = 0; };
  for (let k = 0; k < 60 * 60; k++) {
    hold();
    sys.heat.bust = 0;
    sys.heat.chase = 99;
    game.time += DT;
    sys.fixedUpdate(DT);
    if (sys.cars.some((v) => v.role === 'chase')) break;
  }
  const cops = sys.cars.filter((v) => v.role === 'chase').slice(0, 1);
  assert.equal(cops.length, 1, 'a police car on the chase');
  const x0 = pv.x, z0 = pv.z, t0 = sys.lastStop.time;
  for (let k = 1; k <= Math.round((BUST_TIME + 1) / DT); k++) {
    cops[0].x = x0; cops[0].z = z0 + 5;
    for (const c of cops) { c.vx = c.vz = 0; c.speed = 0; }
    pv.speed = 0;
    game.time += DT;
    sys.fixedUpdate(DT);
    if (sys.lastStop.time !== t0) return sys.heat.level;
  }
  return -1;
}

test('system: staying put is a warning the first time and the ticket inside RECORD_S s; then the player is left alone for LULL s', () => {
  const game = fakeGame(1000);
  const sys = createPolice(game);
  const kinds = [];
  game.events.on('busted', (k) => kinds.push(k));
  assert.equal(pullOver(game, sys, 1), 0);
  assert.equal(game.wallet.balance, 1000, 'a warning is free');
  assert.equal(sys.lastStop.choice, STOP_STAY);
  assert.equal(sys.lastStop.repeat, false);
  assert.ok(game.toasts.some((x) => x.startsWith('Pulled over!')));
  assert.equal(sys.heat.lull, LULL);
  assert.ok(sys.heat.record > RECORD_S - 1);
  assert.equal(pullOver(game, sys, 2), 0);
  assert.equal(sys.lastStop.repeat, true);
  assert.equal(sys.lastStop.fine, TICKET_POINTS);
  assert.equal(game.wallet.balance, 1000 - TICKET_POINTS, 'the ticket comes from spendable points');
  assert.deepEqual(kinds, ['warning', 'warning'], 'a stop keeps the flow run and moves nobody');
  // Left alone: a ram right after the stop raises nothing.
  game.events.emit('vehicleCrash', game.player.vehicle, { traffic: true, x: 0, z: 0, vx: 0, vz: 0 }, 9);
  for (let k = 0; k < 120; k++) { game.time += DT; sys.fixedUpdate(DT); }
  assert.equal(sys.heat.level, 0);
});

test('system: driving off from the stop is a pursuit: two stars, the meter held off for REPRIEVE s, nothing paid', () => {
  const game = fakeGame(1000);
  const sys = createPolice(game);
  sys.autoStop = STOP_RUN;
  const stops = [];
  game.events.on('policeStop', (s) => stops.push(s.choice));
  assert.equal(pullOver(game, sys, 1), FLEE_TO);
  assert.equal(sys.heat.reprieve, REPRIEVE);
  assert.equal(sys.heat.ran, true);
  assert.equal(game.wallet.balance, 1000);
  assert.deepEqual(stops, [STOP_RUN]);
  assert.equal(sys.heat.lull, 0, 'the chase goes on');
});

test('system: talking never costs more than the player has, and an answer nobody asked for is refused', () => {
  const game = fakeGame(30);
  const sys = createPolice(game);
  assert.equal(sys.chooseStop(STOP_STAY), false, 'no stop open');
  sys.autoStop = STOP_TALK;
  sys.heat.record = RECORD_S; // a repeat: the ticket is on the table
  let paid = 0;
  for (let n = 0; n < 6 && game.wallet.balance > 0; n++) {
    const before = game.wallet.balance;
    assert.equal(pullOver(game, sys, 1), 0);
    paid += before - game.wallet.balance;
    assert.ok(game.wallet.balance >= 0);
    assert.equal(sys.lastStop.fine, before - game.wallet.balance);
  }
  assert.ok(paid <= 30);
});

test('system: a staged star (a mission holds the ceiling at one, as the cold open does) shows no card: the stop only takes the star', () => {
  const game = fakeGame(1000);
  const sys = createPolice(game);
  sys.autoStop = STOP_RUN; // even a player who would drive off is not asked
  sys.heat.ceiling = 1;
  sys.heat.record = RECORD_S;
  assert.equal(pullOver(game, sys, 1), 0);
  assert.equal(sys.lastStop.choice, STOP_STAY);
  assert.equal(game.wallet.balance, 1000, 'no ticket in a staged chase');
  assert.equal(sys.heat.record, 0, 'and no mark on the record');
});

// 2027-01-01 (the project manager, from the economy run on 0.58.126): a calm lane-keeping drive at
// about 20 mph was wanted 76 to 409 of 600 s and reached five stars with roadblocks. Driving on
// at 5 m/s counted as running, the units boxing it in were "rammed", and rams alone climbed to five.
test('a calm drive cannot reach a heavy response: one bump, then cruising on with the police alongside, is one star, no roadblock, and waved off inside WAVE_S s', () => {
  const heat = createHeat();
  run(heat, DT, { crashedTraffic: true, inCar: true, seenByPolice: true });
  let max = 0, blocks = 0, wantedS = 0, marked = false;
  const said = [];
  for (let k = 0; k < 600 * 60; k++) {
    // 9 to 45 mph: every lane speed the traffic drives (its top is 19.9 m/s), with corners.
    const speed = 12 + 8 * Math.sin(k / 400);
    const r = updateHeat(heat, DT, { inCar: true, seenByPolice: true, close: true, moving: true, escorted: true, fleeing: isFleeing(speed, true, true) });
    if (r) said.push(r);
    if (r === 'waved') marked = heat.record > 0;
    if (heat.level > max) max = heat.level;
    if (heat.level > 0) wantedS += DT;
    if (blockDue(heat.level, heat.chase, pursuitOn(heat))) blocks++;
  }
  assert.equal(max, 1, 'cruising on is not running');
  assert.equal(blocks, 0);
  assert.deepEqual(said, ['waved'], 'let go with a word, once');
  assert.ok(wantedS <= WAVE_S[1] + 0.1, `wanted ${wantedS.toFixed(0)} s of 600`);
  assert.ok(marked, 'a warning on the record');
});

test('waved off: not a player who stopped (the stop deals with them), who ran, or who keeps offending', () => {
  const start = () => { const h = createHeat(); run(h, DT, { crashedTraffic: true, inCar: true, seenByPolice: true }); return h; };
  let h = start();
  assert.deepEqual(run(h, 120, { inCar: true, seenByPolice: true, close: true, moving: false, escorted: true }), [], 'stopped: no wave');
  h = start();
  h.ceiling = 1; // (held at one star, so only the wave could end it)
  assert.deepEqual(run(h, 120, { inCar: true, seenByPolice: true, moving: true, escorted: true, fleeing: true }), [], 'running: no wave');
  h = start();
  h.ceiling = 1;
  const out = [];
  for (let k = 0; k < 120 * 60; k++) { const r = updateHeat(h, DT, { inCar: true, seenByPolice: true, moving: true, escorted: true, startledPed: k % 600 === 0 }); if (r) out.push(r); }
  assert.deepEqual(out, [], 'a scare every 10 s: no wave');
  // Stars a mission stages (the level set from outside) and stars for violence are pursuits: no wave, roadblocks at two.
  h = createHeat();
  h.level = 2; h.ceiling = 2;
  assert.deepEqual(run(h, 120, { inCar: true, seenByPolice: true, close: true, moving: true, escorted: true }), [], 'a staged star: no wave');
  assert.equal(blockDue(2, BLOCK_AFTER_2, pursuitOn(h)), true);
  h = createHeat();
  run(h, DT, { violence: 1, seenByPolice: true });
  h.ceiling = 1;
  assert.deepEqual(run(h, 120, { inCar: true, seenByPolice: true, moving: true, escorted: true }), [], 'a star for a shot: no wave');
  h = start();
  assert.deepEqual(run(h, 120, { inCar: true, seenByPolice: true, moving: true, escorted: false }), [], 'called in but not found yet: nobody there to wave');
  h = start();
  assert.deepEqual(run(h, WAVE_S[1] - 1, { inCar: true, moving: true }), ['escaped'], 'out of sight it is the escape clock as before');
});

test('a calm drive cannot reach a heavy response: driving offences alone, however many, stop at DRIVE_MAX stars and bring no roadblock at two unless the player ran', () => {
  const heat = createHeat();
  let max = 0;
  for (let k = 0; k < 600 * 60; k++) {
    const f = { inCar: true, seenByPolice: true, crashedTraffic: k % 120 === 0, startledPed: k % 90 === 0, passedCop: k % 300 === 0, speeding: 20, fleeing: false };
    updateHeat(heat, DT, f);
    if (heat.level > max) max = heat.level;
    if (heat.level === 2) assert.equal(blockDue(2, 999, pursuitOn(heat)), false, 'two stars from bumps: a stop, not a pursuit');
  }
  assert.equal(max, DRIVE_MAX, 'no SWAT, no army, no tank from driving');
  assert.ok(DRIVE_MAX < 4);
  assert.equal(blockDue(2, BLOCK_AFTER_2, true), true, 'a player who ran gets the roadblock');
  // Violence still climbs the whole ladder.
  for (let k = 0; k < 120 * 60; k++) updateHeat(heat, DT, { seenByPolice: true, violence: k % 60 === 0 ? 1 : 0 });
  assert.equal(heat.level, 5);
});

test('a calm drive cannot reach a heavy response: a bump with the police car boxing a slow driver in is no ram while they are making a stop', () => {
  const ram = (level, strength, autoStop) => {
    const game = fakeGame(1000);
    const sys = createPolice(game);
    if (autoStop) sys.autoStop = autoStop;
    const pv = game.player.vehicle;
    const hold = () => { sys.heat.level = level; sys.heat.unseen = 0; sys.heat.points = 0; sys.heat.grace = 0; sys.heat.lull = 0; sys.heat.bust = 0; };
    hold();
    const cop = createVehicle('police', pv.x + 5, pv.z, 0);
    cop.police = true; cop.px = cop.x; cop.pz = cop.z;
    pv.px = pv.x - strength / 60; pv.pz = pv.z; pv.speed = strength;
    game.events.emit('vehicleCrash', pv, cop, strength);
    return sys.causes.ramPolice;
  };
  assert.equal(ram(1, RAM_POLICE_STOP - 1), 0, 'one star, 20 mph into the car that cut in: no ram');
  assert.equal(ram(STOP_BELOW - 1, RAM_POLICE_STOP - 1), 0);
  assert.equal(ram(1, RAM_POLICE_STOP + 1), 1, 'a hard ram still counts');
  assert.equal(ram(STOP_BELOW, RAM_POLICE_STOP - 1), 1, 'and any ram once it is a fight');
});

// 0.58.127 (economy run 53215348021): the calm drive still met roadblocks. Two causes. Lane
// speed itself reaches 19.9 m/s on the avenues, above the old running speed of 15, so driving
// on with the traffic "ran"; and a car wrecked by bumping into it counted as violence, which
// lifts the driving limit and turns a stop into a fight (five stars on seed 2: each wreck there
// was a police car, and its officers knocked out by the crash counted as officers attacked).
test('a calm drive cannot reach a heavy response: no lane speed is running, and a car wrecked by driving into it is a driving offence, not violence', () => {
  assert.ok(FLEE_SPEED > 19.9 + 1, 'running is faster than any lane speed the traffic drives');
  const wreck = (kind) => {
    const game = fakeGame(1000);
    const sys = createPolice(game);
    const pv = game.player.vehicle;
    const hold = () => { sys.heat.level = 1; sys.heat.unseen = 0; sys.heat.points = 0; sys.heat.grace = 99; sys.heat.lull = 0; sys.heat.bust = 0; sys.heat.chase = 99; };
    for (let k = 0; k < 60 * 60 && !sys.cars.some((v) => v.role === 'chase'); k++) { hold(); game.time += DT; sys.fixedUpdate(DT); }
    const cop = sys.cars.find((v) => v.role === 'chase');
    assert.ok(cop, 'a police car on the chase');
    // (Sight is checked every fourth step: hold the car beside for a few, so the officer sees what happens next.)
    for (let k = 0; k < 8; k++) { cop.x = pv.x; cop.z = pv.z + 5; cop.vx = cop.vz = cop.speed = 0; hold(); game.time += DT; sys.fixedUpdate(DT); }
    const car = createVehicle('sedan', pv.x + 6, pv.z, 0);
    car.health = 0;
    game.events.emit('takedown', { target: car, source: pv, kind, depth: 0 });
    hold(); sys.heat.grace = 0;
    game.time += DT; sys.fixedUpdate(DT);
    return { wreck: sys.causes.wreck, violence: sys.causes.violence };
  };
  // The officers of a police car wrecked that way are knocked out by the crash, not attacked.
  const seats = (kind) => {
    const game = fakeGame(1000);
    const sys = createPolice(game);
    const pv = game.player.vehicle;
    const hold = () => { sys.heat.level = 2; sys.heat.unseen = 0; sys.heat.points = 0; sys.heat.grace = 99; sys.heat.lull = 0; sys.heat.bust = 0; sys.heat.chase = 99; };
    for (let k = 0; k < 60 * 60 && !sys.cars.some((v) => v.role === 'chase'); k++) { hold(); game.time += DT; sys.fixedUpdate(DT); }
    const cop = sys.cars.find((v) => v.role === 'chase');
    assert.ok(cop && cop.occDown, 'a crewed police car on the chase');
    for (let i = 0; i < cop.occ.length; i++) { cop.occ[i] = 0; cop.occDown(cop, i, pv, kind); }
    hold(); sys.heat.grace = 0;
    game.time += DT; sys.fixedUpdate(DT);
    return sys.causes.violence;
  };
  assert.equal(seats('ram'), 0, 'officers knocked out by a ram wreck are not violence');
  assert.equal(seats('blast'), 1, 'blown up, they are');
  const ram = wreck('ram');
  assert.equal(ram.wreck, 1, 'seen by the police, counted as a wreck');
  assert.equal(ram.violence, 0, 'a ram wreck is not violence');
  const shot = wreck('bullet');
  assert.equal(shot.wreck, 0);
  assert.equal(shot.violence, 1, 'a car destroyed with a weapon still is');
});
