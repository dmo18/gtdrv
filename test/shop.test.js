// D2 walk-in places: what the shops sell and what buying does (core/shopstock.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EARNED_CARS, SHOWROOM_IDS, earnedGoal, CAR_FINISHES, carColor, carStatus, ST_OWNED, ST_AFFORD, ST_SHORT, ST_LOCKED, topMph,
  SHOP_IDS, SHOPS, GREETING_MAX, ARMOR_SOLD, CAR_PAINTS, CAR_IDS, OUTFITS, shopItems, carDeal, outfitDeal, outfitLook, wornOutfit, panelView,
} from '../src/core/shopstock.js';
import { defaultWallet, sanitizeWallet, balance, owns, carKey, outfitKey, isFree, PRICES, BUY_OK, BUY_OWNED, BUY_POOR } from '../src/core/wallet.js';
import { defaultProgress, sanitizeProgress } from '../src/core/save.js';
import { VEHICLE_SPECS } from '../src/entities/vehicle.js';
import { resolveLook } from '../src/render/personmesh.js';
const FUND = 1000000; // points a player has earned (a new wallet holds none since the launch plan)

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
      if (EARNED_CARS.includes(it.id) && it.key.startsWith('car-')) { assert.equal(it.price, 0, it.key); continue; } // shown, never sold
      assert.ok(isFree(it.key) || (Number.isInteger(it.price) && it.price > 0 && it.price === PRICES[it.key]), it.key + ' has no price');
    }
    assert.equal(new Set(items.map((i) => i.key)).size, items.length);
  }
  assert.equal(shopItems('nowhere').length, 0);
  assert.equal(CAR_PAINTS.length, 12);
  assert.equal(CAR_IDS.length, 26); // 16 stock cars and 10 V5 cars (Vesper GT, Outlaw 728 and Harbor Patrol on sale, D 2026-12-25)
  for (const id of CAR_IDS) assert.ok(VEHICLE_SPECS[id], id);
  for (let i = 1; i < CAR_IDS.length; i++) assert.ok(PRICES[carKey(CAR_IDS[i - 1])] <= PRICES[carKey(CAR_IDS[i])]);
});

test('showroom: the balance drops by exactly the price, once', () => {
  const w = { ...defaultWallet(), grant: FUND };
  const price = PRICES['car-compact'];
  const r = carDeal(w, 0, 'compact', 3);
  assert.equal(r.result, BUY_OK);
  assert.equal(r.charged, price);
  assert.equal(r.deliver, true);
  assert.equal(r.color, CAR_PAINTS[3][1]);
  assert.equal(balance(w, 0), FUND - price);
  assert.ok(owns(w, carKey('compact')));
  // again, in another paint: delivered for nothing
  const again = carDeal(w, 0, 'compact', 7);
  assert.equal(again.result, BUY_OWNED);
  assert.equal(again.charged, 0);
  assert.equal(again.deliver, true);
  assert.equal(again.color, CAR_PAINTS[7][1]);
  assert.equal(balance(w, 0), FUND - price);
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
  w.grant = FUND;
  assert.equal(wornOutfit(w), 'street');
  const r = outfitDeal(w, 0, 'beach');
  assert.deepEqual([r.result, r.charged, r.worn], [BUY_OK, PRICES['outfit-beach'], true]);
  assert.equal(wornOutfit(w), 'beach');
  assert.deepEqual([outfitDeal(w, 0, 'beach').result, outfitDeal(w, 0, 'beach').charged], [BUY_OWNED, 0]);
  const back = sanitizeProgress(JSON.parse(JSON.stringify(p)));
  assert.equal(wornOutfit(back.wallet), 'beach');
  assert.ok(owns(back.wallet, outfitKey('beach')));
  assert.equal(balance(back.wallet, 0), FUND - PRICES['outfit-beach']);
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
  const w = { ...defaultWallet(), grant: FUND };
  let v = panelView('showroom', w, 0, '', 0);
  assert.equal(v.lines.length, SHOWROOM_IDS.length);
  assert.equal(v.action.enabled, false);
  assert.equal(v.paints.length, 12);
  v = panelView('showroom', w, 0, 'compact', 2);
  assert.equal(v.action.enabled, true);
  assert.match(v.action.label, /^Buy 5,000$/);
  assert.match(v.message, /Taxi yellow/);
  const poor = { ...defaultWallet(), grant: 2000 };
  v = panelView('showroom', poor, 0, 'compact', 0);
  assert.equal(v.action.enabled, false);
  assert.ok(v.message.startsWith((PRICES['car-compact'] - poor.grant).toLocaleString('en-US') + ' more points for the '), v.message);
  // Every car is out of reach (short or locked) except the three starter cars, owned from the start (launch plan 2).
  assert.ok(v.lines.every((l) => l.poor || l.status === ST_LOCKED || isFree(carKey(l.id))));
  // Earned cars stay earned-only here, even with the economy's offer (their unlock is the premium screen's).
  const sell = () => ({ state: 'short', short: 1 });
  for (const id of EARNED_CARS) assert.equal(carStatus(poor, 0, id, sell).status, ST_LOCKED, id);
  for (const id of ['sedan', 'suv', 'pickup']) assert.equal(v.lines.find((l) => l.id === id).state, 'OWNED', id);
  carDeal(w, 0, 'compact', 0);
  v = panelView('showroom', w, 0, 'compact', 0);
  assert.deepEqual([v.action.label, v.action.enabled], ['Bring to the door', true]);
  assert.equal(v.lines.find((l) => l.id === 'compact').state, 'OWNED');
  // clothing: the worn outfit cannot be bought or worn again
  v = panelView('clothing', w, 0, 'street', 0);
  assert.equal(v.paints, null);
  assert.deepEqual([v.action.label, v.action.enabled], ['Wear', false]);
  assert.equal(v.lines.find((l) => l.id === 'street').state, 'WEARING');
  v = panelView('clothing', w, 0, 'night', 0);
  assert.deepEqual([v.action.label, v.action.enabled], ['Buy ' + PRICES['outfit-night'].toLocaleString('en-US'), true]);
});

