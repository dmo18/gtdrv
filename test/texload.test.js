// The texture worker hand-over (render/texload.js, render/texworker.js):
// the generator carries on from its state, and without a Worker (node) the
// loader declines so the caller paints on the main thread.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../src/core/rng.js';
import { startBaseTextures } from '../src/render/texload.js';

test('a generator made from another one\'s state draws the same numbers from there on', () => {
  const a = createRng(25787);
  for (let i = 0; i < 1000; i++) a.next();
  const b = createRng(25787, a.state());
  for (let i = 0; i < 50; i++) assert.equal(b.next(), a.next());
  // (A state of 0 is a state, not "none".)
  assert.equal(createRng(5, 0).next(), createRng(0).next());
});

test('without Worker and OffscreenCanvas the texture worker is not started', () => {
  assert.equal(startBaseTextures(25787, 0), null);
});
