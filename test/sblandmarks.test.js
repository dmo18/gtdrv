// M2 landmarks (docs/PLAN_V5.md): the real Miami Beach landmarks drawn
// from world/landmarkshapes.js on their map footprints. The Deco Vault and
// Sound Garden Hall stand inside the South Beach crop; Shaare Ezra stands
// on West 41st Street. Each is solid where it is drawn, keeps off the roads
// and stays inside the per-landmark budget. (2026-12-06: South Beach grown
// north to 46th Street holds Shaare Ezra too, and the Grand Crescent and
// Palm Rock on Collins Avenue.)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { createCollisionWorld, fillCollision } from '../src/world/collision.js';
import { landmarkShapesOf, landmarkHeight, inside, faceFrame } from '../src/world/landmarkshapes.js';
import { landmarkTriangles } from '../src/render/landmarkmesh.js';
import { createVehicle, stepVehicle } from '../src/entities/vehicle.js';
import { footprintOnRoad } from '../src/world/footprint.js';
import { spotKinds } from '../src/systems/parked.js';

const load = (region) => createMiamiCity(JSON.parse(fs.readFileSync(new URL(`../src/world/data/${region}.json`, import.meta.url), 'utf8')), { region });
const sb = load('south-beach');
const beach = load('miami-beach');
const ids = (city) => landmarkShapesOf(city).list.map((L) => L.shape.id).sort();

test('M2 landmarks: South Beach draws the Deco Vault and Sound Garden Hall; Shaare Ezra is in the Beach region', () => {
  assert.deepEqual(ids(sb), ['eden-roc', 'fontainebleau', 'new-world-center', 'shaare-ezra', 'w41-curve', 'w41-giller', 'w41-office', 'w41-shops', 'w41-stores', 'wolfsonian']);
  assert.deepEqual(ids(beach).filter((id) => ['new-world-center', 'wolfsonian', 'shaare-ezra'].includes(id)), ['new-world-center', 'shaare-ezra', 'wolfsonian']);
  for (const city of [sb, beach]) {
    const LM = landmarkShapesOf(city);
    for (const L of LM.list) {
      const boxes = city.buildings.filter((b) => L.shape.fps.includes(b.fp));
      assert.ok(boxes.length > 0, `${L.shape.id} has its map boxes`);
      for (const b of boxes) assert.ok(LM.skip.has(b), `${L.shape.id} replaces its boxes`);
    }
  }
});

test('M2 landmarks: named on the map where they stand, and built the same every time', () => {
  for (const [city, id, name] of [[sb, 'wolfsonian', 'The Deco Vault'], [sb, 'new-world-center', 'Sound Garden Hall'], [beach, 'shaare-ezra', 'Shaare Ezra Sephardic Congregation'],
    [sb, 'shaare-ezra', 'Shaare Ezra Sephardic Congregation'], [sb, 'fontainebleau', 'Grand Crescent Hotel'], [sb, 'eden-roc', 'Palm Rock']]) {
    const L = landmarkShapesOf(city).list.find((l) => l.shape.id === id);
    const pin = city.mapLandmarks.find((m) => m.name.startsWith(name));
    assert.ok(pin, `${name} has a map pin`);
    assert.ok(Math.hypot(pin.x - L.x, pin.z - L.z) < 40, `${id} stands at its pin`);
    const again = landmarkShapesOf({ buildings: city.buildings, landmarkSites: city.landmarkSites, parkingSpots: city.parkingSpots }).list.find((l) => l.shape.id === id);
    assert.equal(JSON.stringify(again.parts, (k, v) => (k === 'tris' || k === 'bb' ? undefined : v)), JSON.stringify(L.parts, (k, v) => (k === 'tris' || k === 'bb' ? undefined : v)), `${id} deterministic`);
  }
});

