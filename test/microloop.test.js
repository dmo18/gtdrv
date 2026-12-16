// Traffic passes by one-way knots too small to drive round (v0.58 traffic
// audit, seed 2): South Beach draws one at 6th Street, edges 9 -> 145 ->
// 1328 -> 9, 19 m all round; a car sent round it ran up on the sidewalk at
// (3866, 487.5).
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { microLoops } from '../src/systems/traffic.js';

test('micro loops: the 6th Street knot and nothing else in South Beach', () => {
  const city = regionCity('south-beach');
  const m = microLoops(city);
  const ids = [];
  m.forEach((v, i) => { if (v) ids.push(i); });
  const at = ids.map((i) => city.edges[i]);
  assert.equal(ids.length, 3, 'edges ' + ids.join(','));
  for (const e of at) {
    assert.ok(e.oneway && e.length < 10, `edge ${e.id} ${e.length}`);
    const a = city.nodes[e.a];
    assert.ok(Math.hypot(a.x - 3870, a.z - 483) < 12, `edge ${e.id} at ${a.x},${a.z}`);
  }
  assert.equal(microLoops(city), m, 'cached');
});
