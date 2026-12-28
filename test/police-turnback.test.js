// A unit that has just gone by a player who stops behind it turns back
// promptly (coordinator report 2026-12-10: a cruiser drove on, turned round
// 110 m off and circled the block, 25 to 28 s to reach the player). On
// South Beach before the fix: at 1 star (seed 8) a unit on Ocean Drive, a
// one-way, drove off round the block and the star ran out with the player
// 24 m behind it; at 2 stars (seed 20) one went on 3 s at 20 m/s before it
// began to brake and took 21 s to come back. Now a unit backs down a
// one-way or a narrow street, and turns round at once on a wider one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runStop } from './policechase.js';

const CASES = [{ level: 1, seed: 8 }, { level: 2, seed: 20 }];
// Stopped 50 m down a one-way that runs toward the unit (Ocean Drive): it
// goes down it against the arrows, siren on, not round the block (it
// never came before: L1 seed 15).
// (2026-12-10, 0.43.0: the slice grew west to the bay, so the seeded drives
// changed and seed 15 no longer stops near a unit. Seed 33 is the same
// scene: stopped on a one-way carriageway of Washington Avenue with the unit
// 49 m ahead, facing the car; runStop now reports the stop street and that.)
// (2026-12-13: grown south to South Pointe, the seeded drives changed again;
// seed 96 is the same scene, stopped on a one-way with the unit 48 m ahead.)
// (2026-12-27: the real curbs, the seeded drives changed again; seed 82 is the
// same scene, the unit 58 m ahead.)
const AHEAD = { level: 1, seed: 82 };

test('stopped behind a unit that just went by: it turns back and is on the player within 10 s', () => {
  for (const { level, seed } of CASES) {
    const r = runStop({ region: 'south-beach', level, seed, reach: 12 });
    const tag = `L${level} seed ${seed} (stopped ${r.dStop} m off)`;
    assert.ok(r.stopped, `${tag}: no stop`);
    assert.ok(!r.starsLost, `${tag}: the stars ran out`);
    assert.ok(r.firstNear <= 10, `${tag}: no unit within 12 m for ${r.firstNear} s (closest ${r.minD} m)`);
    assert.equal(r.caught, level >= 3 ? 'Busted' : 'Pulled over', `${tag}: no catch`);
  }
});

test('stopped down a one-way facing a unit: it comes the wrong way down it, within 15 s', () => {
  const { level, seed } = AHEAD;
  const r = runStop({ region: 'south-beach', level, seed, reach: 12 });
  assert.ok(r.stopped);
  assert.ok(r.stopOneway && r.aheadFacing, 'the scene: a one-way, the unit ahead facing the car');
  assert.ok(!r.starsLost, 'the stars ran out');
  assert.ok(r.firstNear <= 15, `no unit within 12 m for ${r.firstNear} s (closest ${r.minD} m)`);
  assert.equal(r.caught, 'Pulled over');
});
