// South Beach district styles (docs/DESIGN_SB.md "District styles"): every
// building's style, color and height against the district table of
// world/sbstyle.js, the Ocean Drive fronts against the same table, and the
// street trees. A block never mixes styles the table does not list.
import { realHeight, tagStyle, tagWall } from '../src/world/buildlook.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { SB_DISTRICTS, SB_DISTRICT_IDS, sbDistricts, footprintDistrict } from '../src/world/sbstyle.js';
import { planFronts, STYLES } from '../src/world/sbfronts.js';

const city = regionCity('south-beach');
const at = sbDistricts(city);
const B = city.buildings;

test('the table: every district has styles, a palette, a height cap, a sign style, a tree, furniture and lighting', () => {
  assert.ok(SB_DISTRICT_IDS.length >= 9);
  for (const id of SB_DISTRICT_IDS) {
    const D = SB_DISTRICTS[id];
    assert.ok(D.name && D.styles.length >= 1 && D.palette.length >= 4, id);
    assert.ok(D.maxH >= 10 && D.maxH <= 60 && D.floors[0] >= 1 && D.floors[1] >= D.floors[0], id);
    assert.ok(D.floors[1] * 3.3 + 1.5 <= D.maxH + 6, `${id}: ${D.floors[1]} floors fit under ${D.maxH} m`);
    for (const k of ['sign', 'furniture', 'lighting']) assert.ok(typeof D[k] === 'string' && D[k].length > 5, `${id} ${k}`);
    assert.ok(D.tree === 'palm' || D.tree === 'tree', id);
    assert.ok(!new RegExp('[' + String.fromCharCode(0x2013, 0x2014) + ']').test(JSON.stringify(D)), id);
  }
  // The Art Deco strip: pastel stucco of 3 to 5 floors, no glass, office or brick.
  assert.deepEqual(SB_DISTRICTS.oceandrive.styles, ['stucco']);
  assert.deepEqual(SB_DISTRICTS.oceandrive.floors, [3, 5]);
  assert.ok(SB_DISTRICTS.oceandrive.maxH <= 22);
  for (const id of SB_DISTRICT_IDS) if (id !== 'citycenter') assert.ok(!SB_DISTRICTS[id].styles.includes('glass') && !SB_DISTRICTS[id].styles.includes('brick'), id);
  assert.deepEqual(STYLES, SB_DISTRICTS.oceandrive.fronts);
});

