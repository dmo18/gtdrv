import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAdaptiveRes, maxRatioFor, floorFor, wantsAntialias, sizeCapFor, pixelBudgetFor, contextLimits, watchContext, PIXEL_BUDGET } from '../src/render/adaptres.js';

const run = (c, dt, seconds) => {
  const n = Math.round(seconds / dt);
  for (let i = 0; i < n; i++) c.update(dt);
  return c.scale;
};

test('steps down when frames are slow and stops at the 1.0 floor', () => {
  const c = createAdaptiveRes({ max: 2, start: 1.5 });
  const s1 = run(c, 1 / 40, 1.5);
  assert.ok(s1 < 1.5, `dropped from 1.5 to ${s1}`);
  run(c, 1 / 20, 30);
  assert.equal(c.scale, 1);
  // A start below the floor is lifted to it.
  assert.equal(createAdaptiveRes({ max: 2, start: 0.6 }).scale, 1);
});

test('at the floor it sheds detail instead, and gives it back', () => {
  const c = createAdaptiveRes({ max: 2, start: 1 });
  run(c, 1 / 60, 3);
  assert.equal(c.shed, 0);
  // A device that cannot hold 60 at 1.0: one step, then the second.
  run(c, 1 / 40, 3.5);
  assert.equal(c.shed, 1);
  assert.equal(c.scale, 1);
  run(c, 1 / 40, 4);
  assert.equal(c.shed, 2);
  run(c, 1 / 40, 10);
  assert.equal(c.shed, 2, 'never more than two steps');
  // Frames well under budget for a long spell: detail comes back one
  // step at a time before the resolution goes up again.
  run(c, 1 / 90, 13);
  assert.equal(c.shed, 1);
  assert.equal(c.scale, 1);
  run(c, 1 / 90, 13);
  assert.equal(c.shed, 0);
  run(c, 1 / 90, 10);
  assert.ok(c.scale > 1, `resolution climbs once nothing is shed, got ${c.scale}`);
});

test('a level the device holds at the floor sheds nothing', () => {
  const c = createAdaptiveRes({ max: 1.6, start: 1 });
  run(c, 1 / 58, 60);
  assert.equal(c.shed, 0);
});

test('holds steady at a solid 60 fps once at the maximum', () => {
  const c = createAdaptiveRes({ max: 1.6, start: 1.5 });
  run(c, 1 / 60, 20);
  assert.equal(c.scale, 1.6);
  const n = c.changes;
  run(c, 1 / 60, 60);
  assert.equal(c.changes, n);
});

test('recovers quality when there is headroom', () => {
  const c = createAdaptiveRes({ max: 2, start: 1 });
  run(c, 1 / 120, 60);
  assert.equal(c.scale, 2);
});

test('does not oscillate around a level the device cannot hold', () => {
  // A fake device: holds 60 fps at or below 1.2, slow above it.
  const c = createAdaptiveRes({ max: 2, start: 1.2 });
  let changes = 0, last = c.scale;
  for (let i = 0; i < 60 * 120; i++) {
    const s = c.update(c.scale > 1.2 ? 1 / 45 : 1 / 60);
    if (s !== last) { changes++; last = s; }
  }
  assert.ok(c.scale <= 1.25 && c.scale >= 1.1, `settled near 1.2, got ${c.scale}`);
  // Two minutes of play: a handful of probes, not one every few seconds.
  assert.ok(changes <= 16, `changes ${changes}`);
  assert.ok(c.probeWait > 3, 'probe wait backed off');
});

test('ignores pauses and single spikes', () => {
  const c = createAdaptiveRes({ max: 2, start: 1.5 });
  run(c, 1 / 60, 2);
  const s = c.scale;
  c.update(5); // tab was hidden
  c.update(0.2); // one long frame (garbage collection, shader compile)
  run(c, 1 / 60, 0.1);
  assert.ok(c.scale >= s);
});

test('setMax clamps the current scale', () => {
  const c = createAdaptiveRes({ max: 2, start: 2 });
  assert.equal(c.setMax(1.2), 1.2);
  run(c, 1 / 120, 30);
  assert.equal(c.scale, 1.2);
});

test('device and quality caps', () => {
  // 0.13.7: a 3.5 ratio phone draws sharp (was 2, 1.6 and 1.2).
  assert.equal(maxRatioFor(3.5, 1.25), 2.5);
  assert.equal(maxRatioFor(3.5, 1), 2.25);
  assert.equal(maxRatioFor(3.5, 0.75), 1.5);
  assert.equal(maxRatioFor(2, 1), 2);
  assert.equal(maxRatioFor(1, 1.25), 1);
  assert.equal(maxRatioFor(0, 1), 1);
  // MSAA on every device (the ratio never drops under 1.0).
  assert.equal(wantsAntialias(1), true);
  assert.equal(wantsAntialias(1.5), true);
  assert.equal(wantsAntialias(3.5), true);
});

