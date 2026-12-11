// Owner 2026-12-10: "when the game starts, the street in front shouldn't be
// blocked by traffic like it is now". Every start (Play, Continue, New game,
// travel arrival) and every respawn in a car empties the player's lane
// ahead (core/spawnclear.js clearLaneAhead); curb-parked cars beside it stay.
import test from 'node:test';
import assert from 'node:assert/strict';
import { clearLaneAhead, LANE_AHEAD_M, LANE_HALF_W, LANE_WIDE_W } from '../src/core/spawnclear.js';
import { createRng } from '../src/core/rng.js';
import { createVehicle } from '../src/entities/vehicle.js';

function car(id, x, z, h, seed, driver = null) {
  const v = createVehicle(id, x, z, h, createRng(seed));
  v.driver = driver;
  return v;
}

test('lane ahead: the player\'s lane is emptied a long way on, the curb and the far road stay', () => {
  for (const h of [0, 0.7, Math.PI / 2, -2.4]) {
    const c = Math.cos(h), s = Math.sin(h);
    // along, side (m) in the player's frame
    const at = (along, side) => [along * c - side * s, along * s + side * c];
    const pv = car('sedan', 0, 0, h, 1, 'player');
    const mk = (id, along, side, seed, driver = null, dh = 0) => { const [x, z] = at(along, side); return car(id, x, z, h + dh, seed, driver); };
    const queue = [10, 19, 28, 37, 46, 70, 85].map((a, i) => mk('taxi', a, 0, 10 + i, 'traffic'));
    const stalled = mk('van', 30, 0.8, 20); // an empty car left in the lane
    const across = mk('compact', 55, 1.5, 21, null, Math.PI / 2); // a car parked across the lane
    const nextLane = mk('suv', 25, -3.3, 22, 'traffic'); // moving, one lane over
    const curb = mk('midsize', 40, 2.9, 23); // parked at the curb
    const curbFar = mk('suv', 60, -6.2, 24); // parked on the far side
    const past = mk('truck', LANE_AHEAD_M + 20, 0, 25, 'traffic'); // well past the cleared stretch
    const behind = mk('sports', -25, 0, 26, 'traffic');
    const mine = mk('muscle', 15, 0, 27);
    mine.garageEntry = {};
    const g = { vehicles: [pv, ...queue, stalled, across, nextLane, curb, curbFar, past, behind, mine] };
    const gone = [];
    const n = clearLaneAhead(g, pv, (v) => { gone.push(v); v.removed = true; g.vehicles.splice(g.vehicles.indexOf(v), 1); });
    assert.equal(n, gone.length);
    for (const v of [...queue, stalled, across, nextLane]) assert.ok(v.removed, `heading ${h}: ${v.spec.id} in the way is gone`);
    for (const v of [curb, curbFar, past, behind, mine, pv]) assert.ok(!v.removed, `heading ${h}: ${v.spec.id} stays`);
  }
});

test('lane ahead: the strip is generous (a car wide each side, more for moving cars)', () => {
  assert.ok(LANE_AHEAD_M >= 80, 'clear well past the first block');
  assert.ok(LANE_HALF_W >= 1.8 && LANE_HALF_W < 2.0, 'the player\'s lane, not the curb parking');
  assert.ok(LANE_WIDE_W >= 5, 'moving cars go from the next lane too');
  assert.equal(clearLaneAhead(null, null, () => {}), 0);
});
