// Loaned cars in the running game (rules: core/loaner.js). Two loans:
// the opening (a new game's Check-In is driven in Coral Motors' best car,
// handed back where the mission ends) and showroom test drives (the first
// of each model free, then points or one optional rewarded video, asked for
// by a tap in the showroom only).
//
// A loaned car carries `loan` (core/garage.js savable refuses it: never
// saved, never in the garage list). When it goes back the player's own car
// is brought to where they stand, so nobody is left on foot, and the
// loaned car stays parked and locked (`loanDone`) until the player is away.
// Runs with a fake game in node: no DOM, no scene needed.
import { createVehicle, VEHICLE_SPECS } from '../entities/vehicle.js';
import { STARTER_SPEC, carKey, priceOf } from '../core/wallet.js';
import { storyGift } from '../core/story.js';
import { garageAdd, craftRecord, kindOfSpec, specOf } from '../core/garage.js';
import { createNoAds, createRewardLedger, watchForReward, AD_REWARDED, AD_OFF } from '../core/rewarded.js';
import { adOpts, adLeft, videosOn } from './adctx.js';
import {
  LOANER_SPEC, TEST_DRIVE_S, OPENING_AFTER_S, LOAN_OPENING, LOAN_TEST, PH_NONE, PH_OUT, EV_WARN, EV_DUE, EV_BACK, TEST_FREE, TEST_VIDEO, TEST_POINTS,
  defaultTestDrives, testOffer, useFree, createLoan, startLoan, capLoan, clearLoan, stepLoan, clockText,
} from '../core/loaner.js';

export const TEST_OK = 'ok', TEST_POOR = 'poor', TEST_NONE = 'none';
export const AWAY_M = 80; // a car handed back is taken off the map once the player is this far
export const OWN_NEAR_M = 60; // the player's own car this close is left where it stands
// Where the player's own car may stand by the loaned one: m behind it (negative: ahead), tried in the
// same lane first, then a car's width to either side (a full curb, a queue of traffic).
const BEHIND = [7, 9.5, 12, 16, 20, -7, -9.5, -14], ASIDE = [0, 3.4, -3.4];
const NO_CARS = [];

