import { test } from 'node:test';
import assert from 'node:assert/strict';
import { castBlob, CAST_OPACITY, CAST_MAX_RATIO, BARE_SHADOW } from '../src/render/castblob.js';
import { CONTACT_CORE } from '../src/render/carbody.js';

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

test('the ground blob is a soft rounded oblong, not a box (D 2026-12-20)', async () => {
  const { blobAlpha, BLOB_IN } = await import('../src/render/castblob.js');
  assert.equal(blobAlpha(0, 0), 1);
  assert.equal(blobAlpha(BLOB_IN * 0.9, 0), 1, 'full over the middle of the car');
  // Nothing at the quad's edge or its corners: no visible box outline.
  for (const [u, v] of [[1, 0], [0, 1], [-1, 0.3], [0.98, 0.98], [0.85, 0.85]]) assert.ok(blobAlpha(u, v) < 0.02, `edge ${u},${v}`);
  // Rounded corners: along the diagonal it fades well before the sides do.
  assert.ok(blobAlpha(0.8, 0.8) < blobAlpha(0.8, 0) - 0.3);
  // A smooth fall: no step of more than a sixth between 64-texel neighbors.
  let prev = 1, step = 0;
  for (let i = 32; i < 64; i++) {
    const a = blobAlpha(((i + 0.5) / 64) * 2 - 1, 0);
    step = Math.max(step, prev - a);
    prev = a;
  }
  assert.ok(step < 1 / 6, 'steepest step ' + step);
  // About a car's half width (the quad is 1.2 widths): partly shaded, never full.
  const side = blobAlpha(0, 1 / 1.2);
  assert.ok(side > 0.2 && side < 0.8, 'at the body side ' + side);
});

test('a car past the near level keeps the ground as dark as its two near shadows did', () => {
  const near = 1 - (1 - 0.62) * (1 - CONTACT_CORE);
  assert.ok(Math.abs(BARE_SHADOW - near) < 0.02, `${BARE_SHADOW} against ${near.toFixed(3)}`);
});
