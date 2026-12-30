// Loaned cars: the opening's car and showroom test drives (core/loaner.js, systems/loaner.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LOANER_SPEC, TEST_DRIVE_S, OPENING_AFTER_S, WARN_S, DUE_MAX_S, LOAN_OPENING, LOAN_TEST, PH_NONE, PH_OUT, PH_DUE, EV_WARN, EV_DUE, EV_BACK,
  TEST_FREE, TEST_VIDEO, TEST_POINTS, defaultTestDrives, sanitizeTestDrives, testPrice, testOffer, useFree, createLoan, startLoan, capLoan, stepLoan, clockText, testButton,
} from '../src/core/loaner.js';
import { createLoaner, TEST_OK, TEST_POOR, TEST_NONE, AWAY_M } from '../src/systems/loaner.js';
import { REWARD_CAR_KEYS } from '../src/core/rewardcars.js';
import { PRICES, VIDEO_KEYS, STARTER_SPEC, carKey } from '../src/core/wallet.js';
import { CAR_IDS } from '../src/core/shopstock.js';
import { savable, buildSession } from '../src/core/garage.js';
import { createVehicle, stepVehicle, VEHICLE_SPECS } from '../src/entities/vehicle.js';
import { createFakeAds, defaultAds, LIMITS, AD_REWARDED, AD_CANCELED } from '../src/core/rewarded.js';
import { defaultProgress, sanitizeProgress } from '../src/core/save.js';

const DT = 1 / 60;

test('the opening car is the dearest car on sale and never an achievement car', () => {
  assert.ok(CAR_IDS.includes(LOANER_SPEC));
  const top = Math.max(...CAR_IDS.map((id) => PRICES[carKey(id)]));
  assert.equal(PRICES[carKey(LOANER_SPEC)], top);
  assert.ok(!REWARD_CAR_KEYS.includes(carKey(LOANER_SPEC)));
  // It can be worked back to with optional videos as well as points.
  assert.ok(VIDEO_KEYS.includes(carKey(LOANER_SPEC)));
  for (const k of REWARD_CAR_KEYS) assert.ok(!VIDEO_KEYS.includes(k));
});

test('test drive offers: free first, then a video or points, never for owned or unsold cars', () => {
  const td = defaultTestDrives();
  const f = { onSale: true, owned: false, carPrice: 30000, video: true, points: false, busy: false };
  assert.deepEqual(testOffer(td, 'sports', f), { mode: TEST_FREE, price: 0 });
  assert.equal(useFree(td, 'sports'), true);
  assert.equal(useFree(td, 'sports'), false);
  assert.deepEqual(testOffer(td, 'sports', f), { mode: TEST_VIDEO, price: 900 });
  assert.deepEqual(testOffer(td, 'sports', { ...f, points: true }), { mode: TEST_POINTS, price: 900 });
  assert.deepEqual(testOffer(td, 'sports', { ...f, video: false }), { mode: TEST_POINTS, price: 900 });
  assert.equal(testOffer(td, 'sports', { ...f, owned: true }).mode, '');
  assert.equal(testOffer(td, 'sports', { ...f, onSale: false }).mode, '');
  assert.equal(testOffer(td, 'sports', { ...f, busy: true }).mode, '');
  assert.equal(testOffer(td, 'compact', f).mode, TEST_FREE); // each model has its own free one
  assert.equal(testPrice(5000), 300);
  assert.equal(testPrice(0), 0);
  assert.equal(testPrice(120000), 1500, 'the dearest car: capped');
  assert.equal(testButton({ mode: '', price: 0 }, 'Kestrel'), null);
  assert.equal(testButton({ mode: TEST_POINTS, price: 900 }, 'Kestrel').label, 'Test drive 900 pts');
  assert.match(testButton({ mode: TEST_VIDEO, price: 900 }, 'Kestrel').say, /optional video/);
});

