// The player's own body (core/charlook.js) and the wardrobe screen's rules (core/wardrobe.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HAIR_STYLES, HAIR_COLORS, BUILDS, SKINS, BODY_DEFAULT, BODY_SKIN_READY, PAID_HAIR_KEYS, defaultBody, sanitizeBody, bodyLook, dressedLook, bodyKeyOf,
} from '../src/core/charlook.js';
import { OUTFITS, STORY_OUTFITS, PLAYER_BASE, outfitLook, outfitOf } from '../src/core/shopstock.js';
import { PRICES, VIDEO_KEYS, VIDEO_UNLOCK, GRANT_ONLY, POINTS_PER_MINUTE, defaultWallet, sanitizeWallet, balance, grantOwned, owns, outfitKey, BUY_OK, BUY_POOR } from '../src/core/wallet.js';
import { wardrobeView, pickLook, buyLook, wearLook, lookKey, wornLook, TABS } from '../src/core/wardrobe.js';
import { offerFor } from '../src/core/offers.js';
import { defaultAds, sanitizeAds } from '../src/core/rewarded.js';
import { sanitizeProgress, defaultProgress } from '../src/core/save.js';
import { resolveLook } from '../src/render/personmesh.js';

test('charlook: the starting body is exactly the look the game had before', () => {
  for (const o of OUTFITS.concat(STORY_OUTFITS)) {
    const before = resolveLook({ ...PLAYER_BASE, ...o.look });
    assert.deepEqual(resolveLook(outfitLook(o.id)), before, o.id);
    assert.deepEqual(resolveLook(outfitLook(o.id, defaultBody())), before, o.id);
  }
  assert.deepEqual(defaultBody(), BODY_DEFAULT);
});

test('charlook: every option reaches the look, and an outfit cap covers the haircut', () => {
  for (const s of HAIR_STYLES) assert.equal(bodyLook({ ...defaultBody(), style: s.id }).hairStyle, s.id);
  for (const c of HAIR_COLORS) assert.equal(bodyLook({ ...defaultBody(), hair: c.id }).hair, c.rgb);
  for (const b of BUILDS) {
    const L = resolveLook(outfitLook('street', { ...defaultBody(), build: b.id }));
    assert.equal(L.build, b.build);
    assert.equal(L.girth, b.girth);
    assert.equal(L.hero, true);
  }
  const capped = outfitLook('deco', { ...defaultBody(), style: 'afro', hair: 'blonde' });
  assert.equal(capped.hairStyle, 'cap');
  assert.equal(capped.hair, 0xd8b56a);
  // Shades pushed up need hair to rest on.
  assert.equal(outfitLook('street').shades, outfitOf('street').look.shades);
  assert.equal(outfitLook('street', { ...defaultBody(), style: 'bald' }).shades, null);
  assert.equal(dressedLook(null, { shirt: 1 }).hairStyle, 'quiff');
  assert.equal(new Set(HAIR_STYLES.map((s) => s.id)).size, HAIR_STYLES.length);
  assert.equal(new Set(HAIR_COLORS.map((s) => s.id)).size, HAIR_COLORS.length);
  assert.equal(SKINS.length, 8);
});

test('charlook: skin tone stays the baked one until the head can follow it', () => {
  const L = bodyLook({ ...defaultBody(), skin: 'tone8' });
  if (!BODY_SKIN_READY) assert.equal(L.skin, PLAYER_BASE.skin);
  else assert.equal(L.skin, SKINS[7].rgb);
});

