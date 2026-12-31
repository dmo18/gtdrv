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

test('generated seat backs move behind the seated driver (starter car)', async () => {
  const { decodeModel } = await import('../src/render/authored.js');
  const { VEHICLE_SPECS } = await import('../src/entities/vehicle.js');
  const { seatsBehindDriver, SEAT_RGB, SEAT_BEHIND_EYE } = await import('../src/render/carinterior.js');
  const m = await import('../src/render/models/baywood-grand.gen.js');
  const model = decodeModel(m.HEAD, m.DATA);
  const spec = VEHICLE_SPECS['baywood-grand'];
  const a = model.body.attributes, p = a.position.array, c = a.color.array;
  const frontSeat = () => {
    let f = -Infinity;
    for (let i = 0; i < a.position.count; i++) {
      if (Math.abs(c[i * 3] - SEAT_RGB[0]) < 0.004 && Math.abs(c[i * 3 + 1] - SEAT_RGB[1]) < 0.004 && Math.abs(c[i * 3 + 2] - SEAT_RGB[2]) < 0.004) f = Math.max(f, p[i * 3]);
    }
    return f;
  };
  // V5 starter: seat backs ahead of the eye, moved back. V6 starter (2026-12-17): built behind it, left alone.
  const ahead = frontSeat() > spec.eye.x - SEAT_BEHIND_EYE + 1e-3;
  const shift = seatsBehindDriver(spec, model);
  assert.ok(ahead ? shift < 0 : shift === 0);
  assert.ok(frontSeat() <= spec.eye.x - SEAT_BEHIND_EYE + 1e-3, 'seat front face behind the driver');
  assert.equal(seatsBehindDriver(spec, model), 0, 'once per model');
});

test('driver arms: the two-bone reach lands the palm on the grip, elbows bent', async () => {
  const { armReach, ARM_UPPER, ARM_LOWER, GRIP } = await import('../src/render/seatdriver.js');
  const out = { a: 0, e: 0 };
  for (const down of [GRIP.down - GRIP.lift, GRIP.down, GRIP.down + GRIP.lift]) {
    armReach(GRIP.fwd, down, out);
    // Forward kinematics: hanging bone (0, -1) turned by a, then the forearm by a + e.
    const ex = Math.sin(out.a) * ARM_UPPER, ey = -Math.cos(out.a) * ARM_UPPER;
    const hx = ex + Math.sin(out.a + out.e) * ARM_LOWER, hy = ey - Math.cos(out.a + out.e) * ARM_LOWER;
    assert.ok(Math.abs(hx - GRIP.fwd) < 1e-6 && Math.abs(hy + down) < 1e-6, `palm at ${hx.toFixed(3)}, ${hy.toFixed(3)}`);
    assert.ok(out.e > 0.8 && out.e < 1.8, `elbow bent ${out.e.toFixed(2)} rad`);
    assert.ok(out.a > 0.3 && out.a < 1.0, `upper arm forward ${out.a.toFixed(2)} rad`);
  }
  // Out of reach: the arm goes straight toward the target, no NaN.
  armReach(2, 0, out);
  assert.ok(Number.isFinite(out.a) && out.e < 0.05);
});

test('a seat under no roof slides to the nearest place under one, and sinks under a low one', async () => {
  const { fitUnderRoof, FIT_CLEAR, FIT_DROP } = await import('../src/render/seatdriver.js');
  // A flat roof at 1.6 m from x = 0 to 2: a seat inside is left alone.
  const roof = (lo, hi, h) => (x, y) => (x >= lo && x <= hi && h >= y ? h : null); // nothing over a point above the roof
  let s = fitUnderRoof({ x: 1, y: 0.1, z: -0.4 }, roof(0, 2, 1.6));
  assert.deepEqual(s, { x: 1, y: 0.1, z: -0.4 });
  // The roof starts ahead of the head (a short cab): the seat slides forward, no further than needed.
  s = fitUnderRoof({ x: 0.2, y: 0.1, z: -0.4 }, roof(0, 2, 1.6));
  assert.ok(s.x > 0.32 && s.x < 0.41, `slid under the roof (${s.x})`);
  assert.equal(s.y, 0.1);
  // A roof lower than the crown: the seat sinks until the crown clears it.
  s = fitUnderRoof({ x: 1, y: 0.3, z: -0.4 }, roof(0, 2, 1.6));
  assert.ok(Math.abs(s.y + 1.34 - (1.6 - FIT_CLEAR)) < 1e-9, "the crown (1.34 m over the seat) just under the roof");
  // Nothing fits (no roof within reach, or far too low): the seat stays as asked.
  assert.deepEqual(fitUnderRoof({ x: 5, y: 0.1, z: 0 }, roof(0, 2, 1.6)), { x: 5, y: 0.1, z: 0 });
  assert.deepEqual(fitUnderRoof({ x: 1, y: 0.3 + FIT_DROP, z: 0 }, roof(0, 2, 1.6)), { x: 1, y: 0.3 + FIT_DROP, z: 0 });
});
