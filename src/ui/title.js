// The title screen (docs/REVAMP.md 6.8). The markup and CSS live in
// src/index.html so the screen shows as soon as the page does; this module
// is the small controller main.js calls once the game exists.
//
//   const title = createTitle(document);
//   title.setReady(true);                       // Start enables ("Loading" becomes "Start")
//   title.setCanContinue(game.session.canContinue());
//   title.onStart(() => {...});                 // Start tapped
//   title.onContinue(() => {...});              // Continue tapped
//   title.showView(true);                       // the designed view fades in (0.4 s) behind it
//   title.hide();                               // Play begins
//
// All text goes through textContent; no network, no wall-clock time.
//
// The About page (docs/UI.md): `fillAbout(doc, parent, { version })` writes the
// content; the title shows it in its own panel (the About button, top right),
// the pause menu shows the same content on its About screen.
import { fillMapPicker, switchMap } from './mappicker.js';
import { ensureUiTokens } from './tokens.js';
import { storeBuild } from '../core/storebuild.js';
import { sampleAdsOn, setSampleAds } from './sampleads.js';
import { nativeAds } from '../core/nativeads.js';
import { mapName, pickerCurrent, canChooseMap } from '../core/travel.js';
import { requestFullReset } from '../core/reset.js';
import { devUnlocked, setDevUnlocked } from '../core/devtools.js';
import { isDevCode, CODE_MAX_TEXT } from '../core/promo.js';
import { testModeOn, setTestMode, profileStorage, unlimitedMoneyOn, setUnlimitedMoney } from '../core/testmode.js';

export const MAP_CREDIT = 'Map data (c) OpenStreetMap contributors, ODbL';
// Building heights OSM lacks (docs/MAP.md "Heights from open data").
export const HEIGHT_CREDIT = 'Building heights and missing outlines: Miami-Dade County (Building Footprint 2D 2017, public record) and Overture Maps Foundation (USGS 3DEP lidar, public domain; Microsoft ML Buildings, ODbL).';
// Real buildings (docs/REAL_BUILDINGS.md): use, year built, floors, roof forms and height steps.
export const RECORD_CREDIT = 'Building types, years, roofs and shapes: Miami-Dade County property records and 3D building model (public records, provided as is). House shapes: U.S. Geological Survey lidar (public domain).';
export const PRIVACY_PAGE = 'privacy.html';

export function fillAbout(doc, parent, opts = {}) {
  const add = (tag, cls, text, role) => {
    const e = doc.createElement(tag);
    e.className = cls;
    if (text !== undefined) e.textContent = text;
    if (role) e.dataset.role = role;
    parent.appendChild(e);
    return e;
  };
  add('div', 'rw-about-h', 'Palmjacked');
  const ver = add('p', 'rw-about-p', 'Version ' + (opts.version || 'dev'), 'about-version');
  add('div', 'rw-about-h', 'Credits');
  add('p', 'rw-about-p', 'Palmjacked is an original game: its names, characters and art are its own. It is drawn with three.js (MIT license).', 'about-credits');
  // An app built with ads says so (a test build names itself one); every other build has no ads at all.
  const ads = opts.ads && opts.ads.present ? opts.ads : null;
  add('p', 'rw-about-p', ads
    ? 'Palmjacked is free and plays offline. ' + (ads.id === 'admob-test' ? 'This test version' : 'This app') + ' can show an optional video for a reward, only when you ask for one, and sells nothing for real money: everything can be earned by playing.'
    : 'Palmjacked is free and plays offline. This version shows no ads and sells nothing for real money: cars, weapons and outfits cost points you earn by playing.', 'about-offline');
  add('div', 'rw-about-h', 'Map');
  add('p', 'rw-about-p', MAP_CREDIT, 'about-map');
  add('p', 'rw-about-p rw-about-dim', 'The map is built from OpenStreetMap data, used under the Open Database License (ODbL).');
  add('p', 'rw-about-p rw-about-dim', HEIGHT_CREDIT, 'about-heights');
  add('p', 'rw-about-p rw-about-dim', RECORD_CREDIT, 'about-records');
  add('div', 'rw-about-h', 'Names');
  add('p', 'rw-about-p', 'Streets and neighborhoods carry their real names from the map. Landmark, hotel and business names are invented. Palmjacked is not affiliated with any place shown.', 'about-names');
  add('div', 'rw-about-h', 'Privacy');
  add('p', 'rw-about-p', ads
    ? 'Your progress and settings are saved on this phone only. If you ask for a video, Google\'s ad service is contacted and receives data such as your IP address and device identifiers. Never ask for one and it is never contacted.'
    : 'Palmjacked makes no network requests while you play. Your progress and settings are saved on this phone only.', 'about-privacy');
  if (ads && ads.privacyNeeded) {
    const b = add('button', 'rw-about-link', 'Ad privacy choices', 'about-ad-privacy');
    b.type = 'button';
    b.onclick = () => { ads.privacyOptions(); };
  }
  const a = add('a', 'rw-about-link', 'Privacy page', 'about-privacy-link');
  a.href = PRIVACY_PAGE;
  a.target = '_blank';
  a.rel = 'noopener';
  const storage = opts.storage !== undefined ? opts.storage : store('localStorage');
  // The stand-in video player (ui/sampleads.js): test builds only, never where real videos play.
  if (!ads && !storeBuild() && storage) {
    const row = add('div', 'rw-about-resetrow', undefined, 'about-sample-row');
    const txt = doc.createElement('span');
    txt.textContent = 'Sample videos (test): a stand-in panel plays where a real video would. Nothing is sent anywhere.';
    const sb = doc.createElement('button');
    sb.type = 'button';
    sb.className = 'rw-about-reset';
    sb.dataset.role = 'about-sample-toggle';
    const label = () => { sb.textContent = 'Sample videos: ' + (sampleAdsOn(storage, '') ? 'On' : 'Off'); };
    label();
    sb.addEventListener('click', () => { setSampleAds(storage, !sampleAdsOn(storage, '')); label(); });
    row.appendChild(txt);
    row.appendChild(sb);
  }
  const revealDev = addHiddenReset(doc, parent, add, opts.onReset || fullResetAndReload, storage, opts.onUnlimitedMoney);
  addCodeBox(doc, parent, add, ver, opts, storage, revealDev);
}

