// The Low tier's triangle cuts (120k triangles on screen, docs/STATUS.md
// "Low tier under 120k triangles"): every cut is Low only; Normal and High
// draw what they drew before.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { MeshBuilder } from '../src/render/meshbuilder.js';
import { createTreeBatch, TREE_STRIDE, NO_POP_R, CELL } from '../src/render/treebatch.js';
import { createWater } from '../src/render/water.js';
import { createMiamiCity } from '../src/world/miami.js';
import { createCollisionWorld } from '../src/world/collision.js';
import { LOT_NEAR_MAX, LOT_NEAR_TIER_MAX } from '../src/systems/parked.js';
import { compactFar, buildRealCity, NEAR_BY_TIER, MID_BY_TIER, LOD, PROPS_R, TREE_TOP, TREE_HIDE_R, TREE_NEAR_R, TREE_FAR_R, TREE_MIN_NEAR, FAR_DETAIL_BY_TIER } from '../src/render/realcity.js';

function shape(n) {
  const b = new MeshBuilder(true);
  for (let i = 0; i < n; i++) b.box(i, 0, i + 0.5, 0.5, 0, 1, 0xffffff);
  return b;
}

test('Low ranges: Normal and High keep theirs, Low draws less', () => {
  assert.deepEqual(NEAR_BY_TIER.slice(1), [300, 340]);
  assert.deepEqual(MID_BY_TIER.slice(1), [LOD.mid, LOD.mid]);
  assert.deepEqual(TREE_TOP.slice(1), [2, 2]);
  assert.deepEqual(TREE_MIN_NEAR.slice(1), [NO_POP_R, NO_POP_R]);
  assert.deepEqual(TREE_HIDE_R.slice(1), [Infinity, Infinity]);
  assert.deepEqual(LOT_NEAR_TIER_MAX.slice(1), [LOT_NEAR_MAX, LOT_NEAR_MAX]);
  assert.ok(NEAR_BY_TIER[0] < NEAR_BY_TIER[1] && MID_BY_TIER[0] < LOD.mid && TREE_TOP[0] === 2 && LOT_NEAR_TIER_MAX[0] < LOT_NEAR_MAX);
  // Props are never drawn past the middle level, the far detail never inside the near tiles.
  assert.ok(PROPS_R[0] <= MID_BY_TIER[0] && FAR_DETAIL_BY_TIER[0] >= NEAR_BY_TIER[0]);
  // Tree cells are hidden only well past the no-pop ring and the far shape.
  assert.ok(TREE_HIDE_R[0] > Math.max(NO_POP_R, TREE_NEAR_R[0]) + 20 && TREE_HIDE_R[0] > TREE_FAR_R[0] + CELL);
});

test('tree batch on Low: the near shape by the street, the far shape past it, far cells left out', () => {
  const sp = [{ distant: shape(1), far: shape(3), near: shape(9) }];
  const batch = createTreeBatch(sp, new THREE.MeshBasicMaterial(), 64);
  // Trees on a line east of the camera, 10 m to 290 m.
  const n = 29, data = new Float32Array(n * TREE_STRIDE);
  for (let i = 0; i < n; i++) data.set([0, 10 + i * 10, 0, 1, 0, 1, 1, 1, 1], i * TREE_STRIDE);
  batch.addTile(0, data, n, 0, -150, 300, true);
  const cam = { position: { x: 0, y: 2, z: 0 } };
  const e = batch.tiles.get(0);
  const xOf = (k) => e.px[k];
  // Normal: the near shape inside NO_POP_R, every tree drawn.
  batch.update(cam, 45, 120);
  for (let k = 0; k < n; k++) {
    if (xOf(k) < NO_POP_R) assert.equal(e.lod[k], 2);
    assert.equal(batch.mesh.getVisibleAt(e.ids[k]), true);
  }
  // Low: the near shape beside the street (inside TREE_MIN_NEAR), the far one past it, the cells past TREE_HIDE_R hidden.
  batch.update(cam, TREE_NEAR_R[0], TREE_FAR_R[0], TREE_TOP[0], TREE_HIDE_R[0], TREE_MIN_NEAR[0]);
  for (let k = 0; k < n; k++) {
    const r0 = Math.max(TREE_MIN_NEAR[0], TREE_NEAR_R[0]);
    if (xOf(k) < r0) assert.equal(e.lod[k], 2, `near shape at ${xOf(k)} m`);
    // (a tree already drawn near keeps that shape for 4 m more: treebatch.js, no flicker at the edge)
    else if (xOf(k) < r0 + 4) assert.equal(e.lod[k], 2, `near shape kept at ${xOf(k)} m`);
    else if (xOf(k) < NO_POP_R) assert.equal(e.lod[k], 1, `far shape at ${xOf(k)} m`);
    const cellFar = Math.floor(xOf(k) / CELL) * CELL + CELL / 2;
    const vis = batch.mesh.getVisibleAt(e.ids[k]);
    if (cellFar > TREE_HIDE_R[0] + CELL) assert.equal(vis, false, `tree at ${xOf(k)} m hidden`);
    if (cellFar + CELL < TREE_HIDE_R[0]) assert.equal(vis, true, `tree at ${xOf(k)} m drawn`);
  }
  assert.ok(batch.stats.tris[2] > 0 && batch.stats.drawn < n);
  // A game started on Low has nothing to keep: the far shape from the ring itself on, the distant one from TREE_FAR_R.
  const fresh = createTreeBatch(sp, new THREE.MeshBasicMaterial(), 64);
  fresh.addTile(0, data, n, 0, -150, 300, true);
  fresh.update(cam, TREE_NEAR_R[0], TREE_FAR_R[0], TREE_TOP[0], TREE_HIDE_R[0], TREE_MIN_NEAR[0]);
  const f = fresh.tiles.get(0), ring = Math.max(TREE_MIN_NEAR[0], TREE_NEAR_R[0]);
  for (let k = 0; k < n; k++) if (f.px[k] < NO_POP_R) assert.equal(f.lod[k], f.px[k] < ring ? 2 : f.px[k] < TREE_FAR_R[0] ? 1 : 0, `started on Low, ${f.px[k]} m`);
  // Back to Normal: everything as before.
  batch.update(cam, 45, 120);
  for (let k = 0; k < n; k++) {
    if (xOf(k) < NO_POP_R) assert.equal(e.lod[k], 2);
    assert.equal(batch.mesh.getVisibleAt(e.ids[k]), true);
  }
});

