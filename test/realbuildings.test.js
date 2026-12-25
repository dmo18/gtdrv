// Real buildings (docs/REAL_BUILDINGS.md): the record tag, the use classes,
// the join of buildings to parcels, the map file's coverage, the height
// steps and the hand-matched Ocean Drive fronts.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  packRecord, withRoof, useOf, yearOf, floorsOf, roofOf, useOfCode, archOf, USE_NAMES,
  USE_HOTEL, USE_CONDO, USE_SHOP, USE_OFFICE, USE_MIXED, USE_HOUSE, USE_CIVIC, USE_PARKING, USE_FOOD, USE_SERVICE,
  ARCH_DECO, ARCH_MIMO, ARCH_MED, ARCH_MODERN,
} from '../src/world/buildlook.js';
import { joinRecords } from '../scripts/real-buildings/apply-records.mjs';
import { summarize } from '../scripts/real-buildings/report.mjs';
import { REAL_STEPS } from '../src/world/sbsteps.gen.js';
import { OCEAN_DRIVE_MATCH, frontMatch } from '../src/world/sbmatch.js';
import { SB_DISTRICTS } from '../src/world/sbstyle.js';
import { planFronts } from '../src/world/sbfronts.js';
import { lookOf } from '../src/render/miamilook.js';
import { regionCity } from './regionfixture.js';
import { MAP_CREDIT, HEIGHT_CREDIT, RECORD_CREDIT } from '../src/ui/title.js';

const sb = JSON.parse(fs.readFileSync(new URL('../src/world/data/south-beach.json', import.meta.url), 'utf8'));

test('the record tag packs use, floors, year and roof into one number and reads them back', () => {
  for (const [u, f, y, r] of [[USE_HOTEL, 7, 1937, 0], [USE_HOUSE, 0, 1926, 2], [0, 0, 1954, 3], [USE_SERVICE, 99, 2030, 0], [USE_CONDO, 12, 0, 0], [0, 0, 0, 2]]) {
    const t = { r: packRecord(u, f, y, r) };
    assert.deepEqual([useOf(t), floorsOf(t), yearOf(t), roofOf(t)], [u, f, y, r], String(t.r));
  }
  assert.equal(packRecord(0, 0, 0, 0), 0);
  assert.equal(packRecord(USE_HOTEL, 5, 1700), packRecord(USE_HOTEL, 5, 0), 'a year out of range is no year');
  assert.equal(roofOf({ r: withRoof(packRecord(USE_SHOP, 2, 1950, 3), 0) }), 0);
  assert.equal(useOf({ r: withRoof(packRecord(USE_SHOP, 2, 1950), 2) }), USE_SHOP);
  // The map's own start_date wins over the record's year; no tags, no data.
  assert.equal(yearOf({ y: 1925, r: packRecord(0, 0, 1990) }), 1925);
  assert.deepEqual([useOf(null), yearOf(undefined), floorsOf(null), roofOf({})], [0, 0, 0, 0]);
});

test('county land use codes fall into the use classes', () => {
  const cases = {
    3921: USE_HOTEL, 3922: USE_HOTEL, '0101': USE_HOUSE, '0102': USE_HOUSE, '0407': USE_CONDO, '0303': USE_CONDO, '0803': USE_CONDO, '0508': USE_CONDO,
    1111: USE_SHOP, 1118: USE_SHOP, 1411: USE_SHOP, 1229: USE_MIXED, 1209: USE_MIXED, 1813: USE_OFFICE, 2313: USE_OFFICE, 2111: USE_FOOD, 3315: USE_FOOD,
    2865: USE_PARKING, 8065: USE_PARKING, 7144: USE_CIVIC, 8940: USE_CIVIC, 8348: USE_CIVIC, 8603: USE_CONDO, 2626: USE_SERVICE, 4837: USE_SERVICE,
    '0000': 0, '0081': 0, '0066': 0, 1081: 0, 8080: 0, 9751: 0, '': 0, 39: 0,
  };
  for (const [code, want] of Object.entries(cases)) assert.equal(useOfCode(code), want, code);
  assert.equal(USE_NAMES.length, 11);
});