test('the resolution changes at most once in 5 seconds', () => {
  // A device that swings between slow and very fast every half second.
  const c = createAdaptiveRes({ max: 2, start: 1.5 });
  let last = c.scale, lastAt = -1e9, t = 0, minGap = 1e9;
  for (let i = 0; i < 60 * 120; i++) {
    const dt = Math.floor(t / 0.5) % 2 ? 1 / 25 : 1 / 120;
    t += dt;
    const s = c.update(dt);
    if (s !== last) {
      minGap = Math.min(minGap, t - lastAt);
      lastAt = t;
      last = s;
    }
  }
  assert.ok(minGap >= 5 - 1e-6, `two changes ${minGap.toFixed(2)} s apart`);
});

test('a phone that holds 60 at full resolution never leaves it', () => {
  const c = createAdaptiveRes({ max: 1.6, start: 1.6 });
  // Vsync-locked frames with a few long ones (garbage collection, tiles).
  for (let i = 0; i < 60 * 300; i++) c.update(i % 400 === 0 ? 0.05 : i % 97 === 0 ? 0.034 : 1 / 60);
  assert.equal(c.scale, 1.6);
  assert.equal(c.changes, 0);
  assert.equal(c.good, 1.6, 'full resolution is the good level');
});

test('good is the level that held; it is the start next time', () => {
  // Holds 60 at or below 1.3 only.
  const dev = (s) => (s > 1.3 ? 1 / 40 : 1 / 60);
  const c = createAdaptiveRes({ max: 2, start: 2 });
  for (let i = 0; i < 60 * 120; i++) c.update(dev(c.scale));
  assert.ok(c.good > 0 && c.good <= 1.3, `good ${c.good}`);
  assert.ok(c.good >= 1.1, `good ${c.good}`);
  // The next run starts there and has nothing to change for a while.
  const d = createAdaptiveRes({ max: 2, start: c.good, firstWait: 30 });
  for (let i = 0; i < 60 * 30; i++) d.update(dev(d.scale));
  assert.ok(d.changes <= 1, `changes ${d.changes}`);
  assert.ok(d.scale <= 1.3 + 1e-9);
});

test('dense screens get a higher floor', () => {
  assert.equal(floorFor(1), 1);
  assert.equal(floorFor(2), 1);
  // 0.13.7 render safety: the dense floor is 1.25 (was 1.5, the Low cap
  // itself, so Low could never step down on a 3.5 ratio phone).
  assert.equal(floorFor(3), 1.25);
  assert.equal(floorFor(3.5), 1.25);
  assert.equal(floorFor(0), 1);
  const c = createAdaptiveRes({ max: maxRatioFor(3.5, 1), min: floorFor(3.5), start: 2.25 });
  run(c, 1 / 20, 60);
  assert.equal(c.scale, 1.25, 'never under the floor');
  assert.ok(c.shed > 0, 'sheds detail there instead');
});

test('Low on a dense screen can adapt (floor under the Low cap)', () => {
  assert.ok(floorFor(3.5) < maxRatioFor(3.5, 0.75));
  const c = createAdaptiveRes({ max: maxRatioFor(3.5, 0.75), min: floorFor(3.5), start: 1.5 });
  run(c, 1 / 40, 20);
  assert.ok(c.scale < 1.5 && c.scale >= 1.25, `Low stepped down to ${c.scale}`);
});

// Synthetic frame timings: dt is the frame interval, work the frame's
// JavaScript before its draw is issued (graphics.js noteWork).
test('GPU-bound frames step down, even with some JavaScript in them', () => {
  // 30 fps from a GPU wait in the draw; light JavaScript (6 ms).
  const a = createAdaptiveRes({ max: 2.25, min: 1.25, start: 2.25 });
  for (let i = 0; i < 60 * 10; i++) a.update(1 / 30, 0.006);
  assert.ok(a.scale < 2.25, `stepped down to ${a.scale}`);
  assert.equal(a.cpuFrames, 0);
  // 14 ms of JavaScript (over budget * cpuAt) but a 33 ms frame: mostly a
  // GPU wait, still the pixels' fault.
  const b = createAdaptiveRes({ max: 2.25, min: 1.25, start: 2.25 });
  for (let i = 0; i < 60 * 10; i++) b.update(1 / 30, 0.014);
  assert.ok(b.scale < 2.25, `stepped down to ${b.scale}`);
  assert.equal(b.cpuFrames, 0);
  // A device GPU-bound over 1.8 settles at or under it.
  const c = createAdaptiveRes({ max: 2.25, min: 1.25, start: 2.25 });
  for (let i = 0; i < 60 * 120; i++) c.update(c.scale > 1.8 ? 1 / 40 : 1 / 60, 0.007);
  assert.ok(c.scale <= 1.8 && c.scale >= 1.6, `settled at ${c.scale}`);
});

