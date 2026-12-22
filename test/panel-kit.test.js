// Panel kit (scripts/panel-kit): the pickup, van and minivan candidates are
// sound models that fit their specs. Passing is never owner approval.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { buildDesign, IDS } from '../scripts/panel-kit/build.mjs';
import { poly, polyline } from '../scripts/panel-kit/solid.mjs';
import { VEHICLE_SPECS } from '../src/entities/vehicle.js';

test('outlines: negative inside, zero on the edge, corners rounded', () => {
  const f = poly([[0, 0], [2, 0], [2, 1], [0, 1]], 0.2);
  assert.ok(f(1, 0.5) < 0 && f(3, 0.5) > 0);
  assert.ok(Math.abs(f(1, 0)) < 1e-9 && Math.abs(f(2, 0.5)) < 1e-9);
  assert.ok(f(0.02, 0.02) > 0, 'the sharp corner is outside');
  const l = polyline([[0, 0], [1, 1], [2, 1]], 0.1);
  assert.equal(l(0.5), 0.5);
  assert.ok(l(1) < 1 && l(1.5) === 1);
});

for (const id of IDS) test(`${id}: fits its spec, normals agree with the winding, budget kept`, async () => {
  const { parts, measure, spec } = await buildDesign(id), S = VEHICLE_SPECS[spec];
  assert.ok(Math.abs(measure.length - S.length) < 0.06, `length ${measure.length}`);
  assert.ok(Math.abs(measure.height - S.height) < 0.03, `height ${measure.height}`);
  assert.ok(Math.abs(measure.bodyWidth - S.width) < 0.04, `body width ${measure.bodyWidth}`);
  assert.ok(measure.width <= S.width + 0.101, `width with mirrors ${measure.width}`);
  assert.ok(Math.abs(measure.wheelbase - S.wheelBase) < 1e-6 && measure.wheelRadius === S.wheelRadius);
  assert.ok(measure.trianglesNearAssembled < 42000, `${measure.trianglesNearAssembled} triangles`);
  for (const p of Object.values(parts)) {
    assert.ok(p.cls.length > 0);
    let bad = 0;
    for (let t = 0; t < p.position.length; t += 9) {
      const P = p.position, N = p.normal, a = [0, 1, 2].map((k) => P[t + 3 + k] - P[t + k]), b = [0, 1, 2].map((k) => P[t + 6 + k] - P[t + k]);
      const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const d = [0, 1, 2].reduce((q, k) => q + n[k] * (N[t + k] + N[t + 3 + k] + N[t + 6 + k]), 0);
      if (!(d >= 0)) bad++; // also catches NaN
    }
    assert.equal(bad, 0);
  }
});

test('promoted bodies carry D\'s approval image; promotion without one is refused', () => {
  for (const id of IDS) {
    const head = readFileSync(`src/render/models/${id}.gen.js`, 'utf8').split('\n', 1)[0];
    const m = head.match(/panel-kit\/promote\.mjs .*approved: (docs\/approvals\/[^)]+)\)/);
    assert.ok(m && existsSync(m[1]), head);
  }
  assert.throws(() => execFileSync('node', ['scripts/panel-kit/promote.mjs', 'fieldhand', '--approved', 'docs/approvals/missing.jpg'], { stdio: 'pipe' }));
});
