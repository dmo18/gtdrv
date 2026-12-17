// The cockpit hands (render/fphands.js): rounded fists on the rim that turn
// with the wheel, forearms that bend toward the elbows, within budget.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildHands } from '../src/render/fphands.js';

const R = 0.185, RIM = 0.024;
const centroid = (arr, i0, n) => {
  let x = 0, y = 0;
  for (let i = i0; i < i0 + n; i++) { x += arr[i * 3]; y += arr[i * 3 + 1]; }
  return [x / n, y / n];
};

test('hands: one draw, at most 340 triangles, finite vertices, on the rim', () => {
  const h = buildHands(R, RIM);
  assert.equal(h.group.children.length, 1);
  assert.ok(h.tris > 200 && h.tris <= 340, `${h.tris} triangles`);
  const pa = h.mesh.geometry.attributes.position.array;
  assert.ok(pa.every(Number.isFinite));
  const [i0, n] = h.left;
  const [x, y] = centroid(pa, i0, n);
  // The left fist sits at 9 o'clock, just outside the rim's center line.
  assert.ok(x < -R + 0.01 && x > -R - 0.06 && Math.abs(y) < 0.03, `left fist at ${x.toFixed(3)}, ${y.toFixed(3)}`);
});

test('hands: turn with the wheel; forearms keep their length and stay low', () => {
  const h = buildHands(R, RIM);
  const pa = h.mesh.geometry.attributes.position.array;
  const [i0, n] = h.left;
  const a0 = centroid(pa, i0, n);
  const last = pa.length / 3 - 1; // a vertex of the right forearm's elbow ring
  const e0 = [pa[last * 3], pa[last * 3 + 1]];
  h.setWheel(90);
  const a1 = centroid(pa, i0, n);
  const turned = (Math.atan2(a0[1], a0[0]) - Math.atan2(a1[1], a1[0])) * 180 / Math.PI;
  assert.ok(Math.abs(turned - 90) < 1, `left fist turned ${turned.toFixed(1)} degrees clockwise`);
  const e1 = [pa[last * 3], pa[last * 3 + 1]];
  // The right hand drops to 6 o'clock side; its elbow stays below the wheel center and moves less than the hand.
  assert.ok(e1[1] < 0, `right elbow below the hub (${e1[1].toFixed(3)})`);
  assert.ok(Math.hypot(e1[0] - e0[0], e1[1] - e0[1]) < 0.2, 'elbow moved a little');
  h.setWheel(0);
  const a2 = centroid(pa, i0, n);
  assert.ok(Math.hypot(a2[0] - a0[0], a2[1] - a0[1]) < 1e-6, 'back at rest');
});
