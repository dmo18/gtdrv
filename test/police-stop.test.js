// The police keep at it when the player stops (owner, phone: "cops don't
// really chase you once you stop or get out"). On South Beach the player
// drives with the heat held at 1, 2 or 3 stars until a police car is 15 to
// 60 m off with the player in its sight, then stops: stays at the wheel,
// gets out and stands, or gets out and runs 4 s along the street at the
// player's sprint (test/policechase.js runStop). The stop's premise is
// checked again at rest (recheck): braking can carry the car out of sight. From the stop the heat is
// the game's own (no new crimes). Before the fix: on foot at 2 and 3 stars
// the officers stood 9 and 14 m off for good and nobody was ever caught; at
// 1 star a car beside a player on foot sat there with nobody getting out;
// at 1 star a car going by drove on round the block, and the star ran out
// while the player stood in plain view a moment before.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runStop } from './policechase.js';

const REACH = 12; // m: a unit this close counts as on the player
const NEAR_S = 15; // s from the stop until one is
const CATCH_S = 30; // s from the stop until the catch
const OUT_S = 8; // s from getting out until officers are out of their car
const SEEDS = [4, 5, 6];

for (const mode of ['car', 'foot', 'run']) {
  test(`stopped ${mode === 'car' ? 'at the wheel' : mode === 'foot' ? 'on foot' : 'on foot, running off'} at 1, 2 and 4 stars the police close in and make the catch (none at 3)`, () => {
    for (const level of [1, 2, 3, 4]) {
      let stops = 0;
      for (const seed of SEEDS) {
        // At 4 stars the pack rides close: a longer drive finds a stop with a unit 15 to 60 m off.
        const r = runStop({ region: 'south-beach', level, seed, foot: mode !== 'car', run: mode === 'run' ? 4 : 0, reach: REACH, recheck: true, driveS: level >= 4 ? 40 : 20 });
        if (!r.stopped) continue;
        stops++;
        const tag = `${mode} L${level} seed ${seed} (stopped ${r.dStop} m from the nearest unit)`;
        assert.ok(!r.starsLost, `${tag}: the stars ran out with the police on the player`);
        if (level === 3) {
          // 3 stars: no catch (owner 2026-12-18: busts only at a really high level).
          assert.equal(r.caught, '', `${tag}: caught at 3 stars`);
          continue;
        }
        const want = level >= 4 ? 'Busted' : 'Pulled over';
        assert.equal(r.caught, want, `${tag}: no catch in 40 s, stars ${r.starsEnd}, closest ${r.minD} m`);
        assert.ok(r.caughtT <= CATCH_S, `${tag}: caught after ${r.caughtT} s`);
        // Caught on the step of the stop (a car right beside): nothing more to see.
        if (r.caughtT === 0) continue;
        assert.ok(r.firstNear <= NEAR_S, `${tag}: no unit within ${REACH} m for ${r.firstNear} s (closest ${r.minD} m)`);
        if (r.dStop >= REACH) assert.ok(r.dNear < r.dStop, `${tag}: not closing in`);
        assert.ok(r.lostT <= 1, `${tag}: no unit within 20 m for ${r.lostT} s after one was on the player`);
        if (mode !== 'car') assert.ok(r.officersAt <= OUT_S, `${tag}: officers out after ${r.officersAt} s`);
      }
      assert.ok(stops >= 2, `${mode} L${level}: only ${stops} runs came to a stop`);
    }
  });
}
