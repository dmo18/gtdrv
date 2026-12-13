import test from 'node:test';
import assert from 'node:assert/strict';
import { createVehicle } from '../src/entities/vehicle.js';
import { sanitizeGarage } from '../src/core/garage.js';
import { codeFinish, defaultLook } from '../src/core/custom.js';
import { createVehicleMesh } from '../src/render/vehiclemesh.js';
import { applyLook } from '../src/render/vehiclemats.js';
import { PARKED_MIX } from '../src/systems/parked.js';

for (const [id, district, finish] of [['vesper', 'beach', 4], ['outlaw', 'midtown', 1], ['solstice', 'beach', 0]]) {
  test(id + ' can park, survive a garage save and recover its factory finish', () => {
    assert.ok(PARKED_MIX[district].includes(id));
    const car = createVehicle(id, 10, 20);
    assert.equal(car.spec.id, id);
    const record = { spec: id, x: car.x, z: car.z, heading: 0, health: 1, color: car.color };
    assert.deepEqual(sanitizeGarage([record]), [record]);
    const mesh = createVehicleMesh(car.spec, record.color);
    assert.equal(codeFinish(mesh.userData.color), finish);
    applyLook(mesh, { ...defaultLook(), paint: 1, finish: 2 }, record.color);
    assert.equal(codeFinish(mesh.userData.color), 2);
    applyLook(mesh, defaultLook(), record.color);
    assert.equal(codeFinish(mesh.userData.color), finish);
  });
}
