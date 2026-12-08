import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STEP, KINDS, RETRY_TIME, EV_NONE, EV_STAGE, EV_DONE, EV_MISS, EV_RETRY, EV_NUDGE,
  checkMission, createMissionRun, stepMission, retryNow, skipMission, objectiveText,
} from '../src/core/mission.js';

const mk = (stages, extra = {}) => ({ id: 't', stages, ...extra });
const W = () => ({ x: 0, z: 0, speed: 0, mode: 'car', inCraft: true, heat: 0, cargo: true, damage: 0, tx: 0, tz: 0, tAlive: 1, wrecked: 0, shots: 0, pursuerDist: 0 });
// Steps until an event other than none (or `max` steps); returns [event, steps].
function until(run, w, want, max = 6000) {
  for (let i = 1; i <= max; i++) {
    const e = stepMission(run, STEP, w);
    if (e === want) return i;
    if (e !== EV_NONE && e !== EV_NUDGE && want === undefined) return i;
  }
  return -1;
}
const one = (stage, extra) => mk([{ text: 'Do it', ...stage }], extra);

test('checkMission: text length, dashes, kinds', () => {
  assert.equal(checkMission(one({ kind: 'wait', wait: 1 })), '');
  assert.match(checkMission(one({ kind: 'wait', wait: 1, text: 'x'.repeat(31) })), /over 30/);
  assert.match(checkMission(one({ kind: 'wait', wait: 1, text: 'Go \u2014 now' })), /dash/);
  assert.match(checkMission(one({ kind: 'warp' })), /unknown/);
  assert.match(checkMission(one({ kind: 'goto' })), /place/);
  assert.equal(KINDS.length, 9);
});

test('goto: reaches the ring, needs a stop and a mode when asked, times out', () => {
  const run = createMissionRun(one({ kind: 'goto', x: 100, z: 0, r: 10, stop: true, mode: 'car', limit: 5 }));
  const w = W();
  w.x = 100; w.speed = 10;
  assert.equal(stepMission(run, STEP, w), EV_NONE, 'moving through a stop ring does not count');
  w.speed = 0; w.mode = 'foot';
  assert.equal(stepMission(run, STEP, w), EV_NONE, 'wrong mode');
  w.mode = 'car';
  assert.equal(stepMission(run, STEP, w), EV_DONE);
  assert.equal(run.phase, 'done');
  const slow = createMissionRun(one({ kind: 'goto', x: 100, z: 0, r: 10, limit: 5 }));
  const n = until(slow, W(), EV_MISS);
  assert.ok(Math.abs(n * STEP - 5) < 0.05, 'the clock is the limit: ' + n);
  assert.equal(slow.msg, 'Out of time');
});

test('deliver: cargo and damage are kept, arrival passes', () => {
  const def = one({ kind: 'deliver', x: 0, z: 0, r: 5, maxDamage: 0.5, limit: 30 });
  let run = createMissionRun(def), w = W();
  w.cargo = false;
  assert.equal(stepMission(run, STEP, w), EV_MISS);
  assert.equal(run.msg, 'Cargo lost');
  run = createMissionRun(def); w = W(); w.damage = 0.6;
  assert.equal(stepMission(run, STEP, w), EV_MISS);
  assert.equal(run.msg, 'Too damaged');
  run = createMissionRun(def); w = W(); w.damage = 0.4;
  assert.equal(stepMission(run, STEP, w), EV_DONE);
});

test('chase catch: an unbroken hold inside the distance; losing the target for 8 s misses', () => {
  const def = one({ kind: 'chase', mode: 'catch', dist: 10, hold: 1, lose: 60, limit: 60 });
  let run = createMissionRun(def), w = W();
  w.tx = 5;
  let n = until(run, w, EV_DONE);
  assert.ok(Math.abs(n * STEP - 1) < 0.05, 'held one second: ' + n);
  run = createMissionRun(def); w = W(); w.tx = 100;
  n = until(run, w, EV_MISS);
  assert.ok(Math.abs(n * STEP - 8) < 0.05, 'lost after 8 s: ' + n);
  assert.equal(run.msg, 'Target got away');
  // a flicker out of range restarts the hold
  run = createMissionRun(def); w = W(); w.tx = 5;
  for (let i = 0; i < 50; i++) stepMission(run, STEP, w);
  w.tx = 30; stepMission(run, STEP, w); w.tx = 5;
  assert.equal(until(run, w, EV_DONE), 60);
});

