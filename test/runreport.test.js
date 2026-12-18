// The flag report's vehicle record carries the car's height and what holds
// it up (phone flag 2, 0.58.32: a car "in the air" was judged from the camera alone).
import test from 'node:test';
import assert from 'node:assert/strict';
import { vehicleSnapshot } from '../src/core/runreport.js';

test('vehicleSnapshot: height, drawn height, ramp and flight state', () => {
  const v = { id: 1, kind: 'car', x: 4889.3, z: 231.1, y: 2.27, heading: 1.8, health: 900, speed: 37, stuntRamp: true, air: { on: false }, mesh: { position: { y: 2.31 }, visible: true, userData: {} } };
  const s = vehicleSnapshot(v);
  assert.equal(s.y, 2.3);
  assert.equal(s.meshY, 2.3);
  assert.equal(s.ramp, true);
  assert.equal(s.air, false);
  const g = vehicleSnapshot({ id: 2, kind: 'car', x: 0, z: 0, heading: 0, speed: 0 });
  assert.equal(g.y, 0);
  assert.equal(g.ramp, false);
});
