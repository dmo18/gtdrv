// Heights from open data (docs/MAP.md "Heights from open data",
// scripts/fetch-heights.mjs): the filled heights are marked with their
// source, credited in the game, and the famous ones are no longer guesses.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { HEIGHT_CREDIT } from '../src/ui/title.js';
import { regionCity } from './regionfixture.js';
import { planFronts } from '../src/world/sbfronts.js';

const data = JSON.parse(fs.readFileSync(new URL('../src/world/data/miami.json', import.meta.url), 'utf8'));
const byName = (n) => data.buildings.find((b) => b.name === n);

test('filled heights carry their source and are no longer guesses', () => {
  let n = 0;
  // (4: the county 3D building model, on Miami Beach, scripts/real-buildings/apply-shapes.mjs. 5: the county's recorded floors x 3.2 m, apply-floors.py.)
  const per = [0, 0, 0, 0, 0, 0];
  for (const b of data.buildings) {
    const t = b.t;
    if (!t || !t.hs) continue;
    n++;
    per[t.hs]++;
    assert.ok(t.hs >= 1 && t.hs <= 5, 'source code');
    assert.ok(!t.g, 'a filled height is not a guess');
    assert.ok(b.h >= 2.5 && b.h <= 400 && Math.round(b.h * 2) === b.h * 2, `height ${b.h}`);
  }
  assert.ok(n > 3000, `${n} filled`);
  assert.ok(per[1] > 2000 && per[2] > 50 && per[3] > 100 && per[4] > 150 && per[5] >= 18, per.join(' '));
  assert.equal(data.heightSources.length, 5);
  // Guessed heights left: under 5 % of the OSM buildings (was 19 %).
  const osm = data.buildings.filter((b) => !(b.t && b.t.fs));
  const guessed = osm.filter((b) => b.t && b.t.g).length;
  assert.ok(guessed < osm.length * 0.05, `${guessed} guessed`);
  // The outlines added from Overture (0.46.0, t.fs): most carry a measured
  // height (lidar or ML); the rest, small sheds and houses the lidar layers
  // miss, stay under 2 % of all buildings.
  const added = data.buildings.filter((b) => b.t && b.t.fs);
  assert.ok(added.length > 500 && added.length < 2000, `${added.length} added outlines`);
  for (const b of added) assert.ok(b.t.fs === 1 || b.t.fs === 2, 'footprint source code');
  const addedGuess = added.filter((b) => b.t.g).length;
  assert.ok(addedGuess < data.buildings.length * 0.02, `${addedGuess} added outlines with a guessed height`);
  assert.equal(data.footprintSources.length, 2);
});

test('famous South Beach and downtown buildings have real heights', () => {
  const delano = byName('Delano South Beach');
  assert.ok(delano.kind !== 'construction' && delano.h > 40 && delano.h < 70 && delano.t.hs, 'Delano');
  for (const [name, lo, hi] of [['The Raleigh', 25, 45], ['National', 40, 60], ['Loews Miami Beach Hotel', 60, 100], ['Four Seasons Hotel Miami', 200, 260], ['Leslie Hotel', 10, 20]]) {
    const b = byName(name);
    assert.ok(b && b.h >= lo && b.h <= hi && !b.t.g, `${name} ${b && b.h}`);
  }
});

test('the credits name the height sources', () => {
  assert.match(HEIGHT_CREDIT, /Miami-Dade County/);
  assert.match(HEIGHT_CREDIT, /Overture Maps Foundation/);
  assert.match(HEIGHT_CREDIT, /ODbL/);
  const menu = fs.readFileSync(new URL('../src/ui/menu.js', import.meta.url), 'utf8');
  assert.ok(/Miami-Dade County/.test(menu) && /Overture Maps Foundation/.test(menu));
});

test('Ocean Drive fronts take the real height: under the lidar roof top, storeys of the district', () => {
  const city = regionCity('south-beach');
  const fronts = planFronts(city);
  let lidar = 0;
  for (const f of fronts) {
    const top = Math.max(...f.boxes.map((b) => b.h));
    assert.ok(f.h <= top + 1e-9, f.name);
    const R = f.recipe;
    const storey = (f.h - R.gf) / R.floors;
    if (f.boxes.every((b) => b.tags && b.tags.hs)) {
      lidar++;
      // The face and its parapet stay under the lidar roof top.
      assert.ok(f.h + R.parapet <= top + 0.06 || f.h === 6, `${f.name} ${f.h} ${top}`);
    }
    if (R.floors < 12) assert.ok(storey > 2.2 && storey < 4.8, `${f.name} storey ${storey.toFixed(2)}`);
    // A wide front is symmetric: an odd bay count.
    if (f.w >= 9) assert.equal(R.bays % 2, 1, f.name);
    for (const b of f.boxes) assert.equal(city.frontBoxes.get(b), f);
  }
  assert.ok(lidar >= 30, `${lidar} fronts on lidar heights`);
});
