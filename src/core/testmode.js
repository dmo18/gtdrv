// The testing profile (docs/SOUTH_BEACH_LAUNCH.md 4): the hidden About
// tools (the developer code in About's code box; core/devtools.js) can switch the
// game to a separate testing profile with unlimited points and fuel, every
// vehicle, weapon and outfit unlocked, and no harm to the player. Its
// Unlimited money option (on by default) keeps the points at the most a
// wallet holds however much is bought.
//
// Isolation: while the profile is on, the game's storage is a view that
// puts every key under TEST_PREFIX, so the normal save, explore state,
// story, records and settings are never read or written; switching back
// finds them exactly as they were. Rewarded videos are never shown or
// counted in the profile (systems/fuel.js passes it as `blocked`), and cloud
// saves (core/cloudsave.js) never read or send it.
// A full reset (core/reset.js, prefix rustwater.) erases the profile too.
// Pure: no DOM.
import { AMMO_MAX } from './ammo.js';
import { PRICES, MAX_GRANT, GRANT_ONLY, ownable, REFUNDS } from './wallet.js';
import { FUEL_MAX } from './fuel.js';
import { storeBuild } from './storebuild.js';

export const TEST_FLAG = 'rustwater.testProfile';
export const TEST_PREFIX = 'rustwater.test:';

export function testModeOn(storage) {
  if (storeBuild()) return false; // never in the store build (C7)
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
    if (on && storeBuild()) return;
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

// Unlimited money (D, 2026-12-18): an option inside the testing profile, on
// by default. Its flag lives in the profile's own storage view, so it is
// stored under TEST_PREFIX and a normal save can never read it. While on, the
// wallet is topped back up after every purchase (topUpWallet).
export const MONEY_KEY = 'unlimitedMoney';

/** True only for a testing profile's storage view whose option is not turned off. */
export function unlimitedMoneyOn(storage) {
  if (!storage || storage.testProfile !== true) return false;
  try {
    return storage.getItem(MONEY_KEY) !== '0';
  } catch {
    return true;
  }
}

/** Never throws; refuses any storage that is not a testing profile's view. */
export function setUnlimitedMoney(storage, on) {
  if (!storage || storage.testProfile !== true) return;
  try {
    storage.setItem(MONEY_KEY, on ? '1' : '0');
  } catch {
    // storage blocked: stays as it was
  }
}

/**
 * The most points a wallet holds, again: nothing spent counts. Call it only
 * on the testing profile's wallet. Returns true when the wallet changed.
 */
export function topUpWallet(w) {
  if (!w || typeof w !== 'object') return false;
  if (w.grant === MAX_GRANT && w.spent === 0) return false;
  w.grant = MAX_GRANT;
  w.spent = 0;
  return true;
}
