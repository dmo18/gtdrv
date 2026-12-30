import { lookOfKey } from '../src/core/custom.js';
import { PAID_HAIR_KEYS, defaultBody } from '../src/core/charlook.js';
import test from 'node:test';
import { OUTFITS } from '../src/core/shopstock.js';
import assert from 'node:assert/strict';
import { createEvents } from '../src/core/events.js';
import { defaultProgress, loadProgress, saveProgress, sanitizeProgress, SAVE_KEY, SAVE_VERSION } from '../src/core/save.js';
import { WEAPON_IDS, createArms } from '../src/core/weapons.js';
import { VEHICLE_SPECS as SPECS } from '../src/entities/vehicle.js';
import {
  START_POINTS, LEGACY_GRANT, STARTER_CARS, MAX_OWNED, PRICES, FREE, JOB_PAY, POINTS_PER_MINUTE, defaultWallet, sanitizeWallet, balance, canAfford, earn, spend, owns, buy,
  priceOf, weaponKey, carKey, BUY_OK, BUY_OWNED, BUY_UNKNOWN, BUY_POOR,
  carPrice, CAR_TOP,
} from '../src/core/wallet.js';
import { createScore } from '../src/systems/score.js';
import { createWallet } from '../src/systems/wallet.js';

const memory = (init) => {
  const m = new Map(init ? [[SAVE_KEY, init]] : []);
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), raw: () => m.get(SAVE_KEY) };
};

test('wallet: a new wallet holds the welcome points and the starter cars (launch plan 2, Baywood Grand since v0.58, Keyrunner since 2026-12-27)', () => {
  const w = defaultWallet();
  // Launch re-pin (deliberate, docs/SOUTH_BEACH_LAUNCH.md 2): no billion-point allowance.
  // Welcome balance (D 2026-12-29): 2,500 spendable points, outside the lifetime score.
  assert.equal(START_POINTS, 2500);
  assert.equal(balance(w, 0), 2500);
  assert.equal(balance(w, 2500), 5000);
  // A save that already has a wallet keeps its own grant: the welcome is for new games only.
  assert.equal(sanitizeWallet({ grant: 0, spent: 0, owned: [] }).grant, 0);
  assert.deepEqual(STARTER_CARS, ['car-keyrunner', 'car-baywood-grand', 'car-sedan', 'car-suv', 'car-pickup']);
  for (const k of STARTER_CARS) {
    assert.equal(owns(w, k), true, k);
    assert.equal(buy(w, 0, k), BUY_OWNED, k + ' costs nothing');
  }
  assert.equal(balance(w, 0), START_POINTS);
  assert.equal(owns(w, carKey('sports')), false);
});

test('wallet: the pre-release billion is taken back once; earned points, gifts and ownership stay', () => {
  const old = { grant: LEGACY_GRANT + 4500, spent: 250000, owned: ['car-sports', 'weapon-smg'], hand: 'smg', gun: 'smg', outfit: '' };
  const w = sanitizeWallet(old, 12000);
  assert.equal(w.grant, 4500, 'gifts on top of the allowance stay');
  assert.equal(w.spent, 0, 'purchases were paid from the allowance');
  assert.equal(balance(w, 12000), 16500, 'the balance is what was earned: lifetime score plus gifts');
  assert.deepEqual(w.owned, ['car-sports', 'weapon-smg']);
  assert.equal(w.hand, 'smg');
  // runs once: a migrated wallet is left as it is
  w.spent = 100;
  assert.deepEqual(sanitizeWallet(JSON.parse(JSON.stringify(w)), 12000), w);
  // a wallet below the allowance (a new game) is never touched
  assert.deepEqual(sanitizeWallet({ grant: 300, spent: 200, owned: [] }, 0).spent, 200);
});

test('wallet: earn adds, spend is the only way down and refuses what cannot be paid', () => {
  const w = { grant: 0, spent: 0, owned: [] };
  assert.equal(earn(w, 1000), 1000);
  assert.equal(earn(w, -5), 0);
  assert.equal(earn(w, NaN), 0);
  assert.equal(balance(w, 500), 1500);
  assert.equal(canAfford(w, 500, 1500), true);
  assert.equal(canAfford(w, 500, 1501), false);
  assert.equal(spend(w, 500, 1501), false);
  assert.equal(balance(w, 500), 1500);
  assert.equal(spend(w, 500, 1200), true);
  assert.equal(balance(w, 500), 300);
  assert.equal(spend(w, 500, -1), false);
  assert.equal(spend(w, 500, Infinity), false);
  assert.equal(spend(w, 500, 300), true);
  assert.equal(balance(w, 500), 0);
  assert.equal(spend(w, 500, 1), false);
  // the lifetime score rising raises the balance
  assert.equal(balance(w, 900), 400);
});

