// The 0.58 economy (docs/ECONOMY.md): measured prices, shop offers, video
// limits and one-time claims, ammo reserves, buyable looks, the v0.57 save
// migration and the testing profile. Fake ad providers only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createFakeAds, createNoAds, createRewardLedger, watchForReward, fromCallbackBridge, resetLedger, defaultAds, sanitizeAds, stepAds, adStatus,
  AD_REWARDED, AD_CANCELED, AD_FAILED, AD_OFF, AD_BUSY, AD_LIMIT, AD_CLAIMED, LIMITS,
} from '../src/core/rewarded.js';
import { offerFor, OWNED, FREE_ITEM, AFFORDABLE, SHORT, LOCKED } from '../src/core/offers.js';
import {
  PRICES, MEASURED, POINTS_PER_MINUTE, VIDEO_UNLOCK, VIDEO_KEYS, UNLISTED, ownable, defaultWallet, balance, owns, buy, BUY_POOR, BUY_OK,
} from '../src/core/wallet.js';
import { CAR_IDS } from '../src/core/shopstock.js';
import { REWARD_CAR_KEYS, rewardProgress } from '../src/core/rewardcars.js';
import { defaultExplore } from '../src/core/explore.js';
import { ADVENTURE_DEFS, REWARD_CARS } from '../src/world/adventures.js';
import { refillPrice, FULL_RANGE_M } from '../src/core/fuel.js';
import { defaultAmmo, sanitizeAmmo, stepAmmo, refillCost, AMMO_MAX, AMMO_START, PISTOL_FLOOR, FLOOR_EVERY } from '../src/core/ammo.js';
import { createArms, tryUse, stepArms, startReload, reloadRefusal, USE_OK, USE_NO, OUT_OF_AMMO, WEAPONS } from '../src/core/weapons.js';
import { unlocked, lookKey, lookOfKey } from '../src/core/custom.js';
import { defaultProgress, sanitizeProgress, saveProgress, loadProgress, SAVE_KEY } from '../src/core/save.js';
import { applyTestPrivileges, profileStorage } from '../src/core/testmode.js';
import { createEvents } from '../src/core/events.js';
import { createScore } from '../src/systems/score.js';
import { createWallet } from '../src/systems/wallet.js';
import { createFuel } from '../src/systems/fuel.js';
import { createAmmo } from '../src/systems/ammo.js';

const DT = 1 / 60;
const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), keys: () => [...m.keys()] };
};
function fakeGame(opts = {}) {
  const game = {
    events: createEvents(),
    progress: (() => { const p = defaultProgress(); p.wallet.grant = 0; return p; })(), // the rig tests earned points: no welcome balance
    hudState: { score: 0, pending: 0, combo: 1 },
    hud: { toasts: [], toast(t) { this.toasts.push(t); } },
    player: { x: 0, z: 0, y: 0, vehicle: null, mode: 'foot', wanted: 0, walker: { arms: createArms('pistol') } },
    vehicles: [],
    testMode: !!opts.testMode,
    ads: opts.ads,
    adDay: () => opts.day || 20261216,
  };
  game.score = createScore(game);
  createWallet(game, null);
  createFuel(game);
  createAmmo(game);
  return game;
}

test('economy: prices follow the measured rates; casual play affords fuel without videos', () => {
  // The price rate is what 9 in 10 typical sessions earn at least, rounded down to 50.
  assert.equal(POINTS_PER_MINUTE, Math.floor(MEASURED.typicalP10 / 50) * 50);
  assert.ok(MEASURED.casual > 0 && MEASURED.casual < MEASURED.typical);
  // A full refill is at most 30% of what a lane-cruising casual player earns on that tank.
  const tankMin = FULL_RANGE_M / MEASURED.cruiseMetersPerMin;
  const full = refillPrice({ level: 0, canT: 0 });
  assert.ok(full <= 0.3 * MEASURED.casual * tankMin, `full refill ${full} vs casual tank earnings ${Math.round(MEASURED.casual * tankMin)}`);
  // A tank lasts within the approved pilot window at the measured hard-driving pace, a bit longer cruising.
  assert.ok(FULL_RANGE_M / MEASURED.spiritedMetersPerMin >= 15 && tankMin <= 23);
  // Video unlocks: advanced cars and looks, each also sold for points.
  // A video stands for 3,000 points up to 15,000 and for 5,000 above (D 2026-12-30, the long middle): the dearest car is 27.
  for (const k of VIDEO_KEYS) assert.ok(PRICES[k] > 0 && VIDEO_UNLOCK[k] >= 1 && VIDEO_UNLOCK[k] <= 27, k);
  assert.equal(VIDEO_UNLOCK['car-sports'], 27);
  assert.equal(VIDEO_UNLOCK['outfit-beach'], 1);
  for (const k of VIDEO_KEYS) for (const j of VIDEO_KEYS) if (PRICES[k] < PRICES[j]) assert.ok(VIDEO_UNLOCK[k] <= VIDEO_UNLOCK[j], k + ' ' + j);
  // The three achievement cars: no price, no video, not ownable through the wallet (owner decision).
  for (const k of REWARD_CAR_KEYS) assert.ok(!(k in PRICES) && !(k in VIDEO_UNLOCK) && !ownable(k), k);
  // Unlisted cars stay out of the showroom list until the showroom and the owner add them.
  for (const k of UNLISTED) assert.ok(!CAR_IDS.includes(k.slice(4)), k);
});

