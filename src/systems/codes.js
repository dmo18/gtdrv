// Codes (D, 2026-12-25): the one place a player types a code. game.codes.enter(text)
// tries, in order, a place code (systems/spots.js, when that system is there), a car
// look code (core/lookcode.js: those load in Tuning, so it only says where), the
// developer code and a promo code (core/promo.js). The box itself is in About, shown
// after five taps on the version line (ui/title.js, D 2026-12-25). A promo link
// (?code=WORD) needs no taps: it is redeemed once the game runs. No meshes, no DOM.
import { findPromo, isDevCode, redeemPromo, promoUsed, normalizeCode, CODE_MAX_TEXT } from '../core/promo.js';
import { decodeLook } from '../core/lookcode.js';
import { devUnlocked, setDevUnlocked } from '../core/devtools.js';
import { testModeOn, setTestMode } from '../core/testmode.js';
import { VEHICLE_SPECS } from '../entities/vehicle.js';
import { WEAPONS } from '../core/weapons.js';
import { outfitOf } from '../core/shopstock.js';

/** The shown name of a wallet key ('car-compact', 'weapon-smg', 'outfit-neon'). */
export function thingName(key) {
  if (typeof key !== 'string') return '';
  const i = key.indexOf('-');
  const kind = key.slice(0, i), id = key.slice(i + 1);
  if (kind === 'car') return VEHICLE_SPECS[id] ? VEHICLE_SPECS[id].label || id : '';
  if (kind === 'weapon') return WEAPONS[id] ? WEAPONS[id].name || id : '';
  if (kind === 'outfit') { const o = outfitOf(id); return o && o.id === id ? o.name || id : ''; }
  return '';
}

const rawStore = () => {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null; // storage blocked
  }
};
const pad = (n) => (n < 10 ? '0' : '') + n;
// The phone's own day: only an end date of a promo reads it, never the simulation.
const phoneDay = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };

/**
 * @param {object} game needs game.progress; uses game.events, game.hud, game.spots when there
 * @param {object} [opts] { table, dev, today(), storage } for tests
 */
export function createCodes(game, opts = {}) {
  const today = opts.today || phoneDay;
  // Developer flags live in the phone's plain storage, outside the testing profile's own keys.
  const store = () => (opts.storage !== undefined ? opts.storage : rawStore());
  const result = (ok, kind, message) => ({ ok, kind, message });

  function enter(text, fromLink = false) {
    const typed = typeof text === 'string' ? text.trim() : '';
    if (!typed) return result(false, 'none', 'Type a code first.');
    if (typed.length > CODE_MAX_TEXT) return result(false, 'none', 'That is too long to be a code.');
    // A place code: the spots system answers null for anything that is not one.
    if (game.spots && typeof game.spots.tryCode === 'function') {
      const r = game.spots.tryCode(typed);
      if (r) return { ok: !!r.ok, kind: 'spot', message: String(r.message || ''), stay: !!r.stay };
    }
    if (/^PJ[- ]/i.test(typed) || decodeLook(typed).ok) return result(false, 'look', 'That is a car look code. Load it in Tuning, under Look code.');
    if (!normalizeCode(typed)) return result(false, 'none', 'That code is not known.');
    if (!fromLink && isDevCode(typed, opts.dev)) {
      setDevUnlocked(store(), true);
      return result(true, 'dev', 'Developer code accepted. The developer tools are below.');
    }
    const entry = findPromo(typed, opts.table);
    if (!entry) return result(false, 'none', 'That code is not known. Check the spelling.');
    if (promoUsed(game.progress, entry)) return result(false, 'promo', 'You already used this code.');
    const r = redeemPromo(game.progress, entry, today(), thingName);
    if (r.reason === 'expired') return result(false, 'promo', 'This code has ended.');
    if (!r.ok) return result(false, 'promo', 'That code could not be used.');
    if (game.events) game.events.emit('progress'); // saved now (systems/economy.js)
    return result(true, 'promo', entry.name + (r.lines.length ? ': ' + r.lines.join(', ') : '') + '.');
  }

  // A promo link: ?code=WORD. Read once, taken out of the address, redeemed on the first step.
  let pending = '';
  try {
    if (typeof location !== 'undefined' && typeof URLSearchParams !== 'undefined') {
      const q = new URLSearchParams(location.search);
      const c = q.get('code');
      if (c) {
        pending = c.slice(0, CODE_MAX_TEXT);
        q.delete('code');
        const s = q.toString();
        if (typeof history !== 'undefined' && history.replaceState) history.replaceState(null, '', location.pathname + (s ? '?' + s : '') + location.hash);
      }
    }
  } catch { /* no address to read (tests, odd hosts) */ }

  const sys = {
    name: 'codes',
    enter: (text) => enter(text, false),
    get devOn() { return devUnlocked(store()); },
    get testing() { return testModeOn(store()); },
    /** Switch between the testing profile and the normal save; the page reloads. Only with the developer tools on. */
    switchProfile() {
      const s = store();
      if (!devUnlocked(s)) return false;
      setTestMode(s, !testModeOn(s));
      try { location.reload(); } catch { /* no page to reload */ }
      return true;
    },
    fixedUpdate() {
      if (!pending) return;
      const r = enter(pending, true);
      pending = '';
      // A link opened a second time says nothing: the gift was given the first time.
      if (r.kind === 'promo' && r.message !== 'You already used this code.' && game.hud && game.hud.toast) game.hud.toast(r.message, 5);
    },
  };
  game.codes = sys;
  return sys;
}