// The code box (D 2026-12-25: "put all this in the about, revealed after 5 taps on version"):
// five taps on the version line show one box for promo, place and developer codes.
// In the pause menu's About it hands the text to game.codes (systems/codes.js). On the
// title, before a game runs, only the developer code can be taken; anything else is
// sent to the pause menu. `opts.codeState` ({ open, last }) keeps the box open and its
// last answer when the menu draws About again (a redeemed code saves, which redraws).
export const CODE_TAPS = 5;
function addCodeBox(doc, parent, add, ver, opts, storage, revealDev) {
  if (!ver || typeof ver.addEventListener !== 'function') return;
  const state = opts.codeState || { open: false, last: null };
  const codes = opts.codes || {
    enter(text) {
      if (isDevCode(text)) { setDevUnlocked(storage, true); return { ok: true, kind: 'dev', message: 'Developer code accepted. The developer tools are below.' }; }
      return { ok: false, kind: 'none', message: 'Start playing first, then enter this code in Pause, Help, About.' };
    },
  };
  let shown = false;
  const show = () => {
    if (shown) return;
    shown = true;
    state.open = true;
    add('div', 'rw-about-h', 'Codes', 'about-code-h');
    add('p', 'rw-about-p', 'Type a promo code or a place code.', 'about-code-text');
    // The answer sits above the box, so the keyboard and the sheet's edge never hide it.
    const msg = add('p', 'rw-about-p rw-about-codemsg', state.last ? state.last.message : '', 'about-code-msg');
    if (msg.setAttribute) msg.setAttribute('aria-live', 'polite');
    const row = add('div', 'rw-about-resetrow rw-about-coderow', undefined, 'about-code-row');
    const box = doc.createElement('input');
    box.type = 'text';
    box.className = 'rw-about-code';
    box.spellcheck = false;
    box.autocomplete = 'off';
    box.maxLength = CODE_MAX_TEXT;
    box.placeholder = 'Code';
    box.dataset.role = 'about-code-in';
    if (box.setAttribute) {
      box.setAttribute('autocapitalize', 'characters');
      box.setAttribute('enterkeyhint', 'done');
      box.setAttribute('aria-label', 'Code');
    }
    row.appendChild(box);
    const go = () => {
      const r = codes.enter(box.value);
      state.last = r;
      if (r.ok) box.value = '';
      msg.textContent = r.message;
      if (r.ok && r.kind === 'dev') revealDev();
      if (opts.onCode) opts.onCode(r);
      // A redeemed code saves, and the save redrew the menu before this answer was known: draw it once more.
      if (msg.isConnected === false && opts.redraw) opts.redraw();
    };
    // Letters typed here are not the game's keys (P is the phone, E a punch).
    for (const t of ['keydown', 'keyup']) box.addEventListener(t, (e) => {
      if (e && e.stopPropagation) e.stopPropagation();
      if (t === 'keydown' && e && e.key === 'Enter') { if (box.blur) box.blur(); go(); } else if (t === 'keydown' && e && e.key === 'Escape' && box.blur) box.blur();
    });
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'rw-about-reset';
    b.textContent = 'Redeem';
    b.dataset.role = 'about-code-redeem';
    b.addEventListener('click', go);
    row.appendChild(b);
    if (row.scrollIntoView) row.scrollIntoView({ block: 'nearest' });
  };
  if (state.open) show();
  let taps = 0;
  ver.addEventListener('click', () => { if (++taps === CODE_TAPS) show(); });
}

