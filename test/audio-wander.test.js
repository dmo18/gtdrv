import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWander } from '../src/audio/wander.js';
import { createRng } from '../src/core/rng.js';

test('wander is seeded, bounded, smooth and keeps moving', () => {
  const run = () => {
    const w = createWander(createRng(7));
    const out = [];
    for (let i = 0; i < 1800; i++) out.push(w.step(1 / 30));
    return out;
  };
  const a = run();
  assert.deepEqual(a, run());
  let maxStep = 0;
  let sum = 0;
  let sq = 0;
  for (let i = 0; i < a.length; i++) {
    assert.ok(a[i] >= -1 && a[i] <= 1);
    if (i) maxStep = Math.max(maxStep, Math.abs(a[i] - a[i - 1]));
    sum += a[i];
    sq += a[i] * a[i];
  }
  const sd = Math.sqrt(sq / a.length - (sum / a.length) ** 2);
  assert.ok(maxStep < 0.2, `max step ${maxStep}`);
  assert.ok(sd > 0.1 && sd < 0.8, `spread ${sd}`);
  assert.ok(Math.abs(sum / a.length) < 0.3, `mean ${sum / a.length}`);
});
