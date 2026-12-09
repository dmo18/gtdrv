// The Miami building look (src/render/miamilook.js): pure, seeded, by
// neighborhood; the procedural island keeps its own look.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lookOf, unit } from '../src/render/miamilook.js';

const city = (place) => ({ map: 'miami', placeOf: () => place });
const bld = (h, style = 'office', vseed = 12345) => ({ x0: 0, z0: 0, x1: 20, z1: 20, h, style, color: 0x808080, tint: 0x808080, vseed, street: 2, block: 1 });

test('the island keeps its own look', () => {
  assert.equal(lookOf({ placeOf: () => 'Brickell' }, bld(80)), null);
  assert.equal(lookOf(null, bld(80)), null);
});

test('the look is the same every time for a building', () => {
  const c = city('Little Havana');
  const a = lookOf(c, bld(9, 'brick', 777));
  const b = lookOf({ ...c }, { ...bld(9, 'brick', 777) });
  assert.deepEqual({ ...a }, { ...b });
  assert.ok(unit(5, 1) >= 0 && unit(5, 1) < 1);
});

test('neighborhoods get their own styles', () => {
  const styles = (place, h, base = 'office') => {
    const s = new Set();
    for (let i = 1; i < 200; i++) s.add(lookOf(city(place), bld(h, base, i * 7919)).style);
    return s;
  };
  const brickell = styles('Brickell', 90);
  assert.ok(brickell.has('glass') && brickell.has('stucco'), 'glass and white condo towers');
  assert.ok(!brickell.has('havana'));
  const havana = styles('Little Havana', 9, 'brick');
  assert.ok(havana.has('havana'), 'arched low-rise stucco');
  assert.ok(!havana.has('brick'));
  // Art Deco only in the historic district (Ocean Drive, Collins and
  // Washington Avenue, 5th to 23rd Street) or where the map's tags say so;
  // elsewhere on Miami Beach a low building is plain stucco.
  const at = (b, x, z) => Object.assign(b, { x0: x, z0: z, x1: x + 20, z1: z + 20 });
  const beach = [...Array(50).keys()].map((i) => lookOf(city('Miami Beach'), at(bld(12, 'stucco', i + 1), 4900, -300)));
  assert.ok(beach.every((L) => L.deco && L.style === 'stucco'), 'deco in the historic district');
  const west = [...Array(50).keys()].map((i) => lookOf(city('Miami Beach'), at(bld(12, 'stucco', i + 1), 3900, -1200)));
  assert.ok(west.every((L) => !L.deco), 'no deco kit west of the district');
  const tagged = lookOf(city('Miami Beach'), Object.assign(at(bld(12, 'stucco', 3), 3900, -1200), { tags: { a: 1 } }));
  assert.ok(tagged.deco, 'building:architecture=art_deco anywhere on the beach');
  const mimo = [...Array(20).keys()].map((i) => lookOf(city('Miami Beach'), at(bld(30, 'stucco', i + 1), 5600, -3800)));
  assert.ok(mimo.every((L) => L.mimo && L.style === 'stucco' && L.balconies === 2), 'MiMo on Collins at 41st Street');
});

test('the map\'s tags win: wall and roof color, roof shape', () => {
  const b = Object.assign(bld(9, 'stucco', 5), { tags: { c: 0xf8c, rc: 0x822, s: 2, rh: 3 } });
  const L = lookOf(city('Little Havana'), b);
  assert.equal(L.wall, 0xff88cc);
  assert.equal(L.roof, 0x882222);
  assert.equal(L.roofShape, 2);
  assert.equal(L.roofH, 3);
});

test('colors are valid and vary between buildings', () => {
  const seen = new Set();
  for (let i = 1; i < 100; i++) {
    const L = lookOf(city('Shenandoah'), bld(8, 'stucco', i * 104729));
    for (const k of ['wall', 'tint', 'trim', 'roof']) assert.ok(Number.isInteger(L[k]) && L[k] >= 0 && L[k] <= 0xffffff, k);
    seen.add(L.wall);
  }
  assert.ok(seen.size > 20);
});

test('sheds, houses and containers keep their kind', () => {
  const c = city('Dodge Island');
  assert.equal(lookOf(c, bld(8, 'shed', 3)).style, 'shed');
  assert.equal(lookOf(c, bld(6, 'house', 4)).style, 'house');
  assert.equal(lookOf(c, bld(3, 'container', 5)).style, 'container');
});