// The burn-in (2 game hours, story on): "TypeError: Cannot read properties of
// undefined (reading 'el')" in the shop panel's show, three times, and the
// shop did not open again. The panel kept the buttons of the first visit for
// a shop's title, and a story outfit won since hangs on the rail as a new line.
test('shop panel: an outfit won since the last visit gets its button (it threw, and the shop never opened again)', async () => {
  const { createShopPanel, storeKey } = await import('../src/ui/shop.js');
  const { grantOwned } = await import('../src/core/wallet.js');
  const { STORY_OUTFITS } = await import('../src/core/shopstock.js');
  const node = (tag) => {
    const classes = new Set();
    const e = {
      tag, children: [], dataset: {}, style: {}, attrs: {}, _text: '', disabled: false,
      get className() { return [...classes].join(' '); },
      set className(v) { classes.clear(); for (const c of String(v).split(/\s+/)) if (c) classes.add(c); },
      classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), contains: (c) => classes.has(c) },
      get textContent() { return e._text; },
      set textContent(v) { e._text = String(v); if (v === '') e.children.length = 0; },
      appendChild(c) { e.children.push(c); c.parentNode = e; return c; },
      setAttribute(k, v) { e.attrs[k] = String(v); },
      getAttribute: (k) => e.attrs[k],
      addEventListener() {},
      querySelector: () => null,
    };
    return e;
  };
  const had = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const doc = { createElement: node, createTextNode: (t) => ({ nodeType: 3, textContent: String(t), children: [], dataset: {} }), head: node('head'), documentElement: node('html'), getElementById: () => null, querySelector: () => null };
  Object.defineProperty(globalThis, 'document', { value: doc, configurable: true, writable: true });
  try {
    const root = node('div');
    const panel = createShopPanel(root, { onPick() {}, onPaint() {}, onAction() {}, onClose() {}, onTune() {} });
    assert.ok(panel, 'the panel is made');
    const items = () => {
      const out = [];
      const walk = (e) => { if (e.dataset && e.dataset.item) out.push(e.dataset.item); for (const c of e.children) walk(c); };
      walk(root);
      return out;
    };
    const w = defaultWallet();
    const v1 = panelView('clothing', w, 0, '', 0);
    panel.show(v1, null, null);
    assert.deepEqual(items(), v1.lines.map((l) => l.id));
    assert.ok(grantOwned(w, outfitKey(STORY_OUTFITS[0].id)), 'a story outfit is won');
    const v2 = panelView('clothing', w, 0, '', 0);
    assert.equal(v2.title, v1.title);
    assert.equal(v2.lines.length, v1.lines.length + 1);
    assert.notEqual(storeKey(v2), storeKey(v1));
    assert.doesNotThrow(() => panel.show(v2, null, null));
    assert.deepEqual(items(), v2.lines.map((l) => l.id), 'the rail has the new outfit');
    assert.ok(panel.isOpen());
    // The same list again: the buttons stay (no rebuild on every refresh).
    const before = items().length;
    panel.show(panelView('clothing', w, 0, STORY_OUTFITS[0].id, 0), null, null);
    assert.equal(items().length, before);
    assert.equal(storeKey(panelView('clothing', w, 0, 'street', 0)), storeKey(v2), 'a pick does not change the key');
  } finally {
    if (had) Object.defineProperty(globalThis, 'document', had); else delete globalThis.document;
  }
});

