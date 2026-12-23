// World integrity audit 2026-12-22: no building stands on the asphalt or a
// sidewalk as drawn. The placement trims measured a street's nominal strip
// only; where a junction flares or two streets meet at an angle the drawn
// strip is drawn off its node line: 6 South Beach boxes stood on a
// carriageway and 34 on a sidewalk (world/miami.js trimDrawn).
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { groundOf } from '../src/world/ground.js';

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
  // What is left: a box edge on a wide sidewalk or a junction's corner fan, where no strip is moved
  // (miami.js nearPaved; asking the ground about every street-side box cost the build 6 percent).
  assert.ok(walk.length <= 5, `on a sidewalk: ${walk.join('; ')}`);
  for (const q of walk) assert.ok(+q.split(': ')[1].split(' ')[0] <= 12, q);
  assert.ok(city.buildings.length >= 8928, 'the trim drops 4 boxes of 8932 (pieces left under 3 m)');
});
