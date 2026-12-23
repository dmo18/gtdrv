// Chain E, Low Tide (docs/DESIGN_PLAY.md 2.4 chain E and 4, package 12) in
// the running game: Auntie Brine's E1 Catch of the Day, E2 Wake Up Call and
// E3 Slow Boat, laid over the story table with game.story.register (the
// pattern of systems/storychainc.js). The data, places and Brine's lines are
// src/world/sbchaine.js. Every mission starts at Brine's kiosk (safehouse 2
// of world/safehouses.js) with her speedboat at the pier.
//
//   E1: five crates drift on the buoy line north of the pier; a crate near
//       the boat comes aboard, the drop ring at the pier end lands what is
//       aboard. The last crate is behind a sand bar (a solid of the water
//       collision world, 0.5 m high) with the wave ramp (a mission spot of
//       systems/stunts.js, mercy boost) in front of it. Clock out: back at
//       the pier end, landed crates kept, crates aboard back in the water.
//   E2: the smuggler is a crew boat (systems/crew.js boats as crew craft)
//       steered along its shore line from 5th Street; rams (vehicleCrash
//       with the player's boat, 4 m/s or more, 1.2 s apart) count; three, or
//       shot under 30 percent, and it runs for the sand and beaches, its
//       crew running up the beach. A hotel boat (a hostile crew boat)
//       peels off the beach ahead at the second and third thirds. 200 m
//       ahead for 8 s or past 46th: back at the start of the third.
//   E3: the ferry (a scripted body moving along its line) steams north;
//       each wave is two Anchors crew boats from the side Brine calls, at
//       the ferry; each near one takes FERRY_DPS a second off the ferry.
//       Rams sink them (BOAT_HITS); the barge of the last wave goes down in
//       ten blasts. A stalled ferry restarts that wave only, at half health.
//
// Props and meshes are made only when game.scene exists; the rules run with
// a fake game in node (test/chaine.test.js).
import {
  BRINE, BRINE_GREEN, ANCHOR_VIOLET, kioskStart, shoreX, along, nearestS,
  e1Layout, e1Stages, e1Line, crateAt, E1_MERCY_BOOST, CRATE_R, DROP_R,
  e2Layout, e2Stages, e2Line, E2_PACE, E2_RAM_MIN, E2_RAM_COOL, E2_STOP_HEALTH, E2_LOSE, E2_LOSE_S, E2_BLOCK_AHEAD, E2_AWAY, E2_GONE, E2_THIRDS,
  e3Layout, e3Stages, e3Line, ferryAt, waveSpawn, waveStart, ferryRestartHealth, ferryDamage, WAVES, SIDE_LINE,
  FERRY_SPEC, FERRY_HEALTH, FERRY_HIT_R, WAVE_S, BOAT_HITS, BLAST_LAYERS, BLAST_GAP, SINK_S, E3_STALL,
} from '../world/sbchaine.js';
import { createBoat } from '../entities/boat.js';
import { mooredBerth } from './fleet.js';
import { pilotBoat } from './crew.js';
import { makeSandBar } from '../render/smashprops.js';
import { makeCrates, makeWaveRamp } from '../render/tideprops.js';

const STEP = 1 / 60;
export const BOAT_SPEC = 'speedboat'; // Brine's speedboat (the E1 reward is one like it)
export const ANCHOR_SHARE = { speedboat: 0.5, jetski: 0.5, yacht: 0.25 }; // Anchors boats start with this share of their health
export const TARGET_HEALTH = 3; // the smuggler's health in its spec's (rams alone never wreck it)
export const BEACH_PACE = 0.6;
export const BEACH_GIVE_UP = 8; // s: beached wherever it is by then
export const WAVE_PACE = 0.85;
export const CIRCLE_R = 15; // m: Anchors boats circle the ferry this far out (clear of its hull)
const RAM_MIN = E2_RAM_MIN;
const MAX_WAVE = 2;

