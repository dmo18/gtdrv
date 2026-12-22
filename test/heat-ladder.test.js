// The five-star police ladder (owner 2026-12-06, docs/FEEL.md): 1 patrol
// cars, 2 more cars and roadblocks, 3 the helicopter with its searchlight,
// 4 SWAT trucks, 5 the tank and army trucks; active pursuers capped per
// level for the phone; escape by breaking sight or lying low; no siren
// once nobody is chasing.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_HEAT, LEVEL_RULES, blockDue, BLOCK_AFTER_2, COOLDOWN, pursuitCap, nextUnit, unitSpare, heatMessage, wantedStars,
  createHeat, updateHeat, SPOTTED_RATE, HIDE_RATE,
} from '../src/core/heat.js';
import { generateCity } from '../src/world/citygen.js';
import { createCollisionWorld } from '../src/world/collision.js';
import { createVehicle } from '../src/entities/vehicle.js';
import { createRng } from '../src/core/rng.js';
import { createEvents } from '../src/core/events.js';
import { createPolice, SWAT_SPEC, MILITARY_SPEC } from '../src/systems/police.js';
import { hasSiren } from '../src/core/yield.js';

const DT = 1 / 60;

test('ladder core: heavy units first, then patrol cars, never past the cap', () => {
  const n = { police: 0, swat: 0, military: 0, total: 0 };
  assert.equal(nextUnit(0, n), '');
  assert.equal(nextUnit(1, n), 'police');
  assert.equal(nextUnit(4, n), 'swat');
  assert.equal(nextUnit(5, n), 'military');
  // Fill level 5 in the order asked and count what comes.
  const got = { police: 0, swat: 0, military: 0 };
  for (let k = 0; k < 20; k++) {
    const u = nextUnit(5, n);
    if (!u) break;
    got[u]++;
    n[u]++;
    n.total++;
  }
  assert.deepEqual(got, { police: LEVEL_RULES[5].units, swat: LEVEL_RULES[5].swat, military: LEVEL_RULES[5].military });
  // At the cap nothing more, whatever is missing.
  assert.equal(nextUnit(2, { police: 0, swat: 0, military: 0, total: pursuitCap(2) }), '');
  // Spare units after a drop: SWAT at 3 stars, army trucks at 4.
  assert.equal(unitSpare(3, 'swat', 1), true);
  assert.equal(unitSpare(4, 'swat', 2), false);
  assert.equal(unitSpare(4, 'military', 1), true);
  assert.equal(unitSpare(1, 'police', 2), true);
  // A toast of its own for each step, and the stars are the level.
  const msgs = new Set([1, 2, 3, 4, 5].map((l) => heatMessage(l - 1, l)));
  assert.equal(msgs.size, 5);
  for (let l = 0; l <= MAX_HEAT; l++) assert.equal(wantedStars(l), l);
});

// Unseen for `seconds` at `level` with these extra facts; returns the
// seconds it took to escape (Infinity if it did not).
function escapeTime(level, extra, seconds = 200) {
  const heat = createHeat();
  heat.level = level;
  const f = { speeding: 0, crashedTraffic: false, startledPed: false, seenByPolice: false, inCar: true, atSea: false, airborne: false, ...extra };
  for (let k = 0; k < Math.round(seconds / DT); k++) if (updateHeat(heat, DT, f) === 'escaped') return (k + 1) * DT;
  return Infinity;
}

test('cooldown: out of sight escapes; the helicopter beam slows it, lying low speeds it, sight resets it', () => {
  for (let l = 1; l <= MAX_HEAT; l++) {
    const plain = escapeTime(l, {});
    assert.ok(Math.abs(plain - COOLDOWN[l]) < 0.1, `level ${l}: ${plain} s`);
    const hide = escapeTime(l, { hiding: true });
    assert.ok(Math.abs(hide - COOLDOWN[l] / HIDE_RATE) < 0.1, `level ${l} hiding: ${hide} s`);
    const beam = escapeTime(l, { spotted: true });
    assert.ok(Math.abs(beam - COOLDOWN[l] / SPOTTED_RATE) < 0.2, `level ${l} under the beam: ${beam} s`);
  }
  // Seen: never escapes, however long.
  assert.equal(escapeTime(3, { seenByPolice: true }, 120), Infinity);
  // Hiding in plain sight does not count.
  assert.equal(escapeTime(2, { seenByPolice: true, hiding: true }, 120), Infinity);
});

const city = generateCity();
const collision = createCollisionWorld();
for (const b of city.buildings) collision.addBox(b.x0, b.z0, b.x1, b.z1, b.h, b.kind);

function fakeGame() {
  const vehicles = [];
  const game = {
    city, collision, rng: createRng(3), events: createEvents(), vehicles, time: 0,
    progress: { money: 100, settings: { police: true } },
    hud: { toast() {} },
    addVehicle(v) { vehicles.push(v); return v; },
    removeVehicle(v) {
      const i = vehicles.indexOf(v);
      if (i >= 0) vehicles.splice(i, 1);
      v.removed = true;
    },
  };
  const car = createVehicle('sedan', city.spawn.x, city.spawn.z, 0);
  car.driver = 'player';
  vehicles.push(car);
  game.player = { x: car.x, z: car.z, y: 0, heading: 0, mode: 'car', vehicle: car, walker: null, wanted: 0 };
  return game;
}