test('wallet: buying unlocks once and never charges twice', () => {
  const w = { grant: 5000, spent: 0, owned: [] };
  const k = weaponKey('pistol');
  assert.equal(owns(w, k), false);
  assert.equal(buy(w, 0, k), BUY_OK);
  assert.equal(owns(w, k), true);
  assert.equal(balance(w, 0), 5000 - PRICES[k]);
  assert.equal(buy(w, 0, k), BUY_OWNED);
  assert.equal(balance(w, 0), 5000 - PRICES[k]);
  assert.equal(buy(w, 0, 'weapon-nope'), BUY_UNKNOWN);
  assert.equal(buy(w, 0, '__proto__'), BUY_UNKNOWN);
  assert.equal(buy(w, 0, carKey('sports')), BUY_POOR);
  assert.equal(owns(w, carKey('sports')), false);
  // the free weapon is owned from the start and cannot be bought
  assert.equal(owns(w, weaponKey('wrench')), true);
  assert.equal(buy(w, 0, weaponKey('wrench')), BUY_OWNED);
});

test('wallet: every weapon and every sold car has a price by the rule', () => {
  for (const id of WEAPON_IDS) {
    const k = weaponKey(id);
    assert.ok(FREE.includes(k) || PRICES[k] > 0, id + ' has no price');
  }
  const all = Object.keys(PRICES);
  for (const k of all) {
    assert.ok(Number.isInteger(PRICES[k]) && PRICES[k] > 0, k);
    assert.match(k, /^[a-z0-9_-]{1,40}$/);
    if (k.startsWith('car-')) assert.ok(SPECS[k.slice(4)], k + ' is not a car spec');
    else if (k.startsWith('outfit-')) assert.ok(OUTFITS.some((o) => o.id === k.slice(7)), k + ' is not an outfit');
    else if (k.startsWith('look-')) assert.ok(lookOfKey(k), k + ' is not a buyable look');
    else if (k.startsWith('hair-')) assert.ok(PAID_HAIR_KEYS.includes(k), k + ' is not a dyed hair color');
    else assert.ok(WEAPON_IDS.includes(k.slice(7)), k + ' is not a weapon');
  }
  const values = all.map((k) => PRICES[k]);
  // cheapest: 5 minutes of the measured price rate; cars up to 30 minutes cost their minutes, then the
  // factor grows evenly to CAR_TOP at 2 hours (D 2026-12-30, the long middle): the dearest car is 135,000.
  const min = (m) => Math.round(m * POINTS_PER_MINUTE / 100) * 100;
  assert.equal(Math.min(...values), min(5));
  assert.equal(carPrice(20), min(20));
  assert.equal(carPrice(30), min(30));
  assert.equal(PRICES['car-compact'], 5000, 'the first car stays where it was');
  assert.equal(carPrice(120), min(120) * CAR_TOP);
  assert.equal(Math.max(...values), 135000);
  assert.equal(PRICES['car-sports'], 135000);
  for (let m = 20; m < 120; m += 5) assert.ok(carPrice(m + 5) > carPrice(m), 'a dearer class never costs less: ' + m);
  // job pay is fixed (the measured rate depends on it)
  assert.deepEqual(JOB_PAY, { min: 900, max: 1800 });
  // the most a wallet can hold buys everything (the testing profile, core/testmode.js)
  assert.ok(values.reduce((a, b) => a + b, 0) < 2000000000);
  assert.equal(priceOf('nothing'), 0);
  assert.equal(priceOf('constructor'), 0);
});