test('JavaScript-bound frames do not lower the resolution', () => {
  // Every frame 30 fps from 28 ms of steps and updates; the GPU is idle.
  const c = createAdaptiveRes({ max: 2.25, min: 1.25, start: 2.25 });
  for (let i = 0; i < 60 * 60; i++) c.update(1 / 30, 0.028);
  assert.equal(c.scale, 2.25);
  assert.equal(c.changes, 0);
  assert.ok(c.cpuFrames > 1700);
  // Mixed: one slow step in four, 22 ms of JavaScript in a 35 ms frame.
  const d = createAdaptiveRes({ max: 2.25, min: 1.25, start: 2.25 });
  for (let i = 0; i < 60 * 120; i++) d.update(i % 4 === 0 ? 0.035 : 1 / 60, i % 4 === 0 ? 0.022 : 0.008);
  assert.equal(d.scale, 2.25);
});

test('recovery: back to the cap after a GPU-bound spell', () => {
  const c = createAdaptiveRes({ max: 2.25, min: 1.25, start: 2.25 });
  let low = 9, back = -1;
  for (let i = 0; i < 60 * 90; i++) {
    const t = i / 60;
    const gpu = t > 10 && t < 25;
    c.update(gpu ? 1 / 35 : 1 / 60, gpu ? 0.006 : 0.008);
    if (c.scale < low) low = c.scale;
    if (t > 25 && back < 0 && c.scale === 2.25) back = t - 25;
  }
  assert.ok(low < 2.0, `went down to ${low} in the spell`);
  // Slow at every level for 15 s it walks a long way down (about 1.65);
  // each step back up waits its probe, so the climb takes under a minute.
  assert.ok(back >= 0 && back < 60, `back after ${back.toFixed(1)} s`);
});

test('size cap: the drawing buffer stays within the GPU and the pixel budget', () => {
  // The phone (915x412 CSS px): 2.25 fits (1.9 million pixels).
  assert.ok(sizeCapFor(915, 412, null, pixelBudgetFor(1)) >= 2.25);
  assert.ok(sizeCapFor(915, 412, null, pixelBudgetFor(1.25)) >= 2.5);
  // A tablet (1280x800) is held to about 2.6 million pixels at Normal.
  const r = sizeCapFor(1280, 800, null, pixelBudgetFor(1));
  assert.ok(Math.round(1280 * r) * Math.round(800 * r) <= PIXEL_BUDGET.normal, `ratio ${r}`);
  assert.ok(r >= 1.5, `ratio ${r}`);
  const rh = sizeCapFor(1280, 800, null, pixelBudgetFor(1.25));
  assert.ok(rh > r && Math.round(1280 * rh) * Math.round(800 * rh) <= PIXEL_BUDGET.high);
  // GPU sizes: a 4096 renderbuffer and viewport bound a wide canvas.
  const lim = { renderbuffer: 4096, viewportW: 4096, viewportH: 4096, texture: 8192 };
  const w = sizeCapFor(3000, 400, lim, 1e9);
  assert.ok(3000 * w <= 4096, `ratio ${w}`);
  assert.ok(sizeCapFor(400, 3000, { viewportH: 2048 }, 1e9) * 3000 <= 2048);
  // Bloom copies the frame into a texture: its size bounds it too.
  assert.ok(sizeCapFor(3000, 400, { texture: 2048 }, 1e9) * 3000 <= 2048);
  // No size known: no cap; never under 0.25.
  assert.equal(sizeCapFor(0, 0, lim), Infinity);
  assert.equal(sizeCapFor(1e6, 1e6, lim), 0.25);
  // The controller follows a lower cap.
  const c = createAdaptiveRes({ max: 2.25, min: 1.25, start: 2.25 });
  assert.equal(c.setMax(Math.min(maxRatioFor(3.5, 1), r)), r);
});

test('context limits from a fake WebGL context', () => {
  const gl = {
    MAX_RENDERBUFFER_SIZE: 1, MAX_TEXTURE_SIZE: 2, MAX_VIEWPORT_DIMS: 3,
    getParameter(k) { return k === 1 ? 8192 : k === 2 ? 4096 : k === 3 ? new Int32Array([16384, 8192]) : null; },
  };
  assert.deepEqual(contextLimits(gl), { renderbuffer: 8192, viewportW: 16384, viewportH: 8192, texture: 4096 });
  // A lost context answers null: no limit known, never a zero cap.
  const lost = { getParameter: () => null };
  assert.equal(contextLimits(lost).renderbuffer, Infinity);
  assert.equal(contextLimits(null).viewportW, Infinity);
});

