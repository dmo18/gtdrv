// Heat Wave (docs/DESIGN_PLAY.md 3.1, package 9): reaching x5 starts 10 s
// in which every source pays double, the meter holds and BOOST stays full;
// a hard crash, a bank or a wipe ends it early. x1 to x4 pay and fill as
// before (the pinned numbers of test/flow.test.js and test/loop-systems.test.js
// are not touched).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFlow, TIER_MAX, WAVE_S, WAVE_PAY, FILL, TIER_COST, CARRY, MAX_RUN } from '../src/core/flow.js';
import { createFlowSystem } from '../src/systems/flow.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';

const DT = 1 / 60;
const moving = { speed: 15, driving: true, airborne: false, wanted: false, canBank: true };
function toFive(f) {
  let n = 0;
  while (f.tier < TIER_MAX && n < 200) { f.feed('oncoming', 225); n++; }
  return n;
}

test('x1 to x4: every source pays points times the tier and fills as before; no wave below x5', () => {
  const log = [];
  const f = createFlow((...a) => log.push(a));
  let meter = 0, tier = 1;
  while (f.tier < TIER_MAX) {
    const before = f.tier;
    const got = f.feed('nearMiss', 150);
    assert.equal(got, 150 * before, 'pays points times the tier at x' + before);
    // The meter as the unchanged rule gives it.
    meter += FILL.nearMiss / (1 + TIER_COST * (tier - 1));
    while (meter >= 1 && tier < TIER_MAX) { const over = (meter - 1) * (1 + TIER_COST * (tier - 1)); tier++; meter = Math.min(1, CARRY + over / (1 + TIER_COST * (tier - 1))); }
    assert.equal(f.tier, tier);
    assert.ok(Math.abs(f.meter - Math.min(1, meter)) < 1e-9);
    if (f.tier < TIER_MAX) assert.equal(f.wave, 0, 'no wave at x' + f.tier);
  }
  assert.equal(log.filter((e) => e[0] === 'wave').length, 1, 'the wave starts once, at x5');
  // The pinned walk of test/flow.test.js: four near misses reach x2, the next pays 300.
  const g = createFlow();
  for (let i = 0; i < 4; i++) g.feed('nearMiss', 150);
  assert.equal(g.tier, 2);
  assert.equal(g.feed('nearMiss', 150), 300);
  assert.equal(g.wave, 0);
});

test('Heat Wave: starts at x5, pays double, holds the meter, lasts exactly 600 fixed steps', () => {
  const log = [];
  const f = createFlow((...a) => log.push(a));
  toFive(f);
  assert.equal(f.tier, TIER_MAX);
  assert.equal(f.wave, WAVE_S);
  assert.equal(f.waves, 1);
  assert.deepEqual(log.filter((e) => e[0] === 'wave'), [['wave', true]]);
  const run0 = f.run;
  assert.equal(f.feed('nearMiss', 150), 150 * TIER_MAX * WAVE_PAY, 'double pay');
  assert.equal(f.run, run0 + 150 * 5 * 2);
  const m = f.meter;
  for (let i = 0; i < 599; i++) f.step(DT, moving);
  assert.ok(f.wave > 0, 'on after 599 steps');
  assert.equal(f.meter, m, 'no drain in a wave');
  assert.equal(f.tier, TIER_MAX);
  f.step(DT, moving);
  assert.equal(f.wave, 0, 'off at step 600');
  assert.deepEqual(log.filter((e) => e[0] === 'wave'), [['wave', true], ['wave', false]]);
  assert.equal(f.feed('nearMiss', 150), 150 * TIER_MAX, 'x5 pays single again');
  // Staying at x5 does not start another wave; dropping to x4 and back does.
  for (let i = 0; i < 1200; i++) f.step(DT, moving);
  assert.ok(f.tier < TIER_MAX);
  assert.equal(f.wave, 0);
  toFive(f);
  assert.equal(f.waves, 2);
  assert.equal(f.wave, WAVE_S);
});

test('Heat Wave: a hard crash, a bank or a wipe ends it early; caps hold', () => {
  for (const end of ['crash', 'bank', 'wipe']) {
    const log = [];
    const f = createFlow((...a) => log.push(a));
    toFive(f);
    for (let i = 0; i < 60; i++) f.step(DT, moving);
    assert.ok(f.wave > 0);
    if (end === 'crash') f.crash();
    else if (end === 'bank') f.bank('stop');
    else f.wipe();
    assert.equal(f.wave, 0, end);
    assert.deepEqual(log.filter((e) => e[0] === 'wave').map((e) => e[1]), [true, false], end);
  }
  const g = createFlow();
  toFive(g);
  for (let i = 0; i < 400; i++) g.feed('takedown', 1e9);
  assert.ok(g.run <= MAX_RUN);
  // Deterministic: the same feeds and steps give the same run.
  const a = createFlow(), b = createFlow();
  for (const h of [a, b]) {
    for (let i = 0; i < 1500; i++) {
      if (i % 7 === 0) h.feed('oncoming', 225);
      if (i % 503 === 0) h.crash();
      h.step(DT, moving);
    }
  }
  assert.deepEqual([a.run, a.tier, a.meter, a.wave, a.waves], [b.run, b.tier, b.meter, b.wave, b.waves]);
});

test('Heat Wave in the game: BOOST stays full, the edge glow holds, the music event fires on and off', () => {
  const events = createEvents();
  const heard = [];
  events.on('heatWave', (on) => heard.push(on));
  const pops = [];
  const toasts = [];
  const v = { kind: 'car', spec: { id: 'sports' }, x: 0, z: 0, speed: 15, heading: 0, boostMeter: 0.2, boostLock: true };
  const game = {
    events, progress: defaultProgress(), city: null, vehicles: [v],
    player: { vehicle: v, x: 0, z: 0 },
    hud: { toast: (t) => toasts.push(t), flowPop: (k, t) => pops.push([k, t]) },
  };
  const fs = createFlowSystem(game);
  let n = 0;
  while (fs.tier < TIER_MAX && n < 200) { fs.feed('oncoming', 225); n++; }
  assert.deepEqual(heard, [true]);
  assert.ok(pops.some((p) => p[0] === 'wave' && p[1] === 1));
  assert.ok(toasts.some((t) => /^HEAT WAVE/.test(t)));
  assert.equal(fs.waves, 1);
  fs.fixedUpdate(DT);
  assert.equal(v.boostMeter, 1);
  assert.equal(v.boostLock, false);
  v.boostMeter = 0.4; // boosting drains it; the wave fills it again each step
  fs.fixedUpdate(DT);
  assert.equal(v.boostMeter, 1);
  for (let i = 0; i < 600; i++) fs.fixedUpdate(DT);
  assert.equal(fs.wave, 0);
  assert.deepEqual(heard, [true, false]);
  assert.ok(pops.some((p) => p[0] === 'wave' && p[1] === 0));
  v.boostMeter = 0.4;
  fs.fixedUpdate(DT);
  assert.equal(v.boostMeter, 0.4, 'no refill after the wave');
});
