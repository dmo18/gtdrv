// World integrity audit 2026-12-22: no building stands on the asphalt or a
// sidewalk as drawn. The placement trims measured a street's nominal strip
// only; where a junction flares or two streets meet at an angle the drawn
// road is wider: 3 South Beach boxes stood 1 to 2 m onto the carriageway
// and 17 covered a sidewalk (world/miami.js trimPaved).
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { createGround, groundOf } from '../src/world/ground.js';

const city = regionCity('south-beach');

test('South Beach: no building box stands on a carriageway; sidewalks are clear but for a graze', () => {
  const G = groundOf(city);
  const road = [], walk = [];
  for (const b of city.buildings) {
    if (b.landmark || b.depot) continue;
    let r = 0, w = 0;
    for (let x = b.x0 + 0.3; x <= b.x1 - 0.3; x += 1) {
      for (let z = b.z0 + 0.3; z <= b.z1 - 0.3; z += 1) {
        const k = G.baseAt(x, z);
        if (k === 1) r++; else if (k === 2) w++;
      }
    }
    if (r) road.push(`${b.x0.toFixed(0)}, ${b.z0.toFixed(0)}: ${r} m2`);
    if (w) walk.push(`${b.x0.toFixed(0)}, ${b.z0.toFixed(0)}: ${w} m2`);
  }
  // Before the trim: 6 boxes on a carriageway (up to 21 m2), 34 on a sidewalk (up to 100 m2).
  assert.deepEqual(road, []);
  // What the cheap test for "can reach paved ground" leaves (miami.js nearPaved): a box edge on a wide sidewalk.
  assert.ok(walk.length <= 2, `on a sidewalk: ${walk.join('; ')}`);
  for (const q of walk) assert.ok(+q.split(': ')[1].split(' ')[0] <= 12, q);
  assert.equal(city.buildings.length, 8932, 'the trim drops no building');
});

test('the ground made for the trim is the city\'s own ground, point for point', () => {
  const A = groundOf(city), B = createGround(city);
  assert.notEqual(A, B);
  const b = city.bounds;
  let n = 0;
  for (let x = b.x0 + 1.3; x < b.x1; x += 9.7) {
    for (let z = b.z0 + 0.9; z < b.z1; z += 8.3) {
      n++;
      if (A.baseAt(x, z) !== B.baseAt(x, z) || A.groundAt(x, z) !== B.groundAt(x, z) || A.surfaceAt(x, z) !== B.surfaceAt(x, z)) assert.fail(`ground differs at ${x.toFixed(1)}, ${z.toFixed(1)}`);
    }
  }
  assert.ok(n > 100000);
});
