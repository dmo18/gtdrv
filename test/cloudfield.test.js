import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCloudField, CLOUD_FIELD_SIZE } from '../src/render/cloudfield.js';

test('the cloud field is seeded, full range and wraps on both axes', () => {
  const n = CLOUD_FIELD_SIZE;
  const a = buildCloudField(), b = buildCloudField();
  assert.equal(a.length, n * n * 4);
  assert.deepEqual(a, b, 'same seed, same field');
  assert.notDeepEqual(a, buildCloudField(n, 5), 'another seed differs');
  for (let c = 0; c < 3; c++) {
    let lo = 255, hi = 0, seam = 0, inner = 0;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const v = a[(i * n + j) * 4 + c];
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      // The step across the wrap is no bigger than a step inside the tile.
      seam += Math.abs(a[(i * n) * 4 + c] - a[(i * n + n - 1) * 4 + c]) + Math.abs(a[i * 4 + c] - a[((n - 1) * n + i) * 4 + c]);
      inner += Math.abs(a[(i * n + 100) * 4 + c] - a[(i * n + 101) * 4 + c]) + Math.abs(a[(100 * n + i) * 4 + c] - a[(101 * n + i) * 4 + c]);
    }
    assert.equal(lo, 0, `channel ${c} low`);
    assert.equal(hi, 255, `channel ${c} high`);
    assert.ok(seam < inner * 2 + n, `channel ${c} seam ${seam} against ${inner}`);
  }
});
