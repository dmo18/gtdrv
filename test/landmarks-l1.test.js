// L1 landmarks and real names (docs/STATUS.md): every landmark the owner
// named is on the map under its real name, inside the data box and in the
// region that holds it. Fontainebleau and Eden Roc were outside the data
// box (reported, not guessed); 2026-12-06 the data reaches north to 25.825
// (scripts/fetch-map.mjs NORTH) and South Beach holds them.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { MIAMI_LANDMARKS } from '../src/world/miami-spots.js';
import { BOX, NORTH_STRIP, REGIONS, inRegion, regionsAt } from '../src/world/regions.js';

const data = JSON.parse(fs.readFileSync(new URL('../src/world/data/miami.json', import.meta.url), 'utf8'));
const city = createMiamiCity(data);

// Real display name -> the region that must hold it.
const OWNER = {
  'Kaseya Center': 'miami-downtown',
  'Adrienne Arsht Center': 'miami-downtown',
  'Brickell City Centre': 'miami-downtown',
  'James L. Knight Center': 'miami-downtown',
  'Miami Central': 'miami-downtown',
  'Olympia Theater at Gusman Center': 'miami-downtown',
  'Shaare Ezra Sephardic Congregation': 'miami-beach',
  'Miami Beach Convention Center': 'miami-beach',
  'Lincoln Road': 'miami-beach',
  'The Wolfsonian': 'miami-beach',
  'Pérez Art Museum Miami': 'miami-downtown',
  'Frost Museum of Science': 'miami-downtown',
  'Bayside Marketplace': 'miami-downtown',
  'loanDepot park': 'miami-west',
  'Jackson Memorial Hospital': 'miami-west',
  // 2026-12-06: north of the box, in the north strip South Beach builds.
  'Fontainebleau': 'south-beach',
  'Eden Roc': 'south-beach',
};
const inBox = (B, x, z) => x > B.x0 && x < B.x1 && z > B.z0 && z < B.z1;
const sbCity = createMiamiCity(JSON.parse(fs.readFileSync(new URL('../src/world/data/south-beach.json', import.meta.url), 'utf8')), { region: 'south-beach' });

test('L1: each owner-named landmark is in a region, inside its bounds, on land, with the real name', () => {
  for (const [name, regionId] of Object.entries(OWNER)) {
    const l = MIAMI_LANDMARKS.find((m) => m.name === name);
    assert.ok(l, `${name} is listed`);
    const north = !inBox(BOX, l.x, l.z);
    assert.ok(!north || inBox(NORTH_STRIP, l.x, l.z), `${name} inside the data box or its north strip`);
    assert.ok(regionsAt(l.x, l.z).length > 0, `${name} is in a region`);
    const r = REGIONS.find((q) => q.id === regionId);
    assert.ok(inRegion(r, l.x, l.z), `${name} is inside ${regionId}`);
    // (North of the box only South Beach has land and roads to stand on.)
    const c = north ? sbCity : city;
    assert.ok(c.shoreDist(l.x, l.z) > 0, `${name} on land`);
    assert.ok(c.mapLandmarks.some((m) => m.name === name), `${name} is on the maps`);
  }
});

// Bounding box (meters) of a data building: p is the delta-encoded polyline in decimeters.
function bbox(b) {
  let x = 0, z = 0, x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < b.p.length; i += 2) {
    x += b.p[i]; z += b.p[i + 1];
    x0 = Math.min(x0, x / 10); x1 = Math.max(x1, x / 10); z0 = Math.min(z0, z / 10); z1 = Math.max(z1, z / 10);
  }
  return { x0, z0, x1, z1 };
}

test('L1: a landmark with a footprint in the data sits on it', () => {
  const boxes = data.buildings.map((b) => ({ n: b.name, ...bbox(b) }));
  for (const name of ['Shaare Ezra Sephardic Congregation', 'Miami Beach Convention Center', 'The Wolfsonian', 'Pérez Art Museum Miami', 'Frost Museum of Science', 'Jackson Memorial Hospital']) {
    const l = MIAMI_LANDMARKS.find((m) => m.name === name);
    const on = boxes.some((b) => l.x >= b.x0 && l.x <= b.x1 && l.z >= b.z0 && l.z <= b.z1);
    assert.ok(on, `${name} sits on a data building`);
    // Named in the data: the named footprint itself.
    const named = boxes.find((b) => l.src && b.n === l.src);
    if (named) assert.ok(l.x >= named.x0 && l.x <= named.x1 && l.z >= named.z0 && l.z <= named.z1, `${name} on its own footprint`);
  }
});

test('L1: Fontainebleau and Eden Roc lie north of the data box, in its north strip, and are listed there', () => {
  // OSM: Fontainebleau lat 25.8181, Eden Roc lat 25.8195; the box ends at
  // lat 25.815 and its north strip (2026-12-06) at 25.825.
  assert.ok(data.latLonBox.n < 25.8181 && data.latLonNorth.n > 25.8195);
  const boxes = data.buildings.map((b) => ({ n: b.name, ...bbox(b) }));
  for (const [name, src] of [['Fontainebleau', 'Fontainebleau'], ['Eden Roc', 'Eden Roc Resort Miami Beach']]) {
    const l = MIAMI_LANDMARKS.find((m) => m.name === name);
    assert.ok(l && l.src === src, `${name} is listed`);
    assert.ok(!inBox(BOX, l.x, l.z) && inBox(NORTH_STRIP, l.x, l.z), `${name} in the north strip`);
    // On its own named footprint in the data.
    const named = boxes.find((b) => b.n === src);
    assert.ok(named && l.x >= named.x0 && l.x <= named.x1 && l.z >= named.z0 && l.z <= named.z1, `${name} on its own footprint`);
    assert.ok(inRegion('south-beach', l.x, l.z) && sbCity.mapLandmarks.some((m) => m.name === name), `${name} on the South Beach map`);
  }
});
