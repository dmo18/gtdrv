// Lot ground and dressing for the real-map renderer (src/render/lotmesh.js,
// docs/REVAMP.md 6.2), on the 12-lot fixture (test/fixtures/lots-fixture.js)
// and on the real map's lots round the spawn street.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ChunkedBuilder, MeshBuilder } from '../src/render/meshbuilder.js';
import { lotGround, lotEdges, drawLotFeatures, lotsByTile, lotJob, DRAWN_T, LOT_GROUND, LOT_TYPES as LT, EDGE_Y } from '../src/render/lotmesh.js';
import { realLand } from '../src/render/citymesh.js';
import { compactFar, farBuilding } from '../src/render/realcity.js';
import { createCollisionWorld, addLotSolids, fillLotCollision } from '../src/world/collision.js';
import { makeLotsFixture, fixtureDressLot, LOT_TYPES } from './fixtures/lots-fixture.js';
import { createMiamiCity } from '../src/world/miami.js';
import { dressLot } from '../src/world/lots.js';

const KEYS = ['grass', 'asphalt', 'sidewalk', 'land', 'ground', 'sand', 'paint', 'ao', 'props', 'solid', 'detail', 'glow', 'trees', 'treesDetail', 'plain'];
const builders = () => {
  const B = {};
  for (const k of KEYS) B[k] = new ChunkedBuilder(1e7, 1, true, 4);
  return B;
};
// Every quad (4 vertices) or lone triangle (a lot cell split on its
// diagonal, lotCut) of a builder set, as [cx, cz, key].
const quads = (B, keys) => {
  const out = [];
  for (const k of keys) {
    for (const mb of B[k].map.values()) {
      const I = mb.idx;
      for (let t = 0; t < I.length;) {
        const n = I[t + 3] === I[t] && I[t + 4] === I[t + 2] ? 4 : 3;
        let x = 0, z = 0;
        for (let q = 0; q < n; q++) { x += mb.pos[(I[t] + q) * 3]; z += mb.pos[(I[t] + q) * 3 + 2]; }
        out.push([x / n, z / n, k]);
        t += n === 4 ? 6 : 3;
      }
    }
  }
  return out;
};
const tris = (B) => { let n = 0; for (const k of KEYS) for (const mb of B[k].map.values()) n += mb.idx.length / 3; return n; };

test('the renderer and the fixture use the contract\'s lot types', () => {
  assert.deepEqual(LT, LOT_TYPES);
  for (const t of LOT_TYPES) assert.equal(!!LOT_GROUND[t], t !== 'verge' && t !== 'airfield', t);
  for (let k = 0; k < LOT_TYPES.length; k++) assert.equal(DRAWN_T[k + 1], LOT_GROUND[LOT_TYPES[k]] ? 1 : 0);
  assert.equal(DRAWN_T[0], 0, 'no lot: no lot ground');
});

test('lot ground covers exactly the lot cells, in the material of each type', () => {
  const city = makeLotsFixture();
  const G = city.lotGrid;
  const B = builders();
  lotGround(city, B, 0, G.w, 0, G.h);
  const ground = quads(B, ['grass', 'asphalt', 'sidewalk', 'land', 'ground', 'sand']);
  let area = 0;
  for (const mb of ['grass', 'asphalt', 'sidewalk', 'land', 'ground', 'sand'].flatMap((k) => [...B[k].map.values()])) {
    for (let v = 0; v + 3 < mb.count; v += 4) area += Math.abs(mb.pos[(v + 1) * 3] - mb.pos[v * 3]) * Math.abs(mb.pos[(v + 2) * 3 + 2] - mb.pos[(v + 1) * 3 + 2]);
  }
  let cells = 0;
  for (let k = 0; k < G.w * G.h; k++) if (DRAWN_T[G.type[k]]) cells++;
  assert.equal(Math.round(area), cells * 25, 'drawn area = drawn lot cells');
  for (const [x, z, key] of ground) {
    const lot = city.lotAt(x, z);
    assert.ok(lot, `ground at ${x}, ${z} is in a lot`);
    assert.equal(LOT_GROUND[lot.type].key, key, `${lot.type} in ${key}`);
  }
  // The road band (z 70..80) and the building cells get nothing.
  assert.ok(ground.every(([, z]) => z < 70 || z > 80));
  assert.ok(!ground.some(([x, z]) => x > 10 && x < 20 && z > 10 && z < 20));
  // Lots of one type differ a little in tone (lot seed); types differ.
  const kinds = new Set(ground.map((q) => q[2]));
  assert.ok(kinds.size >= 5, [...kinds].join(' '));
});

