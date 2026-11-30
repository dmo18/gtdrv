// L1 landmarks and real names (docs/STATUS.md): every landmark the owner
// named is on the map under its real name, inside the data box and in the
// region that holds it; Fontainebleau and Eden Roc are outside the data
// box (reported, not guessed).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { MIAMI_LANDMARKS } from '../src/world/miami-spots.js';
import { BOX, REGIONS, inRegion, regionsAt } from '../src/world/regions.js';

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
};

test('L1: each owner-named landmark is in a region, inside its bounds, on land, with the real name', () => {
  for (const [name, regionId] of Object.entries(OWNER)) {
    const l = MIAMI_LANDMARKS.find((m) => m.name === name);
    assert.ok(l, `${name} is listed`);
    assert.ok(l.x > BOX.x0 && l.x < BOX.x1 && l.z > BOX.z0 && l.z < BOX.z1, `${name} inside the data box`);
    assert.ok(regionsAt(l.x, l.z).length > 0, `${name} is in a region`);
    const r = REGIONS.find((q) => q.id === regionId);
    assert.ok(inRegion(r, l.x, l.z), `${name} is inside ${regionId}`);
    assert.ok(city.shoreDist(l.x, l.z) > 0, `${name} on land`);
    assert.ok(city.mapLandmarks.some((m) => m.name === name), `${name} is on the maps`);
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

test('L1: Fontainebleau and Eden Roc lie north of the data box, so they are not listed', () => {
  // OSM: Fontainebleau lat 25.8181, Eden Roc lat 25.8195; the box ends at lat 25.815.
  assert.ok(data.latLonBox.n < 25.8181);
  for (const l of MIAMI_LANDMARKS) assert.ok(!/Fontainebleau|Eden Roc/.test(l.name));
});
