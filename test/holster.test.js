// The player's held weapon shows only while in use (render/personmesh.js
// HOLSTER_S): round 6 run shots showed a gray box (the pipe wrench) in the
// hero's right hand with no weapon in use. Other people keep theirs in hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPersonMesh, updatePersonMesh, PERSON_PALETTES, HOLSTER_S } from '../src/render/personmesh.js';
import { createArms } from '../src/core/weapons.js';

const runner = (weapon) => ({
  x: 0, z: 0, px: 0, pz: 0, heading: 0.4, pheading: 0.3, moving: true, speed: 6, stride: 0, act: 'run', life: 'ok',
  arms: createArms(weapon),
});
const shown = (m) => !!(m.userData.person.gun && m.userData.person.gun.visible);

test('hero: no weapon in hand while running and turning, shown while in use and a while after', () => {
  for (const weapon of ['wrench', 'pistol']) {
    const m = createPersonMesh(PERSON_PALETTES[0]);
    m.userData.person.holster = true;
    const w = runner(weapon);
    for (let i = 0; i < 60; i++) { w.stride += 0.2; w.heading += 0.02; updatePersonMesh(m, w, 1); }
    assert.equal(shown(m), false, `${weapon} holstered on the run`);
    w.arms.cool = 0.5; // a swing or a shot
    updatePersonMesh(m, w, 1);
    assert.equal(shown(m), true, `${weapon} in hand while used`);
    w.arms.cool = 0;
    for (let i = 0; i < Math.floor(HOLSTER_S * 60) - 2; i++) updatePersonMesh(m, w, 1);
    assert.equal(shown(m), true, `${weapon} still in hand just after`);
    for (let i = 0; i < 4; i++) updatePersonMesh(m, w, 1);
    assert.equal(shown(m), false, `${weapon} put away ${HOLSTER_S} s after`);
    w.aiming = true;
    updatePersonMesh(m, w, 1);
    assert.equal(shown(m), true, `${weapon} out while aiming`);
  }
});

test('other people keep the weapon they carry in hand', () => {
  const m = createPersonMesh(PERSON_PALETTES[3]);
  const w = runner('pistol');
  for (let i = 0; i < 10; i++) updatePersonMesh(m, w, 1);
  assert.equal(shown(m), true);
});