// 0.11.0 (docs/PLAN_V3.md 13, LOTS): one ground per block. Lawns keep their
// concrete edging and grass band, a parking lot gets a concrete curb where
// its asphalt meets anything else, and paved lots meet with no border, no
// inlay and no pattern of their own.
test('lot edges: curbed lawns and curbed parking lots, no border between paved lots, inside their own lots only', () => {
  const city = makeLotsFixture();
  const G = city.lotGrid;
  const B = builders();
  const strips = lotEdges(city, B, 0, G.w, 0, G.h);
  const all = quads(B, ['grass', 'asphalt', 'sidewalk', 'land', 'ground', 'sand']);
  assert.ok(strips > 0, 'some edges');
  assert.equal(all.length, strips, 'one quad a strip');
  const kinds = new Set();
  for (const [x, z, key] of all) {
    const lot = city.lotAt(x, z);
    assert.ok(lot, `edge at ${x.toFixed(1)}, ${z.toFixed(1)} is in a lot`);
    assert.ok(['yard', 'park', 'grass', 'carpark'].includes(lot.type), `${lot.type} gets no edge`);
    kinds.add(`${lot.type === 'carpark' ? 'carpark' : 'lawn'} ${key}`);
  }
  // Lawns: a concrete edging (sidewalk) and a grass band (grass); parking
  // lots: a concrete curb (sidewalk).
  for (const k of ['lawn sidewalk', 'lawn grass', 'carpark sidewalk']) assert.ok(kinds.has(k), `${k} (${[...kinds].join(', ')})`);
  // Every strip lies on the lot layer between the ground and the flats.
  for (const k of ['grass', 'sidewalk']) for (const mb of B[k].map.values()) for (let v = 0; v < mb.count; v++) assert.ok(Math.abs(mb.pos[v * 3 + 1] - EDGE_Y) < 1e-6);
  // Same answer cut into row bands, as a streamed tile builds it.
  const B2 = builders();
  let n = 0;
  for (let j = 0; j < G.h; j += 7) n += lotEdges(city, B2, 0, G.w, j, Math.min(G.h, j + 7));
  assert.ok(n >= strips && n <= strips + G.w * 4, `${n} strips in bands, ${strips} whole`);
});

test('land under full lot cells is left out; the rest of the land stays', () => {
  const city = makeLotsFixture();
  city.districtOf = () => 'residential';
  const L = city.landGrid;
  const B = builders();
  realLand(city, B, 0, L.w - 1, 0, L.h - 1, 1, -0.06, false);
  const land = quads(B, ['land', 'ground']).concat();
  // Land quads are merged runs; count the drawn length instead.
  let drawn = 0;
  for (const k of ['land', 'ground']) for (const mb of B[k].map.values()) for (let v = 0; v + 3 < mb.count; v += 4) drawn += Math.abs(mb.pos[(v + 1) * 3] - mb.pos[v * 3]) * 5;
  const full = (L.w - 1) * (L.h - 1) * 25;
  assert.ok(land.length > 0, 'the road band and verges keep land');
  assert.ok(drawn < full * 0.5, `most land is under lots now (${drawn} of ${full} m2 drawn)`);
});

