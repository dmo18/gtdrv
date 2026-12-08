// B1 landmark buildings (docs/STATUS.md): each recipe of
// world/landmarkshapes.js binds to its real footprint, stays small,
// keeps off the roads and cannot be entered.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { createCollisionWorld, fillCollision } from '../src/world/collision.js';
import { LANDMARK_SHAPES, landmarkShapesOf, landmarkHeight, landmarkClear, eachLandmarkSolid, inside, triangulate, area2 } from '../src/world/landmarkshapes.js';
import { landmarkTriangles } from '../src/render/landmarkmesh.js';
import { BOX } from '../src/world/regions.js';

const data = JSON.parse(fs.readFileSync(new URL('../src/world/data/miami.json', import.meta.url), 'utf8'));
const city = createMiamiCity(data);
const LM = landmarkShapesOf(city);
// (2026-12-06) The Grand Crescent and Palm Rock stand north of the data box,
// in the north strip only South Beach builds (regions.js NORTH_STRIP): they
// bind there, and every check below runs on them in South Beach.
const NORTH_IDS = ['fontainebleau', 'eden-roc'];
const sb = createMiamiCity(JSON.parse(fs.readFileSync(new URL('../src/world/data/south-beach.json', import.meta.url), 'utf8')), { region: 'south-beach' });
const LMS = landmarkShapesOf(sb);
// [city, its landmark list, landmark] for every recipe, once.
const ALL = [...LM.list.map((L) => [city, LM, L]), ...LMS.list.filter((L) => NORTH_IDS.includes(L.shape.id)).map((L) => [sb, LMS, L])];

test('B1: every recipe binds to boxes of its footprint, with a stable id', () => {
  assert.equal(new Set(LANDMARK_SHAPES.map((s) => s.id)).size, LANDMARK_SHAPES.length);
  for (const id of ['kaseya-center', 'freedom-tower', 'miami-tower', 'arsht-center', 'museum-park', 'brickell-city-ctr']) assert.ok(LM.list.some((l) => l.shape.id === id), id);
  assert.equal(LM.list.length, LANDMARK_SHAPES.length - NORTH_IDS.length);
  for (const id of NORTH_IDS) {
    const s = LANDMARK_SHAPES.find((q) => q.id === id);
    assert.ok(s.at[1] < BOX.z0 && !LM.list.some((l) => l.shape.id === id), `${id} north of the box`);
  }
  assert.equal(ALL.length, LANDMARK_SHAPES.length);
  for (const [c, M, L] of ALL) {
    const boxes = c.buildings.filter((b) => (L.shape.fps || []).includes(b.fp));
    assert.ok(boxes.length > 0, `${L.shape.id} has boxes`);
    for (const b of boxes) assert.ok(M.skip.has(b), `${L.shape.id} replaces its boxes`);
  }
  assert.equal(landmarkShapesOf(city), LM, 'worked out once');
});

test('B1: each landmark is at most 1000 triangles near and keeps a far copy', () => {
  for (const [, , L] of ALL) {
    const [near, far] = landmarkTriangles(L);
    assert.ok(near > 0 && near <= 1000, `${L.shape.id} near ${near}`);
    assert.ok(far > 0 && far <= near, `${L.shape.id} far ${far}`);
    // The far copy reaches as high as the near one (the silhouette).
    const top = (f) => Math.max(...L.parts.filter((p) => p.t === 'prism' && f(p)).map((p) => p.y1));
    assert.ok(top((p) => p.far) >= top(() => true) - 6, `${L.shape.id} far height`);
  }
});

