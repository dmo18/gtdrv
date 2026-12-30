import test from 'node:test';
import assert from 'node:assert/strict';
import { tubeFade } from '../src/core/markerfade.js';

test('start pillar: the tube is gone with the camera inside it and whole from a few car lengths', () => {
  for (const r of [3, 9, 14]) {
    assert.equal(tubeFade(0, r), 0);
    assert.equal(tubeFade(r, r), 0, 'at the wall');
    assert.equal(tubeFade(r * 1.5, r), 0, 'gone a few car lengths out');
    assert.equal(tubeFade(r * 4 + 3, r), 1);
    let last = 0;
    for (let d = 0; d < r * 6; d += 0.25) { const f = tubeFade(d, r); assert.ok(f >= last && f <= 1); last = f; }
  }
});
