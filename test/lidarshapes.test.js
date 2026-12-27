// The bigger buildings from the public laser scan (docs/REAL_BUILDINGS.md
// "The laser scan"): the packed rows, and that the game draws a building as
// tall as its row says, or as the map had it where boxes cannot draw it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LIDAR_SHAPES, LIDAR_GONE } from '../src/world/lidarshapes.gen.js';
import * as MAIN from '../src/world/lidarshapes-main.gen.js';
import { homesOf } from '../src/world/homes.js';
import { lawnMottle } from '../src/render/lotmesh.js';
import { regionCity } from './regionfixture.js';

const map = JSON.parse(fs.readFileSync(new URL('../src/world/data/miami.json', import.meta.url), 'utf8')).buildings;
const top = (row) => { let h = row[0]; for (let k = 1; k < row.length; k += 5) h = Math.max(h, row[k]); return h / 10; };

test('every row is a base height and whole boxes of a taller step', () => {
  assert.ok(LIDAR_SHAPES.size > 1000, `${LIDAR_SHAPES.size} buildings`);
  for (const [fp, row] of [...LIDAR_SHAPES, ...MAIN.LIDAR_SHAPES]) {
    assert.ok(map[fp], `${fp} is on the map`);
    assert.equal((row.length - 1) % 5, 0, String(fp));
    assert.ok(row[0] >= 20 && top(row) < 300, `${fp}: ${row[0]} to ${top(row)}`);
    for (let k = 1; k < row.length; k += 5) assert.ok(row[k] > row[0] && row[k + 3] > row[k + 1] && row[k + 4] > row[k + 2], `${fp} box ${(k - 1) / 5}`);
  }
  for (const fp of [...LIDAR_GONE, ...MAIN.LIDAR_GONE]) assert.ok(map[fp] && !LIDAR_SHAPES.has(fp), String(fp));
});

test('a building stands as tall as the scan says, and a torn down one is gone', () => {
  const city = regionCity('south-beach');
  const drawn = new Map();
  for (const b of city.buildings) if (LIDAR_SHAPES.has(b.fp)) drawn.set(b.fp, Math.max(drawn.get(b.fp) || 0, b.h));
  assert.ok(drawn.size > 600, `${drawn.size} drawn`);
  let off = 0;
  for (const [fp, h] of drawn) if (Math.abs(h - top(LIDAR_SHAPES.get(fp))) > 1 && Math.abs(h - map[fp].h) > 1) off++;
  assert.ok(off <= drawn.size * 0.05, `${off} of ${drawn.size} neither as scanned nor as mapped`);
  // Its boxes stay in city.buildings for the lots, but are neither drawn nor solid.
  const { skip } = homesOf(city);
  for (const b of city.buildings) if (LIDAR_GONE.has(b.fp)) assert.ok(skip.has(b), `${b.fp} is torn down`);
});

test('a tower on a wide base keeps its height', () => {
  let tall = 0;
  for (const [fp, row] of LIDAR_SHAPES) {
    if (map[fp].h < 60) continue;
    tall++;
    assert.ok(top(row) > 20, `${fp}: ${map[fp].h} m on the map, ${top(row)} m from the scan`);
  }
  assert.ok(tall > 10, `${tall} towers`);
});

test('the soft patches on a lawn do not move when the lots are numbered anew, and stay on the lawn', () => {
  const city = regionCity('south-beach'), G = city.lotGrid;
  const patches = (lot, grid, id) => {
    const out = [];
    const ao = { at() { return this; }, aoDisc: (x, z, r) => out.push([x, z, r]) };
    lawnMottle({ city: { lotGrid: grid }, ao }, { ...lot, id });
    return out;
  };
  let seen = 0;
  for (const lot of city.lots.filter((l) => l.type === 'park').slice(0, 40)) {
    const a = patches(lot, G, lot.id);
    const other = { ...G, id: G.id.map((v) => (v === lot.id ? 30000 : v === 30000 ? -1 : v)) };
    assert.deepEqual(patches(lot, other, 30000), a, `lot ${lot.id}`);
    for (const [x, z, r] of a) {
      seen++;
      for (const [u, v] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        const i = Math.floor((x + u * r - G.x0) / G.cell), j = Math.floor((z + v * r - G.z0) / G.cell);
        assert.equal(G.id[j * G.w + i], lot.id, `a patch of lot ${lot.id} reaches off its lawn`);
      }
    }
  }
  assert.ok(seen > 40, `${seen} patches`);
});