// Active pursuers counted from the world itself (not the system's count).
function activeUnits(game) {
  let n = 0;
  for (const v of game.vehicles) {
    if (!v.police || v.removed || v.wrecked) continue;
    if (v.kind === 'car' && ['chase', 'out', 'stage', 'block', 'blockOut'].includes(v.role)) n++;
    else if (v.kind === 'heli' && v.pilot && v.pilot.order !== 'leave' && v.pilot.state !== 'leave') n++;
    else if (v.kind === 'tank' && v.controls) n++;
  }
  return n;
}

// Hold the heat at `level` for `seconds`; `each` is called every step.
function hold(game, sys, level, seconds, each) {
  for (let k = 0; k < Math.round(seconds / DT); k++) {
    game.time += DT;
    sys.heat.level = level;
    sys.heat.unseen = 0;
    sys.heat.points = 0;
    sys.fixedUpdate(DT);
    if (each) each();
  }
}

test('system: each star brings its units and never more pursuers than the cap', () => {
  const game = fakeGame();
  const sys = createPolice(game);
  game.police = sys;
  const seen = [];
  for (let level = 1; level <= MAX_HEAT; level++) {
    let most = 0;
    hold(game, sys, level, 40, () => {
      most = Math.max(most, activeUnits(game), sys.pursuers);
    });
    assert.equal(sys.stars, level);
    assert.ok(most <= pursuitCap(level), `level ${level}: ${most} pursuers, cap ${pursuitCap(level)}`);
    const has = (f) => game.vehicles.some((v) => !v.removed && v.police && f(v));
    seen.push({
      level,
      heli: has((v) => v.kind === 'heli' && v.pilot && v.pilot.order !== 'leave'),
      swat: has((v) => v.unit === 'swat'),
      military: has((v) => v.unit === 'military'),
      tank: has((v) => v.kind === 'tank' && v.controls),
    });
  }
  assert.deepEqual(seen.map((s) => s.heli), [false, false, true, true, true], 'the helicopter from three stars');
  assert.deepEqual(seen.map((s) => s.swat), [false, false, false, true, true], 'SWAT trucks from four stars');
  assert.deepEqual(seen.map((s) => s.military), [false, false, false, false, true], 'army trucks at five stars');
  assert.deepEqual(seen.map((s) => s.tank), [false, false, false, false, true], 'the tank at five stars');
  // The SWAT truck and the army truck carry sirens (traffic yields), four
  // officers each, and keep their chassis' body (saves, handling).
  const van = game.vehicles.find((v) => v.unit === 'swat');
  assert.equal(van.spec, SWAT_SPEC);
  assert.equal(van.spec.id, 'suv');
  assert.ok(hasSiren(van.spec) && van.spec.lightbar && van.occ.length === 4 && van.health === SWAT_SPEC.health);
  const truck = game.vehicles.find((v) => v.unit === 'military');
  assert.equal(truck.spec, MILITARY_SPEC);
  assert.ok(hasSiren(truck.spec) && truck.occ.length === 4);
  // Back down to two stars: the helicopter is called off, the vans, trucks
  // and tank stop counting; no more than the cap of two stars after a while.
  hold(game, sys, 2, 30);
  assert.equal(game.vehicles.some((v) => v.police && v.kind === 'heli' && v.pilot && v.pilot.order !== 'leave'), false);
  assert.ok(game.vehicles.filter((v) => v.police && v.unit === 'swat' && v.role === 'chase').length === 0);
  assert.ok(activeUnits(game) <= pursuitCap(2), `${activeUnits(game)} pursuers at two stars`);
});

test('system: once the chase ends no police vehicle keeps its siren on', () => {
  const game = fakeGame();
  const sys = createPolice(game);
  game.police = sys;
  const events = [];
  game.events.on('siren', (on) => { if (typeof on === 'boolean') events.push(on); });
  hold(game, sys, 4, 30);
  assert.ok(game.vehicles.some((v) => v.police && v.siren), 'sirens on in the chase');
  // Some officers on foot: their car waits for them, but silently.
  sys.heat.level = 0;
  sys.heat.points = 0;
  for (let k = 0; k < 3; k++) {
    game.time += DT;
    sys.fixedUpdate(DT);
  }
  assert.equal(sys.cars.filter((v) => v.siren).length, 0, sys.cars.map((v) => v.role + '/' + v.officers).join());
  assert.equal(events[events.length - 1], false);
});

test('system: the same seed brings the same units to the same places', () => {
  const run = () => {
    const game = fakeGame();
    const sys = createPolice(game);
    game.police = sys;
    hold(game, sys, 5, 30);
    return game.vehicles.filter((v) => v.police).map((v) => [v.kind, v.unit || '', v.role || '', v.x.toFixed(3), v.z.toFixed(3)].join(' '));
  };
  assert.deepEqual(run(), run());
});

test('ladder: a 2 star chase gets its first roadblock only after a while; higher levels at once', () => {
  assert.equal(blockDue(1, 999), false);
  assert.equal(blockDue(2, 0), false);
  assert.equal(blockDue(2, BLOCK_AFTER_2 - 0.1), false);
  assert.equal(blockDue(2, BLOCK_AFTER_2), true);
  for (let l = 3; l <= MAX_HEAT; l++) assert.equal(blockDue(l, 0), true, 'level ' + l);
});
