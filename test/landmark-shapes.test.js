// B1 landmark buildings (docs/STATUS.md): each recipe of
// world/landmarkshapes.js binds to its real footprint, stays small,
// keeps off the roads and cannot be entered.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { createCollisionWorld, fillCollision } from '../src/world/collision.js';
import { LANDMARK_SHAPES, landmarkShapesOf, inside, triangulate, area2 } from '../src/world/landmarkshapes.js';
import { landmarkTriangles } from '../src/render/landmarkmesh.js';

const data = JSON.parse(fs.readFileSync(new URL('../src/world/data/miami.json', import.meta.url), 'utf8'));
const city = createMiamiCity(data);
const LM = landmarkShapesOf(city);

test('B1: every recipe binds to boxes of its footprint, with a stable id', () => {
  assert.equal(new Set(LANDMARK_SHAPES.map((s) => s.id)).size, LANDMARK_SHAPES.length);
  for (const id of ['kaseya-center', 'freedom-tower', 'miami-tower', 'arsht-center', 'museum-park', 'brickell-city-centre']) assert.ok(LM.list.some((l) => l.shape.id === id), id);
  assert.equal(LM.list.length, LANDMARK_SHAPES.length);
  for (const L of LM.list) {
    const boxes = city.buildings.filter((b) => (L.shape.fps || []).includes(b.fp));
    assert.ok(boxes.length > 0, `${L.shape.id} has boxes`);
    for (const b of boxes) assert.ok(LM.skip.has(b), `${L.shape.id} replaces its boxes`);
  }
  assert.equal(landmarkShapesOf(city), LM, 'worked out once');
});

test('B1: each landmark is at most 800 triangles near and keeps a far copy', () => {
  for (const L of LM.list) {
    const [near, far] = landmarkTriangles(L);
    assert.ok(near > 0 && near <= 800, `${L.shape.id} near ${near}`);
    assert.ok(far > 0 && far <= near, `${L.shape.id} far ${far}`);
    // The far copy reaches as high as the near one (the silhouette).
    const top = (f) => Math.max(...L.parts.filter((p) => p.t === 'prism' && f(p)).map((p) => p.y1));
    assert.ok(top((p) => p.far) >= top(() => true) - 6, `${L.shape.id} far height`);
  }
});

test('B1: caps triangulate to the polygon area', () => {
  for (const L of LM.list) {
    for (const part of L.parts) {
      if (part.t !== 'prism') continue;
      const p = part.p, t = triangulate(p);
      assert.equal(t.length / 3, p.length / 2 - 2, `${L.shape.id} cap triangles`);
      let a = 0;
      for (let k = 0; k < t.length; k += 3) a += Math.abs(area2([p[2 * t[k]], p[2 * t[k] + 1], p[2 * t[k + 1]], p[2 * t[k + 1] + 1], p[2 * t[k + 2]], p[2 * t[k + 2] + 1]]));
      assert.ok(Math.abs(a - Math.abs(area2(p))) < 1e-6 * Math.abs(area2(p)) + 1e-6, `${L.shape.id} cap area`);
    }
  }
});

test('B1: no road runs through a solid part', () => {
  for (const L of LM.list) {
    for (const part of L.parts) {
      if (part.t !== 'prism' || !part.solid) continue;
      for (const e of city.edges) {
        const a = city.nodes[e.a], b = city.nodes[e.b];
        for (let t = 0; t <= 1; t += 0.125) assert.ok(!inside(part.p, a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t), `${L.shape.id}: ${e.name}`);
      }
    }
  }
});

test('B1: a walker cannot stand inside the drawn walls', () => {
  const col = fillCollision(city, createCollisionWorld());
  let walls = 0, open = 0;
  for (const L of LM.list) {
    for (const part of L.parts) {
      if (part.t !== 'prism' || !part.solid) continue;
      const p = part.p, n = p.length;
      for (let i = 0; i < n; i += 2) {
        const j = (i + 2) % n;
        // The middle of each wall: a body there is pushed off it (a wall
        // on a listed parking spot is left to the building boxes).
        const x = (p[i] + p[j]) / 2, z = (p[i + 1] + p[j + 1]) / 2;
        walls++;
        if (!col.resolveCircle(x, z, 0.4, 1).hit) open++;
      }
    }
  }
  assert.ok(walls > 30 && open <= 6, `${open} of ${walls} walls open`);
  // No listed parking spot is walled in.
  for (const q of city.parkingSpots) if (Math.hypot(q.x + 795, q.z + 151) < 200) assert.ok(!col.resolveCircle(q.x, q.z, 1.2, 0).hit, `spot ${q.x}, ${q.z}`);
});

test('B1: a replaced box carries the drawn roof height (landing, camera)', () => {
  const col = fillCollision(city, createCollisionWorld());
  // The art museum's canopy (the data height of its footprint is 10 m).
  assert.equal(col.heightAt(-626.5, -669.5), 20.7);
  // The Freedom Tower: the lantern over the shaft.
  assert.equal(col.heightAt(-973, -33), 69.5);
  const site = city.landmarkSites.find((s) => s.id === 'opal-opera');
  assert.ok(site && Math.hypot(site.x + 934, site.z + 850) < 20 && site.buildings.every((k) => [17247, 17257].includes(city.buildings[k].fp)), 'the Arsht site is the two halls');
});
