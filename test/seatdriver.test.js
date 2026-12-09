import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seatPoint, createSeatDriver, SEAT_EYE_UP, SEAT_HEAD_TOP, SEAT_ROOF_CLEAR } from '../src/render/seatdriver.js';

test('seat point sits the figure under the cockpit eye in an open car', () => {
  const s = seatPoint({ x: -0.3, y: 1.2, z: -0.34 }, null, {});
  assert.ok(Math.abs(s.y - (1.2 - SEAT_EYE_UP)) < 1e-9);
  assert.equal(s.z, -0.34);
  assert.ok(s.x > -0.3, 'origin ahead of the eye');
});

test('seat point keeps the head under a low roof', () => {
  const s = seatPoint({ x: -0.3, y: 1.0, z: -0.34 }, 1.25, {});
  assert.ok(s.y + SEAT_HEAD_TOP <= 1.25 - SEAT_ROOF_CLEAR + 1e-9);
});

test('seat driver stays off without a car and on foot', () => {
  const d = createSeatDriver({});
  d.update(null, false);
  assert.equal(d.holder.visible, false);
  d.update({ kind: 'boat', mesh: { userData: { rig: {} } } }, false);
  assert.equal(d.holder.visible, false);
  assert.equal(d.holder.parent, null);
});
