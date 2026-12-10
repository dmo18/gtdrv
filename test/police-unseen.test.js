// Police cars are only taken away out of the player's picture (the rule
// traffic and parked cars keep, core/viewcheck.js). Traffic thread report
// 2026-12-10: a passed roadblock's two cars vanished 10 to 20 m from the
// player, in view. Chases at 2 and 3 stars (roadblocks on) record every
// police car removed while seen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runChase } from './policechase.js';
import { createPolice } from '../src/systems/police.js';
import { seenClear } from '../src/core/viewcheck.js';

test('no police car is taken away in the player\'s view in a chase with roadblocks', () => {
  const seen = [];
  let removed = 0;
  const make = (game, opts) => {
    const sys = createPolice(game, opts);
    const remove = game.removeVehicle;
    game.removeVehicle = (v) => {
      if (v && v.police && !v.removed && v !== game.player.vehicle) {
        removed++;
        const col = game.collision;
        if (seenClear(game, v.x, v.z, col && col.lineClear ? col.lineClear : null, 4)) {
          seen.push(`${v.role} ${Math.hypot(v.x - game.player.x, v.z - game.player.z).toFixed(0)} m`);
        }
      }
      return remove(v);
    };
    return sys;
  };
  for (const [level, seed] of [[2, 1], [3, 2]]) runChase({ region: 'miami-beach', level, seed, seconds: 120, make });
  assert.ok(removed > 0, 'no police car was taken away at all (the run proves nothing)');
  assert.deepEqual(seen, [], `taken away in view: ${seen.join(', ')}`);
});
