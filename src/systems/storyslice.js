// The story's first three missions (docs/DESIGN_PLAY.md 4, package 4) in the
// running game: A1 Check-In (the cold open of a new game on South Beach),
// A2 Room Service and A3 Valet Roulette, laid over the story table with
// game.story.register, plus the smallest Safehouse 1 (Room 6 at the
// Tangerine Court: a respawn point, one bay, a map pin) and the grants they
// hand over (the pistol in hand after A1, the van and then the sports car in
// the bay). The data and Oda's lines are src/world/sbslice.js.
//
//   game.coldOpen: { ready(), prepare(), begin() } (main.js after a new
//     game's Play: the reel's best shot, then A1 starts as the camera blends
//     back; never under ?autostart, where A1 also shows no start ring)
//   game.homeSpot(out): fills { x, z, heading } with Room 6's door once it
//     is granted (combat respawn and the title's Play start there)
//
// Props (the ramp trailer, the cake) are made only when game.scene exists;
// the rules run with a fake game in node (test/storyslice.test.js).
import { resolvePlace } from '../world/storyplaces.js';
import {
  ODA, a1Stages, a2Stages, a3Stages, rampPlace, homePlace, RAMP, A1_SKIP_TO,
  FLOOR_SPEED, SKIM_NEED, SKIM_GIVE_M, RAMP_PAST_M, STAR_GIVE_S, MAP_GIVE_S, HIDEOUT_R,
  CAKE_HITS, CAKE_HIT_SPEED, CAKE_HIT_GAP, VAN_AHEAD, A2_DROPS, SPORTS_AHEAD, A3_STARS,
  ESCAPE_FAR_M, ESCAPE_CLEAR_M, WRECK_LINE,
} from '../world/sbslice.js';
import { makeSpot } from '../world/stunts.js';
import { resetHeat } from '../core/heat.js';
import { createVehicle } from '../entities/vehicle.js';
import { garageRemove } from '../core/garage.js';
import { makeCake, makeRampTrailer } from '../render/jobprops.js';