test('context loss: claimed with preventDefault, restore reported', () => {
  const ls = {};
  const canvas = {
    addEventListener(type, fn) { (ls[type] = ls[type] || []).push(fn); },
    removeEventListener(type, fn) { ls[type] = (ls[type] || []).filter((f) => f !== fn); },
  };
  const fire = (type) => {
    const e = { type, prevented: false, preventDefault() { this.prevented = true; } };
    for (const f of ls[type] || []) f(e);
    return e;
  };
  const seen = [];
  const st = watchContext(canvas, { onLost: () => seen.push('lost'), onRestored: () => seen.push('restored') });
  assert.equal(st.lost, false);
  const e = fire('webglcontextlost');
  assert.equal(e.prevented, true, 'the browser may give the context back');
  assert.equal(st.lost, true);
  fire('webglcontextrestored');
  assert.equal(st.lost, false);
  assert.deepEqual(seen, ['lost', 'restored']);
  assert.equal(st.losses, 1);
  assert.equal(st.restores, 1);
  st.detach();
  fire('webglcontextlost');
  assert.equal(st.losses, 1, 'detached');
  // No canvas (node, a test game): nothing to watch, nothing thrown.
  assert.equal(watchContext(null).lost, false);
});

test('frames made late by the main thread do not lower the resolution', () => {
  // A phone whose GPU holds 60 at full resolution; one frame in nine is a
  // slow step (20 ms of JavaScript) that misses a refresh.
  const c = createAdaptiveRes({ max: 2.25, min: 1.5, start: 2.25 });
  for (let i = 0; i < 60 * 180; i++) c.update(i % 9 === 0 ? 2 / 60 : 1 / 60, i % 9 === 0 ? 0.02 : 0.009);
  assert.equal(c.scale, 2.25);
  assert.equal(c.changes, 0);
  assert.ok(c.cpuFrames > 1000);
  // The same frames without the work hint: the old behavior, walked down.
  const d = createAdaptiveRes({ max: 2.25, min: 1.5, start: 2.25 });
  for (let i = 0; i < 60 * 180; i++) d.update(i % 9 === 0 ? 2 / 60 : 1 / 60);
  assert.ok(d.scale < 2.25);
  // Late frames with light work are the pixels' fault: still stepped down.
  const e = createAdaptiveRes({ max: 2.25, min: 1.5, start: 2.25 });
  run(e, 1 / 40, 8);
  for (let i = 0; i < 60 * 8; i++) e.update(1 / 40, 0.006);
  assert.ok(e.scale < 2.25);
});

test('a level lost to a busy spell comes back within half a minute', () => {
  // GPU-bound over 1.4 for 15 s (a big fire fight), then calm again.
  const c = createAdaptiveRes({ max: 2.25, min: 1.5, start: 2.25 });
  let back = -1;
  for (let i = 0; i < 60 * 120; i++) {
    const t = i / 60;
    c.update(t > 20 && t < 35 && c.scale > 1.4 ? 1 / 40 : 1 / 60, 0.008);
    if (t > 35 && back < 0 && c.scale === 2.25) back = t - 35;
  }
  assert.ok(back >= 0 && back < 30, `back after ${back.toFixed(1)} s`);
});

// 0.33.3: a 60 Hz screen never shows a frame under the budget, so a level
// one step over what the GPU holds was probed every 10 to 20 s forever (a
// resize hitch and 5 s of 30 fps frames each time). A level whose probe
// failed is held back, longer each time it fails again.
function vsyncRun(res, costAt, seconds) {
  let t = 0, last = res.scale, changes = 0;
  while (t < seconds) {
    const dt = Math.ceil(costAt(res.scale) / 16.667) * 16.667 / 1000;
    t += dt;
    res.update(dt, 0.004);
    if (res.scale !== last) { changes++; last = res.scale; }
  }
  return changes;
}
test('adaptive res: a probe that fails at 60 Hz is not repeated every few seconds', () => {
  const cost = (s) => 16.4 * (s / 2.2) ** 2; // 2.2 holds 60 fps, 2.25 does not
  const res = createAdaptiveRes({ max: 2.25, min: 1, start: 2.2 });
  const changes = vsyncRun(res, cost, 300);
  assert.ok(changes <= 9, `resolution changes in 5 minutes: ${changes} (27 before 0.33.3)`);
  assert.ok(res.scale >= 2.1, `held near the level that holds: ${res.scale}`);
});
test('adaptive res: a held-back level is tried again later, and a new cap clears it', () => {
  const heavy = (s) => 16.4 * (s / 2.2) ** 2;
  const res = createAdaptiveRes({ max: 2.25, min: 1, start: 2.2 });
  vsyncRun(res, heavy, 12); // probe to 2.25 failed
  assert.equal(res.ceiling, 2.25);
  // The scene gets light: after the hold the top level comes back.
  vsyncRun(res, () => 10, 70);
  assert.equal(res.scale, 2.25);
  const res2 = createAdaptiveRes({ max: 2.25, min: 1, start: 2.2 });
  vsyncRun(res2, heavy, 12);
  res2.setMax(2.25);
  assert.equal(res2.ceiling, Infinity);
});

