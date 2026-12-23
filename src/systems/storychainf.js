// Chain F: Air Mail (docs/DESIGN_PLAY.md 2.4 chain F, 4 package 13) in the
// running game: Toad Lisk's F1 to F4 laid over the story table with
// game.story.register (the pattern of systems/storychaind.js). The data, the
// places and the pure rules (the sky course ring rule, the roof hover, the
// beam, the convoy) are src/world/sbchainf.js; this file runs the crafts,
// the people and the cars:
//
//   F1  Toad's helicopter on his pad; six rings over the sand (a missed one
//       stays lit, the clock out puts the craft back at the last ring
//       passed); a 2 s hover over three hotel roofs drops the flyers
//   F2  the tower roof: landed, the player steps out onto it (the roof is a
//       walkable surface while the mission needs it: the walk list of
//       world/landmarkshapes.js); four Anchors (crew) held at their posts on
//       the roof; three cases; Toad pulls the player back in; three stars to
//       lose, home on the pad or out of sight. A wreck: back on the roof,
//       the cases kept
//   F3  the searchlight helicopter (the police body: the only one with a
//       beam); the getaway car and Pip's tow truck on a fixed line up
//       Collins; the beam total counts across gaps, a retry starts at the
//       last 15 s mark; then a landing in front of the car
//   F4  the bomber (the one helicopter with the bomb mount) drops paint
//       bombs (systems/combat.js `paintBomb`); five violet trucks on a fixed
//       line up Collins; a painted truck skids to the curb in tangerine; a
//       truck at the rally restarts at the last truck painted with the
//       convoy 300 m back
//
// Without a scene the cars and cases are not drawn; without game.crew the
// Anchors are plain points (node tests: test/chainf.test.js).
import {
  TOAD, TOAD_COLOR, ANCHOR_VIOLET, PAINT, F_CRAFT, chainFPlaces, f1Stages, f2Stages, f3Stages, f4Stages,
  createRings, resetRings, ringStep, ringLine, overRoof, RING_N,
  ANCHORS, CASES, CASE_R, BOARD_R, LANDED_R, PAD_R, F2_STARS, fightLine, caseLine,
  createBeam, beamResume, beamStep, beamOnCar, beamLine, landedAhead, BEAM_MARK, BEAM_NEED, BEAM_DARK, BEAM_FIND_R,
  GETAWAY_PACE, TOW_BACK, F3_HOUR,
  TRUCKS, TRUCK_SPEC, TRUCK_GAP, CONVOY_PACE, CONVOY_SEE, SKID_S, SKID_SIDE, convoyRestart, paintHit, pointAt,
  F3_DARK_LINE, F3_AWAY_LINE,
} from '../world/sbchainf.js';
import { groundFn } from '../world/ground.js';
import { walkBoxes } from '../world/landmarkshapes.js';
import { resetHeat } from '../core/heat.js';
import { createVehicle, VEHICLE_SPECS } from '../entities/vehicle.js';
import { createAircraft } from '../entities/aircraft.js';
import { makeCase } from '../render/airmailprops.js';

const STEP = 1 / 60;
const RETRY_Y = { F1: 14, F3: 30, F4: 24 }; // m: a retry in the air puts the craft this high (at least)
const CLEAR_EVERY = 30; // steps between traffic clears round the scripted cars
const CLEAR_R = 45; // m

