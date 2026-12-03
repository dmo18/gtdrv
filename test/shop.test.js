// D2 walk-in places: what the shops sell and what buying does (core/shopstock.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SHOP_IDS, SHOPS, GREETING_MAX, ARMOR_SOLD, CAR_PAINTS, CAR_IDS, OUTFITS, shopItems, carDeal, outfitDeal, outfitLook, wornOutfit, panelView,
} from '../src/core/shopstock.js';
import { defaultWallet, sanitizeWallet, balance, owns, carKey, outfitKey, isFree, PRICES, START_POINTS, BUY_OK, BUY_OWNED, BUY_POOR } from '../src/core/wallet.js';
import { defaultProgress, sanitizeProgress } from '../src/core/save.js';
import { VEHICLE_SPECS } from '../src/entities/vehicle.js';
import { resolveLook } from '../src/render/personmesh.js';

test('shops: three shops, one short greeting each, invented names', () => {
  assert.deepEqual(SHOP_IDS, ['showroom', 'gear', 'clothing']);
  for (const id of SHOP_IDS) {
    const s = SHOPS[id];
    assert.ok(s.name && s.title && s.counter, id);
    assert.ok(s.greeting.length > 0 && s.greeting.length <= GREETING_MAX, id + ' greeting is ' + s.greeting.length + ' letters');
    assert.doesNotMatch(s.greeting + s.name + s.counter, /[\u2013\u2014]/);
  }
  assert.equal(ARMOR_SOLD, false); // the player on foot has no armor value to sell
});

test('shops: every stock item has a price and a name', () => {
  for (const id of SHOP_IDS) {
    const items = shopItems(id);
    assert.ok(items.length >= 6, id + ' sells ' + items.length);
    for (const it of items) {
      assert.ok(it.name, it.key);
      assert.ok(isFree(it.key) || (Number.isInteger(it.price) && it.price > 0 && it.price === PRICES[it.key]), it.key + ' has no price');
    }
    assert.equal(new Set(items.map((i) => i.key)).size, items.length);
  }
  assert.equal(shopItems('nowhere').length, 0);
  assert.equal(CAR_PAINTS.length, 12);
  assert.equal(CAR_IDS.length, 14);
  for (const id of CAR_IDS) assert.ok(VEHICLE_SPECS[id], id);
  for (let i = 1; i < CAR_IDS.length; i++) assert.ok(PRICES[carKey(CAR_IDS[i - 1])] <= PRICES[carKey(CAR_IDS[i])]);
});

test('showroom: the balance drops by exactly the price, once', () => {
  const w = defaultWallet();
  const price = PRICES['car-compact'];
  const r = carDeal(w, 0, 'compact', 3);
  assert.equal(r.result, BUY_OK);
  assert.equal(r.charged, price);
  assert.equal(r.deliver, true);
  assert.equal(r.color, CAR_PAINTS[3][1]);
  assert.equal(balance(w, 0), START_POINTS - price);
  assert.ok(owns(w, carKey('compact')));
  // again, in another paint: delivered for nothing
  const again = carDeal(w, 0, 'compact', 7);
  assert.equal(again.result, BUY_OWNED);
  assert.equal(again.charged, 0);
  assert.equal(again.deliver, true);
  assert.equal(again.color, CAR_PAINTS[7][1]);
  assert.equal(balance(w, 0), START_POINTS - price);
  // a paint out of range reads as the first one; a car not on sale is refused
  assert.equal(carDeal(w, 0, 'sedan', 99).color, CAR_PAINTS[0][1]);
  assert.equal(carDeal(w, 0, 'police', 0).deliver, false);
  assert.equal(carDeal(w, 0, '__proto__', 0).deliver, false);
});

test('showroom: not enough points buys nothing', () => {
  const w = { ...defaultWallet(), grant: 100 };
  const r = carDeal(w, 0, 'sports', 0);
  assert.equal(r.result, BUY_POOR);
  assert.equal(r.charged, 0);
  assert.equal(r.deliver, false);
  assert.equal(balance(w, 0), 100);
  assert.equal(owns(w, carKey('sports')), false);
});