export function createStoryChainE(game) {
  const story = game.story;
  const city = game.city;
  const on = !!(story && story.on && city);
  const toast = (t, s = 3) => { if (game.hud && game.hud.toast) game.hud.toast(t, s, 'info'); };
  const report = (where, e) => { if (game.errors && game.errors.report) game.errors.report('storychaine.' + where, e); };

  // ---- places (once) ----
  const START = on ? kioskStart(city) : null;
  const L1 = on ? e1Layout(city) : null;
  const L2 = on ? e2Layout(city) : null;
  const L3 = on ? e3Layout(city) : null;
  const S1 = L1 ? e1Stages(L1) : null;
  const S2 = L2 ? e2Stages(L2) : null;
  const S3 = L3 ? e3Stages(L3) : null;
  const berth = L1 ? L1.berth : null;

  // ---- run state ----
  let mine = '', stageKey = '';
  let boat = null; // Brine's speedboat
  const P = { x: 0, z: 0, heading: 0 }; // scratch point
  // E1
  const nCrates = L1 ? L1.crates.length : 0;
  const crateState = new Uint8Array(nCrates); // 0 in the water, 1 aboard, 2 landed
  const CX = new Float64Array(nCrates), CZ = new Float64Array(nCrates);
  let e1T = 0, landed = 0, aboard = 0, e1Text = -1, rampHit = false;
  let barShape = null;
  // E2
  let target = null, tGroup = null, block = null, bGroup = null;
  let rams = 0, ramT = -1e9, stopped = false, beaching = false, beached = false, beachT = 0;
  let lostT = 0, gone = false, away = false, tHealth0 = 1, e2Text = -1, e2Third = 0;
  // E3
  let ferry = null, ft = 0, ferryHealth = FERRY_HEALTH, wave = -1, e3Text = -1, stalled = false;
  const wBoats = [null, null], wGroups = [null, null], wHits = new Uint8Array(MAX_WAVE), wSink = new Float64Array(MAX_WAVE), wCool = new Float64Array(MAX_WAVE);
  const wOwnCtl = [{ steer: 0, throttle: 0, brake: 0, handbrake: false, boost: false }, { steer: 0, throttle: 0, brake: 0, handbrake: false, boost: false }];
  let bargeDown = false, blastLeft = 0, blastT = 0, blastX = 0, blastZ = 0, hurtShown = false, waveLeft = 0;
  const ownCtl = { steer: 0, throttle: 0, brake: 0, handbrake: false, boost: false };

  // ---- props ----
  const scene = game.scene || null;
  let crateMeshes = null, rampMesh = null, barMesh = null;
  function showE1(show) {
    if (!scene || !L1) return;
    try {
      if (show && !crateMeshes && typeof document !== 'undefined') crateMeshes = makeCrates(scene, nCrates);
      if (show && !rampMesh) { rampMesh = makeWaveRamp(L1.ramp, game.seaY ?? -0.6); scene.add(rampMesh); }
      if (show && !barMesh) { barMesh = makeSandBar(L1.bar, game.seaY ?? -0.6); scene.add(barMesh); }
    } catch (e) { report('props', e); }
    if (rampMesh) rampMesh.visible = show;
    if (barMesh) barMesh.visible = show;
    if (crateMeshes && !show) for (const m of crateMeshes) m.visible = false;
  }
  function placeCrates() {
    if (!crateMeshes) return;
    const sea = game.seaY ?? -0.6;
    for (let i = 0; i < nCrates; i++) {
      const m = crateMeshes[i];
      const vis = crateState[i] === 0;
      m.visible = vis;
      if (vis) { m.position.set(CX[i], sea + 0.15 + 0.12 * Math.sin(e1T * 2 + i), CZ[i]); m.rotation.y = i * 0.7 + e1T * 0.1; }
    }
  }

  // ---- helpers ----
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
  function addBoat(spec, x, z, heading, color) {
    if (!game.addVehicle) return null;
    let v;
    try { v = createBoat(spec, x, z, heading, game.rng || null); } catch { return null; }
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
  const BERTH = { x: 0, z: 0 };
  function spawnBoat() {
    if (!berth) return;
    if (boat && !boat.removed && !boat.wrecked) return;
    if (boat) drop(boat);
    mooredBerth({ x: berth.x, z: berth.z, spec: BOAT_SPEC }, city.piers, BERTH);
    boat = addBoat(BOAT_SPEC, BERTH.x, BERTH.z, berth.heading, BRINE_GREEN);
    if (boat) boat.asleep = true;
  }
  const crew = () => (game.crew && game.crew.spawnGroup ? game.crew : null);
  // A crew boat (riders aboard) or, with no crew room, an empty boat this system steers.
  function crewBoat(spec, x, z, heading, n, hostile, tag, tx, tz, pace, drive) {
    const v = addBoat(spec, x, z, heading, ANCHOR_VIOLET);
    if (!v) return { v: null, g: null };
    v.asleep = false;
    const c = crew();
    let g = null;
    if (c) {
      try { g = c.spawnGroup({ x, z, heading, n, tag, hostile, car: v, drive: drive || 'boat', tx, tz, pace }); } catch (e) { report('crew', e); g = null; }
    }
    if (!g) { v.controls = { steer: 0, throttle: 0, brake: 0, handbrake: false, boost: false }; v.ai = v.controls; v.driver = v.ai; }
    return { v, g };
  }
  function dropCrewBoat(v, g) {
    const c = crew();
    if (g && c) c.despawn(g); // releases and removes the boat
    if (v && !v.removed) drop(v);
  }
  // Steer one mission boat at (x, z): through its crew group, or by itself.
  function steerBoat(v, g, x, z, pace, ctl) {
    if (!v || v.removed) return;
    const c = crew();
    if (g && c && c.steer) { c.steer(g, x, z, pace); return; }
    pilotBoat(v, x, z, pace, 10, city, ctl);
    v.controls = ctl;
  }

  // ---------------------------------------------------------------- E1 ----
  function setupE1() {
    addSpot(L1.ramp);
    const wc = game.waterCollision;
    if (wc && wc.addBox) {
      if (!barShape) barShape = wc.addBox(L1.bar.x0, L1.bar.z0, L1.bar.x1, L1.bar.z1, L1.bar.shape.height + 0.1, 'story-bar');
      else if (wc.setEnabled) wc.setEnabled(barShape, true);
    }
    showE1(true);
    crateState.fill(0);
    landed = 0; aboard = 0; e1T = 0; e1Text = -1; rampHit = false;
    for (let i = 0; i < nCrates; i++) { crateAt(L1, i, 0, P); CX[i] = P.x; CZ[i] = P.z; }
  }
  function teardownE1() {
    removeSpot(L1.ramp);
    L1.ramp.boost = 0;
    const wc = game.waterCollision;
    if (barShape && wc && wc.setEnabled) wc.setEnabled(barShape, false);
    showE1(false);
  }
  function stepE1(dt) {
    e1T += dt;
    for (let i = 0; i < nCrates; i++) { crateAt(L1, i, e1T, P); CX[i] = P.x; CZ[i] = P.z; }
    const v = game.player.vehicle;
    if (!v || v.kind !== 'boat') return;
    for (let i = 0; i < nCrates; i++) {
      if (crateState[i] !== 0) continue;
      const dx = CX[i] - v.x, dz = CZ[i] - v.z;
      if (dx * dx + dz * dz <= CRATE_R * CRATE_R) {
        crateState[i] = 1;
        aboard++;
        toast(landed + aboard >= nCrates ? BRINE.e1home : BRINE.e1crate, 2);
        if (game.events) game.events.emit('pickup', v.x, v.z);
      }
    }
    if (aboard > 0) {
      const dx = L1.drop.x - v.x, dz = L1.drop.z - v.z;
      if (dx * dx + dz * dz <= DROP_R * DROP_R) {
        for (let i = 0; i < nCrates; i++) if (crateState[i] === 1) crateState[i] = 2;
        landed += aboard;
        aboard = 0;
        toast(BRINE.e1landed, 2);
      }
    }
  }
  function snapE1(W, run, s) {
    if (s.key !== 'crates') return;
    const need = run.eff.need > 0 ? run.eff.need : 1;
    const key = landed * 1000 + aboard * 10 + need * 100000;
    if (key !== e1Text) { e1Text = key; s.text = e1Line(landed, need, aboard); }
    W.holdOk = landed >= need;
  }
  function enterE1(index, retry) {
    if (index === 0 && !retry) { setupE1(); spawnBoat(); toast(BRINE.e1boat); } else if (index === 1) {
      L1.ramp.boost = E1_MERCY_BOOST[Math.max(0, Math.min(2, story.run ? story.run.tier : 0))];
      if (retry) {
        // Clock out: the crates aboard go back in the water; the landed ones stay.
        for (let i = 0; i < nCrates; i++) if (crateState[i] === 1) crateState[i] = 0;
        aboard = 0; e1Text = -1;
      } else toast(BRINE.e1go);
    }
  }
  function aimE1(out) {
    if (stageKey !== 'crates') return false;
    const v = game.player.vehicle;
    const px = v ? v.x : game.player.x, pz = v ? v.z : game.player.z;
    let best = -1, bd = Infinity;
    if (landed + aboard < nCrates) {
      for (let i = 0; i < nCrates; i++) {
        if (crateState[i] !== 0) continue;
        const d = (CX[i] - px) * (CX[i] - px) + (CZ[i] - pz) * (CZ[i] - pz);
        if (d < bd) { bd = d; best = i; }
      }
    }
    if (best >= 0 && !(aboard > 0 && landed + aboard >= (story.run ? story.run.eff.need : nCrates))) { out.x = CX[best]; out.z = CZ[best]; } else { out.x = L1.drop.x; out.z = L1.drop.z; }
    return true;
  }

  // ---------------------------------------------------------------- E2 ----
  function spawnTarget(third) {
    dropCrewBoat(target, tGroup);
    along(L2.line, L2.thirds[third], P);
    const r = crewBoat(BOAT_SPEC, P.x, P.z, P.heading, 2, true, 'story-e2', P.x + Math.cos(P.heading) * 40, P.z + Math.sin(P.heading) * 40, E2_PACE, 'boat');
    target = r.v; tGroup = r.g;
    if (target && target.spec) { target.health = target.spec.health * TARGET_HEALTH; tHealth0 = target.health; }
    lostT = 0; gone = false; away = false;
  }
  function spawnBlocker() {
    dropCrewBoat(block, bGroup);
    block = null; bGroup = null;
    if (!target) return;
    const s = nearestS(L2.line, target.x, target.z) + E2_BLOCK_AHEAD;
    along(L2.line, s, P);
    const sx = shoreX(city, P.z);
    const x = Number.isFinite(sx) ? sx + 18 : P.x;
    const r = crewBoat('jetski', x, P.z, Math.PI, 2, true, 'story-e2b', game.player.x, game.player.z, 0.95, 'chase');
    block = r.v; bGroup = r.g;
    if (block && block.spec) block.health = block.spec.health * ANCHOR_SHARE.jetski;
    toast(BRINE.e2block, 2);
  }
  function resetE2() {
    rams = 0; ramT = -1e9; stopped = false; beaching = false; beached = false; beachT = 0; e2Text = -1;
  }
  function teardownE2() {
    dropCrewBoat(block, bGroup); block = null; bGroup = null;
    // The smuggler stays beached a while (it is swept with the other craft).
    if (target) { target.home = null; if (!beached) dropCrewBoat(target, tGroup); }
    target = null; tGroup = null;
  }
  function stepE2(dt, run) {
    if (!target || target.removed) return;
    const v = game.player.vehicle;
    if (!stopped && (rams >= (run.eff.need > 0 ? run.eff.need : 3) || target.wrecked || target.health <= tHealth0 * E2_STOP_HEALTH)) {
      stopped = true; beaching = true; beachT = 0;
      toast(BRINE.e2stop, 2);
      dropCrewBoat(block, bGroup); block = null; bGroup = null;
    }
    if (beaching && !beached) {
      beachT += dt;
      const sx = shoreX(city, target.z);
      const gx = Number.isFinite(sx) ? sx - 20 : target.x;
      steerBoat(target, tGroup, gx, target.z - 25, BEACH_PACE, ownCtl);
      if ((Number.isFinite(sx) && target.x - sx < 16) || beachT >= BEACH_GIVE_UP || target.wrecked) {
        beached = true;
        target.vx = target.vz = 0; target.speed = 0;
        if (target.controls) { target.controls.throttle = 0; target.controls.steer = 0; }
        const c = crew();
        if (tGroup && c && c.unload) c.unload(tGroup, (Number.isFinite(sx) ? sx : target.x) - 10, target.z);
        toast(BRINE.e2beach, 3);
      }
      return;
    }
    if (beached) {
      target.vx = target.vz = 0; target.speed = 0;
      return;
    }
    // Along its line, 45 m ahead of where it is.
    const s = nearestS(L2.line, target.x, target.z);
    along(L2.line, s + 45, P);
    steerBoat(target, tGroup, P.x, P.z, E2_PACE * (run.eff.rival || 1), ownCtl);
    if (block && !block.removed && bGroup && game.crew && game.crew.hunt) game.crew.hunt(bGroup, true);
    else if (block && !block.removed && !bGroup) steerBoat(block, null, game.player.x, game.player.z, 0.95, wOwnCtl[0]);
    // 200 m ahead for 8 s, or past 46th.
    const px = v ? v.x : game.player.x, pz = v ? v.z : game.player.z;
    const ahead = s - nearestS(L2.line, px, pz);
    lostT = ahead > E2_LOSE ? lostT + dt : 0;
    if (lostT + 1e-9 >= E2_LOSE_S) away = true;
    if (target.z < L2.past) gone = true;
  }
  function snapE2(W, run, s) {
    if (s.key.startsWith('third')) {
      const i = s.key.charCodeAt(5) - 48;
      const need = run.eff.need > 0 ? run.eff.need : 1;
      const key = rams * 10 + need;
      if (key !== e2Text) { e2Text = key; s.text = e2Line(Math.min(rams, need), need); }
      const ts = target && !target.removed ? nearestS(L2.line, target.x, target.z) : 0;
      if (target && !target.removed && target.z < L2.past) gone = true;
      W.holdOk = stopped || (!gone && i < E2_THIRDS - 1 && ts >= L2.thirds[i + 1]);
      if (!stopped && (away || gone)) { s.failText = gone ? E2_GONE : E2_AWAY; W.busted = true; } else s.failText = undefined;
    } else if (s.key === 'beach') W.holdOk = beached;
  }
  function enterE2(index, retry) {
    if (index === 0 && !retry) { spawnBoat(); resetE2(); toast(BRINE.e2boat); } else if (index >= 2 && index < 2 + E2_THIRDS) {
      const third = index - 2;
      e2Third = third;
      e2Text = -1;
      if (retry || !target || target.removed) {
        spawnTarget(third);
        if (third > 0 && !stopped) spawnBlocker();
        else { dropCrewBoat(block, bGroup); block = null; bGroup = null; }
      } else if (!stopped && third > 0) spawnBlocker();
      if (third === 0 && !retry) toast(BRINE.e2go);
    }
  }
  function aimE2(out) {
    if (!target || target.removed || !stageKey.startsWith('third')) return false;
    out.x = target.x; out.z = target.z;
    return true;
  }

  // ---------------------------------------------------------------- E3 ----
  function placeFerry() {
    if (!ferry || ferry.removed) return;
    ferryAt(L3, ft, P);
    ferry.px = ferry.x; ferry.pz = ferry.z; ferry.pheading = ferry.heading;
    const moving = stageKey.startsWith('wave') && story.run && story.run.phase === 'run';
    ferry.x = P.x; ferry.z = P.z; ferry.heading = P.heading;
    const sp = moving ? 5 : 0;
    ferry.vx = Math.cos(P.heading) * sp; ferry.vz = Math.sin(P.heading) * sp; ferry.speed = sp; ferry.yawRate = 0;
    ferry.health = ferry.spec.health; // the mission keeps its own health (ferryHealth)
    ferry.wrecked = false;
    ferry.meshDirty = true;
  }
  function setupE3() {
    if (!ferry || ferry.removed) {
      ferryAt(L3, 0, P);
      ferry = addBoat(FERRY_SPEC, P.x, P.z, P.heading, BRINE_GREEN);
      if (ferry) ferry.asleep = false;
    }
    ft = 0; ferryHealth = FERRY_HEALTH; wave = -1; e3Text = -1; stalled = false; bargeDown = false; blastLeft = 0; hurtShown = false;
    placeFerry();
  }
  function clearWave() {
    for (let k = 0; k < MAX_WAVE; k++) {
      dropCrewBoat(wBoats[k], wGroups[k]);
      wBoats[k] = null; wGroups[k] = null; wHits[k] = 0; wSink[k] = 0; wCool[k] = -1e9;
    }
  }
  function teardownE3() {
    clearWave();
    drop(ferry); ferry = null;
  }
  function spawnWave(w) {
    clearWave();
    const def = WAVES[w];
    for (let k = 0; k < def.boats.length && k < MAX_WAVE; k++) {
      const spec = def.boats[k];
      waveSpawn(city, w, k, ferry ? ferry.x : L3.start.x, ferry ? ferry.z : L3.start.z, ferry ? ferry.heading : L3.start.heading, P);
      const r = crewBoat(spec, P.x, P.z, P.heading, spec === 'yacht' ? 3 : 2, true, 'story-e3', ferry ? ferry.x : P.x, ferry ? ferry.z : P.z, WAVE_PACE, 'boat');
      wBoats[k] = r.v; wGroups[k] = r.g;
      if (r.v && r.v.spec) r.v.health = r.v.spec.health * (ANCHOR_SHARE[spec] || 0.5);
    }
    bargeDown = def.barge === undefined;
    toast(SIDE_LINE[def.side], 3);
    if (def.barge !== undefined) toast(BRINE.barge, 3);
  }
  function sink(k) {
    const v = wBoats[k];
    if (!v || wSink[k] > 0) return;
    v.wrecked = true;
    v.health = 0;
    wSink[k] = SINK_S;
    const def = WAVES[wave];
    if (def && def.barge === k) {
      bargeDown = true;
      blastLeft = BLAST_LAYERS; blastT = 0; blastX = v.x; blastZ = v.z;
      toast(BRINE.blast, 3);
    } else if (game.events) game.events.emit('splash', v.x, v.z, 2);
  }
  function stepE3(dt, run) {
    const running = stageKey.startsWith('wave') && run && run.phase === 'run';
    if (running) ft += dt;
    placeFerry();
    if (!running) return;
    // The Anchors boats: at the ferry, circling it.
    let near = 0, left = 0;
    for (let k = 0; k < MAX_WAVE; k++) {
      const v = wBoats[k];
      if (!v) continue;
      if (wSink[k] > 0) {
        wSink[k] -= dt;
        v.vx = v.vz = 0; v.speed = 0;
        v.y = -(SINK_S - wSink[k]) * 1.2;
        v.meshDirty = true;
        if (wSink[k] <= 0) { dropCrewBoat(v, wGroups[k]); wBoats[k] = null; wGroups[k] = null; }
        continue;
      }
      if (v.removed) { wBoats[k] = null; continue; }
      if (v.wrecked) { sink(k); continue; }
      left++;
      const a = ft * 0.25 + k * Math.PI;
      steerBoat(v, wGroups[k], ferry.x + Math.cos(a) * CIRCLE_R, ferry.z + Math.sin(a) * CIRCLE_R, WAVE_PACE, wOwnCtl[k]);
      const dx = v.x - ferry.x, dz = v.z - ferry.z;
      if (dx * dx + dz * dz <= FERRY_HIT_R * FERRY_HIT_R) near++;
    }
    ferryHealth = ferryDamage(ferryHealth, near, dt, run.ease);
    if (!hurtShown && ferryHealth < FERRY_HEALTH * 0.35) { hurtShown = true; toast(BRINE.hurt, 2); }
    if (ferryHealth <= 0) stalled = true;
    waveLeft = left;
    // The barge's ten blasts.
    if (blastLeft > 0) {
      blastT -= dt;
      while (blastLeft > 0 && blastT <= 1e-9) {
        const n = BLAST_LAYERS - blastLeft;
        if (game.combat && game.combat.explode) {
          try { game.combat.explode(blastX + Math.cos(n * 2.4) * 2, 0.5 + n * 0.5, blastZ + Math.sin(n * 2.4) * 2, 3, null, 0, 1); } catch (e) { report('blast', e); }
        }
        if (game.events) game.events.emit('splash', blastX, blastZ, 3);
        blastLeft--;
        blastT += BLAST_GAP;
      }
    }
  }
  function snapE3(W, run, s) {
    if (!s.key.startsWith('wave')) return;
    const key = Math.round(ferryHealth) * 100 + waveLeft * 10 + s.wave;
    if (key !== e3Text) { e3Text = key; s.text = e3Line(s.wave, ferryHealth, waveLeft); }
    const lastWave = s.wave === WAVES.length - 1;
    // The last wave ends with the barge down and its ten blasts gone off.
    W.holdOk = ferryHealth > 0 && (!lastWave || (bargeDown && blastLeft === 0) || (run.ss + 2) * STEP < WAVE_S);
    if (stalled) { s.failText = E3_STALL; W.busted = true; } else s.failText = undefined;
  }
  function enterE3(index, retry) {
    if (index === 0 && !retry) { spawnBoat(); setupE3(); toast(BRINE.e3boat); } else if (index === 1 && !retry) toast(BRINE.e3go, 2);
    else if (index >= 2) {
      const w = index - 2;
      wave = w;
      ft = waveStart(w);
      if (retry) ferryHealth = ferryRestartHealth(ferryHealth);
      stalled = false; hurtShown = false; e3Text = -1;
      placeFerry();
      spawnWave(w);
      if (w === 0 && !retry) toast(BRINE.e3go, 2);
    }
  }
  function aimE3(out) {
    if (!ferry || ferry.removed) return false;
    if (stageKey.startsWith('wave')) {
      let best = -1, bd = Infinity;
      for (let k = 0; k < MAX_WAVE; k++) {
        const v = wBoats[k];
        if (!v || v.removed || wSink[k] > 0) continue;
        const d = (v.x - ferry.x) * (v.x - ferry.x) + (v.z - ferry.z) * (v.z - ferry.z);
        if (d < bd) { bd = d; best = k; }
      }
      if (best >= 0) { out.x = wBoats[best].x; out.z = wBoats[best].z; return true; }
    }
    out.x = ferry.x; out.z = ferry.z;
    return true;
  }

  // ---- registering ----
  const snaps = { E1: snapE1, E2: snapE2, E3: snapE3 };
  const enters = { E1: enterE1, E2: enterE2, E3: enterE3 };
  const aims = { E1: aimE1, E2: aimE2, E3: aimE3 };
  function content(id, stages, par) {
    return {
      stages, start: START, par,
      ride: (s) => (s.host === 'board' ? boat : null),
      snapshot(g, W, run, s) {
        stageKey = s.key;
        snaps[id](W, run, s);
      },
      enter(g, run, index, retry) {
        mine = id;
        stageKey = stages[index] ? stages[index].key : '';
        try {
          enters[id](index, retry);
        } catch (e) {
          report('enter', e);
        }
      },
      aim(out) {
        if (mine !== id) return false;
        return aims[id](out);
      },
    };
  }
  const why = {};
  if (on && S1 && START) why.E1 = story.register('E1', content('E1', S1));
  if (on && S2 && START) why.E2 = story.register('E2', content('E2', S2));
  if (on && S3 && START) why.E3 = story.register('E3', content('E3', S3));

  function endMine() {
    if (mine === 'E1') teardownE1();
    else if (mine === 'E2') teardownE2();
    else if (mine === 'E3') teardownE3();
    if (boat) { boat.home = null; if (game.player.vehicle !== boat) drop(boat); boat = null; }
    mine = '';
    stageKey = '';
  }

  // Rams: the player's boat into a mission boat.
  function onCrash(a, b, st) {
    if (!mine || !(st >= RAM_MIN)) return;
    const pv = game.player.vehicle;
    if (!pv || pv.kind !== 'boat' || (a !== pv && b !== pv)) return;
    const o = a === pv ? b : a;
    const t = game.time || 0;
    if (mine === 'E2' && o === target && !stopped && stageKey.startsWith('third')) {
      if (t - ramT < E2_RAM_COOL) return;
      ramT = t;
      rams++;
      toast(BRINE.e2ram + ' ' + rams, 1.5);
    } else if (mine === 'E3' && stageKey.startsWith('wave')) {
      for (let k = 0; k < MAX_WAVE; k++) {
        if (wBoats[k] !== o || wSink[k] > 0) continue;
        if (t - wCool[k] < E2_RAM_COOL) return;
        wCool[k] = t;
        wHits[k]++;
        if (wHits[k] >= (BOAT_HITS[o.spec.id] || 2)) sink(k);
      }
    }
  }

  const events = game.events;
  if (on && events && events.on) {
    events.on('vehicleCrash', onCrash);
    events.on('storyDone', (e) => {
      const id = e && e.id;
      if (!id || id !== mine) return;
      if (id === 'E1') toast(BRINE.e1done, 3);
      else if (id === 'E2') toast(BRINE.e2done, 3);
      else if (id === 'E3') toast(BRINE.e3done, 3);
      endMine();
    });
    events.on('storyQuit', () => endMine());
    events.on('progressReset', () => endMine());
  }

  const sys = {
    name: 'storychaine',
    why,
    get mine() { return mine; },
    get layouts() { return { start: START, e1: L1, e2: L2, e3: L3 }; },
    get boat() { return boat; },
    get e1() { return { landed, aboard, state: Array.from(crateState), x: Array.from(CX), z: Array.from(CZ), t: e1T, ramp: L1 ? L1.ramp : null, rampHit }; },
    get e2() { return { rams, stopped, beached, target, block, away, gone, third: e2Third, group: tGroup }; },
    get e3() { return { ferry, ft, health: ferryHealth, wave, stalled, boats: wBoats.slice(), hits: Array.from(wHits), bargeDown, sinking: Array.from(wSink) }; },
    fixedUpdate(dt) {
      if (!on || !mine) return;
      if (story.active !== mine) { endMine(); return; } // a load or a reset dropped the run
      const run = story.run;
      if (mine === 'E1') {
        if (stageKey === 'crates' && run && run.phase === 'run') stepE1(dt);
        const v = game.player.vehicle;
        if (v && v.air && v.air.on && v.air.spot === L1.ramp) rampHit = true;
      } else if (mine === 'E2' && run) {
        if (stageKey.startsWith('third') || stageKey === 'beach') stepE2(dt, run);
      } else if (mine === 'E3') stepE3(dt, run);
    },
    render() {
      if (mine === 'E1') placeCrates();
    },
    dispose() {
      endMine();
      if (rampMesh && rampMesh.parent) rampMesh.parent.remove(rampMesh);
      if (barMesh && barMesh.parent) barMesh.parent.remove(barMesh);
      if (crateMeshes) for (const m of crateMeshes) if (m.parent) m.parent.remove(m);
    },
  };
  game.storyChainE = sys;
  return sys;
}
