// The two-step lock (core/loop.js LOCK_RUN, the owner's 0.58.32 Low tier report):
// a 60 Hz phone whose one-step frame fits the refresh but whose two-step frame
// does not must not stay at 30 pictures a second after one late frame.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLoop, STEP, LOCK_WAIT_MAX } from '../src/core/loop.js';

// A phone on a 60 Hz screen: a frame's work is base + perStep x steps (ms),
// and its picture shows at the first refresh after the work ends; the next
// frame starts there. hitchAt: frame indexes whose work is longer by hitchMs.
function phone({ frames, base, perStep, hitchAt = [], hitchMs = 10, lockBreak = true, pace = 1 / 60, jitter = 0, startMs = 1000 }) {
  const VS = 1000 / 60;
  let cb = null, steps = 0, last = 0;
  globalThis.requestAnimationFrame = (f) => { cb = f; return 1; };
  globalThis.cancelAnimationFrame = () => { cb = null; };
  const realNow = globalThis.performance.now;
  let nowMs = startMs;
  globalThis.performance.now = () => nowMs;
  const per = [];
  const loop = createLoop({
    fixedUpdate: () => { steps++; },
    render: () => { per.push(steps - last); last = steps; },
    getPace: () => pace,
    stepBudget: 0,
    lockBreak,
  });
  loop.start();
  const ms = [];
  let prevSteps = 1;
  for (let i = 0; i < frames; i++) {
    const work = base + perStep * prevSteps + (hitchAt.includes(i) ? hitchMs : 0);
    // The refresh's time as the browser stamps it: off by up to `jitter` ms.
    const next = Math.ceil((nowMs + work) / VS - 0.05) * VS + jitter * Math.sin(i * 2.3);
    ms.push(next - nowMs);
    nowMs = next;
    const f = cb;
    cb = null;
    f(nowMs);
    prevSteps = per[per.length - 1] || 1;
  }
  loop.stop();
  globalThis.performance.now = realNow;
  return { ms, per, steps, lock: loop.lock, seconds: ms.reduce((a, b) => a + b, 0) / 1000 };
}

const slow = (r, from = 0) => r.ms.slice(from).filter((m) => m > 20).length;

test('lock: one late frame no longer leaves a 60 Hz phone at 30 pictures a second', () => {
  // One step plus the draw: 13 ms (fits 16.7); two steps: 20 ms (does not).
  const opts = { frames: 600, base: 6, perStep: 7, hitchAt: [100, 300] };
  const before = phone({ ...opts, lockBreak: false });
  assert.ok(slow(before, 100) > 300, 'without the break the phone stays locked: ' + slow(before, 100));
  const after = phone(opts);
  assert.ok(slow(after, 30) <= 30, 'late frames with the break: ' + slow(after, 30));
  assert.ok(after.lock.breaks >= 2);
  // One step of time was dropped per break, nothing else: the game kept the clock.
  const lost = after.seconds - after.steps * STEP;
  assert.ok(lost < (after.lock.breaks + 1) * STEP + 1e-9, 'lost ' + lost + ' s in ' + after.lock.breaks + ' breaks');
});

test('lock: a phone that really draws 30 a second loses almost no time to the tries', () => {
  // One step plus the draw: 18 ms, so every frame is two refreshes long.
  const r = phone({ frames: 3000, base: 11, perStep: 7 });
  assert.ok(slow(r) > 2900);
  const lost = r.seconds - r.steps * STEP;
  assert.ok(r.lock.breaks <= 3000 / LOCK_WAIT_MAX + 6, 'tries: ' + r.lock.breaks);
  assert.ok(lost / r.seconds < 0.005, 'game time lost: ' + (100 * lost / r.seconds).toFixed(2) + '%');
});

test('lock: a 30 a second pace keeps its two steps', () => {
  const r = phone({ frames: 300, base: 6, perStep: 2, pace: 1 / 30, hitchAt: [10] });
  assert.equal(r.lock.breaks, 0);
});

test('lock: a phone with room for two steps never tries', () => {
  const r = phone({ frames: 600, base: 4, perStep: 4, hitchAt: [100] });
  assert.equal(r.lock.breaks, 0);
  assert.ok(slow(r) <= 2);
});

test('lock: a steady 30 a second without a pace is never tried', () => {
  const r = phone({ frames: 600, base: 20, perStep: 2, pace: 0 });
  assert.equal(r.lock.breaks, 0);
});

test('lock: refresh times that wander a little still give one step a frame', () => {
  // The remainder starts at a step's edge (the worst case) and the stamps wander by 0.25 ms.
  for (const startMs of [1000, 1000 + 1000 / 60 - 0.01, 1000.01]) {
    const r = phone({ frames: 600, base: 4, perStep: 4, jitter: 0.25, startMs });
    const odd = r.per.slice(2).filter((n) => n !== 1).length;
    assert.equal(odd, 0, 'frames without exactly one step: ' + odd + ' (start ' + startMs + ')');
  }
});