export function createStoryChainF(game) {
  const story = game.story;
  const city = game.city;
  const on = !!(story && story.on && city);
  const P = on ? chainFPlaces(city) : null;
  const toast = (t, s = 3) => { if (game.hud && game.hud.toast) game.hud.toast(t, s, 'info'); };
  const heatOf = () => (game.police && game.police.heat ? game.police.heat : null);
  const report = (where, e) => { if (game.errors && game.errors.report) game.errors.report('storychainf.' + where, e); };
  const clearNear = (x, z, r) => { if (game.traffic && game.traffic.clearNear) game.traffic.clearNear(x, z, r); };
  const gAt = on ? groundFn(city) : null;
  const ground = (x, z) => (gAt ? Math.max(0, gAt(x, z) || 0) : 0);

  // ---- run state ----
  let mine = '', stageKey = '', tick = 0;
  let craft = null; // the mission's helicopter
  let lx = 0, ly = 0, lz = 0, lset = false; // the craft's pose a step ago (the ring rule)
  let lineShown = '';
  // F1
  const rings = createRings(RING_N);
  // F2
  let anchors = null; // the crew group on the roof
  const posts = []; // plain points without the crew
  for (let i = 0; i < ANCHORS; i++) posts.push({ x: 0, z: 0, y: 0, hp: 1, out: false });
  const picked = new Uint8Array(CASES);
  let pickedN = 0, roofWalk = null, starSeen = false;
  // F3
  const beam = createBeam();
  const SPOT = { x: 0, z: 0, r: 0 };
  const cpAlong = new Float64Array(8);
  // F4
  const along = new Float64Array(TRUCKS), painted = new Uint8Array(TRUCKS), skidT = new Float64Array(TRUCKS);
  const TX = new Float64Array(TRUCKS), TZ = new Float64Array(TRUCKS), TH = new Float64Array(TRUCKS);
  let paintedN = 0, convoyGo = false, arrived = false;
  let markKey = '';
  // Numbers for the seen script and tests.
  const stats = { rings: 0, hovers: 0, out: 0, cases: 0, beamMax: 0, painted: 0, actorsMax: 0, bombs: 0 };

  // ---- the scripted cars: kinematic on a line (not in game.vehicles, as the job rival) ----
  const PT = { x: 0, z: 0, heading: 0 };
  function makeCar(spec, color) {
    const v = createVehicle(VEHICLE_SPECS[spec] ? spec : 'pickup', 0, 0, 0, null);
    v.color = color;
    v.px = v.pz = v.pheading = 0;
    return { v, s: 0, state: '', mesh: null };
  }
  function placeOn(c, L, s, side = 0) {
    pointAt(L, s, PT);
    const v = c.v;
    v.px = v.x; v.pz = v.z; v.pheading = v.heading;
    v.x = PT.x - Math.sin(PT.heading) * side; v.z = PT.z + Math.cos(PT.heading) * side; v.heading = PT.heading;
    c.s = s;
  }
  function snapCar(v) { v.px = v.x; v.pz = v.z; v.pheading = v.heading; v.speed = 0; }
  const getaway = on ? makeCar('sedan', ANCHOR_VIOLET) : null;
  const tow = on ? makeCar('towtruck', 0xe8b923) : null;
  const trucks = [];
  if (on) for (let i = 0; i < TRUCKS; i++) trucks.push(makeCar(TRUCK_SPEC, ANCHOR_VIOLET));
  const cars = on ? [getaway, tow, ...trucks] : [];

  // ---- the mission craft ----
  function spawnCraft(id) {
    const spec = F_CRAFT[id];
    if (craft && !craft.removed && !craft.wrecked && craft.spec && craft.spec.id === spec) return craft;
    dropCraft();
    const c = P.pad.craft;
    clearNear(c.x, c.z, 12);
    try { craft = createAircraft(spec, c.x, c.z, c.heading, null); } catch (e) { report('craft', e); craft = null; return null; }
    if (spec !== 'patrolheli') craft.color = TOAD_COLOR;
    craft.home = { craft }; // not swept away
    craft.storyCraft = true;
    if (game.addVehicle) game.addVehicle(craft);
    else if (game.vehicles) game.vehicles.push(craft);
    return craft;
  }
  function dropCraft() {
    if (!craft) return;
    craft.home = null;
    craft.paintBomb = 0;
    craft.spotOn = false; craft.spotAim = false;
    // A wreck makes room for the next one on the same pad.
    if (craft.wrecked && !craft.removed && game.player.vehicle !== craft && game.removeVehicle) game.removeVehicle(craft);
    craft = null;
  }
  // The player's helicopter now (the mission craft, or the one the host's retry put them in).
  function flown() {
    const v = game.player.vehicle;
    return v && v.kind === 'heli' && !v.wrecked && !v.removed ? v : null;
  }
  function adopt(id) {
    const v = flown();
    if (v && v.spec && v.spec.id === F_CRAFT[id] && v !== craft) { if (craft) craft.home = null; craft = v; craft.home = { craft }; }
    if (craft && id === 'F4') craft.paintBomb = PAINT;
    if (craft && id === 'F3') craft.spotOn = true;
  }
  // A retry in the air: the craft back up (the host put it at the checkpoint; a new one stands on the ground).
  function lift(v, y) {
    if (!v || v.kind !== 'heli') return;
    const g = ground(v.x, v.z);
    if (v.y < g + y) v.y = v.py = g + y;
    v.onGround = false;
    v.vy = 0; v.vx = 0; v.vz = 0;
    v.rotorSpeed = 1;
  }
  const hSpeed = (v) => Math.hypot(v.vx || 0, v.vz || 0);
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

  // ---- F1 Banner Day ----
  function enterF1(index, retry, run, s) {
    if (index === 0 && !retry) { spawnCraft('F1'); resetRings(rings); toast(TOAD.f1); }
    adopt('F1');
    if (s.key === 'rings') {
      s.text = ringLine(rings.count);
      if (retry) {
        // Back at the last ring passed (the passed ones stay passed), facing the next lit one.
        const v = flown();
        const R = P.f1.rings;
        if (v && rings.last >= 0) {
          const g = R[rings.last];
          let nx = g.x, nz = g.z;
          for (let i = 0; i < R.length; i++) if (!rings.passed[i]) { nx = R[i].x; nz = R[i].z; break; }
          v.x = v.px = g.x; v.z = v.pz = g.z; v.heading = v.pheading = Math.atan2(nz - g.z, nx - g.x);
          game.player.x = g.x; game.player.z = g.z;
          if (game.snapCam) game.snapCam();
        }
        lift(v, Math.max(RETRY_Y.F1, rings.last >= 0 ? R[rings.last].y : 0));
      }
    } else if (s.key === 'roof1' && !retry) toast(TOAD.rings);
    else if (s.key === 'roof3' && !retry) toast(TOAD.flyer, 2);
    if (!retry && (s.key === 'roof2' || s.key === 'roof3')) stats.hovers++; // the roof before it held
    if (retry && s.key !== 'rings' && s.key !== 'board') lift(flown(), RETRY_Y.F1);
  }
  function snapF1(W, run, s) {
    const v = flown();
    if (s.key === 'rings') {
      if (v && lset) {
        const i = ringStep(rings, P.f1.rings, lx, ly, lz, v.x, v.y, v.z, run.ease);
        if (i >= 0) { stats.rings++; toast(TOAD.ring, 1.5); s.text = ringLine(rings.count); setLine(s.text); }
      }
      W.holdOk = rings.count >= RING_N;
      return;
    }
    if (s.key.startsWith('roof')) {
      const roof = P.f1.roofs[+s.key[4] - 1];
      W.holdOk = !!v && overRoof(roof, v.x, v.y, v.z, hSpeed(v), run.ease);
    }
  }

  // ---- F2 Roof Service ----
  const T = P ? P.tower : null;
  // The roof as a walkable surface (world/landmarkshapes.js walkSurface) while the player is up there.
  function roofOn(want) {
    if (!T || !city) return;
    let W;
    try { W = walkBoxes(city); } catch { return; }
    if (!Array.isArray(W)) return;
    if (want && !roofWalk) {
      const h = T.h;
      roofWalk = {
        t: 'walk', p: [T.x0, T.z0, T.x1, T.z0, T.x1, T.z1, T.x0, T.z1], f: () => h,
        x0: T.x0, z0: T.z0, x1: T.x1, z1: T.z1, clear: [], cx0: 0, cz0: 0, cx1: -1, cz1: -1, far: false, story: 'F2',
      };
      W.push(roofWalk);
    } else if (!want && roofWalk) {
      const i = W.indexOf(roofWalk);
      if (i >= 0) W.splice(i, 1);
      roofWalk = null;
    }
  }
  // Keeps the walker on the roof (no step off the edge): inside the box, at roof height.
  function holdOnRoof() {
    const w = game.player.walker;
    if (!w || game.player.vehicle) return;
    const x = Math.max(T.x0 + 0.5, Math.min(T.x1 - 0.5, w.x)), z = Math.max(T.z0 + 0.5, Math.min(T.z1 - 0.5, w.z));
    if (x !== w.x || z !== w.z) { w.x = x; w.z = z; }
    w.y = T.h;
    game.player.x = w.x; game.player.z = w.z;
  }
  // Out of the helicopter onto the roof (the game's own exit asks to land first: a roof is high).
  function roofExit() {
    roofOn(true);
    const p = game.player, v = p.vehicle, w = p.walker;
    if (v) {
      v.driver = null;
      p.vehicle = null;
      if (game.setPlayerMode) game.setPlayerMode('foot');
      else p.mode = 'foot';
      if (game.events && game.events.emit) game.events.emit('exit', v);
    }
    if (w) {
      w.x = w.px = T.out.x; w.z = w.pz = T.out.z; w.y = T.h;
      w.heading = w.pheading = Math.PI;
      w.vx = w.vz = 0; w.speed = 0;
    }
    p.x = T.out.x; p.z = T.out.z;
    if (game.snapCam) game.snapCam();
  }
  function spawnAnchors() {
    dropAnchors();
    for (let i = 0; i < ANCHORS; i++) { const q = posts[i]; q.x = T.posts[i].x; q.z = T.posts[i].z; q.y = T.h; q.hp = 1; q.out = false; }
    const crew = game.crew;
    if (crew && crew.spawnGroup) {
      anchors = crew.spawnGroup({ x: T.land.x, z: T.land.z, heading: 0, n: ANCHORS, tag: 'story-f2', hostile: true, weapon: 'pistol' });
      if (anchors) pinAnchors();
    }
  }
  function dropAnchors() {
    if (anchors && game.crew && game.crew.despawn) game.crew.despawn(anchors);
    anchors = null;
  }
  // The Anchors hold their posts on the roof (the crew walks on the ground only): put back every step.
  function pinAnchors() {
    if (!anchors) return;
    const p = game.player;
    for (let i = 0; i < anchors.members.length && i < ANCHORS; i++) {
      const m = anchors.members[i];
      if (!m.active || m.group !== anchors) continue;
      const q = T.posts[i];
      m.x = m.px = q.x; m.z = m.pz = q.z; m.y = T.h;
      m.homeX = m.tx = q.x; m.homeZ = m.tz = q.z;
      m.vx = m.vz = 0; m.speed = 0; m.moving = false;
      if (m.life === 'ok') m.heading = m.pheading = Math.atan2(p.z - q.z, p.x - q.x);
    }
  }
  function anchorsOut() {
    if (anchors && game.crew && game.crew.status) return game.crew.status(anchors).out;
    let n = 0;
    for (let i = 0; i < ANCHORS; i++) if (posts[i].out) n++;
    return n;
  }
  function onRoofCraft(v) {
    return !!v && Math.hypot(v.x - T.land.x, v.z - T.land.z) <= LANDED_R && Math.abs(v.y - T.h) < 1.5;
  }
  // The helicopter on the roof (a retry after a wreck: a new one, standing).
  function craftOnRoof() {
    if (!craft || craft.wrecked || craft.removed) {
      dropCraft();
      try { craft = createAircraft(F_CRAFT.F2, T.land.x, T.land.z, 0, null); } catch (e) { report('craft', e); return; }
      craft.color = TOAD_COLOR;
      craft.home = { craft };
      craft.storyCraft = true;
      if (game.addVehicle) game.addVehicle(craft);
      else if (game.vehicles) game.vehicles.push(craft);
    }
    if (game.player.vehicle === craft) return;
    craft.x = craft.px = T.land.x; craft.z = craft.pz = T.land.z;
    craft.y = craft.py = T.h; craft.onGround = true;
    craft.vx = craft.vz = craft.vy = 0; craft.speed = 0;
    if (craft.spec && craft.spec.health > 0) craft.health = craft.spec.health;
  }
  function board() {
    const p = game.player;
    if (!craft || p.vehicle === craft) return;
    if (game.enterVehicle && game.enterVehicle(craft)) return;
    if (!game.enterVehicle) { craft.driver = 'player'; p.vehicle = craft; p.mode = 'heli'; }
  }
  function enterF2(index, retry, run, s) {
    const k = s.key;
    if (index === 0 && !retry) { spawnCraft('F2'); picked.fill(0); pickedN = 0; dropAnchors(); roofOn(false); toast(TOAD.f2); }
    if (k === 'board' || k === 'land') { adopt('F2'); roofOn(false); return; }
    if (k === 'fight') {
      adopt('F2');
      craftOnRoof();
      roofExit();
      if (!retry || !anchors) spawnAnchors();
      s.text = fightLine(anchorsOut());
      if (!retry) toast(TOAD.out);
    } else if (k === 'cases') {
      roofOn(true);
      if (retry) { craftOnRoof(); roofExit(); }
      dropAnchors();
      s.text = caseLine(pickedN);
      if (!retry) toast(TOAD.clear);
    } else if (k === 'aboard') {
      roofOn(true);
      craftOnRoof();
      if (retry) roofExit();
      const h = heatOf();
      if (h && retry) resetHeat(h);
    } else if (k === 'escape') {
      roofOn(false);
      adopt('F2');
      starSeen = false;
      raiseHeat(F2_STARS);
      if (!retry) toast(TOAD.aboard);
    }
  }
  function snapF2(W, run, s) {
    const k = s.key, p = game.player, v = flown();
    if (k === 'land') { W.beat = !!v && v.onGround && onRoofCraft(v); return; }
    if (k === 'fight' || k === 'cases' || k === 'aboard') {
      holdOnRoof();
      if (craft && !craft.wrecked && p.vehicle !== craft && Math.abs(craft.y - T.h) > 0.5) craftOnRoof();
    }
    if (k === 'fight') {
      pinAnchors();
      const n = anchorsOut();
      if (n > stats.out) stats.out = n;
      const need = Math.max(1, Math.ceil(ANCHORS * run.ease - 1e-9));
      const t = fightLine(Math.min(n, ANCHORS));
      if (t !== s.text) { s.text = t; setLine(t); }
      W.beat = n >= need;
      return;
    }
    if (k === 'cases') {
      const w = p.walker;
      if (w && !p.vehicle) {
        for (let i = 0; i < CASES; i++) {
          if (picked[i]) continue;
          const c = T.cases[i];
          if ((w.x - c.x) * (w.x - c.x) + (w.z - c.z) * (w.z - c.z) <= CASE_R * CASE_R) {
            picked[i] = 1; pickedN++; stats.cases = pickedN;
            toast(TOAD.case, 1.5);
            s.text = caseLine(pickedN); setLine(s.text);
          }
        }
      }
      W.beat = pickedN >= CASES;
      return;
    }
    if (k === 'aboard') {
      const w = p.walker;
      if (craft && w && !p.vehicle && Math.hypot(w.x - craft.x, w.z - craft.z) <= BOARD_R) board();
      W.beat = !!craft && p.vehicle === craft;
      return;
    }
    if (k === 'escape') {
      const h = heatOf();
      if (h) { h.ceiling = F2_STARS; if (h.level > 0) starSeen = true; }
      if (!craft || craft.wrecked || craft.removed) { W.busted = true; return; }
      const home = !!v && v.onGround && Math.hypot(v.x - P.pad.pad.x, v.z - P.pad.pad.z) <= PAD_R;
      W.beat = home || (!!h && starSeen && h.level === 0) || !h;
      if (W.beat && h && home) { resetHeat(h); game.player.wanted = 0; }
    }
  }

  // ---- F3 Eye in the Sky ----
  const C3 = P ? P.chase : null;
  const startS = 40; // m along the line where the car waits (the tow truck behind it)
  function placeChase(s, state) {
    placeOn(getaway, C3, s); snapCar(getaway.v);
    placeOn(tow, C3, Math.max(0, s - TOW_BACK)); snapCar(tow.v);
    getaway.state = tow.state = state;
  }
  function enterF3(index, retry, run, s) {
    const k = s.key;
    if (index === 0 && !retry) {
      spawnCraft('F3');
      beamResume(beam, 0);
      placeChase(startS, 'parked');
      if (game.daynight && game.daynight.setHour) game.daynight.setHour(F3_HOUR);
      toast(TOAD.f3);
    }
    adopt('F3');
    if (k === 'find') { if (retry) placeChase(startS, 'parked'); return; }
    if (k[0] === 'b') {
      const i = +k[1] - 1; // 0, 1, 2
      if (retry) {
        beamResume(beam, i * BEAM_MARK);
        placeChase(cpAlong[index], 'run');
        lift(flown(), RETRY_Y.F3);
      } else {
        cpAlong[index] = getaway.s;
        if (i === 0) { beamResume(beam, 0); toast(TOAD.lit, 2); } else toast(TOAD.mark, 2);
      }
      s.text = beamLine(beam.total);
      return;
    }
    if (k === 'land' && !retry) toast(TOAD.land);
  }
  function stepChase(dt, pace) {
    if (getaway.state !== 'run') { snapCar(getaway.v); snapCar(tow.v); return; }
    const s = Math.min(C3.total, getaway.s + pace * dt);
    placeOn(getaway, C3, s);
    placeOn(tow, C3, Math.max(0, s - TOW_BACK));
    getaway.v.speed = tow.v.speed = pace;
    if (tick % CLEAR_EVERY === 0) clearNear(getaway.v.x, getaway.v.z, CLEAR_R);
  }
  function snapF3(W, run, s) {
    const k = s.key, v = flown(), car = getaway.v;
    if (k === 'board') return;
    stepChase(STEP, GETAWAY_PACE * run.ease);
    if (k === 'find') {
      W.beat = !!v && Math.hypot(v.x - car.x, v.z - car.z) <= BEAM_FIND_R;
      if (W.beat) { getaway.state = tow.state = 'run'; }
      return;
    }
    if (getaway.s >= C3.total - 1) { W.busted = true; s.failText = F3_AWAY_LINE; return; }
    if (k[0] === 'b') s.failText = F3_DARK_LINE;
    if (k[0] === 'b') {
      const lit = !!v && beamOnCar(v.x, v.y, v.z, v.heading, ground(v.x, v.z), car.x, car.z, SPOT, run.ease);
      if (v) {
        v.spotOn = true;
        v.spotAim = lit;
        if (lit) { v.spotX = car.x; v.spotY = 0.8; v.spotZ = car.z; }
      }
      const r = beamStep(beam, lit, STEP, run.ease);
      if (beam.total > stats.beamMax) stats.beamMax = beam.total;
      const t = beamLine(beam.total);
      if (t !== s.text) { s.text = t; setLine(t); }
      const i = +k[1];
      W.beat = beam.total + 1e-9 >= Math.min(BEAM_NEED, i * BEAM_MARK);
      if (r === BEAM_DARK && !W.beat) { W.busted = true; toast(TOAD.dark, 2); }
      return;
    }
    if (k === 'land') {
      if (v) v.spotAim = false;
      W.beat = !!v && landedAhead(v.onGround, v.x, v.z, car.x, car.z, car.heading);
    }
  }

  // ---- F4 Paint the Town ----
  const C4 = P ? P.convoy : null;
  function placeTruck(i) {
    const c = trucks[i];
    let side = 0;
    if (painted[i]) side = SKID_SIDE * Math.min(1, skidT[i] / SKID_S);
    placeOn(c, C4, along[i], side);
    if (painted[i]) c.v.heading += 0.5 * Math.min(1, skidT[i] / SKID_S);
    TX[i] = c.v.x; TZ[i] = c.v.z; TH[i] = c.v.heading;
  }
  function resetConvoy() {
    for (let i = 0; i < TRUCKS; i++) {
      along[i] = (TRUCKS - 1 - i) * TRUCK_GAP; painted[i] = 0; skidT[i] = 0;
      trucks[i].v.color = ANCHOR_VIOLET;
      trucks[i].state = 'wait';
      placeTruck(i); snapCar(trucks[i].v);
    }
    paintedN = 0; convoyGo = false; arrived = false;
  }
  function enterF4(index, retry, run, s) {
    const k = s.key;
    if (index === 0 && !retry) { spawnCraft('F4'); resetConvoy(); toast(TOAD.f4); }
    adopt('F4');
    if (k === 'find') { if (retry) resetConvoy(); return; }
    if (k[0] === 'p') {
      if (retry) {
        convoyRestart(along, painted);
        arrived = false;
        for (let i = 0; i < TRUCKS; i++) { placeTruck(i); snapCar(trucks[i].v); }
        lift(flown(), RETRY_Y.F4);
      }
    }
  }
  function stepConvoy(dt, pace) {
    for (let i = 0; i < TRUCKS; i++) {
      const c = trucks[i];
      if (painted[i]) { if (skidT[i] < SKID_S) skidT[i] += dt; c.v.speed = 0; } else if (convoyGo) {
        along[i] = Math.min(C4.total, along[i] + pace * dt);
        c.v.speed = pace;
        if (along[i] >= C4.total - 0.5) arrived = true;
      }
      placeTruck(i);
      c.state = 'run';
    }
    if (convoyGo && tick % CLEAR_EVERY === 0) {
      for (let i = 0; i < TRUCKS; i++) if (!painted[i]) { clearNear(TX[i], TZ[i], CLEAR_R); break; }
    }
  }
  function snapF4(W, run, s) {
    const k = s.key, v = flown();
    if (k === 'board') return;
    stepConvoy(STEP, CONVOY_PACE * run.ease);
    if (k === 'find') {
      W.beat = !!v && Math.hypot(v.x - TX[0], v.z - TZ[0]) <= CONVOY_SEE;
      if (W.beat && !convoyGo) { convoyGo = true; toast(TOAD.roll); }
      return;
    }
    convoyGo = true;
    if (arrived) { W.busted = true; return; }
    W.beat = paintedN >= +k[1];
  }
  function onPaint(e) {
    if (mine !== 'F4' || !e || stageKey[0] !== 'p') return;
    stats.bombs++;
    const i = paintHit(TX, TZ, painted, e.x, e.z);
    if (i < 0) return;
    painted[i] = 1; skidT[i] = 0; paintedN++;
    stats.painted = paintedN;
    trucks[i].v.color = PAINT; // drawn again in tangerine
    toast(paintedN >= TRUCKS ? TOAD.done : TOAD.painted, 2);
  }

  // ---- registering ----
  const snaps = { F1: snapF1, F2: snapF2, F3: snapF3, F4: snapF4 };
  const enters = { F1: enterF1, F2: enterF2, F3: enterF3, F4: enterF4 };
  const START = P ? { x: P.pad.start.x, z: P.pad.start.z, heading: P.pad.start.heading, street: 'Ocean Drive' } : null;
  function content(id, stages, par) {
    return {
      stages, par, start: START,
      ride: (s) => (s.host === 'board' ? craft : null),
      snapshot(g, W, run, s) {
        if (run.ss === 1 || s.key !== stageKey) { stageKey = s.key; }
        tick++;
        const v = flown();
        try {
          snaps[id](W, run, s);
        } catch (e) {
          report('snapshot', e);
        }
        if (v) { lx = v.x; ly = v.y; lz = v.z; lset = true; } else lset = false;
        if (game.actors && game.actors.length > stats.actorsMax) stats.actorsMax = game.actors.length;
      },
      enter(g, run, index, retry) {
        mine = id;
        const s = run.def.stages[index];
        stageKey = s.key;
        lineShown = '';
        markKey = '-';
        lset = false;
        try {
          enters[id](index, retry, run, s);
        } catch (e) {
          report('enter', e);
        }
      },
      objective(g, run, s, out) {
        return aimAt(id, run, s, out);
      },
    };
  }
  // The goal marker (story.mark), set again only when it changes.
  function mark(key, x, z, r, y = 0, kind = 'ground', dir = 0) {
    if (key === markKey) return;
    markKey = key;
    story.mark(x, z, r, y, kind, dir);
  }
  // Where the GPS points, and the goal marker (a sky ring, a roof pad).
  function aimAt(id, run, s, out) {
    const k = s.key;
    if (k === 'board') {
      if (!craft) return false;
      out.x = craft.x; out.z = craft.z;
      return true;
    }
    if (id === 'F1') {
      if (k === 'rings') {
        const R = P.f1.rings;
        for (let i = 0; i < R.length; i++) {
          if (rings.passed[i]) continue;
          out.x = R[i].x; out.z = R[i].z;
          mark('r' + i, R[i].x, R[i].z, R[i].r, R[i].y, 'ring', Math.PI / 2);
          return true;
        }
        return false;
      }
      const roof = P.f1.roofs[+k[4] - 1];
      out.x = roof.x; out.z = roof.z;
      mark(k, roof.x, roof.z, 6, roof.h + 1, 'pad');
      return true;
    }
    if (id === 'F2') {
      if (k === 'land') { out.x = T.land.x; out.z = T.land.z; mark('land', T.land.x, T.land.z, 8, T.h + 1, 'pad'); return true; }
      if (k === 'fight') { mark('', 0, 0, 0); return false; }
      if (k === 'cases') {
        for (let i = 0; i < CASES; i++) {
          if (picked[i]) continue;
          out.x = T.cases[i].x; out.z = T.cases[i].z;
          mark('c' + i, T.cases[i].x, T.cases[i].z, 1.5, T.h + 1, 'pad');
          return true;
        }
        return false;
      }
      if (k === 'aboard') { if (!craft) return false; out.x = craft.x; out.z = craft.z; mark('', 0, 0, 0); return true; }
      out.x = P.pad.pad.x; out.z = P.pad.pad.z;
      mark('pad', P.pad.pad.x, P.pad.pad.z, 10);
      return true;
    }
    if (id === 'F3') { out.x = getaway.v.x; out.z = getaway.v.z; return true; }
    if (id === 'F4') {
      for (let i = 0; i < TRUCKS; i++) if (!painted[i]) { out.x = TX[i]; out.z = TZ[i]; return true; }
      return false;
    }
    return false;
  }
  const why = {};
  if (on && P) {
    why.F1 = story.register('F1', content('F1', f1Stages(P.f1.rings)));
    why.F2 = story.register('F2', content('F2', f2Stages()));
    why.F3 = story.register('F3', content('F3', f3Stages()));
    why.F4 = story.register('F4', content('F4', f4Stages()));
  }

  function endMine() {
    const was = mine;
    dropAnchors();
    roofOn(false);
    for (let i = 0; i < cars.length; i++) cars[i].state = '';
    if (craft) {
      craft.spotAim = false;
      if (was === 'F3') craft.spotOn = false;
      craft.paintBomb = 0;
    }
    dropCraft();
    if (lineShown && game.hud && game.hud.setEvent) game.hud.setEvent(null);
    lineShown = '';
    mine = ''; stageKey = '';
  }

  const events = game.events;
  if (on && events && events.on) {
    events.on('paintBomb', onPaint);
    events.on('storyDone', (e) => {
      const id = e && e.id;
      if (!id || id !== mine) return;
      if (id === 'F1') { stats.hovers++; toast(TOAD.oda, 3); }
      else if (id === 'F2') toast(TOAD.home, 3);
      else if (id === 'F3') { getaway.state = tow.state = 'parked'; toast(TOAD.hands, 3); }
      else if (id === 'F4') toast(TOAD.done, 3);
      endMine();
      if (id === 'F3') getaway.state = tow.state = 'caught'; // the caught car stays where it stopped while the player is near
    });
    events.on('storyQuit', () => { if (mine) endMine(); });
    events.on('progressReset', () => endMine());
  }

  // ---- drawing (only with a scene) ----
  const shows = on && !!game.scene && typeof document !== 'undefined';
  const caseMeshes = [];
  function drawCar(c, alpha, time, want) {
    const k = game.kinds && game.kinds.car;
    if (!want) { if (c.mesh) c.mesh.visible = false; return; }
    if (c.mesh && c.mesh.userData.storyColor !== c.v.color) {
      if (c.mesh.parent) c.mesh.parent.remove(c.mesh);
      c.mesh = null;
    }
    if (!c.mesh && k) {
      try { c.mesh = k.createMesh(c.v.spec, c.v.color); c.mesh.name = 'story-f-car'; c.mesh.userData.storyColor = c.v.color; game.scene.add(c.mesh); } catch (e) { c.mesh = null; report('mesh', e); }
    }
    if (!c.mesh) return;
    c.mesh.visible = true;
    k.updateMesh(c.mesh, c.v, alpha, time);
  }
  function drawCases(show) {
    if (!show && !caseMeshes.length) return;
    if (show && !caseMeshes.length) {
      try { for (let i = 0; i < CASES; i++) { const m = makeCase(); game.scene.add(m); caseMeshes.push(m); } } catch (e) { report('cases', e); return; }
    }
    for (let i = 0; i < caseMeshes.length; i++) {
      const m = caseMeshes[i];
      m.visible = show && !picked[i];
      if (m.visible) { m.position.set(T.cases[i].x, T.h + 0.02, T.cases[i].z); m.rotation.y = i * 0.7; }
    }
  }

  const sys = {
    name: 'storychainf',
    why,
    get places() { return P; },
    get mine() { return mine; },
    get stage() { return stageKey; },
    get craft() { return craft; },
    get anchors() { return anchors; },
    get rings() { return rings; },
    get beam() { return beam; },
    get painted() { return paintedN; },
    get roofOn() { return !!roofWalk; },
    getaway, tow, trucks, along, stats,
    fixedUpdate() {
      if (!on) return;
      if (mine && story.active !== mine) endMine(); // a load or a reset dropped the run
      if (getaway.state === 'caught' && !mine) {
        const p = game.player;
        if (Math.hypot(p.x - getaway.v.x, p.z - getaway.v.z) > 300) getaway.state = tow.state = '';
      }
    },
    render(alpha) {
      if (!shows) return;
      const time = game.time || 0;
      const f3 = getaway.state !== '';
      drawCar(getaway, alpha, time, f3);
      drawCar(tow, alpha, time, f3);
      for (let i = 0; i < TRUCKS; i++) drawCar(trucks[i], alpha, time, mine === 'F4' && trucks[i].state !== '');
      drawCases(mine === 'F2' && (stageKey === 'fight' || stageKey === 'cases' || stageKey === 'land'));
    },
    dispose() {
      endMine();
      for (let i = 0; i < cars.length; i++) if (cars[i].mesh && cars[i].mesh.parent) cars[i].mesh.parent.remove(cars[i].mesh);
      for (const m of caseMeshes) if (m.parent) m.parent.remove(m);
    },
  };
  game.storyChainF = sys;
  return sys;
}