test('wallet: hostile saved values read as safe ones', () => {
  for (const junk of [null, 5, 'x', [], [1], { grant: 'a', spent: {}, owned: 7 }]) {
    const w = sanitizeWallet(junk, 0);
    assert.equal(w.grant, START_POINTS);
    assert.equal(w.spent, 0);
    assert.deepEqual(w.owned, []);
  }
  const w = sanitizeWallet({ grant: 1e300, spent: -5, owned: ['weapon-smg', 'weapon-smg', '__proto__', 'weapon-wrench', 5, 'car-sports'] }, 0);
  assert.equal(w.grant, 2000000000 - LEGACY_GRANT); // clamped, then read as a pre-release wallet
  assert.equal(w.spent, 0);
  assert.deepEqual(w.owned, ['weapon-smg', 'car-sports']);
  // spent is bounded to grant + total: the balance is never negative
  const s = sanitizeWallet({ grant: 100, spent: 1e12, owned: [] }, 50);
  assert.equal(s.spent, 150);
  assert.equal(balance(s, 50), 0);
  assert.equal(sanitizeWallet({ grant: 0, spent: NaN }, 0).spent, 0);
  const many = sanitizeWallet({ owned: new Array(5000).fill('weapon-smg') }, 0);
  assert.ok(many.owned.length <= MAX_OWNED);
});

test('save: version 4 keeps the wallet; older saves load with the starting points once', () => {
  assert.equal(SAVE_VERSION, 4);
  const p = defaultProgress();
  p.score.total = 5000;
  assert.equal(buy(p.wallet, p.score.total, weaponKey('smg')), BUY_OK);
  const s = memory();
  assert.equal(saveProgress(s, p), true);
  assert.equal(JSON.parse(s.raw()).version, 4);
  const back = loadProgress(s);
  assert.deepEqual(back.wallet, p.wallet);
  assert.equal(balance(back.wallet, back.score.total), START_POINTS + 5000 - PRICES['weapon-smg']);
  // saved again and loaded again: the grant is not given twice
  saveProgress(s, back);
  assert.equal(balance(loadProgress(s).wallet, 5000), START_POINTS + 5000 - PRICES['weapon-smg']);

  // version 3 (no wallet): score, medals and settings kept, a new wallet
  const v3 = sanitizeProgress({ version: 3, score: { total: 123456 }, medals: { race_a: 'gold' }, wallet: { grant: 5, spent: 1, owned: ['weapon-smg'] }, settings: { master: 0.3 } });
  assert.equal(v3.score.total, 123456);
  assert.equal(v3.medals.race_a, 'gold');
  assert.equal(v3.settings.master, 0.3);
  assert.deepEqual(v3.wallet, defaultWallet());
  assert.equal(balance(v3.wallet, v3.score.total), START_POINTS + 123456);
  // version 2 and version 1 (money) the same
  assert.deepEqual(sanitizeProgress({ version: 2, score: { total: 9 } }).wallet, defaultWallet());
  const v1 = sanitizeProgress({ money: 50 });
  assert.equal(v1.score.total, 500);
  assert.deepEqual(v1.wallet, defaultWallet());
  // version 4 with a broken wallet
  assert.deepEqual(sanitizeProgress({ version: 4, wallet: 'x' }).wallet, defaultWallet());
  assert.deepEqual(sanitizeProgress({ version: 4 }).wallet, defaultWallet());
  assert.equal(sanitizeProgress({ version: 4, score: { total: 10 }, wallet: { grant: 0, spent: 99, owned: [] } }).wallet.spent, 10);
});

function fake() {
  const events = createEvents();
  const game = {
    events,
    progress: defaultProgress(),
    hudState: { score: 0, pending: 0, combo: 1 },
    hud: { toast() {} },
    player: { x: 0, z: 0, y: 0, vehicle: null, mode: 'foot', walker: { arms: createArms('pistol') } },
    vehicles: [],
  };
  game.combat = { pickWeapon(id) { game.player.walker.arms.weapon = id; return true; } };
  game.score = createScore(game);
  game.progress.wallet.grant = FUND; // a player who has earned some points
  createWallet(game, null);
  return game;
}
const FUND = 1000000;