test('hostile test drive records read as fresh', () => {
  assert.deepEqual(sanitizeTestDrives(null), { free: [], opened: false, kept: '' });
  assert.deepEqual(sanitizeTestDrives({ free: 'x', opened: true }), { free: [], opened: true, kept: '' });
  assert.deepEqual(sanitizeTestDrives({ free: ['sports', 'sports', 7, 'x'.repeat(99), 'compact'], opened: 1 }), { free: ['sports', 'compact'], opened: false, kept: '' });
  assert.deepEqual(sanitizeTestDrives({ free: ['sports', 'nope'] }, ['sports']), { free: ['sports'], opened: false, kept: '' });
  const p = defaultProgress();
  p.testdrive.free.push('sports');
  p.testdrive.opened = true;
  assert.deepEqual(sanitizeProgress(JSON.parse(JSON.stringify(p))).testdrive, { free: ['sports'], opened: true, kept: '' });
  assert.deepEqual(sanitizeProgress({}).testdrive, { free: [], opened: false, kept: '' });
});

test('a test drive warns, then asks to pull over, and ends only at a standstill', () => {
  const loan = startLoan(createLoan(), LOAN_TEST, 'sports', TEST_DRIVE_S);
  const seen = [];
  let t = 0;
  for (; t < TEST_DRIVE_S + 5 && loan.phase === PH_OUT; t += DT) {
    const ev = stepLoan(loan, DT, true, 30, false, false);
    if (ev) seen.push([ev, Math.round(t)]);
  }
  assert.deepEqual(seen.map((e) => e[0]), [EV_WARN, EV_DUE]);
  assert.equal(seen[0][1], TEST_DRIVE_S - WARN_S);
  assert.equal(loan.phase, PH_DUE);
  // Still rolling: nothing is taken yet.
  for (let i = 0; i < 300; i++) assert.equal(stepLoan(loan, DT, true, 12, false, false), '');
  assert.equal(stepLoan(loan, DT, true, 0.5, false, false), EV_BACK);
  // A car that never stops is handed back after DUE_MAX_S anyway.
  const b = startLoan(createLoan(), LOAN_TEST, 'sports', 1);
  let ev = '', n = 0;
  for (; n < (DUE_MAX_S + 3) * 60 && ev !== EV_BACK; n++) ev = stepLoan(b, DT, true, 30, false, false);
  assert.equal(ev, EV_BACK);
  assert.ok(n * DT > DUE_MAX_S);
});

test('stepping out ends a test drive; the opening mission holds the clock and a crash ends nothing', () => {
  const a = startLoan(createLoan(), LOAN_TEST, 'sports', TEST_DRIVE_S);
  assert.equal(stepLoan(a, DT, false, 0, false, false), EV_BACK);
  const o = startLoan(createLoan(), LOAN_OPENING, LOANER_SPEC, Infinity);
  for (let i = 0; i < 60 * 600; i++) assert.equal(stepLoan(o, DT, i % 7 !== 0, 40, true, false), ''); // ten minutes in the mission, in and out of the car
  assert.equal(stepLoan(o, DT, true, 40, true, true), ''); // wrecked mid mission: the mission's business
  assert.equal(o.left, Infinity);
  capLoan(o, OPENING_AFTER_S);
  assert.equal(o.left, OPENING_AFTER_S);
  capLoan(o, 500);
  assert.equal(o.left, OPENING_AFTER_S); // never raised
  capLoan(o, 0);
  assert.equal(stepLoan(o, DT, true, 0, false, false), EV_BACK); // parked at the hotel: handed back at once
  assert.equal(clockText(65), '1:05');
  assert.equal(clockText(-3), '0:00');
});

// ---- the system, with a fake game ----
function fakeGame(over = {}) {
  const handlers = {};
  const toasts = [];
  const vehicles = [];
  const game = {
    progress: defaultProgress(),
    vehicles,
    garage: [],
    rng: null,
    player: { x: 0, z: 0, wanted: 0, vehicle: null, walker: { x: 0, z: 0, px: 0, pz: 0, vx: 0, vz: 0 } },
    hud: { toast: (t) => toasts.push(t) },
    events: { on: (n, f) => { (handlers[n] || (handlers[n] = [])).push(f); }, emit: (n, a) => { for (const f of handlers[n] || []) f(a); } },
    addVehicle: (v) => { vehicles.push(v); v.mesh = {}; return v; },
    removeVehicle: (v) => { v.removed = true; const i = vehicles.indexOf(v); if (i >= 0) vehicles.splice(i, 1); },
    enterVehicle: (v) => { v.driver = 'player'; game.player.vehicle = v; return true; },
    exitVehicle: () => { const v = game.player.vehicle; if (!v) return false; v.driver = null; game.player.vehicle = null; game.events.emit('exit', v); return true; },
    tryEnterVehicle: (v) => game.enterVehicle(v),
    wallet: {
      owned: [],
      points: 0,
      offer: (key) => ({ key, state: game.wallet.owned.includes(key) ? 'owned' : ['car-baywood-grand', 'car-sedan', 'car-suv', 'car-pickup'].includes(key) ? 'free' : 'short' }),
      spendPoints: (n) => { if (game.wallet.points < n) return false; game.wallet.points -= n; return true; },
    },
    coldOpen: { running: false, ready: () => false },
    story: { active: '' },
    adDay: () => 100,
    toasts,
    ...over,
  };
  game.progress.ads = defaultAds();
  return game;
}
const sit = (game, spec = STARTER_SPEC) => {
  const v = createVehicle(spec, 10, 20, 0.5, null);
  v.starter = true;
  game.addVehicle(v);
  game.enterVehicle(v);
  return v;
};
const run = (game, sys, seconds, each = null) => { for (let i = 0; i < Math.round(seconds * 60); i++) { if (each) each(i); sys.fixedUpdate(DT); } };

