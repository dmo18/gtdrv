// The quiet start (0.16.1 glitch E, the owner: "the game starts in full
// traffic"). For the first minute after Start the streets round the player
// are nearly empty: no moving car within sight at Start, none in the lane
// ahead, no slow cars staged to pass, no parked car beside the start spot.
// Traffic comes back a car at a time, far off and never ahead in the
// player's own lane. Pure: no three.js, no DOM, no allocation.

export const QUIET_S = 60; // s of game time after Start
// Calm, not empty (D 2026-12-30: "driving through a ghost town", and less busy
// "especially when the game first starts"): the hold was 50 s, which left the
// whole first minute without one moving car. Now the first cars are out after
// QUIET_HOLD_S, still far off (QUIET_SPAWN_M) and never ahead on the player's
// own line (QUIET_LANE_M), and still QUIET_CARS at most until the minute ends.
export const QUIET_HOLD_S = 15; // no moving traffic at all for this long (a car put out after it needs seconds more to come near)
export const QUIET_CARS = 4; // moving cars alive at the end of the quiet minute
export const QUIET_CLEAR_M = 300; // moving cars this near are taken away at Start (all of them: traffic lives within 280 m)
export const QUIET_PARKED_M = 30; // no parked car this near the start spot
export const QUIET_SPAWN_M = 200; // a quiet-time car appears no nearer than this (traffic appears within 220 m)
export const QUIET_LANE_M = 18; // nor within this of the line ahead of the player

/** Seconds of quiet left (0 when over, or when the game has no quiet start). */
export function quietLeft(game) {
  const u = game && game.quietUntil;
  if (!(u > 0)) return 0;
  const left = u - (game.time || 0);
  return left > 0 ? left : 0;
}

/** Moving cars allowed alive with `left` s of quiet to go, under the usual cap. */
export function quietCap(cap, left) {
  if (!(left > 0)) return cap;
  const t = QUIET_S - left; // s since Start
  if (t < QUIET_HOLD_S) return 0;
  const n = 1 + Math.floor(((t - QUIET_HOLD_S) / (QUIET_S - QUIET_HOLD_S)) * QUIET_CARS);
  return Math.min(cap, n, QUIET_CARS);
}

/**
 * May a quiet-time car appear at (x, z)? The player is at (px, pz) heading
 * (hx, hz), a unit vector. Not within QUIET_SPAWN_M, and not ahead on the
 * player's own line (within QUIET_LANE_M of it, any distance ahead).
 */
export function quietSpawnOk(px, pz, hx, hz, x, z) {
  const dx = x - px, dz = z - pz;
  if (dx * dx + dz * dz < QUIET_SPAWN_M * QUIET_SPAWN_M) return false;
  const along = dx * hx + dz * hz;
  if (along > 0 && Math.abs(-dx * hz + dz * hx) < QUIET_LANE_M) return false;
  return true;
}
