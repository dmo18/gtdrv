// Repeat pay (D 2027-01-01: "points feel really cheap"). Measured in the real game, a fast reckless drive
// banked 2,400 to 5,800 points a minute, against about 370 for the player the prices were set for
// (docs/ECONOMY.md). Nearly all of it was the same few payouts over and over inside one police chase: each
// roadblock run, each wrecked cop car, each near miss and each car passed, times the combo. The first of each still pays in
// full, so the moment feels as rich as before; the ones that follow soon after pay less and less, down to a
// floor. A pause without that payout makes it fresh again. Pure: no DOM, no clock of its own.

/** The payouts that thin out when repeated: combo sources by kind, and rams and the two police payouts by their name (systems/flow.js). */
export const REPEAT_KEYS = Object.freeze(['nearMiss', 'oncoming', 'shave', 'overtake', 'smash', 'Ram', 'Roadblock run', 'Cop wiped out']);
export const REPEAT_FULL = 2; // this many in a row pay in full
export const REPEAT_STEP = 0.6; // each one after that pays this share of the one before
export const REPEAT_FLOOR = 0.1; // never less than this share of the full amount
export const REPEAT_REST = 45; // s without that payout before it is fresh again
export const REPEAT_REST_CHASE = 240; // the two police payouts: about a whole chase

/** The share of its full amount the nth payout in a row gets (n counts from 1). */
export function repeatShare(n) {
  const k = Math.max(1, Math.floor(n) || 1);
  if (k <= REPEAT_FULL) return 1;
  return Math.max(REPEAT_FLOOR, Math.pow(REPEAT_STEP, k - REPEAT_FULL));
}

/** A counter per reason. state: { n: {reason: count}, t: {reason: last time} } (reused, no garbage per call). */
export function createRepeat() {
  return { n: Object.create(null), t: Object.create(null) };
}

/**
 * What a payout is worth now, and count it.
 * @param {object} state from createRepeat()
 * @param {string} reason a combo kind or a police reason from REPEAT_KEYS; anything else is paid in full
 * @param {number} points the full amount
 * @param {number} now sim time, s
 * @returns {number} points to pay (at least 1 for a positive amount)
 */
export function repeatPay(state, reason, points, now) {
  if (!(points > 0) || !REPEAT_KEYS.includes(reason)) return points;
  const key = reason;
  const rest = key === 'Roadblock run' || key === 'Cop wiped out' ? REPEAT_REST_CHASE : REPEAT_REST;
  const last = state.t[key];
  const n = last !== undefined && now - last <= rest ? (state.n[key] || 0) + 1 : 1;
  state.n[key] = n;
  state.t[key] = now;
  return Math.max(1, Math.round(points * repeatShare(n)));
}