test('the opening: the loaned car replaces the starter, is never saved, and goes back when Check-In ends', () => {
  const game = fakeGame();
  const sys = createLoaner(game);
  const old = sit(game);
  assert.equal(sys.opening(), true);
  const car = game.player.vehicle;
  assert.equal(car.spec.id, LOANER_SPEC);
  assert.equal(car.loan, true);
  assert.equal(old.removed, true);
  assert.equal([car.x, car.z, car.heading].join(), '10,20,0.5');
  assert.equal(sys.opening(), false); // once
  // Never saved: a session made now starts over, and the garage list never gets it.
  assert.equal(savable(car), false);
  assert.equal(buildSession(game.player, savable(car) ? car : null, [], 'miami').mode, 'start');
  // The mission runs for five minutes: nothing is taken.
  game.coldOpen.running = true;
  game.story.active = 'A1';
  car.speed = 40;
  run(game, sys, 300);
  assert.equal(game.player.vehicle, car);
  assert.equal(sys.left, Infinity);
  // Parked at the hotel, the result is in.
  car.speed = 0;
  game.coldOpen.running = false;
  game.story.active = '';
  game.events.emit('storyDone', { id: 'A1' });
  run(game, sys, 0.1);
  assert.equal(game.player.vehicle, null);
  assert.equal(sys.loan.phase, PH_NONE);
  assert.equal(car.loanDone, true);
  // The player's own starter stands right behind, in the garage list.
  assert.equal(game.garage.length, 1);
  const own = game.garage[0].vehicle;
  assert.equal(own.spec.id, STARTER_SPEC);
  assert.ok(Math.hypot(own.x - car.x, own.z - car.z) < 13);
  assert.ok(!own.loan);
  assert.equal(game.toasts.at(-1), 'Loan over. Your car is here');
  run(game, sys, 5);
  assert.equal(game.toasts.at(-1), 'Win the Kestrel in Valet Roulette');
  // The car handed back stays shut, and leaves the map once the player is away.
  assert.equal(game.tryEnterVehicle(car), false);
  assert.equal(game.player.vehicle, null);
  assert.equal(game.tryEnterVehicle(own), true);
  game.player.x = car.x + AWAY_M + 5;
  run(game, sys, 0.1);
  assert.equal(car.removed, true);
  // Lent once: a later new game opens in the player's own car.
  assert.equal(game.progress.testdrive.opened, true);
  assert.equal(sys.opening(), false);
  assert.equal(game.player.vehicle.spec.id, STARTER_SPEC);
});

test('the opening stepped aside: a minute more, a limp, and nothing taken until the car stands', () => {
  const game = fakeGame();
  const sys = createLoaner(game);
  sit(game);
  sys.opening();
  const car = game.player.vehicle;
  game.coldOpen.running = true;
  game.story.active = 'A1';
  car.speed = 30;
  run(game, sys, 30);
  game.coldOpen.running = false;
  game.story.active = '';
  game.events.emit('storyQuit', { id: 'A1' });
  run(game, sys, OPENING_AFTER_S - 1);
  assert.equal(game.player.vehicle, car);
  assert.ok(!car.loanLimp);
  run(game, sys, 2);
  assert.equal(car.loanLimp, true);
  assert.equal(game.player.vehicle, car); // still rolling: still the player's to steer
  car.speed = 0.4;
  run(game, sys, 0.1);
  assert.equal(game.player.vehicle, null);
  assert.equal(car.loanLimp, false);
  assert.equal(game.garage[0].vehicle.spec.id, STARTER_SPEC);
});

