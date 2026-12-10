// Paved courts round apartment blocks (world/lots.js courtLot, T_COURT).
import test from 'node:test';
import assert from 'node:assert/strict';
import { courtLot, T_COURT, LOT_TYPES } from '../src/world/lots.js';

const box = (h, w, kind = 'building') => ({ kind, h, x0: 0, z0: 0, x1: w, z1: w });
const share = (b, type) => {
  let n = 0;
  for (let s = 0; s < 4000; s++) if (courtLot({ type, seed: Math.imul(s + 1, 0x9e3779b1) >>> 0 }, b)) n++;
  return n / 4000;
};

test('court ground: a code after the lot types', () => {
  assert.equal(T_COURT, LOT_TYPES.length + 1);
});

test('court ground: apartment blocks pave most yards, houses keep lawns', () => {
  const s = share(box(20, 30), 'yard');
  assert.ok(s > 0.7 && s < 0.9, `tower yard share ${s}`);
  assert.ok(share(box(9, 20), 'grass') > 0.7, 'walk-up');
  assert.equal(share(box(9, 20, 'house'), 'yard'), 0, 'house');
  assert.equal(share(box(5, 12), 'yard'), 0, 'small low building');
  assert.equal(share(box(30, 30), 'park'), 0, 'park lot');
  assert.equal(courtLot({ type: 'yard', seed: 1 }, null), false, 'no building');
});
