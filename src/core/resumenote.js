// Android can throw the game's screen away and make it again mid-game (a
// theme or wallpaper color change, a font size change, or the system taking
// the app's memory while it waits in the background). The page then loads
// from nothing. Owner decision 2026-12-23: the player comes back where they
// were, paused, not at the title.
//
// Two facts must both hold, so an ordinary launch still shows the title:
//  - the page that went away was in play (it left a note on its way out);
//  - Android says this screen is one it made again (the app shell's AppLife
//    plugin, MainActivity.java). A browser never says so.
// The place itself comes from the normal save (systems/session.js).
// No DOM at import; storage and the bridge are passed in.

export const RESUME_NOTE_KEY = 'rustwater.resume'; // erased by a full reset (core/reset.js prefix)
export const REMADE_WAIT_MS = 1500;
const PLUGIN = 'AppLife';

/** The page is leaving while the player is in play on `mapId`. */
export function writeResumeNote(storage, mapId) {
  try {
    storage.setItem(RESUME_NOTE_KEY, JSON.stringify({ map: String(mapId) }));
    return true;
  } catch {
    return false;
  }
}

/** True when the last page left in play on this map. Always clears the note. */
export function takeResumeNote(storage, mapId) {
  let ok = false;
  try {
    const text = storage ? storage.getItem(RESUME_NOTE_KEY) : null;
    if (storage) storage.removeItem(RESUME_NOTE_KEY);
    if (typeof text === 'string' && text.length < 200) {
      const v = JSON.parse(text);
      ok = !!v && typeof v === 'object' && typeof v.map === 'string' && v.map === String(mapId);
    }
  } catch {
    ok = false;
  }
  return ok;
}

/**
 * Asks the app shell once whether Android made this screen again. Resolves
 * false in a browser, in an app without the plugin, on any failure, and
 * after REMADE_WAIT_MS without an answer (the start never waits on it).
 * `bridge`: ui/fileout.js nativeBridge(window), or null.
 */
export function askRemade(bridge, wait = setTimeout) {
  if (!bridge || typeof bridge.nativePromise !== 'function') return Promise.resolve(false);
  return new Promise((resolve) => {
    let done = false;
    const end = (v) => {
      if (done) return;
      done = true;
      resolve(v);
    };
    wait(() => end(false), REMADE_WAIT_MS);
    try {
      Promise.resolve(bridge.nativePromise(PLUGIN, 'launch', {})).then((r) => end(!!r && r.remade === true), () => end(false));
    } catch {
      end(false);
    }
  });
}