const STEP = 1 / 60;
const TANGERINE = 0xff9a3c;
const BAY_EVERY = 30; // steps between looks at the bay
const BAY_FAR = 50; // m: the bay car is put there only while the player is this far (no pop in view)
const BAY_MOVED = 25; // m: a bay car driven this far away is gone from the bay
const DROPS = A2_DROPS.map((d) => d.lost);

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
  const S1 = home ? a1Stages(home.bay, home.door) : null;
  // Room 6's bay is kept free of curb cars (as service.js keeps its homes' spots).
  const parked = game.parkedCars;
  if (home && parked && parked.spots) {
    for (const ps of parked.spots) if (ps && Math.abs(ps.x - home.bay.x) < 3 && Math.abs(ps.z - home.bay.z) < 3) ps.used = true;
  }
  const S2 = on ? a2Stages(resolve) : null;
  const S3 = on ? a3Stages(resolve) : null;

  // ---- run state (one mission at a time) ----
  let mine = ''; // the running mission, when it is this slice's content
  let stageKey = '', stageT = 0, driven = 0, lastX = 0, lastZ = 0, passes0 = 0;
  let jumped = false, starSeen = false, hid = false, mapSeen = false;
  let hits = 0, hitGap = 0;
  let van = null, sports = null, truck = null;
  let rampSpot = null;
  let clubX = 0, clubZ = 0;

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
  }
  const nearBay = (x, z, r) => !!home && (x - home.bay.x) * (x - home.bay.x) + (z - home.bay.z) * (z - home.bay.z) <= r * r;

  function snapA1(g, W, run, s) {
    W.busted = false; // the cold open cannot be missed: a stop by the police only takes the star
    W.down = false;
    const k = s.key, p = game.player, v = p.vehicle, h = heatOf();
    if (k === 'floor') W.holdOk = W.speed >= FLOOR_SPEED;
    else if (k === 'skim') W.holdOk = (game.flow ? (game.flow.passes || 0) - passes0 : 0) >= SKIM_NEED || driven >= SKIM_GIVE_M;
    else if (k === 'ramp') {
      if (v && v.air && v.air.on && v.air.spot === rampSpot && rampSpot) jumped = true;
      let past = true;
      if (rampAt) {
        const dx = p.x - rampAt.x, dz = p.z - rampAt.z, c = Math.cos(rampAt.heading), sn = Math.sin(rampAt.heading);
        past = dx * c + dz * sn > RAMP_PAST_M && Math.abs(-dx * sn + dz * c) < 40;
      }
      W.holdOk = (jumped && !(v && v.air && v.air.on)) || past;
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
    else if (s.key === 'skim') toast(ODA.skim);
    else if (s.key === 'ramp') toast(ODA.ramp);
    else if (s.key === 'star') { starSeen = false; hid = false; raiseHeat(1); toast(ODA.star); } else if (s.key === 'park') { if (!hid && starSeen) toast(ODA.lost); else toast(ODA.park); } else if (s.key === 'map') { mapSeen = false; toast(ODA.map); } else if (s.key === 'door') toast(ODA.door);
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
        van = addCar('van', x, z, st.heading, TANGERINE);
      }
      toast(ODA.van);
    } else if (index >= 2) toast(ODA.slice);
  }
  function hit(v, impact) {
    if (mine !== 'A2' || !van || v !== van || hitGap > 0 || !(impact > CAKE_HIT_SPEED)) return;
    const run = story.run;
    if (!run || run.phase !== 'run' || run.stage === 0) return;
    hits++;
    hitGap = CAKE_HIT_GAP;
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
      const far = Math.hypot(p.x - clubX, p.z - clubZ) >= ESCAPE_FAR_M && W.pursuerDist >= ESCAPE_CLEAR_M && stageT > 3;
      W.holdOk = !h || (h.level === 0 && starSeen) || far;
    }
  }
  function enterA3(index, retry) {
    if (index === 0 && !retry) {
      const st = story.placeOf('A3');
      if (st) {
        clubX = st.x; clubZ = st.z;
        if (!sports || sports.removed || sports.wrecked) {
          const x = st.x + Math.cos(st.heading) * SPORTS_AHEAD, z = st.z + Math.sin(st.heading) * SPORTS_AHEAD;
          clearNear(x, z, 10);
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
      raiseHeat(A3_STARS);
      if (!retry) toast(ODA.stars);
    } else if (index === 2 && !retry) { clearHeat(); toast(ODA.free); }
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
      enter(g, run, index, retry) {
        mine = id;
        stageKey = ''; jumped = false;
        passes0 = game.flow ? game.flow.passes || 0 : 0;
        try {
          enters[id](index, retry);
        } catch (e) {
          if (game.errors && game.errors.report) game.errors.report('storyslice.enter', e);
        }
      },
    }, extra);
  }
  const why = {};
  if (on && S1) why.A1 = story.register('A1', content('A1', S1, { skipAlways: true, skipTo: A1_SKIP_TO, coldOpen: true, offer: (g) => !g.autostart, start: { street: 'Ocean Drive', cross: '11th Street' } }));
  if (on && S2) why.A2 = story.register('A2', content('A2', S2));
  if (on && S3) why.A3 = story.register('A3', content('A3', S3));

  function endMine() {
    if (mine === 'A1') teardownA1();
    if (mine === 'A2') { if (van) van.home = null; van = null; if (cake) cake.visible = false; }
    if (mine === 'A3') { if (sports) sports.home = null; sports = null; }
    mine = '';
  }

  // ---- Safehouse 1: the bay, the pin, the respawn ----
  const granted = (id) => !!(game.progress && game.progress.story && Array.isArray(game.progress.story.granted) && game.progress.story.granted.includes(id));
  let bayCar = null, bayT = 0;
  const homePins = [];
  const homePin = home ? { x: home.door.x, z: home.door.z, type: 'garage', color: '#ff9a3c', label: 'Room 6', text: '' } : null;
  function refreshPin() {
    homePins.length = 0;
    if (homePin && granted('safehouse-1')) homePins.push(homePin);
  }
  const layer = on && home && game.map && game.map.addLayer ? game.map.addLayer({ id: 'home', markers: () => homePins }) : null;
  const baySpec = () => (granted('car-sports') ? 'sports' : granted('car-van') ? 'van' : '');
  function stepBay(force) {
    if (!home) return;
    const spec = baySpec();
    if (!spec || mine === 'A2' || mine === 'A3') return;
    const p = game.player;
    const here = bayCar && !bayCar.removed && !bayCar.wrecked && bayCar.spec && bayCar.spec.id === spec && nearBay(bayCar.x, bayCar.z, BAY_MOVED);
    if (here) return;
    if (!force && nearBay(p.x, p.z, BAY_FAR)) return;
    if (bayCar && !bayCar.removed && p.vehicle !== bayCar) {
      if (bayCar.spec && bayCar.spec.id !== spec) { bayCar.home = null; drop(bayCar); } else bayCar.home = null;
    }
    // Whatever stands in the bay (the car parked there in A1) is moved off by the valet.
    const vs = game.vehicles || [];
    for (let i = vs.length - 1; i >= 0; i--) {
      const o = vs[i];
      if (!o || o.removed || o === p.vehicle || o.driver || !nearBay(o.x, o.z, 3.5)) continue;
      if (o.garageEntry && game.garage) { garageRemove(game.garage, o.garageEntry); o.garageEntry = null; }
      o.home = null;
      drop(o);
    }
    bayCar = addCar(spec, home.bay.x, home.bay.z, home.bay.heading, spec === 'van' ? TANGERINE : -1);
    if (bayCar) { bayCar.asleep = true; bayCar.bay = true; }
  }
  if (on && home) {
    game.homeSpot = (out) => {
      if (!granted('safehouse-1')) return false;
      out.x = home.door.x; out.z = home.door.z; out.heading = home.bay.heading;
      return true;
    };
  }

  // ---- grants ----
  if (on) {
    story.onGrant('weapon-rattler', () => {
      const w = game.progress && game.progress.wallet;
      if (w && Array.isArray(w.owned) && !w.owned.includes('weapon-pistol')) w.owned.push('weapon-pistol');
      if (game.wallet && game.wallet.equip) game.wallet.equip('pistol');
      else {
        const arms = game.player && game.player.walker && game.player.walker.arms;
        if (arms) arms.weapon = 'pistol';
      }
      toast(ODA.gift, 3);
    });
    story.onGrant('safehouse-1', refreshPin);
    story.onGrant('car-', () => { bayT = BAY_EVERY; });
  }

  const events = game.events;
  if (on && events && events.on) {
    events.on('vehicleImpact', (v, impact) => hit(v, impact));
    events.on('vehicleCrash', (a, b, impact) => { hit(a, impact); hit(b, impact); });
    events.on('storyDone', (e) => {
      const id = e && e.id;
      if (id && id === mine) {
        endMine();
        if (id === 'A3' && granted('car-sports')) { stepBay(false); if (bayCar) toast(ODA.bay); }
      }
    });
    events.on('storyQuit', () => endMine());
    events.on('progressReset', () => { endMine(); refreshPin(); });
  }
  refreshPin();

  // ---- the cold open ----
  let prepared = false;
  game.coldOpen = {
    /** A new game on the story map with A1 not done: the cold open plays. */
    ready: () => on && !!S1 && !story.medal('A1') && story.ready('A1') && !story.active,
    /** Before the opening shot: the borrowed convertible instead of the plain starter car. */
    prepare() {
      if (prepared || !on) return;
      prepared = true;
      const p = game.player, v = p.vehicle;
      if (!v || !v.starter || !game.addVehicle || !game.enterVehicle) return;
      const nv = addCar('convertible', v.x, v.z, v.heading, TANGERINE);
      if (!nv) return;
      nv.home = null;
      nv.starter = true;
      v.driver = null;
      p.vehicle = null;
      if (game.removeVehicle) game.removeVehicle(v);
      game.enterVehicle(nv);
      if (game.snapCam) game.snapCam();
    },
    /** A1 starts now (as the camera blends back to the car). True when it did. */
    begin() {
      if (!game.coldOpen.ready()) return false;
      game.coldOpen.prepare();
      if (story.showNext) story.showNext();
      const ok = story.start('A1');
      if (ok) toast(ODA.hello, 3);
      return ok;
    },
  };

  const sys = {
    name: 'storyslice',
    why,
    get home() { return home; },
    get bayCar() { return bayCar; },
    get van() { return van; },
    get sports() { return sports; },
    get rampSpot() { return rampSpot; },
    get hits() { return hits; },
    get mine() { return mine; },
    // Runs while paused too: the full map is open over a paused game.
    always() {
      if (mine === 'A1' && game.map && game.map.fullMap && game.map.fullMap.isOpen && game.map.fullMap.isOpen()) mapSeen = true;
    },
    fixedUpdate(dt) {
      if (!on) return;
      if (hitGap > 0) hitGap -= dt;
      if (mine === 'A1' && game.map && game.map.fullMap && game.map.fullMap.isOpen && game.map.fullMap.isOpen()) mapSeen = true;
      if (mine && story.active !== mine) endMine(); // a load or a reset dropped the run
      if (++bayT >= BAY_EVERY) { bayT = 0; stepBay(false); }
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
      if (layer) layer.remove();
      teardownA1();
      if (trailer && trailer.parent) trailer.parent.remove(trailer);
      if (cake && cake.parent) cake.parent.remove(cake);
    },
  };
  game.storySlice = sys;
  return sys;
}
