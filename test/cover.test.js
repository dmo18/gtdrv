// The real ground of Miami Beach (docs/REAL_BUILDINGS.md "The ground").
import test from 'node:test';
import assert from 'node:assert/strict';
import { COVER, coverAt, coverMost } from '../src/world/cover.js';
import { eachRealTree } from '../src/world/realtrees.js';
import { parkDeck } from '../src/world/parkdecks.js';
import { regionCity } from './regionfixture.js';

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