test('a loaned car wrecked in the opening ends the loan quietly', () => {
  const game = fakeGame();
  const sys = createLoaner(game);
  sit(game);
  sys.opening();
  const car = game.player.vehicle;
  game.coldOpen.running = true;
  game.story.active = 'A1';
  car.wrecked = true;
  run(game, sys, 1);
  assert.equal(sys.loan.phase, PH_NONE);
  assert.equal(game.player.vehicle, car); // the mission handles its wreck as before
  assert.equal(game.toasts.length, 0);
});

test('a limping loaned car gets no drive at speed', () => {
  const v = createVehicle(LOANER_SPEC, 0, 0, 0, null);
  v.driver = 'player';
  v.speed = 30; v.vx = 30;
  v.loanLimp = true;
  stepVehicle(v, { steer: 0, throttle: 1, brake: 0, handbrake: false }, DT, null);
  assert.equal(v.throttle, 0);
  v.loanLimp = false;
  stepVehicle(v, { steer: 0, throttle: 1, brake: 0, handbrake: false }, DT, null);
  assert.equal(v.throttle, 1);
});

test('test drives: the first is free, then points, and the player own car is brought to them', async () => {
  const game = fakeGame();
  const sys = createLoaner(game);
  // The player walked into the showroom; the car they came in stands far away.
  const mine = createVehicle('compact', 500, 500, 0, null);
  game.addVehicle(mine);
  game.garage.push({ spec: 'compact', x: 500, z: 500, heading: 0, vehicle: mine });
  mine.garageEntry = game.garage[0];
  assert.equal(sys.offer('sports').mode, TEST_FREE);
  assert.equal(sys.offer('baywood-grand').mode, ''); // a free starter: nothing to test
  assert.equal(sys.offer('sunchaser').mode, ''); // an achievement car is never lent
  assert.equal(sys.offer('nightheron').mode, '');
  assert.equal(await sys.pay('sports'), TEST_OK);
  const car = sys.begin('sports', 0x123456, 50, 60, 1);
  assert.equal(game.player.vehicle, car);
  assert.equal(car.loan, true);
  assert.equal(car.color, 0x123456);
  assert.equal(savable(car), false);
  assert.equal(sys.offer('compact').mode, ''); // one loan at a time
  car.speed = 25;
  run(game, sys, TEST_DRIVE_S - 1);
  assert.equal(game.player.vehicle, car);
  run(game, sys, 2);
  assert.equal(car.loanLimp, true);
  car.speed = 0;
  car.x = 300; car.z = 300;
  game.player.x = 300; game.player.z = 300;
  run(game, sys, 0.1);
  assert.equal(game.player.vehicle, null);
  assert.ok(Math.hypot(mine.x - 300, mine.z - 300) < 13); // brought round
  assert.equal(game.garage[0].x, mine.x);
  assert.equal(game.garage.length, 1);
  assert.equal(game.toasts.at(-1), 'Test drive over. Your car is here');
  // Walking back into Coral Motors takes the returned car off the curb at once (it blocked the next test drive).
  assert.equal(sys.done, car);
  assert.equal(sys.takeBack(), true);
  assert.equal(car.removed, true);
  assert.equal(sys.done, null);
  assert.equal(sys.takeBack(), false);
  // The second one costs points: refused without them, charged once with them.
  assert.deepEqual({ ...sys.offer('sports') }, { mode: TEST_POINTS, price: 1500 }); // 3% of the price, never above 1,500 (TEST_PRICE_MAX)
  assert.equal(await sys.pay('sports'), TEST_POOR);
  game.wallet.points = 1600;
  assert.equal(await sys.pay('sports'), TEST_OK);
  assert.equal(game.wallet.points, 100);
  // Paid but no room at the door: kept, not charged again.
  assert.equal(sys.offer('sports').mode, TEST_FREE);
  assert.equal(await sys.pay('sports'), TEST_OK);
  assert.equal(game.wallet.points, 100);
  // The app closed before the drive began: the save holds it, so a reload does not ask for the points again.
  assert.equal(game.progress.testdrive.kept, 'sports');
  assert.equal(sanitizeTestDrives(JSON.parse(JSON.stringify(game.progress.testdrive))).kept, 'sports');
  assert.equal(sanitizeTestDrives({ free: [], kept: 'nope' }, ['sports']).kept, '');
  // Stepping out hands it back.
  const again = sys.begin('sports', 0, 50, 60, 1);
  game.exitVehicle();
  run(game, sys, 0.1);
  assert.equal(sys.loan.phase, PH_NONE);
  assert.equal(again.loanDone, true);
  assert.equal(sys.offer('sports').mode, TEST_POINTS);
  assert.equal(await sys.pay('nope'), TEST_NONE);
});