test('every lot type is dressed and drawn; solids collide from the city build, drawn or not', () => {
  const city = makeLotsFixture();
  const col = createCollisionWorld();
  const B = builders();
  const C = { city, R: null, ...B, lotStats: { lots: 0, features: 0 } };
  const feats = [];
  const drawnBy = {};
  // The whole job in one go (over() never says stop): no slices.
  for (const step of lotJob(C, city.lots.filter((l) => l.type !== 'verge' && l.type !== 'airfield'), fixtureDressLot, () => false)) assert.fail(step);
  for (const lot of city.lots) {
    feats.length = 0;
    fixtureDressLot(city, lot, feats);
    const B2 = builders();
    drawnBy[lot.type] = (drawnBy[lot.type] || 0) + drawLotFeatures({ ...C, ...B2, collision: null }, lot, feats, feats.length, { tree() {}, palm() {}, lamp() {}, bench() {}, bin() {}, bollard() {}, planter() {}, umbrella() {} });
    assert.ok(feats.length <= 24, `${lot.type}: at most 24 features`);
    assert.ok(feats.filter((f) => f.solid).length <= 12, `${lot.type}: at most 12 solid`);
    for (const f of feats) assert.equal(city.lotAt(f.x, f.z), lot, `${f.kind} of ${lot.type} lies in its lot`);
  }
  for (const t of ['yard', 'carpark', 'plaza', 'grass', 'works', 'beach', 'park', 'wateredge', 'site']) assert.ok(drawnBy[t] > 0, `${t} drew features`);
  assert.equal(drawnBy.verge, 0, 'verge stays bare');
  assert.ok(C.lotStats.lots >= 10 && C.lotStats.features > 40, JSON.stringify(C.lotStats));
  assert.ok(tris(B) > 500, 'geometry made');
  // Bays drew paint lines and parked cars in some of them.
  const cp = city.lots.find((l) => l.type === 'carpark');
  feats.length = 0;
  fixtureDressLot(city, cp, feats);
  assert.ok(feats.some((f) => f.kind === 'bay'));
  const B3 = builders();
  drawLotFeatures({ ...C, ...B3, collision: null }, cp, feats, feats.length, { tree() {}, palm() {}, lamp() {}, bench() {}, bin() {}, bollard() {}, planter() {}, umbrella() {} });
  assert.ok(B3.paint.map.size > 0 && B3.solid.map.size > 0, 'bay lines and parked cars');
  // Drawing adds no collision: the shapes come from fillLotCollision.
  assert.equal(col.boxes.length + col.circles.length + col.segments.length, 0, 'lotJob makes no shapes');
  const solid = fillLotCollision(city, col, fixtureDressLot);
  assert.equal(solid.length, col.boxes.length + col.circles.length + col.segments.length);
  assert.ok(solid.length > 5, `shapes ${solid.length}`);
  let nSolid = 0;
  for (const lot of city.lots) { if (lot.type === 'verge' || lot.type === 'airfield') continue; feats.length = 0; fixtureDressLot(city, lot, feats); nSolid += feats.filter((f) => f.solid).length; }
  assert.ok(solid.filter((s) => s.tag === 'lot').length >= nSolid, 'a shape for every solid feature');
  const it = solid.find((s) => s.kind === 1) || solid[0];
  const px = it.kind === 1 ? it.x : (it.x0 + it.x1) / 2, pz = it.kind === 1 ? it.z : (it.z0 + it.z1) / 2;
  assert.ok(col.resolveCircle(px + 0.05, pz, 0.5).hit);
  // Same lots, same shapes in the same order (a second world).
  const col2 = createCollisionWorld();
  const again = fillLotCollision(city, col2, fixtureDressLot);
  assert.deepEqual(again.map((s) => [s.kind, s.x, s.z, s.x0, s.z0, s.x1, s.z1, s.r, s.h, s.tag]), solid.map((s) => [s.kind, s.x, s.z, s.x0, s.z0, s.x1, s.z1, s.r, s.h, s.tag]));
});

