import test from 'node:test';
import assert from 'node:assert/strict';
import { spinCap, drawnSpinStep, SPOKE_SHARE, SPOKES_UNKNOWN } from '../src/core/wheelspin.js';
import { angleDiff } from '../src/core/rng.js';

const TAU = Math.PI * 2;
const WR = 0.33;

// What the eye sees of an n-spoke rim between two pictures: the turn folded to the nearest spoke.
function seen(step, n) {
  const gap = TAU / n;
  let s = step % gap;
  if (s > gap / 2) s -= gap;
  if (s < -gap / 2) s += gap;
  return s;
}

// Drive at a steady speed for a second and return the least and greatest seen turn per picture.
function drive(speed, n, hz) {
  const cap = spinCap(n);
  let sim = 0, last = 0, lo = Infinity, hi = -Infinity;
  for (let f = 0; f < hz; f++) {
    sim = (sim + speed / WR / hz) % TAU;
    const step = drawnSpinStep(angleDiff(sim, last), speed, WR, cap);
    last = sim;
    const s = seen(step, n);
    if (s < lo) lo = s;
    if (s > hi) hi = s;
  }
  return { lo, hi };
}

test('the cap is a fixed share of the gap between two spokes', () => {
  assert.ok(Math.abs(spinCap(5) - SPOKE_SHARE * TAU / 5) < 1e-12);
  assert.equal(spinCap(0), spinCap(SPOKES_UNKNOWN));
  assert.ok(SPOKE_SHARE < 0.5);
});

test('the old picture: at 12.4 m/s a ten-spoke rim stood still, a little slower it ran backward', () => {
  const still = seen(12.44 / WR / 60, 10);
  assert.ok(Math.abs(still) < 0.01, `stood still: ${still}`);
  assert.ok(seen(10 / WR / 60, 10) < -0.05, 'ran backward');
});

test('a slow wheel is drawn exactly as the simulation turns it', () => {
  const cap = spinCap(10);
  for (const d of [0, 0.01, -0.05, 0.2, -0.24]) assert.equal(drawnSpinStep(d, d * 10, WR, cap), d);
});

test('forward at any speed, any spoke count and any picture rate, the rim is seen turning forward', () => {
  for (const n of [5, 6, 7, 8, 10]) {
    for (const hz of [30, 45, 60, 90, 120]) {
      let before = 0;
      for (let v = 1; v <= 90; v += 0.5) {
        const { lo, hi } = drive(v, n, hz);
        assert.ok(lo > 0, `${n} spokes ${hz} Hz ${v} m/s: seen ${lo}`);
        assert.ok(hi <= spinCap(n) + 1e-9);
        assert.ok(hi >= before - 1e-9, `never slower as the car speeds up (${n}, ${hz}, ${v})`);
        before = hi;
      }
    }
  }
});

test('reversing, the rim is seen turning backward; a stopped car does not turn it', () => {
  for (let v = -1; v >= -20; v -= 1) assert.ok(drive(v, 10, 60).hi < 0, `${v}`);
  assert.equal(drawnSpinStep(0, 0, WR, spinCap(10)), 0);
});

test('a burnout (wheels spinning on a standing car) still turns, capped', () => {
  const cap = spinCap(5);
  assert.equal(drawnSpinStep(2.5, 0.2, WR, cap), cap);
});