// The developer section at the bottom of About: the map's TELEPORT, the
// testing profile and the full reset, whose button asks once more ("Yes,
// erase everything" or "Cancel") before anything is erased. It is there only
// while the developer tools are on (core/devtools.js). They are turned on by
// the developer code typed in About's code box (below; D 2026-12-25: the five
// taps on the version line show that box, the code opens the tools) and stay
// on across reloads until a full reset or "Turn off dev tools".
function addHiddenReset(doc, parent, add, onReset, storage, onMoney) {
  let shown = false;
  let off = null;
  const reveal = () => {
    if (shown) return;
    shown = true;
    add('div', 'rw-about-h', 'Developer tools', 'about-dev-h');
    add('p', 'rw-about-p', 'Teleport is on: open the map, tap any spot, then TELEPORT. You land on the nearest safe road, sidewalk or open water there.', 'about-dev-text');
    const devRow = add('div', 'rw-about-resetrow', undefined, 'about-dev-row');
    off = doc.createElement('button');
    off.type = 'button';
    off.className = 'rw-about-reset';
    off.textContent = 'Turn off dev tools';
    off.dataset.role = 'about-dev-off';
    off.addEventListener('click', () => {
      setDevUnlocked(storage, false);
      off.disabled = true;
      off.textContent = 'Dev tools off';
    });
    devRow.appendChild(off);
    // The testing profile (core/testmode.js): its own save with unlimited points and fuel and
    // everything unlocked. The normal save is never touched; switching back finds it as it was.
    const testing = testModeOn(storage);
    add('div', 'rw-about-h', 'Testing profile', 'about-test-h');
    add('p', 'rw-about-p', testing
      ? 'You are in the testing profile: unlimited points and fuel, every vehicle unlocked, no videos. Your normal save is put aside, untouched. Unlimited money keeps your points full however much you buy.'
      : 'A separate save for testing: unlimited points and fuel, every vehicle, weapon and outfit unlocked, no videos. Your normal save is put aside, untouched.', 'about-test-text');
    const testRow = add('div', 'rw-about-resetrow', undefined, 'about-test-row');
    const tb = doc.createElement('button');
    tb.type = 'button';
    tb.className = 'rw-about-reset';
    tb.textContent = testing ? 'Back to my normal save' : 'Open the testing profile';
    tb.dataset.role = 'about-test-toggle';
    tb.addEventListener('click', () => {
      tb.disabled = true;
      setTestMode(storage, !testing);
      if (typeof location !== 'undefined' && location.reload) location.reload();
    });
    testRow.appendChild(tb);
    // Unlimited money (D, 2026-12-18): only inside the testing profile, on by default.
    // Its flag is stored under the profile's own keys (core/testmode.js MONEY_KEY).
    if (testing) {
      const prof = profileStorage(storage);
      const moneyRow = add('div', 'rw-about-resetrow', undefined, 'about-money-row');
      const mb = doc.createElement('button');
      mb.type = 'button';
      mb.className = 'rw-about-reset';
      mb.dataset.role = 'about-money-toggle';
      const label = () => { mb.textContent = 'Unlimited money: ' + (unlimitedMoneyOn(prof) ? 'On' : 'Off'); };
      label();
      mb.addEventListener('click', () => {
        const on = !unlimitedMoneyOn(prof);
        setUnlimitedMoney(prof, on);
        label();
        if (onMoney) onMoney(unlimitedMoneyOn(prof));
      });
      moneyRow.appendChild(mb);
    }
    add('div', 'rw-about-h', 'Full reset', 'about-reset-h');
    add('p', 'rw-about-p', 'Erase all progress, points, cars, records, photos and settings on this phone and start fresh, as on a first install. This cannot be undone.', 'about-reset-text');
    const row = add('div', 'rw-about-resetrow', undefined, 'about-reset-row');
    const btn = (text, cls, role, fn) => {
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = cls;
      b.textContent = text;
      b.dataset.role = role;
      b.addEventListener('click', fn);
      row.appendChild(b);
      return b;
    };
    const idle = () => {
      row.textContent = '';
      btn('Full reset', 'rw-about-reset', 'about-reset', armed);
    };
    function armed() {
      row.textContent = '';
      const yes = btn('Yes, erase everything', 'rw-about-reset rw-about-reset-yes', 'about-reset-confirm', () => {
        yes.disabled = true;
        onReset();
      });
      btn('Cancel', 'rw-about-reset', 'about-reset-cancel', idle);
    }
    idle();
    return row;
  };
  if (devUnlocked(storage)) reveal();
  return reveal;
}