test('solid shapes: circles, axis boxes and one capsule for a turned wall', () => {
  const col = createCollisionWorld();
  const list = [];
  addLotSolids(col, [
    { kind: 'tree', x: 0, z: 0, r: 0.4, h: 6, solid: true },
    { kind: 'wall', x: 10, z: 0, heading: 0, l: 8, w: 0.3, h: 1.6, solid: true },
    { kind: 'wall', x: 20, z: 0, heading: 0.6, l: 8, w: 0.3, h: 1.6, solid: true },
    { kind: 'towel', x: 30, z: 0, heading: 0, l: 2, w: 1, h: 0, solid: false },
  ], 4, list);
  assert.equal(list[0].kind, 1);
  assert.equal(list[1].kind, 0);
  assert.ok(Math.abs(list[1].x1 - list[1].x0 - 8) < 1e-9);
  // The turned wall: one capsule end to end, its half width as radius.
  assert.equal(list.length, 3);
  const w = list[2];
  assert.equal(w.kind, 2);
  assert.ok(Math.abs(Math.hypot(w.x1 - w.x0, w.z1 - w.z0) - 8) < 1e-9, 'its length');
  assert.ok(Math.abs((w.x0 + w.x1) / 2 - 20) < 1e-9 && Math.abs((w.z0 + w.z1) / 2) < 1e-9, 'its middle');
  assert.ok(Math.abs(w.r - 0.15) < 1e-9);
  for (const t of [-3.9, -2, 0, 1.3, 3.9]) assert.ok(col.resolveCircle(20 + Math.cos(0.6) * t, Math.sin(0.6) * t, 0.3).hit, `on the wall at ${t}`);
  // Clear beside it (0.5 m off the line: more than 0.15 + 0.3).
  assert.ok(!col.resolveCircle(20 - Math.sin(0.6) * 0.5, Math.cos(0.6) * 0.5, 0.3).hit, 'beside the wall');
  assert.ok(!col.resolveCircle(30, 0, 0.3).hit, 'not solid: no shape');
});

