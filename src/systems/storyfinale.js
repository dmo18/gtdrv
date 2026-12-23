// The finale (docs/DESIGN_PLAY.md 2.4 rows A4 and A5, package 14) in the
// running game, laid over the story table with game.story.register (the
// pattern of systems/storychainf.js). The data, the places and the pure
// rules are src/world/sbfinale.js; this file runs the cars, the boats and
// the helicopter, and also:
//   - Marla's phone taunts after the first finish of A3, A4 and each chain's
//     last mission (a toast a few seconds after the result card);
//   - the nightly fireworks over Lummus Park at 9 (game.daynight.onHour),
//     once C4 or A5 is done: tinted puffs of render/combatfx.js (the paint
//     bomb's burst), no new effect and no new shader program.
//
//   A4  Oda's car at Club Undertow; the cash van and two escorts ahead of it
//       on a fixed line north on Collins (real cars in game.vehicles, put on
//       the line each step: the player can ram them); three rams (counted
//       from vehicleCrash) and the van pulls over smoking at half health; the
//       van to Lummus Landing with three stars. The convoy past 23rd: back at
//       the ambush. The van wrecked: back at the take-over, the van at half.
//   A5  act 1 Oda's car at Collins and 23rd; Marla's violet car up the curb
//       lane to the Grand Crescent past the Anchors' roadblock (two vans),
//       Pip's tow truck across 26th, Kip's fireworks and Nia's flashes along
//       the way; caught once she stops and the player is near. Act 2 Toad's
//       helicopter on the sand; her speedboat out to sea; followed to her
//       yacht. Brine's speedboat waits: over it, the player drops in (Toad
//       flies the helicopter off). Act 3: three rams on the yacht before the
//       last buoy. She goes into the sea.
//
// Without a scene nothing is drawn (the cars and boats get meshes from
// game.addVehicle in the game); without game.enterVehicle the player is put
// in a craft by hand (node tests: test/finale.test.js).
import {
  ODA4, A5L, TAUNTS, TAUNT_DELAY, ANCHOR_VIOLET, TANGERINE, BRINE_GREEN, TOAD_BLUE, TOW_YELLOW, FLASH_WHITE,
  A4_HOUR, A4_CAR, VAN_SPEC, ESCORT_SPEC, A4_PACE, VAN_LEFT, PULL_S, PULL_SIDE, A4_STARS, A4_PASSED, A4_WRECK,
  ramsNeed, a4RamLine, ramCounts, convoyStart, a4Stages, a4Places,
  A5_CAR, LIMO_SPEC, LIMO_PACE, LIMO_AHEAD, LIMO_GO, LIMO_GO_S, CATCH_R, CATCH_S, LIMO_LOSE, A5_HELI,
  BOAT_PACE, FOLLOW_R, FOLLOW_LOSE, YACHT_SPEC, YACHT_PACE, YACHT_RAM_MIN, YACHT_RAM_COOL,
  A5_LIMO_AWAY, A5_BOAT_AWAY, A5_BUOY,
  yachtLine, yachtNeed, loseStep, overBoat, a5Stages, a5Places,
  FIRE_HOUR, FIRE_PLACE, FIRE_OUT, fireworksEarned, createShow, startShow, showStep,
} from '../world/sbfinale.js';
import { pointAt } from '../world/sbchainf.js';
import { resolvePlace } from '../world/storyplaces.js';
import { resetHeat, MAX_HEAT } from '../core/heat.js';
import { createRng } from '../core/rng.js';
import { createVehicle } from '../entities/vehicle.js';
import { createBoat } from '../entities/boat.js';
import { createAircraft } from '../entities/aircraft.js';

const STEP = 1 / 60;
const CLEAR_EVERY = 30; // steps between traffic clears round the scripted cars
const CLEAR_R = 40; // m
const FIRE_SEED = 21021; // the fireworks' own stream
const CAST_SHOW = 4; // s of Kip's fireworks at each mark of act 1