test('chase wreck and beside; a tail that stays too close misses', () => {
  let run = createMissionRun(one({ kind: 'chase', mode: 'wreck' })), w = W();
  assert.equal(stepMission(run, STEP, w), EV_NONE);
  w.tAlive = 0;
  assert.equal(stepMission(run, STEP, w), EV_DONE);
  const beside = one({ kind: 'chase', mode: 'beside', dist: 70, near: 25, hold: 2, lose: 100 });
  run = createMissionRun(beside); w = W(); w.tx = 40;
  assert.ok(Math.abs(until(run, w, EV_DONE) * STEP - 2) < 0.05);
  run = createMissionRun(beside); w = W(); w.tx = 10;
  assert.ok(Math.abs(until(run, w, EV_MISS) * STEP - 4) < 0.05);
  assert.equal(run.msg, 'Too close');
  run = createMissionRun(beside); w = W(); w.tGone = true;
  assert.equal(stepMission(run, STEP, w), EV_MISS);
});

test('escape: heat gone for a hold, or a distance from pursuers; busted misses', () => {
  let run = createMissionRun(one({ kind: 'escape', hold: 3, limit: 60 })), w = W();
  w.heat = 2;
  for (let i = 0; i < 200; i++) assert.equal(stepMission(run, STEP, w), EV_NONE);
  w.heat = 0;
  assert.ok(Math.abs(until(run, w, EV_DONE) * STEP - 3) < 0.05);
  run = createMissionRun(one({ kind: 'escape', dist: 200 })); w = W();
  w.pursuerDist = 150;
  assert.equal(stepMission(run, STEP, w), EV_NONE);
  w.pursuerDist = 200;
  assert.equal(stepMission(run, STEP, w), EV_DONE);
  run = createMissionRun(one({ kind: 'escape', hold: 3 })); w = W(); w.busted = true;
  assert.equal(stepMission(run, STEP, w), EV_MISS);
  assert.equal(run.msg, 'Busted');
});

test('destroy and photograph count up to the need', () => {
  for (const [kind, key] of [['destroy', 'wrecked'], ['photograph', 'shots']]) {
    const run = createMissionRun(one({ kind, need: 3 }));
    const w = W();
    w[key] = 2;
    assert.equal(stepMission(run, STEP, w), EV_NONE);
    w[key] = 3;
    assert.equal(stepMission(run, STEP, w), EV_DONE);
  }
});

test('race: finishing passes, the rival first misses, the grid holds the countdown', () => {
  const def = one({ kind: 'race', countdown: 3 });
  let run = createMissionRun(def), w = W();
  w.finished = true;
  for (let i = 0; i < 179; i++) assert.equal(stepMission(run, STEP, w), EV_NONE, 'nothing counts on the grid');
  assert.equal(stepMission(run, STEP, w), EV_DONE);
  run = createMissionRun(def); w = W(); w.rivalDone = true;
  assert.equal(until(run, w, EV_MISS), 180);
  assert.equal(run.msg, 'Rival won');
});

test('timer holds a condition for a total; a reset stage needs it unbroken', () => {
  let run = createMissionRun(one({ kind: 'timer', hold: 2, limit: 30 })), w = W();
  w.holdOk = true;
  for (let i = 0; i < 60; i++) stepMission(run, STEP, w);
  w.holdOk = false;
  for (let i = 0; i < 100; i++) stepMission(run, STEP, w);
  w.holdOk = true;
  assert.equal(until(run, w, EV_DONE), 60, 'the total, not the streak');
  run = createMissionRun(one({ kind: 'timer', hold: 2, reset: true, limit: 30 })); w = W();
  w.holdOk = true;
  for (let i = 0; i < 100; i++) stepMission(run, STEP, w);
  w.holdOk = false; stepMission(run, STEP, w); w.holdOk = true;
  assert.equal(until(run, w, EV_DONE), 120);
});

