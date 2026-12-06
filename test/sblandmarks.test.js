// M2 landmarks (docs/PLAN_V5.md): the real Miami Beach landmarks drawn
// from world/landmarkshapes.js on their map footprints. The Wolfsonian and
// New World Center stand inside the South Beach crop; Shaare Ezra stands
// on West 41st Street, in the Beach region only. Each is solid where it is
// drawn, keeps off the roads and stays inside the per-landmark budget.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { createCollisionWorld, fillCollision } from '../src/world/collision.js';
import { landmarkShapesOf, landmarkHeight, inside, faceFrame } from '../src/world/landmarkshapes.js';
import { landmarkTriangles } from '../src/render/landmarkmesh.js';
import { createVehicle, stepVehicle } from '../src/entities/vehicle.js';

const load = (region) => createMiamiCity(JSON.parse(fs.readFileSync(new URL(`../src/world/data/${region}.json`, import.meta.url), 'utf8')), { region });
const sb = load('south-beach');
const beach = load('miami-beach');
const ids = (city) => landmarkShapesOf(city).list.map((L) => L.shape.id).sort();

test('M2 landmarks: South Beach draws the Wolfsonian and New World Center; Shaare Ezra is in the Beach region', () => {
  assert.deepEqual(ids(sb), ['new-world-center', 'wolfsonian']);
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
  for (const [city, id, name] of [[sb, 'wolfsonian', 'The Wolfsonian'], [sb, 'new-world-center', 'New World Center'], [beach, 'shaare-ezra', 'Shaare Ezra Sephardic Congregation']]) {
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
      if (!['wolfsonian', 'new-world-center', 'shaare-ezra'].includes(L.shape.id)) continue;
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
  // The Wolfsonian: the setback top floors at the middle, the main roof near a corner.
  assert.equal(col.heightAt(4759.8, -102), 28.5);
  assert.equal(landmarkHeight(W, 4759.8, -102), 28.5);
  assert.equal(col.heightAt(4773.2, -99.3), 24.5);
  // The Washington Avenue sidewalk in front of the frontispiece is open.
  assert.equal(col.heightAt(4740, -103), 0);
  assert.ok(!col.resolveCircle(4739.5, -103, 0.4, 0).hit, 'sidewalk open');
  // New World Center: the hall box over the roof, the open park to the east.
  assert.equal(col.heightAt(4661, -1298), 33);
  assert.equal(landmarkHeight(N, 4661, -1298), 33);
  assert.equal(col.heightAt(4645, -1335), 24);
  assert.equal(col.heightAt(4695, -1298), 0);
  // Shaare Ezra on the Beach map.
  const colB = fillCollision(beach, createCollisionWorld());
  assert.equal(colB.heightAt(4494, -3732), 9);
  assert.equal(colB.heightAt(4499, -3720), 12.5);
});

test('M2 landmarks: a car driven at the New World Center park face stops at the wall', () => {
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