test('a building takes the record of the parcel that holds most of it; a condominium takes its units', () => {
  const sq = (x, z, s) => [x, z, x + s, z, x + s, z + s, x, z + s];
  const enc = (x, z, s) => [x * 10, z * 10, s * 10, 0, 0, s * 10, -s * 10, 0];
  const parcels = [
    { u: '3921', y: 1937, f: 4, n: 40, a: 0, p: sq(5000, 0, 40) },
    { u: '0000', y: 0, f: 0, n: 0, a: 0, p: sq(5100, 0, 40) }, // a condominium's reference outline
    { u: '0081', y: 0, f: 0, n: 0, a: 0, p: sq(5200, 0, 40) }, // vacant land
  ];
  const units = [
    { u: '0407', y: 1998, f: 0, n: 1, a: 0, x: 5120, z: 20 }, { u: '0407', y: 1998, f: 12, n: 1, a: 0, x: 5120, z: 20 },
    { u: '1118', y: 1998, f: 0, n: 1, a: 0, x: 5120, z: 20 },
  ];
  const buildings = [
    { p: enc(5005, 5, 20) }, // inside the hotel parcel
    { p: enc(5110, 10, 20) }, // inside the condominium
    { p: enc(5030, 10, 20) }, // half on the hotel parcel, half on the street
    { p: enc(5210, 10, 20) }, // on vacant land: no record
    { p: enc(5400, 10, 20) }, // on no parcel
    { p: enc(1000, 10, 20) }, // west of the launch map: not looked at
  ];
  const { out, stat } = joinRecords(parcels, units, buildings);
  const t = (i) => ({ r: out.get(i) });
  assert.deepEqual([useOf(t(0)), yearOf(t(0)), floorsOf(t(0))], [USE_HOTEL, 1937, 4]);
  assert.deepEqual([useOf(t(1)), yearOf(t(1)), floorsOf(t(1))], [USE_CONDO, 1998, 12]);
  assert.equal(useOf(t(2)), USE_HOTEL, 'half inside is enough');
  assert.ok(!out.has(3) && !out.has(4) && !out.has(5));
  assert.equal(stat.matched, 3);
});

test('the South Beach map file: nearly every building has its real use and year', () => {
  const s = summarize(sb, REAL_STEPS);
  assert.ok(s.use > s.buildings * 0.9 && s.year > s.buildings * 0.9, JSON.stringify(s));
  assert.ok(s.byUse.hotel > 200 && s.byUse.house > 1500 && s.byUse['condominium or apartments'] > 1000, JSON.stringify(s.byUse));
  assert.ok(s.byEra['1930 to 1945'] > 1500 && s.byEra['1967 on'] > 500, JSON.stringify(s.byEra));
  assert.ok(s.pitched > 1000 && s.pitched < s.buildings * 0.5, `${s.pitched} pitched roofs`);
  assert.equal(sb.recordSources.length, 1);
  assert.equal(sb.shapeSources.length, 1);
  // No personal data: the tags of a building are numbers and the known keys only.
  const keys = new Set();
  for (const b of sb.buildings) for (const k in b.t || {}) { keys.add(k); assert.equal(typeof b.t[k], 'number', k); }
  for (const k of keys) assert.ok(['c', 'm', 's', 'rc', 'rm', 'rh', 'mh', 'lv', 'a', 'hi', 'y', 'g', 'hs', 'fs', 'r'].includes(k), `tag ${k}`);
  // Well known buildings (map names; the game's signs are invented).
  const by = (n) => sb.buildings.find((b) => b.name === n);
  assert.deepEqual([useOf(by('Leslie Hotel').t), yearOf(by('Leslie Hotel').t)], [USE_HOTEL, 1937]);
  assert.equal(useOf(by('Beacon Hotel').t), USE_HOTEL);
});

test('the era of a Miami Beach building comes from its year built', () => {
  const box = (y) => ({ x0: 4900, x1: 4920, z0: 0, z1: 20, sb: 'collins', tags: { r: packRecord(USE_HOTEL, 3, y) } });
  assert.equal(archOf(box(1925)), ARCH_MED);
  assert.equal(archOf(box(1937)), ARCH_DECO);
  assert.equal(archOf(box(1955)), ARCH_MIMO);
  assert.equal(archOf(box(1998)), ARCH_MODERN, 'a 1998 building in the Deco district is not Deco');
  assert.equal(archOf({ x0: 4900, x1: 4920, z0: 0, z1: 20, sb: 'collins', tags: null }), ARCH_DECO, 'no year: the heritage area decides');
  assert.equal(archOf({ x0: -1000, x1: -980, z0: 0, z1: 20, tags: { r: packRecord(USE_HOTEL, 3, 1937) } }), 0, 'not on the Beach');
});