// 0.54.3: the owner's High tier report, 15 fps for 20 s with most of each
// frame the main thread's (three 13 ms steps and 25 ms of draw calls), so
// the resolution never moved and nothing was shed.
test('a main thread stuck far behind sheds one step of detail, and gets it back after a calm spell', () => {
  const c = createAdaptiveRes({ max: 2.25, min: 1.25, start: 1.85 });
  for (let i = 0; i < 15 * 2; i++) c.update(0.065, 0.04);
  assert.equal(c.shed, 0, 'two seconds is not yet a spell');
  for (let i = 0; i < 15 * 2; i++) c.update(0.065, 0.04);
  assert.equal(c.shed, 1);
  assert.equal(c.cpuShed, 1);
  assert.equal(c.scale, 1.85, 'the resolution is not the cause, it stays');
  for (let i = 0; i < 15 * 20; i++) c.update(0.065, 0.04);
  assert.equal(c.shed, 1, 'one step only');
  // Calm (60 fps): back after cpuCalm seconds.
  let t = 0;
  while (c.cpuShed && t < 120) { c.update(1 / 60, 0.008); t += 1 / 60; }
  assert.equal(c.shed, 0);
  assert.ok(t > 25 && t < 35, `back after ${t.toFixed(1)} s`);
  // Slow again at once: shed again, and the next wait is twice as long.
  for (let i = 0; i < 15 * 5; i++) c.update(0.065, 0.04);
  assert.equal(c.cpuShed, 1);
  t = 0;
  while (c.cpuShed && t < 200) { c.update(1 / 60, 0.008); t += 1 / 60; }
  assert.ok(t > 55 && t < 65, `second wait ${t.toFixed(1)} s`);
  assert.equal(c.cpuShedCount, 2);
});

test('30 fps from JavaScript sheds nothing (the CPU shed is for far behind only)', () => {
  const c = createAdaptiveRes({ max: 2.25, min: 1.25, start: 2.25 });
  for (let i = 0; i < 30 * 60; i++) c.update(1 / 30, 0.028);
  assert.equal(c.shed, 0);
  assert.equal(c.cpuShedCount, 0);
});

// Owner phone report 0.58.32: 67 to 125 ms freezes 1 to 2 s after an
// automatic change, little JavaScript: the GPU remaking the drawing buffer.
test('a GPU hitch after a resize is not load, and the device turns resize-shy', () => {
  const c = createAdaptiveRes({ max: 2, start: 1.5 });
  run(c, 1 / 60, 5.5); // calm at 1.5: a probe up comes after upWait
  const probed = run(c, 1 / 60, 0.5);
  assert.ok(probed > 1.5, `probed up to ${probed}`);
  assert.equal(c.shy, false);
  assert.equal(run(c, 1 / 60, 1.2), probed);
  c.update(0.11, 0.004); // the hitch: 110 ms, 4 ms of it JavaScript
  assert.equal(c.hitches, 1);
  assert.equal(c.shy, true);
  assert.equal(c.scale, probed, 'the hitch alone does not step down');
  assert.ok(c.probeWait >= 40, `next probe waits ${c.probeWait} s`);
  // Smooth play after it: no change for a long while (no hitch-step cycle).
  const changes = c.changes;
  run(c, 1 / 60, 30);
  assert.equal(c.changes, changes);
});

test('a slow phone is not resize-shy: its every frame is slow, not a hitch', () => {
  const c = createAdaptiveRes({ max: 2, start: 2 });
  run(c, 1 / 15, 20);
  assert.equal(c.shy, false);
  assert.equal(c.hitches, 0);
  assert.ok(c.scale < 1.5, `stepped down to ${c.scale}`);
  // A main-thread frame (a tile build) is never a resize hitch either.
  const d = createAdaptiveRes({ max: 2, start: 1.5 });
  run(d, 1 / 60, 13);
  d.update(0.1, 0.09);
  assert.equal(d.hitches, 0);
});

test('holdUp keeps steps up for later; steps down still happen', () => {
  const c = createAdaptiveRes({ max: 2, start: 1.5 });
  c.holdUp(true);
  assert.equal(run(c, 1 / 60, 40), 1.5, 'no probe up while held');
  c.holdUp(false);
  assert.ok(run(c, 1 / 60, 10) > 1.5, 'probes once let go');
  const d = createAdaptiveRes({ max: 2, start: 1.5 });
  d.holdUp(true);
  assert.ok(run(d, 1 / 40, 2) < 1.5, 'a slow spell still steps down');
});

