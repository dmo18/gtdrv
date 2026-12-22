// The context every rewarded video offer passes to core/rewarded.js
// watchForReward: the saved record (progress.ads) and today's day key. The
// calendar day is read here, in a system, only when the player taps an
// offer (core/daily.js does the same); the logic never reads the clock.
// `game.adDay` (a function returning a day key) overrides it for tests.
import { dayKey } from '../core/daily.js';
import { defaultAds, adStatus, rollAds } from '../core/rewarded.js';

export function adsOf(game) {
  const p = game.progress;
  if (!p) return null;
  if (!p.ads || !p.ads.used) p.ads = defaultAds();
  return p.ads;
}
export const today = (game) => (typeof game.adDay === 'function' ? game.adDay() : dayKey(new Date()));
/** May a video be offered at all: a provider is ready and this is not the testing profile. */
export const videosOn = (game) => !game.testMode && !!game.ads && typeof game.ads.available === 'function' && game.ads.available();
/** Why a placement must wait ('' = it can play now), from its { left, waitS }. */
export const videoWait = (v) => (!(v.left > 0) ? 'none left today' : v.waitS > 0 ? 'ready in ' + Math.ceil(v.waitS / 60) + ' min' : '');
export const LOADING = 'Loading video...';
export function adOpts(game, claim = '') {
  return { ads: adsOf(game), day: today(game), claim };
}
/** { left, waitS } for a placement now, into `out`. */
export function adLeft(game, placement, out) {
  const a = adsOf(game);
  const d = today(game);
  if (a) rollAds(a, d);
  return adStatus(a, placement, d, out);
}