test('offers: owned, free, affordable, short and locked', () => {
  const w = { ...defaultWallet(), grant: 0 }; // these numbers are of earned points only: no welcome balance
  const o = offerFor(w, 0, 'car-sedan');
  assert.equal(o.state, FREE_ITEM);
  assert.equal(offerFor(w, 0, 'car-sports').state, SHORT);
  assert.equal(offerFor(w, 0, 'car-sports').short, PRICES['car-sports']);
  assert.equal(offerFor(w, PRICES['car-sports'], 'car-sports').state, AFFORDABLE);
  assert.equal(offerFor(w, 0, 'outfit-gold').state, LOCKED);
  assert.equal(offerFor(w, 0, 'outfit-gold').lock, 'A story reward');
  assert.equal(offerFor(w, 0, 'car-nope').state, LOCKED);
  const reuse = offerFor(w, 0, 'car-voltline-gt', { ads: { unlock: { 'car-voltline-gt': 3 } } });
  assert.deepEqual(reuse.videos, { need: VIDEO_UNLOCK['car-voltline-gt'], have: 3 });
  assert.equal(reuse.earn, null);
  assert.equal(offerFor(w, 0, 'car-compact', null, reuse), reuse, 'out is reused');
  assert.equal(reuse.videos, null);
  w.owned.push('car-compact');
  assert.equal(offerFor(w, 0, 'car-compact').state, OWNED);
  assert.equal(offerFor(w, 0, 'look-finish-5', { open: (k) => k === 'look-finish-5' }).state, OWNED, 'medals already open it');
});

test('rewarded: daily limits, cooldowns, one-time claims, a new day without punishment', async () => {
  const ads = defaultAds();
  const ledger = createRewardLedger();
  const fake = createFakeAds();
  let n = 0;
  const grant = () => n++;
  const day = 20261216;
  const L = LIMITS['double-reward'];
  for (let i = 0; i < L.perDay; i++) assert.equal(await watchForReward(ledger, fake, 'double-reward', grant, false, { ads, day, claim: 'job:' + i }), AD_REWARDED);
  assert.equal(await watchForReward(ledger, fake, 'double-reward', grant, false, { ads, day, claim: 'job:x' }), AD_LIMIT);
  assert.equal(n, L.perDay);
  assert.equal(fake.shown.length, L.perDay, 'nothing shown over the limit');
  // the next day starts at zero; a claimed reward stays claimed
  assert.equal(await watchForReward(ledger, fake, 'double-reward', grant, false, { ads, day: day + 1, claim: 'job:0' }), AD_CLAIMED);
  assert.equal(await watchForReward(ledger, fake, 'double-reward', grant, false, { ads, day: day + 1, claim: 'job:new' }), AD_REWARDED);
  // cooldown: simulated time only
  assert.equal(await watchForReward(ledger, fake, 'fuel-refill', grant, false, { ads, day }), AD_REWARDED);
  assert.equal(await watchForReward(ledger, fake, 'fuel-refill', grant, false, { ads, day }), AD_LIMIT);
  assert.equal(adStatus(ads, 'fuel-refill', day).waitS, LIMITS['fuel-refill'].cooldown);
  for (let i = 0; i < LIMITS['fuel-refill'].cooldown * 60; i++) stepAds(ads, DT);
  assert.equal(await watchForReward(ledger, fake, 'fuel-refill', grant, false, { ads, day }), AD_REWARDED);
  // a cancel or failure counts nothing and starts no cooldown
  const before = JSON.stringify(ads);
  assert.equal(await watchForReward(ledger, createFakeAds([AD_CANCELED]), 'unlock', grant, false, { ads, day }), AD_CANCELED);
  assert.equal(await watchForReward(ledger, createFakeAds([AD_FAILED]), 'unlock', grant, false, { ads, day }), AD_FAILED);
  assert.equal(JSON.stringify(ads), before);
  // the saved record survives hostile edits
  const back = sanitizeAds(JSON.parse(JSON.stringify(ads)));
  assert.deepEqual(back, ads);
  for (const junk of [null, 4, [], { used: { 'fuel-refill': -9 }, claimed: [5, 'a'.repeat(99)] }]) {
    const a = sanitizeAds(junk);
    assert.equal(a.used['fuel-refill'], 0);
    assert.deepEqual(a.claimed, []);
  }
});