// 0.58.85: the owner's High tier report. 42 fps with about 15 ms of
// JavaScript a frame (8 ms of steps, 7 ms of draw calls): the ratio went
// from 2.25 to 1.45 in three minutes for the same frame rate, and no
// detail was shed.
test('steps down that buy nothing on a loaded main thread are undone and a step of detail goes instead', () => {
  const c = createAdaptiveRes({ max: 2.25, min: 1.25, start: 2.25 });
  const frames = [1 / 60, 0.025, 0.025, 1 / 30, 0.025]; // about 42 fps whatever the ratio
  let t = 0, i = 0, lowest = 2.25;
  while (c.noGain === 0 && t < 120) {
    const dt = frames[i++ % frames.length];
    c.update(dt, 0.0077, 0.007);
    if (c.scale < lowest) lowest = c.scale;
    t += dt;
  }
  assert.equal(c.noGain, 1, 'the verdict comes');
  assert.ok(t < 40, `after ${t.toFixed(1)} s`);
  // (Half the pixels off before the verdict, 0.58.92: see the warm phone below.)
  assert.ok(lowest <= 1.7 && lowest >= 1.6, `the ratio went no lower than ${lowest}`);
  assert.equal(c.scale, 2.25, 'back where the run began');
  assert.equal(c.shed, 1);
  assert.equal(c.cpuShed, 1);
  assert.equal(c.good, 0, 'no worse level is remembered as good');
  // Close to 60 on the lower tier (57 fps, inside the budget's margin):
  // nothing else moves.
  const changes = c.changes;
  for (let k = 0; k < 57 * 100; k++) c.update(1 / 57, 0.006, 0.005);
  assert.equal(c.scale, 2.25);
  assert.equal(c.shed, 1);
  assert.equal(c.changes, changes);
});

test('still short of the budget after the first step of detail: the second goes, the ratio stays, and it is kept', () => {
  const c = createAdaptiveRes({ max: 2.25, min: 1.25, start: 2.25 });
  const slow = [1 / 60, 0.025, 0.025, 1 / 30, 0.025];
  let t = 0, i = 0;
  while (c.noGain === 0 && t < 120) { const dt = slow[i++ % slow.length]; c.update(dt, 0.0077, 0.007); t += dt; }
  assert.equal(c.shed, 1);
  // 46 fps on the Normal tier, 13 ms of JavaScript a frame.
  let t2 = 0;
  while (c.shed < 2 && t2 < 60) { c.update(1 / 46, 0.007, 0.006); t2 += 1 / 46; }
  assert.equal(c.shed, 2);
  assert.ok(t2 > 9 && t2 < 16, `after ${t2.toFixed(1)} s`);
  assert.equal(c.scale, 2.25, 'the ratio is not what goes');
  assert.equal(c.cpuShed, 2);
  // Smooth now: kept for the session (no swinging back into the choppy tier).
  for (let k = 0; k < 60 * 600; k++) c.update(1 / 60, 0.005, 0.004);
  assert.equal(c.shed, 2);
  assert.equal(c.scale, 2.25);
});

test('after such a verdict the detail comes back once, after a long calm spell, and then stays shed', () => {
  const c = createAdaptiveRes({ max: 2.25, min: 1.25, start: 2.25 });
  const slow = [1 / 60, 0.025, 0.025, 1 / 30, 0.025];
  const until = (stop, frame, work, draw, limit) => { let t = 0, i = 0; while (!stop() && t < limit) { const dt = frame[i++ % frame.length]; c.update(dt, work, draw); t += dt; } return t; };
  until(() => c.noGain === 1, slow, 0.0077, 0.007, 120);
  // Smooth on the lower tier: the step is given back no sooner than the hold.
  const t = until(() => c.cpuShed === 0, [1 / 60], 0.006, 0.005, 400);
  assert.ok(t > 115 && t < 130, `given back after ${t.toFixed(1)} s`);
  assert.equal(c.shed, 0);
  // It cannot hold it again: the second verdict keeps the step for the session.
  const t2 = until(() => c.noGain === 2, slow, 0.0077, 0.007, 120);
  assert.ok(t2 < 60, `second verdict after ${t2.toFixed(1)} s`);
  assert.equal(c.shed, 1);
  assert.equal(c.scale, 2.25);
  until(() => c.cpuShed === 0, [1 / 60], 0.006, 0.005, 1200);
  assert.equal(c.cpuShed, 1, 'kept');
});

