// Streetwear pieces (render/persongear.js) on the player's outfits.
import test from 'node:test';
import assert from 'node:assert/strict';
import { GEAR_SETS, gearOf, glyphRects, torsoX } from '../src/render/persongear.js';
import { buildPerson } from '../src/render/personbody.js';
import { resolveLook, personGeometry } from '../src/render/personmesh.js';
import { OUTFITS, outfitLook } from '../src/core/shopstock.js';
import { HAIR_STYLES, BUILDS, defaultBody } from '../src/core/charlook.js';

test('persongear: every gear outfit names a known set, and the look carries it to the builder', () => {
  const used = new Set();
  for (const o of OUTFITS) {
    if (!o.look.gear) continue;
    assert.ok(gearOf(o.look.gear), o.id + ': ' + o.look.gear);
    used.add(o.look.gear);
    assert.equal(resolveLook(outfitLook(o.id)).gear, o.look.gear);
  }
  assert.deepEqual([...used].sort(), Object.keys(GEAR_SETS).sort(), 'no set without an outfit');
  assert.equal(resolveLook({}).gear, null);
  assert.equal(resolveLook({ gear: 7 }).gear, null);
  assert.equal(gearOf('__proto__'), null);
  // Two outfits that differ only in gear are two bodies.
  const a = { ...outfitLook('street') }, b = { ...a, gear: 'usa' };
  assert.notEqual(personGeometry(a, 0), personGeometry(b, 0));
});

test('persongear: block glyphs and where prints sit', () => {
  assert.equal(glyphRects('1').length, 7);
  assert.ok(glyphRects('18').every(([u0, v0, u1, v1]) => u1 > u0 && v1 === v0 + 1 && u1 <= 11 && v0 >= 0 && v1 <= 7));
  // Every character a set prints has a glyph.
  for (const id in GEAR_SETS) for (const g of [GEAR_SETS[id].front, GEAR_SETS[id].back]) if (g) for (const ch of g.text) assert.ok(glyphRects(ch).length > 0, id + ': ' + ch);
  assert.deepEqual(glyphRects('?'), []);
  const L = resolveLook(outfitLook('hoops'));
  const set = gearOf('hoops');
  const mid = torsoX(L, set, 1.25, 0, 1), side = torsoX(L, set, 1.25, 0.1, 1);
  assert.ok(mid > 0.11 && mid < 0.15 && side < mid && side > 0.05, `${mid} ${side}`);
  assert.ok(torsoX(L, set, 1.27, 0, -1) < -0.09);
  assert.ok(Number.isFinite(torsoX(L, set, 1.25, 9, 1)));
});

test('persongear: every outfit on every haircut and build adds few triangles and builds the same twice', () => {
  for (const o of OUTFITS) {
    for (const b of BUILDS) {
      const look = resolveLook(outfitLook(o.id, { ...defaultBody(), build: b.id, style: 'afro' }));
      const near = buildPerson(look, false), far = buildPerson(look, true);
      // The player's body is the detailed one (the Blender head, open hands); the pieces add little to it.
      const bare = { ...look, gear: null };
      const extra = near.userData.triangles - buildPerson(bare, false).userData.triangles;
      const extraFar = far.userData.triangles - buildPerson(bare, true).userData.triangles;
      assert.ok(extra >= 0 && extra < 2500, `${o.id} ${b.id}: ${extra} more triangles near`);
      assert.ok(extraFar >= 0 && extraFar < 400, `${o.id} ${b.id}: ${extraFar} more triangles far`);
      assert.ok(far.userData.triangles <= 900, `${o.id} ${b.id} far: ${far.userData.triangles}`); // the hero budget of test/pedanim.test.js
      assert.ok(near.userData.triangles <= 5700, `${o.id} ${b.id}: ${near.userData.triangles}`);
      const p = near.getAttribute('position');
      for (let i = 0; i < p.count * 3; i++) assert.ok(Number.isFinite(p.array[i]), o.id);
    }
  }
  for (const s of HAIR_STYLES) {
    const look = resolveLook(outfitLook('bighoodie', { ...defaultBody(), style: s.id }));
    assert.equal(buildPerson(look, false).userData.triangles, buildPerson(look, false).userData.triangles);
  }
});
