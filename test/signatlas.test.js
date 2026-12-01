// The sign atlas (render/textures.js makeDetails, A1b): every region's
// street name plates and every poster, shop sign and house picture fit,
// so render/props.js never asks for a picture the atlas left out; and a
// picture that is missing anyway draws no sign rather than throwing.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { detailsLayout } from '../src/render/textures.js';
import { regionCity, REGION_IDS } from './regionfixture.js';

test('every region\'s sign set fits the atlas (posters, plates, shop signs)', () => {
  for (const id of [...REGION_IDS, 'island-32']) {
    const names = id === 'island-32' ? Array.from({ length: 32 }, (_, i) => 'Street ' + i) : regionCity(id).streetNames.plates;
    const L = detailsLayout(names);
    assert.equal(L.missed, 0, `${id}: ${L.missed} pictures left out (${names.length} names, ${L.height} px)`);
    for (let i = 0; i < 4; i++) assert.ok(L.rects['poster' + i], `${id} poster${i}`);
    for (let i = 0; i < names.length; i++) assert.ok(L.rects['plate' + i], `${id} plate${i}`);
  }
  // South Beach (27 names) needs the tall atlas.
  assert.equal(detailsLayout(regionCity('south-beach').streetNames.plates).height, 2048);
});

test('a missing atlas picture draws no sign and does not throw', () => {
  const src = fs.readFileSync(new URL('../src/render/props.js', import.meta.url), 'utf8');
  const at = src.indexOf('function sign(D,');
  const body = src.slice(at, src.indexOf('\n}\n', at) + 2);
  const sign = new Function(body + '; return sign;')();
  let walls = 0;
  const D = { wall: () => { walls++; } };
  assert.doesNotThrow(() => sign(D, 0, 0, 0, 1, 0, 1, undefined));
  assert.equal(walls, 0);
  sign(D, 0, 0, 0, 1, 0, 1, { u0: 0, v0: 0, u1: 1, v1: 1 });
  assert.equal(walls, 1);
});
