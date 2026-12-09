// Car bodies built ahead while the load waits on the texture worker
// (game.js 'Painting textures', render/vehiclemesh.js prebuildBody): the
// same cached geometry a later createVehicleMesh uses, built once.
import test from 'node:test';
import assert from 'node:assert/strict';
import { prebuildBody, createVehicleMesh } from '../src/render/vehiclemesh.js';
import { VEHICLE_SPECS } from '../src/entities/vehicle.js';

test('a prebuilt body is built once and is the one the car mesh uses', () => {
  const spec = VEHICLE_SPECS.police;
  assert.equal(prebuildBody(spec), true);
  assert.equal(prebuildBody(spec), false);
  assert.equal(prebuildBody(null), false);
  const a = createVehicleMesh(spec, 0x222222);
  const b = createVehicleMesh(spec, 0x222222);
  let ga = null, gb = null;
  a.traverse((o) => { if (!ga && o.isMesh) ga = o.geometry; });
  b.traverse((o) => { if (!gb && o.isMesh) gb = o.geometry; });
  assert.ok(ga && ga === gb, 'both cars share the prebuilt body geometry');
});