export function createLoaner(game) {
  const ledger = game.adLedger || (game.adLedger = createRewardLedger()); // one video at a time, shared
  if (!game.ads) game.ads = createNoAds();
  const loan = createLoan();
  const OFFER = { mode: '', price: 0 }, FACTS = { onSale: false, owned: false, carPrice: 0, video: false, points: false, busy: false }, LEFT = { left: 0, waitS: 0 };
  const SPOT = { x: 0, z: 0, heading: 0, ok: false };
  const BY = { x: 0, z: 0, heading: 0 }; // a place standing in for a car (resume)
  let car = null; // the loaned car out now
  let done = null; // the one handed back, parked and locked until the player is away
  let half = false; // the halfway line of a test drive was said
  let later = '', laterT = 0; // a second line, said after the first has been read

  const toast = (text, t = 3, kind) => { if (game.hud && game.hud.toast) game.hud.toast(text, t, kind); };
  const saved = () => { if (game.events) game.events.emit('progress'); };
  const records = () => {
    const p = game.progress;
    if (!p) return null;
    if (!p.testdrive || !Array.isArray(p.testdrive.free)) p.testdrive = defaultTestDrives();
    return p.testdrive;
  };
  // A test drive paid for that could not start (no room at the door, the app closed): the next one of that car is
  // free. Kept in the save, so the points or the video are not lost with the tab.
  const kept = () => { const t = records(); return t && typeof t.kept === 'string' ? t.kept : ''; };
  const setKept = (id) => { const t = records(); if (t && t.kept !== id) { t.kept = id; saved(); } };
  // The opening's loan is lent once (kept when it ends, so a reload mid-opening still gets it).
  const opened = () => { const t = records(); return !!(t && t.opened); };
  const setOpened = () => { const t = records(); if (t) t.opened = true; };
  const opening = () => !!(game.coldOpen && game.coldOpen.running);

  // ---- the cars ----
  // The player's car becomes a loaned `specId` where it stands (only ever at a standstill, before play).
  function swapIn(specId, starter) {
    const p = game.player, old = p && p.vehicle;
    if (!old || old.kind !== 'car' || !VEHICLE_SPECS[specId] || !game.addVehicle || !game.removeVehicle) return null;
    const v = createVehicle(specId, old.x, old.z, old.heading, null);
    v.loan = true;
    if (starter) v.starter = true;
    old.driver = null;
    p.vehicle = null;
    game.removeVehicle(old);
    game.addVehicle(v);
    if (game.enterVehicle) game.enterVehicle(v);
    else { v.driver = 'player'; p.vehicle = v; }
    return v;
  }

  // A free place for a car behind (or ahead of) `v`, into SPOT.
  function spotBy(v) {
    const c = Math.cos(v.heading), s = Math.sin(v.heading);
    const vs = game.vehicles || NO_CARS;
    SPOT.ok = false;
    SPOT.heading = v.heading;
    for (const side of ASIDE) {
      for (const off of BEHIND) {
        const x = v.x - c * off - s * side, z = v.z - s * off + c * side;
        let free = true;
        for (let i = 0; i < vs.length && free; i++) if (vs[i] !== v && !vs[i].removed && Math.hypot(vs[i].x - x, vs[i].z - z) < 4.5) free = false;
        if (free && game.collision && game.collision.resolveCircle && game.collision.resolveCircle(x, z, 1.4).hit) free = false;
        if (free) { SPOT.x = x; SPOT.z = z; SPOT.ok = true; return true; }
      }
    }
    return false;
  }

  // The player's own car comes to the loaned car: the one they left last, or a starter. Returns it (or null).
  function bringOwn(by) {
    const p = game.player, list = game.garage || NO_CARS;
    let own = null;
    for (let i = 0; i < list.length && !own; i++) {
      const v = list[i].vehicle;
      if (v && !v.removed && !v.wrecked && !v.driver && v.kind === 'car' && !v.loan) own = v;
    }
    if (own && Math.hypot(own.x - p.x, own.z - p.z) < OWN_NEAR_M) return own;
    if (!spotBy(by)) return own;
    if (own) {
      own.x = own.px = SPOT.x;
      own.z = own.pz = SPOT.z;
      own.heading = own.pheading = SPOT.heading;
      own.vx = own.vz = own.speed = 0;
      const e = own.garageEntry;
      if (e) { e.x = SPOT.x; e.z = SPOT.z; e.heading = SPOT.heading; }
      return own;
    }
    if (!game.addVehicle) return null;
    const fav = game.favoriteCar ? game.favoriteCar() : null;
    const favOk = !!(fav && specOf(fav.spec) && kindOfSpec(fav.spec) === 'car');
    const v = createVehicle(favOk ? fav.spec : STARTER_SPEC, SPOT.x, SPOT.z, SPOT.heading, game.rng || null);
    if (favOk && typeof fav.color === 'number') v.color = fav.color;
    game.addVehicle(v);
    if (game.garage) {
      garageAdd(game.garage, craftRecord(v));
      const e = game.garage[0];
      if (e && e.spec === v.spec.id) { e.vehicle = v; v.garageEntry = e; }
    }
    return v;
  }

  // The loaned car goes back: parked and locked where it stands, the player beside their own car.
  function handBack() {
    const p = game.player, v = car, kind = loan.kind;
    if (kind === LOAN_OPENING) setOpened();
    clearLoan(loan);
    car = null;
    if (!v) return;
    v.loanLimp = false;
    v.loanDone = true;
    const gone = !!(v.removed || v.wrecked);
    if (!gone) {
      v.vx = v.vz = v.speed = 0;
      if (v.controls) { v.controls.throttle = 0; v.controls.brake = 1; v.controls.handbrake = true; }
    }
    // The tutorial paid a car and put it in the bay as the loaned one left (systems/storyslice.js): that is the player's car now.
    const prize = kind === LOAN_OPENING && game.storySlice ? game.storySlice.keyCar : null;
    const own = prize || (gone && p.vehicle !== v ? null : bringOwn(v));
    if (p.vehicle === v) {
      if (!(game.exitVehicle && game.exitVehicle()) && p.vehicle === v) {
        // No room to step out: stand where the car is.
        v.driver = null;
        p.vehicle = null;
        if (p.walker) { p.walker.x = p.walker.px = v.x; p.walker.z = p.walker.pz = v.z; p.walker.vx = p.walker.vz = 0; }
        if (game.setPlayerMode) game.setPlayerMode('foot');
      }
    }
    if (!gone) done = v;
    // The player turns to their own car (it was brought round behind them): the camera shows it at once.
    const w = p.walker;
    if (own && w && !p.vehicle) {
      w.heading = w.pheading = Math.atan2(own.z - w.z, own.x - w.x);
      p.heading = w.heading;
      if (game.snapCam) game.snapCam();
    }
    // Two short lines (a long one is cut off on a phone): what happened, then where the car can be had.
    if (prize) { if (game.snapshotSession) game.snapshotSession(); saved(); return; } // the story says the rest
    toast((kind === LOAN_OPENING ? 'Loan over. ' : 'Test drive over. ') + (own ? 'Your car is here' : 'Take any car you like'), 4, 'hint');
    // A car the story gives says so (nobody saves 30,000 points for a gift three missions away).
    const gift = storyGift(carKey(v.spec.id));
    later = gift ? 'Win the ' + v.spec.label + ' in ' + gift : 'Earn the ' + v.spec.label + ' at Coral Motors';
    laterT = 4.2;
    if (own && game.map && game.map.setWaypoint && Math.hypot(own.x - p.x, own.z - p.z) > 15) game.map.setWaypoint({ x: own.x, z: own.z, label: 'Your ' + own.spec.label });
    if (game.snapshotSession) game.snapshotSession();
    saved();
  }

  // A handed back car stays shut.
  if (typeof game.tryEnterVehicle === 'function') {
    const enter = game.tryEnterVehicle;
    game.tryEnterVehicle = (v) => {
      if (v && v.loanDone && !v.driver) { toast('Returned to Coral Motors', 2.5); return false; }
      return enter(v);
    };
  }

  if (game.events && game.events.on) {
    // The opening mission ended: with a result the car goes back where it parked, stepped aside it has a minute more.
    game.events.on('storyDone', (e) => { if (e && e.id === 'A1' && loan.kind === LOAN_OPENING) capLoan(loan, 0); });
    game.events.on('storyQuit', (e) => { if (e && e.id === 'A1' && loan.kind === LOAN_OPENING) capLoan(loan, OPENING_AFTER_S); });
  }

  const sys = {
    name: 'loaner',
    get loan() { return loan; },
    get car() { return car; },
    get done() { return done; },
    /** Seconds left on the loan out now (Infinity while the opening mission holds the clock), 0 with none. */
    get left() { return loan.phase === PH_NONE ? 0 : loan.left; },

    /**
     * A new game's opening is about to play (systems/storyslice.js coldOpen.prepare):
     * the car the player sits in becomes the loaned one. Safe to call again.
     */
    opening() {
      const p = game.player;
      if (!p || !p.vehicle || loan.phase !== PH_NONE || opened()) return false;
      const v = p.vehicle.loan && p.vehicle.spec.id === LOANER_SPEC ? p.vehicle : swapIn(LOANER_SPEC, false);
      if (!v) return false;
      v.starter = false;
      car = v;
      if (done === v) done = null;
      startLoan(loan, LOAN_OPENING, LOANER_SPEC, Infinity);
      return true;
    },

    /**
     * The car handed back goes now (the player walked back into Coral Motors, or a new drive starts):
     * it stood locked at the curb until the player was far away, in the way of the next car.
     */
    takeBack() {
      if (!done) return false;
      if (!done.removed && !done.driver && game.removeVehicle) game.removeVehicle(done);
      done = null;
      return true;
    },

    /** What a test drive of `specId` costs now: { mode: ''|'free'|'video'|'points', price }. `points`: the points price was asked for. */
    offer(specId, points = false, out = OFFER) {
      const key = carKey(specId);
      const o = game.wallet && typeof game.wallet.offer === 'function' ? game.wallet.offer(key) : null;
      FACTS.onSale = !!VEHICLE_SPECS[specId] && priceOf(key) > 0 && !!o && o.state !== 'locked';
      FACTS.owned = !!o && (o.state === 'owned' || o.state === 'free');
      FACTS.carPrice = priceOf(key);
      FACTS.busy = loan.phase !== PH_NONE;
      FACTS.points = !!points;
      FACTS.video = false;
      if (videosOn(game) && !(game.player && game.player.wanted > 0)) {
        adLeft(game, 'test-drive', LEFT);
        FACTS.video = LEFT.left > 0 && !(LEFT.waitS > 0);
      }
      testOffer(records(), specId, FACTS, out);
      if (out.mode && kept() === specId) { out.mode = TEST_FREE; out.price = 0; }
      return out;
    },

    /**
     * Pays for a test drive of `specId` the way offer() names (free, one
     * video, or points). Resolves TEST_OK when the drive is paid for (then
     * call begin), TEST_POOR, TEST_NONE or an AD_ code. Nothing is charged
     * and no free drive is used unless it resolves TEST_OK.
     */
    pay(specId, points = false) {
      const o = sys.offer(specId, points, { mode: '', price: 0 });
      if (!o.mode) return Promise.resolve(TEST_NONE);
      if (kept() === specId) return Promise.resolve(TEST_OK);
      const keep = (r) => { if (r === TEST_OK) setKept(specId); return r; };
      if (o.mode === TEST_FREE) {
        useFree(records(), specId);
        saved();
        return Promise.resolve(keep(TEST_OK));
      }
      if (o.mode === TEST_POINTS) {
        if (game.testMode) return Promise.resolve(keep(TEST_OK));
        if (!game.wallet || !game.wallet.spendPoints || !game.wallet.spendPoints(o.price, 'Test drive')) return Promise.resolve(TEST_POOR);
        saved();
        return Promise.resolve(keep(TEST_OK));
      }
      if (o.mode !== TEST_VIDEO) return Promise.resolve(AD_OFF);
      let paid = false;
      const blocked = !!game.testMode || !!(game.player && game.player.wanted > 0);
      return watchForReward(ledger, game.ads, 'test-drive', () => { paid = true; saved(); }, blocked, adOpts(game))
        .then((r) => (r === AD_REWARDED && paid ? keep(TEST_OK) : r));
    },

    /** The paid test drive starts: the car stands at (x, z) and the player sits in it. Returns the car, or null. */
    begin(specId, color, x, z, heading) {
      const p = game.player;
      if (loan.phase !== PH_NONE || !p || p.vehicle || !VEHICLE_SPECS[specId] || !game.addVehicle || !game.enterVehicle) return null;
      const v = createVehicle(specId, x, z, heading, null);
      if (typeof color === 'number') v.color = color;
      v.loan = true;
      game.addVehicle(v);
      if (!game.enterVehicle(v)) { game.removeVehicle(v); return null; }
      car = v;
      setKept('');
      half = false;
      startLoan(loan, LOAN_TEST, specId, TEST_DRIVE_S);
      toast('Test drive: ' + clockText(TEST_DRIVE_S) + '. Step out to hand it back', 4, 'hint');
      return v;
    },

    /**
     * Continue, at a place saved in a loaned car (systems/session.js): the player stands at (x, z).
     * The opening's car, if it was never handed back, is lent again where it stood for its last
     * minute (the mission holds the clock if it is running); it is still never saved or kept. Any
     * other loan is over: the player's own car is brought beside them. Returns the car, or null.
     */
    resume(kind, x, z, heading) {
      const p = game.player;
      if (!p || p.vehicle) return null;
      if (loan.phase !== PH_NONE) {
        // The car behind the title was the opening's and Continue took it off the map: that loan moves here.
        if (loan.kind !== LOAN_OPENING || (car && !car.removed)) return null;
        clearLoan(loan);
        car = null;
      }
      if (kind === LOAN_OPENING && !opened() && VEHICLE_SPECS[LOANER_SPEC] && game.addVehicle && game.enterVehicle) {
        const v = createVehicle(LOANER_SPEC, x, z, heading, null);
        v.loan = true;
        game.addVehicle(v);
        if (game.enterVehicle(v)) {
          car = v;
          startLoan(loan, LOAN_OPENING, LOANER_SPEC, OPENING_AFTER_S);
          return v;
        }
        if (game.removeVehicle) game.removeVehicle(v);
      }
      BY.x = x;
      BY.z = z;
      BY.heading = heading;
      return bringOwn(BY);
    },

    // Runs while paused too: the title's car of a new game is the opening's (no swap seen at Play).
    always() {
      const p = game.player, v = p && p.vehicle;
      // Only behind a first title screen (Start then makes the opening's car): a page that starts straight
      // into play, a save to continue and a player who had the loan all keep the starter.
      if (v && v.starter && !v.loan && game.titleCam && game.titleCam.active && !opened() && !(game.progress && game.progress.session) && game.coldOpen && game.coldOpen.ready && game.coldOpen.ready()) swapIn(LOANER_SPEC, true);
    },

    fixedUpdate(dt) {
      const p = game.player;
      if (laterT > 0 && (laterT -= dt) <= 0) { toast(later, 4, 'hint'); later = ''; }
      if (done) {
        if (done.removed || done.driver) done = null;
        else if (p && Math.hypot(done.x - p.x, done.z - p.z) > AWAY_M) { if (game.removeVehicle) game.removeVehicle(done); done = null; }
      }
      // A loaned car driven with no loan behind it (a start that skipped the opening): it is the opening's, on its last minute.
      if (loan.phase === PH_NONE && p && p.vehicle && p.vehicle.loan && !p.vehicle.loanDone && Math.abs(p.vehicle.speed || 0) > 3) {
        car = p.vehicle;
        car.starter = false;
        startLoan(loan, LOAN_OPENING, car.spec.id, OPENING_AFTER_S);
      }
      if (loan.phase === PH_NONE || !p) return;
      const hold = loan.kind === LOAN_OPENING && opening();
      // The opening's car with no mission behind it (a load, a start that failed): a minute, like a mission stepped aside.
      if (loan.kind === LOAN_OPENING && !hold && loan.phase === PH_OUT && loan.left > OPENING_AFTER_S && !(game.story && game.story.active === 'A1')) capLoan(loan, OPENING_AFTER_S);
      const gone = !car || car.removed || car.wrecked;
      // Mid mission in a wreck or another car: the loan just ends, the mission goes on as it always did.
      if (hold && (gone || p.vehicle !== car)) {
        if (gone) { if (car) { car.loanDone = true; car.loanLimp = false; } car = null; clearLoan(loan); setOpened(); saved(); }
        return;
      }
      const ev = stepLoan(loan, dt, p.vehicle === car, car ? car.speed || 0 : 0, hold, gone);
      if (ev === EV_BACK) { handBack(); return; }
      if (ev === EV_DUE) {
        car.loanLimp = true;
        toast('Time is up: pull over to hand it back', 4, 'hint');
      } else if (ev === EV_WARN) toast(clockText(loan.left) + ' left: find a place to pull over', 3, 'hint');
      else if (loan.kind === LOAN_TEST && !half && loan.left <= TEST_DRIVE_S / 2) { half = true; toast(clockText(loan.left) + ' left on the test drive', 2, 'hint'); }
    },
  };
  game.loaner = sys;
  return sys;
}

export { TEST_FREE, TEST_VIDEO, TEST_POINTS, LOANER_SPEC };