test('rewarded: a duplicate bridge callback grants once; an unanswered video can be dropped', async () => {
  let cb = null;
  const bridge = { available: () => true, show: (p, done) => { cb = done; } };
  const prov = fromCallbackBridge(bridge);
  const ledger = createRewardLedger();
  let n = 0;
  const pend = watchForReward(ledger, prov, 'fuel-refill', () => n++);
  assert.equal(await watchForReward(ledger, prov, 'fuel-refill', () => n++), AD_BUSY, 'one video at a time');
  cb(AD_REWARDED);
  cb(AD_REWARDED);
  cb(AD_CANCELED);
  assert.equal(await pend, AD_REWARDED);
  assert.equal(n, 1);
  // a video that never answers: reset, then a late answer grants nothing
  const late = watchForReward(ledger, prov, 'fuel-refill', () => n++);
  resetLedger(ledger);
  cb(AD_REWARDED);
  assert.equal(await late, AD_FAILED);
  assert.equal(n, 1);
  // unavailable or throwing bridges
  assert.equal(await watchForReward(ledger, fromCallbackBridge({ available: () => { throw new Error('x'); } }), 'fuel-refill', () => n++), AD_OFF);
  assert.equal(await watchForReward(ledger, fromCallbackBridge({ available: () => true, show: () => { throw new Error('x'); } }), 'fuel-refill', () => n++), AD_FAILED);
  assert.equal(await watchForReward(ledger, createNoAds(), 'unlock', () => n++), AD_OFF);
  assert.equal(n, 1);
});

test('ammo: reloads draw from the reserve, one-round weapons use one each, the pistol floor refills', () => {
  const arms = createArms('pistol');
  arms.reserve = defaultAmmo();
  arms.reserve.pistol = 5;
  arms.mag.pistol = 0;
  assert.equal(startReload(arms, 'pistol'), true);
  for (let i = 0; i < 120; i++) stepArms(arms, DT);
  assert.deepEqual([arms.mag.pistol, arms.reserve.pistol], [5, 0]);
  for (let i = 0; i < 5; i++) { arms.cool = 0; assert.equal(tryUse(arms, 'pistol') !== USE_NO, true); }
  for (let i = 0; i < 120; i++) stepArms(arms, DT);
  arms.cool = 0;
  assert.equal(tryUse(arms, 'pistol'), USE_NO, 'empty and no reserve');
  assert.equal(reloadRefusal(arms, 'pistol'), OUT_OF_AMMO);
  // one-round weapons
  arms.reserve.lobber = 1;
  arms.cool = 0;
  assert.equal(tryUse(arms, 'lobber'), USE_OK);
  arms.cool = 0;
  assert.equal(tryUse(arms, 'lobber'), USE_NO);
  // NPC arms (no reserve) stay unlimited
  const npc = createArms('pistol');
  for (let i = 0; i < 200; i++) { npc.cool = 0; tryUse(npc, 'pistol'); stepArms(npc, 1.2); }
  assert.ok(npc.mag.pistol > 0 || npc.reloading);
  // the free floor
  const a = defaultAmmo();
  a.pistol = 0;
  for (let i = 0; i < FLOOR_EVERY * 60 * PISTOL_FLOOR * 2; i++) stepAmmo(a, DT);
  assert.equal(a.pistol, PISTOL_FLOOR);
  assert.equal(refillCost({ ...a, pistol: AMMO_MAX.pistol }, 'pistol'), 0);
  assert.deepEqual(sanitizeAmmo({ pistol: 1e9, smg: -3, sticky: 'x' }), { ...AMMO_START, pistol: AMMO_MAX.pistol, smg: 0, floorT: 0 });
  assert.equal(WEAPONS.wrench.mag, 0);
});