test('height steps: rows of the generated module are well formed and become stepped boxes', () => {
  assert.ok(REAL_STEPS.size > 50 && REAL_STEPS.size < 400, `${REAL_STEPS.size} stepped buildings`);
  for (const [fp, row] of REAL_STEPS) {
    assert.ok(Number.isInteger(fp) && (row.length - 1) % 5 === 0 && row.length >= 6, `row ${fp}`);
    const base = row[0];
    let top = 0;
    for (let k = 1; k < row.length; k += 5) {
      assert.ok(row[k] > base && row[k + 3] > row[k + 1] && row[k + 4] > row[k + 2], `box of ${fp}`);
      top = Math.max(top, row[k]);
    }
    assert.ok(top - base >= 40, `${fp}: steps at least 4 m apart`);
  }
  const city = regionCity('south-beach');
  // The National: a tower over a low wing (its map name; a real height from the county lidar).
  const fp = sb.buildingIds[sb.buildings.findIndex((b) => b.name === 'National')];
  assert.ok(REAL_STEPS.has(fp), 'the National has steps');
  const boxes = city.buildings.filter((b) => b.fp === fp);
  const hs = [...new Set(boxes.map((b) => b.h))].sort((a, b) => a - b);
  assert.ok(hs.length >= 2 && hs[hs.length - 1] >= 30 && hs[0] <= 15, `National heights ${hs}`);
  assert.ok(boxes.every((b) => b.part), 'drawn as parts');
  assert.ok(city.buildings.length < 10500, `${city.buildings.length} boxes (region budget)`);
});

test('Ocean Drive: hand-matched rows are valid and their fronts wear them', () => {
  const D = SB_DISTRICTS.oceandrive;
  assert.ok(OCEAN_DRIVE_MATCH.size >= 25);
  for (const [fp, m] of OCEAN_DRIVE_MATCH) {
    assert.ok(D.fronts.includes(m.style), `${fp} style`);
    assert.ok(['high', 'medium', 'low'].includes(m.conf) && m.at >= 500 && m.at < 1500, `${fp} conf and street number`);
    assert.ok(D.neon.includes(m.neon) && (m.neon2 === undefined || D.neon.includes(m.neon2)), `${fp} neon from the district row`);
    assert.ok(m.body > 0x808080, `${fp} a light wall`);
    assert.ok(!('name' in m) && !('sign' in m), 'no names in the table: signs stay invented');
    // The roof deck: storeys of 2.8 to 4.6 m under it.
    if (m.deck) assert.ok(m.floors >= 2 && m.deck / m.floors > 2.8 && m.deck / m.floors < 4.6, `${fp} deck ${m.deck} over ${m.floors} floors`);
  }
  const city = regionCity('south-beach');
  const fronts = planFronts(city);
  const matched = fronts.filter((f) => f.matched);
  assert.ok(matched.length >= 25, `${matched.length} matched fronts`);
  for (const f of matched) {
    const m = frontMatch(f.fp);
    assert.equal(f.recipe.style, m.style, f.name);
    assert.equal(f.recipe.body, m.body, f.name);
    if (m.floors && m.deck) assert.equal(f.recipe.floors, m.floors - 1, `${f.name} floors`);
    if (m.deck) assert.ok(f.boxes.every((b) => b.h <= m.deck + 1e-9), `${f.name} stops at its deck`);
    if (m.fin !== undefined && m.style !== 'mediterranean') assert.equal(f.recipe.fin, m.fin, f.name);
    const storey = (f.h - f.recipe.gf) / f.recipe.floors;
    assert.ok(f.recipe.floors >= 12 || (storey > 2.2 && storey < 4.8), `${f.name} storey ${storey.toFixed(2)}`);
  }
  // The rest follow their era: nothing built after 1966 wears a fin or portholes.
  for (const f of fronts) if (!f.matched && f.year >= 1967) assert.ok(!f.recipe.fin && !f.recipe.portholes, f.name);
  // Every sign is still an invented name.
  for (const f of fronts) assert.ok(f.name && !/LESLIE|COLONY|BREAKWATER|CARLYLE|CARDOZO|MCALPIN|TIDES|VICTOR|BEACON|AVALON/.test(f.name), f.name);
});

test('looks follow the real use: houses are homes, offices carry no balconies', () => {
  const city = regionCity('south-beach');
  let homes = 0, tiled = 0, offices = 0;
  for (const b of city.buildings) {
    if (b.landmark) continue;
    const L = lookOf(city, b);
    if (!L) continue;
    if (L.home) { homes++; if (L.tile) tiled++; assert.equal(L.tile, roofOf(b.tags) >= 2, 'a home is tiled when its real roof is pitched'); }
    if (useOf(b.tags) === USE_OFFICE && !L.deco && !L.mimo && L.style === 'office') { offices++; assert.equal(L.balconies, 0); }
  }
  assert.ok(homes > 1500 && tiled > 800 && tiled < homes, `${homes} homes, ${tiled} tiled`);
  assert.ok(offices > 5, `${offices} offices`);
});

