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

test('a car in the air: its ground blobs fade and spread with the clearance, never vanish', async () => {
  const { liftFade, liftGrow, BLOB_FULL_M, BLOB_FAINT_M, BLOB_FAINT, BLOB_GROW } = await import('../src/render/castblob.js');
  assert.equal(liftFade(0), 1);
  assert.equal(liftFade(BLOB_FULL_M), 1);
  assert.ok(liftFade(1) < 1 && liftFade(1) > liftFade(2));
  // Owner phone report 0.58.32 flag 2: about 2 m up, the slab was at full strength.
  assert.ok(liftFade(2) < 0.4, 'a car 2 m up leaves a faint blob, not a dark slab');
  assert.ok(Math.abs(liftFade(BLOB_FAINT_M) - BLOB_FAINT) < 1e-9);
  assert.ok(Math.abs(liftFade(40) - BLOB_FAINT) < 1e-9);
  assert.equal(liftFade(NaN), 1);
  assert.equal(liftGrow(0), 1);
  assert.ok(liftGrow(1) > 1 && Math.abs(liftGrow(10) - (1 + BLOB_GROW)) < 1e-9);
});
