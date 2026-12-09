// The Miami Beach Art Deco kit (src/render/buildings.js decoSides, the
// deco palette in src/render/miamilook.js): street sides found by the
// roads in front of a box's open run, accents never the wall's own hue.
import test from 'node:test';
import assert from 'node:assert/strict';
import { decoSides, sidesOf } from '../src/render/buildings.js';
import { lookOf } from '../src/render/miamilook.js';

// One east-west road 12 m wide along z = 30, a box south of nothing and a
// second box hiding half of the first one's west side.
function fakeCity(boxes) {
  const nodes = [{ x: -100, z: 30 }, { x: 100, z: 30 }];
  const edges = [{ id: 0, a: 0, b: 1, ux: 1, uz: 0, width: 12, length: 200 }];
  return {
    nodes, edges,
    edgesNear: (x, z, r, out) => { out.length = 0; if (Math.abs(z - 30) < r + 6) out.push(0); return out; },
    inBuilding: (x, z) => boxes.some((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1),
  };
}

test('deco kit: the side over the road faces the street, a hidden run is cut', () => {
  const b = { x0: 0, z0: 0, x1: 20, z1: 18, h: 12, street: 0 };
  const cover = { x0: -6, z0: 0, x1: 0, z1: 9 };
  const runs = new Float32Array(8);
  const m = decoSides(fakeCity([b, cover]), b, runs);
  assert.equal(m & 15, 2, 'only the south side faces the road');
  assert.equal((m >> 4) & 15, 2, 'and it is the main one');
  const sides = sidesOf(b.x0, b.z0, b.x1, b.z1);
  const w = sides.findIndex((s) => s.m === 4);
  assert.ok(runs[2 * w + 1] - runs[2 * w] < 18 && runs[2 * w + 1] - runs[2 * w] >= 6, 'the west run stops at the box in front');
  assert.ok((m >> 8) & 2 && (m >> 8) & 1, 'south and north are in the open');
});

test('deco palette: pastel walls with an accent of another hue', () => {
  const city = { map: 'miami', placeOf: () => 'Miami Beach' };
  for (let i = 1; i < 200; i++) {
    // (A box in the Art Deco district: Ocean Drive at 10th Street.)
    const L = lookOf(city, { x0: 4900, z0: -300, x1: 4920, z1: -280, h: 12, style: 'stucco', color: 0, tint: 0, vseed: i * 7919, street: 0, block: -1 });
    assert.ok(L.deco && Number.isInteger(L.accent) && Number.isInteger(L.accent2));
    assert.notEqual(L.accent, L.tint);
    const lum = ((L.tint >> 16) & 255) + ((L.tint >> 8) & 255) + (L.tint & 255);
    assert.ok(lum > 520, 'a pastel wall');
  }
});