test('wait: a time, a beat, a seeded jitter; nudge repeats the line', () => {
  let run = createMissionRun(one({ kind: 'wait', wait: 2 }));
  assert.equal(until(run, W(), EV_DONE), 120);
  run = createMissionRun(one({ kind: 'wait', wait: 50, beat: true })); const w = W();
  assert.equal(stepMission(run, STEP, w), EV_NONE);
  w.beat = true;
  assert.equal(stepMission(run, STEP, w), EV_DONE);
  const a = createMissionRun(one({ kind: 'wait', wait: 1, jitter: 4 }), { seed: 5 });
  const b = createMissionRun(one({ kind: 'wait', wait: 1, jitter: 4 }), { seed: 5 });
  const c = createMissionRun(one({ kind: 'wait', wait: 1, jitter: 4 }), { seed: 6 });
  assert.equal(a.eff.wait, b.eff.wait);
  assert.notEqual(a.eff.wait, c.eff.wait);
  const nudgy = createMissionRun(one({ kind: 'wait', wait: 100, nudge: 20 }));
  assert.equal(until(nudgy, W(), EV_NUDGE), 1200);
});

test('craft: out of the needed craft for 20 s is a miss', () => {
  const run = createMissionRun(one({ kind: 'wait', wait: 100, craft: true })), w = W();
  w.inCraft = false;
  assert.ok(Math.abs(until(run, w, EV_MISS) * STEP - 20) < 0.05);
});

test('stages advance in order and objective lines follow', () => {
  const def = mk([
    { kind: 'goto', text: 'Go to the pier', x: 0, z: 0, r: 5 },
    { kind: 'wait', text: 'Hold on', wait: 1 },
  ]);
  const run = createMissionRun(def), w = W();
  assert.equal(objectiveText(run), 'Go to the pier');
  assert.equal(stepMission(run, STEP, w), EV_STAGE);
  assert.equal(objectiveText(run), 'Hold on');
  assert.equal(until(run, w, EV_DONE), 60);
  assert.equal(objectiveText(run), 'Done');
  assert.equal(stepMission(run, STEP, w), EV_NONE);
});

test('a downed player is a miss only in hard mode', () => {
  const def = one({ kind: 'wait', wait: 5 });
  const w = W(); w.down = true;
  assert.equal(stepMission(createMissionRun(def), STEP, w), EV_NONE);
  assert.equal(stepMission(createMissionRun(def, { hard: true }), STEP, w), EV_MISS);
});

// A mission with two checkpoints: a clock stage, then a wait; one stage between.
const two = () => mk([
  { kind: 'goto', text: 'First', x: 0, z: 0, r: 5, checkpoint: true, failText: 'Cake lost' },
  { kind: 'goto', text: 'Second', x: 500, z: 0, r: 20, limit: 10, checkpoint: true, failText: 'Too slow' },
  { kind: 'destroy', text: 'Third', need: 10, limit: 10 },
], { par: { time: 100, style: 50 } });

test('instant retry: a miss, then the checkpoint again in under 2 s, state fresh', () => {
  const run = createMissionRun(two()), w = W();
  assert.equal(stepMission(run, STEP, w), EV_STAGE);
  w.x = 9999;
  const n = until(run, w, EV_MISS);
  assert.equal(run.msg, 'Too slow');
  assert.equal(objectiveText(run), 'Too slow');
  assert.equal(run.phase, 'retry');
  const m = until(run, w, EV_RETRY);
  assert.ok(m * STEP < 2 && m * STEP >= RETRY_TIME - 0.02, 'retry steps ' + m);
  assert.equal(run.stage, 1);
  assert.equal(run.phase, 'run');
  assert.equal(run.ss, 0);
  assert.ok(n > 0);
  // the host may skip the wait
  until(run, w, EV_MISS);
  assert.equal(retryNow(run), true);
  assert.equal(run.stage, 1);
  assert.equal(retryNow(run), false);
});

test('a retry returns to the checkpoint, not the start', () => {
  const run = createMissionRun(two()), w = W();
  stepMission(run, STEP, w); // to stage 1 (checkpoint)
  w.x = 500; stepMission(run, STEP, w); // to stage 2 (no checkpoint)
  assert.equal(run.stage, 2);
  const x = until(run, w, EV_MISS);
  assert.ok(x > 0);
  assert.equal(run.cp, 1);
  until(run, w, EV_RETRY);
  assert.equal(run.stage, 1);
});

