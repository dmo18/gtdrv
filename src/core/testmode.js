// The testing profile (docs/SOUTH_BEACH_LAUNCH.md 4): the hidden About
// tools (five taps on the version line, core/devtools.js) can switch the
// game to a separate testing profile with unlimited points and fuel, every
// vehicle, weapon and outfit unlocked, and no harm to the player.
//
// Isolation: while the profile is on, the game's storage is a view that
// puts every key under TEST_PREFIX, so the normal save, explore state,
// story, records and settings are never read or written; switching back
// finds them exactly as they were. Rewarded videos are never shown or
// counted in the profile (systems/fuel.js passes it as `blocked`), and a
// future cloud save must skip TEST_PREFIX keys (docs/OVERNIGHT_SB_LOCK_PROGRESSION.md).
// A full reset (core/reset.js, prefix rustwater.) erases the profile too.
// Pure: no DOM.
import { AMMO_MAX } from './ammo.js';
import { PRICES, MAX_GRANT, GRANT_ONLY, ownable, REFUNDS } from './wallet.js';
import { FUEL_MAX } from './fuel.js';

export const TEST_FLAG = 'rustwater.testProfile';
export const TEST_PREFIX = 'rustwater.test:';

export function testModeOn(storage) {
  try {
    return !!storage && storage.getItem(TEST_FLAG) === '1';
  } catch {
    return false;
  }
}

/** Never throws; the change takes effect on the next load. */
export function setTestMode(storage, on) {
  try {
    if (!storage) return;
    if (on) storage.setItem(TEST_FLAG, '1');
    else storage.removeItem(TEST_FLAG);
  } catch {
    // storage blocked: stays as it was
  }
}

/** A storage view whose keys all live under TEST_PREFIX. */
export function profileStorage(storage) {
  if (!storage) return storage;
  return {
    testProfile: true,
    getItem: (k) => storage.getItem(TEST_PREFIX + k),
    setItem: (k, v) => storage.setItem(TEST_PREFIX + k, v),
    removeItem: (k) => storage.removeItem(TEST_PREFIX + k),
  };
}

/**
 * The privileges, applied to the testing profile's own progress on every
 * load: the most points a wallet holds, everything owned, a full reserve.
 * Never call it on a normal profile.
 */
export function applyTestPrivileges(progress) {
  if (!progress || typeof progress !== 'object') return progress;
  const w = progress.wallet;
  if (w && Array.isArray(w.owned)) {
    w.grant = MAX_GRANT;
    w.spent = 0;
    for (const k of Object.keys(PRICES).concat(GRANT_ONLY)) if (ownable(k) && !w.owned.includes(k)) w.owned.push(k);
    w.refunded = REFUNDS.map((r) => r.id); // nothing here was paid for, so nothing is refunded
  }
  if (progress.fuel) progress.fuel.level = FUEL_MAX;
  if (progress.ammo) for (const id of Object.keys(AMMO_MAX)) progress.ammo[id] = AMMO_MAX[id];
  return progress;
}