test('charlook: hostile saved bodies read as safe ones; a dyed color needs its key', () => {
  for (const raw of [null, 7, 'x', [], { skin: 9, hair: {}, style: 'mohawk', build: '__proto__' }]) assert.deepEqual(sanitizeBody(raw), defaultBody());
  assert.deepEqual(sanitizeBody({ style: 'afro', hair: 'blonde', build: 'slim', skin: 'tone2', extra: 1 }), { skin: 'tone2', hair: 'blonde', style: 'afro', build: 'slim' });
  assert.equal(sanitizeBody({ hair: 'teal' }).hair, 'espresso');
  assert.equal(sanitizeBody({ hair: 'teal' }, ['hair-teal']).hair, 'teal');
  assert.equal(bodyKeyOf('hair', 'teal'), 'hair-teal');
  assert.equal(bodyKeyOf('hair', 'blonde'), '');
  assert.equal(bodyKeyOf('style', 'afro'), '');
  // The wallet carries it; a save from before has none and gets the starting body.
  assert.deepEqual(sanitizeWallet({ owned: [] }).body, defaultBody());
  assert.deepEqual(sanitizeWallet({ owned: ['hair-violet'], body: { hair: 'violet', style: 'long' } }).body, { skin: 'tone4', hair: 'violet', style: 'long', build: 'regular' });
  assert.equal(sanitizeWallet({ owned: [], body: { hair: 'violet' } }).body.hair, 'espresso');
  const p = defaultProgress();
  p.wallet.body.style = 'curly';
  assert.equal(sanitizeProgress(JSON.parse(JSON.stringify(p))).wallet.body.style, 'curly');
});

test('wardrobe: prices follow the rule and every sold look has an optional video path', () => {
  for (const o of OUTFITS) {
    if (o.id === 'street') continue;
    const k = outfitKey(o.id);
    assert.ok(PRICES[k] >= 5 * POINTS_PER_MINUTE && PRICES[k] <= 30 * POINTS_PER_MINUTE + 100, k);
    assert.ok(VIDEO_KEYS.includes(k), k + ' has no video path');
    assert.ok(VIDEO_UNLOCK[k] >= 1 && VIDEO_UNLOCK[k] <= 3, k);
  }
  for (const k of PAID_HAIR_KEYS) {
    assert.equal(PRICES[k], Math.round(5 * POINTS_PER_MINUTE / 100) * 100);
    assert.equal(VIDEO_UNLOCK[k], 1);
  }
  // Story outfits are never sold and never opened by a video.
  for (const k of GRANT_ONLY) assert.ok(!VIDEO_KEYS.includes(k) && !(k in PRICES), k);
  // Video progress on the new keys survives a save.
  assert.equal(sanitizeAds({ unlock: { 'outfit-flamingo': 1, 'outfit-bowling': 1 } }, VIDEO_KEYS).unlock['outfit-flamingo'], 1);
  assert.equal(sanitizeAds({ unlock: { 'outfit-bowling': 1 } }, VIDEO_KEYS).unlock['outfit-bowling'], undefined);
});

test('wardrobe: a free or owned look goes on at a tap; one to buy is tried on, then bought', () => {
  const w = defaultWallet();
  assert.equal(pickLook(w, 'style', 'afro'), 'worn');
  assert.equal(w.body.style, 'afro');
  assert.equal(pickLook(w, 'hair', 'blonde'), 'worn');
  assert.equal(pickLook(w, 'build', 'athletic'), 'worn');
  assert.equal(pickLook(w, 'hair', 'teal'), 'try');
  assert.equal(w.body.hair, 'blonde', 'a dyed color not owned is not worn');
  assert.equal(pickLook(w, 'outfit', 'aloha'), 'try');
  assert.equal(w.outfit, '');
  assert.equal(pickLook(w, 'outfit', 'bowling'), '', 'a story outfit not earned cannot be tried on');
  assert.equal(pickLook(w, 'outfit', 'nope'), '');
  assert.equal(pickLook(w, 'style', 'nope'), '');
  assert.equal(pickLook(w, 'grant', 'x'), '');
  assert.equal(lookKey('style', 'afro'), '');
  assert.equal(lookKey('outfit', 'nope'), null);
  // Not enough points: nothing changes.
  assert.equal(buyLook(w, 0, 'outfit', 'blacktie').result, BUY_POOR);
  assert.equal(w.outfit, '');
  assert.equal(wearLook(w, 'outfit', 'blacktie'), false);
  // Enough: charged once, worn, and a second buy charges nothing.
  const total = 20000, before = balance(w, total);
  const r = buyLook(w, total, 'outfit', 'aloha');
  assert.deepEqual(r, { result: BUY_OK, charged: PRICES['outfit-aloha'], worn: true });
  assert.equal(w.outfit, 'aloha');
  assert.equal(balance(w, total), before - PRICES['outfit-aloha']);
  buyLook(w, total, 'outfit', 'aloha');
  assert.equal(balance(w, total), before - PRICES['outfit-aloha']);
  const h = buyLook(w, total, 'hair', 'teal');
  assert.equal(h.result, BUY_OK);
  assert.equal(w.body.hair, 'teal');
  assert.equal(wornLook(w, 'hair'), 'teal');
  // The body choices are never charged.
  assert.equal(balance(w, total), before - PRICES['outfit-aloha'] - PRICES['hair-teal']);
  // The street clothes come back for free.
  assert.equal(pickLook(w, 'outfit', 'street'), 'worn');
  assert.equal(w.outfit, '');
});