test('clothing: buy once, wear, change back; the save keeps both', () => {
  const p = defaultProgress();
  const w = p.wallet;
  assert.equal(wornOutfit(w), 'street');
  const r = outfitDeal(w, 0, 'beach');
  assert.deepEqual([r.result, r.charged, r.worn], [BUY_OK, PRICES['outfit-beach'], true]);
  assert.equal(wornOutfit(w), 'beach');
  assert.deepEqual([outfitDeal(w, 0, 'beach').result, outfitDeal(w, 0, 'beach').charged], [BUY_OWNED, 0]);
  const back = sanitizeProgress(JSON.parse(JSON.stringify(p)));
  assert.equal(wornOutfit(back.wallet), 'beach');
  assert.ok(owns(back.wallet, outfitKey('beach')));
  assert.equal(balance(back.wallet, 0), START_POINTS - PRICES['outfit-beach']);
  // the free street clothes go back on without a charge
  assert.deepEqual([outfitDeal(w, 0, 'street').result, wornOutfit(w)], [BUY_OWNED, 'street']);
  // an outfit that is not owned is never worn after a load
  assert.equal(wornOutfit(sanitizeWallet({ grant: 5, spent: 0, owned: [], outfit: 'gala' })), 'street');
  assert.equal(wornOutfit(sanitizeWallet({ grant: 5, spent: 0, owned: ['outfit-gala'], outfit: 'gala' })), 'gala');
  assert.equal(outfitDeal(w, 0, 'nothing').worn, false);
  const poor = { ...defaultWallet(), grant: 10 };
  assert.deepEqual([outfitDeal(poor, 0, 'gala').result, wornOutfit(poor)], [BUY_POOR, 'street']);
});

test('clothing: every outfit is a look the people mesh can build, on the same body', () => {
  const base = resolveLook(outfitLook('street'));
  assert.equal(OUTFITS[0].id, 'street');
  for (const o of OUTFITS) {
    const l = resolveLook(outfitLook(o.id));
    assert.ok(['tee', 'tank', 'jacket', 'hoodie', 'long', 'dress'].includes(l.outfit), o.id);
    // skin, hair color and build stay the player's (the arms hang on the same bones)
    assert.deepEqual([l.skin, l.hair, l.build, l.height, l.girth], [base.skin, base.hair, base.build, base.height, base.girth]);
  }
  assert.deepEqual(outfitLook('unknown'), outfitLook('street'));
});

test('panel: Buy is off when the balance is short, on when it is not', () => {
  const w = defaultWallet();
  let v = panelView('showroom', w, 0, '', 0);
  assert.equal(v.lines.length, CAR_IDS.length);
  assert.equal(v.action.enabled, false);
  assert.equal(v.paints.length, 12);
  v = panelView('showroom', w, 0, 'compact', 2);
  assert.equal(v.action.enabled, true);
  assert.match(v.action.label, /^BUY 6,000$/);
  assert.match(v.message, /Taxi yellow/);
  const poor = { ...defaultWallet(), grant: 5000 };
  v = panelView('showroom', poor, 0, 'compact', 0);
  assert.equal(v.action.enabled, false);
  assert.match(v.message, /Not enough points/);
  assert.ok(v.lines.every((l) => l.poor));
  carDeal(w, 0, 'compact', 0);
  v = panelView('showroom', w, 0, 'compact', 0);
  assert.deepEqual([v.action.label, v.action.enabled], ['DELIVER', true]);
  assert.equal(v.lines.find((l) => l.id === 'compact').state, 'OWNED');
  // clothing: the worn outfit cannot be bought or worn again
  v = panelView('clothing', w, 0, 'street', 0);
  assert.equal(v.paints, null);
  assert.deepEqual([v.action.label, v.action.enabled], ['WEAR', false]);
  assert.equal(v.lines.find((l) => l.id === 'street').state, 'WEARING');
  v = panelView('clothing', w, 0, 'night', 0);
  assert.deepEqual([v.action.label, v.action.enabled], ['BUY ' + PRICES['outfit-night'].toLocaleString('en-US'), true]);
});
