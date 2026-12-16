import test from 'node:test';
import assert from 'node:assert/strict';
import { fadeBase, trackedMaterialCount } from '../src/render/vehiclemats.js';
import { createVehicle, collideVehicles } from '../src/entities/vehicle.js';
import { loadAuthored, authoredParts } from '../src/render/authored.js';
import { createVehicleMesh, updateVehicleMesh, setVehicleLod, setVehicleNearLevel,
  stepVehicleFade, setHeroDetail, labEntry, noteVehicleHit, releaseVehicleMesh } from '../src/render/vehiclemesh.js';

test('a collision during a distance fade always leaves a visible body from the same car', async () => {
  await loadAuthored('sedan');
  const v = createVehicle('sedan', 0, 0, 0);
  const other = createVehicle('sedan', -v.spec.length + 0.2, 0, 0);
  other.vx = 15;
  v.color = 0xffbb44;
  const mesh = createVehicleMesh(v.spec, v.color), u = mesh.userData;
  const paint = u.body.material.color.getHex();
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
      for (const part of [u.body, u.bodyMid, u.far]) {
        assert.equal(part.material.color.getHex(), paint, `paint at frame ${i}`);
        assert.ok(fadeBase(part.material).userData.rw.uDmg === fadeBase(u.body.material).userData.rw.uDmg, `shared finish at frame ${i}`);
      }
      assert.ok(u.body.visible || u.bodyMid.visible || u.far.visible);
      assert.ok(u.body.geometry === (u.heroNear ? authoredParts('sedan').body : levels.near), `near body at frame ${i}`);
      assert.ok(u.bodyMid.geometry === levels.mid, `middle body at frame ${i}`);
      assert.ok(u.far.geometry === levels.far, `far body at frame ${i}`);
    }
  } finally { setHeroDetail(false); }
});

for (const id of ['streetbike', 'sportbike']) {
  test(id + ' retains its bright paint and impact state across distance changes', () => {
    const v = createVehicle(id, 0, 0, 0);
    v.color = 0xffccaa;
    const mesh = createVehicleMesh(v.spec, v.color), u = mesh.userData;
    const paint = u.body.material.color.getHex();
    assert.ok(u.bike);
    for (const far of [false, true, false]) {
      if (far) noteVehicleHit(mesh, -1, 0, 0, 12);
      setVehicleLod(mesh, far);
      updateVehicleMesh(mesh, v);
      assert.equal(u.far.material.color.getHex(), paint);
      assert.ok(u.far.material.userData.rw.uDmg === u.body.material.userData.rw.uDmg);
      assert.ok(u.far.material.userData.rw.uHit0 === u.bodyMid.material.userData.rw.uHit0);
    }
  });
}

test('a damaged car gives back its own paint, fade twins and shell when released', async () => {
  await loadAuthored('sedan');
  // One damaged, fading life of a car; shared materials (cracked glass,
  // lamp states, fade twins of shared parts) are cached on first use.
  const life = () => {
    const v = createVehicle('sedan', 0, 0, 0);
    const mesh = createVehicleMesh(v.spec, 0x3366cc);
    updateVehicleMesh(mesh, v);
    v.health = v.spec.health * 0.4;
    noteVehicleHit(mesh, 1, 0, 0, 20);
    for (let i = 0; i < 30; i++) {
      setVehicleLod(mesh, i % 10 < 5);
      updateVehicleMesh(mesh, v);
      stepVehicleFade(mesh, 1 / 60);
    }
    return mesh;
  };
  releaseVehicleMesh(life());
  const before = trackedMaterialCount();
  const mesh = life();
  assert.ok(mesh.userData.ownPaint, 'damage gives the car its own paint');
  assert.ok(trackedMaterialCount() > before, 'the own paint is tracked while the car lives');
  releaseVehicleMesh(mesh);
  assert.equal(mesh.userData.ownPaint, null);
  assert.equal(trackedMaterialCount(), before, 'nothing of the car stays in the material registry');
});