test('showroom: every car has one status, from the wallet or from the economy offer', () => {
  const w = { ...defaultWallet(), grant: PRICES['car-compact'] };
  carDeal(w, 0, 'compact', 0); // owned now, balance 0
  assert.equal(carStatus(w, 0, 'compact').status, ST_OWNED);
  // The sedan is a starter car, owned from the start (launch plan 2); a bought car shows short and affordable.
  assert.equal(carStatus(w, 0, 'sedan').status, ST_OWNED);
  assert.deepEqual(carStatus(w, 0, 'muscle'), { status: ST_SHORT, short: PRICES['car-muscle'], lock: '' });
  assert.equal(carStatus(w, PRICES['car-muscle'], 'muscle').status, ST_AFFORD);
  for (const id of EARNED_CARS) {
    const s = carStatus(w, 0, id);
    assert.equal(s.status, ST_LOCKED, id);
    assert.ok(s.lock.length > 0 && s.lock.length <= 40, id);
  }
  // The economy's offer wins when the game has one (core/offers.js contract).
  const offer = (key) => (key === 'car-sedan' ? { state: 'free' } : key === 'car-sports' ? { state: 'locked', lock: 'Finish 3 adventures' } : { state: 'short', short: 250.4 });
  assert.equal(carStatus(w, 0, 'sedan', offer).status, ST_OWNED);
  assert.deepEqual(carStatus(w, 0, 'sports', offer), { status: ST_LOCKED, short: 0, lock: 'Finish 3 adventures' });
  assert.deepEqual(carStatus(w, 0, 'van', offer), { status: ST_SHORT, short: 251, lock: '' });
  const v = panelView('showroom', w, 0, 'sports', 0, 0, offer);
  assert.deepEqual([v.action.label, v.action.enabled, v.card.priceText], ['Locked', false, 'Reward']);
  assert.match(v.message, /Finish 3 adventures/);
  // the V5 cars are on sale, every showroom car has a top speed
  for (const id of ['pocket-coupe', 'baywood-grand', 'tradewind', 'causeway-xl', 'ember-428', 'voltline-gt', 'keyrunner']) assert.ok(CAR_IDS.includes(id), id);
  for (const id of SHOWROOM_IDS) assert.ok(topMph(id) >= 50 && topMph(id) <= 200, id + ' ' + topMph(id));
});

test('showroom: an earned car is never sold, and once owned it is delivered free', () => {
  const w = { ...defaultWallet(), grant: 10000000 };
  const r = carDeal(w, 0, 'sunchaser', 0);
  assert.deepEqual([r.deliver, r.charged], [false, 0]);
  w.owned.push(carKey('sunchaser'));
  const d = carDeal(w, 0, 'sunchaser', 3);
  assert.deepEqual([d.result, d.deliver, d.charged], [BUY_OWNED, true, 0]);
  assert.equal(panelView('showroom', w, 0, 'sunchaser', 0).action.label, 'Bring to the door');
});