test('B1: caps triangulate to the polygon area', () => {
  for (const [, , L] of ALL) {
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
  for (const [c, , L] of ALL) {
    for (const part of L.parts) {
      if (part.t !== 'prism' || !part.solid) continue;
      for (const e of c.edges) {
        const a = c.nodes[e.a], b = c.nodes[e.b];
        for (let t = 0; t <= 1; t += 0.125) assert.ok(!inside(part.p, a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t), `${L.shape.id}: ${e.name}`);
      }
    }
  }
});

// ---- collision is the drawn mass (B1 fix round) ----
// The landmark collision as the city gets it, per landmark.
const SOLIDS = new Map(ALL.map(([, , L]) => [L, { boxes: [], segs: [], posts: [] }]));
{
  // eachLandmarkSolid walks the list in order: split its output by landmark.
  for (const [c, M, L] of ALL) {
    const one = { buildings: [], landmarkSites: c.landmarkSites, parkingSpots: c.parkingSpots };
    // (A stand-in city with just this landmark's boxes binds only it.)
    for (const b of c.buildings) if (M.of.get(b) === L) one.buildings.push(b);
    const S = SOLIDS.get(L);
    eachLandmarkSolid(one, (kind, a, b, c, d, h) => (kind === 2 ? S.boxes : kind ? S.posts : S.segs).push([a, b, c, d, h]));
    assert.equal(landmarkShapesOf(one).list.length, 1, L.shape.id);
  }
}
const boxHeight = (S, x, z) => {
  let h = 0;
  for (const b of S.boxes) if (x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3] && b[4] > h) h = b[4];
  return h;
};
const boundsOf = (L) => {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const part of L.parts) {
    if (part.t !== 'prism') continue;
    for (let i = 0; i < part.p.length; i += 2) { x0 = Math.min(x0, part.p[i]); x1 = Math.max(x1, part.p[i]); z0 = Math.min(z0, part.p[i + 1]); z1 = Math.max(z1, part.p[i + 1]); }
  }
  return { x0, z0, x1, z1 };
};
// Near the ground kept open for a listed parking spot (landmarkClear).
const nearSpot = (cty, L, x, z, r) => { const c = landmarkClear(cty, L); for (let k = 0; k < c.length; k += 2) if (Math.abs(c[k] - x) < r && Math.abs(c[k + 1] - z) < r) return true; return false; };

test('B1: the solid height follows the drawn mass tier by tier, and nothing is solid where nothing is drawn', () => {
  for (const [c, , L] of ALL) {
    const S = SOLIDS.get(L), bd = boundsOf(L), R = 1.6;
    let tops = 0, open = 0;
    for (let x = bd.x0 - 6; x <= bd.x1 + 6; x += 1.5) {
      for (let z = bd.z0 - 6; z <= bd.z1 + 6; z += 1.5) {
        const h = landmarkHeight(L, x, z);
        // Away from an edge of the drawn mass (the boxes are 2 m cells) and
        // from a listed parking spot (kept open, as the data has it).
        let flat = true;
        for (const [ox, oz] of [[R, 0], [-R, 0], [0, R], [0, -R], [R, R], [-R, R], [R, -R], [-R, -R]]) { const q = landmarkHeight(L, x + ox, z + oz); if (Math.abs(q - h) > 0.6 || (q > 0) !== (h > 0)) { flat = false; break; } }
        if (!flat || nearSpot(c, L, x, z, 6)) continue;
        const got = boxHeight(S, x, z);
        if (h > 0) { tops++; assert.ok(got > 0 && Math.abs(got - h) <= 1, `${L.shape.id} at ${x}, ${z}: drawn ${h.toFixed(1)}, solid ${got}`); } else { open++; assert.equal(got, 0, `${L.shape.id} at ${x}, ${z}: solid ${got} where nothing is drawn`); }
      }
    }
    assert.ok(tops > 40 && open > 40, `${L.shape.id}: ${tops} roof and ${open} open samples`);
  }
});

