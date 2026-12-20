// Owner, phone play: "when walking, he runs, then slows, then runs." With the
// stick held steady past its sprint ring the walker ran 2 s, walked 1.25 s
// and ran again for as long as the thumb stayed down (out of breath it ran
// again as soon as stamina reached a quarter, the sprint still held); a
// thumb wobbling near the ring flipped the sprint; head on into a parked
// car's end it crawled. These hold the pace steady.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PLAYER_WALK as W, PLAYER_RUN as R } from '../src/core/realfeel.js';
import { createWalker, stepWalker } from '../src/entities/onfoot.js';
import { createCollisionWorld } from '../src/world/collision.js';
import { createRng } from '../src/core/rng.js';
import { stickSprint, STICK_SPRINT_ON, STICK_SPRINT_OFF } from '../src/core/input.js';

const DT = 1 / 60;
const emptyWorld = () => ({ collision: createCollisionWorld() });

// Run to walk to run changes of pace: down below 2.5 m/s after being over 4,
// then up over 4 again.
function surges(speeds) {
  let n = 0, fast = false, slowed = false;
  for (const v of speeds) {
    if (v > 4) { if (slowed) n++; fast = true; slowed = false; } else if (fast && v < 2.5) slowed = true;
  }
  return n;
}

// The touch stick (src/ui/touch.js applyStick, foot mode): raw magnitude
// past full drag still counts for the sprint ring.
function stick(rawMag, ang, c) {
  const mag = Math.min(rawMag, 1), live = mag >= 0.1;
  c.moveX = live ? Math.sin(ang) * mag : 0;
  c.moveY = live ? Math.cos(ang) * mag : 0;
  c.sprint = stickSprint(rawMag, c.sprint);
  return c;
}

test('pace: a stick held on the sprint ring for 60 s runs, then walks once out of breath, never runs-slows-runs', () => {
  const w = createWalker(0, 0, 0);
  const world = emptyWorld();
  const sp = [];
  for (let i = 0; i < 60 * 60; i++) {
    stepWalker(w, { moveX: 0, moveY: 1, sprint: true }, DT, world, 0.4);
    sp.push(w.speed);
  }
  assert.equal(surges(sp), 0, 'no run again after slowing while held (was 10 in 40 s)');
  // The run holds full pace until stamina runs out (20 s; 8 s until owner
  // 2026-12-09, deliberate), then the walk holds.
  for (let i = 90; i < 60 * 19.5; i++) assert.ok(Math.abs(sp[i] - R) < R * 0.02, `run step ${i} ${sp[i]}`);
  for (let i = 60 * 22; i < sp.length; i++) assert.ok(Math.abs(sp[i] - W) < W * 0.02, `walk step ${i} ${sp[i]}`);
});

test('pace: out of breath, the sprint comes back on a fresh ask once a quarter of the stamina is back', () => {
  const w = createWalker(0, 0, 0);
  const world = emptyWorld();
  const go = { moveX: 0, moveY: 1, sprint: true }, walk = { moveX: 0, moveY: 1, sprint: false };
  for (let i = 0; i < 60 * 21; i++) stepWalker(w, go, DT, world, 0);
  assert.ok(w.winded && !w.sprinting);
  // Let go early (stamina under a quarter), ask again and hold: runs once
  // stamina reaches a quarter.
  stepWalker(w, walk, DT, world, 0);
  for (let i = 0; i < 60; i++) stepWalker(w, go, DT, world, 0);
  assert.ok(w.sprinting, 'a fresh ask runs again');
  // Held on until dry again: walks on.
  for (let i = 0; i < 60 * 6; i++) stepWalker(w, go, DT, world, 0);
  assert.ok(!w.sprinting && w.winded);
  for (let i = 0; i < 60 * 6; i++) stepWalker(w, go, DT, world, 0);
  assert.ok(!w.sprinting, 'still held: no run without a fresh ask');
  assert.ok(Math.abs(w.speed - W) < W * 0.02, `walks ${w.speed}`);
});

test('pace: the stick sprint ring has a band wider than a thumb wobble', () => {
  assert.equal(STICK_SPRINT_ON, 0.85);
  assert.ok(STICK_SPRINT_ON * 0.92 - STICK_SPRINT_OFF > 0.15, 'an 8 percent wobble at the ring never turns it off');
  assert.equal(stickSprint(0.86, false), true);
  assert.equal(stickSprint(0.8, false), false);
  assert.equal(stickSprint(0.7, true), true);
  assert.equal(stickSprint(0.55, true), false);
});