test('lots go to the tile of their center; verge and airfield are skipped', () => {
  const city = makeLotsFixture();
  const tileOf = (x, z) => (x < 100 ? 0 : 1) + (z < 75 ? 0 : 2);
  const by = lotsByTile(city, tileOf, 4);
  const all = by.flat();
  assert.equal(all.length, city.lots.filter((l) => l.type !== 'verge' && l.type !== 'airfield').length);
  for (let k = 0; k < 4; k++) for (const l of by[k]) assert.equal(tileOf((l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2), k);
  assert.deepEqual(lotsByTile({}, tileOf, 4), [[], [], [], []], 'no lots (the island)');
});

test('far buildings: hipped house roofs, parapets on the detail level', () => {
  const walls = new MeshBuilder(), plain = new MeshBuilder(), detail = new MeshBuilder();
  farBuilding(walls, plain, { x0: 0, z0: 0, x1: 12, z1: 8, h: 6 }, 0xf0e0c0, 0xb4583c, -0.3, true, detail);
  assert.equal(walls.idx.length / 3, 8, 'four walls');
  assert.equal(plain.idx.length / 3, 6, 'hipped roof: two slopes and two hips');
  let top = 0;
  for (let i = 1; i < plain.pos.length; i += 3) top = Math.max(top, plain.pos[i]);
  assert.ok(top > 7.5 && top < 9.5, `ridge at ${top}`);
  for (let i = 1; i < plain.nor.length; i += 3) assert.ok(plain.nor[i] > 0.5, 'roof faces up');
  const w2 = new MeshBuilder(), p2 = new MeshBuilder(), d2 = new MeshBuilder();
  farBuilding(w2, p2, { x0: 0, z0: 0, x1: 30, z1: 30, h: 40, vseed: 9 }, 0xd0d0d0, 0xb0b0b0, -0.3, false, d2);
  assert.equal(p2.idx.length / 3, 2, 'flat roof on the base level');
  assert.ok(d2.idx.length / 3 >= 24, 'parapet and roof plant on the detail level');
});

test('compactFar leaves out near tiles and far detail', () => {
  const full = Uint16Array.from({ length: 30 }, (_, i) => i);
  const ranges = [{ tile: 0, lvl: 0, start: 0, count: 12 }, { tile: 0, lvl: 1, start: 12, count: 6 }, { tile: 1, lvl: 0, start: 18, count: 12 }];
  let drawn = -1;
  const mesh = {
    visible: true,
    userData: { far: { full, ranges, state: new Uint8Array(3).fill(2) } },
    geometry: { index: { array: new Uint16Array(30), needsUpdate: false }, setDrawRange: (a, n) => { drawn = n; } },
  };
  assert.ok(compactFar(mesh, Uint8Array.of(0, 0), Uint8Array.of(1, 1)));
  assert.equal(drawn, 30);
  assert.ok(!compactFar(mesh, Uint8Array.of(0, 0), Uint8Array.of(1, 1)), 'nothing changed');
  compactFar(mesh, Uint8Array.of(0, 0), Uint8Array.of(0, 0));
  assert.equal(drawn, 24, 'detail off');
  compactFar(mesh, Uint8Array.of(1, 0), Uint8Array.of(0, 0));
  assert.equal(drawn, 12, 'tile 0 near');
  assert.deepEqual([...mesh.geometry.index.array.slice(0, 12)], [...full.slice(18, 30)]);
  compactFar(mesh, Uint8Array.of(1, 1), Uint8Array.of(0, 0));
  assert.equal(drawn, 0);
  assert.equal(mesh.visible, false);
  // A tile wholly inside the fog (detail 2) is left out at every level.
  compactFar(mesh, Uint8Array.of(0, 0), Uint8Array.of(2, 1));
  assert.equal(drawn, 12, 'tile 0 in the fog');
  assert.deepEqual([...mesh.geometry.index.array.slice(0, 12)], [...full.slice(18, 30)]);
  assert.equal(mesh.visible, true);
});

test('the real map: the spawn street lots are dressed, fast enough to stream', () => {
  const data = JSON.parse(fs.readFileSync(new URL('../src/world/data/miami.json', import.meta.url), 'utf8'));
  const city = createMiamiCity(data);
  assert.ok(city.lots.length > 1000 && city.lotGrid);
  const s = city.spawn, G = city.lotGrid;
  // The 300 m square round the spawn: lot ground on every typed cell.
  const i0 = Math.floor((s.x - 150 - G.x0) / G.cell), j0 = Math.floor((s.z - 150 - G.z0) / G.cell);
  const B = builders();
  lotGround(city, B, i0, i0 + 60, j0, j0 + 60);
  const ground = quads(B, ['grass', 'asphalt', 'sidewalk', 'land', 'ground', 'sand']);
  assert.ok(ground.length > 20);
  for (const [x, z] of ground) assert.ok(city.lotAt(x, z) && !city.onRoad(x, z), 'lot ground is never on a road');
  // Dressing the lots of that square, slice by slice.
  const lots = city.lots.filter((l) => Math.abs((l.x0 + l.x1) / 2 - s.x) < 150 && Math.abs((l.z0 + l.z1) / 2 - s.z) < 150 && l.type !== 'verge');
  const C = { city, R: null, ...builders(), lotStats: { lots: 0, features: 0 } };
  const t0 = performance.now();
  let slices = 0;
  for (const step of lotJob(C, lots, dressLot, () => true)) { slices++; void step; }
  const ms = performance.now() - t0;
  assert.equal(C.lotStats.lots, lots.length);
  assert.ok(C.lotStats.features > lots.length, `features ${C.lotStats.features} for ${lots.length} lots`);
  assert.ok(slices >= lots.length, 'a slice per lot at least');
  assert.ok(ms / slices < 2, `average slice ${(ms / slices).toFixed(2)} ms`);
});

test('streaming: static matrices, packed far level, no tiles in fast or high flight, trees by distance', async () => {
  const { buildRealCity, FLY_HOLD, TREE_NEAR_R, TREE_FAR_R, TILE } = await import('../src/render/realcity.js');
  const data = JSON.parse(fs.readFileSync(new URL('../src/world/data/miami.json', import.meta.url), 'utf8'));
  const city = createMiamiCity(data);
  const rect = { u0: 0, u1: 1, v0: 0, v1: 1, w: 64, h: 64 };
  const rects = new Proxy({}, { get: (o, k) => (typeof k === 'string' ? rect : undefined) });
  const tex = new Proxy({}, { get: (o, k) => (k === 'decals' || k === 'details' ? { rects } : {}) });
  const warn = console.warn;
  console.warn = () => {};
  let group;
  try {
    group = buildRealCity(city, createCollisionWorld(), { textures: tex });
  } finally {
    console.warn = warn;
  }
  const st = group.userData.stream;
  // The city is left out of the per-frame matrix walk; its parts never
  // recompute their matrices.
  assert.equal(group.matrixWorldAutoUpdate, false);
  let auto = 0;
  group.traverse((o) => { if (o.matrixAutoUpdate && o.name !== 'windsock') auto++; });
  assert.equal(auto, 0, 'static parts');
  // Far level: packed vertex data.
  const far = [];
  group.traverse((o) => { if (o.isMesh && o.name === 'far') far.push(o); });
  assert.ok(far.length > 0);
  for (const m of far) {
    assert.ok(m.geometry.attributes.normal.array instanceof Int8Array && m.geometry.attributes.normal.normalized);
    assert.ok(m.geometry.attributes.color.array instanceof Uint8Array && m.geometry.attributes.color.normalized);
  }
  // Flying high or fast over unbuilt streets: nothing new is started.
  const s = city.spawn;
  const cam = { position: { x: s.x + 3 * TILE, y: FLY_HOLD.height + 20, z: s.z } };
  const built0 = st.stats.built;
  for (let i = 0; i < 40; i++) st.update(cam, 3);
  assert.equal(st.stats.built, built0, 'high: no tiles');
  cam.position.y = 2;
  st.stats.speed = FLY_HOLD.speed + 10;
  for (let i = 0; i < 40; i++) st.update(cam, 3);
  assert.equal(st.stats.built, built0, 'fast: no tiles');
  st.stats.speed = 10;
  for (let i = 0; i < 400 && st.stats.built === built0; i++) st.update(cam, 3);
  assert.ok(st.stats.built > built0, 'slow and low: tiles build again');
  // Tile groups added later are static too.
  for (const t of st.tiles) if (t.group) assert.equal(t.group.matrixAutoUpdate, false);
  // Trees by distance (Normal tier), at the spawn street: every tree of
  // a shown tile is an instance of the tree batch, in its near shape
  // within TREE_NEAR_R, its far shape within TREE_FAR_R, else the
  // distant one (a few meters of hysteresis at each edge).
  cam.position.x = s.x;
  cam.position.z = s.z;
  st.flush(cam);
  st.update(cam, 3);
  const trees = st.trees();
  assert.ok(trees && trees.mesh.isBatchedMesh, 'the tree batch');
  assert.ok(!group.children.some((o) => o.name === 'tile' && o.children.some((m) => m.name === 'trees-detail')), 'no tree meshes in the tiles');
  // No tree changes shape inside NO_POP_R (treebatch.js), whatever the
  // tier asks: the near shape reaches at least that far.
  const { NO_POP_R } = await import('../src/render/treebatch.js');
  const NEAR = Math.max(NO_POP_R, TREE_NEAR_R[1]), FAR = Math.max(NEAR + 20, TREE_FAR_R[1]);
  assert.ok(NEAR >= 60, 'no shape change within 60 m');
  let near = 0, far2 = 0, distant = 0;
  for (const t of st.tiles) {
    if (!t.group) continue;
    const e = trees.tiles.get(t.k);
    if (!e) continue;
    assert.equal(e.shown, t.shown);
    for (let i = 0; i < e.n; i++) {
      const d = Math.hypot(e.px[i] - cam.position.x, e.pz[i] - cam.position.z);
      const vis = trees.mesh.getVisibleAt(e.ids[i]);
      assert.equal(vis, t.shown, 'drawn while its tile is shown');
      if (!t.shown) continue;
      const lod = e.lod[i];
      if (d < NEAR) { near++; assert.equal(lod, 2, `tree ${d.toFixed(0)} m near`); }
      else if (d > NEAR + 5 && d < FAR) { far2++; assert.equal(lod, 1, `tree ${d.toFixed(0)} m far`); }
      else if (d > FAR + 9) { distant++; assert.equal(lod, 0, `tree ${d.toFixed(0)} m distant`); }
      // The batch draws the shape the tree asks for.
      const geo = trees.mesh.getGeometryIdAt(e.ids[i]);
      assert.equal(geo, e.sp[i] * 3 + lod);
    }
  }
  assert.ok(near > 0 && far2 > 0 && distant > 0, `near ${near}, far ${far2}, distant ${distant}`);
  // Shadows: each shown tile casts through position-only proxies (one per
  // quarter at most) on SHADOW_LAYER; its drawn meshes do not cast,
  // except the cut-out detail (fences, railings: alpha-tested).
  // (Every shown tile's reveal finished first: a tile the update above built
  // or showed in its real-time budget lets its meshes out a few a frame,
  // the ones still waiting on no layer at all, realcity.js revealStep. On a
  // slow run that was a drawn mesh off layer 0 here, one run in several.)
  st.flush(cam);
  const { SHADOW_LAYER } = await import('../src/render/realcity.js');
  const M = group.userData.materials;
  let proxies = 0;
  for (const t of st.tiles) {
    if (!t.group) continue;
    let mine = 0;
    for (const m of t.meshes) {
      if (m.name === 'shadow-proxy') {
        mine++;
        assert.equal(m.layers.mask, 1 << SHADOW_LAYER);
        assert.ok(m.castShadow && !m.geometry.attributes.normal && !m.geometry.attributes.color, 'positions only');
      } else if (m.castShadow) assert.equal(m.material, M.detailMat, `${m.name} casts`);
      else {
        // On layer 0, or waiting for its turn in the reveal with layer 0
        // saved (realcity.js revealStep, userData.heldMask). The flush above
        // lets out every mesh that is to be seen; one of a tile that is no
        // longer shown keeps waiting, on no layer, until the tile shows again.
        const held = m.userData.heldMask;
        const waiting = held !== undefined && held !== -1;
        assert.ok(waiting ? (held & 1) === 1 && m.layers.mask === 0 : m.layers.isEnabled(0), `${m.name || m.userData.key} is on layer 0`);
        if (t.shown && m.visible) assert.ok(!waiting, `${m.name || m.userData.key} of a shown tile is let out by the flush`);
      }
    }
    assert.ok(mine <= 4);
    proxies += mine;
  }
  assert.ok(proxies > 0);
  // Moving off: the trees left behind fall back to their far shapes.
  cam.position.x = s.x + 200;
  st.update(cam, 3);
  for (const e of trees.tiles.values()) {
    if (!e.shown) continue;
    for (let i = 0; i < e.n; i++) if (Math.hypot(e.px[i] - cam.position.x, e.pz[i] - cam.position.z) > NEAR + 5) assert.notEqual(e.lod[i], 2);
  }
  // A renderer without multi-draw: the trees go back into the tiles.
  st.setTreeBatch(false);
  assert.equal(st.trees(), null);
  assert.ok(!group.children.some((o) => o.isBatchedMesh), 'the batch is gone');
  let stamped = 0;
  for (const t of st.tiles) if (t.group && t.shown) stamped += t.meshes.filter((m) => m.name === 'trees-detail').length;
  assert.ok(stamped > 0, 'tree meshes in the rebuilt tiles');
});

// ---- 0.11.0 (docs/PLAN_V3.md 13, LOTS): no flicker, no primitives ----
test('height steps: land, lot ground, edging and flats each 2 cm or more apart, all under the road; groundAt stays 0', async () => {
  const { LOT_Y, EDGE_Y, FLAT_Y } = await import('../src/render/lotmesh.js');
  const { LAND_Y } = await import('../src/render/citymesh.js');
  assert.ok(LOT_Y - LAND_Y >= 0.02 - 1e-9, `lot ${LOT_Y} over land ${LAND_Y}`);
  assert.ok(EDGE_Y - LOT_Y >= 0.02 - 1e-9 && FLAT_Y - EDGE_Y >= 0.02 - 1e-9, 'edging and flats');
  assert.ok(FLAT_Y <= 0.006 && LOT_Y >= -0.04, 'within a few cm of groundAt (0 on a lot)');
  // Drawn: every lot ground quad at LOT_Y; drives, paths, bay lines at FLAT_Y.
  const city = makeLotsFixture();
  const G = city.lotGrid;
  const B = builders();
  lotGround(city, B, 0, G.w, 0, G.h);
  for (const k of ['grass', 'asphalt', 'sidewalk', 'ground', 'sand']) for (const mb of B[k].map.values()) for (let v = 0; v < mb.count; v++) assert.ok(Math.abs(mb.pos[v * 3 + 1] - LOT_Y) < 1e-6);
  // No per-lot tone: one color per ground.
  for (const k of ['grass', 'sidewalk']) {
    const cols = new Set();
    for (const mb of B[k].map.values()) for (let v = 0; v < mb.count; v++) cols.add(mb.col.slice(v * 3, v * 3 + 3).join());
    assert.ok(cols.size <= 1, `${k}: ${cols.size} colors`);
  }
  const C = { city, R: {}, ...builders(), lotStats: { lots: 0, features: 0 } };
  const stamps = { tree() {}, palm() {}, lamp() {}, bench() {}, bin() {}, bollard() {}, planter() {}, umbrella() {} };
  for (const lot of city.lots) {
    const feats = [];
    fixtureDressLot(city, lot, feats);
    drawLotFeatures(C, lot, feats.filter((f) => f.kind === 'drive' || f.kind === 'path' || f.kind === 'bay'), feats.filter((f) => f.kind === 'drive' || f.kind === 'path' || f.kind === 'bay').length, stamps);
  }
  let n = 0;
  for (const k of ['sidewalk', 'paint']) for (const mb of C[k].map.values()) for (let v = 0; v < mb.count; v++) { n++; assert.ok(Math.abs(mb.pos[v * 3 + 1] - FLAT_Y) < 1e-6); }
  assert.ok(n > 0);
});

test('far ground matches the near ground: the near color times its picture\'s mean color', async () => {
  const { FAR_LOT_COL, farGroundColor, TEX_MEAN } = await import('../src/render/lotmesh.js');
  for (let k = 0; k < LT.length; k++) {
    const g = LOT_GROUND[LT[k]];
    if (!g) { assert.equal(FAR_LOT_COL[k + 1], 0); continue; }
    assert.ok(TEX_MEAN[g.key], g.key);
    assert.equal(FAR_LOT_COL[k + 1], farGroundColor(g.col, g.key), LT[k]);
  }
  // One ground per block: paved lots share one color, lawns another.
  assert.equal(LOT_GROUND.plaza.col, LOT_GROUND.wateredge.col);
  assert.equal(LOT_GROUND.yard.col, LOT_GROUND.park.col);
  assert.equal(LOT_GROUND.grass.col, LOT_GROUND.park.col);
});

test('hedges, beds and shrubs are low soft forms, not boxes or cones', () => {
  const city = makeLotsFixture();
  const lot = city.lots.find((l) => l.type === 'yard');
  const stamps = { tree() {}, palm() {}, lamp() {}, bench() {}, bin() {}, bollard() {}, planter() {}, umbrella() {} };
  const feats = [
    { kind: 'hedge', x: lot.x0 + 5, z: lot.z0 + 5, heading: 0, l: 8, w: 0.7, h: 0.95, r: 0, solid: true, v: 1 },
    { kind: 'bed', x: lot.x0 + 5, z: lot.z0 + 8, heading: 0, l: 8, w: 1.4, h: 0, r: 0, solid: true, v: 2 },
    { kind: 'shrub', x: lot.x0 + 3, z: lot.z0 + 3, heading: 0, l: 0, w: 0, h: 1.15, r: 0.9, solid: false, v: 3 },
  ];
  for (const f of feats) {
    const B = builders();
    const C = { city, R: {}, ...B, lotStats: { lots: 0, features: 0 } };
    drawLotFeatures(C, lot, [f], 1, stamps);
    const mb = [...B.props.map.values()][0];
    let top = -Infinity, ups = 0, slanted = 0;
    for (let v = 0; v < mb.count; v++) {
      top = Math.max(top, mb.pos[v * 3 + 1]);
      const nx = Math.abs(mb.nor[v * 3]), ny = mb.nor[v * 3 + 1], nz = Math.abs(mb.nor[v * 3 + 2]);
      if (ny > 0.99) ups++;
      // Not along any axis (a box's normals all are).
      else if (nx < 0.99 && Math.abs(ny) < 0.99 && nz < 0.99) slanted++;
    }
    const h = top - (-0.035);
    assert.ok(h <= (f.kind === 'hedge' ? 1.0 : 1.2) + 1e-6 && h > 0.5, `${f.kind}: ${h.toFixed(2)} m tall`);
    // A box has only straight-up and level normals; a soft top has many slanted ones.
    assert.ok(slanted >= mb.count * 0.5 && ups <= mb.count * 0.25, `${f.kind}: ${slanted} slanted, ${ups} up of ${mb.count}`);
    assert.ok(mb.idx.length / 3 <= (f.kind === 'shrub' ? 140 : 160), `${f.kind}: ${mb.idx.length / 3} triangles`);
    for (let i = 0; i < mb.pos.length; i++) assert.ok(Number.isFinite(mb.pos[i]) && Number.isFinite(mb.nor[i]));
  }
});