test('wallet system: HUD balance, locks, purchase, points from score events', () => {
  const g = fake();
  let saves = 0;
  g.events.on('progress', () => { saves++; });
  const step = () => { g.score.fixedUpdate(1 / 60); g.wallet.fixedUpdate(1 / 60); };
  step();
  assert.equal(g.hudState.points, FUND);
  // a locked weapon does not stay in the hand: a new game holds the wrench
  assert.equal(g.player.walker.arms.weapon, 'wrench');
  assert.equal(g.wallet.weaponLocked('wrench'), false);
  assert.equal(g.wallet.weaponLocked('smg'), true);
  assert.equal(g.wallet.lockPrice('smg'), PRICES['weapon-smg']);
  assert.equal(g.wallet.weaponLocked('nope'), false);
  // no document, no UI root: the panel does not open and nothing throws
  assert.equal(g.wallet.openShop('smg'), false);

  assert.equal(g.wallet.buy(weaponKey('smg')), BUY_OK);
  assert.equal(saves, 1);
  assert.equal(g.wallet.buy(weaponKey('smg')), BUY_OWNED);
  assert.equal(saves, 1);
  assert.equal(g.wallet.weaponLocked('smg'), false);
  assert.equal(g.wallet.lockPrice('smg'), 0);
  step();
  assert.equal(g.hudState.points, FUND - PRICES['weapon-smg']);

  // an award (a race medal, a job) and banked stunt points raise the balance
  g.score.add(3000, 'Gold', 0, 0, true);
  step();
  assert.equal(g.hudState.points, FUND - PRICES['weapon-smg'] + 3000);
  g.score.add(150, 'Near miss', 0, 0);
  g.score.bank();
  step();
  assert.equal(g.hudState.points, FUND - PRICES['weapon-smg'] + 3150);
  assert.equal(g.wallet.balance, g.hudState.points);

  // a poor player cannot buy
  g.progress.wallet.grant = 0;
  g.progress.wallet.spent = 0;
  assert.equal(g.wallet.buy(carKey('sports')), BUY_POOR);
  assert.equal(g.wallet.owns(carKey('sports')), false);
});

test('wallet: the weapon in hand is saved only while it is owned', () => {
  assert.deepEqual(sanitizeWallet({ owned: ['weapon-smg'], hand: 'smg', gun: 'smg' }), { grant: START_POINTS, spent: 0, owned: ['weapon-smg'], hand: 'smg', gun: 'smg', outfit: '', refunded: [], body: defaultBody() });
  const w = sanitizeWallet({ owned: ['weapon-smg'], hand: 'scatter', gun: 'pistol' });
  assert.equal(w.hand, '');
  assert.equal(w.gun, '');
  assert.equal(sanitizeWallet({ hand: 'wrench' }).hand, 'wrench');
  assert.equal(sanitizeWallet({ hand: 7, gun: { a: 1 } }).hand, '');
});

test('wallet system: bought weapons are usable at once and the hand survives new arms', () => {
  const g = fake();
  const step = () => g.wallet.fixedUpdate(1 / 60);
  step();
  // bought on foot: in the hand; a drive-by weapon is also the drive-by gun
  g.wallet.buy(weaponKey('smg'));
  assert.equal(g.wallet.equip('smg'), 'hand');
  step();
  assert.equal(g.progress.wallet.hand, 'smg');
  g.wallet.buy(weaponKey('scatter'));
  g.wallet.equip('scatter');
  g.player.walker.arms.lastGun = 'pistol'; // locked: the owned drive-by gun takes its place
  step();
  assert.equal(g.player.walker.arms.lastGun, 'smg');
  assert.deepEqual([g.progress.wallet.hand, g.progress.wallet.gun], ['scatter', 'smg']);
  // in a car a weapon that is not drive-by waits for the next step out
  g.player.vehicle = { kind: 'car' };
  g.wallet.buy(weaponKey('lobber'));
  assert.equal(g.wallet.equip('lobber'), 'later');
  assert.equal(g.player.walker.arms.weapon, 'lobber');
  assert.equal(g.player.walker.arms.lastGun, 'smg');
  assert.equal(g.wallet.pickOnFootOnly('fizz'), false); // locked, no panel here
  assert.equal(g.player.walker.arms.weapon, 'lobber');
  assert.equal(g.wallet.ownedWeapons(), 4);
  // new arms (a reload, a respawn) get the saved weapons back
  g.player.walker.arms = createArms('pistol');
  step();
  assert.equal(g.player.walker.arms.weapon, 'lobber');
  assert.equal(g.player.walker.arms.lastGun, 'smg');
  // and a save round trip keeps them
  const store = memory();
  saveProgress(store, g.progress);
  const back = loadProgress(store).wallet;
  assert.deepEqual([back.hand, back.gun], ['lobber', 'smg']);
});

test('wallet: a save from before v0.58 keeps everything and gains the Baywood Grand starter', () => {
  // A pre-0.58 wallet that had bought the Baywood Grand and the sports car.
  const old = sanitizeWallet({ points: 1200, owned: ['car-baywood-grand', 'car-sports'] });
  for (const k of ['car-baywood-grand', 'car-sports', 'car-sedan', 'car-suv', 'car-pickup']) assert.equal(owns(old, k), true, k);
  assert.equal(balance(old, 0), balance(sanitizeWallet({ points: 1200, owned: [] }), 0));
  // One that never had it owns it now, at no cost.
  const fresh = sanitizeWallet({ points: 0, owned: [] });
  assert.equal(owns(fresh, 'car-baywood-grand'), true);
  assert.equal(buy(fresh, 0, 'car-baywood-grand'), BUY_OWNED);
});

