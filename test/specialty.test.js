import test from 'node:test';
import assert from 'node:assert/strict';
import { withTire } from '../src/render/carentry.js';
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

for (const id of ['vesper','outlaw','solstice']) test(id + ' loads the Blender body for the player on every tier and uses a reduction of the same body for a parked one on Low', async () => {
  const { loadAuthored, authoredParts } = await import('../src/render/authored.js');
  const { updateVehicleMesh, setHeroDetail, labEntry } = await import('../src/render/vehiclemesh.js');
  const car = createVehicle(id, 0, 0);
  car.driver = 'player';
  const mesh = createVehicleMesh(car.spec);
  const ud = mesh.userData, light = ud.body.geometry;
  await loadAuthored(id);
  const model = authoredParts(id);
  const { body, wheel, glass, lamps } = model;
  const tris = (g) => g.index.count / 3;
  for (const g of [body, wheel, glass, lamps]) {
    assert.ok(tris(g) > 0);
    assert.ok(g.attributes.position.array.every(Number.isFinite));
    g.computeBoundingBox();
  }
  assert.ok(tris(body) + tris(glass) + tris(lamps) + 4 * tris(wheel) < 42000);
  assert.ok(Math.abs(body.boundingBox.max.x - body.boundingBox.min.x - car.spec.length) < 0.05);
  assert.ok(Math.abs(wheel.boundingBox.max.y - car.spec.wheelRadius) < 0.001);
  assert.ok(lamps.boundingBox.min.x < -2 && lamps.boundingBox.max.x > 2);
  setHeroDetail(true);
  try {
    updateVehicleMesh(mesh, car);
    assert.ok(ud.body.geometry === body);
    assert.ok(ud.wheelLevels[0].geometry === withTire(wheel));
    assert.ok(ud.lampLevels[0].geometry === lamps);
  } finally {
    setHeroDetail(false);
  }
  // Low: the car the player drives keeps the Blender body (D 2026-12-30); once left, it is the reduction.
  updateVehicleMesh(mesh, car);
  assert.ok(ud.body.geometry === body);
  car.driver = null;
  updateVehicleMesh(mesh, car);
  const reduced = labEntry(car.spec);
  assert.ok(reduced && reduced.model === model);
  assert.ok(ud.body.geometry !== light && ud.body.geometry === reduced.near);
  assert.ok(tris(reduced.near) > 0 && tris(reduced.near) < tris(body) + tris(glass));
  assert.ok(ud.bodyMid.geometry === reduced.low && ud.far.geometry === reduced.far);
});

test('specialty paint is limited to the factory look on physical materials', async () => {
  const { setPaintQuality, paintMaterial, ownPaintMaterial, releaseMaterial } = await import('../src/render/vehiclemats.js');
  setPaintQuality(true);
  try {
    for (const [id, key] of [['vesper','vesperDetail'], ['outlaw','outlawCherry'], ['solstice','solsticeCoral']]) {
      const car = createVehicle(id, 0, 0);
      const mesh = createVehicleMesh(car.spec, car.color);
      const ud = mesh.userData;
      assert.equal(ud.body.material.customProgramCacheKey(), key);
      assert.notEqual(paintMaterial(ud.color), ud.body.material);
      const damaged = ownPaintMaterial(ud.color, ud.box, car.spec);
      assert.equal(damaged.customProgramCacheKey(), key);
      releaseMaterial(damaged);
      applyLook(mesh, { ...defaultLook(), paint: 1 }, car.color);
      assert.notEqual(ud.body.material.customProgramCacheKey(), key);
    }
  } finally { setPaintQuality(false); }
});

test('only the nearest parked specialty competes for detail, excluding player and traffic', async () => {
  const { parkedSpecialtyIndex } = await import('../src/entities/specialty.js');
  const cars = ['vesper', 'outlaw', 'solstice', 'compact'].map(id => ({ spec: { id }, parked: true }));
  const indices = [2, 1, 0, 3];
  assert.equal(parkedSpecialtyIndex(cars, indices, [4, 4, 25, 1], 4), 1);
  cars[1].parked = false;
  assert.equal(parkedSpecialtyIndex(cars, indices, [-1, 4, 25, 1], 4), 0);
  assert.equal(parkedSpecialtyIndex(cars, indices, [-1, 4, 25, 1], 2), -1);
});