// 0.58.92: the owner's report. Warm, the phone held 27 to 44 fps at 2.25
// on High, Normal and Low alike and 60 only from 1.75 down; about 4.4 ms of
// JavaScript a step and 6 ms of draw calls. A frame lands on the screen's
// 60 Hz beat, so 0.3 off the ratio bought nothing yet, and a late frame's
// second step made it read as half JavaScript: the verdict undid the steps,
// shed detail and held the ratio for minutes.
test('a warm phone that the pixels hold back gets to its ratio in half a minute, with its detail kept', () => {
  const c = createAdaptiveRes({ max: 2.25, min: 1.25, start: 2.25 });
  const V = 1 / 60;
  let t = 0, prev = V, at60 = -1, slow = 0, n = 0;
  // (at60: when it first holds a second of 60; slow of n: late frames after that, the probes up.)
  let run = 0;
  while (t < 120) {
    const steps = Math.max(1, Math.min(3, Math.round(prev / V)));
    const work = steps * 0.0044 + 0.002, draw = 0.006;
    const gpu = 0.026 * (c.scale / 2.25) ** 2;
    const dt = Math.max(1, Math.ceil(Math.max(work + draw, gpu) / V - 0.03)) * V;
    c.update(dt, work, draw, steps);
    run = dt > V * 1.2 ? 0 : run + dt;
    if (at60 < 0 && run >= 1) at60 = t;
    if (at60 >= 0) { n++; if (dt > V * 1.2) slow++; }
    t += dt;
    prev = dt;
  }
  assert.equal(c.noGain, 0, 'no verdict against the pixels');
  assert.equal(c.shed, 0, 'no detail shed');
  assert.ok(c.scale <= 1.75 && c.scale >= 1.55, `settled at ${c.scale}`);
  assert.ok(at60 >= 0 && at60 < 30, `smooth from ${at60.toFixed(1)} s`);
  assert.ok(slow < n * 0.05, `${slow} of ${n} frames late after that (probes up)`);
});

test('once all the detail is gone and frames are still slow, the hold on the ratio ends', () => {
  const c = createAdaptiveRes({ max: 2.25, min: 1.25, start: 2.25 });
  const slow = [1 / 60, 0.025, 0.025, 1 / 30, 0.025];
  let t = 0, i = 0;
  // A loaded main thread: the verdict, then the second step of detail.
  while (c.shed < 2 && t < 200) { const dt = slow[i++ % slow.length]; c.update(dt, 0.0077, 0.007); t += dt; }
  assert.equal(c.shed, 2);
  assert.equal(c.scale, 2.25);
  // Still as slow on the lowest tier: the ratio moves again within seconds, not after the two minute hold.
  let t2 = 0;
  while (c.scale === 2.25 && t2 < 100) { const dt = slow[i++ % slow.length]; c.update(dt, 0.0077, 0.007); t2 += dt; }
  assert.ok(c.scale < 2.25, 'the ratio steps down');
  assert.ok(t2 < 20, `after ${t2.toFixed(1)} s`);
});

test('a phone whose pixels are the cause still steps down: light JavaScript is no verdict', () => {
  // Locked at 40 fps by the GPU, 5 ms of JavaScript a frame; a lower ratio
  // does not help until it is well down (a vsync step), so the frame time
  // stays put for the first steps exactly as in the case above.
  const c = createAdaptiveRes({ max: 2.25, min: 1.25, start: 2.25 });
  let t = 0;
  while (t < 120) { const dt = c.scale > 1.5 ? 0.025 : 1 / 60; c.update(dt, 0.003, 0.002); t += dt; }
  assert.equal(c.noGain, 0);
  assert.equal(c.shed, 0);
  assert.ok(c.scale <= 1.5, `reached ${c.scale}`);
});

test('steps down that help are never undone', () => {
  // Frame time follows the pixels: 23 ms at 2.25, on budget from 1.85 down.
  const c = createAdaptiveRes({ max: 2.25, min: 1.25, start: 2.25 });
  let t = 0;
  while (t < 120) { const dt = Math.max(1 / 60, 0.023 * (c.scale / 2.25) ** 2); c.update(dt, 0.0077, 0.007); t += dt; }
  assert.equal(c.noGain, 0);
  assert.equal(c.shed, 0);
  assert.ok(c.scale < 2.25 && c.scale >= 1.7, `settled at ${c.scale}`);
});

test('a crawling device (4 pictures a second) sheds everything at once, not a step every few seconds', () => {
  const res = createAdaptiveRes({ max: 2.5, start: 2.5, min: 1 });
  let frames = 0;
  while (res.shed < 2 && frames < 400) { res.update(0.25, 0.03, 0.1); frames++; }
  assert.equal(res.shed, 2, 'both steps of detail');
  assert.equal(res.scale, 1, 'the ratio at its floor');
  assert.equal(res.crawls, 1);
  assert.ok(frames <= 6, `within 6 frames of crawling (${frames})`);
  // It stays there while it crawls or merely runs slow.
  for (let i = 0; i < 200; i++) res.update(0.05, 0.03, 0.01);
  assert.equal(res.shed, 2);
  assert.equal(res.crawls, 1);
});

test('a few long frames in a row (a tile, a collection) are not a crawl', () => {
  const res = createAdaptiveRes({ max: 2, start: 2, min: 1 });
  for (let k = 0; k < 20; k++) {
    for (let i = 0; i < 5; i++) res.update(0.22, 0.2, 0.01);
    for (let i = 0; i < 120; i++) res.update(1 / 60, 0.006, 0.004);
  }
  assert.equal(res.crawls, 0);
});