export function createStoryFinale(game) {
  const story = game.story;
  const city = game.city;
  const on = !!(story && story.on && city);
  const P4 = on ? a4Places(city) : null;
  const P5 = on ? a5Places(city) : null;
  const toast = (t, s = 3) => { if (game.hud && game.hud.toast) game.hud.toast(t, s, 'info'); };
  const heatOf = () => (game.police && game.police.heat ? game.police.heat : null);
  const report = (where, e) => { if (game.errors && game.errors.report) game.errors.report('storyfinale.' + where, e); };
  const clearNear = (x, z, r) => { if (game.traffic && game.traffic.clearNear) game.traffic.clearNear(x, z, r); };
  const emit = (n, p) => { if (game.events && game.events.emit) game.events.emit(n, p); };

  // ---- run state ----
  let mine = '', stageKey = '', tick = 0, lineShown = '';
  const PT = { x: 0, z: 0, heading: 0 };
  const stats = { rams: 0, pulled: 0, delivered: 0, caught: 0, followed: 0, dropped: 0, yachtRams: 0, splash: 0, flashes: 0, fires: 0, bursts: 0, taunts: 0, shows: 0 };
  const own = []; // story vehicles made here (removed at the end unless the player drives one)

  function addCraft(make, spec, x, z, h, color) {
    let v;
    try { v = make(spec, x, z, h, null); } catch (e) { report('make', e); return null; }
    if (color >= 0) v.color = color;
    v.home = { craft: v }; // not swept away
    v.encounter = true; // systems/events.js clearAhead leaves it
    v.storyCraft = true;
    if (game.addVehicle) game.addVehicle(v);
    else if (game.vehicles) game.vehicles.push(v);
    own.push(v);
    return v;
  }
  function drop(v) {
    if (!v || v.removed) return;
    const i = own.indexOf(v);
    if (i >= 0) own.splice(i, 1);
    if (game.player.vehicle === v) { v.home = null; return; }
    if (game.removeVehicle) game.removeVehicle(v);
    else { v.removed = true; const k = game.vehicles ? game.vehicles.indexOf(v) : -1; if (k >= 0) game.vehicles.splice(k, 1); }
  }
  // A scripted craft on its line at `s` m, moving at `speed` (put there each step; it stays in game.vehicles so it can be rammed).
  function placeKin(v, L, s, speed, side = 0, snap = false) {
    pointAt(L, s, PT);
    const h = PT.heading;
    v.x = PT.x - Math.sin(h) * side; v.z = PT.z + Math.cos(h) * side; v.heading = h;
    if (snap) { v.px = v.x; v.pz = v.z; v.pheading = h; }
    v.vx = Math.cos(h) * speed; v.vz = Math.sin(h) * speed; v.speed = speed; v.yawRate = 0;
    v.asleep = speed === 0 && v.kind === 'car';
    v.meshDirty = true;
  }
  function setLine(t) {
    if (t === lineShown) return;
    lineShown = t;
    if (game.hud && game.hud.setEvent) game.hud.setEvent(t);
  }
  function raiseHeat(level) {
    const h = heatOf();
    if (!h) return;
    resetHeat(h);
    h.level = level - 1;
    h.points = 1;
    h.ceiling = level;
  }
  function putIn(v) {
    const p = game.player;
    if (!v || p.vehicle === v) return !!v;
    if (game.enterVehicle && game.enterVehicle(v)) return true;
    if (!game.enterVehicle) { v.driver = 'player'; p.vehicle = v; p.mode = v.kind; return true; }
    return false;
  }
  function leave() {
    const p = game.player, v = p.vehicle;
    if (!v) return;
    v.driver = null;
    p.vehicle = null;
    if (game.setPlayerMode) game.setPlayerMode('foot');
    else p.mode = 'foot';
    if (game.events && game.events.emit) game.events.emit('exit', v);
  }
  // A puff in a color (the paint bomb's burst of render/combatfx.js), with no damage and no source.
  function puff(x, y, z, color) {
    emit('explosion', { x, y, z, radius: 1, puff: true, paint: color, firework: true });
  }
  const veh = () => game.player.vehicle;

  // ---- A4 Counting Night ----
  let a4Car = null, van = null;
  const escorts = [null, null];
  const conv = new Float64Array(3); // van, escort 1, escort 2: meters along the line
  let rams = 0, lastRam = -1e9, pulled = false, pullT = 0, vanGo = false;
  const pullFrom = { x: 0, z: 0, heading: 0 };
  function a4Spawn() {
    if (!P4) return;
    const L = P4.line;
    convoyStart(P4.vanS, conv);
    for (let i = 0; i < 3; i++) {
      pointAt(L, conv[i], PT);
      clearNear(PT.x, PT.z, 10);
    }
    if (!van || van.removed || van.wrecked) { drop(van); van = addCraft(createVehicle, VAN_SPEC, 0, 0, 0, ANCHOR_VIOLET); }
    for (let k = 0; k < 2; k++) if (!escorts[k] || escorts[k].removed || escorts[k].wrecked) { drop(escorts[k]); escorts[k] = addCraft(createVehicle, ESCORT_SPEC, 0, 0, 0, ANCHOR_VIOLET); }
    if (van && van.spec && van.spec.health > 0) van.health = van.spec.health;
    if (van) { van.onFire = false; van.burning = undefined; }
    rams = 0; lastRam = -1e9; pulled = false; pullT = 0; vanGo = false;
    placeConvoy(0, true);
  }
  function placeConvoy(speed, snap) {
    if (van && !pulled) placeKin(van, P4.line, conv[0], speed, 0, snap);
    for (let k = 0; k < 2; k++) if (escorts[k] && !escorts[k].removed) placeKin(escorts[k], P4.line, conv[k + 1], speed, 0, snap);
  }
  function enterA4(index, retry, run, s) {
    const k = s.key;
    if (index === 0 && !retry) {
      if (game.daynight && game.daynight.setHour) game.daynight.setHour(A4_HOUR);
      const c = P4.car;
      clearNear(c.x, c.z, 12);
      drop(a4Car);
      a4Car = addCraft(createVehicle, A4_CAR, c.x, c.z, c.heading, TANGERINE);
      a4Spawn();
      toast(ODA4.a4);
      return;
    }
    if (k === 'ram') {
      if (retry) a4Spawn();
      s.text = a4RamLine(0, ramsNeed(run.ease));
      if (!retry) toast(ODA4.roll, 2);
    } else if (k === 'take') {
      if (retry) {
        // Back at the take-over: the van where it stopped, at half health.
        const h = heatOf();
        if (h) resetHeat(h);
        if (!van || van.removed || van.wrecked) { drop(van); van = addCraft(createVehicle, VAN_SPEC, pullFrom.x, pullFrom.z, pullFrom.heading, ANCHOR_VIOLET); }
        if (van) {
          van.x = van.px = pullFrom.x; van.z = van.pz = pullFrom.z; van.heading = van.pheading = pullFrom.heading;
          van.vx = van.vz = 0; van.speed = 0; van.yawRate = 0; van.driver = null;
          van.onFire = false; van.burning = undefined;
          if (van.spec && van.spec.health > 0) van.health = van.spec.health * VAN_LEFT;
        }
      } else toast(ODA4.stop, 2.5);
    } else if (k === 'pier') {
      raiseHeat(A4_STARS);
      toast(ODA4.take, 2.5);
    }
  }
  function snapA4(W, run, s) {
    const k = s.key;
    if (k === 'board') { W.beat = !!a4Car && veh() === a4Car; return; }
    if (k === 'ram') {
      const v = veh();
      W.inCraft = !!v && v.kind === 'car' && !v.wrecked;
      if (!vanGo && v && Math.hypot(v.x - van.x, v.z - van.z) < 160) vanGo = true;
      const pace = vanGo ? A4_PACE * run.ease : 0;
      if (!pulled) {
        for (let i = 0; i < 3; i++) conv[i] += pace * STEP;
        placeConvoy(pace, false);
        if (tick % CLEAR_EVERY === 0) clearNear(van.x, van.z, CLEAR_R);
        if (conv[0] >= P4.stopS) { W.busted = true; s.failText = A4_PASSED; return; }
      } else {
        // The escorts drive on; the van pulls to the curb.
        for (let i = 1; i < 3; i++) conv[i] += A4_PACE * STEP;
        placeConvoy(A4_PACE, false);
        pullT += STEP;
        const t = Math.min(1, pullT / PULL_S);
        const sp = (1 - t) * A4_PACE * 0.6;
        placeKin(van, P4.line, conv[0] + t * 6, sp, PULL_SIDE * t, false);
        if (t >= 1) {
          van.speed = 0; van.vx = van.vz = 0;
          pullFrom.x = van.x; pullFrom.z = van.z; pullFrom.heading = van.heading;
          W.beat = true;
        }
      }
      const need = ramsNeed(run.ease);
      const t = a4RamLine(rams, need);
      if (t !== s.text) { s.text = t; setLine(t); }
      return;
    }
    if (k === 'take') {
      for (let i = 1; i < 3; i++) if (escorts[i - 1] && !escorts[i - 1].removed) { conv[i] += A4_PACE * STEP; placeKin(escorts[i - 1], P4.line, conv[i], A4_PACE, 0, false); }
      W.beat = !!van && veh() === van && !van.wrecked;
      return;
    }
    if (k === 'pier') {
      const h = heatOf();
      if (h && h.level > 0) h.ceiling = A4_STARS;
      W.inCraft = !!van && veh() === van && !van.wrecked && !van.removed;
      W.cargo = !!van && !van.wrecked && !van.removed;
      s.failText = A4_WRECK;
    }
  }
  function onRamA4(a, b, st) {
    if (mine !== 'A4' || stageKey !== 'ram' || pulled || !van) return;
    const v = veh();
    if (!v || (a !== v && b !== v)) return;
    const o = a === v ? b : a;
    if (o !== van) return;
    const now = game.time || 0;
    if (!ramCounts(st, now - lastRam)) return;
    lastRam = now;
    rams++; stats.rams++;
    const run = story.run, need = ramsNeed(run ? run.ease : 1);
    // Every ram takes a share of the van's health, down to half after the last one (it smokes).
    const full = (van.spec && van.spec.health) || 1000;
    van.health = Math.max(full * VAN_LEFT, full * (1 - (1 - VAN_LEFT) * Math.min(rams, need) / need));
    if (rams >= need) { pulled = true; pullT = 0; stats.pulled++; } else toast(ODA4.ram, 1.5);
  }

  // ---- A5 High Tide ----
  let a5Car = null, limo = null, heli = null, mboat = null, yacht = null, bboat = null, tow = null;
  const block = [];
  let limoS = 0, limoGo = false, limoStop = false, catchT = 0, castFlash = 0, castFire = 0;
  let boatS = 0, boatGo = false, yachtS = 0, yRams = 0, lastYRam = -1e9;
  const lose = { t: 0 };
  function a5Cast() {
    // The roadblock vans and Pip's tow truck stand still (asleep: real solids).
    if (!block.length) for (const b of P5.block) { clearNear(b.x, b.z, 6); const v = addCraft(createVehicle, VAN_SPEC, b.x, b.z, b.heading, ANCHOR_VIOLET); if (v) { v.asleep = true; block.push(v); } }
    if (!tow && P5.tow) { clearNear(P5.tow.x, P5.tow.z, 8); tow = addCraft(createVehicle, 'towtruck', P5.tow.x, P5.tow.z, P5.tow.heading + Math.PI / 2, TOW_YELLOW); if (tow) tow.asleep = true; }
  }
  function limoReset() {
    if (!limo || limo.removed || limo.wrecked) { drop(limo); limo = addCraft(createVehicle, LIMO_SPEC, 0, 0, 0, ANCHOR_VIOLET); }
    limoS = LIMO_AHEAD; limoGo = false; limoStop = false; catchT = 0; castFlash = 0; castFire = 0;
    pointAt(P5.limo, limoS, PT);
    clearNear(PT.x, PT.z, 10);
    if (limo) placeKin(limo, P5.limo, limoS, 0, 0, true);
  }
  function boatsReset(withYacht) {
    if (!mboat || mboat.removed || mboat.wrecked) { drop(mboat); mboat = addCraft(createBoat, 'speedboat', 0, 0, 0, ANCHOR_VIOLET); }
    boatS = 0; boatGo = false;
    if (mboat) placeKin(mboat, P5.boat, 0, 0, 0, true);
    if (withYacht) {
      if (!yacht || yacht.removed || yacht.wrecked) { drop(yacht); yacht = addCraft(createBoat, YACHT_SPEC, 0, 0, 0, ANCHOR_VIOLET); }
      yachtS = 0; yRams = 0; lastYRam = -1e9;
      if (yacht) placeKin(yacht, P5.yacht, 0, 0, 0, true);
    }
  }
  function brineBoat() {
    if (!bboat || bboat.removed || bboat.wrecked) { drop(bboat); bboat = addCraft(createBoat, 'speedboat', P5.brine.x, P5.brine.z, P5.brine.heading, BRINE_GREEN); }
    return bboat;
  }
  function heliReady() {
    if (heli && !heli.removed && !heli.wrecked) return heli;
    drop(heli);
    clearNear(P5.heli.x, P5.heli.z, 12);
    heli = addCraft(createAircraft, A5_HELI, P5.heli.x, P5.heli.z, P5.heli.heading, TOAD_BLUE);
    return heli;
  }
  function enterA5(index, retry, run, s) {
    const k = s.key;
    if (index === 0 && !retry) {
      const c = P5.start;
      clearNear(c.x, c.z, 12);
      drop(a5Car);
      a5Car = addCraft(createVehicle, A5_CAR, c.x, c.z, c.heading, TANGERINE);
      a5Cast();
      limoReset();
      toast(A5L.a5);
      return;
    }
    lose.t = 0;
    if (k === 'limo') {
      if (retry) limoReset();
      else toast(A5L.roll, 2);
    } else if (k === 'heli') {
      // Act 2 starts clean: the stars from the limo chase would bust the
      // player on the walk to the copter (each act stands on its own, 2.4).
      const h = heatOf();
      if (h) { resetHeat(h, 3); if (game.player) game.player.wanted = 0; }
      heliReady();
      boatsReset(true);
      if (!retry) toast(A5L.heli, 2.5);
    } else if (k === 'follow') {
      if (retry) boatsReset(true);
      adoptHeli();
      if (!retry) toast(A5L.boat, 2);
    } else if (k === 'drop') {
      brineBoat();
      if (!retry) toast(A5L.brine, 2.5);
    } else if (k === 'yacht') {
      const b = veh();
      if (b && b.kind === 'boat' && b !== bboat) bboat = b;
      if (retry) { yachtS = 0; yRams = 0; lastYRam = -1e9; if (yacht && !yacht.removed) placeKin(yacht, P5.yacht, 0, 0, 0, true); else boatsReset(true); }
      s.text = yachtLine(0, yachtNeed(run.ease));
      if (!retry) toast(A5L.yacht, 2);
    } else if (k === 'sea') {
      stats.splash++;
      if (yacht) { yacht.speed = 0; yacht.vx = yacht.vz = 0; puff(yacht.x + 6, 0.5, yacht.z, FLASH_WHITE); }
      startShow(cast, 6);
      castAt.x = yacht ? yacht.x : 0; castAt.z = yacht ? yacht.z : 0;
      toast(A5L.sea, 3);
    }
  }
  function adoptHeli() {
    const v = veh();
    if (v && v.kind === 'heli' && v !== heli && v.spec && v.spec.id === A5_HELI) { if (heli) heli.home = null; heli = v; heli.home = { craft: heli }; }
  }
  function snapA5(W, run, s) {
    const k = s.key, v = veh();
    if (k === 'board') { W.beat = !!a5Car && v === a5Car; return; }
    if (k === 'limo') {
      W.inCraft = !!v && v.kind === 'car' && !v.wrecked;
      const dx = v ? v.x - limo.x : 1e9, dz = v ? v.z - limo.z : 1e9, d = Math.sqrt(dx * dx + dz * dz);
      if (!limoGo && (d < LIMO_GO + LIMO_AHEAD || run.ss * STEP > LIMO_GO_S)) limoGo = true;
      if (limoGo && !limoStop) {
        const pace = LIMO_PACE * run.ease;
        limoS = Math.min(P5.limo.total, limoS + pace * STEP);
        placeKin(limo, P5.limo, limoS, pace, 0, false);
        if (limoS >= P5.limo.total - 0.01) { limoStop = true; limo.speed = 0; limo.vx = limo.vz = 0; toast(A5L.hotel, 2); }
        if (tick % CLEAR_EVERY === 0) clearNear(limo.x + Math.cos(limo.heading) * 30, limo.z + Math.sin(limo.heading) * 30, CLEAR_R);
        // The cast along the way.
        if (castFlash < P5.flashes.length && limoS >= P5.flashes[castFlash]) {
          castFlash++; stats.flashes++;
          puff(limo.x - Math.sin(limo.heading) * 9, 1.6, limo.z + Math.cos(limo.heading) * 9, FLASH_WHITE);
          if (castFlash === 1) toast(A5L.nia, 2);
        }
        if (castFire < P5.fires.length && limoS >= P5.fires[castFire]) {
          castFire++; stats.fires++;
          castAt.x = limo.x; castAt.z = limo.z;
          startShow(cast, CAST_SHOW);
          if (castFire === 1) toast(A5L.kip, 2);
          else if (castFire === 2 && tow) toast(A5L.pip, 2);
          else if (castFire === 3) toast(A5L.block, 2);
        }
      } else if (limoStop) placeKin(limo, P5.limo, limoS, 0, 0, false);
      if (loseStep(lose, limoGo && !limoStop && d > LIMO_LOSE, STEP, 8, run.ease)) { W.busted = true; s.failText = A5_LIMO_AWAY; return; }
      catchT = limoStop && d <= CATCH_R ? catchT + STEP : 0;
      W.beat = catchT + 1e-9 >= CATCH_S;
      if (W.beat) stats.caught++;
      return;
    }
    if (k === 'heli') { W.beat = !!heli && v === heli; return; }
    if (k === 'follow') {
      adoptHeli();
      const air = !!v && v.kind === 'heli' && !v.onGround && (v.y || 0) > 6;
      if (!boatGo && (air || run.ss * STEP > 6)) boatGo = true;
      const pace = boatGo ? BOAT_PACE * run.ease : 0;
      boatS = Math.min(P5.boat.total, boatS + pace * STEP);
      const at = boatS >= P5.boat.total - 0.01;
      placeKin(mboat, P5.boat, boatS, at ? 0 : pace, 0, false);
      if (yacht) placeKin(yacht, P5.yacht, 0, 0, 0, false);
      const dx = v ? v.x - mboat.x : 1e9, dz = v ? v.z - mboat.z : 1e9, d = Math.sqrt(dx * dx + dz * dz);
      if (loseStep(lose, boatGo && d > FOLLOW_LOSE, STEP, 8, run.ease)) { W.busted = true; s.failText = A5_BOAT_AWAY; return; }
      W.beat = at && d <= FOLLOW_R;
      if (W.beat) stats.followed++;
      return;
    }
    if (k === 'drop') {
      const b = brineBoat();
      if (mboat) placeKin(mboat, P5.boat, P5.boat.total, 0, 0, false);
      if (yacht) placeKin(yacht, P5.yacht, 0, 0, 0, false);
      if (v && v.kind === 'heli' && b && overBoat(v.x, v.y || 0, v.z, b.x, b.z, game.seaY || 0, run.ease)) {
        const h = v;
        leave();
        const w = game.player.walker;
        if (w) { w.x = w.px = b.x; w.z = w.pz = b.z; w.y = 0; w.vx = w.vz = 0; w.speed = 0; }
        game.player.x = b.x; game.player.z = b.z;
        putIn(b);
        if (h === heli) { heli = null; drop(h); }
        if (game.snapCam) game.snapCam();
        stats.dropped++;
        toast(A5L.drop, 2);
      }
      W.beat = !!b && veh() === b;
      return;
    }
    if (k === 'yacht') {
      W.inCraft = !!v && v.kind === 'boat' && !v.wrecked;
      const pace = YACHT_PACE * run.ease;
      yachtS = Math.min(P5.yacht.total, yachtS + pace * STEP);
      placeKin(yacht, P5.yacht, yachtS, pace, 0, false);
      if (mboat && !mboat.removed) placeKin(mboat, P5.boat, P5.boat.total, 0, 0, false);
      const need = yachtNeed(run.ease);
      const t = yachtLine(yRams, need);
      if (t !== s.text) { s.text = t; setLine(t); }
      W.beat = yRams >= need;
      if (!W.beat && yachtS >= P5.yacht.total - 0.01) { W.busted = true; s.failText = A5_BUOY; }
      return;
    }
    if (k === 'sea' && yacht) placeKin(yacht, P5.yacht, yachtS, 0, 0, false);
  }
  function onRamA5(a, b, st) {
    if (mine !== 'A5' || stageKey !== 'yacht' || !yacht) return;
    const v = veh();
    if (!v || (a !== v && b !== v)) return;
    if ((a === v ? b : a) !== yacht) return;
    const now = game.time || 0;
    if (!(st >= YACHT_RAM_MIN) || now - lastYRam < YACHT_RAM_COOL) return;
    lastYRam = now;
    yRams++; stats.yachtRams++;
    toast(A5L.ram, 1.5);
  }

  // ---- registering ----
  const snaps = { A4: snapA4, A5: snapA5 };
  const enters = { A4: enterA4, A5: enterA5 };
  function content(id, stages, start) {
    return {
      stages, start, // the par is the table row's (world/sbstory.js)
      ride: (s) => (s.key === 'board' ? (id === 'A4' ? a4Car : a5Car) : s.key === 'take' ? van : s.key === 'heli' ? heli : null),
      snapshot(g, W, run, s) {
        stageKey = s.key;
        tick++;
        try {
          snaps[id](W, run, s);
        } catch (e) {
          report('snapshot', e);
        }
      },
      enter(g, run, index, retry) {
        mine = id;
        const s = run.def.stages[index];
        stageKey = s.key;
        lineShown = '';
        try {
          enters[id](index, retry, run, s);
        } catch (e) {
          report('enter', e);
        }
      },
      objective(g, run, s, out) {
        return aimAt(id, s, out);
      },
    };
  }
  // Where the GPS points (a content's moving target).
  function aimAt(id, s, out) {
    const k = s.key;
    let t = null;
    if (id === 'A4') t = k === 'board' ? a4Car : k === 'ram' || k === 'take' ? van : null;
    else if (k === 'board') t = a5Car;
    else if (k === 'limo') t = limo;
    else if (k === 'heli') t = heli;
    else if (k === 'follow') t = mboat;
    else if (k === 'drop') t = bboat;
    else if (k === 'yacht' || k === 'sea') t = yacht;
    if (!t || t.removed) return false;
    out.x = t.x; out.z = t.z;
    return true;
  }
  const why = {};
  if (on && P4) why.A4 = story.register('A4', content('A4', a4Stages(P4), P4.start));
  if (on && P5) why.A5 = story.register('A5', content('A5', a5Stages(), P5.start));

  function endMine() {
    const was = mine;
    const keep = game.player.vehicle;
    // The Big Tide and the rest of the rewards come from the grants; the mission's crafts go (the one driven stays).
    for (let i = own.length - 1; i >= 0; i--) { const v = own[i]; if (v !== keep) drop(v); else { v.home = null; own.splice(i, 1); } }
    a4Car = van = null; escorts[0] = escorts[1] = null;
    a5Car = limo = heli = mboat = yacht = bboat = tow = null;
    block.length = 0;
    if (was === 'A4') { const h = heatOf(); if (h) h.ceiling = MAX_HEAT; }
    if (lineShown && game.hud && game.hud.setEvent) game.hud.setEvent(null);
    lineShown = '';
    mine = ''; stageKey = '';
  }

  // ---- Marla's taunts ----
  let tauntLine = '', tauntT = 0;
  // ---- fireworks (the nightly show and the cast's) ----
  const rng = createRng(FIRE_SEED);
  const nightly = createShow(), cast = createShow();
  const castAt = { x: 0, z: 0 };
  const B = { x: 0, y: 0, z: 0, color: 0 };
  const lawn = on ? resolvePlace(city, FIRE_PLACE) : null;
  const fireAt = lawn ? { x: lawn.x + FIRE_OUT, z: lawn.z } : null;
  function nightShow() {
    const st = game.progress && game.progress.story;
    if (!fireAt || !fireworksEarned(st)) return;
    startShow(nightly);
    stats.shows++;
  }
  if (on && game.daynight && typeof game.daynight.onHour === 'function') game.daynight.onHour(FIRE_HOUR, nightShow);

  const events = game.events;
  if (on && events && events.on) {
    events.on('vehicleCrash', (a, b, st) => { onRamA4(a, b, st); onRamA5(a, b, st); });
    events.on('storyDone', (e) => {
      const id = e && e.id;
      if (!id) return;
      if (e.first && Object.hasOwn(TAUNTS, id)) { tauntLine = TAUNTS[id]; tauntT = TAUNT_DELAY; }
      if (id !== mine) return;
      if (id === 'A4') {
        stats.delivered++;
        const h = heatOf();
        if (h) { resetHeat(h); game.player.wanted = 0; }
        toast(ODA4.done, 3);
      } else if (id === 'A5') toast(A5L.done, 3);
      endMine();
    });
    events.on('storyQuit', () => { if (mine) endMine(); });
    events.on('progressReset', () => endMine());
  }

  const sys = {
    name: 'storyfinale',
    why,
    places: { A4: P4, A5: P5 },
    get mine() { return mine; },
    get stage() { return stageKey; },
    get van() { return van; },
    get escorts() { return escorts; },
    get rams() { return rams; },
    get pulled() { return pulled; },
    get a4Car() { return a4Car; },
    get a5Car() { return a5Car; },
    get limo() { return limo; },
    get limoStop() { return limoStop; },
    get heli() { return heli; },
    get marlaBoat() { return mboat; },
    get yacht() { return yacht; },
    get brineBoat() { return bboat; },
    get yachtRams() { return yRams; },
    get tow() { return tow; },
    get block() { return block; },
    get fireAt() { return fireAt; },
    nightly, stats,
    /** The nightly show now (tests and the seen script: as if the clock just passed 9). */
    showNow() { nightShow(); },
    fixedUpdate(dt) {
      if (!on) return;
      if (mine && story.active !== mine) endMine(); // a load or a reset dropped the run
      if (tauntT > 0) {
        tauntT -= dt;
        if (tauntT <= 0 && tauntLine) { toast(tauntLine, 3.5); stats.taunts++; tauntLine = ''; }
      }
      if (fireAt && showStep(nightly, dt, rng, B)) { stats.bursts++; puff(fireAt.x + B.x, B.y, fireAt.z + B.z, B.color); }
      if (showStep(cast, dt, rng, B)) { stats.bursts++; puff(castAt.x + B.x * 0.5, B.y * 0.7, castAt.z + B.z * 0.3, B.color); }
    },
    dispose() { endMine(); },
  };
  game.storyFinale = sys;
  return sys;
}
