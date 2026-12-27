// The reward note climbs (pure, no Web Audio). Every score inside a chain
// plays the same "ding" one step higher up a major pentatonic scale, so a
// run of near misses, drifts and smashes plays a rising tune and a broken
// chain starts again at the bottom. At the top it rocks between the two
// highest notes instead of stopping.
export const LADDER = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
export const COMBO_WINDOW = 4; // seconds between scores that still count as one chain

export function comboSemis(n) {
  const k = n | 0;
  if (k < 0) return 0;
  if (k < LADDER.length) return LADDER[k];
  return (k - LADDER.length) % 2 ? 24 : 21;
}
export const semisRate = (s) => Math.pow(2, s / 12);

export function createCombo(windowS = COMBO_WINDOW) {
  let n = -1;
  let last = -1e9;
  return {
    // A score at time `now` (seconds): returns its step in the chain, from 0.
    hit(now) {
      n = now - last > windowS || now < last ? 0 : n + 1;
      last = now;
      return n;
    },
    reset() {
      n = -1;
      last = -1e9;
    },
    get step() {
      return n;
    },
  };
}
