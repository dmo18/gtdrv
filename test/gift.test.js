// The seven day gift (core/gift.js, systems/gift.js; D 2026-12-30).
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultGift, sanitizeGift, giftReady, giftStep, giftTaken, takeGift, giftDouble, GIFT_POINTS, GIFT_KEY } from '../src/core/gift.js';
import { createGift } from '../src/systems/gift.js';
import { defaultWallet, balance, owns, PRICES, VIDEO_KEYS, GRANT_ONLY } from '../src/core/wallet.js';
import { defaultAds, AD_REWARDED, AD_CANCELED, LIMITS } from '../src/core/rewarded.js';
import { defaultProgress, sanitizeProgress } from '../src/core/save.js';
import { promoKeyAllowed } from '../src/core/promo.js';

test('the ladder climbs one step per day played and a missed day only pauses it', () => {
  const g = defaultGift();
  assert.equal(giftReady(g, 20270101), true);
  assert.deepEqual(takeGift(g, 20270101), { place: 1, points: GIFT_POINTS[0], exclusive: false });
  assert.equal(takeGift(g, 20270101), null, 'one a day');
  assert.equal(takeGift(g, 20261231), null, 'a clock set back gives nothing');
  // nine days away: the next gift is still day 2, not day 1
  assert.equal(takeGift(g, 20270110).place, 2);
  let day = 20270111;
  for (let p = 3; p <= 6; p++) assert.equal(takeGift(g, day++).place, p);
  assert.deepEqual(takeGift(g, day++), { place: 7, points: GIFT_POINTS[6], exclusive: true });
  assert.equal(giftTaken(g), 7);
  assert.equal(giftStep(g), 1, 'after day seven the ladder goes around again');
  assert.equal(takeGift(g, day).place, 1);
  for (let i = 1; i < GIFT_POINTS.length; i++) assert.ok(GIFT_POINTS[i] > GIFT_POINTS[i - 1], 'each day is worth more');
});

test('hostile saved gifts read as none taken', () => {
  for (const raw of [null, 5, [], { day: 'x', step: 4 }, { day: 20270101, step: -3 }, { step: 5, doubled: true }]) {
    const g = sanitizeGift(raw);
    assert.ok(g.step >= 0 && Number.isInteger(g.step));
    if (!g.day) assert.deepEqual(g, defaultGift());
  }
  assert.deepEqual(sanitizeGift({ day: 20270101, step: 3, doubled: true }), { day: 20270101, step: 3, doubled: true });
  const p = defaultProgress();
  p.gift = { day: 20270102, step: 9, doubled: false };
  assert.deepEqual(sanitizeProgress(JSON.parse(JSON.stringify(p))).gift, p.gift);
});

test('the exclusive is never sold, never a video unlock and never a promo reward', () => {
  assert.ok(GRANT_ONLY.includes(GIFT_KEY));
  assert.ok(!(GIFT_KEY in PRICES) && !VIDEO_KEYS.includes(GIFT_KEY));
  assert.equal(promoKeyAllowed(GIFT_KEY), false);
  assert.equal(LIMITS['daily-gift'].perDay, 1);
});

function world(provider) {
  let day = 20270301;
  const game = {
    progress: { wallet: defaultWallet(), ads: defaultAds(), score: { total: 0 } },
    ads: provider, adDay: () => day, testMode: false,
    events: { emit() {} },
  };
  game.progress.wallet.grant = 0;
  return { game, gift: createGift(game), next: () => { day += 1; }, bal: () => balance(game.progress.wallet, 0) };
}
const ads = (result) => ({ id: 'fake', available: () => true, show: () => Promise.resolve(result) });

test('a gift pays spendable points once a day; day seven hands over the shirt once', () => {
  const w = world(ads('rewarded'));
  assert.equal(w.gift.ready, true);
  assert.deepEqual(w.gift.claim(), { place: 1, points: 300, exclusive: false });
  assert.equal(w.bal(), 300);
  assert.equal(w.game.progress.score.total, 0, 'never lifetime score');
  assert.equal(w.gift.claim(), null);
  for (let i = 2; i <= 6; i++) { w.next(); w.gift.claim(); }
  w.next();
  assert.deepEqual(w.gift.claim(), { place: 7, points: 1500, exclusive: true });
  assert.ok(owns(w.game.progress.wallet, GIFT_KEY));
  for (let i = 1; i <= 7; i++) { w.next(); assert.equal(w.gift.claim().exclusive, false); }
});

test('one video doubles the day\'s gift, only from the earned callback, only once', async () => {
  const w = world(ads('rewarded'));
  assert.equal(w.gift.doubleOffer(), 0, 'nothing to double before the gift is taken');
  w.gift.claim();
  assert.equal(w.gift.doubleOffer(), 300);
  assert.equal(await w.gift.double(), AD_REWARDED);
  assert.equal(w.bal(), 600);
  assert.equal(w.gift.doubleOffer(), 0);
  assert.notEqual(await w.gift.double(), AD_REWARDED);
  assert.equal(w.bal(), 600);
  w.next();
  w.gift.claim();
  assert.equal(giftDouble(w.game.progress.gift, 20270302), 400);
  assert.equal(await w.gift.double(), AD_REWARDED);
  assert.equal(w.bal(), 1400);

  const c = world(ads('canceled'));
  c.gift.claim();
  assert.equal(await c.gift.double(), AD_CANCELED);
  assert.equal(c.bal(), 300, 'a video closed early gives nothing');
  assert.equal(c.gift.doubleOffer(), 300, 'and may be tried again');
  
});

test('the testing profile and a game without videos get no doubling; the testing profile gets no gift', () => {
  const t = world(ads('rewarded'));
  t.game.testMode = true;
  assert.equal(t.gift.ready, false);
  assert.equal(t.gift.claim(), null);
  const n = world(null);
  n.gift.claim();
  assert.equal(n.bal(), 300, 'the gift itself needs no video provider');
  assert.equal(n.gift.doubleOffer(), 0);
});
