import test from 'node:test';
import assert from 'node:assert/strict';
import { createVehicle, collideVehicles } from '../src/entities/vehicle.js';
import { loadAuthored, authoredParts } from '../src/render/authored.js';
import { createVehicleMesh, updateVehicleMesh, setVehicleLod, setVehicleNearLevel,
  stepVehicleFade, setHeroDetail, labEntry, noteVehicleHit } from '../src/render/vehiclemesh.js';

test('a collision during a distance fade always leaves a visible body from the same car', async () => {
  await loadAuthored('sedan');
  const v = createVehicle('sedan', 0, 0, 0);
  const other = createVehicle('sedan', -v.spec.length + 0.2, 0, 0);
  other.vx = 15;
  const mesh = createVehicleMesh(v.spec, v.color), u = mesh.userData;
  const levels = labEntry(v.spec);
  setHeroDetail(true);
  try {
    updateVehicleMesh(mesh, v);
    stepVehicleFade(mesh, 1 / 60);
    for (let i = 0; i < 90; i++) {
      if (i === 3) {
        assert.ok(collideVehicles(other, v));
        noteVehicleHit(mesh, -1, 0, 0, 12);
      }
      u.heroNear = i >= 12 && i < 40;
      setVehicleNearLevel(mesh, i < 10 || i > 40 ? 1 : 0);
      setVehicleLod(mesh, i >= 50 && i < 58);
      updateVehicleMesh(mesh, v);
      stepVehicleFade(mesh, 1 / 60);
      assert.ok(u.body.visible || u.bodyMid.visible || u.far.visible);
      assert.equal(u.body.geometry, u.heroNear ? authoredParts('sedan').body : levels.near);
      assert.equal(u.bodyMid.geometry, levels.mid);
      assert.equal(u.far.geometry, levels.far);
    }
  } finally { setHeroDetail(false); }
});
