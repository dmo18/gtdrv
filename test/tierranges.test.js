// Quality parts of one mesh (meshbuilder.js TIER_PARTS): each tier draws
// one range of the index, and Low's stand-ins (LOW_ONLY) only on Low.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ChunkedBuilder, LOW_ONLY, tierRanges, setTierRange } from '../src/render/meshbuilder.js';

test('tierRanges: Low draws parts 0 and Low-only, Normal 1 and 0, High 2, 1 and 0', () => {
  // Index layout 2 | 1 | 0 | 3 with 6, 12, 30 and 3 indices.
  assert.deepEqual(tierRanges([30, 12, 6, 3]), [18, 33, 6, 42, 0, 48]);
  assert.deepEqual(tierRanges([30, 0, 0, 0]), [0, 30, 0, 30, 0, 30]);
});

test('ChunkedBuilder: a Low-only stand-in is drawn on Low and nowhere else', () => {
  const cb = new ChunkedBuilder(100, 1);
  cb.at(0, 0).flat(0, 0, 1, 1, 0, 0xffffff); // every tier: 2 triangles
  cb.at(0, 0, 1).box(0, 0, 1, 1, 0, 1, 0xffffff); // Normal and High
  cb.at(0, 0, LOW_ONLY).flat(0, 0, 1, 1, 1, 0xffffff); // Low only
  const g = new THREE.Group();
  const [m] = cb.buildInto(g, new THREE.MeshBasicMaterial());
  const tris = () => m.geometry.drawRange.count / 3;
  const pos = m.geometry.attributes.position, idx = m.geometry.index;
  const topAt1 = () => {
    let n = 0;
    for (let i = m.geometry.drawRange.start; i < m.geometry.drawRange.start + m.geometry.drawRange.count; i += 3) {
      if ([0, 1, 2].every((j) => pos.getY(idx.getX(i + j)) === 1)) n++;
    }
    return n;
  };
  setTierRange(m, 0);
  assert.equal(tris(), 4);
  assert.equal(topAt1(), 2); // the stand-in
  setTierRange(m, 1);
  const normal = tris();
  assert.ok(normal > 4);
  const boxTop = topAt1();
  setTierRange(m, 2);
  assert.equal(tris(), normal);
  assert.equal(normal + 2, idx.count / 3);
  assert.equal(topAt1(), boxTop); // the box's own top, not the stand-in
});