// Baywood Grand refund (owner approval 2026-12-17): once, only for a car that was bought.
test('refunds a bought Baywood Grand once, at the price it sold for', async () => {
  const { applyRefunds, REFUNDS, sanitizeWallet: sw, balance: bal, owns: ow } = await import('../src/core/wallet.js');
  const r = REFUNDS.find((x) => x.key === 'car-baywood-grand');
  assert.equal(r.points, 8800); // 35 minutes at 250 a minute, the 0.58.1 and 0.58.2 price
  // A 0.58.2 save that bought it with earned points: 10000 earned, 8800 spent.
  const w = sw({ grant: 0, spent: 8800, owned: ['car-baywood-grand', 'weapon-pistol'] }, 10000);
  assert.equal(bal(w, 10000), 1200);
  assert.deepEqual(applyRefunds(w), [{ label: 'Baywood Grand', points: 8800 }]);
  assert.equal(bal(w, 10000), 10000);
  assert.ok(ow(w, 'car-baywood-grand'), 'still drivable: it is a free starter');
  assert.ok(!w.owned.includes('car-baywood-grand'));
  // Idempotent: again, and after a save round trip, nothing more is paid.
  assert.deepEqual(applyRefunds(w), []);
  const again = sw(JSON.parse(JSON.stringify(w)), 10000);
  assert.deepEqual(applyRefunds(again), []);
  assert.equal(bal(again, 10000), 10000);
  // An older build that drops the mark: the owned entry is gone, so still nothing.
  const { refunded: _drop, ...old } = JSON.parse(JSON.stringify(w));
  assert.deepEqual(applyRefunds(sw(old, 10000)), []);
});

test('no refund for a Baywood Grand that was free or never owned', async () => {
  const { applyRefunds, sanitizeWallet: sw, defaultWallet: dw, LEGACY_GRANT: LG } = await import('../src/core/wallet.js');
  const fresh = dw();
  assert.deepEqual(applyRefunds(fresh), []);
  assert.equal(fresh.grant, dw().grant);
  // Settled while not owned: a later owned entry (which buying a free car cannot add) pays nothing.
  fresh.owned.push('car-baywood-grand');
  assert.deepEqual(applyRefunds(fresh), []);
  // A pre-release wallet paid from the allowance, not from earned points.
  const legacy = sw({ grant: LG + 500, spent: 8800, owned: ['car-baywood-grand'] }, 0);
  assert.deepEqual(applyRefunds(legacy), []);
  assert.equal(legacy.grant, 500);
  // Hostile mark values are dropped.
  assert.deepEqual(sw({ grant: 0, spent: 0, owned: [], refunded: ['x', 7, null] }).refunded, []);
});

test('the testing profile is never refunded', async () => {
  const { applyRefunds } = await import('../src/core/wallet.js');
  const { applyTestPrivileges } = await import('../src/core/testmode.js');
  const { defaultProgress } = await import('../src/core/save.js');
  const p = applyTestPrivileges(defaultProgress());
  assert.ok(p.wallet.owned.includes('car-baywood-grand'));
  assert.deepEqual(applyRefunds(p.wallet), []);
});

// Keyrunner refund (the free starter since 2026-12-27): once, for a save that owned it.
test('refunds an owned Keyrunner once, at its list price, and it stays usable', async () => {
  const { applyRefunds, sanitizeWallet: sw, balance: bal, owns: ow } = await import('../src/core/wallet.js');
  const w = sw({ grant: 0, spent: 0, owned: ['car-keyrunner'], refunded: ['baywood-grand-0.58.3'] });
  assert.deepEqual(applyRefunds(w), [{ label: 'Keyrunner', points: 28800 }]);
  assert.equal(bal(w, 0), 28800);
  assert.equal(ow(w, 'car-keyrunner'), true);
  assert.deepEqual(applyRefunds(w), []);
  assert.deepEqual(applyRefunds(sw(JSON.parse(JSON.stringify(w)))), []);
  assert.deepEqual(applyRefunds(sw({ grant: 0, spent: 0, owned: [] })), []);
});
