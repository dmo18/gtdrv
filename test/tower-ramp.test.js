// A lifeguard tower's ramp is solid (D 2026-12-31: "solid surfaces are not
// solid"): only the cabin on its posts had a shape, so a car drove up the
// drawn ramp into the tower. Both makers of a prop's shapes carry it: the
// lot layer (collision.js addLotSolids) and propsolid.js propShapes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCollisionWorld, addLotSolids } from '../src/world/collision.js';
import { propShapes, PROP_SOLIDS } from '../src/world/propsolid.js';
import { createVehicle, stepVehicle } from '../src/entities/vehicle.js';

for (const heading of [0, Math.PI / 2, 0.7]) {
  test(`a car driven at the ramp of a tower facing ${heading.toFixed(1)} stops at its foot`, () => {
    const col = createCollisionWorld();
    const feat = { kind: 'lifeguard', x: 100, z: 50, heading, l: 3.4, w: 3.2, h: 3.7, solid: true };
    assert.ok(addLotSolids(col, [feat], 1) >= 2, 'the cabin and the ramp');
    // From 20 m behind the tower (the ramp's side), straight at it.
    const c = Math.cos(heading), s = Math.sin(heading);
    const v = createVehicle('sedan', 100 - c * 20, 50 - s * 20, heading);
    for (let t = 0; t < 300; t++) stepVehicle(v, { throttle: 1, brake: 0, steer: 0 }, 1 / 60, { collision: col, city: null, time: 0 });
    const along = (v.x - 100) * c + (v.z - 50) * s, nose = along + v.spec.length / 2;
    // The ramp's foot is 5.9 m behind the tower's middle.
    assert.ok(nose < -5.9 + 0.35, `the nose is ${(nose + 5.9).toFixed(2)} m past the ramp's foot`);
  });
}

test('both shape makers give the ramp the same place', () => {
  const list = [];
  propShapes('lifeguard', 0, 0, 0, 0, list, { heading: 0, l: 3.4, w: 3.2 });
  assert.equal(list.length, 2);
  const m = PROP_SOLIDS.lifeguard.more[0];
  assert.ok(Math.abs((list[1].x0 + list[1].x1) / 2 - m[0]) < 1e-9 && Math.abs(list[1].x1 - list[1].x0 - m[2]) < 1e-9);
});
