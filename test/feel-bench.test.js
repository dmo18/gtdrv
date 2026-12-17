// The feel bench's pure parts (scripts/feel-bench.mjs) and the two feel
// fixes it measured (owner, 0.58.24 "sluggish, choppy").
import test from 'node:test';
import assert from 'node:assert/strict';
import { pct, summary, firstFrom, smoothStats, vsyncTrain } from '../scripts/feel-bench.mjs';
import { createVehicle, stepVehicle, QUICK_SHIFT, QUICK_SHIFT_DRIVE } from '../src/entities/vehicle.js';

test('feel bench: percentiles and summaries skip missing values', () => {
  assert.equal(pct([3, 1, 2], 0.5), 2);
  assert.deepEqual(summary([10, NaN, 30, 20]), { n: 3, missed: 1, p50: 20, p90: 30, max: 30 });
  assert.equal(firstFrom([{ a: 0 }, { a: 1 }, { a: 2 }], 1, (r) => r.a > 0), 1);
  assert.equal(firstFrom([{ a: 0 }], 0, (r) => r.a > 0), -1);
});

test('feel bench: even motion reads smooth, a frozen frame does not', () => {
  const rows = [];
  for (let i = 0; i < 60; i++) rows.push({ ts: i * 16.667, gt: i / 60, mx: i * (20 / 60), mz: 0, cx: i * (20 / 60) - 6, cz: 0, heap: 0 });
  const s = smoothStats(rows, 20);
  assert.ok(Math.abs(s.moveRatio.mean - 1) < 0.01 && s.moveRatio.sd < 0.01);
  assert.equal(s.stepsPerFrame.one, 59);
  // Three frames where the game clock stood still and the car with it.
  for (let i = 30; i < 33; i++) { rows[i].gt = rows[29].gt; rows[i].mx = rows[29].mx; }
  const f = smoothStats(rows, 20);
  assert.equal(f.stepsPerFrame.zero, 3);
  assert.ok(f.moveRatio.sd > 0.3);
});

test('feel bench: the vsync train is seeded and misses about the share asked', () => {
  const a = vsyncTrain(2000, 120, 0.1, 3), b = vsyncTrain(2000, 120, 0.1, 3);
  assert.deepEqual(a, b);
  const missed = a.filter((x) => x > 12).length / a.length;
  assert.ok(missed > 0.07 && missed < 0.13, String(missed));
});

// 0 to 60 mph (26.8 m/s) on full throttle, and the time spent shifting.
function launch(spec, player) {
  const v = createVehicle(spec, 0, 0, 0);
  const c = { steer: 0, throttle: 1, brake: 0, steerShape: player };
  let shifting = 0;
  for (let i = 1; i <= 900; i++) {
    stepVehicle(v, c, 1 / 60, null);
    if (v.shiftT > 0) shifting++;
    if (v.speed > 26.8) return { t: i / 60, shifting: shifting / 60 };
  }
  return { t: Infinity, shifting: shifting / 60 };
}

test("the player's car shifts quicker than traffic and pulls harder through a shift", () => {
  assert.ok(QUICK_SHIFT < 1 && QUICK_SHIFT_DRIVE > 0.2);
  for (const spec of ['baywood-grand', 'sedan', 'suv', 'sports']) {
    const p = launch(spec, true), ai = launch(spec, false);
    assert.ok(p.shifting < ai.shifting * 0.6, `${spec}: ${p.shifting} s shifting vs traffic ${ai.shifting} s`);
    assert.ok(p.t < ai.t, `${spec}: 0-60 ${p.t} s vs traffic ${ai.t} s`);
  }
});

test('no hit stop while the player drives; on foot it stays', async () => {
  const { createCinematic, HITSTOP_DRIVE_SPEED } = await import('../src/systems/cinematic.js');
  const held = [];
  const game = { player: { vehicle: { speed: 15 } }, loop: { hold: (n) => (held.push(n), n) }, events: null, progress: { settings: {} } };
  createCinematic(game, null);
  assert.equal(game.hitStop(3), 0);
  game.player.vehicle.speed = HITSTOP_DRIVE_SPEED / 2;
  assert.equal(game.hitStop(2), 2);
  game.player.vehicle = null;
  assert.equal(game.hitStop(3), 3);
  assert.deepEqual(held, [2, 3]);
});

test('feel bench: real-time rows give game time against wall time, allocation and collections', async () => {
  const { realStats } = await import('../scripts/feel-bench.mjs');
  const rows = [];
  let heap = 10e6;
  for (let i = 0; i < 61; i++) {
    heap = i % 20 === 19 ? heap - 2e6 : heap + 100e3;
    rows.push({ wall: i * 20, gt: i * (16.667 / 1000), run: 5, heap });
  }
  const r = realStats(rows);
  assert.equal(r.frames, 60);
  assert.ok(Math.abs(r.simPerReal - 0.833) < 0.01, String(r.simPerReal)); // 20 ms frames, one 16.7 ms step each
  assert.equal(r.frameMs.p50, 20);
  assert.equal(r.gcPerSec, 2.5); // 3 drops in 1.2 s
  assert.ok(r.allocMBps > 4 && r.allocMBps < 5, String(r.allocMBps));
});

test('feel bench: frame parts group the timed systems and leave the rest as other', async () => {
  const { partStats, partOf, gcFromTrace } = await import('../scripts/feel-bench.mjs');
  assert.equal(partOf('step:traffic'), 'traffic');
  assert.equal(partOf('draw:peds'), 'pedestrians');
  assert.equal(partOf('draw:map'), 'ui');
  assert.equal(partOf('step:jobs'), 'gameplay');
  const labels = ['renderFrame', 'renderer', 'shadows', 'step:traffic'];
  // total 10: craft 2, tiles 1, renderFrame 4 (renderer 3.9 inside it, shadows 1 inside that), traffic 1.5
  const parts = partStats([[10, 2, 1, 4, 3.9, 1, 1.5]], labels);
  const get = (k) => parts.find((q) => q.part === k).meanMs;
  assert.equal(get('rendering (draw)'), 3);
  assert.equal(get('shadows'), 1);
  assert.equal(get('traffic'), 1.5);
  assert.equal(get('other (loop, camera, scene)'), 1.5);
  const ev = [{ name: 'thread_name', ph: 'M', pid: 1, tid: 2, args: { name: 'CrRendererMain' } },
    { name: 'MinorGC', ph: 'X', pid: 1, tid: 2, dur: 2000 }, { name: 'MajorGC', ph: 'X', pid: 1, tid: 2, dur: 8000 }, { name: 'MinorGC', ph: 'X', pid: 1, tid: 9, dur: 5000 }];
  assert.deepEqual(gcFromTrace(ev, 2), { perSec: 1, minorShare: 0.5, msPerSec: 5, worstMs: 8 });
});
