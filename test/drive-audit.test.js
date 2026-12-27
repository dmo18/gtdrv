// Agent 5 drive audits, CI sized (the full runs are .github/workflows/drive-audit.yml):
// the starter car never gets into a South Beach building (a sixtieth of the boxes,
// every face, corner and reverse approach), and an ordinary drive makes no sparks
// with nothing to scrape, no fire, no smoke and no boost flame. The spark reading
// sees a real wall scrape, so a zero is not a blind detector.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSouthBeach, sweepBuildings } from '../scripts/building-sweep.mjs';
import { sparkAudit } from '../scripts/spark-audit.mjs';
import { createVehicle, stepVehicle } from '../src/entities/vehicle.js';
import { staticTouch } from '../src/core/contact.js';
import { STARTER_SPEC } from '../src/core/wallet.js';

const W = buildSouthBeach();

test('the starter car drives into no South Beach building (1/60 of the boxes, all approaches)', () => {
  const r = sweepBuildings(W, { shard: 7, shards: 60 });
  assert.ok(r.boxes > 100 && r.runs > 1500, `${r.boxes} boxes, ${r.runs} runs`);
  assert.equal(r.fails, 0, JSON.stringify(r.examples.slice(0, 3)));
});

test('2 km of ordinary driving in the starter car: no phantom sparks, fire, smoke or flame', () => {
  const r = sparkAudit(W, { seed: 2, km: 2 });
  assert.ok(r.km >= 2, `${r.km} km`);
  assert.ok(r.ok, JSON.stringify(r));
});

test('the spark reading sees a real scrape along a wall', () => {
  // (A clear run-up: the city's real trees stand in front of many walls.)
  const clear = (x, z) => !W.collision.resolveCircle(x, z, 2, 0.5).hit;
  const b = W.statics.boxes.find((q) => {
    if (!q.tag || q.off || q.x1 - q.x0 <= 20 || q.z1 - q.z0 <= 20) return false;
    for (let k = 0; k <= 8; k += 2) for (let s = 0; s <= 6; s += 2) if (!clear(q.x0 - 10 + k * 0.9, (q.z0 + q.z1) / 2 + s)) return false;
    return true;
  });
  const v = createVehicle(STARTER_SPEC, b.x0 - 10, (b.z0 + b.z1) / 2, 0.25);
  v.vx = 15;
  let sparks = 0;
  for (let k = 0; k < 240; k++) {
    const now = k / 60;
    W.world.time = now;
    stepVehicle(v, { steer: 0.3, throttle: 1, brake: 0 }, 1 / 60, W.world);
    if (v.impact > 0) staticTouch(v, now, v.impact);
    if (Math.hypot(v.vx, v.vz) > 4 && (now - v.touchT < 0.1 || now - v.rubT < 0.1)) sparks++;
  }
  assert.ok(sparks > 0, 'no spark steps against a wall');
});