test('M2 landmarks: small (near at most 700 triangles, a far copy), no road under a solid part', () => {
  for (const city of [sb, beach]) {
    for (const L of landmarkShapesOf(city).list) {
      if (!['wolfsonian', 'new-world-center', 'shaare-ezra', 'fontainebleau', 'eden-roc'].includes(L.shape.id)) continue;
      const [near, far] = landmarkTriangles(L);
      assert.ok(near > 0 && near <= 700, `${L.shape.id} near ${near}`);
      assert.ok(far > 0 && far <= near, `${L.shape.id} far ${far}`);
      for (const part of L.parts) {
        if (part.t !== 'prism' || !part.solid) continue;
        for (const e of city.edges) {
          const a = city.nodes[e.a], b = city.nodes[e.b];
          for (let t = 0; t <= 1; t += 0.0625) assert.ok(!inside(part.p, a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t), `${L.shape.id}: ${e.name}`);
        }
        for (let i = 0; i < part.p.length; i += 2) assert.ok(!city.onRoad(part.p[i], part.p[i + 1]), `${L.shape.id} corner on a road`);
      }
    }
  }
});

test('M2 landmarks: the collision is the drawn mass (roof heights, open street in front)', () => {
  const col = fillCollision(sb, createCollisionWorld());
  const L = (city, id) => landmarkShapesOf(city).list.find((l) => l.shape.id === id);
  const W = L(sb, 'wolfsonian'), N = L(sb, 'new-world-center');
  // The Deco Vault: the setback top floors at the middle, the main roof near a corner.
  assert.equal(col.heightAt(4759.8, -102), 28.5);
  assert.equal(landmarkHeight(W, 4759.8, -102), 28.5);
  assert.equal(col.heightAt(4773.2, -99.3), 24.5);
  // The Washington Avenue sidewalk in front of the frontispiece is open.
  assert.equal(col.heightAt(4740, -103), 0);
  assert.ok(!col.resolveCircle(4739.5, -103, 0.4, 0).hit, 'sidewalk open');
  // Sound Garden Hall: the hall box over the roof, the open park to the east.
  assert.equal(col.heightAt(4661, -1298), 33);
  assert.equal(landmarkHeight(N, 4661, -1298), 33);
  assert.equal(col.heightAt(4645, -1335), 24);
  assert.equal(col.heightAt(4695, -1298), 0);
  // Shaare Ezra on the Beach map.
  const colB = fillCollision(beach, createCollisionWorld());
  assert.equal(colB.heightAt(4494, -3732), 8);
  assert.equal(colB.heightAt(4499, -3720), 8);
  // ... and on South Beach, grown north to 46th Street (2026-12-06).
  assert.equal(col.heightAt(4494, -3732), 8);
  assert.equal(col.heightAt(4499, -3720), 8);
});

test('Grand Crescent and Palm Rock: their real footprints on Collins Avenue, the drawn masses solid', () => {
  const col = fillCollision(sb, createCollisionWorld());
  const L = (id) => landmarkShapesOf(sb).list.find((l) => l.shape.id === id);
  const F = L('fontainebleau'), E = L('eden-roc');
  assert.ok(F && E);
  // On the map's own footprints (OSM ways), east of Collins Avenue.
  assert.ok(Math.hypot(F.x - 5801.5, F.z + 4254.5) < 40 && Math.hypot(E.x - 5828.7, E.z + 4390.7) < 40);
  // The Grand Crescent: the curved Chateau (50 m), the Versailles wing
  // (47 m), the later tower (64 m), the pool deck on the podium (6 m) and
  // the open drive in front of the arc.
  assert.equal(col.heightAt(5770, -4256), 50);
  assert.equal(landmarkHeight(F, 5770, -4256), 50);
  assert.equal(col.heightAt(5840, -4302), 47);
  assert.equal(col.heightAt(5818, -4216), 64);
  assert.equal(col.heightAt(5843, -4262), 6);
  assert.equal(col.heightAt(5700, -4256), 0);
  // Palm Rock: the slab (53 m), the ocean tower (74 m), the curved wing
  // (29 m), the pool deck (6 m) and the beach east of it.
  assert.equal(col.heightAt(5812, -4357), 53);
  assert.equal(landmarkHeight(E, 5812, -4357), 53);
  assert.equal(col.heightAt(5879, -4401), 74);
  assert.equal(col.heightAt(5780, -4400), 29);
  assert.equal(col.heightAt(5845, -4412), 6);
  assert.equal(col.heightAt(5920, -4250), 0);
  // The Grand Crescent's arc: the Chateau is a band between two circles
  // about one center west of it (its facade sweeps round the drive), 15
  // points on each, not a slab.
  const arc = F.parts.find((p) => p.t === 'prism' && p.solid && p.y1 === 50);
  assert.ok(arc, 'the Chateau');
  const r = [];
  for (let i = 0; i < arc.p.length; i += 2) r.push(Math.round(Math.hypot(arc.p[i] - 5962, arc.p[i + 1] + 4256) * 100) / 100);
  assert.equal(r.filter((v) => v === 178).length, 15);
  assert.equal(r.filter((v) => v === 196).length, 15);
  // The Palm Rock wing curves too (a band of 22 points), beside the slab.
  assert.ok(E.parts.some((p) => p.t === 'prism' && p.solid && p.y1 === 29 && p.p.length === 44));
});