test('wardrobe: the screen shows three tabs, prices, what is worn, and a video only where one can play', () => {
  const w = defaultWallet();
  const ads = defaultAds();
  const offer = (key) => offerFor(w, 0, key, { ads });
  let v = wardrobeView(w, 0, 'outfits', null, offer);
  assert.deepEqual(v.tabs, TABS);
  assert.equal(v.groups.length, 1);
  assert.deepEqual(v.groups[0].lines.map((l) => l.id), OUTFITS.map((o) => o.id), 'story outfits not earned are not on the rail');
  assert.equal(v.groups[0].lines[0].state, 'Wearing');
  assert.equal(v.action.show, false);
  assert.equal(v.video, null);
  // Trying on one the player cannot afford: the price, the gap, and the video path.
  v = wardrobeView(w, 0, 'outfits', { group: 'outfit', id: 'flamingo' }, offer);
  const line = v.groups[0].lines.find((l) => l.id === 'flamingo');
  assert.ok(line.picked && line.poor && !line.owned);
  assert.equal(v.action.show, true);
  assert.equal(v.action.enabled, false);
  assert.match(v.action.label, /^Need .* more$/);
  assert.deepEqual(v.video, { have: 0, need: VIDEO_UNLOCK['outfit-flamingo'] });
  assert.match(v.message, /Flamingo suit: 6,000 points, or 2 videos/);
  ads.unlock['outfit-flamingo'] = 1;
  assert.deepEqual(wardrobeView(w, 0, 'outfits', { group: 'outfit', id: 'flamingo' }, offer).video, { have: 1, need: 2 });
  // No provider (a browser, offline, the testing profile): no video, points still work.
  v = wardrobeView(w, 99999, 'outfits', { group: 'outfit', id: 'flamingo' }, null);
  assert.equal(v.video, null);
  assert.equal(v.action.enabled, true);
  assert.equal(v.action.label, 'Buy 6,000');
  // A story outfit won hangs on the rail.
  grantOwned(w, 'outfit-bowling');
  assert.ok(wardrobeView(w, 0, 'outfits').groups[0].lines.some((l) => l.id === 'bowling' && l.owned));
  // Hair: haircuts all free, dyed colors priced. Body: builds (skin tone when the head follows).
  v = wardrobeView(w, 0, 'hair');
  assert.deepEqual(v.groups.map((g) => g.id), ['style', 'hair']);
  assert.ok(v.groups[0].lines.every((l) => l.owned && l.price === 0));
  assert.deepEqual(v.groups[1].lines.filter((l) => !l.owned).map((l) => l.key), PAID_HAIR_KEYS);
  assert.ok(v.groups[1].lines.every((l) => l.swatch.length === 1));
  v = wardrobeView(w, 0, 'body');
  assert.deepEqual(v.groups.map((g) => g.id), BODY_SKIN_READY ? ['build', 'skin'] : ['build']);
  assert.equal(wardrobeView(w, 0, 'nope').tab, 'outfits');
  assert.ok(owns(w, 'outfit-street'));
});