test('showroom: the finish picked is the finish delivered, and only free finishes are offered', () => {
  assert.deepEqual(CAR_FINISHES.map((f) => f[0]), ['Gloss', 'Metallic', 'Matte', 'Satin']);
  const w = { ...defaultWallet(), grant: 10000000 };
  const r = carDeal(w, 0, 'compact', 5, 2);
  assert.equal(r.color, carColor(5, 2));
  assert.equal(r.color % 0x1000000, CAR_PAINTS[5][1]);
  assert.equal(Math.floor(r.color / 0x1000000) % 16, 2);
  assert.equal(carColor(5, 0), CAR_PAINTS[5][1]); // gloss is the plain color, as before
  assert.equal(carColor(99, 99), CAR_PAINTS[0][1]);
  assert.match(panelView('showroom', w, 0, 'compact', 5, 2).message, /Teal matte/);
});

test('earned cars (owner decision 2026-12-16): never for points or videos, shown with their goal and progress', () => {
  const rich = { ...defaultWallet(), grant: 1e9 };
  // The economy may still price them somewhere: the showroom never sells them, whatever the offer says.
  const sellingOffer = () => ({ state: 'affordable', short: 0, videos: { need: 8, have: 7 } });
  for (const id of EARNED_CARS) {
    assert.ok(!CAR_IDS.includes(id), id);
    assert.equal(carStatus(rich, 0, id, sellingOffer).status, ST_LOCKED, id);
    const r = carDeal(rich, 0, id, 0);
    assert.deepEqual([r.deliver, r.charged], [false, 0], id);
    const v = panelView('showroom', rich, 0, id, 0, 0, sellingOffer);
    assert.deepEqual([v.action.label, v.action.enabled, v.card.videos], ['Locked', false, null], id);
    assert.ok(v.card.earn && v.card.earn.adventure, id);
    assert.notEqual(v.card.showColor, -1, id);
  }
  // Progress from the explore state: one of three marks of Pastel Trail.
  const ex = { adventures: { seen: ['a-sb-sunchaser'], done: [], step: { 'a-sb-sunchaser': 1 }, tracked: null } };
  const g = earnedGoal('sunchaser', ex);
  assert.deepEqual([g.adventure, g.have, g.need, g.text], ['Pastel Trail', 1, 3, '1 of 3 marks']);
  assert.match(g.hint, /mint green/);
  assert.equal(earnedGoal('sunchaser', null).text, 'Not started yet');
  assert.equal(earnedGoal('compact', ex), null);
  const tile = panelView('showroom', rich, 0, '', 0, 0, null, ex).lines.find((l) => l.id === 'sunchaser');
  assert.equal(tile.badge, 'Locked 1/3');
  // The economy's own field (core/offers.js `earn`) wins when present.
  const offer = (key) => (key === 'car-sunchaser' ? { state: 'locked', lock: 'Finish Pastel Trail in South Beach', earn: { id: 'a-sb-sunchaser', name: 'Pastel Trail', done: 2, total: 3, earned: false, text: 'Pastel Trail: 2 of 3 steps' } } : { state: 'short', short: 10 });
  const v = panelView('showroom', rich, 0, 'sunchaser', 0, 0, offer, ex);
  assert.deepEqual([v.card.earn.have, v.card.earn.need, v.card.earn.text, v.card.lock], [2, 3, '2 of 3 steps', 'Finish Pastel Trail in South Beach']);
  // Owned (adventure done or story grant): delivered free, shown in the picked paint.
  const owner = (key) => (key === 'car-sunchaser' ? { state: 'owned', earn: null } : { state: 'short', short: 10 });
  const w2 = { ...defaultWallet(), owned: ['car-sunchaser'] };
  const o = panelView('showroom', w2, 0, 'sunchaser', 0, 0, owner);
  assert.deepEqual([o.action.label, o.card.earn, o.card.showColor], ['Bring to the door', null, -1]);
});

test('showroom: optional videos show for a car on sale that the economy opens with videos', () => {
  const w = { ...defaultWallet(), grant: 0 };
  const offer = (key) => (key === 'car-keyrunner' ? { state: 'short', short: 30000, videos: { need: 8, have: 3 } } : { state: 'short', short: 10, videos: null });
  assert.deepEqual(panelView('showroom', w, 0, 'keyrunner', 0, 0, offer).card.videos, { need: 8, have: 3 });
  assert.equal(panelView('showroom', w, 0, 'compact', 0, 0, offer).card.videos, null);
});