test('mercy: 10 percent easier after 2 misses, again after 4; a new checkpoint resets it', () => {
  const run = createMissionRun(two()), w = W();
  stepMission(run, STEP, w);
  assert.equal(run.eff.limit, 10);
  assert.equal(run.eff.r, 20);
  const failIt = () => { w.x = 9999; until(run, w, EV_MISS); until(run, w, EV_RETRY); };
  failIt();
  assert.equal(run.misses, 1);
  assert.equal(run.tier, 0);
  assert.equal(run.eff.limit, 10);
  failIt();
  assert.equal(run.misses, 2);
  assert.equal(run.tier, 1);
  assert.ok(Math.abs(run.eff.limit - 11) < 1e-9);
  assert.ok(Math.abs(run.eff.r - 22) < 1e-9);
  assert.ok(Math.abs(run.ease - 0.9) < 1e-9);
  failIt();
  assert.equal(run.tier, 1);
  failIt();
  assert.equal(run.misses, 4);
  assert.equal(run.tier, 2);
  assert.ok(Math.abs(run.eff.limit - 12) < 1e-9);
  assert.ok(Math.abs(run.ease - 0.8) < 1e-9);
  // clearing the stage moves on; the next checkpoint starts fresh
  w.x = 500; stepMission(run, STEP, w);
  assert.equal(run.stage, 2);
  assert.equal(run.tier, 2, 'stage 2 is no checkpoint: still the same part');
  assert.equal(run.eff.need, 8, 'need 10 eased by 20 percent');
});

test('mercy on counts, hold and rival pace', () => {
  const def = mk([{ kind: 'photograph', text: 'Shots', need: 5, checkpoint: true, limit: 5 }]);
  const run = createMissionRun(def), w = W();
  for (let i = 0; i < 2; i++) { until(run, w, EV_MISS); until(run, w, EV_RETRY); }
  assert.equal(run.eff.need, 5, 'ceil(5 * 0.9) is 5');
  for (let i = 0; i < 2; i++) { until(run, w, EV_MISS); until(run, w, EV_RETRY); }
  assert.equal(run.eff.need, 4);
  assert.ok(Math.abs(run.eff.rival - 0.8) < 1e-9, 'rival pace scale');
});

test('mercy reaches the new checkpoint fresh', () => {
  const def = mk([
    { kind: 'wait', text: 'A', wait: 0.1, checkpoint: true },
    { kind: 'goto', text: 'B', x: 0, z: 0, r: 1, x2: 0, limit: 1 },
    { kind: 'wait', text: 'C', wait: 0.1, checkpoint: true },
  ]);
  const run = createMissionRun(def), w = W();
  w.x = 50;
  until(run, w, EV_STAGE); // to B
  for (let i = 0; i < 2; i++) { until(run, w, EV_MISS); until(run, w, EV_RETRY); until(run, w, EV_STAGE); }
  assert.equal(run.tier, 1);
  w.x = 0; w.cargo = true;
  stepMission(run, STEP, w); // B done, into C (a checkpoint)
  assert.equal(run.stage, 2);
  assert.equal(run.tier, 0);
  assert.equal(run.misses, 0);
  assert.equal(run.ease, 1);
});

test('skip: offered after 3 misses, jumps to the next checkpoint, bronze at most', () => {
  const def = two();
  def.stages[2].checkpoint = true;
  const run = createMissionRun(def), w = W();
  stepMission(run, STEP, w);
  assert.equal(skipMission(run), EV_NONE, 'not offered yet');
  w.x = 9999;
  for (let i = 0; i < 3; i++) {
    assert.equal(run.canSkip, false);
    until(run, w, EV_MISS); until(run, w, EV_RETRY);
  }
  assert.equal(run.canSkip, true);
  assert.equal(skipMission(run), EV_STAGE);
  assert.equal(run.stage, 2);
  assert.equal(run.skipped, true);
  assert.equal(run.canSkip, false);
  assert.equal(run.misses, 0);
  // skipping again is refused, and the last stage finishes with bronze despite par
  w.wrecked = 99; w.style = 1000;
  assert.equal(stepMission(run, STEP, w), EV_DONE);
  assert.equal(run.medal, 'bronze');
});

