// Optional rewarded videos (docs/SOUTH_BEACH_LAUNCH.md 5). Nothing here
// talks to an ad network: a provider is injected. Without one (createNoAds)
// every offer falls back to its points price and essential play works
// offline. createFakeAds() is the scripted provider for tests and the Play
// Lab; core/nativeads.js is the Android app's, in a test-ads build only
// (docs/ADS.md): live ads need the owner's approval.
//
// Rules: a video is only ever offered from a menu the player opened (never
// while driving, in combat or in a mission), a reward is granted once per
// completed video, a cancel or failure grants nothing and charges nothing,
// and the testing profile never shows or counts videos. Pure: no DOM.

export const AD_REWARDED = 'rewarded', AD_CANCELED = 'canceled', AD_FAILED = 'failed', AD_BUSY = 'busy', AD_OFF = 'off';
// Refused before anything is shown: the day's limit or the cooldown (AD_LIMIT),
// or a one-time reward already claimed (AD_CLAIMED).
export const AD_LIMIT = 'limit', AD_CLAIMED = 'claimed';
// Placements and their limits: perDay counts completed videos in a calendar
// day (the day key is passed in by the system, core/daily.js dayKey: logic
// never reads the clock), cooldown is simulated seconds after a completed
// one. A missed day costs nothing: a new day simply starts at zero.
// repair and nitro have no game system yet: their limits are ready for one.
export const LIMITS = {
  'fuel-refill': { perDay: 6, cooldown: 180 },
  'ammo-refill': { perDay: 6, cooldown: 180 },
  unlock: { perDay: 5, cooldown: 0 },
  'double-reward': { perDay: 5, cooldown: 0 },
  repair: { perDay: 6, cooldown: 120 },
  nitro: { perDay: 6, cooldown: 120 },
  // A showroom test drive (core/loaner.js): the first of each model is free, points always work too.
  'test-drive': { perDay: 6, cooldown: 0 },
  // Videos at the moment of need (D 2026-12-30; systems/needoffers.js, systems/police.js):
  // the half of a run a wreck took, and the stars cleared when cornered instead of paying.
  'save-run': { perDay: 5, cooldown: 0 },
  lawyer: { perDay: 3, cooldown: 0 },
  // The seven day gift (core/gift.js): one video doubles the day's gift, once a day.
  'daily-gift': { perDay: 1, cooldown: 0 },
};
export const PLACEMENTS = Object.keys(LIMITS);
export const MAX_CLAIMS = 32; // one-time reward ids remembered (the newest)

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/**
 * The saved video record (progress.ads): the day, completed videos that day
 * per placement, cooldowns, videos counted toward each video unlock (kept
 * across days), and recent one-time claims. Testing profiles never touch it.
 */
export function defaultAds() {
  const used = {}, cool = {};
  for (const k of PLACEMENTS) { used[k] = 0; cool[k] = 0; }
  return { day: 0, used, cool, unlock: {}, claimed: [] };
}

/**
 * Hostile input reads as a fresh record; unknown placements and keys are
 * dropped. `unlockKeys` (optional): the keys video unlock progress may be
 * kept for (core/wallet.js VIDEO_KEYS); progress on any other key is dropped.
 */
export function sanitizeAds(raw, unlockKeys = null) {
  const a = defaultAds();
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return a;
  if (Number.isInteger(raw.day) && raw.day >= 0 && raw.day < 1e9) a.day = raw.day;
  for (const k of PLACEMENTS) {
    if (raw.used && isNum(raw.used[k])) a.used[k] = Math.max(0, Math.min(999, Math.floor(raw.used[k])));
    if (raw.cool && isNum(raw.cool[k])) a.cool[k] = Math.max(0, Math.min(LIMITS[k].cooldown, raw.cool[k]));
  }
  if (raw.unlock && typeof raw.unlock === 'object' && !Array.isArray(raw.unlock)) {
    let n = 0;
    for (const key of Object.keys(raw.unlock)) {
      const v = raw.unlock[key];
      if (n++ >= 64) break;
      if (unlockKeys && !unlockKeys.includes(key)) continue;
      if (typeof key === 'string' && key.length < 40 && isNum(v) && v > 0) a.unlock[key] = Math.min(999, Math.floor(v));
    }
  }
  if (Array.isArray(raw.claimed)) {
    for (const c of raw.claimed.slice(-MAX_CLAIMS)) if (typeof c === 'string' && c.length < 60 && !a.claimed.includes(c)) a.claimed.push(c);
  }
  return a;
}

/**
 * A new day starts the counts at zero (cooldowns and unlock progress stay).
 * Days only move forward: setting the phone's date back never starts a
 * fresh count, so changing the clock back and forth cannot refill the daily
 * limits (a date set ahead buys one day at most, then waits for the real one).
 */
export function rollAds(ads, day) {
  if (Number.isInteger(day) && day > ads.day) {
    ads.day = day;
    for (const k of PLACEMENTS) ads.used[k] = 0;
  }
}

