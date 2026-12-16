// Optional rewarded videos (docs/SOUTH_BEACH_LAUNCH.md 5). Nothing here
// talks to an ad network: a provider is injected. The game ships with
// createNoAds() (never available), so every offer falls back to its points
// price and essential play works offline. createFakeAds() is the scripted
// provider for tests and the Play Lab; a real AdMob bridge (Android, with
// consent and test units) must implement the same two calls and is
// outside this repository's runtime until the owner supplies its config.
//
// Rules: a video is only ever offered from a menu the player opened (never
// while driving, in combat or in a mission), a reward is granted once per
// completed video, a cancel or failure grants nothing and charges nothing,
// and the testing profile never shows or counts videos. Pure: no DOM.

export const AD_REWARDED = 'rewarded', AD_CANCELED = 'canceled', AD_FAILED = 'failed', AD_BUSY = 'busy', AD_OFF = 'off';
export const PLACEMENTS = ['fuel-refill'];

/** The default provider: no ads at all. */
export function createNoAds() {
  return { id: 'none', available: () => false, show: () => Promise.resolve(AD_FAILED) };
}

/**
 * A scripted provider: each show() resolves with the next outcome of
 * `script` (repeating the last one), default always rewarded.
 */
export function createFakeAds(script = [AD_REWARDED]) {
  let i = 0;
  const shown = [];
  return {
    id: 'fake',
    shown,
    available: () => true,
    show(placement) {
      shown.push(placement);
      const r = script[Math.min(i++, script.length - 1)];
      return Promise.resolve(r);
    },
  };
}

/** The ledger: one video at a time, a reward granted once per completed video. */
export function createRewardLedger() {
  return { pending: null, granted: 0, canceled: 0, failed: 0 };
}

/**
 * Show a video for `placement` and call grant() once if it completes.
 * Resolves with an AD_ code. `blocked` (the testing profile, a mission or
 * driving) refuses without showing anything.
 */
export async function watchForReward(ledger, provider, placement, grant, blocked = false) {
  if (blocked || !provider || !PLACEMENTS.includes(placement) || !provider.available()) return AD_OFF;
  if (ledger.pending) return AD_BUSY;
  const ticket = { placement };
  ledger.pending = ticket;
  let r;
  try {
    r = await provider.show(placement);
  } catch {
    r = AD_FAILED;
  }
  if (ledger.pending !== ticket) return AD_FAILED; // a reset in between: nothing granted
  ledger.pending = null;
  if (r === AD_REWARDED) {
    ledger.granted++;
    grant();
    return AD_REWARDED;
  }
  if (r === AD_CANCELED) ledger.canceled++;
  else ledger.failed++;
  return r === AD_CANCELED ? AD_CANCELED : AD_FAILED;
}