test('ammo system: insufficient points refuse, points refill, one video fills every owned gun, a bought gun comes full', async () => {
  const g = fakeGame({ ads: createFakeAds() });
  g.ammo.fixedUpdate(DT);
  assert.equal(g.player.walker.arms.reserve, g.progress.ammo, 'the saved reserve is on the arms');
  g.progress.score.total = PRICES['weapon-smg'];
  assert.equal(g.wallet.buy('weapon-smg'), BUY_OK);
  assert.equal(g.progress.ammo.smg, AMMO_MAX.smg);
  g.progress.ammo.smg = 0;
  assert.equal(g.ammo.refill('smg'), 'poor');
  assert.equal(g.progress.ammo.smg, 0, 'nothing charged, nothing filled');
  g.progress.score.total += refillCost(g.progress.ammo, 'smg');
  assert.equal(g.ammo.refill('smg'), 'ok');
  assert.equal(balance(g.progress.wallet, g.progress.score.total), 0);
  g.progress.ammo.smg = 3;
  assert.equal(await g.ammo.refillWithVideo(), AD_REWARDED);
  assert.equal(g.progress.ammo.smg, AMMO_MAX.smg);
  assert.equal(await g.ammo.refillWithVideo(), AD_LIMIT, 'cooldown');
  const v = g.ammo.view('smg');
  assert.equal(v.video.waitS, LIMITS['ammo-refill'].cooldown);
});

test('videos: unlocks count toward premium cars, double rewards pay spendable points only, wanted blocks', async () => {
  const g = fakeGame({ ads: createFakeAds() });
  const key = 'car-voltline-gt';
  const need = VIDEO_UNLOCK[key];
  let shown = 0;
  for (let d = 0; shown < need; d++) {
    g.adDay = () => 20261216 + d;
    for (let i = 0; i < LIMITS.unlock.perDay && shown < need; i++) { assert.equal(await g.wallet.videoUnlock(key), AD_REWARDED); shown++; }
  }
  assert.equal(owns(g.progress.wallet, key), true);
  assert.equal(await g.wallet.videoUnlock(key), 'owned', 'never charged again');
  assert.equal(g.wallet.offer(key).state, OWNED);
  const total0 = g.progress.score.total;
  assert.equal(await g.wallet.doubleReward('job:valet:1', 1200), AD_REWARDED);
  assert.equal(await g.wallet.doubleReward('job:valet:1', 1200), AD_CLAIMED);
  assert.equal(g.progress.score.total, total0, 'lifetime score untouched');
  assert.equal(balance(g.progress.wallet, g.progress.score.total), 1200);
  g.player.wanted = 2;
  assert.equal(await g.wallet.doubleReward('job:taxi:2', 900), AD_OFF);
});

test('looks: Pearl, Chrome and Gold wheels can be bought; medals still open them free', () => {
  assert.deepEqual(lookOfKey(lookKey('finish', 5)), ['finish', 5]);
  assert.equal(lookOfKey('look-finish-6'), null, 'Candy stays a gold medal prize');
  const has = (id) => id === 'look-wheels-5';
  assert.ok(unlocked('wheels', 5, 0, 0, has) && !unlocked('finish', 5, 0, 0, has) && unlocked('finish', 5, 15, 0));
  const w = defaultWallet();
  assert.equal(buy(w, 0, 'look-finish-5'), BUY_POOR);
  assert.equal(buy(w, PRICES['look-finish-5'], 'look-finish-5'), BUY_OK);
});

