// South Beach slice (docs/DESIGN_SB.md 2.4, item A1): the crop holds the
// start and both travel links, every edge has a limit from 2.5, the map
// choice moves once (none, Beach inside, Beach outside, Downtown), the
// picker puts the finished map first and tags the five previews.
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { regionFor, inRegion, DEFAULT_REGION, REGIONS } from '../src/world/regions.js';
import { limitMph, LIMIT_BY_CLASS } from '../src/core/realfeel.js';
import { migrateMapChoice, loadProgress, SAVE_KEY, SB_FLAG, MIGRATE_INSIDE } from '../src/core/save.js';
import { MAP_CHOICE_KEY, DEFAULT_MAP } from '../src/world/maps.js';
import { pickerOrder, isPreview } from '../src/ui/mappicker.js';

const SB = 'south-beach';
const city = regionCity(SB);
const crop = regionFor(SB).crop;
const inCrop = (x, z, m = 0) => x >= crop.x0 + m && x <= crop.x1 - m && z >= crop.z0 + m && z <= crop.z1 - m;

test('the slice is the default and holds its start on Ocean Drive at 10th Street', () => {
  assert.equal(DEFAULT_REGION, SB);
  assert.equal(DEFAULT_MAP, SB);
  const s = city.spawn;
  assert.ok(inCrop(s.x, s.z, 300));
  assert.ok(Math.hypot(s.x - 4959.1, s.z + 124.3) < 1 && Math.abs(s.heading - 1.766) < 0.01, JSON.stringify(s));
  assert.ok(city.edgesNear(s.x, s.z, 1, []).some((e) => city.edges[e].name === 'Ocean Drive'));
  // About 1,200 by 2,150 m, 22 km of road or more (2.4 measured 22.3 km).
  // (2026-12-06: grown north to 46th Street, about 2,000 by 5,250 m:
  // 73.6 km of road and 3,807 buildings measured.)
  // (2026-12-10: west to the bay shore, x0 3150, about 3,150 by 5,250 m:
  // 115.5 km of road measured.)
  // (2026-12-13: south to South Pointe and the MacArthur Causeway, z1 1790:
  // 126.0 km of road measured.)
  let km = 0;
  for (const e of city.edges) km += e.length / 1000;
  assert.ok(km > 121 && km < 131, `${km.toFixed(1)} km of road`);
  assert.ok(city.buildings.length > 3500, `${city.buildings.length} buildings`);
});

// (2026-12-06: the slice reaches 46th Street, past the Beach preview's
// north edge, so its second link is Dade Boulevard at its west edge.
// 2026-12-10: it reaches the bay shore, so the links are Washington Avenue
// at its south edge and the Venetian Causeway at its west edge.
// 2026-12-13: it reaches South Pointe, so Washington Avenue ends inside it;
// the MacArthur Causeway at the west edge drives straight into Downtown.)
test('both links: the MacArthur Causeway to Downtown and the Venetian Causeway west, pads in the crop, arrivals facing in', () => {
  const pads = city.travelPads;
  assert.deepEqual(pads.map((p) => [p.id, p.road, p.to]), [['sb-downtown-macarthur', 'MacArthur Causeway', 'miami-downtown'], ['sb-beach-venetian', 'Venetian Way', 'miami-beach']]);
  const [m, w] = pads;
  assert.equal(city.roadEnds[m.end].side, 'x0');
  assert.equal(city.roadEnds[w.end].side, 'x0');
  for (const p of pads) {
    assert.ok(inCrop(p.x, p.z, -2) && inCrop(p.arrive.x, p.arrive.z, 10), p.id);
    assert.ok(city.onRoad(p.arrive.x, p.arrive.z), p.id);
  }
  assert.ok(Math.cos(m.arrive.heading) > 0.8, 'MacArthur Causeway arrival eastbound');
  assert.ok(Math.cos(w.arrive.heading) > 0.9, 'Venetian Causeway arrival eastbound');
  // The Venetian twin in the Beach preview leads back, out of the slice.
  const beach = regionCity('miami-beach');
  const t = beach.travelPads.find((q) => q.id === w.id);
  assert.ok(t && t.to === SB && t.through, w.id);
  assert.ok(!inRegion(SB, t.arrive.x, t.arrive.z, 0), `${w.id} arrives outside the slice`);
  // The MacArthur twin in Downtown leads back into the slice.
  const dt = regionCity('miami-downtown').travelPads.find((q) => q.id === m.id);
  assert.ok(dt && dt.to === SB && !dt.through, m.id);
});

