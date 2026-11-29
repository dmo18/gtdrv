// The long drive glitch detector (scripts/longdrive.mjs), CI sized: 2 km
// of the Beach under the traffic driver with planned GPS legs, in fixed
// 1/60 s steps. No stuck car, no teleport, no height pop, no invisible
// wall. Also: the run is the same for the same seed, and the detector does
// see a jump when one is put in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWorld } from '../scripts/collision-sweep.mjs';
import { runLongDrive } from '../scripts/longdrive.mjs';

const W = buildWorld('miami-beach');

test('2 km on the Beach: zero stuck, zero teleports, zero vertical pops, zero wedges', () => {
  const r = runLongDrive(W, { region: 'miami-beach', seed: 1, spec: 'sedan', km: 2 });
  assert.ok(r.km >= 2, `drove ${r.km} km`);
  assert.ok(r.legs.length >= 1, 'no planned leg');
  const show = (t) => r.glitches.filter((g) => g.type === t).slice(0, 3).map((g) => `${g.cause} at (${g.x}, ${g.z}) edge ${g.edge} step ${g.step}`).join('; ');
  for (const t of ['stuck', 'jump', 'pop', 'wedge']) assert.equal(r.counts[t], 0, `${t}: ${show(t)}`);
  // Lanes follow the drawn strip (traffic.js lanePoint + stripShift): no
  // lane over a curb, and no honest wrongway (the detector skips junction
  // asphalt, inner roads and points outside the tapered strip).
  for (const t of ['curb', 'wrongway']) assert.equal(r.counts[t], 0, `${t}: ${show(t)}`);
  // (Work, not wall clock: 2 km is about 12,000 fixed steps; a drive that crawls takes many more.)
  assert.ok(r.steps < 60000, `${r.steps} steps for ${r.km} km`);
});

test('the same seed drives the same way', () => {
  const a = runLongDrive(W, { region: 'miami-beach', seed: 3, spec: 'truck', km: 0.4 });
  const b = runLongDrive(W, { region: 'miami-beach', seed: 3, spec: 'truck', km: 0.4 });
  assert.deepEqual([a.steps, a.car.x, a.car.z, a.counts], [b.steps, b.car.x, b.car.z, b.counts]);
});

test('a car moved 5 m in one step is logged as a jump, with its place', () => {
  const r = runLongDrive(W, {
    region: 'miami-beach', seed: 1, spec: 'sedan', km: 0.3,
    onStep(step, car) { if (step === 400) { car.x += Math.cos(car.heading) * 5; car.z += Math.sin(car.heading) * 5; } },
  });
  assert.equal(r.counts.jump, 1);
  const g = r.glitches.find((q) => q.type === 'jump');
  assert.equal(g.step, 400);
  assert.ok(Number.isFinite(g.x) && Number.isFinite(g.z) && g.region === 'miami-beach');
});
