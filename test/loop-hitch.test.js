// The frame loop under long frames (core/loop.js MAX_STEPS, the 0.17.1 glitch hunt).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createLoop, STEP, MAX_STEPS } from '../src/core/loop.js';

// Runs the loop over a list of frame lengths (ms). Returns per frame: steps run and the drawn time (s).
function play(frameMs, opts = {}) {
  let cb = null, steps = 0;
  globalThis.requestAnimationFrame = (f) => { cb = f; return 1; };
  globalThis.cancelAnimationFrame = () => { cb = null; };
  const out = [];
  let last = 0;
  const loop = createLoop({
    fixedUpdate: () => { steps++; },
    render: (alpha) => { out.push({ steps: steps - last, shown: (steps - 1 + alpha) * STEP, alpha }); last = steps; },
    ...opts,
  });
  const realNow = globalThis.performance.now;
  let nowMs = 1000;
  globalThis.performance.now = () => nowMs;
  loop.start();
  for (const ms of frameMs) {
    nowMs += ms;
    const f = cb;
    cb = null;
    f(nowMs);
  }
  loop.stop();
  globalThis.performance.now = realNow;
  return { frames: out, steps };
}

test('loop: a frame never shows more than MAX_STEPS steps, the rest of a long frame is dropped', () => {
  assert.equal(MAX_STEPS, 3);
  const r = play([16.7, 16.7, 90, 16.7, 16.7, 250, 16.7]);
  for (const f of r.frames) assert.ok(f.steps <= MAX_STEPS, 'a frame ran ' + f.steps + ' steps');
  assert.equal(r.frames[2].steps, 3);
  assert.equal(r.frames[5].steps, 3);
  // The picture after a hitch moves on by under MAX_STEPS + 1 steps (3.9 ft at 40 mph, not the hitch's whole length: 14.7 ft for 250 ms).
  for (let i = 1; i < r.frames.length; i++) {
    const d = r.frames[i].shown - r.frames[i - 1].shown;
    assert.ok(d >= -1e-9, 'the drawn time went back at frame ' + i);
    assert.ok(d <= (MAX_STEPS + 1) * STEP + 1e-9, 'frame ' + i + ' moved ' + d);
  }
});

test('loop: steady 120, 60, 30 and 20 pictures a second lose no time', () => {
  for (const hz of [120, 60, 30, 20]) {
    const n = hz * 3, r = play(new Array(n).fill(1000 / hz));
    assert.ok(Math.abs(r.steps - 180) <= 1, hz + ' Hz ran ' + r.steps + ' steps in 3 s');
    for (const f of r.frames) assert.ok(f.alpha >= 0 && f.alpha < 1);
  }
  // Uneven frames under the cap (8 to 45 ms) lose none either.
  const list = [];
  let total = 0;
  for (let i = 0; i < 400; i++) { const ms = 8 + ((i * 37) % 38); list.push(ms); total += ms; }
  const r = play(list);
  assert.ok(Math.abs(r.steps - total / 1000 / STEP) < 1.01);
});

test('loop: on a 120 Hz screen the drawn time advances every frame by the frame length', () => {
  const r = play(new Array(240).fill(1000 / 120));
  let zero = 0;
  for (let i = 1; i < r.frames.length; i++) {
    const d = r.frames[i].shown - r.frames[i - 1].shown;
    assert.ok(Math.abs(d - 1 / 120) < 1e-6, 'frame ' + i + ' advanced ' + d);
    if (r.frames[i].steps === 0) zero++;
  }
  assert.ok(zero > 100, 'about every other frame has no step');
});

test('loop: a slow phone (15 pictures a second) runs slow instead of jumping, and never spirals', () => {
  const r = play(new Array(30).fill(1000 / 15));
  assert.equal(r.steps, 30 * MAX_STEPS);
  for (const f of r.frames) assert.ok(f.alpha >= 0 && f.alpha < 1, 'never drawn past the newest step');
  // An explicit cap still works for callers that want another one.
  assert.equal(play([200], { maxSteps: 5 }).steps, 5);
});

test('loop: a 1/60 pace draws every other refresh at 120 Hz, every one at 60 and 90 Hz, 72 a second at 144 Hz', () => {
  const pace = { getPace: () => 1 / 60 };
  const drawn = (hz, n) => play(new Array(n).fill(1000 / hz), pace).frames.length;
  assert.ok(Math.abs(drawn(120, 240) - 120) <= 2, 'about half of 240 refreshes at 120 Hz: ' + drawn(120, 240));
  assert.equal(drawn(60, 120), 120);
  assert.equal(drawn(90, 180), 180);
  assert.ok(Math.abs(drawn(144, 288) - 144) <= 2, '144 Hz: ' + drawn(144, 288));
  // The simulation keeps real time: 2 s of refreshes, 120 steps.
  const r = play(new Array(240).fill(1000 / 120), pace);
  assert.ok(Math.abs(r.steps - 120) <= 1, String(r.steps));
  // Each drawn frame at 120 Hz shows the world 1/60 s on.
  for (let i = 4; i < r.frames.length; i++) {
    const d = r.frames[i].shown - r.frames[i - 1].shown;
    assert.ok(Math.abs(d - 1 / 60) < 1e-3, 'frame ' + i + ' advanced ' + d);
  }
});