test('the credits name the property records and the 3D model', () => {
  assert.match(RECORD_CREDIT, /Miami-Dade County/);
  assert.match(RECORD_CREDIT, /property records/i);
  assert.match(RECORD_CREDIT, /3D building model/i);
  assert.ok(MAP_CREDIT && HEIGHT_CREDIT);
  const menu = fs.readFileSync(new URL('../src/ui/menu.js', import.meta.url), 'utf8');
  assert.ok(/property records/i.test(menu));
});

test('landmark looks: valid rows on real footprints, applied to every box', async () => {
  const { LANDMARK_LOOK } = await import('../src/world/sblandmarks.js');
  const { lookOf } = await import('../src/render/miamilook.js');
  const city = regionCity('south-beach');
  assert.ok(LANDMARK_LOOK.size >= 5);
  for (const [fp, m] of LANDMARK_LOOK) {
    assert.ok(['stucco', 'glass', 'office', 'havana'].includes(m.style), `${fp} style`);
    assert.ok(!('name' in m), 'no names in the table');
    const boxes = city.buildings.filter((b) => b.fp === fp);
    assert.ok(boxes.length > 0, `${fp} is a building of South Beach`);
    for (const b of boxes) {
      const L = lookOf(city, b);
      assert.equal(L.style, m.style, `${fp} style on its boxes`);
      assert.equal(L.wall, m.wall, `${fp} wall on its boxes`);
    }
  }
});

test('street level: valid court rows, and their solids stay off the street and off other buildings', async () => {
  const { frontSolids } = await import('../src/world/sbfronts.js');
  const STYLES = ['plain', 'pierced', 'arches', 'rail', 'lattice'];
  for (const [fp, m] of OCEAN_DRIVE_MATCH) {
    const c = m.court;
    if (!c) continue;
    if (c.wall) {
      assert.ok(STYLES.includes(c.wall.style), `${fp} wall style`);
      assert.ok(c.wall.h >= 0.3 && c.wall.h <= 2, `${fp} wall height`);
      if (c.wall.ring !== undefined) assert.ok(c.wall.ring > 0 && c.wall.ring < 1, `${fp} ring place`);
    }
    if (c.annex) assert.ok(c.annex.w >= 4 && c.annex.w <= 20 && c.annex.h >= 3 && c.annex.h <= 6, `${fp} annex size`);
    if (c.steps !== undefined) assert.ok(c.steps >= 1 && c.steps <= 4, `${fp} steps`);
    if (c.canopy) assert.ok(c.canopy.h >= 2.6 && c.canopy.h <= 4.5, `${fp} canopy height`);
  }
  const city = regionCity('south-beach');
  const fronts = planFronts(city);
  const solids = frontSolids(fronts);
  assert.ok(solids.length >= 20, `${solids.length} solids`);
  const byFp = new Map(fronts.map((f) => [f.fp, f]));
  for (const s of solids) {
    const f = byFp.get(s[5]);
    assert.ok(s[2] > s[0] && s[3] > s[1] && s[4] > 0, `${f.name} box`);
    // Never past the sidewalk's inner edge: the sidewalk and the street stay clear.
    const reach = Math.max(...[[s[0], s[1]], [s[2], s[1]], [s[0], s[3]], [s[2], s[3]]].map(([x, z]) => (x - f.ox) * f.nx + (z - f.oz) * f.nz));
    assert.ok(reach <= f.gap - f.sidewalk + 0.01, `${f.name} reaches ${reach.toFixed(2)} of ${f.gap - f.sidewalk}`);
    // Not inside another footprint's boxes (0.3 m of touch is allowed).
    for (const b of city.buildings) {
      if (b.fp === f.fp || b.fp === undefined) continue;
      const ox = Math.min(s[2], b.x1) - Math.max(s[0], b.x0), oz = Math.min(s[3], b.z1) - Math.max(s[1], b.z0);
      assert.ok(!(ox > 0.3 && oz > 0.3), `${f.name} solid meets footprint ${b.fp} by ${ox.toFixed(1)} x ${oz.toFixed(1)}`);
    }
  }
});

test('register rows: style only, on real unmatched fronts', async () => {
  const { REGISTER_ROWS } = await import('../src/world/sbmatch.js');
  const fronts = planFronts(regionCity('south-beach'));
  for (const [fp, r] of REGISTER_ROWS) {
    assert.ok(!OCEAN_DRIVE_MATCH.has(fp), `${fp} has a photo row`);
    const f = fronts.find((x) => x.fp === fp);
    assert.ok(f, `${fp} is an Ocean Drive front`);
    assert.equal(f.recipe.style, r.style);
    assert.equal(f.matched, false);
    assert.ok(f.year > 0 && f.year < 1979, `${fp} built ${f.year}: the 1979 register describes this building`);
    for (const k of Object.keys(r)) assert.ok(['at', 'style', 'body'].includes(k), `${fp} ${k}`);
  }
});
