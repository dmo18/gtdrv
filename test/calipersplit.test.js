import test from 'node:test';
import assert from 'node:assert/strict';
import { splitCaliper, caliperRed } from '../src/render/calipersplit.js';

test('caliper split: brake red is the caliper, rim and tire colors are not', () => {
  assert.equal(caliperRed(0.55, 0.02, 0.01), true);
  assert.equal(caliperRed(0.26, 0.03, 0.01), true); // with the baked shade, the darkest corner on the Kestrel
  assert.equal(caliperRed(0.8, 0.8, 0.82), false); // rim
  assert.equal(caliperRed(0.03, 0.03, 0.03), false); // tire
  assert.equal(caliperRed(0.6, 0.2, 0.1), false); // an orange rim is not a caliper
});

test('caliper split: the red triangles leave the wheel, every triangle is kept once', () => {
  // four vertices of rim, three of caliper
  const col = new Float32Array([0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.55, 0.02, 0.01, 0.55, 0.02, 0.01, 0.55, 0.02, 0.01]);
  const idx = new Uint16Array([0, 1, 2, 4, 5, 6, 0, 2, 3, 0, 4, 5]); // the last one touches the rim: it stays with the wheel
  const s = splitCaliper(col, idx);
  assert.deepEqual([...s.caliper], [4, 5, 6]);
  assert.deepEqual([...s.wheel], [0, 1, 2, 0, 2, 3, 0, 4, 5]);
  assert.ok(s.wheel instanceof Uint16Array);
});

test('caliper split: a wheel without a caliper, or all of one color, is left alone', () => {
  const rim = new Float32Array([0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8, 0.8]);
  assert.equal(splitCaliper(rim, new Uint16Array([0, 1, 2])), null);
  const red = new Float32Array([0.55, 0.02, 0.01, 0.55, 0.02, 0.01, 0.55, 0.02, 0.01]);
  assert.equal(splitCaliper(red, new Uint16Array([0, 1, 2])), null);
});