const store = (name) => {
  try {
    return typeof globalThis[name] !== 'undefined' ? globalThis[name] : null;
  } catch {
    return null; // storage blocked (private mode, policy)
  }
};

// Erase every game key (core/reset.js) and reload into a fresh start.
export function fullResetAndReload() {
  requestFullReset(store('localStorage'), store('sessionStorage'));
  try { location.reload(); } catch { /* no page to reload */ }
}

// The title's two panels (About, Choose a map): the menu's sheet look (ui/tokens.js), 16 px text, a 12 px
// teal kicker over each About section, the Art Deco rule under the head, a short rise on open.
const ABOUT_CSS = `
#boot .rw-aboutwrap { position: absolute; inset: 0; z-index: 5; display: flex; align-items: center; justify-content: center;
  padding: calc(8px + var(--st)) calc(12px + var(--sr)) calc(8px + var(--sb)) calc(12px + var(--sl)); background: rgba(5,7,11,0.74); }
#boot .rw-aboutbox { box-sizing: border-box; width: min(660px, 100%); max-height: 100%; display: flex; flex-direction: column;
  border-radius: var(--ui-r-sheet, 20px); background: linear-gradient(180deg, rgba(24,32,42,0.97), rgba(13,17,24,0.96) 90px);
  box-shadow: inset 0 0 0 1px var(--ui-edge, rgba(255,255,255,0.16)), var(--ui-shadow, 0 16px 40px rgba(0,0,0,0.5)); color: var(--ui-text, #f4f6f9); font-size: 16px; line-height: 1.45; }
#boot .rw-abouttop { position: relative; flex: 0 0 56px; display: flex; align-items: center; justify-content: space-between; padding: 4px 8px 4px 20px; }
#boot .rw-abouttop::after { content: ""; position: absolute; left: 16px; right: 16px; bottom: 0; height: 1px; background: var(--ui-deco-rule, rgba(255,255,255,0.1)); opacity: 0.8; }
#boot .rw-abouttop b { font-size: 22px; font-weight: 800; letter-spacing: 0.02em; }
#boot .rw-aboutbody { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 10px 16px 12px; -webkit-user-select: text; user-select: text; touch-action: pan-y; overscroll-behavior: contain; }
#boot .rw-aboutbody p { margin: 0 0 8px; }
#boot .rw-about-h { margin: 14px 0 4px; font-size: 12px; line-height: 16px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--ui-teal, #19C3C0); font-weight: 800; }
#boot .rw-about-h:first-child { margin-top: 4px; }
#boot .rw-about-dim { color: var(--ui-dim, #b9c3d1); }
#boot .rw-about-resetrow { display: flex; flex-wrap: wrap; gap: 8px; margin: 4px 0 8px; }
#boot .rw-about-coderow { flex-wrap: nowrap; } #boot .rw-about-code { flex: 1 1 0; min-width: 0; height: 48px; padding: 0 14px; border: 0; border-radius: 999px; background: rgba(0,0,0,0.3); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.25); color: inherit; font: inherit; font-size: 18px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; } #boot .rw-about-code::placeholder { opacity: 0.6; font-weight: 500; letter-spacing: 0; text-transform: none; } #boot .rw-about-code:focus { outline: 2px solid #ffd2b5; outline-offset: -2px; } #boot .rw-about-codemsg { min-height: 22px; font-weight: 700; }
#boot .rw-about-reset { min-height: 48px; padding: 0 18px; font: inherit; font-size: 16px; font-weight: 700; border-radius: 999px; border: 0; background: rgba(255,255,255,0.1); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.16); color: #f4f6f9; cursor: pointer; touch-action: manipulation; }
#boot .rw-about-reset-yes { background: var(--ui-bad, #d9443f); color: #fff; }
#boot .rw-about-link, .rw-about-link { display: inline-flex; align-items: center; min-height: 48px; padding: 0 4px; color: #ffc9b5; font-weight: 700; }
#boot .rw-aboutclose { min-width: 96px; height: 48px; font: inherit; font-size: 16px; font-weight: 700; border-radius: 999px; border: 0; background: rgba(255,255,255,0.1); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.16); color: #f4f6f9; cursor: pointer; touch-action: manipulation; }
#boot .rw-aboutclose:active { background: rgba(255,255,255,0.18); }
#boot .rw-aboutclose:focus-visible { outline: 2px solid #ffd2b5; outline-offset: 2px; }
@media (prefers-reduced-motion: no-preference) {
  html:not([data-rw-calm="on"]) #boot .rw-aboutwrap { animation: rw-ui-fade-in var(--ui-open, 180ms) ease-out; }
  html:not([data-rw-calm="on"]) #boot .rw-aboutbox { animation: rw-ui-pop-in var(--ui-open, 180ms) var(--ui-ease, ease-out); }
}
`;
// 'Building streets 40 percent' (text only; label is trimmed to a short phrase).
export function progressText(label, pct) {
  const p = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
  return String(label || 'Loading').slice(0, 40) + ' ' + p + ' percent';
}

