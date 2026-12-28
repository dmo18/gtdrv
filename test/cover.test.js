// The real ground of Miami Beach (docs/REAL_BUILDINGS.md "The ground").
import test from 'node:test';
import assert from 'node:assert/strict';
import { COVER, coverAt, coverMost } from '../src/world/cover.js';
import { eachRealTree } from '../src/world/realtrees.js';
import { parkDeck } from '../src/world/parkdecks.js';
import { groundOf } from '../src/world/ground.js';
import { placeRealLamps } from '../src/world/reallamps.js';
import { regionCity } from './regionfixture.js';
import { beachLife, BK } from '../src/world/beachlife.js';
import { clearWalkways, dressLot } from '../src/world/lots.js';

const city = regionCity('south-beach');

test('cover: known places have the right ground', () => {
  assert.equal(coverMost(5160, -520, 5220, -440), COVER.sand, 'the beach at 12th Street');
  assert.equal(coverMost(5036, -560, 5050, -520), COVER.lawn, 'Lummus Park');
  assert.ok(coverAt(-500, -500) === undefined || coverAt(-500, -500) < 8);
});

test('cover: the trees are the scan\'s, off the roads and out of the buildings', () => {
  let all = 0, palms = 0;
  eachRealTree((x, z, h, palm) => { all++; if (palm) palms++; assert.ok(h > 2 && h < 32); });
  assert.ok(all > 25000 && palms > 8000, `${all} trees, ${palms} palms`);
  let n = 0, bad = 0;
  for (const f of city.furniture) {
    if (!(f.h > 0)) continue;
    if (++n % 7 === 0 && (city.onRoad(f.x, f.z) || city.inBuilding(f.x, f.z))) bad++;
  }
  assert.ok(n > 25000, `${n} planted`);
  assert.ok(bad * 7 < n * 0.005, `${bad} of ${n / 7 | 0} on a road or in a building`);
});

test('cover: the real garages are open decks and other buildings are not', () => {
  const decks = new Set();
  for (const b of city.buildings) if (parkDeck(b.fp, b.h)) decks.add(b.fp);
  assert.ok(decks.size >= 20, `${decks.size} garages`);
  assert.equal(parkDeck(1, 20), 0);
});

test('cover: bus shelters stand by the street, facing it', () => {
  const s = city.furniture.filter((f) => f.type === 'shelter');
  assert.ok(s.length >= 30, `${s.length} shelters`);
  const near = [];
  let ok = 0;
  for (const f of s) {
    city.edgesNear(f.x, f.z, 12, near);
    for (const id of near) {
      const e = city.edges[id], a = city.nodes[e.a], o = (f.x - a.x) * -e.uz + (f.z - a.z) * e.ux - (e.off || 0);
      if (Math.cos(f.rot) * e.uz * Math.sign(o) - Math.sin(f.rot) * e.ux * Math.sign(o) > 0.9) { ok++; break; }
    }
  }
  assert.ok(ok > s.length * 0.8, `${ok} of ${s.length}`);
});

test('streets: a divided road with measured curbs keeps its real median (Alton Road south of 5th Street)', () => {
  const G = groundOf(city);
  for (const [ax, az, bx, bz] of [[4041, 822, 4049, 814], [4059, 851, 4068, 845], [4105, 926, 4115, 920]]) {
    // Between the two carriageways' own lines there is raised ground, and road on each line.
    let median = 0;
    for (let f = 0.2; f <= 0.8; f += 0.05) if (G.baseAt(ax + (bx - ax) * f, az + (bz - az) * f) === 3) median++;
    assert.ok(median >= 2, `median between ${ax}, ${az} and ${bx}, ${bz}`);
    assert.ok(city.onRoad(ax, az) && city.onRoad(bx, bz));
  }
  for (const e of city.edges) {
    if (!e.curbs || !(e.median > 0)) continue;
    assert.ok(e.median >= 1.5, `${e.name} ${e.id}`);
    assert.ok(e.pair >= 0 && !e.bridge);
  }
});

test('street lights: the listed ones stand by the curb, none of the made-up ones beside them', () => {
  const lamps = city.props.filter((p) => p.type === 'lamp'), real = lamps.filter((p) => p.real);
  assert.ok(real.length > 200, `${real.length} real lights`);
  assert.ok(real.every((p) => groundOf(city).baseAt(p.x, p.z) !== 1 && !city.inBuilding(p.x, p.z)), 'off the road, out of buildings');
  let near = 0;
  for (const r of real) if (lamps.some((p) => !p.real && Math.hypot(p.x - r.x, p.z - r.z) < 6)) near++;
  assert.ok(near < real.length * 0.05, `${near} with a made-up lamp beside them`);
});

test('street lights: a city without listed ones keeps its own', () => {
  const props = [{ type: 'lamp', x: 0, z: 0 }];
  assert.deepEqual(placeRealLamps(city, props, (i) => i, () => undefined, []), { placed: 0, removed: 0 });
  assert.equal(props.length, 1);
});

test('beach plants and boardwalks stand on sand or green, never on paving; the real dunes have their grass', () => {
  let dune = 0;
  for (const i of beachLife(city)) {
    if (i.k !== BK.tuft && i.k !== BK.oats && i.k !== BK.walk) continue;
    const k = coverAt(i.x, i.z);
    assert.ok(k === COVER.sand || k === COVER.lawn || k === COVER.planting, `kind ${i.k} on ground ${k} at ${i.x.toFixed(1)}, ${i.z.toFixed(1)}`);
    if (k === COVER.planting) dune++;
  }
  assert.ok(dune > 1000, `${dune} on the dunes`);
});

test('a pool on the ground has a wall all round it: no car drives over the water', () => {
  let pools = 0;
  for (const P of city.pools) {
    if (P.roof) continue;
    pools++;
    // Out from the middle on each side: a wall, a building, or no lot to drive on (past the pool beside it, if any).
    const cx = (P.x0 + P.x1) / 2, cz = (P.z0 + P.z1) / 2;
    const lots = city.lots.filter((l) => l.x1 > cx - 60 && l.x0 < cx + 60 && l.z1 > cz - 60 && l.z0 < cz + 60);
    const walls = [];
    for (const lot of lots) for (const f of clearWalkways(city, lot, dressLot(city, lot, []))) if (f.plain && f.solid) walls.push(f);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      let shut = false, t = 0;
      for (; !shut && t < 50; t += 0.2) {
        const x = cx + dx * t, z = cz + dz * t;
        shut = walls.some((f) => (f.heading ? Math.abs(f.x - x) < 0.2 && Math.abs(f.z - z) <= f.l / 2 : Math.abs(f.z - z) < 0.2 && Math.abs(f.x - x) <= f.l / 2))
          || city.inBuilding(x, z) || !lots.some((l) => x >= l.x0 && x < l.x1 && z >= l.z0 && z < l.z1);
        if (!shut) assert.ok(!city.onRoad(x, z), `open side of the pool at ${cx.toFixed(1)}, ${cz.toFixed(1)} toward ${dx}, ${dz}`);
      }
      assert.ok(shut, `open side of the pool at ${cx.toFixed(1)}, ${cz.toFixed(1)} toward ${dx}, ${dz}`);
    }
  }
  assert.ok(pools > 100, `${pools} pools`);
});
