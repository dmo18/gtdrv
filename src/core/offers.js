// What the shop, the showroom and the customization screens show for one
// key (docs/ECONOMY.md "Interface"): its price, whether the player owns it,
// can afford it, or what still opens it. Presentation reads this; the
// purchase itself is core/wallet.js buy. Pure: runs in node tests.
import { priceOf, owns, balance, isFree, ownable, VIDEO_UNLOCK, GRANT_ONLY } from './wallet.js';
import { isRewardCarKey, rewardProgress, rewardLock } from './rewardcars.js';

export const OWNED = 'owned', FREE_ITEM = 'free', AFFORDABLE = 'affordable', SHORT = 'short', LOCKED = 'locked';

const KINDS = { car: 'car', weapon: 'weapon', outfit: 'outfit', look: 'look', hair: 'hair' };
export const kindOf = (key) => {
  const k = typeof key === 'string' ? key.slice(0, key.indexOf('-')) : '';
  return Object.prototype.hasOwnProperty.call(KINDS, k) ? KINDS[k] : '';
};

/**
 * The offer for `key`. `total` is the lifetime score. ctx (optional):
 * { ads (progress.ads, for video unlock progress), open(key) (true when a
 * medal or story reward already opens it, e.g. a medal finish), ex (the
 * explore state), granted (the story's granted reward ids) }.
 * Fills and returns `out` ({ key, kind, price, state, short, lock, videos, earn }).
 * `earn` is set only for the three achievement cars (core/rewardcars.js):
 * { id, name, done, total, earned, text }; they are never priced or sold.
 */
export function offerFor(w, total, key, ctx = null, out = null) {
  const o = out || { key: '', kind: '', price: 0, state: LOCKED, short: 0, lock: '', videos: null, earn: null };
  o.key = key;
  if (isRewardCarKey(key)) {
    o.kind = 'car';
    o.price = 0;
    o.short = 0;
    o.videos = null;
    o.earn = rewardProgress(key, ctx ? ctx.ex : null, ctx ? ctx.granted : null, o.earn || undefined);
    o.state = o.earn.earned ? OWNED : LOCKED;
    o.lock = o.earn.earned ? '' : rewardLock(o.earn);
    return o;
  }
  o.earn = null;
  o.kind = kindOf(key);
  o.price = priceOf(key);
  o.short = 0;
  o.lock = '';
  const need = Object.prototype.hasOwnProperty.call(VIDEO_UNLOCK, key) ? VIDEO_UNLOCK[key] : 0;
  if (need > 0) {
    const have = ctx && ctx.ads && ctx.ads.unlock ? ctx.ads.unlock[key] | 0 : 0;
    if (!o.videos) o.videos = { need: 0, have: 0 };
    o.videos.need = need;
    o.videos.have = Math.min(need, have);
  } else o.videos = null;
  if (isFree(key)) { o.state = FREE_ITEM; return o; }
  if ((w && owns(w, key)) || (ctx && typeof ctx.open === 'function' && ctx.open(key))) { o.state = OWNED; return o; }
  if (o.price <= 0) {
    o.state = LOCKED;
    o.lock = GRANT_ONLY.includes(key) ? 'A story reward' : ownable(key) ? '' : 'Not sold';
    return o;
  }
  const b = w ? balance(w, total) : 0;
  if (b >= o.price) o.state = AFFORDABLE;
  else { o.state = SHORT; o.short = o.price - b; }
  return o;
}
