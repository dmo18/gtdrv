// Swimming pools from the map (data.pools, scripts/fetch-pools.mjs):
// city.pools, city.roofPools, and lot features kept out of the water.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { dressLot, clearWalkways } from '../src/world/lots.js';

const data = JSON.parse(fs.readFileSync(new URL('../src/world/data/miami-beach.json', import.meta.url), 'utf8'));
const city = createMiamiCity(data, { region: 'miami-beach' });

test('pools: the region reads the map pools, inside its crop', () => {
  assert.ok(Array.isArray(data.pools) && data.pools.length > 100, `data pools ${data.pools && data.pools.length}`);
  assert.ok(city.pools.length > 100, `city pools ${city.pools.length}`);
  const c = data.crop;
  for (const q of city.pools) {
    const cx = (q.x0 + q.x1) / 2, cz = (q.z0 + q.z1) / 2;
    assert.ok(cx >= c.x0 && cx <= c.x1 && cz >= c.z0 && cz <= c.z1);
    assert.ok(q.x1 > q.x0 && q.z1 > q.z0);
  }
});

test('pools: a roof pool sits inside its box, on a box 4 m or taller', () => {
  assert.ok(city.roofPools.size > 5, `roof pools ${city.roofPools.size}`);
  for (const [b, q] of city.roofPools) {
    assert.equal(q.roof, b);
    assert.ok(b.h >= 4);
    const cx = (q.x0 + q.x1) / 2, cz = (q.z0 + q.z1) / 2;
    assert.ok(cx > b.x0 && cx < b.x1 && cz > b.z0 && cz < b.z1);
  }
});

test('pools: no lot feature stands in a ground pool', () => {
  let checked = 0;
  for (const lot of city.lots) {
    const near = city.pools.filter((q) => !q.roof && q.x1 > lot.x0 && q.x0 < lot.x1 && q.z1 > lot.z0 && q.z0 < lot.z1);
    if (!near.length) continue;
    const f = clearWalkways(city, lot, dressLot(city, lot, []));
    for (const q of f) for (const P of near) assert.ok(!(q.x > P.x0 && q.x < P.x1 && q.z > P.z0 && q.z < P.z1), `feature ${q.kind} in a pool`);
    if (++checked > 60) break;
  }
  assert.ok(checked > 10, `lots by a pool ${checked}`);
});

test('map trees: palms and trees from the map stand in the city, off parking lots and roads', () => {
  const T = city.furniture.filter((f) => f.osm);
  assert.ok(T.length > 500, `map trees ${T.length}`);
  for (const f of T) {
    assert.equal(f.type, f.osm === 1 ? 'palmtree' : 'streettree');
    // (Settling off the road can nudge a tree up to 2 m, onto a waterfront edge at most.)
    assert.ok(!['carpark', 'works', 'beach', 'site', 'airfield'].includes(city.lotTypeAt(f.x, f.z)), `tree in a ${city.lotTypeAt(f.x, f.z)}`);
  }
  assert.ok(T.some((f) => f.osm === 1) && T.some((f) => f.osm === 2));
});