test('after a crawl the detail comes back once the device is calm (a start that stalled, not a weak phone)', () => {
  const res = createAdaptiveRes({ max: 2, start: 2, min: 1 });
  for (let i = 0; i < 8; i++) res.update(0.25, 0.03, 0.1);
  assert.equal(res.shed, 2);
  for (let i = 0; i < 60 * 600 && res.shed > 0; i++) res.update(1 / 60, 0.004, 0.003);
  assert.equal(res.shed, 0, 'both steps given back');
  assert.ok(res.scale > 1, `the ratio climbs again (${res.scale})`);
});

// 0.58.105: the owner's report. The ratio was at its floor 47 s in; a heavy
// plaza (frames the main thread made late: 36 ms of work in a 50 ms frame)
// then took detail to Normal and Low, and with 59 fps for the last 45 s
// nothing came back: Low at 1x on a phone that starts on High.
test('frames the main thread made late at a heavy spot cost neither ratio nor detail', () => {
  const c = createAdaptiveRes({ max: 2.25, min: 1.05, start: 2.25 });
  run(c, 1 / 60, 20);
  // 15 s at 20 to 30 fps, two or three steps a frame.
  for (let t = 0; t < 15;) { const dt = t % 0.2 < 0.1 ? 0.05 : 1 / 30; c.update(dt, dt * 0.7, 0.01); t += dt; }
  assert.equal(c.scale, 2.25);
  assert.equal(c.shed, 0);
});

test('detail shed at the floor comes back on a screen paced at 60, then the ratio', () => {
  const c = createAdaptiveRes({ max: 2.25, min: 1.05, start: 1.05 });
  // The pixels' fault at the floor (light JavaScript): both steps of detail go.
  let t = 0;
  while (c.shed < 2 && t < 60) { c.update(1 / 40, 0.004, 0.004); t += 1 / 40; }
  assert.equal(c.shed, 2);
  assert.equal(c.scale, 1.05);
  // Exactly 60 from here on, as a paced loop shows it: never a frame under budget.
  const at = (stop, limit) => { let s = 0; while (!stop() && s < limit) { c.update(1 / 60, 0.004, 0.004); s += 1 / 60; } return s; };
  const t1 = at(() => c.shed === 1, 100);
  assert.ok(t1 > 11 && t1 < 14, `first step back after ${t1.toFixed(1)} s`);
  const t0 = at(() => c.shed === 0, 100);
  assert.ok(t0 > 11 && t0 < 14, `second after ${t0.toFixed(1)} s more`);
  const up = at(() => c.scale > 1.05, 100);
  assert.ok(up < 30, `the ratio probes up ${up.toFixed(1)} s later`);
});

test('a step of detail that cannot be held is tried again later each time, not every 12 s', () => {
  const c = createAdaptiveRes({ max: 2.25, min: 1.05, start: 1.05 });
  // The device holds 60 only with one step shed.
  const waits = [];
  let t = 0, since = 0, last = 0;
  while (t < 400) {
    const dt = c.shed >= 1 ? 1 / 60 : 1 / 40;
    c.update(dt, 0.004, 0.004);
    t += dt;
    since += dt;
    if (c.shed !== last) { if (c.shed === 0) waits.push(Math.round(since)); if (c.shed === 1) since = 0; last = c.shed; }
  }
  assert.ok(waits.length >= 3, `tries: ${waits.join(', ')}`);
  for (let i = 1; i < waits.length; i++) assert.ok(waits[i] >= waits[i - 1] * 1.8 || waits[i] >= 190, `waits ${waits.join(', ')} s`);
  assert.ok(c.shed <= 1);
});

test('held steps up (fast driving) still get a probe after a long calm spell', () => {
  const c = createAdaptiveRes({ max: 2.25, min: 1.05, start: 1.45, firstWait: 10 });
  c.holdUp(true);
  assert.equal(run(c, 1 / 60, 40), 1.45, 'not in the first 40 s');
  assert.ok(run(c, 1 / 60, 10) > 1.45, 'one after 45 s');
});

// The loop paced to an even 40 a second on purpose (core/pacepick.js): a
// picture every 25 ms is on budget then, not a phone that cannot hold its pixels.
test('a slower pace set as the budget is not judged as slow frames', () => {
  const held = createAdaptiveRes({ max: 2.25, min: 1.05, start: 1.75, firstWait: 10 });
  held.setBudget(1 / 40);
  assert.ok(run(held, 1 / 40, 60) >= 1.75, 'no step down at 40 a second');
  assert.equal(held.shed, 0);
  const not = createAdaptiveRes({ max: 2.25, min: 1.05, start: 1.75, firstWait: 10 });
  assert.ok(run(not, 1 / 40, 60) < 1.75, 'the same frames against 60 are slow');
  held.setBudget(1 / 60);
  assert.equal(held.budget, 1 / 60);
});
