// Full reset (About, hidden): erase every bit of game data this phone keeps
// and start fresh, as on a first install. Pure storage logic, no DOM.
//
// Game data is every key that starts with a game prefix (saves, settings,
// map choice, photos, explore, graphics, travel notes). Purchase
// entitlements live under their own key (`ent.v1`, docs/PLAN_BILLING.md)
// and are never touched: a reset must not take away what was bought.
//
// The page-hide autosave could write the old save back while the page
// reloads, so the reset happens twice: once at the tap, and again on the
// next boot, which a per-tab flag in sessionStorage asks for.

export const RESET_PREFIXES = ['rustwater.', 'palmjacked.'];
export const RESET_FLAG = 'rustwater.fullReset';
export const KEEP_PREFIXES = ['ent.'];

export function isGameKey(key) {
  if (typeof key !== 'string') return false;
  for (const p of KEEP_PREFIXES) if (key.startsWith(p)) return false;
  for (const p of RESET_PREFIXES) if (key.startsWith(p)) return true;
  return false;
}

// Remove every game key from a Storage-like object (length, key(i),
// removeItem). Returns how many were removed; never throws.
export function wipeGameData(storage) {
  if (!storage) return 0;
  try {
    const keys = [];
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (isGameKey(k)) keys.push(k);
    }
    for (const k of keys) storage.removeItem(k);
    return keys.length;
  } catch {
    return 0;
  }
}

// The tap: wipe now and ask the next boot to wipe again.
export function requestFullReset(local, session) {
  wipeGameData(local);
  wipeGameData(session);
  try {
    if (session) session.setItem(RESET_FLAG, '1');
  } catch {
    // no sessionStorage: the wipe above is all there is
  }
}

// The boot: if a reset was asked for, wipe again (whatever the page-hide
// save wrote back) and clear the flag. True when a reset was applied.
export function applyPendingReset(local, session) {
  if (!readFlag(session)) return false;
  wipeGameData(local);
  wipeGameData(session); // the flag is a game key: it goes too
  return true;
}

function readFlag(session) {
  try {
    return !!session && session.getItem(RESET_FLAG) === '1';
  } catch {
    return false;
  }
}
