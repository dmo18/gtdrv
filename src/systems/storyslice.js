// The story's first three missions (docs/DESIGN_PLAY.md 4, package 4) in the
// running game: A1 Check-In (the cold open of a new game on South Beach),
// A2 Room Service and A3 Valet Roulette, laid over the story table with
// game.story.register. The data and Oda's lines are src/world/sbslice.js.
// It also makes the story's rewards and safehouses (package 7):
// systems/rewards.js (every grant made real: the pistol in hand after A1,
// outfits worn) and systems/safehouses.js (Room 6, Brine's kiosk, the
// penthouse pad: bays, pins, respawn, wardrobe, hideout), stepped here.
//
//   game.coldOpen: { ready(), prepare(), begin() } (main.js after a new
//     game's Play: the reel's best shot, then A1 starts as the camera blends
//     back; never under ?autostart, where A1 also shows no start ring)
//   game.homeSpot(out): the nearest granted safehouse's door (systems/safehouses.js)
//
// Props (the ramp trailer, the cake) are made only when game.scene exists;
// the rules run with a fake game in node (test/storyslice.test.js).
import { resolvePlace } from '../world/storyplaces.js';
import {
  ODA, a1Stages, a2Stages, a3Stages, rampPlace, homePlace, lapPlace, inZones, RAMP, A1_SKIP_KEY, COP_SEND_S, COP_BEHIND_M, COP_BEHIND_S,
  FLOOR_SPEED, SKIM_NEED, SKIM_GIVE_M, RAMP_PAST_M, STAR_GIVE_S, MAP_GIVE_S, HIDEOUT_R,
  CAKE_HITS, CAKE_HIT_SPEED, CAKE_HIT_GAP, VAN_AHEAD, A2_DROPS, SPORTS_AHEAD, A3_STARS,
  ESCAPE_FAR_M, ESCAPE_CLEAR_M, ESCAPE_MET_M, ESCAPE_GIVE_S, WRECK_LINE, A1_PAR, A2_PAR, A3_PAR, BOARD_R, BAY_R,
  RAMP_AIM_KEYS, RAMP_RING, A1_WANDER_S, a1Away, LAP_R, DRIFT_SPEED, DRIFT_GIVE_M, DRIFT_GIVE_S,
  KEYS_LINE_S, KEYS_NUDGE_S, KEYS_END_S, KEYS_AWAY_M,
} from '../world/sbslice.js';
import { FIRST_KEYS } from '../core/story.js';
import { makeSpot } from '../world/stunts.js';
import { resetHeat } from '../core/heat.js';
import { createVehicle } from '../entities/vehicle.js';
import { makeCake, makeRampTrailer } from '../render/jobprops.js';
import { createRewards } from './rewards.js';
import { createSafehouses } from './safehouses.js';

const GIFT_SPEED = 4, GIFT_WAIT = 12; // m/s, s: the welcome gift's line (stepGift)

const STEP = 1 / 60;
const TANGERINE = 0xff9a3c;
const DROPS = A2_DROPS.map((d) => d.lost);
const LAP_KEYS = ['lap1', 'drift', 'lap2', 'lap3', 'again'];
const LAP_CLEAR = 'Lost them! Finish the lap';