/** Cooldowns run in simulated time. */
export function stepAds(ads, dt) {
  if (!ads || !(dt > 0)) return;
  for (const k of PLACEMENTS) if (ads.cool[k] > 0) ads.cool[k] = Math.max(0, ads.cool[k] - dt);
}

/** Videos left today for `placement` and seconds of cooldown, into `out` (no allocation). */
export function adStatus(ads, placement, day, out = { left: 0, waitS: 0 }) {
  const L = own(LIMITS, placement) ? LIMITS[placement] : null;
  if (!L || !ads) { out.left = 0; out.waitS = 0; return out; }
  const used = ads.day >= day ? ads.used[placement] || 0 : 0; // an earlier day reads as the saved one (rollAds)
  out.left = Math.max(0, L.perDay - used);
  out.waitS = Math.ceil(ads.cool[placement] || 0);
  return out;
}

/** The default provider: no ads at all. */
export function createNoAds() {
  return { id: 'none', available: () => false, show: () => Promise.resolve(AD_FAILED) };
}

/**
 * A scripted provider: each show() resolves with the next outcome of
 * `script` (repeating the last one), default always rewarded.
 */
export function createFakeAds(script = [AD_REWARDED]) {
  let i = 0;
  const shown = [];
  return {
    id: 'fake',
    shown,
    available: () => true,
    show(placement) {
      shown.push(placement);
      const r = script[Math.min(i++, script.length - 1)];
      return Promise.resolve(r);
    },
  };
}

/** The ledger: one video at a time, a reward granted once per completed video. */
export function createRewardLedger() {
  return { pending: null, granted: 0, canceled: 0, failed: 0 };
}

/**
 * Show a video for `placement` and call grant() once if it completes.
 * Resolves with an AD_ code. `blocked` (the testing profile, a mission or
 * driving) refuses without showing anything.
 * `opts` (optional): { ads (the saved record), day (today's key), claim (a
 * one-time reward id: a second claim is refused, even after a reload) }.
 * With `ads`, the day's limit and the cooldown are checked before showing,
 * and the count, the cooldown and the claim are written in the same step
 * as grant(), so one save holds all of them or none.
 */
export async function watchForReward(ledger, provider, placement, grant, blocked = false, opts = null) {
  if (blocked || !provider || !PLACEMENTS.includes(placement) || !provider.available()) return AD_OFF;
  if (ledger.pending) return AD_BUSY;
  const ads = opts && opts.ads ? opts.ads : null;
  const claim = opts && typeof opts.claim === 'string' && opts.claim ? opts.claim : '';
  if (ads) {
    rollAds(ads, opts.day);
    if (claim && ads.claimed.includes(claim)) return AD_CLAIMED;
    const st = adStatus(ads, placement, ads.day);
    if (st.left <= 0 || st.waitS > 0) return AD_LIMIT;
  }
  const ticket = { placement, done: false };
  ledger.pending = ticket;
  let r;
  try {
    r = await provider.show(placement);
  } catch {
    r = AD_FAILED;
  }
  if (ledger.pending !== ticket || ticket.done) return AD_FAILED; // a reset in between: nothing granted
  ticket.done = true;
  ledger.pending = null;
  if (r === AD_REWARDED) {
    ledger.granted++;
    if (ads) {
      ads.used[placement] = (ads.used[placement] || 0) + 1;
      ads.cool[placement] = LIMITS[placement].cooldown;
      if (claim) { ads.claimed.push(claim); if (ads.claimed.length > MAX_CLAIMS) ads.claimed.shift(); }
    }
    grant();
    return AD_REWARDED;
  }
  if (r === AD_CANCELED) ledger.canceled++;
  else ledger.failed++;
  return r === AD_CANCELED ? AD_CANCELED : AD_FAILED;
}

/**
 * Wraps a callback style native bridge ({ available(), show(placement, done) }
 * where done(code) may be called more than once, late or never) as a
 * provider. The first code settles the video; later calls are ignored, so
 * a duplicate "rewarded" callback can never grant twice. `timeoutS` of
 * simulated time is not available here, so a bridge that never answers
 * keeps the ledger busy until resetLedger().
 */
export function fromCallbackBridge(bridge) {
  return {
    id: 'bridge',
    available: () => { try { return !!bridge && !!bridge.available(); } catch { return false; } },
    show(placement) {
      return new Promise((resolve) => {
        let settled = false;
        const done = (code) => { if (settled) return; settled = true; resolve(code === AD_REWARDED || code === AD_CANCELED ? code : AD_FAILED); };
        try { bridge.show(placement, done); } catch { done(AD_FAILED); }
      });
    },
  };
}

/** Forget a video that never answered (the app came back from the background without a result). Nothing is granted. */
export function resetLedger(ledger) {
  if (ledger) ledger.pending = null;
}
