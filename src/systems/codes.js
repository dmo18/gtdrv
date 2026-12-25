// Codes (D, 2026-12-25): the one place a player types a code. game.codes.enter(text)
// tries, in order, a place code (systems/spots.js, when that system is there), a car
// look code (core/lookcode.js: those load in Tuning, so it only says where), the
// developer code and a promo code (core/promo.js). The pause menu's Codes screen is
// registered below. A promo link (?code=WORD) is redeemed once the game runs.
// No meshes; the screen is skipped without a menu or a document (node tests).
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
      return result(true, 'dev', 'Developer code accepted. Teleport is on the map; the full reset is in About.');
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

export const CODES_CSS = `
.rw-codes-row { display: flex; gap: 8px; margin: 8px 0; }
.rw-codes-row input { flex: 1 1 0; min-width: 0; height: 48px; padding: 0 12px; border: 0; border-radius: 10px; background: rgba(0, 0, 0, 0.3); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.25); color: inherit; font: inherit; font-size: 18px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; }
.rw-codes-row input::placeholder { opacity: 0.6; font-weight: 500; letter-spacing: 0; text-transform: none; }
.rw-codes-row input:focus { outline: 2px solid #ffd2b5; outline-offset: -2px; }
.rw-codes-row .rw-menu-btn { flex: 0 0 auto; margin: 0; min-width: 110px; }
.rw-codes-msg { min-height: 24px; font-size: 16px; line-height: 1.4; }
.rw-codes-msg.rw-codes-ok { color: #9cf0d8; font-weight: 700; }
`;

// The pause menu screen: one box, Redeem, and what happened. A no-op without a menu (node tests).
export function registerCodesScreen(game) {
  const menu = game.menu, codes = game.codes;
  if (!menu || !menu.registerScreen || !codes || typeof document === 'undefined') return false;
  if (!document.getElementById('rw-codes-css')) {
    const st = document.createElement('style');
    st.id = 'rw-codes-css';
    st.textContent = CODES_CSS;
    document.head.appendChild(st);
  }
  let last = null; // the last answer and a code that was refused, kept across a redraw
  let typed = '';
  menu.registerScreen({ id: 'codes', title: 'Codes', render(body, api) {
    const { h, button } = api;
    body.appendChild(h('p', 'rw-menu-dim', 'Got a promo code or a place code? Type it here.'));
    const row = h('div', 'rw-codes-row');
    const box = document.createElement('input');
    box.type = 'text';
    box.spellcheck = false;
    box.autocomplete = 'off';
    box.maxLength = CODE_MAX_TEXT;
    box.placeholder = 'Code';
    box.setAttribute('autocapitalize', 'characters');
    box.setAttribute('enterkeyhint', 'done');
    box.setAttribute('aria-label', 'Code');
    box.dataset.role = 'codes-in';
    box.value = typed;
    const msg = h('p', 'rw-codes-msg', '');
    msg.dataset.role = 'codes-msg';
    msg.setAttribute('aria-live', 'polite');
    const show = (r) => { msg.textContent = r ? r.message : ''; msg.className = 'rw-codes-msg' + (r && r.ok ? ' rw-codes-ok' : ''); };
    const go = () => {
      const r = codes.enter(box.value);
      last = r;
      typed = r.ok ? '' : box.value;
      if (r.ok && r.kind === 'spot' && !r.stay) { last = null; api.close(); return; }
      // Drawn again, not written into this message line: a redeemed code saves the progress,
      // which redraws the menu, and the developer code adds the profile button.
      api.rerender();
    };
    // Letters typed here are not the game's keys (P is the phone, E a punch).
    for (const t of ['keydown', 'keyup']) box.addEventListener(t, (e) => {
      e.stopPropagation();
      if (t === 'keydown' && e.key === 'Enter') { box.blur(); go(); } else if (t === 'keydown' && e.key === 'Escape') box.blur();
    });
    const redeem = button('Redeem', '', go);
    redeem.dataset.role = 'codes-redeem';
    row.append(box, redeem);
    body.append(row, msg);
    show(last);
    if (codes.devOn) {
      body.appendChild(h('p', 'rw-menu-dim', codes.testing
        ? 'Developer tools are on. You are in the testing profile; your normal save is put aside, untouched.'
        : 'Developer tools are on. The testing profile is a separate save with unlimited points and fuel and everything unlocked.'));
      const sw = button(codes.testing ? 'Back to my normal save' : 'Open the testing profile', '', () => { sw.disabled = true; codes.switchProfile(); });
      sw.dataset.role = 'codes-profile';
      body.appendChild(sw);
    }
  } });
  return true;
}