/**
 * A title button that starts the game: a tap runs `run`, and so does a long
 * press. A phone that stalls just as the title appears holds a quick tap past
 * the long-press time; the WebView then sends `contextmenu` and no `click`,
 * and PLAY did nothing (Android Play Lab cold start, 2026-12-22). One run per
 * press: a click that follows the long press of the same touch is dropped.
 */
export function wirePress(btn, run) {
  if (!btn || !btn.addEventListener) return;
  let held = false;
  btn.addEventListener('pointerdown', () => { held = false; });
  btn.addEventListener('contextmenu', (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (held) return;
    held = true;
    run();
  });
  btn.addEventListener('click', () => {
    if (held) { held = false; return; }
    run();
  });
}

export function createTitle(doc) {
  const boot = doc.getElementById('boot');
  const play = doc.getElementById('play');
  const cont = doc.getElementById('continue');
  const msg = doc.getElementById('bootmsg');
  let startFn = null, contFn = null, cloudFn = null;
  const aboutBtn = doc.getElementById('aboutbtn');
  const verEl = doc.getElementById('bootver');
  const bar = doc.getElementById('bootbar');
  const barFill = doc.getElementById('bootbarfill');
  let aboutBox = null;
  let leaving = false; // the fade out after Play: no longer shown for the game
  function openAbout() {
    if (!boot || aboutBox) return;
    ensureUiTokens(doc);
    if (!doc.getElementById('rw-about-style')) {
      const st = doc.createElement('style');
      st.id = 'rw-about-style';
      st.textContent = ABOUT_CSS;
      doc.head.appendChild(st);
    }
    aboutBox = doc.createElement('div');
    aboutBox.className = 'rw-aboutwrap';
    const box = doc.createElement('div');
    box.className = 'rw-aboutbox';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', 'About Palmjacked');
    const top = doc.createElement('div');
    top.className = 'rw-abouttop';
    const t = doc.createElement('b');
    t.textContent = 'About';
    const close = doc.createElement('button');
    close.type = 'button';
    close.className = 'rw-aboutclose';
    close.textContent = 'Close';
    close.addEventListener('click', closeAbout);
    top.append(t, close);
    const body = doc.createElement('div');
    body.className = 'rw-aboutbody';
    fillAbout(doc, body, { version: verEl ? verEl.textContent : '', ads: nativeAds() });
    box.append(top, body);
    aboutBox.appendChild(box);
    boot.appendChild(aboutBox);
    close.focus({ preventScroll: true });
  }
  function closeAbout() {
    if (aboutBox) aboutBox.remove();
    aboutBox = null;
    if (aboutBtn) aboutBtn.focus({ preventScroll: true });
  }
  // The map picker (PLAN_V2 5.3 R3): one tap on a map stores it, shows the loading veil and reloads.
  const mapBtn = doc.getElementById('mapbtn');
  let mapId = null, mapBox = null;
  function closeMap() {
    if (mapBox) mapBox.remove();
    mapBox = null;
    if (mapBtn) mapBtn.focus({ preventScroll: true });
  }
  function openMap() {
    if (!boot || mapBox) return;
    ensureUiTokens(doc);
    if (!doc.getElementById('rw-about-style')) {
      const st = doc.createElement('style');
      st.id = 'rw-about-style';
      st.textContent = ABOUT_CSS;
      doc.head.appendChild(st);
    }
    mapBox = doc.createElement('div');
    mapBox.className = 'rw-aboutwrap';
    mapBox.dataset.role = 'map-panel';
    const box = doc.createElement('div');
    box.className = 'rw-aboutbox';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', 'Choose a map');
    const top = doc.createElement('div');
    top.className = 'rw-abouttop';
    const t = doc.createElement('b');
    t.textContent = 'Choose a map';
    const close = doc.createElement('button');
    close.type = 'button';
    close.className = 'rw-aboutclose';
    close.dataset.role = 'map-close';
    close.textContent = 'Close';
    close.addEventListener('click', closeMap);
    top.append(t, close);
    const body = doc.createElement('div');
    body.className = 'rw-aboutbody';
    fillMapPicker(doc, body, { current: mapId, onPick: (id) => switchMap(doc, id) });
    box.append(top, body);
    mapBox.appendChild(box);
    boot.appendChild(mapBox);
    close.focus({ preventScroll: true });
  }
  if (mapBtn) mapBtn.addEventListener('click', openMap);
  if (aboutBtn) aboutBtn.addEventListener('click', openAbout);
  wirePress(play, () => { if (startFn && !play.disabled) startFn(); });
  wirePress(cont, () => { if (contFn && !cont.disabled) contFn(); });
  return {
    onStart(fn) { startFn = fn; },
    onContinue(fn) { contFn = fn; },
    setReady(on) { if (play) play.disabled = !on; },
    // Continue is only offered when a saved place can be restored.
    setCanContinue(on) { if (cont) cont.hidden = !on; },
    setMessage(text) { if (msg) msg.textContent = text; },
    // The build progress: 'Building streets 40 percent' and the bar under it.
    // label is a fixed phrase from main.js; pct is clamped to 0..100.
    setProgress(label, pct) {
      const p = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
      if (msg) msg.textContent = progressText(label, p);
      if (barFill) barFill.style.width = p + '%';
      if (bar) {
        bar.hidden = false;
        bar.setAttribute('aria-valuenow', String(p));
      }
    },
    // Loading is over: the bar goes away (the message stays as the place's tagline).
    endProgress() { if (bar) bar.hidden = true; },
    // true: the page background goes clear so the 3D view shows through.
    showView(on) { if (boot) boot.classList.toggle('rw-clear', !!on); },
    // Play begins: over the live view the title fades (0.45 s, CSS) while the
    // camera blends down to the car; it is gone for the game at once.
    // (The timer is a UI delay only, never game logic.)
    hide() {
      if (!boot) return;
      if (!boot.classList.contains('rw-clear') || typeof setTimeout !== 'function') {
        boot.style.display = 'none';
        return;
      }
      leaving = true;
      boot.classList.add('rw-leave');
      setTimeout(() => {
        boot.style.display = 'none';
        boot.classList.remove('rw-leave');
        leaving = false;
      }, 480);
    },
    // The map being played: the Map button names it.
    setMap(id) {
      mapId = pickerCurrent(id);
      if (mapBtn) {
        mapBtn.textContent = mapName(mapId) || 'Map';
        // One map at launch (South Beach): nothing to choose, no button.
        mapBtn.hidden = !canChooseMap(mapId);
      }
    },
    // Android with cloud saves, a phone with no save: one button beside About. No `fn`: only words.
    setCloud(text, fn) {
      if (!boot) return;
      let b = doc.getElementById('cloudbtn');
      if (!b) {
        b = doc.createElement('button');
        b.id = 'cloudbtn';
        b.type = 'button';
        b.className = 'rw-aboutbtn';
        b.style.right = 'calc(132px + var(--sr))';
        b.addEventListener('click', () => { if (cloudFn) cloudFn(); });
        boot.appendChild(b);
      }
      cloudFn = fn;
      b.textContent = text;
      b.disabled = !fn;
    },
    isAboutOpen: () => !!aboutBox,
    isMapOpen: () => !!mapBox,
    isShown() { return !!boot && !leaving && boot.style.display !== 'none'; },
  };
}
