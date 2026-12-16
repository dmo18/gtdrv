// Fade twins of vehicle materials are let go once no fade asks for them
// (render/vehiclemats.js tickVehicleFades, 0.58 heap): about half of the
// vehicle materials after a two hour soak were unused fade twins.
import test from 'node:test';
import assert from 'node:assert/strict';
import { paintMaterial, fadeMaterial, fadeBase, tickVehicleFades, trackedMaterialCount, FADE_KEEP, FADE_SWEEP } from '../src/render/vehiclemats.js';

test('unused fade twins are released, twins in use are kept, a released twin comes back the same', () => {
  const base = paintMaterial(0x3a7bd5);
  const a = fadeMaterial(base, 3), b = fadeMaterial(base, 5);
  assert.equal(fadeBase(a), base);
  const n0 = trackedMaterialCount();
  let released = 0;
  // b is asked for every frame (a car held at the hide distance); a is not.
  for (let i = 0; i < (FADE_KEEP + 2 * FADE_SWEEP) * 60; i++) {
    fadeMaterial(base, 5);
    released += tickVehicleFades(1 / 60);
  }
  assert.equal(released, 1, 'one twin let go');
  assert.equal(trackedMaterialCount(), n0 - 1);
  assert.equal(fadeMaterial(base, 5), b, 'the twin in use stays');
  const a2 = fadeMaterial(base, 3);
  assert.notEqual(a2, a, 'made again');
  assert.equal(a2.userData.rw.uFade.value, a.userData.rw.uFade.value);
  assert.equal(fadeBase(a2), base);
  assert.equal(trackedMaterialCount(), n0);
});
