// Miami landmarks (src/world/miami-spots.js): real places drawn on the maps,
// and the invented landmarks with their own shapes (docs/REVAMP.md D1).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { MIAMI_LANDMARKS, MIAMI_SPOTS } from '../src/world/miami-spots.js';

const data = JSON.parse(fs.readFileSync(new URL('../src/world/data/miami.json', import.meta.url), 'utf8'));
const city = createMiamiCity(data);
let sbc = null;
const sbCity = () => sbc || (sbc = createMiamiCity(JSON.parse(fs.readFileSync(new URL('../src/world/data/south-beach.json', import.meta.url), 'utf8')), { region: 'south-beach' }));
const NAMES = new Set();
for (const k of ['labels', 'roads', 'buildings', 'parks', 'water']) for (const r of data[k]) if (r.name) NAMES.add(r.name);

test('Miami landmarks: the owner-requested places are listed under their real names, names are unique', () => {
  const have = new Set(MIAMI_LANDMARKS.map((l) => l.name));
  // The real names the owner asked for that are not venue brands.
  for (const n of ['Freedom Tower', 'Bayfront Park', 'Government Center', 'Museum Park', 'Little Havana', 'Vizcaya',
    'Port of Miami', 'Watson Island', 'Fisher Island', 'Miami Beach', 'Overtown', 'Wynwood']) assert.ok(have.has(n), n);
  // L1 (2026-11-30, owner decision): D1 hid venue brands under invented
  // names; the owner wants the real names on the maps again. `src` is the
  // data name each is found by (ids and shapes are unchanged).
  const real = {
    'Kaseya Center': 'Kaseya Center', 'Adrienne Arsht Center': 'Adrienne Arsht Center', 'Miami Central': 'Miami Central',
    'Brickell City Centre': 'Brickell City Centre', 'Miami Design District': 'Miami Design District',
    'Olympia Theater at Gusman Center': 'Olympia Theater at Gusman Center', 'James L. Knight Center Theater': 'James L. Knight Center',
  };
  for (const [src, name] of Object.entries(real)) {
    const l = MIAMI_LANDMARKS.find((m) => m.src === src);
    assert.ok(l && l.name === name, `${src} is shown as ${name}`);
  }
  for (const old of ['Tidewater Arena', 'Opal Opera House', 'Downtown Rail Hub', 'Brickell Twin Spires', 'Flagler Street Theatre', 'Riverfront Hall']) {
    assert.ok(!MIAMI_LANDMARKS.some((l) => l.name === old) && !MIAMI_SPOTS.landmarks.some((l) => l.name === old), `${old} is gone`);
  }
  assert.equal(have.size, MIAMI_LANDMARKS.length);
});

test('Miami landmarks: inside the data box, on land, named in the data', () => {
  const b = data.bounds, nb = data.north;
  for (const l of MIAMI_LANDMARKS) {
    // (2026-12-06: or in the data's north strip, which South Beach builds:
    // the Fontainebleau and Eden Roc. Its land is checked on that map.)
    const inMain = l.x > b.minX && l.x < b.maxX && l.z > b.minZ && l.z < b.maxZ;
    assert.ok(inMain || (l.x > nb.minX && l.x < nb.maxX && l.z > nb.minZ && l.z < b.minZ), `${l.name} inside the data box`);
    assert.ok((inMain ? city : sbCity()).shoreDist(l.x, l.z) > 0, `${l.name} on land`);
    // L1: a place the data names nowhere (the Perez and Frost museums, ...)
    // has no `src` and carries the `osm` object its point comes from.
    if (l.src) assert.ok(NAMES.has(l.src), `${l.name}: "${l.src}" is a name in the data`);
    else assert.match(l.osm, /^(way|relation|node) \d+$/, `${l.name}: osm id`);
    if (l.landmark) assert.ok(MIAMI_SPOTS.landmarks.some((t) => t.id === l.landmark), `${l.name}: landmark ${l.landmark}`);
  }
});

test('Miami landmarks: the city carries the real places, then the invented landmarks, for the maps', () => {
  assert.deepEqual(city.mapLandmarks.slice(0, MIAMI_LANDMARKS.length), MIAMI_LANDMARKS);
  for (const s of city.landmarkSites) assert.ok(city.mapLandmarks.some((m) => m.landmark === s.id), s.name);
  const names = city.mapLandmarks.map((m) => m.name);
  assert.equal(new Set(names).size, names.length, 'no name twice');
});
