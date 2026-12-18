// Service calls (fine-tuning plan 3.2 to 3.4): the pure rules and the system
// on the real South Beach map with a fake game (no scene, no document).
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import {
  createCall, startCall, createCallFacts, stepCall, callLine, callPay,
  BINS, PAY, TIME_BONUS, LIMITS, OUT_LIMIT, CALL_WAIT, FIRE_HOLD_M, TOW_MIN_M, TOW_MAX_M, FIRE_MIN_M, FIRE_MAX_M,
  DISPATCH, DONE_LINE, FAIL_LINE, STAGE_LINES,
} from '../src/core/servicecalls.js';
import { createServiceCalls } from '../src/systems/servicecalls.js';
import { createVehicle } from '../src/entities/vehicle.js';
import { regionServiceSpots } from '../src/systems/service.js';

const DT = 1 / 60;
const DASH = /[–—]/;

test('call rules: tow hooks then hands in, pays with a time bonus', () => {
  const r = startCall(createCall(), 'tow'), f = createCallFacts();
  assert.equal(stepCall(r, f, DT), '');
  f.hooked = true;
  stepCall(r, f, DT);
  assert.equal(r.stage, 1, 'hooked: to the lot');
  f.hooked = false;
  stepCall(r, f, DT);
  assert.equal(r.stage, 0, 'dropped on the way: back to the car');
  f.hooked = true; stepCall(r, f, DT);
  f.hooked = false; f.handedIn = true;
  assert.equal(stepCall(r, f, DT), 'done');
  assert.equal(r.pay, callPay('tow', LIMITS.tow - r.t));
  assert.ok(r.pay >= PAY.tow && r.pay <= PAY.tow + LIMITS.tow * TIME_BONUS);
});

test('call rules: trash counts bins, then the yard; fire is out or goes up; time and leaving fail', () => {
  const r = startCall(createCall(), 'trash'), f = createCallFacts();
  f.handedIn = true;
  assert.equal(stepCall(r, f, DT), '', 'a dump before the bins does not finish it');
  f.handedIn = false;
  f.binsDone = BINS - 1; stepCall(r, f, DT);
  assert.match(callLine(r), new RegExp(`${BINS - 1}/${BINS}`));
  f.binsDone = BINS; stepCall(r, f, DT);
  assert.equal(r.stage, 1);
  f.handedIn = true;
  assert.equal(stepCall(r, f, DT), 'done');

  const fr = startCall(createCall(), 'fire'), ff = createCallFacts();
  ff.gone = true;
  assert.equal(stepCall(fr, ff, DT), 'failed');
  assert.equal(fr.result, 'boom');
  startCall(fr, 'fire'); ff.gone = false; ff.doused = true;
  assert.equal(stepCall(fr, ff, DT), 'done');

  const tr = startCall(createCall(), 'tow'), tf = createCallFacts();
  tf.inTruck = false;
  let out = '';
  for (let i = 0; i < (OUT_LIMIT + 1) / DT && !out; i++) out = stepCall(tr, tf, DT);
  assert.equal(out, 'failed');
  assert.equal(tr.result, 'left');
  startCall(tr, 'tow'); tf.inTruck = true; out = '';
  for (let i = 0; i < (LIMITS.tow + 1) / DT && !out; i++) out = stepCall(tr, tf, DT);
  assert.equal(tr.result, 'time');
});

test('call lines are short, plain and have no dashes', () => {
  const lines = [...Object.values(DISPATCH), ...Object.values(DONE_LINE), ...Object.values(FAIL_LINE), ...Object.values(STAGE_LINES).flat()];
  for (const l of lines) {
    assert.ok(l.length <= 44, l);
    assert.ok(!DASH.test(l), l);
  }
});

// ---- the system on South Beach ----
const city = regionCity('south-beach');
function fakeGame(spec) {
  const spots = regionServiceSpots(city);
  const game = {
    city, time: 0, vehicles: [], toasts: [], events: null, scene: null,
    hud: { toast(t) { game.toasts.push(t); }, setEvent() {} },
    addVehicle(v) { game.vehicles.push(v); },
    removeVehicle(v) { v.removed = true; },
    service: { stats: { bins: 0, dumps: 0, towed: 0, firesOut: 0 }, spots, findBin: (p) => ({ x: p.x + 20, z: p.z, key: 'b' }) },
    wallet: { paid: 0, pay(pts) { game.wallet.paid += pts; return pts; } },
  };
  const tow = spots.find((s) => s.kind === 'towtruck');
  const v = createVehicle(spec, tow.x, tow.z, tow.heading || 0);
  v.driver = 'player';
  game.vehicles.push(v);
  game.player = { x: v.x, z: v.z, heading: v.heading, mode: 'car', vehicle: v, wanted: 0 };
  return { game, v };
}
const run = (sys, game, n) => { for (let i = 0; i < n; i++) { game.time += DT; sys.fixedUpdate(DT); } };