test('sea patch: the Low tier draws a quarter of the triangles, Normal the full grid', () => {
  const w = createWater({});
  const full = w.near.geometry.index.count;
  w.near.userData.setCoarse(true);
  assert.equal(w.near.geometry.index.count * 4, full);
  // Every coarse point is a point of the fine grid on even rows and columns.
  const idx = w.near.geometry.index.array, row = Math.round(Math.sqrt(w.near.geometry.attributes.position.count));
  for (let i = 0; i < idx.length; i++) assert.ok((idx[i] % row) % 2 === 0 && Math.floor(idx[i] / row) % 2 === 0);
  // Snapped to the coarse cells: the points sit on a fixed world grid as the camera moves.
  w.update(0, { x: 7, y: 2, z: 3 });
  const p0 = w.near.position.x;
  w.update(0, { x: 13, y: 2, z: 3 });
  assert.ok(Math.abs(p0 % 12.5) < 1e-9 && Math.abs(w.near.position.x % 12.5) < 1e-9);
  w.near.userData.setCoarse(false);
  assert.equal(w.near.geometry.index.count, full);
});

test('South Beach tile: roof plant and belt courses are Normal detail (Low draws less, Normal the same total)', () => {
  const region = 'south-beach';
  const city = createMiamiCity(JSON.parse(fs.readFileSync(new URL(`../src/world/data/${region}.json`, import.meta.url), 'utf8')), { region });
  const rect = { u0: 0, u1: 1, v0: 0, v1: 1, w: 64, h: 64 };
  const rects = new Proxy({}, { get: (o, k) => (typeof k === 'string' ? rect : undefined) });
  const tex = new Proxy({}, { get: (o, k) => (k === 'decals' || k === 'details' ? { rects } : {}) });
  const warn = console.warn;
  console.warn = () => {};
  let group;
  try {
    group = buildRealCity(city, createCollisionWorld(), { textures: tex, startNear: -1 });
  } finally {
    console.warn = warn;
  }
  const st = group.userData.stream;
  const t = st.tiles[st.tileOf(4902, 160)];
  const job = st.tileJob(t, false);
  while (!job.next().done);
  let low = 0, normal = 0, high = 0, all = 0;
  for (const m of t.meshes) {
    if (m.name || m.layers.mask !== 1 || !m.userData.tierRanges) continue; // the plain (unnamed, view layer) meshes
    const r = m.userData.tierRanges;
    low += r[1]; normal += r[3]; high += r[5]; all += m.geometry.index.count;
    // Each tier's share is one range inside the index.
    for (let k = 0; k < 3; k++) assert.ok(r[2 * k] >= 0 && r[2 * k] + r[2 * k + 1] <= m.geometry.index.count);
  }
  // Low (short of draws) has the walls of a tile in one mesh, the rest is by quarter.
  const walls = t.meshes.filter((m) => m.userData.key === 'plain');
  const onLow = walls.filter((m) => (m.userData.tierRanges ? m.userData.tierRanges[1] : 1) > 0);
  assert.equal(onLow.length, 1, `${onLow.length} wall draws a tile on Low`);
  assert.ok(walls.length > 1, 'what only Normal and High show is by quarter');
  // Normal and High draw every plain triangle but Low's bare roofs (meshbuilder.js LOW_ONLY);
  // Low leaves the roof plant, the sunk roofs and their parapets out.
  assert.equal(normal, high);
  assert.ok(all > high && all - high < (all - low) / 4, `Low-only ${(all - high) / 3} of ${all / 3}`);
  assert.ok(low < normal * 0.85, `Low ${low / 3} of ${normal / 3} plain triangles`);
});

test('far level: Low leaves out the parapets and roof plant (level 2) at every distance, Normal draws them with the detail level', () => {
  const full = Uint16Array.from({ length: 24 }, (_, i) => i);
  const ranges = [{ tile: 0, lvl: 0, start: 0, count: 12 }, { tile: 0, lvl: 1, start: 12, count: 6 }, { tile: 0, lvl: 2, start: 18, count: 6 }];
  let drawn = -1;
  const mesh = {
    visible: true,
    userData: { far: { full, ranges, state: new Uint8Array(3).fill(2) } },
    geometry: { index: { array: new Uint16Array(24), needsUpdate: false }, setDrawRange: (a, n) => { drawn = n; } },
  };
  compactFar(mesh, Uint8Array.of(0), Uint8Array.of(1));
  assert.equal(drawn, 24, 'Normal, near: all levels');
  compactFar(mesh, Uint8Array.of(0), Uint8Array.of(0));
  assert.equal(drawn, 12, 'Normal, far off: base level only');
  compactFar(mesh, Uint8Array.of(0), Uint8Array.of(1), true);
  assert.equal(drawn, 18, 'Low, near: base and small buildings, no parapets');
  compactFar(mesh, Uint8Array.of(0), Uint8Array.of(0), true);
  assert.equal(drawn, 12, 'Low, far off: base level only');
});
