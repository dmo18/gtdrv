// Hidden developer tools, turned on by the developer code in About's code box
// (five taps on the version line; ui/title.js, core/promo.js DEV_CODES). The same unlock that shows
// About's testing profile and full reset also turns on the map teleport, and it
// stays on across reloads: a flag in localStorage under a game prefix, so a
// full reset (core/reset.js) takes it away again. Pure storage logic, no DOM.

import { storeBuild } from './storebuild.js';

export const DEV_KEY = 'rustwater.devTools';

export function devUnlocked(storage) {
  if (storeBuild()) return false; // never in the store build (C7)
  try {
    return !!storage && storage.getItem(DEV_KEY) === '1';
  } catch {
    return false; // storage blocked
  }
}

// Turn the tools on (true) or off (false). Never throws.
export function setDevUnlocked(storage, on) {
  try {
    if (!storage) return;
    if (on && storeBuild()) return;
    if (on) storage.setItem(DEV_KEY, '1');
    else storage.removeItem(DEV_KEY);
  } catch {
    // storage blocked or full: the tools stay as they were
  }
}
