// A stand-in video player (D, 2026-12-30: "build in an ad holder so I can
// experience how videos would play"). It is a provider for core/rewarded.js
// like the Android one (core/nativeads.js), but it shows a labeled sample
// panel with a countdown instead of a real ad: no network, no ad library,
// nothing sent anywhere. It answers "rewarded" only when the countdown has
// run out and the player collects, "canceled" when closed early.
//
// Only the web test site and lab builds have it: never the store build
// (core/storebuild.js), never an app that carries the real plugin, never
// the testing profile (game.js gives that no provider at all). It can be
// switched off: the address `?sampleads=0`, or About, Sample videos.
// The countdown is wall-clock time on purpose: this is a panel over a
// paused menu, not game logic. No DOM at import; tests pass fakes.
import { AD_REWARDED, AD_CANCELED, AD_FAILED } from '../core/rewarded.js';
import { storeBuild } from '../core/storebuild.js';

export const SAMPLE_SECONDS = 15;
export const SAMPLE_KEY = 'palmjacked.sampleads';
const NAMES = {
  'fuel-refill': 'a full tank', 'ammo-refill': 'full ammo', unlock: 'progress toward your unlock',
  'double-reward': 'double points', repair: 'a repair', nitro: 'nitro', 'test-drive': 'a test drive',
  'save-run': 'your whole run', lawyer: 'your stars cleared', 'daily-gift': 'a doubled gift',
};

/** Is the stand-in allowed here: not a store build, not switched off (storage or the address). */
export function sampleAdsOn(storage, search = '', store = storeBuild()) {
  if (store) return false;
  if (/[?&]sampleads=0(&|$)/.test(search || '')) return false;
  try { return !storage || storage.getItem(SAMPLE_KEY) !== 'off'; } catch { return true; }
}
export function setSampleAds(storage, on) {
  try { if (on) storage.removeItem(SAMPLE_KEY); else storage.setItem(SAMPLE_KEY, 'off'); } catch { /* private mode: stays as it was */ }
}

const CSS = `
.rw-sample-ad { position: fixed; inset: 0; z-index: 2147483000; display: flex; align-items: center; justify-content: center; background: #05060a; color: #fff;
  font: 500 16px/1.35 system-ui, sans-serif; touch-action: none; user-select: none; -webkit-user-select: none; }
.rw-sample-ad-box { width: min(560px, 92vw); text-align: center; display: flex; flex-direction: column; gap: 12px; align-items: center; }
.rw-sample-ad-tag { align-self: stretch; display: flex; justify-content: space-between; align-items: center; font-size: 14px; color: #b9c0d0; }
.rw-sample-ad-art { align-self: stretch; height: min(42vh, 200px); border-radius: 16px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px;
  background: linear-gradient(120deg, #19c8c2, #ff7a59 55%, #6b3fa0); background-size: 200% 200%; }
@media (prefers-reduced-motion: no-preference) { .rw-sample-ad-art { animation: rw-sample-ad-pan 6s ease-in-out infinite alternate; } }
@keyframes rw-sample-ad-pan { from { background-position: 0% 50%; } to { background-position: 100% 50%; } }
.rw-sample-ad-art b { font-size: 26px; letter-spacing: 0.04em; }
.rw-sample-ad-bar { align-self: stretch; height: 6px; border-radius: 3px; background: rgba(255,255,255,0.18); overflow: hidden; }
.rw-sample-ad-bar i { display: block; height: 100%; width: 0; background: #ffd23f; }
.rw-sample-ad button { min-height: 48px; min-width: 48px; padding: 0 18px; border-radius: 999px; border: 0; font: inherit; font-weight: 700; touch-action: manipulation; }
.rw-sample-ad-close { background: rgba(255,255,255,0.14); color: #fff; }
.rw-sample-ad-go { background: #ffd23f; color: #1a1330; }
`;

/**
 * The provider. `doc` is the document (null: never available), `timer`
 * { every(fn, ms) -> stop() } defaults to setInterval. `on()` says whether the
 * stand-in is switched on right now.
 */
