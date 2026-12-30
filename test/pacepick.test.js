import test from 'node:test';
import assert from 'node:assert/strict';
import { createPacePick, frameFor } from '../src/core/pacepick.js';

const near = (a, b) => Math.abs(a - b) < 1e-6;

test('the slower even rates a screen offers: 40 then 30 at 120 Hz, 30 at 60 Hz', () => {
  assert.ok(near(frameFor(1, 1 / 120), 3 / 120));
  assert.ok(near(frameFor(2, 1 / 120), 4 / 120));
  assert.ok(near(frameFor(1, 1 / 60), 2 / 60));
  assert.ok(near(frameFor(2, 1 / 60), 2 / 60));
  assert.ok(near(frameFor(1, 1 / 90), 2 / 90));
  assert.ok(near(frameFor(1, 1 / 144), 3 / 144));
  assert.ok(near(frameFor(1, 0), 2 / 60), 'an unknown screen is taken as 60 Hz');
  assert.equal(frameFor(0, 1 / 120), 0);
});

// A device's frames: own work `js(t)` (s) a frame; the screen shows a picture on
// the first refresh after the work is done and not before the pace allows.
function play(p, seconds, vs, js, base = 1 / 60) {
  let t = 0, late = 0, n = 0;
  while (t < seconds) {
    const w = js(t), pace = Math.max(base, p.pace);
    const dt = Math.max(Math.ceil(w / vs - 1e-9), Math.round(pace / vs)) * vs;
    if (dt > pace + vs * 0.5) late++;
    n++;
    p.update(dt, w, vs);
    t += dt;
  }
  return { late: late / n };
}

test('a fast phone stays at 60, hitches and all', () => {
  const p = createPacePick();
  let i = 0;
  play(p, 120, 1 / 120, () => (++i % 200 === 0 ? 0.04 : 0.006));
  assert.equal(p.level, 0);
  assert.equal(p.downs, 0);
});

test('frames late for the graphics chip (little own work) are not this picker\'s', () => {
  const p = createPacePick();
  for (let t = 0; t < 60; t += 1 / 30) p.update(1 / 30, 0.005, 1 / 120);
  assert.equal(p.level, 0);
});

// Owner reports 0.58.108 and 0.58.110 (a browser without its JavaScript
// optimizer): 13 to 16 ms of own work a frame with spikes to 20 and more,
// 49 to 59 pictures a second on a 120 Hz screen, uneven, at any detail.
const phone = (seed) => { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; const r = s / 2147483648; return r < 0.18 ? 0.017 + r * 0.03 : 0.013 + r * 0.004; }; };

test('the owner\'s phone pattern settles on an even 40 within seconds and stays there', () => {
  const p = createPacePick();
  const before = play(createPacePick({ downAfter: 1e9 }), 30, 1 / 120, phone(7));
  assert.ok(before.late > 0.1, `held to 60 it misses ${(before.late * 100).toFixed(0)} % of frames`);
  play(p, 6, 1 / 120, phone(7));
  assert.equal(p.level, 1);
  assert.equal(p.fps, 40);
  const after = play(p, 300, 1 / 120, phone(7));
  assert.equal(p.level, 1, 'no hunting between rates');
  assert.equal(p.downs, 1);
  assert.ok(after.late < 0.02, `at 40 it misses ${(after.late * 100).toFixed(1)} %`);
});

test('the same phone on a 60 Hz screen gets an even 30', () => {
  const p = createPacePick();
  play(p, 10, 1 / 60, phone(3));
  assert.equal(p.fps, 30);
});

test('60 comes back when the work would fit it, and a failed return waits twice as long', () => {
  const p = createPacePick();
  play(p, 10, 1 / 120, () => 0.016);
  assert.equal(p.level, 1);
  play(p, 15, 1 / 120, () => 0.007);
  assert.equal(p.level, 1, 'not before 20 s');
  play(p, 8, 1 / 120, () => 0.007);
  assert.equal(p.level, 0);
  // A light stretch that fooled it: heavy again at once.
  play(p, 10, 1 / 120, () => 0.016);
  assert.equal(p.level, 1);
  play(p, 30, 1 / 120, () => 0.007);
  assert.equal(p.level, 1, 'the second return waits 40 s');
  play(p, 15, 1 / 120, () => 0.007);
  assert.equal(p.level, 0);
});

test('work that does not fit 40 either goes to 30', () => {
  const p = createPacePick();
  play(p, 20, 1 / 120, () => 0.027);
  assert.equal(p.level, 2);
  assert.equal(p.fps, 30);
});

// 0.58.113, Android Play Lab (30 compact, slow instances): tile gaps in the
// first minute. An emulator at 4 pictures a second, and a harness that feeds
// a frame time of its own, do not hold any pace; with the slower pace taken
// as the budget all the same, detail was no longer shed there.
test('a pace is only "held" while pictures really arrive at it', () => {
  const p = createPacePick();
  play(p, 10, 1 / 120, () => 0.016);
  assert.equal(p.fps, 40);
  assert.equal(p.holding, true, 'the phone at an even 40 holds it');
  // The same level on a device (or harness) whose frames are 67 ms whatever the pace.
  const q = createPacePick();
  for (let t = 0; t < 30; t += 1 / 15) q.update(1 / 15, 0.05, 1 / 60);
  assert.ok(q.level > 0);
  assert.equal(q.holding, false, 'not held: judge against 60 as before');
  // And held again once the frames come at the pace.
  for (let t = 0; t < 10; t += 1 / 30) q.update(1 / 30, 0.02, 1 / 60);
  assert.equal(q.holding, true);
  assert.equal(createPacePick().holding, false, 'never at level 0');
});

test('a slowest pace that is still missed on many frames is not held', () => {
  // Owner report 0.58.114, second phone, 60 Hz: paced at 30, own work about
  // 27 ms, half the frames took 50 ms. The 33 ms pace must not count as on
  // time there: detail has to be shed (budget back to 1/60) until 30 holds.
  const p = createPacePick();
  let n = 0;
  for (let t = 0; t < 30; t += 0.04) { const slow = n++ % 2 === 0; p.update(slow ? 0.05 : 1 / 30, slow ? 0.034 : 0.022, 1 / 60); }
  assert.equal(p.fps, 30, 'the slowest pace a 60 Hz screen offers');
  assert.equal(p.holding, false, 'half the frames late: not held');
  // With detail shed the work fits: held again.
  for (let t = 0; t < 10; t += 1 / 30) p.update(1 / 30, 0.02, 1 / 60);
  assert.equal(p.holding, true);
});