export function createStorySlice(game) {
  const story = game.story;
  const city = game.city;
  const on = !!(story && story.on && city);
  const toast = (t, s = 3) => { if (game.hud && game.hud.toast) game.hud.toast(t, s, 'info'); };
  const heatOf = () => (game.police && game.police.heat ? game.police.heat : null);

  // ---- places (once) ----
  const resolve = (p) => resolvePlace(city, p);
  const home = on ? homePlace(city) : null;
  const rampAt = on ? rampPlace(city) : null;
  const lap = on && home && rampAt ? lapPlace(city) : null; // the getaway lap (world/sbslice.js)
  const S1 = home ? a1Stages(home.bay, home.door, lap) : null;
  const zones = lap ? lap.zones : null;
  const keepOff = (x, z) => inZones(x, z, zones);
  // Rewards and safehouses (package 7); the safehouses keep their bays free of curb cars.
  const rewards = on ? createRewards(game) : null;
  const houses = on ? createSafehouses(game) : null;
  const S2 = on ? a2Stages(resolve) : null;
  const S3 = on ? a3Stages(resolve) : null;

  // ---- run state (one mission at a time) ----
  let mine = ''; // the running mission, when it is this slice's content
  let stageKey = '', stageT = 0, driven = 0, lastX = 0, lastZ = 0, passes0 = 0;
  let jumped = false, starSeen = false, hid = false, mapSeen = false, met = false;
  let hits = 0;
  let copSent = false; // the lap's first police car is out
  let drifted = false; // the handbrake lesson: pulled at speed
  let wanderT = 0; // s the player has been away from every A1 place
  const wanderAt = [null, null, null]; // A1's start, the ramp, the bay (filled per step, no allocation)
  // Step timers in a typed array: a number kept in a closure variable and
  // changed every step is boxed anew each time (16 bytes a step, the
  // rewards test's heap check). [0] cake hit gap, [1] sports car wait.
  const T = new Float64Array(2);
  let van = null, sports = null, truck = null;
  let rampSpot = null;
  let clubX = 0, clubZ = 0;
  const SPORTS_PRE_M = 90, SPORTS_STRAY_M = 20; // m: A3's car is put out with the player this far off; moved this far it is put back

  // ---- props ----
  const scene = game.scene || null;
  let trailer = null, cake = null;
  function showTrailer(spot) {
    if (!scene) return;
    try {
      if (!trailer) { trailer = makeRampTrailer(spot); scene.add(trailer); }
      trailer.visible = true;
    } catch (e) {
      trailer = null;
      if (game.errors && game.errors.report) game.errors.report('storyslice.trailer', e);
    }
  }
  function cakeMesh() {
    if (!scene) return null;
    if (!cake) {
      try { cake = makeCake(); cake.visible = false; scene.add(cake); } catch { cake = null; }
    }
    return cake;
  }

  function addCar(spec, x, z, heading, color) {
    if (!game.addVehicle) return null;
    let v;
    try { v = createVehicle(spec, x, z, heading, game.rng || null); } catch { return null; }
    if (color >= 0) v.color = color;
    v.home = { craft: v }; // not swept away
    v.storyCraft = true; // the mission's, not the player's to keep (core/garage.js savable)
    game.addVehicle(v);
    return v;
  }
  const drop = (v) => { if (v && !v.removed && game.player.vehicle !== v && game.removeVehicle) game.removeVehicle(v); };
  const clearNear = (x, z, r) => { if (game.traffic && game.traffic.clearNear) game.traffic.clearNear(x, z, r); };

  // A star like a street event's heat escape does it: one step below with a
  // full point pending, so the police raise it with their own line and cars.
  function raiseHeat(level) {
    const h = heatOf();
    if (!h) return;
    resetHeat(h);
    h.level = level - 1;
    h.points = 1;
    h.ceiling = level;
  }
  function clearHeat() {
    const h = heatOf();
    if (h) resetHeat(h, 3);
    if (game.player) game.player.wanted = 0;
  }

  // ---- A1 ----
  function setupA1() {
    const sp = game.stunts && Array.isArray(game.stunts.spots) ? game.stunts.spots : city.rampSpots;
    if (rampAt && Array.isArray(sp) && !rampSpot) {
      rampSpot = makeSpot('story_a1_ramp', 'Ramp truck', rampAt.x, rampAt.z, rampAt.heading, RAMP, false);
      sp.push(rampSpot);
      showTrailer(rampSpot);
      // The stalled truck the ramp came off, at the curb beside it.
      const rx = -Math.sin(rampAt.heading), rz = Math.cos(rampAt.heading);
      if (!truck) truck = addCar('truck', rampAt.x + rx * 3.4 + Math.cos(rampAt.heading) * 4, rampAt.z + rz * 3.4 + Math.sin(rampAt.heading) * 4, rampAt.heading, 0xe8e2d4);
      if (truck) truck.asleep = true;
    }
    // The old gate intro is folded into A1: it ends, and its first hints with it.
    if (game.tutorial && game.tutorial.introOn && game.tutorial.skip) game.tutorial.skip();
    const md = game.progress && game.progress.medals;
    if (md) { md.hint_car = 'bronze'; md.hint_first = 'bronze'; }
    // The lap's one-lane streets stay free of traffic while A1 runs.
    if (zones && game.traffic && game.traffic.keepOff) game.traffic.keepOff(keepOff);
  }
  function teardownA1() {
    if (rampSpot) {
      for (const list of [game.stunts && game.stunts.spots, city.rampSpots]) {
        if (!Array.isArray(list)) continue;
        const i = list.indexOf(rampSpot);
        if (i >= 0) list.splice(i, 1);
      }
      rampSpot = null;
    }
    if (trailer) trailer.visible = false;
    if (truck) { truck.home = null; drop(truck); truck = null; }
    if (game.traffic && game.traffic.keepOff) game.traffic.keepOff(null);
  }
  const nearBay = (x, z, r) => !!home && (x - home.bay.x) * (x - home.bay.x) + (z - home.bay.z) * (z - home.bay.z) <= r * r;

  function snapA1(g, W, run, s) {
    W.busted = false; // the cold open cannot be missed: a stop by the police only takes the star
    W.down = false;
    const k = s.key, p = game.player, v = p.vehicle, h = heatOf();
    wanderAt[0] = story.placeOf ? story.placeOf('A1') : null;
    wanderAt[1] = rampAt;
    wanderAt[2] = home ? home.bay : null;
    wanderT = a1Away(p.x, p.z, wanderAt) ? wanderT + STEP : 0;
    if (k === 'floor') W.holdOk = W.speed >= FLOOR_SPEED;
    else if (k === 'skim') W.holdOk = (game.flow ? (game.flow.passes || 0) - passes0 : 0) >= SKIM_NEED || driven >= SKIM_GIVE_M;
    else if (k === 'ramp') {
      if (v && v.air && v.air.on && v.air.spot === rampSpot && rampSpot) jumped = true;
      W.holdOk = (jumped && !(v && v.air && v.air.on)) || rampPassed();
    } else if (k === 'drift') {
      if (h) { h.ceiling = 1; if (h.level > 0) starSeen = true; }
      if (v && W.speed >= DRIFT_SPEED && (v.handbrake || (v.controls && v.controls.handbrake))) drifted = true;
      W.holdOk = drifted || stageT >= DRIFT_GIVE_S || !lap || Math.hypot(p.x - lap.b.x, p.z - lap.b.z) < DRIFT_GIVE_M;
    } else if (k === 'lap1' || k === 'lap2' || k === 'lap3') {
      // The star stays one star; a stop by the police only takes it (the lap goes on).
      if (h) { h.ceiling = 1; if (h.level > 0) starSeen = true; }
      // The first police car, once the star is up: from a block over (LAP.cop).
      if (k === 'lap1' && !copSent && h && h.level > 0 && stageT < COP_SEND_S && game.police.sendUnit) {
        // From behind on the player's own street first (world/sbslice.js COP_BEHIND_M), else from a block over.
        const hd = v ? v.heading : p.heading || 0;
        copSent = !!game.police.sendUnit(p.x - Math.cos(hd) * COP_BEHIND_M, p.z - Math.sin(hd) * COP_BEHIND_M) ||
          (stageT >= COP_BEHIND_S && !!game.police.sendUnit(lap.cop.x, lap.cop.z));
      }
    } else if (k === 'again') {
      if (h) { h.ceiling = 1; if (h.level > 0) starSeen = true; }
      if (v && v.air && v.air.on && v.air.spot === rampSpot && rampSpot) jumped = true;
      W.holdOk = (jumped && !(v && v.air && v.air.on)) || rampPassed();
    } else if (k === 'star') {
      if (h) {
        h.ceiling = 1;
        if (h.level > 0) starSeen = true;
        if (h.level > 0 && nearBay(p.x, p.z, HIDEOUT_R) && W.speed < 3) { clearHeat(); hid = true; toast(ODA.hideout); } else if (h.level > 0 && stageT >= STAR_GIVE_S) { clearHeat(); hid = true; toast(ODA.bored); }
      }
      W.holdOk = !h || (h.level === 0 && (starSeen || stageT > 3));
    } else if (k === 'park') {
      if (h && h.level > 0 && nearBay(p.x, p.z, HIDEOUT_R)) { clearHeat(); toast(ODA.hideout); }
    } else if (k === 'map') W.holdOk = mapSeen || stageT >= MAP_GIVE_S;
  }
  function enterA1(index, retry) {
    const s = S1[index];
    if (index === 0 && !retry) setupA1();
    if (retry) return;
    if (s.key === 'floor') toast(ODA.floor);
    else if (s.key === 'skim') {
      // How to steer, once, as steering starts to matter (it used to share the first second with "Hold GAS"); else Oda's line.
      if (!(game.menu && game.menu.noteSteering && game.menu.noteSteering())) toast(ODA.skim);
    }
    else if (s.key === 'ramp') toast(ODA.ramp);
    else if (s.key === 'lap1') {
      // The star comes as the jump lands, and the streets wake up: the quiet
      // start is over (the lap's own streets stay clear, setupA1).
      starSeen = false; hid = false; copSent = false; raiseHeat(1); toast(ODA.star);
      if (game.quietUntil > 0) game.quietUntil = 0;
    } else if (s.key === 'drift') { drifted = false; toast(ODA.drift); } else if (s.key === 'lap2') toast(ODA.weave);
    else if (s.key === 'lap3') { const h = heatOf(); toast(starSeen && h && h.level === 0 ? ODA.clear : ODA.lap); }
    else if (s.key === 'again') toast(ODA.again);
    else if (s.key === 'star') {
      // After the lap the star is already up (or already lost: the stage ends at once).
      if (lap) hid = false; else { starSeen = false; hid = false; raiseHeat(1); toast(ODA.star); }
    } else if (s.key === 'park') { if (!hid && starSeen) toast(ODA.lost); else toast(ODA.park); } else if (s.key === 'map') { mapSeen = false; toast(ODA.map); } else if (s.key === 'door') toast(ODA.door);
  }

  // ---- A2 ----
  function snapA2(g, W, run, s) {
    const v = game.player.vehicle;
    if (s.key === 'van') W.beat = !!van && v === van;
    else {
      W.cargo = hits < CAKE_HITS;
      const i = A2_DROPS.findIndex((d) => d.key === s.key);
      s.failText = W.cargo ? undefined : DROPS[i];
    }
  }
  function enterA2(index, retry) {
    hits = 0;
    if (retry) {
      const v = game.player.vehicle;
      if (v && v.spec && v.spec.id === 'van') { if (van && van !== v) { van.home = null; drop(van); } van = v; v.home = { craft: v }; }
      return;
    }
    if (index === 0) {
      const st = story.placeOf('A2');
      if (st && (!van || van.removed || van.wrecked)) {
        const x = st.x + Math.cos(st.heading) * VAN_AHEAD, z = st.z + Math.sin(st.heading) * VAN_AHEAD;
        clearNear(x, z, 10);
        if (van) { van.home = null; drop(van); } // the wreck makes room
        van = addCar('van', x, z, st.heading, TANGERINE);
      }
      toast(ODA.van);
    } else if (index >= 2) toast(ODA.slice);
  }
  function hit(v, impact) {
    if (mine !== 'A2' || !van || v !== van || T[0] > 0 || !(impact > CAKE_HIT_SPEED)) return;
    const run = story.run;
    if (!run || run.phase !== 'run' || run.stage === 0) return;
    hits++;
    T[0] = CAKE_HIT_GAP;
    toast(hits === 1 ? ODA.hit : 'Cake wobbles: ' + hits + ' of ' + CAKE_HITS, 2);
  }

  // ---- A3 ----
  function snapA3(g, W, run, s) {
    const v = game.player.vehicle, h = heatOf();
    if (s.key === 'board') W.beat = !!sports && v === sports;
    else if (s.key === 'escape') {
      const wrecked = !!sports && (sports.wrecked || sports.removed);
      W.busted = W.busted || wrecked;
      s.failText = wrecked ? WRECK_LINE : undefined;
      if (h) {
        h.ceiling = A3_STARS;
        if (h.level > 0) starSeen = true;
      }
      const p = game.player;
      // A police car on the chase has to find the player first (or be given up on).
      if (W.pursuerDist < ESCAPE_MET_M) met = true;
      const chased = met || stageT >= ESCAPE_GIVE_S || !anyChaser();
      const far = chased && Math.hypot(p.x - clubX, p.z - clubZ) >= ESCAPE_FAR_M && W.pursuerDist >= ESCAPE_CLEAR_M && stageT > 3;
      W.holdOk = !h || (h.level === 0 && starSeen) || far;
    }
  }
  function anyChaser() {
    const cars = game.police && game.police.cars;
    if (cars) for (let i = 0; i < cars.length; i++) if (cars[i] && !cars[i].removed && cars[i].role === 'chase') return true;
    return false;
  }
  function enterA3(index, retry) {
    if (index === 0 && !retry) {
      const st = story.placeOf('A3');
      if (st) {
        clubX = st.x; clubZ = st.z;
        const x = st.x + Math.cos(st.heading) * SPORTS_AHEAD, z = st.z + Math.sin(st.heading) * SPORTS_AHEAD;
        // The car put there beforehand (waitSports) counts while it still stands at the club or the player sits in it.
        if (sports && !sports.removed && !sports.wrecked && game.player.vehicle !== sports && Math.hypot(sports.x - x, sports.z - z) > SPORTS_STRAY_M) { sports.home = null; drop(sports); sports = null; }
        if (!sports || sports.removed || sports.wrecked) {
          clearNear(x, z, 10);
          if (sports) { sports.home = null; drop(sports); }
          sports = addCar('sports', x, z, st.heading, 0x1d2a44);
          if (sports) sports.asleep = true;
        }
      }
      toast(ODA.valet);
    } else if (index === 1) {
      if (retry) {
        const v = game.player.vehicle;
        if (v && v.spec && v.spec.id === 'sports') { if (sports && sports !== v) { sports.home = null; drop(sports); } sports = v; v.home = { craft: v }; }
      }
      starSeen = false;
      met = false;
      raiseHeat(A3_STARS);
      if (!retry) toast(ODA.stars);
    } else if (index === 2 && !retry) { clearHeat(); toast(ODA.free); }
  }

  // ---- where to go (docs/PLAYTEST.md 5 and 6) ----
  // The stages with no place of their own still get the arrow, the GPS line
  // and a ring: the hotel bay while the star is up (it hides a guest), and
  // the car to take (the van, the sports car).
  function goalOf(id, key, out) {
    if (id === 'A1' && key === 'drift' && lap) { out.x = lap.b.x; out.z = lap.b.z; out.r = LAP_R; return true; } // the way on while the handbrake is taught
    if (id === 'A1' && key === 'star' && home) { out.x = home.bay.x; out.z = home.bay.z; out.r = BAY_R; return true; }
    // The opening beats point at the ramp truck ahead (owner, 2026-12-13: "you're
    // immediately sitting in traffic with a truck in front of you, no idea what
    // to do"): the arrow and a ring over the ramp say it is the way to go.
    if (id === 'A1' && rampAt && RAMP_AIM_KEYS.indexOf(key) >= 0 && !rampPassed()) { out.x = rampAt.x; out.z = rampAt.z; out.r = RAMP_RING.r; out.direct = true; return true; } // direct: straight down Ocean Drive, no GPS turn
    const c = id === 'A2' && key === 'van' ? van : id === 'A3' && key === 'board' ? sports : null;
    if (c && !c.removed && game.player.vehicle !== c) { out.x = c.x; out.z = c.z; out.r = BOARD_R; return true; }
    return false;
  }
  const GOAL = { x: 0, z: 0, r: 0 };
  function markStage(id, index, stages) {
    const s = stages[index];
    if (!(s && story.mark && goalOf(id, s.key, GOAL))) return;
    // Over the ramp: a standing ring to fly through, facing the way in.
    if (id === 'A1' && RAMP_AIM_KEYS.indexOf(s.key) >= 0) story.mark(GOAL.x, GOAL.z, GOAL.r, RAMP_RING.y, 'ring', rampAt.heading);
    else story.mark(GOAL.x, GOAL.z, GOAL.r);
  }
  // The player is past the ramp along its way (or drove round it).
  function rampPassed() {
    if (!rampAt) return true;
    const p = game.player, dx = p.x - rampAt.x, dz = p.z - rampAt.z, c = Math.cos(rampAt.heading), sn = Math.sin(rampAt.heading);
    return dx * c + dz * sn > RAMP_PAST_M && Math.abs(-dx * sn + dz * c) < 40;
  }

  // ---- registering ----
  const snaps = { A1: snapA1, A2: snapA2, A3: snapA3 };
  const enters = { A1: enterA1, A2: enterA2, A3: enterA3 };
  function content(id, stages, extra) {
    return Object.assign({
      stages,
      snapshot(g, W, run, s) {
        const p = game.player;
        if (run.ss === 1 || s.key !== stageKey) { stageKey = s.key; stageT = 0; driven = 0; lastX = p.x; lastZ = p.z; }
        stageT += STEP;
        driven += Math.hypot(p.x - lastX, p.z - lastZ);
        lastX = p.x; lastZ = p.z;
        snaps[id](g, W, run, s);
      },
      // The lap's line follows the star: no "Cops!" once they are lost (the lap is still driven to its end).
      line(s) {
        if (id !== 'A1' || !starSeen || !LAP_KEYS.includes(s.key)) return '';
        const h = heatOf();
        return h && h.level === 0 ? LAP_CLEAR : '';
      },
      enter(g, run, index, retry) {
        mine = id;
        wanderT = 0;
        stageKey = ''; jumped = false;
        passes0 = game.flow ? game.flow.passes || 0 : 0;
        try {
          enters[id](index, retry);
          markStage(id, index, stages);
        } catch (e) {
          if (game.errors && game.errors.report) game.errors.report('storyslice.enter', e);
        }
      },
      ride: (s) => (s.key === 'van' ? van : s.key === 'board' ? sports : null),
      aim(out) {
        const s = mine === id ? story.stage : null;
        return !!s && goalOf(id, s.key, out);
      },
    }, extra);
  }
  const why = {};
  if (on && S1) why.A1 = story.register('A1', content('A1', S1, { par: A1_PAR, steps: true, skipAlways: true, skipTo: S1.findIndex((s) => s.key === A1_SKIP_KEY), coldOpen: true, offer: (g) => !g.autostart, start: { street: 'Ocean Drive', cross: '11th Street' } }));
  if (on && S2) why.A2 = story.register('A2', content('A2', S2, { par: A2_PAR }));
  if (on && S3) why.A3 = story.register('A3', content('A3', S3, { par: A3_PAR }));

  // A3's car stands at the club before the mission begins (the burn-in,
  // docs/BURNIN.md: it was made when the mission began, 23 m in front of the
  // player who had just walked up, in plain view, in every story run). It is
  // put there while the player is too far off to see it appear; a player who
  // never went that far still gets it at the start, as before.
  function waitSports(dt) {
    T[1] -= dt;
    if (T[1] > 0) return;
    T[1] = 0.5;
    if (!S3 || mine || story.active || (sports && !sports.removed && !sports.wrecked)) return;
    if (!story.medal('A2') || story.medal('A3')) return;
    const st = story.placeOf('A3'), p = game.player;
    if (!st || !p) return;
    const x = st.x + Math.cos(st.heading) * SPORTS_AHEAD, z = st.z + Math.sin(st.heading) * SPORTS_AHEAD;
    if (Math.hypot(p.x - x, p.z - z) < SPORTS_PRE_M) return;
    const vs = game.vehicles;
    for (let i = 0; vs && i < vs.length; i++) if (!vs[i].removed && !vs[i].traffic && Math.hypot(vs[i].x - x, vs[i].z - z) < 5) return; // something stands there
    clearNear(x, z, 10);
    sports = addCar('sports', x, z, st.heading, 0x1d2a44);
    if (sports) sports.asleep = true;
  }

  // The player drove off to explore: A1 steps aside with no result (its start
  // ring keeps it for later) and takes back the star it raised, if any.
  function deferA1() {
    wanderT = 0;
    const s = story.stage;
    if (s && (s.key === 'star' || LAP_KEYS.includes(s.key))) clearHeat();
    if (story.quit()) toast(ODA.later, 3);
  }
  function endMine() {
    if (mine === 'A1') teardownA1();
    if (mine === 'A2') { if (van) van.home = null; van = null; if (cake) cake.visible = false; }
    if (mine === 'A3') { if (sports) sports.home = null; sports = null; }
    mine = '';
  }

  // ---- grants: systems/rewards.js makes each real; Oda hands over the first gift ----
  // The gift's line waits until the car is moving (QA 0.58.25: it showed during the camera blend,
  // with no car on screen to point at); at most GIFT_WAIT s of game time.
  let giftT = -1;
  if (on) story.onGrant('weapon-rattler', () => { giftT = 0; });
  function stepGift(dt) {
    if (giftT < 0) return;
    giftT += dt;
    const v = game.player && game.player.vehicle;
    if ((v && Math.abs(v.speed || 0) > GIFT_SPEED) || giftT >= GIFT_WAIT) { giftT = -1; toast(ODA.gift, 3); }
  }

  // ---- First Keys: the car the tutorial pays (core/story.js FIRST_KEYS, an `earned` reward of A1) ----
  // It stands in Room 6's bay as the run ends, in place of the loaned car, which goes back to Coral
  // Motors (systems/loaner.js turns the player to it). Then one last lesson, outside any mission:
  // walk up, ENTER (a line only: the GPS pin is left alone, a shared spot may be on it). A skipped
  // run pays no car and says how to win it.
  let keysNew = false; // granted by the run that just ended
  let keyCar = null, keysT = -1, keysSaid = 0;
  if (on) story.onGrant(FIRST_KEYS, () => { keysNew = true; });
  function deliverKeys() {
    keysNew = false;
    const p = game.player, lc = game.loaner && game.loaner.car;
    if (lc && !lc.removed && p.vehicle !== lc && game.removeVehicle) game.removeVehicle(lc);
    if (houses) houses.fill(true);
    keyCar = houses ? houses.craftAt('room6', 0) : null;
    if (keyCar && keyCar.reward !== FIRST_KEYS) keyCar = null; // a full house (a replay late in the story): the car is owned, the showroom delivers it
    toast(ODA.keys, 4);
    keysT = 0;
    keysSaid = 0;
  }
  function stepKeys(dt) {
    if (keysT < 0) return;
    keysT += dt;
    const p = game.player, c = keyCar;
    if (c && p.vehicle === c) { keysT = -1; keyCar = null; toast(ODA.yours, 4); return; }
    if (!c || c.removed || c.wrecked || p.vehicle || keysT >= KEYS_END_S || Math.hypot(c.x - p.x, c.z - p.z) > KEYS_AWAY_M) { keysT = -1; keyCar = null; return; }
    if (keysT >= KEYS_LINE_S + keysSaid * KEYS_NUDGE_S) {
      keysSaid++;
      if (game.hud && game.hud.toast) game.hud.toast(ODA.enter, 4, 'hint');
    }
  }

  const events = game.events;
  if (on && events && events.on) {
    events.on('vehicleImpact', (v, impact) => hit(v, impact));
    events.on('vehicleCrash', (a, b, impact) => { hit(a, impact); hit(b, impact); });
    events.on('storyDone', (e) => {
      const id = e && e.id;
      if (id && id === mine) {
        endMine();
        if (id === 'A1' && keysNew) deliverKeys();
        else if (id === 'A1' && e.skipped && rewards && !rewards.has(FIRST_KEYS)) toast(ODA.replay, 4);
        if (id === 'A3' && houses && rewards.has('car-sports')) { houses.fill(false); if (houses.craftAt('room6', 0)) toast(ODA.bay); }
      }
    });
    events.on('storyQuit', () => endMine());
    events.on('progressReset', () => { endMine(); keysNew = false; keyCar = null; keysT = -1; if (houses) houses.kick(); });
  }

  // ---- the cold open ----
  let prepared = false;
  game.coldOpen = {
    /** A new game on the story map with A1 not done: the cold open plays. */
    ready: () => on && !!S1 && !story.medal('A1') && story.ready('A1') && !story.active,
    /**
     * Before the opening shot. The cold open is played in the player's own
     * starter car (core/wallet.js STARTER_SPEC): the first car seen is the
     * one the player keeps (owner playtest 0.58; it used to swap in a
     * borrowed 1950s-style convertible). Nothing is swapped; kept as a hook.
     */
    prepare() {
      // Since 2026-12-22 (owner decision) the cold open is driven in a car on loan from Coral
      // Motors, their best, handed back where A1 ends (systems/loaner.js): the hook is used again.
      if (on && game.loaner) game.loaner.opening();
      if (prepared || !on) return;
      prepared = true;
    },
    /** A1 (the cold open) is running. */
    get running() { return on && mine === 'A1' && story.active === 'A1'; },
    /** The player chose other play (a job's START): A1 steps aside with no result. True when it did. */
    yieldTo() {
      if (!game.coldOpen.running) return false;
      deferA1();
      return !story.active;
    },
    /** A1 starts now (as the camera blends back to the car). True when it did. */
    begin() {
      if (!game.coldOpen.ready()) return false;
      game.coldOpen.prepare();
      if (story.showNext) story.showNext();
      // Oda's hello first: the stage's own line ("Floor it") waits behind it.
      toast(ODA.hello, 3);
      if (!story.start('A1')) return false;
      // The welcome gift (A1's Pocket Rattler) comes at the first drive, not at the door:
      // the first car can fire from the start (owner playtest 0.58). A1's reward then has it already.
      story.grant('weapon-rattler');
      return true;
    },
  };

  const sys = {
    name: 'storyslice',
    why,
    get home() { return home; },
    get bayCar() { return houses ? houses.craftAt('room6', 0) : null; },
    get houses() { return houses; },
    get rewards() { return rewards; },
    get van() { return van; },
    get sports() { return sports; },
    get rampSpot() { return rampSpot; },
    get hits() { return hits; },
    get mine() { return mine; },
    /** The tutorial's car while its moment runs (it stands in the bay, the player not yet in it), or null. */
    get keyCar() { return keysT >= 0 ? keyCar : null; },
    // Runs while paused too: the full map is open over a paused game.
    always() {
      if (mine === 'A1' && game.map && game.map.fullMap && game.map.fullMap.isOpen && game.map.fullMap.isOpen()) mapSeen = true;
    },
    fixedUpdate(dt) {
      if (!on) return;
      if (T[0] > 0) T[0] -= dt;
      if (mine === 'A1' && game.map && game.map.fullMap && game.map.fullMap.isOpen && game.map.fullMap.isOpen()) mapSeen = true;
      if (mine && story.active !== mine) endMine(); // a load or a reset dropped the run
      if (mine === 'A1' && wanderT >= A1_WANDER_S) deferA1();
      waitSports(dt);
      stepGift(dt);
      stepKeys(dt);
      if (rewards) rewards.step();
      if (houses) houses.step();
    },
    render() {
      if (!cake && mine !== 'A2') return;
      const c = mine === 'A2' && van && !van.removed ? cakeMesh() : cake;
      if (!c) return;
      if (mine !== 'A2' || !van || van.removed) { c.visible = false; return; }
      const m = van.mesh, sp = van.spec || {};
      const x = m ? m.position.x : van.x, z = m ? m.position.z : van.z, y = m ? m.position.y : van.y || 0;
      c.position.set(x - Math.cos(van.heading) * 0.4, y + (sp.height || 2.1) + 0.04, z - Math.sin(van.heading) * 0.4);
      c.rotation.set(0, -van.heading, Math.sin((game.time || 0) * 9) * 0.02 * hits);
      c.visible = true;
    },
    dispose() {
      if (houses) houses.dispose();
      teardownA1();
      if (trailer && trailer.parent) trailer.parent.remove(trailer);
      if (cake && cake.parent) cake.parent.remove(cake);
    },
  };
  game.storySlice = sys;
  return sys;
}