test('test drives for a video: granted once per completed video, nothing for a cancel, never in the testing profile', async () => {
  assert.ok(LIMITS['test-drive'].perDay > 0);
  const game = fakeGame();
  game.ads = createFakeAds([AD_CANCELED, AD_REWARDED]);
  const sys = createLoaner(game);
  useFree(game.progress.testdrive, 'sports');
  assert.equal(sys.offer('sports').mode, TEST_VIDEO);
  assert.equal(await sys.pay('sports'), AD_CANCELED);
  assert.equal(game.progress.ads.used['test-drive'], 0);
  assert.equal(sys.offer('sports').mode, TEST_VIDEO);
  assert.equal(sys.offer('sports', true).mode, TEST_POINTS); // the points price after a video that did not play
  assert.equal(await sys.pay('sports'), TEST_OK);
  assert.equal(game.progress.ads.used['test-drive'], 1);
  assert.ok(sys.begin('sports', 0, 0, 0, 0));
  // Wanted: no video is offered (points still are). The testing profile never sees one.
  const g2 = fakeGame();
  g2.ads = createFakeAds([AD_REWARDED]);
  const s2 = createLoaner(g2);
  useFree(g2.progress.testdrive, 'sports');
  g2.player.wanted = 2;
  assert.equal(s2.offer('sports').mode, TEST_POINTS);
  g2.player.wanted = 0;
  g2.testMode = true;
  assert.equal(s2.offer('sports').mode, TEST_POINTS);
  assert.equal(await s2.pay('sports'), TEST_OK); // free of charge there, as everything is
  // The daily limit.
  const g3 = fakeGame();
  g3.ads = createFakeAds([AD_REWARDED]);
  const s3 = createLoaner(g3);
  useFree(g3.progress.testdrive, 'sports');
  g3.progress.ads.day = 100;
  g3.progress.ads.used['test-drive'] = LIMITS['test-drive'].perDay;
  assert.equal(s3.offer('sports').mode, TEST_POINTS);
});

test('every car on sale has a specification to lend', () => {
  for (const id of CAR_IDS) assert.ok(VEHICLE_SPECS[id], id);
});

// ---- Continue after a reload in a loaned car (D 2026-12-30: no Continue during the opening) ----
test('Continue in the opening car: lent again where it stood for a last minute, never kept, never twice', () => {
  const game = fakeGame();
  const sys = createLoaner(game);
  // The page was reloaded: the player stands where the saved place put them.
  game.player.x = game.player.walker.x = 40;
  game.player.z = game.player.walker.z = -12;
  const car = sys.resume(LOAN_OPENING, 40, -12, 1.2);
  assert.ok(car);
  assert.equal(game.player.vehicle, car);
  assert.equal(car.spec.id, LOANER_SPEC);
  assert.equal(car.loan, true);
  assert.equal([car.x, car.z, car.heading].join(), '40,-12,1.2');
  assert.equal(savable(car), false);
  assert.equal(sys.loan.kind, LOAN_OPENING);
  assert.equal(sys.left, OPENING_AFTER_S);
  assert.equal(game.vehicles.filter((v) => v.loan).length, 1);
  assert.equal(sys.resume(LOAN_OPENING, 40, -12, 1.2), null); // already in it: no second car
  // The car behind the title was the opening's; Continue takes it off the map and the loan moves to the saved place.
  game.player.vehicle = null;
  car.driver = null;
  assert.equal(sys.resume(LOAN_OPENING, 40, -12, 1.2), null); // that car still stands: nothing new
  game.removeVehicle(car);
  const again = sys.resume(LOAN_OPENING, 44, -12, 1.2);
  assert.ok(again && again !== car && again.loan);
  assert.equal(game.player.vehicle, again);
  assert.equal(sys.left, OPENING_AFTER_S);
  assert.equal(game.vehicles.filter((v) => v.loan).length, 1);
  // The minute runs out at a standstill: handed back, the player's own car beside them, lent once.
  again.speed = 0;
  run(game, sys, OPENING_AFTER_S + DUE_MAX_S + 2);
  assert.equal(game.player.vehicle, null);
  assert.equal(again.loanDone, true);
  assert.equal(game.progress.testdrive.opened, true);
  assert.equal(game.garage.length, 1);
  assert.equal(game.garage[0].vehicle.spec.id, STARTER_SPEC);
  assert.equal(game.tryEnterVehicle(again), false);
});