test('B1: the city collision has the drawn mass in place of the replaced boxes', () => {
  const col = fillCollision(city, createCollisionWorld());
  const at = (x, z) => col.heightAt(x, z);
  // Freedom Tower: base roof, shaft, lantern.
  assert.equal(at(-990, -40), 15.5);
  assert.equal(at(-973, -33), 78);
  // Miami Tower: the three tiers (the middle of the arc, 3, 10 and 20 m in).
  assert.equal(at(-1139, 868), 118);
  assert.equal(at(-1146, 863), 158);
  assert.equal(at(-1153, 858), 191);
  // Opal Opera: the Art Deco tower is solid, the undrawn east end of the opera footprint is open.
  assert.equal(at(-940, -819), 34.5);
  assert.equal(at(-944, -890), 0);
  // Perez platform corners past the data boxes, and its canopy.
  for (const [x, z] of [[-577, -690], [-564, -662], [-689, -677]]) assert.ok(at(x, z) >= 6, `platform at ${x}, ${z}`);
  assert.equal(at(-626.5, -669.5), 20.5);
  // The planetarium ball over the podium.
  assert.ok(at(-757, -607) > 25);
  // Tidewater: the roof rim line is the bowl top, the dome above it, the steps solid.
  assert.equal(at(-720, -154), 31);
  assert.ok(at(-795, -151) >= 39);
  assert.ok(at(-881, -176) > 1 && at(-881, -176) < 6);
  assert.equal(at(-884, -150), 0);
  const site = city.landmarkSites.find((s) => s.id === 'opal-opera');
  assert.ok(site && Math.hypot(site.x + 934, site.z + 850) < 20 && site.buildings.every((k) => [17247, 17257].includes(city.buildings[k].fp)), 'the Opal Opera site is the two halls');
});

test('B1: no outline wall or solid box stands on a road', () => {
  for (const [c, , L] of ALL) {
    const S = SOLIDS.get(L);
    for (const g of S.segs) for (let t = 0; t <= 1; t += 0.25) assert.ok(!c.onRoad(g[0] + (g[2] - g[0]) * t, g[1] + (g[3] - g[1]) * t), `${L.shape.id} wall on a road at ${g[0] + (g[2] - g[0]) * t}, ${g[1] + (g[3] - g[1]) * t}`);
    for (const b of S.boxes) for (let x = b[0] + 1; x < b[2]; x += 2) for (let z = b[1] + 1; z < b[3]; z += 2) assert.ok(!c.onRoad(x, z), `${L.shape.id} box on a road at ${x}, ${z}`);
  }
});

test('B1: a walker on the ground at or inside a landmark can walk out (no sealed pocket), and no parking spot is walled in', () => {
  const cols = new Map([[city, fillCollision(city, createCollisionWorld())], [sb, fillCollision(sb, createCollisionWorld())]]);
  const STEP = 1;
  for (const [c, , L] of ALL) {
    const col = cols.get(c);
    const bd = boundsOf(L), M = 8;
    const w = Math.ceil((bd.x1 - bd.x0 + 2 * M) / STEP), h = Math.ceil((bd.z1 - bd.z0 + 2 * M) / STEP);
    // 1: a walker (0.4 m) can stand on the ground here.
    const free = new Uint8Array(w * h), seen = new Uint8Array(w * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) free[j * w + i] = col.resolveCircle(bd.x0 - M + i * STEP, bd.z0 - M + j * STEP, 0.4, 0).hit ? 0 : 1;
    // Flood from the rim of the box (open ground round the landmark).
    const q = [];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if ((i === 0 || j === 0 || i === w - 1 || j === h - 1) && free[j * w + i]) { seen[j * w + i] = 1; q.push(j * w + i); }
    while (q.length) {
      const c = q.pop(), i = c % w, j = (c - i) / w;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= w || b >= h || !free[b * w + a] || seen[b * w + a]) continue;
        seen[b * w + a] = 1;
        q.push(b * w + a);
      }
    }
    let n = 0;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      if (!free[j * w + i]) continue;
      n++;
      assert.ok(seen[j * w + i], `${L.shape.id}: sealed ground at ${bd.x0 - M + i * STEP}, ${bd.z0 - M + j * STEP}`);
    }
    assert.ok(n > 100, `${L.shape.id}: ${n} ground samples`);
  }
  for (const [c, , L] of ALL) for (const q of c.parkingSpots) if (Math.hypot(q.x - L.x, q.z - L.z) < 250) assert.ok(!cols.get(c).resolveCircle(q.x, q.z, 1.2, 0).hit, `spot ${q.x}, ${q.z}`);
});
