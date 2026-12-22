// The texture worker hand-over (render/texload.js, render/texworker.js):
// the generator carries on from its state, and without a Worker (node) the
// loader declines so the caller paints on the main thread.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../src/core/rng.js';
import { startBaseTextures } from '../src/render/texload.js';
import { BASE_CANVASES, countCanvases, paintBase, setTextureCap } from '../src/render/textures.js';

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

test('the worker makes every canvas ready that the base set asks for', () => {
  // A canvas that draws nothing: only the sizes asked for count.
  const g = new Proxy({}, { get: (o, k) => {
    if (k in o) return o[k];
    if (k === 'getImageData' || k === 'createImageData') return (...a) => ({ data: new Uint8ClampedArray(a[a.length - 2] * a[a.length - 1] * 4) });
    if (k === 'measureText') return () => ({ width: 10 });
    return () => ({ addColorStop() {} });
  } });
  const had = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = class { getContext() { return g; } };
  try {
    for (const cap of [0, 512]) {
      setTextureCap(cap);
      countCanvases(true);
      paintBase(25787);
      const n = {};
      for (const k of countCanvases(false)) n[k] = (n[k] || 0) + 1;
      for (const k in n) {
        const row = BASE_CANVASES.find(([w, h]) => w + ',' + h === k);
        assert.ok(row && row[2] >= n[k], `${n[k]} canvases of ${k} (cap ${cap}): update BASE_CANVASES`);
      }
    }
  } finally {
    setTextureCap(0);
    if (had) globalThis.OffscreenCanvas = had; else delete globalThis.OffscreenCanvas;
  }
});
