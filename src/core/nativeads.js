// The Android side of the optional rewarded videos: a provider for
// core/rewarded.js over the app's RewardedAds plugin (android/native,
// src/adson). Only an app built with ads has the plugin (docs/ADS.md);
// in a browser and in the default app available() stays false forever.
//
// Nothing is asked of the ad service until the player taps a video button.
// Loading takes a few seconds, and the player may go back to driving
// meanwhile: tick() (a simulation step, so the game is running) then gives
// the wait up, and the video never opens over play. No DOM at import; `win`
// is the window (tests pass a fake).
import { nativeBridge } from '../ui/fileout.js';
import { AD_REWARDED, AD_CANCELED, AD_FAILED } from './rewarded.js';

const PLUGIN = 'RewardedAds';

export function createNativeAds(win = typeof window !== 'undefined' ? window : null) {
  const cap = nativeBridge(win);
  let present = false, privacy = false, mode = '';
  let waiting = null; // the resolve of a show() whose video is still loading
  const call = (method) => cap.nativePromise(PLUGIN, method, {});
  const online = () => !(win && win.navigator && win.navigator.onLine === false);

  const ready = !cap ? Promise.resolve(false) : Promise.resolve().then(() => call('status')).then((s) => {
    mode = !!s && (s.mode === 'test' || s.mode === 'live') ? s.mode : ''; // anything else stays off
    present = mode !== '';
    privacy = present && !!s.privacyOptions;
    return present;
  }).catch(() => false); // an app without the plugin

  function giveUp() {
    if (!waiting) return;
    const resolve = waiting;
    waiting = null;
    resolve(AD_CANCELED);
    call('cancel').catch(() => {});
  }

  return {
    get id() { return mode === 'live' ? 'admob' : 'admob-test'; },
    /** Resolves once the app has said whether it carries the plugin. */
    ready,
    get present() { return present; },
    get loading() { return !!waiting; },
    available: () => present && online(),
    show() {
      if (!present || waiting) return Promise.resolve(AD_FAILED);
      return new Promise((resolve) => {
        waiting = resolve;
        call('prepare').then((r) => {
          if (waiting !== resolve) return; // given up: the loaded video waits for the next tap
          waiting = null;
          if (r && typeof r.privacyOptions === 'boolean') privacy = r.privacyOptions;
          if (!r || r.result !== 'ready') { resolve(r && r.result === 'canceled' ? AD_CANCELED : AD_FAILED); return; }
          call('show').then((s) => {
            const code = s && s.result;
            resolve(code === AD_REWARDED || code === AD_CANCELED ? code : AD_FAILED);
          }).catch(() => resolve(AD_FAILED));
        }).catch(() => {
          if (waiting === resolve) waiting = null;
          resolve(AD_FAILED);
        });
      });
    },
    /** The game is running (systems/fuel.js fixedUpdate): a video still loading is not wanted any more. */
    tick: giveUp,
    /** Must the app offer a way back to the consent choices? */
    get privacyNeeded() { return privacy; },
    privacyOptions: () => (present ? call('privacyOptions').then((r) => !!r && r.result === 'ok').catch(() => false) : Promise.resolve(false)),
  };
}

let shared = null;
/** The page's one provider (the title's About and the game read the same). */
export function nativeAds() {
  return shared || (shared = createNativeAds());
}
