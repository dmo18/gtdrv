// Unlimited money in the testing profile (D, 2026-12-18): on by default inside
// the profile, stored under the profile's own keys, and never reaching a
// normal save, the reward ledger or the purchase entitlements.
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultProgress, saveProgress, loadProgress, SAVE_KEY } from '../src/core/save.js';
import { PRICES, MAX_GRANT, balance, defaultWallet } from '../src/core/wallet.js';
import {
  TEST_PREFIX, MONEY_KEY, setTestMode, testModeOn, profileStorage, applyTestPrivileges,
  unlimitedMoneyOn, setUnlimitedMoney, topUpWallet,
} from '../src/core/testmode.js';
import { createEvents } from '../src/core/events.js';
import { createScore } from '../src/systems/score.js';
import { createWallet } from '../src/systems/wallet.js';
import { createFakeAds, defaultAds } from '../src/core/rewarded.js';
import { createArms } from '../src/core/weapons.js';
import { isGameKey } from '../src/core/reset.js';
import { fillAbout } from '../src/ui/title.js';
import { DEV_KEY } from '../src/core/devtools.js';

const DT = 1 / 60;
const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), keys: () => [...m.keys()].sort() };
};
function fakeGame(progress, { testMode = false, unlimitedMoney = false } = {}) {
  const game = {
    events: createEvents(),
    progress,
    hudState: { score: 0, pending: 0, combo: 1 },
    hud: { toast() {} },
    player: { x: 0, z: 0, y: 0, vehicle: null, mode: 'foot', wanted: 0, walker: { arms: createArms('pistol') } },
    vehicles: [],
    testMode,
    unlimitedMoney,
    ads: createFakeAds(),
    adDay: () => 20261218,
  };
  game.score = createScore(game);
  createWallet(game, null);
  return game;
}
const anyPrice = () => Object.values(PRICES).find((p) => p > 0);

test('unlimited money: only a testing profile view can hold or read the flag', () => {
  const real = memory();
  assert.equal(unlimitedMoneyOn(real), false, 'the normal storage never reads as unlimited');
  setUnlimitedMoney(real, true);
  assert.deepEqual(real.keys(), [], 'nothing is written to the normal storage');
  // A forged flag at the bare key is ignored too.
  real.setItem(MONEY_KEY, '1');
  assert.equal(unlimitedMoneyOn(real), false);
  real.removeItem(MONEY_KEY);

  setTestMode(real, true);
  const prof = profileStorage(real);
  assert.equal(unlimitedMoneyOn(prof), true, 'on by default inside the profile');
  setUnlimitedMoney(prof, false);
  assert.equal(unlimitedMoneyOn(prof), false);
  assert.equal(real.getItem(TEST_PREFIX + MONEY_KEY), '0', 'stored under the profile prefix');
  assert.equal(real.getItem(MONEY_KEY), null);
  assert.ok(isGameKey(TEST_PREFIX + MONEY_KEY), 'a full reset erases it');
  setUnlimitedMoney(prof, true);
  assert.equal(unlimitedMoneyOn(prof), true);
  assert.equal(unlimitedMoneyOn(null), false);
});

test('unlimited money: purchases in the testing profile never lower the balance', () => {
  const real = memory();
  setTestMode(real, true);
  const prof = profileStorage(real);
  const g = fakeGame(applyTestPrivileges(loadProgress(prof)), { testMode: true, unlimitedMoney: unlimitedMoneyOn(prof) });
  const full = g.wallet.balance;
  assert.equal(full, MAX_GRANT);
  for (let i = 0; i < 50; i++) assert.equal(g.wallet.spendPoints(anyPrice(), 'Tuning'), true);
  assert.equal(g.wallet.balance, full, 'spendPoints tops up at once');
  // A shop that buys through core/wallet.js directly (core/shopstock.js) is caught on the next step.
  g.progress.wallet.spent += 12345;
  g.wallet.fixedUpdate(DT);
  assert.equal(g.wallet.balance, full);
  assert.equal(g.hudState.points, full);
  assert.equal(g.wallet.unlimited, true);
});

test('unlimited money: turned off, the testing profile spends like a normal wallet', () => {
  const real = memory();
  setTestMode(real, true);
  const prof = profileStorage(real);
  setUnlimitedMoney(prof, false);
  const g = fakeGame(applyTestPrivileges(loadProgress(prof)), { testMode: true, unlimitedMoney: unlimitedMoneyOn(prof) });
  const full = g.wallet.balance;
  const price = anyPrice();
  g.wallet.spendPoints(price, 'Tuning');
  g.wallet.fixedUpdate(DT);
  assert.equal(g.wallet.balance, full - price);
});