test('Grand Crescent and Palm Rock: a car driven east at the Chateau stops at the wall', () => {
  const collision = fillCollision(sb, createCollisionWorld());
  const world = { city: sb, collision, crafts: [] };
  // From the drive west of the arc (open, height 0), straight east.
  const v = createVehicle('sedan', 5700, -4256, 0);
  for (let i = 0; i < 60 * 6; i++) stepVehicle(v, { throttle: 1 }, 1 / 60, world);
  // The arc's west face (its outer circle) crosses z -4256 at x = 5962 - 196 = 5766
  // and the podium's west edge lies further west: the car stops before them.
  assert.ok(v.x < 5766, `the car stays west of the Chateau (${v.x.toFixed(1)})`);
  assert.ok(v.x > 5700, 'and moved');
});

test('M2 landmarks: a car driven at the Sound Garden Hall park face stops at the wall', () => {
  const collision = fillCollision(sb, createCollisionWorld());
  const world = { city: sb, collision, crafts: [] };
  const P = landmarkShapesOf(sb).list.find((l) => l.shape.id === 'new-world-center');
  assert.ok(P);
  // From 25 m out in SoundScape Park, straight west at the glass.
  const E = faceFrame(4682, -1344, 4684.4, -1252.7, 4661.4, -1297.8);
  const [x, z] = E.at(30, 25);
  const v = createVehicle('sedan', x, z, Math.atan2(-E.nz, -E.nx));
  for (let i = 0; i < 60 * 6; i++) stepVehicle(v, { throttle: 1 }, 1 / 60, world);
  const [fx, fz] = E.at(30, 0);
  const out = (v.x - fx) * E.nx + (v.z - fz) * E.nz;
  assert.ok(out > 0.5, `the car stays outside the face (${out.toFixed(2)} m out)`);
  assert.ok(out < 6, `the car reached the face (${out.toFixed(2)} m out)`);
});

test("the marked bays beside the Giller Building stand off the road, clear of every wall, and hold real cars", () => {
  for (const [name, city] of [['south-beach', sb], ['miami-beach', beach]]) {
    const bays = city.parkingSpots.filter((s) => s.bay);
    assert.equal(bays.length, 5, name);
    const list = landmarkShapesOf(city).list;
    for (const s of bays) {
      assert.ok(!footprintOnRoad(city, s.x, s.z, s.heading, 0.5, 0.5), `${name} bay ${s.x}, ${s.z} on a road`);
      for (const L of list) assert.equal(landmarkHeight(L, s.x, s.z), 0, `${name} bay ${s.x}, ${s.z} in ${L.shape.id}`);
      assert.ok(spotKinds(city, s).length > 0, `${name} bay ${s.x}, ${s.z}: no car fits`);
    }
  }
});
