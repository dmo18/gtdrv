// The texture worker's second answer: the shared craft detail pixels
// (render/texworker.js paints them after the base set; render/texload.js
// hands them to render/hullkit.js, whose detailTexture then uses them
// instead of painting on the main thread). A stand-in Worker plays the
// worker's part, with the very function the worker calls.
import test from 'node:test';
import assert from 'node:assert/strict';
import { detailPixels, DETAIL_SIZE, DETAIL_SEED } from '../src/render/craftmath.js';

class FakeWorker {
  constructor() { FakeWorker.last = this; this.terminated = false; this.sent = []; }
  postMessage(m) { this.sent.push(m); }
  terminate() { this.terminated = true; }
}

test('the base answer settles the load wait; the detail answer feeds the craft texture and ends the worker', async () => {
  globalThis.Worker = FakeWorker;
  globalThis.OffscreenCanvas = class {};
  globalThis.createImageBitmap = () => null;
  try {
    const { startBaseTextures } = await import('../src/render/texload.js');
    const { detailTexture } = await import('../src/render/hullkit.js');
    const job = startBaseTextures(25787, 0);
    assert.ok(job);
    const w = FakeWorker.last;
    assert.deepEqual(w.sent, [{ seed: 25787, cap: 0 }]);
    let settled = false;
    job.promise.then(() => { settled = true; });
    // A failed base set (the main thread paints then), the worker carries on.
    w.onmessage({ data: { ok: false, error: 'x' } });
    await Promise.resolve();
    assert.equal(settled, true);
    assert.equal(w.terminated, false, 'the worker stays for the detail pixels');
    assert.equal(job.finish([]), null);
    const px = detailPixels();
    w.onmessage({ data: { detail: px } });
    assert.equal(w.terminated, true);
    const tex = detailTexture();
    assert.equal(tex.image.data, px, 'the worker\'s pixels are used as they are');
    assert.equal(tex.image.width, DETAIL_SIZE);
    // The same pixels the main thread paints.
    assert.deepEqual(tex.image.data, detailPixels(DETAIL_SIZE, DETAIL_SEED));
  } finally {
    delete globalThis.Worker;
    delete globalThis.OffscreenCanvas;
    delete globalThis.createImageBitmap;
  }
});
