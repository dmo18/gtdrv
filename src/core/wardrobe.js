// What the wardrobe screen of the clothing shop shows and does (owner
// request 2026-12-22: change and skin the character): three tabs, Outfits,
// Hair and Body. A tap on a look the player owns (or a free one) wears it
// at once; a tap on one to buy tries it on, and BUY or an optional video
// opens it. ui/wardrobe.js only draws wardrobeView and reports taps; the
// prices and the video rules are the economy's (core/wallet.js,
// core/offers.js). Pure: runs in node tests.
import { OUTFITS, STORY_OUTFITS, outfitOf, wornOutfit, SHOPS } from './shopstock.js';
import { owns, buy, balance, priceOf, outfitKey, BUY_OK, BUY_OWNED, BUY_UNKNOWN } from './wallet.js';
import { bodyOptions, bodyOption, bodyKeyOf, defaultBody, BODY_DEFAULT, BODY_SKIN_READY } from './charlook.js';

export const TABS = [{ id: 'outfits', name: 'Outfits' }, { id: 'hair', name: 'Hair' }, { id: 'body', name: 'Body' }];
const GROUPS = { outfits: ['outfit'], hair: ['style', 'hair'], body: BODY_SKIN_READY ? ['build', 'skin'] : ['build'] };
const GROUP_NAMES = { outfit: 'Outfits', style: 'Haircut', hair: 'Hair color', build: 'Build', skin: 'Skin tone' };
export const tabOf = (id) => (Object.prototype.hasOwnProperty.call(GROUPS, id) ? id : 'outfits');
const fmt = (n) => Math.round(n).toLocaleString('en-US');

/** The wallet key a look needs owned ('' = free for everyone), or null for an unknown look. */
export function lookKey(group, id) {
  if (group === 'outfit') return OUTFITS.some((o) => o.id === id) || STORY_OUTFITS.some((o) => o.id === id) ? outfitKey(id) : null;
  return bodyOption(group, id) ? bodyKeyOf(group, id) : null;
}
const ownedLook = (w, key) => key === '' || owns(w, key);
/** The option worn now in a group. */
export function wornLook(w, group) {
  if (group === 'outfit') return wornOutfit(w);
  const b = w && w.body;
  return bodyOption(group, b && b[group]) ? b[group] : BODY_DEFAULT[group];
}

/** Put on a look the wallet owns (or a free one). True when it is worn now. */
export function wearLook(w, group, id) {
  const key = lookKey(group, id);
  if (!w || key === null || !ownedLook(w, key)) return false;
  if (group === 'outfit') w.outfit = id === 'street' ? '' : id;
  else {
    if (!w.body || typeof w.body !== 'object') w.body = defaultBody();
    w.body[group] = id;
  }
  return true;
}

/**
 * A tap on a look: 'worn' (owned or free: it is on, and saved by the
 * caller), 'try' (not owned: tried on until bought or closed) or ''.
 */
export function pickLook(w, group, id) {
  const key = lookKey(group, id);
  if (key === null) return '';
  // A story outfit is never sold: one not earned yet is not on the rail at all.
  if (!ownedLook(w, key) && priceOf(key) <= 0) return '';
  return wearLook(w, group, id) ? 'worn' : 'try';
}

/** Buy a look with points (once) and put it on. { result, charged, worn }. */
export function buyLook(w, total, group, id, out = { result: BUY_UNKNOWN, charged: 0, worn: false }) {
  out.result = BUY_UNKNOWN; out.charged = 0; out.worn = false;
  const key = lookKey(group, id);
  if (!key) return out;
  out.result = buy(w, total, key);
  if (out.result === BUY_OK) out.charged = priceOf(key);
  if (out.result === BUY_OK || out.result === BUY_OWNED) out.worn = wearLook(w, group, id);
  return out;
}

/**
 * The screen: { title, balanceText, tab, tabs, groups: [{ id, name, lines }],
 * action: { label, enabled, show }, video: { have, need } | null, message }.
 * `sel` is the look being tried on ({ group, id }) or null; `offer` the
 * economy's lookup (game.wallet.offer(key): its `videos` is { need, have }
 * where a video can also open the key, null where no video can play).
 */
export function wardrobeView(w, total, tab = 'outfits', sel = null, offer = null) {
  const t = tabOf(tab);
  const b = balance(w, total);
  let cur = null;
  const groups = GROUPS[t].map((g) => {
    const worn = wornLook(w, g);
    const opts = g === 'outfit' ? OUTFITS.concat(STORY_OUTFITS.filter((o) => owns(w, outfitKey(o.id)))) : bodyOptions(g);
    const lines = opts.map((o) => {
      const key = lookKey(g, o.id);
      const owned = ownedLook(w, key);
      const price = owned ? 0 : priceOf(key);
      const on = o.id === worn;
      const picked = !!sel && sel.group === g && sel.id === o.id && !owned;
      const look = g === 'outfit' ? outfitOf(o.id).look : null;
      const line = {
        group: g, id: o.id, name: o.name, key, owned, on, picked, price, poor: !owned && price > b,
        state: on ? 'Wearing' : owned ? (key || g === 'outfit' ? 'Owned' : '') : fmt(price) + ' pts',
        swatch: look ? [look.shirt, look.trousers].concat(look.hat != null ? [look.hat] : []) : o.rgb != null ? [o.rgb] : null,
      };
      if (picked) cur = line;
      return line;
    });
    return { id: g, name: GROUP_NAMES[g], lines };
  });
  const action = { label: 'Buy', enabled: false, show: false };
  let video = null;
  let message = t === 'outfits' ? 'Tap an outfit to wear it or try it on' : 'Tap to change. Your own hair and build are always free';
  if (cur) {
    const o = typeof offer === 'function' ? offer(cur.key) : null;
    const v = o && o.videos && o.videos.need > 0 ? o.videos : null;
    if (v) video = { have: Math.min(v.need | 0, v.have | 0), need: v.need | 0 };
    action.show = true;
    action.enabled = !cur.poor;
    action.label = cur.poor ? 'Need ' + fmt(cur.price - b) + ' more' : 'Buy ' + fmt(cur.price);
    const left = video ? video.need - video.have : 0;
    message = 'Trying on ' + cur.name + ': ' + fmt(cur.price) + ' points' + (video ? ', or ' + left + (left === 1 ? ' video' : ' videos') : '');
  }
  return { title: SHOPS.clothing.title, balance: b, balanceText: fmt(b) + ' pts', tab: t, tabs: TABS, groups, action, video, message };
}