test('unlimited money: never applies to a normal game, even if the flag is forced', () => {
  const p = defaultProgress();
  p.score.total = 5000;
  const g = fakeGame(p, { testMode: false, unlimitedMoney: true });
  assert.equal(g.wallet.unlimited, false);
  const before = g.wallet.balance;
  assert.equal(g.wallet.spendPoints(1000, 'Tuning'), true);
  g.wallet.fixedUpdate(DT);
  assert.equal(g.wallet.balance, before - 1000, 'a normal wallet is never topped up');
  assert.notEqual(g.progress.wallet.grant, MAX_GRANT);
});

test('unlimited money: the normal save, rewards and entitlements stay untouched', () => {
  const real = memory();
  const normal = defaultProgress();
  normal.score.total = 4321;
  normal.wallet.spent = 100;
  saveProgress(real, normal);
  real.setItem('ent.v1', 'signed-entitlement');
  const before = real.getItem(SAVE_KEY);

  setTestMode(real, true);
  const prof = profileStorage(real);
  const g = fakeGame(applyTestPrivileges(loadProgress(prof)), { testMode: true, unlimitedMoney: unlimitedMoneyOn(prof) });
  for (let i = 0; i < 10; i++) g.wallet.spendPoints(anyPrice(), 'Tuning');
  g.wallet.fixedUpdate(DT);
  saveProgress(prof, g.progress);
  assert.deepEqual(g.progress.ads, defaultAds(), 'no reward accounting in the profile');
  assert.equal(g.ads.shown.length, 0);

  assert.equal(real.getItem(SAVE_KEY), before, 'the normal save is byte for byte the same');
  assert.equal(real.getItem('ent.v1'), 'signed-entitlement', 'purchase entitlements untouched');
  for (const k of real.keys()) {
    if (k === SAVE_KEY || k === 'ent.v1' || k === 'rustwater.testProfile') continue;
    assert.ok(k.startsWith(TEST_PREFIX), 'profile data only under its prefix (cloud sync skips it): ' + k);
  }
  setTestMode(real, false);
  assert.equal(testModeOn(real), false);
  const back = loadProgress(real);
  assert.equal(back.score.total, 4321);
  assert.equal(back.wallet.spent, 100);
  assert.notEqual(back.wallet.grant, MAX_GRANT, 'the normal wallet never received the profile money');
  assert.equal(balance(back.wallet, 4321), balance(normal.wallet, 4321));
});

test('topUpWallet: the most a wallet holds, nothing spent; ignores junk', () => {
  const w = defaultWallet();
  w.spent = 50;
  assert.equal(topUpWallet(w), true);
  assert.equal(w.grant, MAX_GRANT);
  assert.equal(w.spent, 0);
  assert.equal(topUpWallet(w), false, 'already full: no change');
  assert.equal(topUpWallet(null), false);
});

// About: the option shows only inside the testing profile.
function fakeDoc() {
  const el = (tag) => ({
    tag, dataset: {}, children: [], textContent: '', disabled: false, listeners: {},
    appendChild(c) { this.children.push(c); },
    addEventListener(t, f) { this.listeners[t] = f; },
  });
  return { createElement: el };
}
function find(node, role) {
  if (node.dataset && node.dataset.role === role) return node;
  for (const c of node.children || []) { const f = find(c, role); if (f) return f; }
  return null;
}
function openAbout(storage, onUnlimitedMoney) {
  const doc = fakeDoc();
  const root = doc.createElement('div');
  storage.setItem(DEV_KEY, '1');
  fillAbout(doc, root, { version: 't', storage, onUnlimitedMoney });
  const ver = find(root, 'about-version');
  for (let i = 0; i < 5 && !find(root, 'about-test-h'); i++) if (ver.listeners.click) ver.listeners.click();
  return root;
}

test('About: Unlimited money toggle only inside the testing profile, stored in the profile', () => {
  const real = memory();
  let root = openAbout(real);
  assert.ok(find(root, 'about-test-h'), 'the testing profile section is reachable');
  assert.equal(find(root, 'about-money-toggle'), null, 'not shown outside the profile');

  setTestMode(real, true);
  const seen = [];
  root = openAbout(real, (on) => seen.push(on));
  const mb = find(root, 'about-money-toggle');
  assert.ok(mb);
  assert.equal(mb.textContent, 'Unlimited money: On');
  mb.listeners.click();
  assert.equal(mb.textContent, 'Unlimited money: Off');
  assert.equal(real.getItem(TEST_PREFIX + MONEY_KEY), '0');
  mb.listeners.click();
  assert.equal(mb.textContent, 'Unlimited money: On');
  assert.deepEqual(seen, [false, true]);
  for (const k of real.keys()) assert.ok(k.startsWith('rustwater.'), k);
  assert.equal(real.getItem(MONEY_KEY), null);
});
