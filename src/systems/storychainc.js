// Chain C, Saturday Smash (docs/DESIGN_PLAY.md 2.4 chain C and 4, package
// 9) in the running game: Kip Dufresne's C1 Opening Act, C2 Wrecking Hour,
// C3 Wrong Way Derby and C4 The Big Splash, laid over the story table with
// game.story.register (the WP4 pattern of systems/storyslice.js). The data,
// places and Kip's lines are src/world/sbchainc.js.
//
//   C1: three mission ramps (systems/stunts.js addSpot) along the promenade,
//       the ramp truck beside the second, four parked buses after the third
//       (real bus bodies the flying car passes over, `flyOver`, and solid
//       circles BUS_H high in the collision world, so a short jump hits
//       them); each ramp counts its best landed jump; 3,000 in 90 s.
//   C2: a crew cab; twelve violet cabanas in a row (hit an end one and the
//       row goes down like dominoes), flags and signboards, three Anchors
//       cars nose to tail at a third of their health (one ram, then the
//       chain blast of systems/combat.js); 25 props and 3 cars in 60 s.
//   C3: the top of Collins in the oncoming lane at sunset; head-on misses
//       (game.flow.headOns) count, a hard crash (game.flow.crashes) costs 2.
//   C4: a ramp at the pier's end, Brine's boat crossing under the arc, the
//       marked sand bar a landing pad (a mission spot); a landing anywhere
//       else is a splash and the run is back at the run-up in 1 s (the host's
//       retry); 3 frames held at the top of the arc; the replay clip saved
//       on landing (game.replay.save).
//
// Props and meshes are made only when game.scene exists; the rules run with
// a fake game in node (test/chainc.test.js).
import { makeSpot } from '../world/stunts.js';
import {
  KIP, C1_MEDAL_LINE, KIP_COLOR, ANCHOR_VIOLET, BRINE_GREEN,
  c1Layout, c1Stages, c1Line, c1Short, C1_NEED, BUS_SPEC, BUS_R, BUS_H, num,
  c2Layout, c2Stages, c2Line, C2_CARS, C2_KNOCK, C2_KNOCK_SPEED, C2_CAR_HEALTH, C2_CAR_SPEC, C2_CABANAS, DOMINO_S,
  c3Place, c3Stages, c3Line, C3_CRASH_COST, C3_SPEC, C3_HOUR,
  c4Layout, c4Stages, onBar, boatAt, C4_SPLASH, C4_BAD, C4_SINK, C4_MERCY_BOOST, C4_APEX_HOLD, C4_BOAT,
} from '../world/sbchainc.js';
import { createVehicle } from '../entities/vehicle.js';
import { createBoat } from '../entities/boat.js';
import { makeRampTrailer } from '../render/jobprops.js';
import { makeSandBar } from '../render/smashprops.js';
import { createTurfProps } from '../render/turfprops.js';

export const KIP_AHEAD = 16; // m ahead of the start in the lane: where Kip's car waits
export const PROP_FLOW = 60; // flow points for an Anchor prop (3.1, as systems/turf.js)
const FAR = 1e9;

