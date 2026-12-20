// Sounds made a stage a slice (0.58.52, glitch-lab title: one tank boom was
// a 200 ms task at 4x CPU on GitHub's runner) give the same samples as made
// whole, and no bank job runs long.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBank, whole } from '../src/audio/banks.js';
import { R, harmonize, harmonizeParts, filter, biquad } from '../src/audio/dsp.js';
import { TANK_SHOTS, TANK_LOOPS } from '../src/audio/tanksounds.js';
import { createRng } from '../src/core/rng.js';

const fakeCtx = () => ({ sampleRate: 48000, createBuffer: (n, len, sr) => { const d = new Float32Array(len); return { length: len, sampleRate: sr, copyToChannel(x) { d.set(x); }, getChannelData() { return d; } }; } });

test('a sliced sound is the same made whole or a stage at a time', () => {
  R.sr = 48000;
  for (const f of [TANK_SHOTS.tankBoom, TANK_LOOPS.tankTracks]) {
    const a = whole(f(createRng(7)));
    const it = f(createRng(7));
    let s, stages = 0;
    do { s = it.next(); stages++; } while (!s.done);
    assert.ok(stages > 3, 'made in stages');
    assert.deepEqual(Array.from(s.value), Array.from(a));
  }
});

test('harmonize in stages equals harmonize', () => {
  const x = new Float32Array(4800).map((_, i) => Math.sin(i * 0.01) * 0.5);
  const a = harmonize(x.slice(), 110, 0.8, { hi: 900 });
  const b = whole(harmonizeParts(x.slice(), 110, 0.8, { hi: 900 }));
  assert.deepEqual(Array.from(b), Array.from(a));
});

test('a filter stops once a burst has rung out, without changing a sample', () => {
  const n = 48000, src = new Float32Array(n);
  for (let i = 0; i < 400; i++) src[i] = Math.sin(i * 0.3);
  const c = biquad('hp', 700, 0.7);
  const out = filter(src, new Float32Array(n), c, { loop: false });
  // the plain recurrence, all the way
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < n; i++) {
    const y = c.b0 * src[i] + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    x2 = x1; x1 = src[i]; y2 = y1; y1 = y;
    assert.ok(out[i] === Math.fround(y), `sample ${i}`); // (0 and -0 alike)
  }
});

test('the bank runs no job past a few milliseconds of work in a slice', async () => {
  const b = createBank(fakeCtx(), { first: 'v6' });
  let r, n = 0;
  while ((r = b.step(8)) !== true && n++ < 20000) if (r && r.then) await r;
  assert.ok(b.done);
  const big = b.stats.jobMs.map((ms, i) => [ms, b.stats.jobLabel[i]]).filter(([ms]) => ms > 60);
  assert.deepEqual(big, [], 'no job over 60 ms on the test machine');
});