// 0.54.3: slow steps no longer feed a spiral (the owner's High tier report:
// 13 ms steps, three a frame, every frame).
test('loop: the steps of one frame keep to STEP_BUDGET, at least one runs', async () => {
  const { STEP_BUDGET } = await import('../src/core/loop.js');
  assert.ok(STEP_BUDGET >= 0.025 && STEP_BUDGET <= 0.035);
  let cb = null, steps = 0, t = 0;
  globalThis.requestAnimationFrame = (f) => { cb = f; return 1; };
  globalThis.cancelAnimationFrame = () => { cb = null; };
  const per = [];
  let last = 0;
  const loop = createLoop({
    fixedUpdate: () => { steps++; t += 0.013; },
    render: () => { per.push(steps - last); last = steps; },
    clock: () => t,
  });
  const realNow = globalThis.performance.now;
  globalThis.performance.now = () => t * 1000;
  loop.start();
  for (let i = 0; i < 20; i++) {
    t += 0.065;
    const f = cb;
    cb = null;
    f(t * 1000);
  }
  loop.stop();
  globalThis.performance.now = realNow;
  for (const n of per) assert.ok(n >= 1 && n <= 2, 'steps in a frame ' + n);
  // One 40 ms step still runs alone.
  steps = 0;
  const one = createLoop({ fixedUpdate: () => { steps++; t += 0.04; }, render: () => {}, clock: () => t });
  globalThis.performance.now = () => t * 1000;
  one.start();
  t += 0.1;
  const f = cb;
  f(t * 1000);
  one.stop();
  globalThis.performance.now = realNow;
  assert.equal(steps, 1);
});

// Play Lab round 2: on the Android emulator the first animation frame came
// stamped up to 49 s before performance.now() at start(); the negative dt
// went into the accumulator and the game drew 144 to 173 frames with the
// simulation clock at 0.
test('loop: a first frame stamped before start() does not starve the steps', () => {
  let cb = null;
  globalThis.requestAnimationFrame = (f) => { cb = f; return 1; };
  globalThis.cancelAnimationFrame = () => { cb = null; };
  const realNow = globalThis.performance.now;
  for (const late of [0, 100, 2000, 49475]) {
    let now = 86402, steps = 0, renders = 0, first = 0;
    globalThis.performance.now = () => now;
    const loop = createLoop({ fixedUpdate: () => steps++, render: () => renders++, getPace: () => 1 / 60 });
    loop.start();
    cb(now - late);
    for (let i = 1; i <= 3 && !steps; i++) { now += 500; cb(now); if (steps) first = i; }
    loop.stop();
    assert.equal(first, 1, `late ${late} ms: first step on frame ${first}`);
    assert.ok(renders >= 1);
    // Exactly the real time since the late frame, capped as usual: 0.25 s -> 3 steps (MAX_STEPS).
    assert.equal(steps, 3, `late ${late}: ${steps} steps`);
  }
  globalThis.performance.now = realNow;
});

// The refresh interval is read from the callbacks' own times, the shortest
// ones (a callback that came late is not a refresh). Callbacks that come
// close together (a late one, then the next on time) must not pull it under
// the real refresh: a title paced at 30 would skip refreshes that came a
// millisecond early and draw 20 a second, and loading, done in slices between
// pictures, would slow with it.
test('loop: a paced title on a jittery 60 Hz device still draws every other refresh', () => {
  let cb = null;
  globalThis.requestAnimationFrame = (f) => { cb = f; return 1; };
  globalThis.cancelAnimationFrame = () => { cb = null; };
  const realNow = globalThis.performance.now;
  let now = 1000, renders = 0, s = 12345;
  const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  globalThis.performance.now = () => now;
  const loop = createLoop({ fixedUpdate: () => {}, render: () => renders++, getPace: () => 1 / 30 });
  loop.start();
  const N = 1200;
  let t = now, debt = 0;
  for (let i = 0; i < N; i++) {
    // Refreshes 16.7 ms apart, delivered up to 3 ms early or late; one in 25
    // arrives 13 ms late, so the next follows it by under 4 ms.
    const late = debt > 0 ? 0 : rnd() < 0.04 ? 13 : (rnd() - 0.5) * 6;
    debt = late === 13 ? 1 : 0;
    t += 1000 / 60;
    now = t + late;
    cb(now);
  }
  loop.stop();
  globalThis.performance.now = realNow;
  assert.ok(renders >= N / 2 * 0.93, `${renders} pictures in ${N} refreshes`);
  assert.ok(Math.abs(loop.vsync - 1 / 60) < 0.0015, `refresh read as ${(loop.vsync * 1000).toFixed(1)} ms`);
});