test('a tow truck gets a tow call: a stalled car 180 to 450 m away, hook it, hand it in, paid', () => {
  const { game, v } = fakeGame('towtruck');
  const sys = createServiceCalls(game);
  run(sys, game, Math.ceil(CALL_WAIT / DT) + 2);
  assert.equal(sys.active, 'tow', 'dispatch gave a tow call: ' + sys.stats.why);
  const c = sys.target;
  const d = Math.hypot(c.x - v.x, c.z - v.z);
  assert.ok(d >= TOW_MIN_M && d <= TOW_MAX_M, 'distance ' + d);
  assert.equal(sys.objective.label, 'Stalled car');
  v.svc = { hook: c };
  run(sys, game, 2);
  assert.equal(sys.objective.label, 'Tow lot');
  v.svc.hook = null;
  game.service.stats.towed = 1;
  c.removed = true;
  run(sys, game, 2);
  assert.equal(sys.active, null);
  assert.deepEqual(sys.stats.done, ['tow']);
  assert.ok(game.wallet.paid >= PAY.tow);
});

test('a fire truck gets a fire call: the car burns, holds until the truck is close, doused pays', () => {
  const { game, v } = fakeGame('firetruck');
  const sys = createServiceCalls(game);
  run(sys, game, Math.ceil(CALL_WAIT / DT) + 2);
  assert.equal(sys.active, 'fire', sys.stats.why);
  const c = sys.target;
  const d = Math.hypot(c.x - v.x, c.z - v.z);
  assert.ok(d >= FIRE_MIN_M && d <= FIRE_MAX_M, 'distance ' + d);
  assert.ok(c.ignite, 'lit');
  c.burning = true; c.burnT = 5;
  run(sys, game, 1);
  assert.equal(c.burnT, 0, 'far away: the fire holds');
  v.x = c.x + FIRE_HOLD_M - 5; v.z = c.z;
  c.burnT = 5;
  run(sys, game, 1);
  assert.equal(c.burnT, 5, 'close: the clock runs');
  c.doused = true;
  run(sys, game, 1);
  assert.deepEqual(sys.stats.done, ['fire']);
});

test('a garbage truck gets a trash run: bins, then the yard; nothing while a story runs', () => {
  const { game } = fakeGame('garbage');
  const sys = createServiceCalls(game);
  game.story = { active: true };
  run(sys, game, Math.ceil(CALL_WAIT / DT) + 2);
  assert.equal(sys.active, null, 'no call during a story mission');
  game.story = null;
  run(sys, game, Math.ceil(CALL_WAIT / DT) + 2);
  assert.equal(sys.active, 'trash');
  assert.equal(sys.objective.label, 'Full bin');
  game.service.stats.bins = BINS;
  run(sys, game, 2);
  assert.equal(sys.objective.label, 'Works yard');
  game.service.stats.dumps = 1;
  run(sys, game, 2);
  assert.deepEqual(sys.stats.done, ['trash']);
});

test('a fire call is never across the water from the truck: its drive fits its clock', async () => {
  const { createRouter, createRoute } = await import('../src/core/route.js');
  const router = createRouter(city), route = createRoute();
  const spots = [[3484, -2188], [3570, -2116], [3651, -2506], [5379, -2470], [4300, -720], [4880, 300], [5300, -3600], [4100, -1500]];
  let calls = 0, worst = 0;
  for (const [x, z] of spots) {
    const { game, v } = fakeGame('firetruck');
    const e = router.nearestEdge(x, z);
    const a = city.nodes[city.edges[e.edge].a];
    v.x = game.player.x = a.x; v.z = game.player.z = a.z;
    const sys = createServiceCalls(game);
    run(sys, game, Math.ceil(CALL_WAIT / DT) + 2);
    if (sys.active !== 'fire') continue; // no curb in range here
    calls++;
    const c = sys.target;
    assert.ok(router.search(v.x, v.z, v.heading, c.x, c.z, route));
    const line = Math.hypot(c.x - v.x, c.z - v.z);
    worst = Math.max(worst, route.length / line);
    assert.ok(route.length <= 1600, `fire ${Math.round(line)} m away from ${x},${z} is a ${Math.round(route.length)} m drive`);
  }
  assert.ok(calls >= 5, calls + ' calls, worst detour ' + worst.toFixed(2));
});