export function createStoryChainC(game) {
  const story = game.story;
  const city = game.city;
  const on = !!(story && story.on && city);
  const toast = (t, s = 3) => { if (game.hud && game.hud.toast) game.hud.toast(t, s, 'info'); };
  const calm = () => !!(game.progress && game.progress.settings && game.progress.settings.reduceMotion);

  // ---- places (once) ----
  const L1 = on ? c1Layout(city) : null;
  const L2 = on ? c2Layout(city) : null;
  const P3 = on ? c3Place(city) : null;
  const L4 = on ? c4Layout(city) : null;
  const S1 = L1 ? c1Stages(L1) : null;
  const S2 = L2 ? c2Stages(L2) : null;
  const S3 = P3 ? c3Stages(P3) : null;
  const S4 = L4 ? c4Stages(L4) : null;
  const c1Spots = L1 ? L1.ramps.map((r) => makeSpot('story_c1_' + r.key, r.name, r.x, r.z, r.heading, r.shape, false)) : [];
  const c4Spot = L4 ? makeSpot('story_c4_ramp', 'Pier ramp', L4.ramp.x, L4.ramp.z, L4.ramp.heading, L4.ramp.shape, false) : null;
  const barSpot = L4 ? makeSpot('story_c4_bar', 'Sand bar', L4.bar.x, L4.bar.z, 0, L4.bar.shape, false) : null;
  const deckSpot = L4 ? makeSpot('story_c4_deck', 'Pier deck', L4.deck.x, L4.deck.z, 0, L4.deck.shape, false) : null;

  // ---- run state (one mission at a time) ----
  let mine = '', stageKey = '';
  let kipCar = null;
  // C1
  const c1Best = new Float64Array(3), c1Tried = new Uint8Array(3);
  let c1Text = -1;
  const buses = [], busShapes = [];
  let truck = null;
  // C2
  const c2Props = L2 ? L2.props : [];
  const knocked = new Uint8Array(c2Props.length);
  const PX = new Float64Array(c2Props.length), PZ = new Float64Array(c2Props.length), PR2 = new Float64Array(c2Props.length);
  for (let i = 0; i < c2Props.length; i++) {
    const p = c2Props[i], r = C2_KNOCK[p.kind] || 1.5;
    PX[i] = p.x; PZ[i] = p.z; PR2[i] = r * r;
  }
  const c2Cars = [];
  const c2Wrecked = new Uint8Array(C2_CARS);
  let c2Count = 0, c2Dirty = true, dominoDir = 0, dominoNext = -1, dominoT = 0, c2Text = -1;
  // C3
  let c3Count = 0, c3Heads = 0, c3Crashes = 0, c3Text = -1;
  // C4
  let boat = null, c4T = 0;
  let c4Landed = false, c4Splash = false, c4Bad = false, apexDone = false, lastVy = 0;
  let landX = 0, landZ = 0, splX = 0, splZ = 0;
  const boatPos = { x: 0, z: 0, heading: 0, speed: 0 };
  let lastSplash = { t: -1, x: 0, z: 0 };

  // ---- props and crafts ----
  const scene = game.scene || null;
  const trailers = new Map();
  let sandBar = null, propMesh = null;
  const report = (where, e) => { if (game.errors && game.errors.report) game.errors.report('storychainc.' + where, e); };
  function showTrailer(spot, show) {
    if (!scene) return;
    let m = trailers.get(spot);
    if (!m && show) {
      try { m = makeRampTrailer(spot); scene.add(m); trailers.set(spot, m); } catch (e) { report('trailer', e); return; }
    }
    if (m) m.visible = show;
  }
  function showSandBar(show) {
    if (!scene || !L4) return;
    if (!sandBar && show) {
      try { sandBar = makeSandBar(L4.bar, game.seaY ?? -0.6); scene.add(sandBar); } catch (e) { report('sandbar', e); return; }
    }
    if (sandBar) sandBar.visible = show;
  }
  function showProps(show) {
    if (!scene || !c2Props.length || typeof document === 'undefined') return;
    if (!propMesh && show) {
      try { propMesh = createTurfProps(scene, c2Props); } catch (e) { report('props', e); return; }
      c2Dirty = true;
    }
    if (propMesh) propMesh.mesh.visible = show;
  }
  const stands = (i) => !knocked[i];

  function addSpot(sp) {
    const st = game.stunts;
    if (!sp || !st) return;
    if (st.addSpot) st.addSpot(sp);
    else if (Array.isArray(st.spots) && st.spots.indexOf(sp) < 0) { sp.mission = true; st.spots.push(sp); }
  }
  function removeSpot(sp) {
    const st = game.stunts;
    if (!sp || !st) return;
    if (st.removeSpot) st.removeSpot(sp);
    else if (Array.isArray(st.spots)) { const i = st.spots.indexOf(sp); if (i >= 0) st.spots.splice(i, 1); }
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
  const drop = (v) => {
    if (!v) return;
    v.home = null;
    if (!v.removed && game.player.vehicle !== v && game.removeVehicle) game.removeVehicle(v);
  };
  const clearNear = (x, z, r) => { if (game.traffic && game.traffic.clearNear) game.traffic.clearNear(x, z, r); };
  function spawnKipCar(id, spec, at) {
    if (kipCar && !kipCar.removed && !kipCar.wrecked && kipCar.spec && kipCar.spec.id === spec) return;
    let x, z, h;
    if (at) { x = at.x; z = at.z; h = at.heading; } else {
      const st = story.placeOf(id);
      if (!st) return;
      h = st.heading; x = st.x + Math.cos(h) * KIP_AHEAD; z = st.z + Math.sin(h) * KIP_AHEAD;
    }
    clearNear(x, z, 10);
    if (kipCar) drop(kipCar);
    kipCar = addCar(spec, x, z, h, KIP_COLOR);
    if (kipCar) kipCar.asleep = true;
  }

  // ---- C1 ----
  function busCircles(enable) {
    const col = game.collision;
    if (!L1 || !col || !col.addCircle) return;
    if (!busShapes.length && enable) for (const c of L1.busCircles) busShapes.push(col.addCircle(c.x, c.z, BUS_R, BUS_H, 'story-bus'));
    for (const s of busShapes) col.setEnabled(s, enable);
  }
  function setupC1() {
    for (const sp of c1Spots) { addSpot(sp); showTrailer(sp, true); }
    for (let i = 0; i < L1.buses.length; i++) {
      const b = L1.buses[i];
      if (buses[i] && !buses[i].removed) continue;
      clearNear(b.x, b.z, 8);
      const v = addCar(BUS_SPEC, b.x, b.z, b.heading, -1);
      if (v) { v.asleep = true; v.flyOver = true; }
      buses[i] = v;
    }
    if (!truck || truck.removed) {
      truck = addCar('truck', L1.truck.x, L1.truck.z, L1.truck.heading, 0xe8e2d4);
      if (truck) truck.asleep = true;
    }
    busCircles(true);
  }
  function teardownC1() {
    for (const sp of c1Spots) { removeSpot(sp); showTrailer(sp, false); }
    for (let i = 0; i < buses.length; i++) { drop(buses[i]); buses[i] = null; }
    drop(truck); truck = null;
    busCircles(false);
  }
  function resetC1() {
    c1Best.fill(0); c1Tried.fill(0); c1Text = -1;
  }
  function snapC1(W, run, s) {
    if (s.key !== 'jumps') return;
    const need = Math.ceil(C1_NEED * run.ease - 1e-9);
    let total = 0, tried = 0;
    for (let i = 0; i < 3; i++) { total += c1Best[i]; tried += c1Tried[i]; }
    W.style = total;
    const key = tried * 1e7 + total;
    if (key !== c1Text) { c1Text = key; s.text = c1Line(tried, total); }
    W.holdOk = tried === 3 && total >= need;
    if (c1Tried[2] && total < need) { s.failText = c1Short(total, need); W.busted = true; } else s.failText = undefined;
  }
  function enterC1(index, retry) {
    if (index === 0 && !retry) { setupC1(); spawnKipCar('C1', 'sports'); toast(KIP.car); } else if (index === 1 && !retry) toast(KIP.runup);
    else if (index === 2) { resetC1(); if (!retry) toast(KIP.c1go); }
  }
  function c1Jump(i, e) {
    c1Tried[i] = 1;
    const pts = e.ok ? e.points : 0;
    if (pts > c1Best[i]) c1Best[i] = pts;
    toast(L1.ramps[i].name + ': ' + (e.ok ? num(pts) : 'no points'), 2);
    if (i === 0 && e.ok) toast(KIP.kicker, 2);
    else if (i === 1 && e.ok) toast(KIP.truck, 2);
  }

  // ---- C2 ----
  function spawnC2Cars() {
    for (let i = 0; i < L2.cars.length; i++) {
      const c = L2.cars[i];
      if (c2Cars[i]) drop(c2Cars[i]);
      const v = addCar(C2_CAR_SPEC, c.x, c.z, c.heading, ANCHOR_VIOLET);
      if (v) { v.asleep = true; if (v.spec && v.spec.health > 0) v.health = v.spec.health * C2_CAR_HEALTH; }
      c2Cars[i] = v;
    }
    c2Wrecked.fill(0);
  }
  function resetC2() {
    knocked.fill(0);
    c2Count = 0; c2Dirty = true; dominoDir = 0; dominoNext = -1; dominoT = 0; c2Text = -1;
  }
  function setupC2() { resetC2(); spawnC2Cars(); showProps(true); }
  function teardownC2() { showProps(false); for (let i = 0; i < c2Cars.length; i++) { drop(c2Cars[i]); c2Cars[i] = null; } }
  function knock(i, byCar) {
    if (knocked[i]) return;
    knocked[i] = 1;
    c2Dirty = true;
    c2Count++;
    const p = c2Props[i];
    if (game.flow && game.flow.feed) game.flow.feed('other', PROP_FLOW, p.kind === 'flag' ? 'Anchor flag' : p.kind === 'sign' ? 'Anchor sign' : 'Anchor cabana');
    // An end cabana hit by the car: the row goes down like dominoes toward the other end.
    if (byCar && p.kind === 'cabana' && (p.row === 0 || p.row === C2_CABANAS - 1) && dominoDir === 0) {
      dominoDir = p.row === 0 ? 1 : -1;
      dominoNext = p.row + dominoDir;
      dominoT = DOMINO_S;
      toast(KIP.domino, 2);
    }
  }
  function stepC2(dt) {
    const v = game.player.vehicle;
    if (v && Math.abs(v.speed || 0) >= C2_KNOCK_SPEED) {
      for (let i = 0; i < PX.length; i++) {
        if (knocked[i]) continue;
        const dx = PX[i] - v.x, dz = PZ[i] - v.z;
        if (dx * dx + dz * dz <= PR2[i]) knock(i, true);
      }
    }
    if (dominoDir !== 0) {
      dominoT -= dt;
      while (dominoDir !== 0 && dominoT <= 1e-9) {
        if (dominoNext < 0 || dominoNext >= C2_CABANAS) { dominoDir = 0; break; }
        knock(dominoNext, false); // the cabanas are the row's first C2_CABANAS props, index == row
        dominoNext += dominoDir;
        dominoT += DOMINO_S;
      }
    }
    for (let i = 0; i < c2Cars.length; i++) {
      const c = c2Cars[i];
      if (c && !c2Wrecked[i] && c.wrecked) { c2Wrecked[i] = 1; if (c2WreckedCount() === 1) toast(KIP.cars, 2); }
    }
  }
  function c2WreckedCount() {
    let n = 0;
    for (let i = 0; i < C2_CARS; i++) n += c2Wrecked[i];
    return n;
  }
  function snapC2(W, run, s) {
    if (s.key !== 'smash') return;
    const need = run.eff.need > 0 ? run.eff.need : 1;
    const cars = c2WreckedCount();
    const key = c2Count * 100 + cars + need * 10000;
    if (key !== c2Text) { c2Text = key; s.text = c2Line(c2Count, need, cars, C2_CARS); }
    W.holdOk = c2Count >= need && cars >= C2_CARS;
  }
  function enterC2(index, retry) {
    if (index === 0 && !retry) { spawnKipCar('C2', 'crewcab'); toast(KIP.cab); } else if (index === 1 && !retry) { setupC2(); toast(KIP.beach); } else if (index === 2 && retry) { resetC2(); spawnC2Cars(); }
  }

  // ---- C3 ----
  function snapC3(W, run, s) {
    if (s.key !== 'derby') return;
    const f = game.flow;
    if (f) {
      const h = f.headOns || 0, c = f.crashes || 0;
      if (h > c3Heads) { c3Count += h - c3Heads; c3Heads = h; toast('Kip: ' + c3Count + '!', 1.5); }
      if (c > c3Crashes) { c3Count = Math.max(0, c3Count - C3_CRASH_COST * (c - c3Crashes)); c3Crashes = c; toast(KIP.crash, 1.5); }
    }
    const need = run.eff.need > 0 ? run.eff.need : 1;
    const key = c3Count * 100 + need;
    if (key !== c3Text) { c3Text = key; s.text = c3Line(c3Count, need); }
    W.holdOk = c3Count >= need;
  }
  function enterC3(index, retry) {
    if (index === 0 && !retry) { spawnKipCar('C3', C3_SPEC, P3); toast(KIP.c3car); } else if (index === 1) {
      c3Count = 0; c3Text = -1;
      c3Heads = game.flow ? game.flow.headOns || 0 : 0;
      c3Crashes = game.flow ? game.flow.crashes || 0 : 0;
      if (!retry) {
        if (game.daynight && game.daynight.setHour) game.daynight.setHour(C3_HOUR);
        toast(KIP.c3go);
      }
    }
  }

  // ---- C4 ----
  function setupC4() {
    addSpot(c4Spot); addSpot(barSpot); addSpot(deckSpot);
    showTrailer(c4Spot, true);
    showSandBar(true);
    if (!boat || boat.removed) {
      boatAt(L4, 0, boatPos);
      try { boat = createBoat(C4_BOAT.spec, boatPos.x, boatPos.z, boatPos.heading, null); } catch { boat = null; }
      if (boat && game.addVehicle) { boat.color = BRINE_GREEN; boat.home = { craft: boat }; boat.storyCraft = true; game.addVehicle(boat); } else boat = null;
    }
    c4T = 0;
  }
  function teardownC4() {
    removeSpot(c4Spot); removeSpot(barSpot); removeSpot(deckSpot);
    if (c4Spot) c4Spot.boost = 0;
    showTrailer(c4Spot, false);
    showSandBar(false);
    drop(boat); boat = null;
  }
  function resetC4() { c4Landed = false; c4Splash = false; c4Bad = false; apexDone = false; lastVy = 0; }
  function snapC4(W, run, s) {
    if (s.key === 'jump') {
      // The goto passes only by a landing on the bar (its ring is the bar's mark).
      if (c4Landed) { W.x = L4.bar.x; W.z = L4.bar.z; } else { W.x = FAR; W.z = FAR; }
      if (c4Splash || c4Bad) { s.failText = c4Splash ? C4_SPLASH : C4_BAD; W.busted = true; } else s.failText = undefined;
    } else if (s.key === 'land') W.holdOk = true;
  }
  function enterC4(index, retry) {
    if (index === 0 && !retry) { setupC4(); spawnKipCar('C4', 'sports'); toast(KIP.pier); } else if (index === 2) {
      resetC4();
      if (c4Spot) c4Spot.boost = C4_MERCY_BOOST[Math.max(0, Math.min(2, story.run ? story.run.tier : 0))];
      if (!retry) toast(KIP.c4go);
    } else if (index === 3) {
      toast(KIP.land, 3);
      if (game.events) game.events.emit('reward', 0, 'story');
    }
  }
  function c4Jump(e) {
    const v = game.player.vehicle;
    if (!v) return;
    if (onBar(L4, v.x, v.z)) {
      if (e.ok) { c4Landed = true; landX = v.x; landZ = v.z; } else c4Bad = true;
    } else {
      c4Splash = true; splX = v.x; splZ = v.z;
      lastSplash.t = game.time || 0; lastSplash.x = v.x; lastSplash.z = v.z;
      if (game.events) game.events.emit('splash', v.x, v.z, 2);
      toast(KIP.splash, 2);
    }
  }
  function stepC4(dt) {
    c4T += dt;
    if (boat && !boat.removed) {
      boatAt(L4, c4T, boatPos);
      boat.px = boat.x; boat.pz = boat.z; boat.pheading = boat.heading;
      boat.x = boatPos.x; boat.z = boatPos.z; boat.heading = boatPos.heading;
      boat.vx = Math.cos(boatPos.heading) * boatPos.speed; boat.vz = Math.sin(boatPos.heading) * boatPos.speed;
      boat.speed = boatPos.speed; boat.yawRate = 0;
    }
    const v = game.player.vehicle;
    if (!v) return;
    const run = story.run;
    if (stageKey === 'jump' && v.air && v.air.on && v.air.spot === c4Spot) {
      const vy = v.air.vy;
      if (!apexDone && lastVy > 0 && vy <= 0) {
        apexDone = true;
        if (game.hitStop && !calm()) game.hitStop(C4_APEX_HOLD);
      }
      lastVy = vy;
    }
    // Landed on the bar: the car sticks there (the sea's edge rule would slide it ashore).
    if (c4Landed && (stageKey === 'jump' || stageKey === 'land')) {
      v.x = v.px = landX; v.z = v.pz = landZ;
      v.vx = 0; v.vz = 0; v.speed = 0; v.yawRate = 0;
      v.meshDirty = true;
    }
    // Splashed: the car sits sunk where it hit the water until the retry.
    if (c4Splash && run && run.phase === 'retry') {
      v.x = v.px = splX; v.z = v.pz = splZ;
      v.y = (game.seaY ?? -0.6) - C4_SINK;
      v.vx = 0; v.vz = 0; v.speed = 0; v.yawRate = 0;
      v.meshDirty = true;
    }
  }
  function finishC4() {
    if (game.replay && game.replay.save && game.replay.save('The Big Splash') > 0) toast(KIP.clip, 3);
    // Off the bar: back on the beach at the run-up (the sea's edge rule would slide the car ashore).
    const v = game.player.vehicle;
    if (v && onBar(L4, v.x, v.z)) {
      const r = L4.runup;
      v.x = v.px = r.x; v.z = v.pz = r.z; v.heading = v.pheading = r.heading;
      v.vx = v.vz = 0; v.speed = 0; v.yawRate = 0; v.y = 0;
      v.meshDirty = true;
      game.player.x = r.x; game.player.z = r.z;
      if (game.snapCam) game.snapCam();
    }
  }

  // ---- registering ----
  const snaps = { C1: snapC1, C2: snapC2, C3: snapC3, C4: snapC4 };
  const enters = { C1: enterC1, C2: enterC2, C3: enterC3, C4: enterC4 };
  function content(id, stages, start, par) {
    return {
      stages, start, par,
      ride: (s) => (s.host === 'board' ? kipCar : null),
      snapshot(g, W, run, s) {
        stageKey = s.key;
        snaps[id](W, run, s);
      },
      enter(g, run, index, retry) {
        mine = id;
        stageKey = '';
        try {
          enters[id](index, retry);
        } catch (e) {
          report('enter', e);
        }
      },
    };
  }
  const why = {};
  if (on && S1) why.C1 = story.register('C1', content('C1', S1, { street: 'Ocean Drive', front: 'Lummus Park lawn' }, { time: 75, style: C1_NEED }));
  if (on && S2) why.C2 = story.register('C2', content('C2', S2, { street: 'Ocean Drive', cross: '12th Street' }));
  if (on && S3) why.C3 = story.register('C3', content('C3', S3, { street: 'Collins Avenue', cross: '15th Street' }));
  if (on && S4) why.C4 = story.register('C4', content('C4', S4, { street: 'Ocean Drive', cross: '10th Street' }));

  function endMine() {
    if (mine === 'C1') teardownC1();
    else if (mine === 'C2') teardownC2();
    else if (mine === 'C4') teardownC4();
    if (kipCar) { kipCar.home = null; kipCar = null; }
    mine = '';
    stageKey = '';
  }

  const events = game.events;
  if (on && events && events.on) {
    events.on('stunt', (e) => {
      if (!e || !e.spot || !mine) return;
      const v = game.player.vehicle;
      if (!v || !v.air || v.air.spot !== e.spot || v.air.on) return; // the player's own landing
      if (mine === 'C1' && stageKey === 'jumps') {
        const i = c1Spots.indexOf(e.spot);
        if (i >= 0) c1Jump(i, e);
      } else if (mine === 'C4' && stageKey === 'jump' && e.spot === c4Spot) c4Jump(e);
    });
    events.on('storyDone', (e) => {
      const id = e && e.id;
      if (!id || id !== mine) return;
      if (id === 'C1' && C1_MEDAL_LINE[e.medal]) toast(C1_MEDAL_LINE[e.medal], 3);
      else if (id === 'C2') toast(KIP.c2done, 3);
      else if (id === 'C3') toast(KIP.c3done, 3);
      else if (id === 'C4') finishC4();
      endMine();
    });
    events.on('storyQuit', () => endMine());
    events.on('progressReset', () => endMine());
  }

  const sys = {
    name: 'storychainc',
    why,
    get mine() { return mine; },
    get layouts() { return { c1: L1, c2: L2, c3: P3, c4: L4 }; },
    get kipCar() { return kipCar; },
    get c1() { return { best: Array.from(c1Best), tried: Array.from(c1Tried), spots: c1Spots, buses: buses.slice() }; },
    get c2() { return { count: c2Count, cars: c2WreckedCount(), knocked: Array.from(knocked), carList: c2Cars.slice(), domino: dominoDir }; },
    get c3() { return c3Count; },
    get c4() { return { landed: c4Landed, splash: c4Splash, bad: c4Bad, boat, ramp: c4Spot, bar: barSpot, deck: deckSpot, apex: apexDone, lastSplash }; },
    /** Knock C2 prop i (tests, seen scripts). */
    knock: (i) => { if (mine === 'C2') knock(i, true); },
    fixedUpdate(dt) {
      if (!on || !mine) return;
      if (story.active !== mine) { endMine(); return; } // a load or a reset dropped the run
      const run = story.run;
      if (mine === 'C2' && stageKey === 'smash' && run && run.phase === 'run') stepC2(dt);
      else if (mine === 'C4') stepC4(dt);
    },
    render() {
      if (propMesh && c2Dirty) { c2Dirty = false; propMesh.rebuild(stands); }
    },
    dispose() {
      endMine();
      for (const m of trailers.values()) if (m.parent) m.parent.remove(m);
      if (sandBar && sandBar.parent) sandBar.parent.remove(sandBar);
      if (propMesh) propMesh.dispose();
    },
  };
  game.storyChainC = sys;
  return sys;
}