test('Continue after the loan was handed back, or after a test drive: no loaned car, the own car right there', () => {
  for (const kind of [LOAN_OPENING, LOAN_TEST]) {
    const game = fakeGame();
    const sys = createLoaner(game);
    game.progress.testdrive.opened = true; // the opening's car went back before
    const own = sys.resume(kind, 5, 5, 0);
    assert.ok(own, kind);
    assert.ok(!own.loan);
    assert.equal(own.spec.id, STARTER_SPEC);
    assert.equal(game.player.vehicle, null); // standing, the car beside them
    assert.ok(Math.hypot(own.x - 5, own.z - 5) < 25);
    assert.equal(game.vehicles.filter((v) => v.loan).length, 0);
    assert.equal(sys.loan.phase, PH_NONE);
    assert.equal(game.garage.length, 1);
  }
  // A test drive is never lent again, even if the opening's car never went back.
  const game = fakeGame();
  const sys = createLoaner(game);
  const own = sys.resume(LOAN_TEST, 5, 5, 0);
  assert.ok(own && !own.loan);
  assert.equal(game.vehicles.filter((v) => v.loan).length, 0);
});

test('a place saved in a loaned or a mission car is the spot it stands on, and older saves still read', async () => {
  const { createSession } = await import('../src/systems/session.js');
  const { sanitizeSession } = await import('../src/core/garage.js');
  const { placeValid } = await import('../src/core/startplace.js');
  const data = {};
  const store = { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, removeItem: (k) => { delete data[k]; } };
  const mk = () => {
    const game = fakeGame({ city: { map: 'island', nodes: [], spawn: { x: 0, z: 0, heading: 0 } }, collision: null });
    game.player.mode = 'car';
    createSession(game, store);
    return game;
  };
  // The opening's car.
  let game = mk();
  let sys = createLoaner(game);
  sit(game);
  assert.equal(sys.opening(), true);
  let car = game.player.vehicle;
  car.x = 33; car.z = -7; car.heading = 0.25;
  let s = game.snapshotSession();
  assert.equal(s.mode, 'foot');
  assert.equal([s.x, s.z, s.heading, s.loan].join(), '33,-7,0.25,opening');
  assert.equal(s.craft, null);
  assert.equal(s.garage.length, 0); // the loaned car is in no list
  assert.equal(placeValid(s, 'island', null), true); // Continue is offered
  // Through the save file and back.
  assert.equal(sanitizeSession(JSON.parse(JSON.stringify(s))).loan, 'opening');
  // A test drive.
  game = mk();
  sys = createLoaner(game);
  car = sys.begin('sports', 0xff0000, 12, 14, 0);
  assert.ok(car);
  s = game.snapshotSession();
  assert.equal([s.mode, s.x, s.z, s.loan].join(), 'foot,12,14,test');
  // A mission's car: the spot, no loan.
  game = mk();
  const v = sit(game);
  v.starter = false;
  v.storyCraft = true;
  s = game.snapshotSession();
  assert.equal(s.mode, 'foot');
  assert.equal(s.loan, undefined);
  // A wrecked loaned car and a mission's aircraft: back at the start, as before.
  v.wrecked = true;
  assert.equal(game.snapshotSession().mode, 'start');
  // Older saves and hostile values.
  assert.equal(sanitizeSession({ map: 'island', mode: 'foot', x: 1, z: 2, heading: 0 }).loan, undefined);
  assert.equal(sanitizeSession({ map: 'island', mode: 'foot', x: 1, z: 2, heading: 0, loan: 'forever' }).loan, undefined);
  assert.equal(sanitizeSession({ map: 'island', mode: 'start', loan: 'opening' }).loan, undefined);
});
