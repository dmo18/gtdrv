import { test } from 'node:test';
import assert from 'node:assert/strict';
import { castBlob, CAST_OPACITY, CAST_MAX_RATIO } from '../src/render/castblob.js';

const o = () => ({ x: 9, z: 9, op: 9 });

test('a sun overhead puts the blob under the car', () => {
  const r = castBlob(0, 1, 0, 1.4, 0, 0, o());
  assert.equal(r.x, 0);
  assert.equal(r.z, 0);
  assert.equal(r.op, CAST_OPACITY);
});

test('the blob falls away from the sun, farther for a lower sun, capped', () => {
  const hi = castBlob(1, 2, 0, 1.4, 0, 0, o());
  const lo = castBlob(1, 0.6, 0, 1.4, 0, 0, o());
  assert.ok(hi.x < 0 && Math.abs(hi.z) < 1e-9);
  assert.ok(lo.x < hi.x);
  const flat = castBlob(0, 0.2, -1, 2, 0, 0, o());
  assert.ok(flat.z > 0 && flat.z <= 0.5 * 2 * CAST_MAX_RATIO + 1e-9);
});

test('none below the lowest sun, at night or in heavy rain; nothing for bad input', () => {
  assert.equal(castBlob(1, 0.1, 0, 1.4, 0, 0, o()).op, 0);
  assert.equal(castBlob(0, 1, 0, 1.4, 1, 0, o()).op, 0);
  assert.equal(castBlob(0, 1, 0, 1.4, 0, 1, o()).op, 0);
  assert.equal(castBlob(0, 0, 0, 1.4, 0, 0, o()).op, 0);
  assert.equal(castBlob(0, 1, 0, NaN, 0, 0, o()).op, 0);
});
