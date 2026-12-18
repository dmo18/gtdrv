// Integration check (v0.58, D's decision 2026-12-16): Sunchaser, Tidewinder
// and Night Heron are exclusive achievement rewards. No points purchase and no
// video unlock anywhere; Coral Motors shows them locked. Earning them is
// covered by the content tests (test/sbcontent.test.js, test/explore.test.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/core/wallet.js';
import { shopItems, carStatus, EARNED_CARS, CAR_IDS, ST_LOCKED, ST_OWNED } from '../src/core/shopstock.js';
import { createWallet } from '../src/systems/wallet.js';
import { createScore } from '../src/systems/score.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';

const EARNED = ['sunchaser', 'tidewinder', 'nightheron'];
const RICH = 1e9;

test('earned-only cars: the three are the showroom\'s earned cars and never on sale', () => {
  assert.deepEqual([...EARNED_CARS].sort(), [...EARNED].sort());
  for (const id of EARNED) assert.ok(!CAR_IDS.includes(id), id + ' is listed for sale');
  for (const it of shopItems('showroom')) if (EARNED.includes(it.id)) assert.equal(it.price, 0, it.key);
});

test('earned-only cars: no points purchase, no video unlock table entry', () => {
  for (const id of EARNED) {
    const key = W.carKey(id);
    const w = { ...W.defaultWallet(), grant: RICH };
    const r = W.buy(w, RICH, key);
    assert.notEqual(r, W.BUY_OK, key + ' was bought with points');
    assert.ok(!W.owns(w, key), key + ' owned after a buy attempt');
    if (W.VIDEO_UNLOCK) assert.ok(!(key in W.VIDEO_UNLOCK), key + ' has a video unlock');
    if (Array.isArray(W.PREMIUM)) assert.ok(!W.PREMIUM.includes(key), key + ' is in the points/video premium list');
  }
});

test('earned-only cars: Coral Motors shows them locked whatever the economy offers, owned once earned', () => {
  const w = { ...W.defaultWallet(), grant: RICH };
  for (const state of ['affordable', 'short', 'locked']) {
    const offer = () => ({ state, short: 1, lock: 'x' });
    for (const id of EARNED) assert.equal(carStatus(w, RICH, id, offer).status, ST_LOCKED, id + ' ' + state);
  }
  for (const id of EARNED) assert.equal(carStatus(w, RICH, id).status, ST_LOCKED, id);
  const earned = { ...W.defaultWallet(), owned: [W.carKey('sunchaser')] };
  assert.equal(carStatus(earned, 0, 'sunchaser').status, ST_OWNED);
});

test('earned-only cars: the game wallet refuses a points buy and a video unlock', () => {
  const game = { events: createEvents(), progress: defaultProgress(), hudState: { score: 0, pending: 0, combo: 1 }, hud: { toast() {} }, player: { x: 0, z: 0, y: 0, vehicle: null, mode: 'foot' }, vehicles: [] };
  game.score = createScore(game);
  createWallet(game, null);
  const gw = game.wallet;
  for (const id of EARNED) {
    const key = W.carKey(id);
    if (typeof gw.offer === 'function') {
      const o = gw.offer(key);
      assert.ok(o && (o.state === 'locked'), key + ' offer ' + JSON.stringify(o));
    }
    if (typeof gw.videoUnlock === 'function') {
      try { gw.videoUnlock(key); } catch { /* refusing by throwing is fine */ }
    }
    if (typeof gw.purchase === 'function') {
      try { gw.purchase(key); } catch { /* refusing by throwing is fine */ }
    }
    assert.equal(gw.owns(key), false, key + ' unlocked without earning it');
  }
});

test('earned-only cars: a working video provider and a rich wallet still cannot open them', async () => {
  const { createFakeAds } = await import('../src/core/rewarded.js');
  const game = { events: createEvents(), progress: defaultProgress(), hudState: { score: 0, pending: 0, combo: 1 }, hud: { toast() {} }, player: { x: 0, z: 0, y: 0, vehicle: null, mode: 'foot' }, vehicles: [] };
  game.ads = createFakeAds();
  game.progress.wallet.grant = RICH;
  game.score = createScore(game);
  createWallet(game, null);
  for (const id of EARNED) {
    const key = W.carKey(id);
    for (let i = 0; i < 10; i++) await game.wallet.videoUnlock(key);
    assert.equal(game.wallet.buy(key), 'unknown', key);
    assert.equal(W.grantOwned(game.progress.wallet, key), false, key + ' is not a wallet item');
    assert.equal(game.wallet.owns(key), false, key + ' unlocked without earning it');
  }
  assert.deepEqual(game.ads.shown, [], 'no video was even offered');
});