test('save: a v0.57 save migrates intact; ammo for owned guns; the testing profile stays apart', () => {
  // A v0.57 save: version 4, wallet with the pre-release grant, no ammo or ads.
  const v057 = {
    version: 4, score: { total: 88000 }, medals: { race_a: 'gold' },
    wallet: { grant: 1000000000 + 500, spent: 40000, owned: ['weapon-smg', 'car-sports', 'look-chrome'], hand: 'smg', gun: 'smg', outfit: '' },
    fuel: { level: 40, canT: 0 },
  };
  const p = sanitizeProgress(JSON.parse(JSON.stringify(v057)));
  assert.equal(p.score.total, 88000, 'lifetime score kept');
  assert.equal(balance(p.wallet, p.score.total), 88500, 'balance = earned points + gifts');
  assert.deepEqual(p.wallet.owned, ['weapon-smg', 'car-sports'], 'ownership kept (unknown keys dropped as before)');
  assert.equal(p.ammo.smg, AMMO_MAX.smg, 'an owned gun is full after the update');
  assert.equal(p.ammo.scatter, 0);
  assert.equal(p.fuel.level, 40);
  assert.deepEqual(p.ads, defaultAds());
  // saved and loaded again: nothing changes a second time
  const s = memory();
  saveProgress(s, p);
  assert.deepEqual(loadProgress(s), p);
  // an interrupted save (a torn write) loads as a fresh or the last good state, never a crash
  s.setItem(SAVE_KEY, s.getItem(SAVE_KEY).slice(0, 40));
  assert.doesNotThrow(() => loadProgress(s));
  // the testing profile: own keys, full everything, the normal save untouched
  const normal = memory();
  saveProgress(normal, p);
  const raw = normal.getItem(SAVE_KEY);
  const tp = applyTestPrivileges(defaultProgress());
  assert.equal(tp.ammo.lobber, AMMO_MAX.lobber);
  saveProgress(profileStorage(normal), tp);
  assert.equal(normal.getItem(SAVE_KEY), raw);
});

test('testing profile: no reserve on the arms, no videos, no ad accounting', async () => {
  const g = fakeGame({ testMode: true, ads: createFakeAds() });
  g.ammo.fixedUpdate(DT);
  assert.ok(!g.player.walker.arms.reserve);
  assert.equal(await g.ammo.refillWithVideo(), AD_OFF);
  assert.equal(await g.wallet.videoUnlock('car-voltline-gt'), AD_OFF);
  assert.equal(await g.fuel.refillWithVideo(), AD_OFF);
  assert.deepEqual(g.progress.ads, defaultAds());
  assert.equal(g.ads.shown.length, 0);
});

test('achievement cars: locked with progress, owned once earned, never sold or opened by a video', async () => {
  const g = fakeGame({ ads: createFakeAds() });
  g.progress.score.total = 1e7;
  for (const key of REWARD_CAR_KEYS) {
    const o = g.wallet.offer(key);
    assert.equal(o.state, LOCKED, key);
    assert.equal(o.price, 0);
    assert.equal(o.videos, null);
    assert.ok(o.earn && o.earn.total >= 1 && o.earn.done === 0 && !o.earn.earned, key);
    assert.match(o.lock, /^Finish .+ in South Beach$/);
    assert.equal(g.wallet.buy(key), 'unknown', 'never sold');
    assert.equal(await g.wallet.videoUnlock(key), AD_OFF, 'never a video');
  }
  assert.equal(g.ads.shown.length, 0);
  // progress through the explore state, then earned
  const ex = defaultExplore();
  g.explore = { state: ex };
  const key = REWARD_CAR_KEYS[0];
  const def = ADVENTURE_DEFS.find((d) => d.id === g.wallet.offer(key).earn.id);
  assert.equal(REWARD_CARS[def.id], key.slice(4));
  if (def.steps.length > 1) {
    ex.adventures.step[def.id] = 1;
    const o = g.wallet.offer(key);
    assert.deepEqual([o.earn.done, o.earn.total, o.state], [1, def.steps.length, LOCKED]);
    assert.equal(o.earn.text, def.name + ': 1 of ' + def.steps.length + ' steps');
  }
  ex.adventures.done.push(def.id);
  assert.equal(g.wallet.offer(key).state, OWNED);
  assert.equal(g.wallet.offer(key).earn.text, 'Earned');
  // a story grant earns it too
  g.progress.story = { granted: [REWARD_CAR_KEYS[1]] };
  assert.equal(g.wallet.offer(REWARD_CAR_KEYS[1]).state, OWNED);
  assert.equal(rewardProgress('car-voltline-gt', ex), null);
  // a save from this branch's earlier builds: an owned or video-progress achievement car is dropped from the wallet
  const p = sanitizeProgress({ version: 4, score: { total: 10 }, wallet: { grant: 0, spent: 0, owned: ['car-sunchaser', 'car-compact'] }, ads: { unlock: { 'car-sunchaser': 4, 'car-voltline-gt': 2 } } });
  assert.deepEqual(p.wallet.owned, ['car-compact']);
  assert.deepEqual(p.ads.unlock, { 'car-voltline-gt': 2 });
});