export function createSampleAds(doc = typeof document !== 'undefined' ? document : null, on = () => true, timer = null) {
  const every = timer ? timer.every : (fn, ms) => { const id = setInterval(fn, ms); return () => clearInterval(id); };
  let open = null; // the settle function of the showing panel
  const shown = [];
  function panel(placement, settle) {
    if (!doc.getElementById('rw-sample-ad-css')) {
      const st = doc.createElement('style');
      st.id = 'rw-sample-ad-css';
      st.textContent = CSS;
      (doc.head || doc.body).appendChild(st);
    }
    const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
    const root = el('div', 'rw-sample-ad');
    root.dataset.role = 'sample-ad';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Sample video');
    const box = el('div', 'rw-sample-ad-box');
    const tag = el('div', 'rw-sample-ad-tag');
    const label = el('span', '', 'Sample video (test): a real ad would play here');
    const close = el('button', 'rw-sample-ad-close', '✕');
    close.type = 'button';
    close.dataset.role = 'sample-ad-close';
    close.setAttribute('aria-label', 'Close the video early, no reward');
    tag.append(label, close);
    const art = el('div', 'rw-sample-ad-art');
    art.append(el('b', '', 'YOUR AD HERE'), el('span', '', 'Palmjacked sample video'));
    const bar = el('div', 'rw-sample-ad-bar');
    const fill = el('i');
    bar.appendChild(fill);
    const line = el('div', '', '');
    line.dataset.role = 'sample-ad-line';
    const go = el('button', 'rw-sample-ad-go', 'Collect reward');
    go.type = 'button';
    go.dataset.role = 'sample-ad-collect';
    go.style.display = 'none';
    box.append(tag, art, bar, line, go);
    root.appendChild(box);
    let left = SAMPLE_SECONDS;
    const what = NAMES[placement] || 'your reward';
    const draw = () => {
      line.textContent = left > 0 ? 'Reward in ' + left + ' s: ' + what : 'Done. You earned ' + what + '.';
      fill.style.width = Math.round((1 - left / SAMPLE_SECONDS) * 100) + '%';
      go.style.display = left > 0 ? 'none' : '';
    };
    const stop = every(() => { if (left > 0) { left--; draw(); } }, 1000);
    const end = (code) => {
      stop();
      if (root.parentNode) root.parentNode.removeChild(root);
      settle(code);
    };
    close.onclick = () => end(left > 0 ? AD_CANCELED : AD_REWARDED);
    go.onclick = () => end(left > 0 ? AD_CANCELED : AD_REWARDED);
    draw();
    doc.body.appendChild(root);
  }
  return {
    id: 'sample',
    shown,
    sample: true,
    available: () => !!doc && !!doc.body && !!on(),
    get loading() { return false; },
    show(placement) {
      if (!this.available() || open) return Promise.resolve(AD_FAILED);
      shown.push(placement);
      return new Promise((resolve) => {
        open = (code) => { open = null; resolve(code); };
        try { panel(placement, open); } catch { open = null; resolve(AD_FAILED); }
      });
    },
  };
}

/**
 * The game's one provider: the app's real plugin where the app carries it
 * (test or live ads), else the stand-in where that is allowed, else nothing.
 * Everything the game reads of a provider passes through to the one in use.
 */
export function chooseAds(native, sample) {
  const use = () => (native && native.present ? native : sample);
  return {
    get id() { const u = use(); return u ? u.id : 'none'; },
    get present() { return !!(native && native.present); },
    get sample() { return !(native && native.present) && !!sample && sample.available(); },
    get loading() { const u = use(); return !!u && !!u.loading; },
    get ready() { return native ? native.ready : Promise.resolve(false); },
    get privacyNeeded() { return !!(native && native.present && native.privacyNeeded); },
    privacyOptions: () => (native && native.privacyOptions ? native.privacyOptions() : Promise.resolve(false)),
    available: () => { const u = use(); return !!u && u.available(); },
    show: (placement) => { const u = use(); return u ? u.show(placement) : Promise.resolve(AD_FAILED); },
    tick: () => { if (native && native.tick) native.tick(); },
  };
}
