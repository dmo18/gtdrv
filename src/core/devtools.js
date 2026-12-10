// Hidden developer tools (About, five taps on the version line). The same
// unlock that shows the full reset also turns on the map teleport, and it
// stays on across reloads: a flag in localStorage under a game prefix, so a
// full reset (core/reset.js) takes it away again. Pure storage logic, no DOM.

export const DEV_KEY = 'rustwater.devTools';

export function devUnlocked(storage) {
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
    if (on) storage.setItem(DEV_KEY, '1');
    else storage.removeItem(DEV_KEY);
  } catch {
    // storage blocked or full: the tools stay as they were
  }
}