test('pace: a wobbling thumb (8 percent, 5 degrees) at 60 and 20 touch events a second holds a steady pace', () => {
  for (const hz of [60, 20]) {
    const every = 60 / hz;
    for (const m0 of [0.5, 0.7, 0.8, 0.9, 1, 1.2]) {
      const rng = createRng(11);
      const w = createWalker(0, 0, 0);
      const world = emptyWorld();
      const c = { moveX: 0, moveY: 0, sprint: false };
      const sp = [];
      let first = -1;
      for (let i = 0; i < 60 * 40; i++) {
        if (i % every === 0) stick(m0 * (1 + rng.range(-0.08, 0.08)), rng.range(-0.087, 0.087), c);
        stepWalker(w, c, DT, world, 0.3);
        sp.push(w.speed);
        if (w.sprinting && first < 0) first = i;
      }
      assert.equal(surges(sp), 0, `${hz} Hz, stick ${m0}: no run-slow-run (was 10 to 15 in 40 s)`);
      if (first >= 0) {
        // While it runs (from 1.5 s after the sprint starts to 6 s after), within 3 percent of the full run.
        assert.ok(first < 60 * 30, `${hz} Hz, stick ${m0}: sprint at ${first}`);
        for (let i = first + 90; i < first + 360; i++) assert.ok(Math.abs(sp[i] - R) < R * 0.03, `${hz} Hz, stick ${m0}: run step ${i} ${sp[i]}`);
      } else {
        // A walk: within 6 percent of its mean.
        let m = 0;
        for (let i = 60; i < sp.length; i++) m += sp[i];
        m /= sp.length - 60;
        for (let i = 60; i < sp.length; i++) assert.ok(Math.abs(sp[i] - m) < m * 0.06, `${hz} Hz, stick ${m0}: walk step ${i} ${sp[i]} mean ${m}`);
      }
    }
  }
});

test('pace: head on into a parked car end or a post, the walker slides on at most of its pace', () => {
  // A parked car (rectangle) across the way, walked into at 6 degrees off its end's normal.
  const car = { x: 6, z: 0, y: 0, heading: 0, kind: 'car', radius: 2.5, spec: { length: 4.5, width: 2 }, vx: 0, vz: 0 };
  const world = { collision: createCollisionWorld(), crafts: [car] };
  const w = createWalker(0, 0.2, 0);
  let lo = 99;
  for (let i = 0; i < 60 * 4; i++) {
    stepWalker(w, { moveX: 0, moveY: 1, sprint: false }, DT, world, 0.1);
    if (i > 60) lo = Math.min(lo, w.speed);
  }
  assert.ok(lo > W * 0.65, `along the car's end: lowest ${lo.toFixed(2)} m/s (crawled at 0.2)`);
  assert.ok(w.x < car.x - 2.25 - 0.3 || Math.abs(w.z) > 1.3, 'never inside the car');
  // A post nearly head on.
  const posts = emptyWorld();
  posts.collision.addCircle(3, 0.05, 0.15, 3);
  const w2 = createWalker(0, 0, 0);
  let lo2 = 99;
  for (let i = 0; i < 60 * 4; i++) {
    stepWalker(w2, { moveX: 0, moveY: 1, sprint: false }, DT, posts, 0);
    if (i > 60) lo2 = Math.min(lo2, w2.speed);
  }
  assert.ok(lo2 > W * 0.58, `past a post: lowest ${lo2.toFixed(2)} m/s (was 0.88)`);
  assert.ok(w2.x > 4, 'got past it');
});

test('pace: winded with the stick still asking, a fresh RUN press runs again (owner 2026-12-20)', () => {
  const w = createWalker(0, 0, 0);
  const world = emptyWorld();
  // The stick held at its ring all along: input.sprint stays true.
  const held = { moveX: 0, moveY: 1, sprint: true, pressed: () => false };
  const tap = { moveX: 0, moveY: 1, sprint: true, pressed: (n) => n === 'run' };
  for (let i = 0; i < 60 * 26; i++) stepWalker(w, held, DT, world, 0);
  assert.ok(w.winded && !w.sprinting && w.stamina === 1, 'held at the ring: walks on, full of breath');
  stepWalker(w, tap, DT, world, 0); // RUN pressed (one step)
  for (let i = 0; i < 60; i++) stepWalker(w, held, DT, world, 0);
  assert.ok(w.sprinting && Math.abs(w.speed - R) < R * 0.02, `RUN runs again ${w.speed}`);
});
