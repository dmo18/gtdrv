// The street tiles' worker hand-over (render/realcity.js fillTile, packTile,
// opts.tileFetch; render/tileworker.js fillAndPack): a tile whose arrays
// were made from a second copy of the map is the same tile, mesh for mesh
// and number for number, as one the page built itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { createCollisionWorld } from '../src/world/collision.js';
import { buildRealCity } from '../src/render/realcity.js';
import { fillAndPack, makeCity } from '../src/render/tileworker.js';
import { tileWorkerFits } from '../src/render/tilefetch.js';

const data = fs.readFileSync(new URL('../src/world/data/south-beach.json', import.meta.url), 'utf8');
const newCity = () => createMiamiCity(JSON.parse(data), { region: 'south-beach' });
const rect = { u0: 0, u1: 1, v0: 0, v1: 1, w: 64, h: 64 };
const rects = new Proxy({}, { get: (o, k) => (typeof k === 'string' ? rect : undefined) });
const textures = new Proxy({}, { get: (o, k) => (k === 'decals' || k === 'details' ? { rects } : {}) });
function quiet(f) {
  const warn = console.warn;
  console.warn = () => {};
  try { return f(); } finally { console.warn = warn; }
}
const same = (a, b, what) => {
  assert.equal(a.length, b.length, what + ' length');
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) assert.fail(`${what} differs at ${i}: ${a[i]} and ${b[i]}`);
};
function meshFacts(m) {
  const g = m.geometry;
  return {
    name: m.name, key: m.userData.key || '', order: m.renderOrder, cast: m.castShadow, receive: m.receiveShadow, layer: m.layers.mask,
    ranges: JSON.stringify(m.userData.tierRanges || null), draw: [g.drawRange.start, g.drawRange.count],
    radius: g.boundingSphere.radius, box: [...g.boundingBox.min.toArray(), ...g.boundingBox.max.toArray()],
    attrs: Object.keys(g.attributes).sort().join(),
  };
}

test('a tile filled and packed from a second copy of the map is the tile the page builds', () => {
  const camAt = (x, z) => ({ position: { x, y: 3, z } });
  // The page alone.
  const cityA = newCity();
  const a = quiet(() => buildRealCity(cityA, createCollisionWorld(), { textures })).userData.stream;
  // The page with a worker's stand-in: a core on its own city, asked in the same call.
  const cityB = newCity(), cityC = newCity();
  const core = quiet(() => buildRealCity(cityC, null, { fillOnly: true, rects: { R: rects, DR: rects } }));
  let asked = 0;
  const tileFetch = {
    ready: () => true,
    rects() {},
    ask(k, batch, cb) { asked++; cb(structuredClone(fillAndPack(core, k, batch).msg)); },
  };
  const b = quiet(() => buildRealCity(cityB, createCollisionWorld(), { textures, tileFetch })).userData.stream;
  const spawn = cityA.spawn;
  // A drive north: each stream builds what it wants with a frame's budget,
  // one stream after the other and on a counted clock. (Never two maps'
  // builds between each other's slices, which the game never does, a map
  // to a page or a worker: the page's tile 216 then read 618 or 1086
  // asphalt triangles for 600 on a slow runner, one run in two; and the
  // budget must not follow the runner's speed.)
  let builtBoth = 0;
  for (const s of [a, b]) {
    let work = 0;
    s.setWorkClock(() => (work += 0.01));
    for (let i = 0; i < 400; i++) s.update(camAt(spawn.x, spawn.z - i * 2), 3);
  }
  assert.ok(asked > 3, `the stand-in was asked (${asked})`);
  assert.ok(b.stats.workerUsed > 3, `and its tiles were used (${b.stats.workerUsed})`);
  for (let k = 0; k < a.tiles.length; k++) {
    const ta = a.tiles[k], tb = b.tiles[k];
    if (!ta.group || !tb.group) continue;
    builtBoth++;
    assert.equal(ta.meshes.length, tb.meshes.length, `tile ${k}: meshes`);
    assert.deepEqual(ta.tris, tb.tris, `tile ${k}: triangle counts`);
    for (let n = 0; n < ta.meshes.length; n++) {
      const ma = ta.meshes[n], mb = tb.meshes[n], what = `tile ${k} mesh ${n} (${ma.name || ma.userData.key})`;
      assert.deepEqual(meshFacts(ma), meshFacts(mb), what);
      for (const at of Object.keys(ma.geometry.attributes)) same(ma.geometry.attributes[at].array, mb.geometry.attributes[at].array, `${what} ${at}`);
      same(ma.geometry.index.array, mb.geometry.index.array, what + ' index');
    }
  }
  assert.ok(builtBoth > 3, `tiles compared (${builtBoth})`);
});

test('a tile with a broken prop is never taken from the worker', () => {
  const city = newCity();
  let asked = [];
  const tileFetch = { ready: () => true, rects() {}, ask(k, batch, cb) { asked.push(k); cb(null); } };
  const s = quiet(() => buildRealCity(city, createCollisionWorld(), { textures, tileFetch })).userData.stream;
  const far = { position: { x: city.spawn.x, y: 3, z: city.spawn.z - 900 } };
  const k = s.tileOf(far.position.x, far.position.z);
  s.propBreak(far.position.x, far.position.z);
  for (let i = 0; i < 300; i++) s.update(far, 3);
  assert.ok(s.tiles[k].group, 'the tile is built');
  assert.ok(!asked.includes(k), 'by the page');
  assert.ok(asked.length > 0, 'while other tiles were asked for');
});

test('the worker is only for devices with the memory and a core for a second map', () => {
  assert.equal(tileWorkerFits({ memory: 8, cores: 8 }), true);
  assert.equal(tileWorkerFits({ memory: 0, cores: 0 }), true);
  assert.equal(tileWorkerFits({ memory: 2, cores: 8 }), false);
  assert.equal(tileWorkerFits({ memory: 8, cores: 2 }), false);
  assert.equal(tileWorkerFits(null), true);
});

// D 2026-12-31 ("the dock sinks if you drive over it"): the worker's copy of
// the map had no region pier, no garages and no street fronts, so a tile it
// filled drew no deck at Lummus Landing (the car stood over open water) and
// 15 of South Beach's 350 tiles differed from what the page builds and from
// what is solid.
test("the worker's own map carries the docks, garages and street fronts the page's map does", () => {
  const c = quiet(() => makeCity('south-beach', JSON.parse(data)));
  const pier = c.piers.find((p) => p.label === 'Lummus Landing');
  assert.ok(pier, 'the region pier');
  assert.ok(c.fronts, 'the street fronts are planned');
  assert.ok(c.garages && c.garages.length > 0, 'the garages');
  const core = quiet(() => buildRealCity(c, null, { fillOnly: true, rects: { R: rects, DR: rects } }));
  const k = core.tileOf((pier.x0 + pier.x1) / 2, (pier.z0 + pier.z1) / 2);
  const { msg } = fillAndPack(core, k, 0);
  assert.ok(msg.tris.wood >= 2, `the pier's deck is in its tile (${msg.tris.wood} wood triangles)`);
  // One place makes a map ready for tiles, and both sides use it.
  const src = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
  const game = src('../src/game.js');
  assert.ok(/dressForTiles\(city\)/.test(game) && !/\battachExplore\(|\bplanFronts\(/.test(game), 'game.js readies its map through world/tilecity.js alone');
  assert.ok(/dressForTiles\(/.test(src('../src/render/tileworker.js')), 'and so does the worker');
});
