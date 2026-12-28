// Parking lot cars stay off the street (v0.58 traffic audit, seed 2): a
// lot whose box reaches over a slip road's island on 5th Street put a
// pickup on the island at (3969.7, 646.8). A bay by the lot box's edge whose
// car strip touches road, sidewalk or median ground (ground.js baseAt) is
// left empty, in the drawn field and in the collision world alike.
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { bayRooms } from '../src/world/collision.js';
import { lotDressCache, dressLot } from '../src/world/lots.js';
import { createParkedLotField } from '../src/render/parkedfield.js';

const city = regionCity('south-beach');

test('lot cars: no car on the 5th Street island, and only a handful of bays are given up', () => {
  const X = 3969.7, Z = 646.8;
  // (2026-12-27: the real ground there is no parking lot; the field's cars are looked for on one that is, off 41st Street.)
  const LOT = [3800, -3721];
  const f = createParkedLotField(city, {});
  f.update(X, Z, 1, 0, 22);
  for (let k = 0; k < 200; k++) f.step(240, true);
  f.update(X, Z, 1, 0, 22);
  let near = 0, row = 0;
  for (let i = 0; i < f.n; i++) if (Math.hypot(f.x[i] - X, f.z[i] - Z) < 1.5) near++;
  f.update(LOT[0], LOT[1], 1, 0, 22);
  for (let k = 0; k < 200; k++) f.step(240, true);
  f.update(LOT[0], LOT[1], 1, 0, 22);
  for (let i = 0; i < f.n; i++) if (Math.hypot(f.x[i] - LOT[0], f.z[i] - LOT[1]) < 30) row++;
  assert.ok(row >= 1, 'the lot\'s other cars are there: ' + row);
  assert.equal(near, 0, 'a lot car on the island');
  // The rest of the lots keep their cars: of 15,106 bays, 21 had no room before the check.
  const cache = lotDressCache(city, dressLot);
  let bays = 0, open = 0;
  for (const lot of city.lots) {
    if (lot.type !== 'carpark') continue;
    const r = bayRooms(city, cache.get(lot), lot);
    bays += r.fwd.length;
    for (let i = 0; i < r.fwd.length; i++) if (r.fwd[i] > 0 || r.back[i] > 0) open++;
  }
  assert.ok(bays - open <= 30, `${bays - open} of ${bays} bays without room`);
});
