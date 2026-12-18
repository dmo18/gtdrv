// The Blender hero head (scripts/blender/hero_head.py, approved by D): it
// decodes, sits on the head bone inside the skull's reach, and is on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPerson, HEAD_STYLE } from '../src/render/personbody.js';
import { resolveLook } from '../src/render/personmesh.js';
import { outfitLook } from '../src/core/shopstock.js';

const look = resolveLook(outfitLook('street'));

test('the Blender head is on', () => {
  assert.equal(HEAD_STYLE.sculpt, true);
});

test('the Blender head decodes onto the head bone within budget', () => {
  HEAD_STYLE.sculpt = false;
  const plain = buildPerson(look, false).userData.triangles;
  HEAD_STYLE.sculpt = true;
  try {
    const g = buildPerson(look, false);
    const extra = g.userData.triangles - plain;
    assert.ok(extra > 0 && extra < 2200, `head adds ${extra} triangles`);
    const p = g.attributes.position.array, si = g.attributes.skinIndex.array;
    let n = 0;
    for (let v = 0; v < p.length / 3; v++) {
      if (si[v * 4] !== 2) continue; // the head bone
      n++;
      assert.ok(Number.isFinite(p[v * 3]) && Math.abs(p[v * 3 + 2]) < 0.2 && p[v * 3 + 1] > 1.45 && p[v * 3 + 1] < 1.95, 'head vertex in place');
    }
    assert.ok(n > 1000);
    const idx = g.index.array;
    for (let i = 0; i < idx.length; i++) assert.ok(idx[i] < p.length / 3);
  } finally {
    HEAD_STYLE.sculpt = true;
  }
});
