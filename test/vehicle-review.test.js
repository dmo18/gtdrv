import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENES, fitCamera, findings, ASPECT } from '../scripts/vehicle-review/frame.mjs';

// Project a local point with a camera { x, y, z, tx, ty, tz, fov } (identity frame).
function ndc(c, p) {
  const f = [c.tx - c.x, c.ty - c.y, c.tz - c.z], fl = Math.hypot(...f);
  const F = f.map((v) => v / fl);
  let R = [F[1] * 0 - F[2] * 1, F[2] * 0 - F[0] * 0, F[0] * 1 - F[1] * 0];
  const rl = Math.hypot(...R); R = R.map((v) => v / rl);
  const U = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]];
  const q = [p[0] - c.x, p[1] - c.y, p[2] - c.z], z = q[0] * F[0] + q[1] * F[1] + q[2] * F[2];
  const tv = Math.tan((c.fov * Math.PI) / 360);
  return [(q[0] * R[0] + q[1] * R[1] + q[2] * R[2]) / (z * tv * ASPECT), (q[0] * U[0] + q[1] * U[1] + q[2] * U[2]) / (z * tv)];
}

const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

test('fitted review cameras keep every corner of a box truck and a bike in frame', () => {
  for (const box of [{ min: [-3.9, 0.2, -1.3], max: [3.9, 3.3, 1.3], m: I }, { min: [-1.06, 0.25, -0.28], max: [1.05, 1.15, 0.28], m: I }]) {
    for (const sc of SCENES.filter((s) => !s.chase)) {
      const c = fitCamera(sc, box);
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < 8; i++) {
        const [x, y] = ndc(c, [i & 1 ? box.max[0] : box.min[0], i & 2 ? box.max[1] : box.min[1], i & 4 ? box.max[2] : box.min[2]]);
        assert.ok(Math.abs(x) <= 1 && Math.abs(y) <= 1, `${sc.name}: corner at ${x.toFixed(2)}, ${y.toFixed(2)}`);
        lo = Math.min(lo, x, y); hi = Math.max(hi, x, y);
      }
      if (!sc.distance) assert.ok(hi > 0.8, `${sc.name}: vehicle fills the frame (${hi.toFixed(2)})`);
    }
  }
});

test('automatic findings flag defects, budgets and size drift but never pass a verdict', () => {
  const s = {
    build: { checks: { body: { flipped: 3, nan: 0 } } },
    drawn: { production: { tris: 1000, draws: 4 }, candidate: { tris: 2000, draws: 5, source: 'generated-full' } },
    bytes: { production: 1000, candidate: 1200 },
    box: { production: { min: [-2, 0, -1], max: [2, 1.5, 1] }, candidate: { min: [-2.3, 0, -1], max: [2.3, 1.5, 1] } },
    gates: { verdict: 'reject', fails: ['classification: no CATEGORY'], warns: [] },
  };
  const f = findings(s, 'car');
  assert.ok(f.some((x) => x.level === 'defect' && /normals/.test(x.text)));
  assert.ok(f.some((x) => x.level === 'defect' && /category gate/.test(x.text)));
  assert.ok(f.some((x) => x.level === 'flag' && /2\.00x/.test(x.text)));
  assert.ok(f.some((x) => x.level === 'flag' && /draw calls/.test(x.text)));
  assert.ok(f.some((x) => x.level === 'flag' && /length/.test(x.text)));
  assert.ok(f.every((x) => x.level === 'defect' || x.level === 'flag'));
});