test('every edge in the crop has a limit from 2.5 (the tag, else by name and class)', () => {
  let n = 0;
  for (const e of city.edges) {
    const a = city.nodes[e.a], b = city.nodes[e.b];
    if (!inCrop((a.x + b.x) / 2, (a.z + b.z) / 2)) continue;
    n++;
    // (The Julia Tuttle Causeway, in the slice since 2026-12-10, is tagged 55.)
    assert.ok(e.mph >= 15 && e.mph <= (e.name === 'Julia Tuttle Causeway' ? 55 : 45), `${e.name} ${e.cls} ${e.mph}`);
  }
  assert.ok(n > 200, `${n} edges`);
  assert.equal(limitMph({ name: 'Ocean Drive', cls: 'tertiary', mph: 0 }), 20);
  assert.equal(limitMph({ name: 'Collins Avenue', cls: 'primary', mph: 0 }), 30);
  assert.equal(limitMph({ name: 'Washington Avenue', cls: 'secondary', mph: 0 }), 30);
  assert.equal(limitMph({ name: '5th Street', cls: 'primary', mph: 0 }), 35);
  assert.equal(limitMph({ name: 'MacArthur Causeway', cls: 'primary', mph: 0 }), 45);
  assert.equal(limitMph({ name: '', cls: 'service', mph: 0 }), 15);
  assert.equal(limitMph({ name: 'Meridian Avenue', cls: 'residential', mph: 0 }), 25);
  assert.equal(limitMph({ name: 'Washington Avenue', cls: 'secondary', mph: 35 }), 35, 'the tag wins');
  assert.equal(LIMIT_BY_CLASS.alley, 15);
});

// ---- The one-time move of the map choice ----
const store = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};
const sedan = { spec: 'sedan', color: 0x336699, health: 1, y: 0, speed: 0 };
const ses = (map, x, z) => ({ map, mode: 'car', x, z, heading: 1, craft: { ...sedan }, garage: [] });
const save = (session, mapSessions = {}) => JSON.stringify({ version: 3, score: { total: 4321 }, session, mapSessions });

test('migration: none, Beach inside, Beach outside, Downtown; once', () => {
  // none: a new player stays on the default (nothing written but the flag)
  const fresh = store();
  assert.equal(migrateMapChoice(fresh), null);
  assert.equal(fresh.getItem(MAP_CHOICE_KEY), null);
  assert.equal(fresh.getItem(SB_FLAG), '1');
  // Beach inside the slice (60 m margin): the session moves with its car
  const inside = store({ [SAVE_KEY]: save(ses('miami-beach', 4900, -300)), [MAP_CHOICE_KEY]: 'miami-beach' });
  assert.equal(migrateMapChoice(inside), SB);
  assert.equal(inside.getItem(MAP_CHOICE_KEY), SB);
  let p = loadProgress(inside);
  assert.equal(p.session.map, SB);
  assert.equal(p.session.x, 4900);
  assert.equal(p.session.craft.spec, 'sedan');
  assert.equal(p.mapSessions['miami-beach'], undefined, 'moved, not copied');
  assert.equal(p.score.total, 4321, 'score untouched');
  // the same, parked (not the current session)
  const parkedIn = store({ [SAVE_KEY]: save(ses('miami-downtown', 0, 0), { 'miami-beach': ses('miami-beach', 5000, 0) }), [MAP_CHOICE_KEY]: 'miami-beach' });
  assert.equal(migrateMapChoice(parkedIn), SB);
  p = loadProgress(parkedIn);
  assert.equal(p.session.map, SB);
  assert.equal(p.mapSessions['miami-downtown'].x, 0);
  // Beach outside the slice (or within 60 m of its edge): stays parked, the slice starts fresh
  for (const [x, z] of [[3000, 0], [crop.x0 + MIGRATE_INSIDE - 5, 0]]) {
    const out = store({ [SAVE_KEY]: save(ses('miami-beach', x, z)), [MAP_CHOICE_KEY]: 'miami-beach' });
    assert.equal(migrateMapChoice(out), SB);
    p = loadProgress(out);
    // (kept as saved: the game parks it under mapSessions when South Beach loads)
    const beachSes = p.session && p.session.map === 'miami-beach' ? p.session : p.mapSessions['miami-beach'];
    assert.equal(beachSes.x, x);
    assert.ok(!p.session || p.session.map !== SB, 'no South Beach session');
  }
  // no stored choice but a Beach session (the old default): moved as well
  const oldDefault = store({ [SAVE_KEY]: save(ses('miami-beach', 4900, -300)) });
  assert.equal(migrateMapChoice(oldDefault), SB);
  // Downtown: the choice and the session are left alone
  const dt = store({ [SAVE_KEY]: save(ses('miami-downtown', 100, 100)), [MAP_CHOICE_KEY]: 'miami-downtown' });
  assert.equal(migrateMapChoice(dt), 'miami-downtown');
  assert.equal(loadProgress(dt).session.map, 'miami-downtown');
  // once: a player who then picks the Beach again keeps it
  inside.setItem(MAP_CHOICE_KEY, 'miami-beach');
  assert.equal(migrateMapChoice(inside), 'miami-beach');
  // the 0.4.0 to 0.6.0 whole-box step runs first, then this one
  const whole = store({ [SAVE_KEY]: save(ses('miami', 4900, -300)), [MAP_CHOICE_KEY]: 'miami' });
  assert.equal(migrateMapChoice(whole), SB);
  assert.equal(loadProgress(whole).session.map, SB);
  // broken storage never throws
  const bad = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  assert.doesNotThrow(() => migrateMapChoice(bad));
});

test('picker: South Beach first, then the five previews, then the island', () => {
  const ids = pickerOrder().map((m) => m.id);
  assert.equal(ids[0], SB);
  assert.equal(ids[ids.length - 1], 'island');
  assert.deepEqual(ids.filter(isPreview), REGIONS.filter((r) => r.preview).map((r) => r.id));
  assert.equal(ids.filter(isPreview).length, 5);
  assert.ok(!isPreview(SB) && !isPreview('island'));
});