test('skip with no later checkpoint ends the mission with bronze', () => {
  const run = createMissionRun(one({ kind: 'goto', x: 0, z: 0, r: 1, limit: 1 })), w = W();
  w.x = 50;
  for (let i = 0; i < 3; i++) { until(run, w, EV_MISS); until(run, w, EV_RETRY); }
  assert.equal(skipMission(run), EV_DONE);
  assert.equal(run.phase, 'done');
  assert.equal(run.medal, 'bronze');
  assert.equal(skipMission(run), EV_NONE);
});

test('medals: bronze, silver for one target, gold for both; elapsed keeps the part before a checkpoint only', () => {
  const def = mk([{ kind: 'wait', text: 'W', wait: 2 }], { par: { time: 3, style: 100 } });
  let run = createMissionRun(def), w = W();
  until(run, w, EV_DONE);
  assert.equal(run.medal, 'silver');
  assert.equal(run.time, 2);
  run = createMissionRun(def); w = W(); w.style = 150;
  until(run, w, EV_DONE);
  assert.equal(run.medal, 'gold');
  run = createMissionRun(mk([{ kind: 'wait', text: 'W', wait: 5 }], { par: { time: 3, style: 100 } }));
  until(run, W(), EV_DONE);
  assert.equal(run.medal, 'bronze');
  // a failed attempt after the checkpoint does not count against the time
  const r2 = createMissionRun(mk([
    { kind: 'wait', text: 'A', wait: 1 },
    { kind: 'goto', text: 'B', x: 0, z: 0, r: 1, checkpoint: true, limit: 1 },
  ], { par: { time: 2.5 } }));
  const w2 = W(); w2.x = 50;
  until(r2, w2, EV_STAGE);
  until(r2, w2, EV_MISS); until(r2, w2, EV_RETRY);
  w2.x = 0;
  until(r2, w2, EV_DONE);
  assert.equal(r2.time, 1.02);
  assert.equal(r2.medal, 'silver');
});

test('determinism: two runs with one seed and one script leave the same trace', () => {
  const def = mk([
    { kind: 'wait', text: 'A', wait: 1, jitter: 2, checkpoint: true },
    { kind: 'chase', text: 'B', mode: 'catch', dist: 10, hold: 1, lose: 40, limit: 12 },
    { kind: 'timer', text: 'C', hold: 2, limit: 8, checkpoint: true },
  ], { par: { time: 40, style: 5 } });
  function play(seed) {
    const run = createMissionRun(def, { seed }), w = W(), trace = [];
    for (let i = 0; i < 4000; i++) {
      w.tx = 20 + 15 * Math.sin(i * 0.011); w.holdOk = (i % 90) < 60; w.style = i / 100;
      const e = stepMission(run, STEP, w);
      if (e) trace.push(i, e, run.stage, run.misses);
      if (run.phase === 'done') break;
    }
    return JSON.stringify([trace, run.time, run.medal, run.totalMisses]);
  }
  assert.equal(play(3), play(3));
  assert.notEqual(play(3), play(4), 'the seed matters (jitter)');
  assert.ok(JSON.parse(play(3))[1] > 0);
});

test('no allocation in a step', () => {
  const run = createMissionRun(mk([
    { kind: 'chase', text: 'B', mode: 'beside', dist: 70, near: 5, hold: 1e9, lose: 400 },
  ])), w = W();
  w.tx = 30;
  // Warm the step up (the optimizer's code and feedback are heap too), then
  // collect, so the measure sees only what the step itself keeps.
  for (let i = 0; i < 100000; i++) stepMission(run, STEP, w);
  if (global.gc) global.gc();
  const before = process.memoryUsage().heapUsed;
  for (let i = 0; i < 300000; i++) stepMission(run, STEP, w);
  const grew = process.memoryUsage().heapUsed - before;
  assert.ok(grew < 1.5e6, 'heap grew ' + grew + ' bytes over 300000 steps');
});
