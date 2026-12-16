// Autonomous gameplay QA (Agent 7): the seeded action plan. Pure, runs in
// node tests. A plan is a list of actions drawn from VOCAB with the seeded
// generator (core/rng.js), so a seed and a length name one exact sequence.
// Suites pick the weights: 'mixed' exercises everything, 'chaos' leans on
// illegal and unexpected sequences, 'content' on visiting places.
import { createRng } from '../../src/core/rng.js';

// Each action: id, the owning agent of the systems it mostly touches (for
// routing a finding that has no better owner), and its weight per suite.
// `illegal` marks sequences a careful player would not do on purpose.
export const VOCAB = [
  { id: 'drive', owner: 1, w: { mixed: 6, chaos: 2, content: 2 } },
  { id: 'highSpeed', owner: 1, w: { mixed: 3, chaos: 2, content: 1 } },
  { id: 'crash', owner: 1, w: { mixed: 3, chaos: 3, content: 1 } },
  // Straight at a building face at 20 to 44 m/s (owner playtest P0: "can drive through buildings").
  { id: 'ramBuilding', owner: 1, w: { mixed: 2, chaos: 3, content: 0 } },
  { id: 'switchCar', owner: 3, w: { mixed: 3, chaos: 2, content: 1 } },
  { id: 'exitEnter', owner: 1, w: { mixed: 2, chaos: 2, content: 1 } },
  { id: 'visitSecret', owner: 2, w: { mixed: 2, chaos: 1, content: 5 } },
  { id: 'visitGarage', owner: 2, w: { mixed: 2, chaos: 1, content: 4 } },
  { id: 'visitAdventure', owner: 2, w: { mixed: 2, chaos: 1, content: 5 } },
  { id: 'visitShop', owner: 5, w: { mixed: 2, chaos: 1, content: 4 } },
  { id: 'startJob', owner: 2, w: { mixed: 2, chaos: 2, content: 4 } },
  { id: 'abandonJob', owner: 2, w: { mixed: 1, chaos: 3, content: 1 } },
  { id: 'menuSpam', owner: 5, w: { mixed: 2, chaos: 3, content: 1 } },
  { id: 'saveReload', owner: 4, w: { mixed: 2, chaos: 2, content: 1 } },
  { id: 'offlineReload', owner: 4, w: { mixed: 1, chaos: 1, content: 0 } },
  { id: 'idleDays', owner: 4, w: { mixed: 1, chaos: 1, content: 0 } },
  { id: 'refuel', owner: 4, w: { mixed: 1, chaos: 1, content: 1 } },
  // Illegal or unexpected: ENTER spam at speed, pause mid-carjack, a respawn
  // inside a shop, menu opened during a reload, a garage door at full speed.
  { id: 'enterSpam', owner: 1, illegal: true, w: { mixed: 1, chaos: 4, content: 0 } },
  { id: 'respawnSpam', owner: 1, illegal: true, w: { mixed: 1, chaos: 3, content: 0 } },
  { id: 'pauseFlicker', owner: 5, illegal: true, w: { mixed: 1, chaos: 3, content: 0 } },
  { id: 'reloadMidAction', owner: 4, illegal: true, w: { mixed: 1, chaos: 3, content: 0 } },
  { id: 'garageAtSpeed', owner: 2, illegal: true, w: { mixed: 0, chaos: 2, content: 0 } },
];

export const SUITES = ['mixed', 'chaos', 'content'];
export const ownerOf = (id) => (VOCAB.find((a) => a.id === id) || { owner: 7 }).owner;

// The plan for one seed: `length` actions, each with its own small
// parameters (a duration, a steer pattern, a target index) drawn from the
// same generator so the whole sequence replays from the seed alone.
export function makePlan(seed, length = 24, suite = 'mixed') {
  if (!SUITES.includes(suite)) throw new Error('unknown suite ' + suite);
  const rng = createRng(seed);
  const pool = VOCAB.filter((a) => a.w[suite] > 0);
  const total = pool.reduce((s, a) => s + a.w[suite], 0);
  const out = [];
  for (let i = 0; i < length; i++) {
    let r = rng.next() * total, pick = pool[0];
    for (const a of pool) { r -= a.w[suite]; if (r <= 0) { pick = a; break; } }
    out.push({
      i, id: pick.id,
      secs: Math.round(rng.range(2, 8) * 10) / 10,
      steer: Math.round(rng.range(-1, 1) * 100) / 100,
      pick: rng.int(0, 999),
      ...(pick.illegal ? { illegal: true } : {}),
    });
  }
  // A drive first so every plan starts by playing, as a player does.
  if (out.length && out[0].id !== 'drive') out.unshift({ i: -1, id: 'drive', secs: 3, steer: 0, pick: 0 });
  return out;
}
