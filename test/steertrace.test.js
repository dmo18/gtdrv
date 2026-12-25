// The steering trace of the feedback report (src/core/steertrace.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSteerTrace, summarizeSteer, formatSteer, SERIES_S, SERIES_HZ } from '../src/core/steertrace.js';
import { createFlightProbe } from '../src/core/flightprobe.js';

const MPH = 2.23694;
const car = (mph, yawRate = 0, steer = 0, slide = 0) => ({ kind: 'car', speed: mph / MPH, yawRate, steer, slide });

test('steering trace: bands by speed, wheel use, the stop, hardest turn', () => {
  const t = createSteerTrace({ seconds: 20 });
  for (let i = 0; i < 300; i++) t.step(0, car(30)); // 5 s straight in town
  for (let i = 0; i < 120; i++) t.step(0.5, car(90, 0.3, 0.4)); // 2 s of half a wheel at 90 mph
  for (let i = 0; i < 60; i++) t.step(1, car(90, 0.6, 1, 0.1)); // 1 s at the stop, sliding
  const s = summarizeSteer(t);
  assert.ok(Math.abs(s.seconds - 8) < 1e-9);
  const [town, mid, fast] = s.bands;
  assert.ok(Math.abs(town.s - 5) < 1e-6 && town.used === 0 && town.g === 0);
  assert.equal(mid.s, 0);
  assert.ok(Math.abs(fast.s - 3) < 1e-6);
  assert.equal(fast.used, 1);
  assert.ok(Math.abs(fast.mean - (0.5 * 2 + 1) / 3) < 1e-6, `mean ${fast.mean}`);
  assert.ok(Math.abs(fast.full - 1 / 3) < 1e-6 && Math.abs(fast.slide - 1 / 3) < 1e-6);
  assert.ok(Math.abs(fast.g - 0.6 * (90 / MPH) / 9.81) < 1e-6);
  assert.equal(fast.swings, 0);
});

test('steering trace: a thumb swinging side to side counts swings, two separate turns do not', () => {
  const weave = createSteerTrace({ seconds: 20 });
  for (let k = 0; k < 10; k++) for (let i = 0; i < 18; i++) weave.step(k % 2 ? -0.5 : 0.5, car(80));
  assert.ok(summarizeSteer(weave).bands[2].swings > 150, 'nine swings in 3 s');
  const turns = createSteerTrace({ seconds: 20 });
  for (let i = 0; i < 60; i++) turns.step(0.5, car(80));
  for (let i = 0; i < 120; i++) turns.step(0, car(80));
  for (let i = 0; i < 60; i++) turns.step(-0.5, car(80));
  assert.equal(summarizeSteer(turns).bands[2].swings, 0);
});

test('steering trace: a ring (the last seconds only), the series, the text; nothing without a car', () => {
  const t = createSteerTrace({ seconds: 2 });
  assert.equal(formatSteer(t), '');
  t.step(1, null);
  assert.equal(t.count, 0);
  for (let i = 0; i < 600; i++) t.step(i < 480 ? 1 : 0.25, car(50, 0.1));
  const s = summarizeSteer(t);
  assert.ok(Math.abs(s.seconds - 2) < 1e-9);
  assert.ok(Math.abs(s.bands[1].mean - 0.25) < 1e-6, 'only the last 2 s are kept');
  assert.ok(s.series.length <= SERIES_S * SERIES_HZ && s.series.length >= 2 * SERIES_HZ);
  assert.deepEqual(s.series[0], [50, 25, 6]);
  const text = formatSteer(t);
  assert.match(text, /^steering, last 2 s in a car/);
  assert.match(text, /40 to 70 mph: 2\.0 s, steering 100% of it, wheel avg 25%/);
  assert.ok(!/under 40 mph/.test(text), 'empty bands are left out');
  assert.ok(!/[\u2013\u2014]/.test(text));
});

test('feedback report: the probe records the steering each step in a car and the report carries it', () => {
  const v = car(85, 0.2, 0.3);
  const game = { player: { mode: 'car', vehicle: v, x: 0, z: 0, heading: 0 }, input: { steer: 0.4 }, events: null };
  const probe = createFlightProbe(game);
  for (let i = 0; i < 120; i++) probe.step();
  assert.equal(probe.steer.count, 120);
  game.player.mode = 'foot';
  probe.step();
  assert.equal(probe.steer.count, 120, 'on foot: no sample');
  assert.match(probe.report({ version: 'test' }), /over 70 mph: 2\.0 s, steering 100% of it, wheel avg 40%/);
});
