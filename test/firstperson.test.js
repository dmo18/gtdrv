import test from 'node:test';
import assert from 'node:assert/strict';
import { EYE_HEIGHT, footEye, lookStep, gripPoint, wheelDegrees, toggleIndex, bobHeight, bobPhase, savedFirst } from '../src/core/fpview.js';
import { defaultProgress, loadProgress, saveProgress } from '../src/core/save.js';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);

test('foot eye sits at 1.62 m over the ground and looks along heading and pitch', () => {
  const o = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0 };
  footEye(10, 2, -5, 0, 0, 0, o);
  assert.deepEqual([o.x, o.y, o.z], [10, 2 + EYE_HEIGHT, -5]);
  near(o.dx, 1); near(o.dz, 0);
  footEye(0, 0, 0, Math.PI / 2, 0.5, 0.01, o); // heading grows toward +z
  near(o.dz, Math.cos(0.5)); near(o.dy, Math.sin(0.5)); near(o.y, EYE_HEIGHT + 0.01);
  near(Math.hypot(o.dx, o.dy, o.dz), 1);
});

test('look drag wraps yaw and clamps pitch', () => {
  const s = { yaw: 3.1, pitch: 0 };
  lookStep(s, 100, 0, 0.006);
  assert.ok(s.yaw < 0 && s.yaw > -Math.PI);
  lookStep(s, 0, -10000, 0.006);
  assert.equal(s.pitch, 1.2);
  lookStep(s, 0, 10000, 0.006);
  assert.equal(s.pitch, -1.2);
});

test('hands sit at 9 and 3 o clock and turn with the wheel to 90 degrees', () => {
  const p = { x: 0, y: 0 };
  gripPoint(0.2, -1, 0, p); near(p.x, -0.2); near(p.y, 0);
  gripPoint(0.2, 1, 0, p); near(p.x, 0.2); near(p.y, 0);
  gripPoint(0.2, -1, wheelDegrees(1), p); near(p.x, 0); near(p.y, 0.2); // right turn: left hand goes up
  gripPoint(0.2, 1, wheelDegrees(1), p); near(p.x, 0); near(p.y, -0.2);
  gripPoint(0.2, 1, wheelDegrees(-5), p); near(p.y, 0.2); // clamped to -90
  near(wheelDegrees(0.5), 45);
  near(wheelDegrees(NaN), 0);
});

test('view button toggles chase and first person; kinds without one stay', () => {
  assert.equal(toggleIndex(0, 3), 3);
  assert.equal(toggleIndex(3, 3), 0);
  assert.equal(toggleIndex(1, 3), 3);
  assert.equal(toggleIndex(0, -1), 0);
});

test('head bob is still at rest, small walking, off with reduce motion', () => {
  assert.equal(bobHeight(1, 0, false), 0);
  assert.equal(bobHeight(1, 3, true), 0);
  let ph = 0, max = 0;
  for (let i = 0; i < 600; i++) { ph = bobPhase(ph, 3, 1 / 60); max = Math.max(max, Math.abs(bobHeight(ph, 3, false))); }
  assert.ok(max > 0.02 && max <= 0.036, `max ${max}`);
});

test('the choice is saved with the settings and read back strictly', () => {
  const p = defaultProgress();
  assert.equal(savedFirst(p.settings), false);
  p.settings.firstPerson = true;
  const store = new Map();
  const storage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  saveProgress(storage, p);
  assert.equal(savedFirst(loadProgress(storage).settings), true);
  p.settings.firstPerson = 'yes';
  saveProgress(storage, p);
  assert.equal(savedFirst(loadProgress(storage).settings), false);
});