test('every building: its district is the table row of its place, its style, color and height are that row\'s', () => {
  const count = {}, bad = [];
  for (const b of B) {
    const D = SB_DISTRICTS[b.sb];
    assert.ok(D, `district "${b.sb}"`);
    count[b.sb] = (count[b.sb] || 0) + 1;
    if (b.landmark) continue;
    // The map's own tags (world/buildlook.js) win: building:material, a
    // wall color and a real height (OSM height or levels) over the row's.
    if (!D.styles.includes(b.style) && tagStyle(b.tags) !== b.style) bad.push(`${b.sb} style ${b.style}`);
    if (!D.palette.includes(b.color) && tagWall(b.tags) !== b.color) bad.push(`${b.sb} color ${b.color.toString(16)}`);
    if (b.tint !== b.color && b.style !== 'glass') bad.push(`${b.sb} tint`);
    if (!(b.h <= D.maxH) && !realHeight(b)) bad.push(`${b.sb} height ${b.h}`);
  }
  assert.deepEqual(bad.slice(0, 10), []);
  for (const id of SB_DISTRICT_IDS) assert.ok(count[id] >= 5, `${id}: ${count[id] || 0} buildings`);
  assert.ok(count.oceandrive >= 100 && count.collins >= 200 && count.flamingo >= 500, JSON.stringify(count));
  console.log('# South Beach buildings by district: ' + SB_DISTRICT_IDS.map((id) => `${id} ${count[id]}`).join(', '));
  // The table's rule gives the district back for the building's footprint.
  const groups = new Map();
  for (const b of B) if (b.fp >= 0) (groups.get(b.fp) || groups.set(b.fp, []).get(b.fp)).push(b);
  let own = 0;
  for (const b of B) {
    assert.equal(b.sb, footprintDistrict(at, b.fp >= 0 ? groups.get(b.fp) : [b]));
    if (b.sb === at((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2)) own++;
  }
  assert.ok(own / B.length > 0.95, `${own} of ${B.length} boxes stand in their own district`);
});

test('one footprint, one look: its boxes share district, style and color', () => {
  const seen = new Map();
  for (const b of B) {
    if (b.fp < 0 || b.landmark) continue;
    const key = `${b.sb}|${b.style}|${b.color}`;
    if (!seen.has(b.fp)) seen.set(b.fp, key);
    else assert.equal(key, seen.get(b.fp), `footprint ${b.fp}`);
  }
  assert.ok(seen.size > 400);
});

test('no glass tower, office block or brick wall in the Art Deco strip, on Collins, Lincoln Road or in the park blocks', () => {
  for (const b of B) {
    if (b.landmark || b.sb === 'citycenter' || b.sb === 'fifth') continue;
    if (!tagStyle(b.tags)) assert.equal(b.style, 'stucco', `${b.sb} at ${Math.round(b.x0)}, ${Math.round(b.z0)}`);
  }
  // A guessed height stays under the strip's cap; the map's real heights stand.
  for (const b of B) if (b.sb === 'oceandrive' && !b.landmark && !realHeight(b)) assert.ok(b.h <= 22, `Ocean Drive height ${b.h}`);
});

test('the Ocean Drive fronts: style, wall and neon colors from the table row of the buildings behind them', () => {
  const fronts = planFronts(city);
  const by = {};
  for (const f of fronts) {
    const ids = new Set([...f.boxes].map((b) => b.sb));
    assert.equal(ids.size, 1, `${f.name}: one district behind a front`);
    const id = [...ids][0], D = SB_DISTRICTS[id];
    by[id] = (by[id] || 0) + 1;
    assert.ok(D.fronts, `${f.name}: ${id} takes no deco front`);
    assert.ok(D.fronts.includes(f.recipe.style), `${f.name}: ${f.recipe.style} in ${id}`);
    // (A hand-matched front wears the real building's wall color, world/sbmatch.js.)
    assert.ok(f.matched || SB_DISTRICTS.oceandrive.palette.includes(f.recipe.body), f.name);
    assert.ok(SB_DISTRICTS.oceandrive.neon.includes(f.recipe.neon) && SB_DISTRICTS.oceandrive.neon.includes(f.recipe.neon2), f.name);
  }
  assert.ok(by.oceandrive >= 35, JSON.stringify(by));
  console.log('# fronts by district: ' + JSON.stringify(by));
});

test('street trees: palms where the table says palm, shade trees where it says tree', () => {
  // (A tree from the map, osm 1 a palm and 2 another tree, keeps its own kind.)
  let n = 0;
  const bad = [];
  for (const f of city.furniture) {
    const { type, x, z } = f;
    if (type !== 'streettree' && type !== 'palmtree') continue;
    if (f.osm) {
      if (type !== (f.osm === 1 ? 'palmtree' : 'streettree')) bad.push(`map tree ${type}`);
      continue;
    }
    n++;
    const want = SB_DISTRICTS[at(x, z)].tree === 'palm' ? 'palmtree' : 'streettree';
    if (type !== want) bad.push(`${at(x, z)} ${type}`);
  }
  // (2026-12-27: every tree is a real one, from the laser scan; none is made up by the table any more.)
  assert.equal(n, 0, `${n} made-up street trees between the real ones`);
  assert.ok(city.furniture.filter((f) => f.osm && f.h > 0).length > 25000, 'the real trees');
  assert.deepEqual(bad, []);
});
