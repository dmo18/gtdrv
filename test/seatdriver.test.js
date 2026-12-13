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
  d.update({ kind: 'plane', mesh: { userData: { rig: {} } } }, false);
  assert.equal(d.holder.visible, false);
  assert.equal(d.holder.parent, null);
});

test('seat driver sits at a boat\'s helm, on the hull itself (D 2026-12-13)', async () => {
  const THREE = await import('three');
  const { boatHelm, BOAT_HELM } = await import('../src/render/seatdriver.js');
  const { BOAT_SPECS } = await import('../src/entities/boat.js');
  for (const spec of Object.values(BOAT_SPECS)) {
    const h = boatHelm(spec);
    assert.equal(h, BOAT_HELM[spec.hull], spec.id + ' has its own helm');
    assert.ok(Math.abs(h.x) < spec.length / 2 && Math.abs(h.z) < spec.width / 2, spec.id + ' helm inside the hull');
  }
  const d = createSeatDriver({});
  const hull = new THREE.Group();
  const boat = { kind: 'boat', spec: BOAT_SPECS.speedboat, mesh: hull, steer: 0 };
  d.update(boat, false);
  assert.equal(d.holder.parent, hull);
  assert.equal(d.holder.visible, true);
  assert.equal(d.holder.position.x, BOAT_HELM.runabout.x);
  d.update(boat, true); // eye level: the cockpit view hides it
  assert.equal(d.holder.visible, false);
  d.update(null, false);
  assert.equal(d.holder.parent, null);
});

test('driving pose: hips low in a car seat, thighs near level, back reclined', async () => {
  const { poseAtWheel, DRIVE_DROP } = await import('../src/render/seatdriver.js');
  const j = () => ({ rotation: { x: 0, y: 0, z: 0 }, position: { x: 0, y: 0, z: 0 } });
  const P = { body: j(), torso: j(), head: j(), legL: j(), legR: j(), kneeL: j(), kneeR: j(), armL: j(), armR: j(), elbowL: j(), elbowR: j(), az: 0.2 };
  poseAtWheel(P, 0);
  assert.ok(DRIVE_DROP > 0);
  assert.equal(P.body.position.y, -0.35 - DRIVE_DROP);
  assert.ok(P.legL.rotation.z > 1.2 && P.legR.rotation.z > 1.2, 'thighs forward, near level');
  assert.ok(P.torso.rotation.z > 0, 'reclined');
});
