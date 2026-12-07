// Chain D: Front Page (docs/DESIGN_PLAY.md 4, package 11) in the running
// game: Nia Castellane's D1 to D4 laid over the story table with
// game.story.register. The data, the places and the pure rules (the photo
// rule for a person, the tail rule, the beside rule) are
// src/world/sbchaind.js; this file runs the people and the cars:
//
//   D1  an Anchor at each hotel door (a crew member); the shutter, or
//       walking up to him, makes him run (the crew's own flee); the third
//       rides off down Ocean Drive on a scooter on a fixed line and only a
//       shot from the moving car within 30 m counts
//   D2  the courier's car on a fixed line, the tail meter in the prompt
//       strip, then the courier on foot along Espanola Way to his contact
//   D3  the publicist's convertible on City Center loops; Nia shoots after
//       2 s beside him; a retry puts the player 30 m behind him
//   D4  five newsstand rings with Anchors in a car coming for you, then two
//       stars to lose
//
// The phone's shutter reaches here through game.story.onPhoto (the content's
// photo hook) and the lens is the game camera, as for the photo hunt
// (systems/jobs.js). The talk station's headlines (core/radio.js setNews)
// are set from the story state here: after D2, every other DJ slot; after
// D4's reward, every slot.
//
// Without a scene the cars are not drawn and without game.crew the people
// are plain points moved here, so the rules run in node
// (test/storychaind.test.js).
import {
  NIA, chainDPlaces, d1Stages, d2Stages, d3Stages, d4Stages, subjectMiss, tailStep, tailLine, createTail, resetTail, besideOf,
  SPOOK_R, SPOOK_NEAR, SUBJECT_DIST, SCOOTER_DIST, SCOOTER_MOVING, SCOOTER_NEAR, SCOOTER_PACE, LOST_R, LOST_S, D1_FAIL,
  TAIL_NEAR, TAIL_FAR, TAIL_NEAR_S, TAIL_FAR_S, COURIER_PACE, FOOT_NEAR, FOOT_FAR, HANDOFF_R, HANDOFF_DIST, TAIL_SPOTTED, TAIL_LOST, TAIL_FAIL,
  AHEAD_R, AHEAD_S, BEHIND_M, PUBLICIST_PACE, D3_FAIL, D4_STARS, STOP_SPEED_D4, STOP_S, ROLL_SPEED, ESCAPE_FAR_M, ESCAPE_CLEAR_M, RAMMERS,
  D4_STOP_LINE, D4_CLOCK_LINE, D_START, lineLength,
} from '../world/sbchaind.js';
import { MISSIONS, CHAIN_IDS } from '../world/sbstory.js';
import { rivalLine, rivalStep, rivalPose, createRival, resetRival, RIVAL_LAUNCH } from '../core/jobs.js';
import { resetHeat } from '../core/heat.js';
import { setNews, headlinesFor, newsCount } from '../core/radio.js';
import { createVehicle } from '../entities/vehicle.js';
import { createRider } from '../render/encountermark.js';

const STEP = 1 / 60;
const WALK_PACE = 1.6; // m/s: the courier on foot
const FLEE_PACE = 4.5; // m/s: a runner without the crew (node)
const DOWN_LINE = 'Photos, not fights. Again';
const COLORS = { scooter: 0xe6dccb, courier: 0x2b2f3a, publicist: 0xf4f1ea };

export function createStoryChainD(game) {
  const story = game.story;
  const city = game.city;
  const on = !!(story && story.on && city);
  const P = on ? chainDPlaces(city) : null;
  const toast = (t, s = 3) => { if (game.hud && game.hud.toast) game.hud.toast(t, s, 'info'); };
  const heatOf = () => (game.police && game.police.heat ? game.police.heat : null);
  const onRoad = (x, z) => !city || !city.onRoad || city.onRoad(x, z);
  const blocked = (x, z) => !!(city && city.inBuilding && city.inBuilding(x, z));

  // ---- the scripted cars: kinematic on a fixed line (not in game.vehicles, as the job rival) ----
  function makeCar(spec, color) {
    const v = createVehicle(spec, 0, 0, 0, null);
    v.color = color;
    v.px = v.pz = v.pheading = 0;
    return { v, pts: null, line: null, sim: createRival(), base: 0, time: 0, pace: 0, state: '', mesh: null };
  }
  const RP = { x: 0, z: 0, heading: 0 };
  function placeCar(c) {
    const v = c.v;
    rivalPose(c.line, c.sim, RP);
    v.px = v.x; v.pz = v.z; v.pheading = v.heading;
    v.x = RP.x; v.z = RP.z; v.heading = RP.heading; v.speed = c.sim.speed;
  }
  // Sets the car off standing at `fromM` meters along its points (a new line from there: made at a (re)start only).
  function startCar(c, pts, fromM, pace) {
    c.pts = pts;
    let i = 0, s = 0;
    while (i < pts.length - 2) {
      const l = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
      if (s + l > fromM) break;
      s += l; i++;
    }
    c.line = rivalLine(pts.slice(i));
    c.base = s;
    c.pace = pace;
    c.time = c.line.total / pace + RIVAL_LAUNCH / 2;
    resetRival(c.sim, Math.max(0, fromM - s), 0);
    c.state = 'run';
    placeCar(c); placeCar(c);
    c.v.speed = 0;
  }
  const along = (c) => c.base + c.sim.d;
  const carDone = (c) => !!c.line && c.sim.d >= c.line.total - 0.5;
  function stepCar(c, dt) {
    if (c.state !== 'run' || !c.line) return;
    if (!carDone(c)) {
      const pv = game.player.vehicle;
      rivalStep(c.sim, c.line, c.time, dt, game.vehicles, c.v, pv || null, onRoad);
    } else c.sim.speed = 0;
    placeCar(c);
  }
  const scoot = on ? makeCar('streetbike', COLORS.scooter) : null;
  const courier = on ? makeCar('sedan', COLORS.courier) : null;
  const celeb = on ? makeCar('convertible', COLORS.publicist) : null;
  const cars = on ? [scoot, courier, celeb] : [];

  // ---- people: a crew member when the crew is there, else a plain point ----
  function makePerson() {
    return { x: 0, z: 0, heading: 0, group: null, m: null, state: '', on: false };
  }
  const people = [makePerson(), makePerson(), makePerson(), makePerson()]; // D1's three; D2's courier uses 0, his contact 1
  function spawnPerson(pp, x, z, heading) {
    dropPerson(pp);
    pp.x = x; pp.z = z; pp.heading = heading; pp.state = 'work'; pp.on = true;
    const crew = game.crew;
    if (crew && crew.spawnGroup) {
      const g = crew.spawnGroup({ x, z, heading, n: 1, tag: 'story-d', hostile: false, weapon: 'pistol' });
      if (g && g.members && g.members[0]) {
        pp.group = g; pp.m = g.members[0];
        const m = pp.m;
        m.x = m.px = x; m.z = m.pz = z; m.heading = m.pheading = heading;
        m.homeX = m.tx = x; m.homeZ = m.tz = z;
      }
    }
  }
  function dropPerson(pp) {
    if (pp.group && game.crew && game.crew.despawn) game.crew.despawn(pp.group);
    pp.group = null; pp.m = null; pp.on = false; pp.state = '';
  }
  function readPerson(pp) {
    const m = pp.m;
    if (m && m.active) { pp.x = m.x; pp.z = m.z; pp.heading = m.heading; }
  }
  const personDown = (pp) => !!(pp.m && (!pp.m.active || pp.m.group !== pp.group || pp.m.life !== 'ok'));
  function runAway(pp) {
    if (pp.state === 'run') return;
    pp.state = 'run';
    if (pp.group && game.crew && game.crew.order) game.crew.order(pp.group, 'flee');
  }
  // A runner without the crew: straight away from the player (node).
  function fleeStep(pp, dt) {
    if (pp.m || pp.state !== 'run') return;
    const p = game.player, dx = pp.x - p.x, dz = pp.z - p.z, d = Math.hypot(dx, dz) || 1;
    pp.x += (dx / d) * FLEE_PACE * dt; pp.z += (dz / d) * FLEE_PACE * dt;
  }
  // Puts a person at (x, z) walking (the crew member kinematic: its own steps are taken back).
  function setPersonAt(pp, x, z, heading, speed) {
    pp.x = x; pp.z = z; pp.heading = heading;
    const m = pp.m;
    if (!m || !m.active) return;
    m.x = x; m.z = z; m.heading = heading;
    m.homeX = m.tx = x; m.homeZ = m.tz = z;
    m.vx = 0; m.vz = 0; // no velocity left for the crew's own step to carry on with
    m.speed = speed; m.moving = speed > 0.2;
    m.stride = (m.stride + (speed * STEP / 1.5) * Math.PI * 2) % (Math.PI * 2);
  }

  // ---- the lens (the photo hunt's reading of the game camera) ----
  const cam = { x: 0, z: 0, fx: 1, fz: 0, half: 0.6 };
  const MARK = { x: 0, z: 0, nx: 0, nz: 0 };
  function readLens() {
    const c = game.camera;
    if (!c || !c.matrixWorld) return false;
    const e = c.matrixWorld.elements;
    const fx = -e[8], fz = -e[10], len = Math.hypot(fx, fz);
    if (!(len > 1e-4)) return false;
    cam.x = e[12]; cam.z = e[14]; cam.fx = fx / len; cam.fz = fz / len;
    const zoom = game.phone && game.phone.zoom > 0 ? game.phone.zoom : 1;
    const half = Math.atan(Math.tan(((c.fov || 60) * Math.PI) / 360) * (c.aspect || 1.6));
    cam.half = Math.atan(Math.tan(half) / Math.max(1, zoom));
    return true;
  }
  // The photo rule: in the frame of the lens and not behind a building, and
  // at most `max` m from the player (the camera rides a few meters behind
  // the player: "within 30 m" is the player's distance). '' when it counts.
  function inShot(x, z, max) {
    const p = game.player;
    const pd = Math.hypot(x - p.x, z - p.z), cd = Math.hypot(x - cam.x, z - cam.z);
    if (pd > max) return 'far';
    return subjectMiss(cam, x, z, Math.max(max, cd + 0.01), blocked, MARK);
  }
  const playerSpeed = () => {
    const p = game.player, v = p.vehicle;
    return v ? Math.abs(v.speed || 0) : p.walker ? Math.abs(p.walker.speed || 0) : 0;
  };
  const inCar = () => !!(game.player.vehicle && game.player.vehicle.kind === 'car' && !game.player.vehicle.wrecked);

  // ---- run state ----
  let mine = '';
  let stageKey = '', stageT = 0;
  let ok = 0; // valid photos in this stage (0 or 1)
  let lostT = 0;
  let downed = false;
  const tail = createTail();
  const cpAlong = new Float64Array(8); // the scripted car's meters at each checkpoint stage's entry (D2, D3)
  let rolled = false, stopT = 0, starSeen = false;
  let rammers = null;
  let lineShown = '', lineKey = -1;
  let photos = 0; // valid photos in all (seen, tests)
  let lastPhoto = ''; // why the last photo did not count ('' when it did)

  function endMine() {
    for (let i = 0; i < people.length; i++) dropPerson(people[i]);
    for (let i = 0; i < cars.length; i++) cars[i].state = '';
    if (rammers && game.crew && game.crew.despawn) game.crew.despawn(rammers);
    rammers = null;
    if (lineShown && game.hud && game.hud.setEvent) game.hud.setEvent(null);
    lineShown = ''; lineKey = -1;
    mine = '';
  }

  // A star like a street event's heat escape does it (systems/storyslice.js).
  function raiseHeat(level) {
    const h = heatOf();
    if (!h) return;
    resetHeat(h);
    h.level = level - 1;
    h.points = 1;
    h.ceiling = level;
  }

  // ---- D1 Money Shot ----
  function enterD1(index, retry) {
    const h = P.hotels[index];
    const pp = people[index];
    ok = 0; lostT = 0; downed = false;
    spawnPerson(pp, h.at.x, h.at.z, h.heading); // the runner of the stage before is left to run off
    if (index === 2) {
      startCar(scoot, P.scooter, 0, SCOOTER_PACE);
      scoot.state = 'parked'; // waits at the curb until he rides off
    }
    if (!retry && index !== 1) toast(index === 0 ? NIA.d1 : NIA.close);
  }
  function subjectPos(index) {
    if (index === 2 && (scoot.state === 'run')) { MARK.x = scoot.v.x; MARK.z = scoot.v.z; return true; }
    const pp = people[index];
    readPerson(pp);
    MARK.x = pp.x; MARK.z = pp.z;
    return pp.on;
  }
  function rideOff(pp) {
    pp.state = 'ride';
    dropPerson(pp);
    pp.state = 'ride';
    scoot.state = 'run';
    toast(NIA.scoot);
  }
  function snapD1(W, run, s) {
    const i = run.stage, pp = people[i], p = game.player;
    if (pp.on && personDown(pp)) downed = true;
    fleeStep(pp, STEP);
    if (i === 2 && scoot.state === 'run') stepCar(scoot, STEP);
    subjectPos(i);
    const d = Math.hypot(MARK.x - p.x, MARK.z - p.z);
    if (pp.state === 'work' && d < (i === 2 ? SCOOTER_NEAR : SPOOK_NEAR)) { if (i === 2) rideOff(pp); else { runAway(pp); toast(NIA.ran); } }
    if (pp.state === 'run' || pp.state === 'ride') lostT = d > LOST_R ? lostT + STEP : 0;
    W.shots = ok;
    if (downed) { W.busted = true; s.failText = DOWN_LINE; } else if (lostT + 1e-9 >= LOST_S) { W.busted = true; s.failText = D1_FAIL[i]; } else s.failText = undefined;
  }
  function photoD1(run) {
    const i = run.stage, pp = people[i], p = game.player;
    if (ok || !readLens()) return;
    if (!subjectPos(i) && !(i === 2 && scoot.state === 'run')) return;
    const sx = MARK.x, sz = MARK.z;
    const d = Math.hypot(sx - p.x, sz - p.z);
    if (i < 2) {
      // Each one runs when the shutter fires; a shot that missed him has to be taken again on the run.
      lastPhoto = inShot(sx, sz, SUBJECT_DIST);
      if (!lastPhoto) { ok = 1; photos++; toast(NIA.got); }
      if (pp.state === 'work' && d < SPOOK_R) { runAway(pp); if (lastPhoto) toast(NIA.ran); }
      return;
    }
    // The third: off on the scooter at the first flash; the shot only counts from a moving car.
    if (pp.state === 'work') { if (d < SPOOK_R) rideOff(pp); lastPhoto = 'parked'; return; }
    lastPhoto = inShot(sx, sz, SCOOTER_DIST);
    if (!lastPhoto && !(inCar() && playerSpeed() >= SCOOTER_MOVING)) lastPhoto = 'still';
    if (!lastPhoto) { ok = 1; photos++; toast(NIA.got); } else toast(NIA.close, 2);
  }

  // ---- D2 Tail Light ----
  const cour = people[0], contact = people[1];
  function enterD2(index, retry) {
    resetTail(tail); ok = 0; downed = false;
    const c = P.courier;
    if (index <= 2) {
      // A new leg: the car drives on (its meters kept for a retry); a retry or the first leg sets it off standing.
      if (index > 0 && !retry) cpAlong[index] = along(courier);
      else {
        if (index === 0) cpAlong[0] = c.start;
        startCar(courier, c.line, cpAlong[index], COURIER_PACE);
      }
      dropPerson(cour); dropPerson(contact);
      if (!retry && index === 0) toast(NIA.d2, 2);
    } else if (index === 3) {
      courier.state = 'parked';
      startCar(courier, c.line, lineLength(c.line), COURIER_PACE);
      courier.state = 'parked';
      spawnPerson(cour, c.walk[0].x, c.walk[0].z, Math.atan2(c.handoff.z - c.walk[0].z, c.handoff.x - c.walk[0].x));
      cour.state = 'walk';
      spawnPerson(contact, c.contact.x, c.contact.z, Math.atan2(c.handoff.z - c.contact.z, c.handoff.x - c.contact.x));
      if (!retry) toast(NIA.parked);
    } else if (index === 4) {
      if (!retry) toast(NIA.planter);
      if (!cour.on) spawnPerson(cour, c.handoff.x, c.handoff.z, 0);
      if (!contact.on) spawnPerson(contact, c.contact.x, c.contact.z, 0);
    }
  }
  function walkCourier(dt) {
    const c = P.courier;
    readPerson(cour);
    const dx = c.handoff.x - cour.x, dz = c.handoff.z - cour.z, d = Math.hypot(dx, dz);
    if (d <= HANDOFF_R) { setPersonAt(cour, cour.x, cour.z, cour.heading, 0); return true; }
    const stepM = Math.min(d, WALK_PACE * dt);
    setPersonAt(cour, cour.x + (dx / d) * stepM, cour.z + (dz / d) * stepM, Math.atan2(dz, dx), WALK_PACE);
    return false;
  }
  function snapD2(W, run, s) {
    const i = run.stage, p = game.player, c = P.courier;
    let d, foot = false;
    if (i <= 2) {
      stepCar(courier, STEP);
      d = Math.hypot(courier.v.x - p.x, courier.v.z - p.z);
      W.beat = along(courier) >= c.legs[i] - 0.5 || carDone(courier);
    } else {
      foot = true;
      if (cour.on && personDown(cour)) downed = true;
      const there = i === 3 ? walkCourier(STEP) : true;
      if (i > 3) readPerson(cour);
      d = Math.hypot(cour.x - p.x, cour.z - p.z);
      W.beat = i === 3 && there;
      W.shots = ok;
    }
    const r = tailStep(tail, d, STEP, run.tier, foot ? FOOT_NEAR : TAIL_NEAR, foot ? FOOT_FAR : TAIL_FAR, TAIL_NEAR_S, TAIL_FAR_S);
    meter(d, tail.band, foot, run);
    if (downed) { W.busted = true; s.failText = DOWN_LINE; } else if (r === TAIL_SPOTTED) { W.busted = true; s.failText = TAIL_FAIL[0]; } else if (r === TAIL_LOST) { W.busted = true; s.failText = TAIL_FAIL[1]; } else s.failText = undefined;
  }
  function photoD2(run) {
    if (run.stage !== 4 || ok || !readLens()) return;
    readPerson(cour); readPerson(contact);
    const mx = (cour.x + contact.x) / 2, mz = (cour.z + contact.z) / 2;
    lastPhoto = inShot(mx, mz, HANDOFF_DIST);
    if (!lastPhoto && game.player.vehicle) lastPhoto = 'car';
    if (!lastPhoto) { ok = 1; photos++; toast(NIA.handoff); }
  }
  // The tail meter: the prompt strip's objective line, changed only when the 5 m step or the band changes.
  function meter(d, band, foot, run) {
    const hud = game.hud;
    if (!hud || !hud.setEvent || run.phase !== 'run') return;
    const key = (Math.round(d / 5) | 0) * 8 + (band + 1) * 2 + (foot ? 1 : 0) + run.stage * 100000;
    if (key === lineKey) return;
    lineKey = key;
    lineShown = tailLine(d, band, foot);
    hud.setEvent(lineShown);
  }

  // ---- D3 Paparazzi Run ----
  function enterD3(index, retry) {
    const L = P.publicist;
    if (index === 0 && !retry) {
      cpAlong[0] = L.start;
      startCar(celeb, L.line, L.start, PUBLICIST_PACE);
      toast(NIA.d3);
    } else if (retry) {
      // Back at the last photo taken: him standing where he was, the player 30 m behind him.
      startCar(celeb, L.line, cpAlong[index], PUBLICIST_PACE);
      const back = Math.max(0, cpAlong[index] - BEHIND_M);
      const v = game.player.vehicle;
      if (v) {
        lineAt(L.line, back, RP);
        v.x = v.px = RP.x; v.z = v.pz = RP.z; v.heading = v.pheading = RP.heading;
        v.speed = 0; v.vx = v.vz = 0;
        game.player.x = RP.x; game.player.z = RP.z;
        if (game.traffic && game.traffic.clearNear) game.traffic.clearNear(RP.x, RP.z, 30);
        if (game.snapCam) game.snapCam();
      }
    } else {
      cpAlong[index] = along(celeb);
      toast(index === 1 ? NIA.snap : NIA.carpet, 2.5);
    }
    lostT = 0;
  }
  // The point `m` meters along a point list: out = { x, z, heading }.
  function lineAt(pts, m, out) {
    let s = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      if (s + l >= m || i + 2 >= pts.length) {
        const k = Math.max(0, Math.min(1, (m - s) / l));
        out.x = a.x + (b.x - a.x) * k; out.z = a.z + (b.z - a.z) * k; out.heading = Math.atan2(b.z - a.z, b.x - a.x);
        return out;
      }
      s += l;
    }
    out.x = pts[0].x; out.z = pts[0].z; out.heading = 0;
    return out;
  }
  function snapD3(W, run, s) {
    const p = game.player, v = celeb.v;
    stepCar(celeb, STEP);
    const dx = v.x - p.x, dz = v.z - p.z, d = Math.hypot(dx, dz);
    // "Ahead": he is in front of the player along his own heading, and far.
    const ahead = dx * Math.cos(v.heading) + dz * Math.sin(v.heading) > 0;
    lostT = d > AHEAD_R && ahead ? lostT + STEP : 0;
    W.holdOk = inCar() && besideOf(p.x, p.z, v.x, v.z, v.heading, run.ease);
    if (lostT + 1e-9 >= AHEAD_S || carDone(celeb)) { W.busted = true; s.failText = D3_FAIL; } else s.failText = undefined;
  }

  // ---- D4 Extra Edition ----
  function enterD4(index, retry) {
    rolled = false; stopT = 0;
    if (index === 0 && !retry) toast(NIA.d4);
    if (index > 0 && !retry) toast(NIA.bundle, 2);
    if (index === 1 && !rammers && game.crew && game.crew.spawnGroup) {
      // Anchors in a car from Nia's stand, two rings behind: they catch up and ram.
      const r = P.stand;
      rammers = game.crew.spawnGroup({ x: r.x, z: r.z, heading: r.heading, n: RAMMERS, tag: 'story-d4', hostile: true, car: 'sedan', drive: 'chase' });
    }
    if (index === 5) {
      if (rammers && game.crew && game.crew.despawn) game.crew.despawn(rammers);
      rammers = null;
      starSeen = false;
      if (!retry) { toast(NIA.window, 2.5); toast(NIA.marla, 3.5); }
      raiseHeat(D4_STARS);
    }
  }
  function snapD4(W, run, s) {
    const sp = playerSpeed();
    if (run.stage < 5) {
      if (sp >= ROLL_SPEED) rolled = true;
      stopT = rolled && sp < STOP_SPEED_D4 ? stopT + STEP : 0;
      if (stopT + 1e-9 >= STOP_S) { W.busted = true; s.failText = D4_STOP_LINE; } else s.failText = W.inCraft ? D4_CLOCK_LINE : undefined;
      return;
    }
    const h = heatOf(), p = game.player, club = P.rings[4];
    if (h) { h.ceiling = D4_STARS; if (h.level > 0) starSeen = true; }
    const far = Math.hypot(p.x - club.x, p.z - club.z) >= ESCAPE_FAR_M && W.pursuerDist >= ESCAPE_CLEAR_M && stageT > 3;
    W.holdOk = !h || (h.level === 0 && starSeen) || far;
    s.failText = undefined;
  }

  // ---- registering ----
  const snaps = { D1: snapD1, D2: snapD2, D3: snapD3, D4: snapD4 };
  const enters = { D1: enterD1, D2: enterD2, D3: enterD3, D4: enterD4 };
  const photosOf = { D1: photoD1, D2: photoD2 };
  function content(id, stages, par) {
    return {
      stages, par, start: P ? { x: P.stand.x, z: P.stand.z, heading: P.stand.heading, street: D_START.street } : D_START,
      snapshot(g, W, run, s) {
        if (run.ss === 1 || s.key !== stageKey) { stageKey = s.key; stageT = 0; }
        stageT += STEP;
        snaps[id](W, run, s);
      },
      enter(g, run, index, retry) {
        mine = id;
        stageKey = '';
        lineKey = -1;
        try {
          enters[id](index, retry);
        } catch (e) {
          if (game.errors && game.errors.report) game.errors.report('storychaind.enter', e);
        }
      },
      photo(g, run) {
        const f = photosOf[id];
        if (f && run.phase === 'run') f(run);
      },
      // The GPS goes to the moving target (D1's runner, D2's courier, D3's publicist).
      objective(g, run, s, out) {
        if (id === 'D1') { if (!subjectPos(run.stage)) return false; out.x = MARK.x; out.z = MARK.z; return true; }
        if (id === 'D2') { if (run.stage <= 2) { out.x = courier.v.x; out.z = courier.v.z; } else { readPerson(cour); out.x = cour.x; out.z = cour.z; } return true; }
        if (id === 'D3') { out.x = celeb.v.x; out.z = celeb.v.z; return true; }
        return false;
      },
    };
  }
  const why = {};
  if (on && P) {
    why.D1 = story.register('D1', content('D1', d1Stages(), { time: 240, style: 0 }));
    why.D2 = story.register('D2', content('D2', d2Stages(), { time: 260, style: 0 }));
    why.D3 = story.register('D3', content('D3', d3Stages(), { time: 200, style: 0 }));
    why.D4 = story.register('D4', content('D4', d4Stages(P.rings, P.stand), { time: 240, style: 0 }));
  }

  // ---- the talk station's headlines ----
  const CHAIN_LIST = {};
  for (const m of MISSIONS) (CHAIN_LIST[m.chain] || (CHAIN_LIST[m.chain] = [])).push(m.id);
  let newsState = null, newsN = -1;
  const lines = [], chainsDone = [];
  function refreshNews(force) {
    const st = game.progress && game.progress.story;
    const done = st && st.done ? st.done : null;
    const n = done ? Object.keys(done).length + (Array.isArray(st.granted) ? st.granted.length * 100 : 0) : -1;
    if (!force && st === newsState && n === newsN) return;
    newsState = st; newsN = n;
    if (!done || !Object.hasOwn(done, 'D2')) { setNews([]); return; }
    chainsDone.length = 0;
    for (const c of CHAIN_IDS) if (CHAIN_LIST[c].every((m) => Object.hasOwn(done, m))) chainsDone.push(c);
    headlinesFor(done, chainsDone, lines);
    setNews(lines, st.granted.includes('radio-station') ? 1 : 2);
  }
  if (on) refreshNews(true);
  let newsT = 0;

  const events = game.events;
  if (on && events && events.on) {
    events.on('storyDone', (e) => {
      const id = e && e.id;
      if (id && id === mine) endMine();
      refreshNews(true);
      if (id === 'D2' && e.first) toast(NIA.radio, 3);
      if (id === 'D4') toast(NIA.free, 3);
    });
    events.on('storyQuit', () => { if (mine) endMine(); });
    events.on('granted', () => refreshNews(true));
    events.on('progressReset', () => { endMine(); refreshNews(true); });
  }

  // ---- drawing (only with a scene) ----
  const shows = on && !!game.scene && typeof document !== 'undefined';
  let rider = null;
  function drawCar(c, alpha, time) {
    const k = game.kinds && game.kinds.car;
    const want = c.state === 'run' || c.state === 'parked';
    if (!want) { if (c.mesh) c.mesh.visible = false; return; }
    if (!c.mesh && k) {
      try { c.mesh = k.createMesh(c.v.spec, c.v.color); c.mesh.name = 'story-d-car'; game.scene.add(c.mesh); } catch (e) { c.mesh = null; if (game.errors && game.errors.report) game.errors.report('storychaind.mesh', e); }
    }
    if (!c.mesh) return;
    c.mesh.visible = true;
    k.updateMesh(c.mesh, c.v, alpha, time);
  }

  const sys = {
    name: 'storychaind',
    why,
    get places() { return P; },
    get mine() { return mine; },
    get photos() { return photos; },
    get lastPhoto() { return lastPhoto; },
    get tail() { return tail; },
    get line() { return lineShown; },
    /** Headlines the talk station holds now. */
    get news() { return newsCount(); },
    scooter: scoot, courier, publicist: celeb, people,
    get rammers() { return rammers; },
    /** Seen scripts and tests: the lens as read now (false without a camera). */
    readLens() { return readLens() ? cam : null; },
    fixedUpdate() {
      if (!on) return;
      if (mine && story.active !== mine) endMine(); // a load or a reset dropped the run
      if (++newsT >= 60) { newsT = 0; refreshNews(false); }
    },
    render(alpha) {
      if (!shows) return;
      const time = game.time || 0;
      for (let i = 0; i < cars.length; i++) drawCar(cars[i], alpha, time);
      if (!rider && scoot.state) { try { rider = createRider(game.scene); } catch { rider = null; } }
      if (rider) rider.show(scoot.v, alpha, scoot.state === 'run' || (scoot.state === 'parked' && people[2].state === 'ride'));
    },
    dispose() {
      endMine();
      for (let i = 0; i < cars.length; i++) if (cars[i].mesh && cars[i].mesh.parent) cars[i].mesh.parent.remove(cars[i].mesh);
      if (rider) rider.dispose();
    },
  };
  game.storyChainD = sys;
  return sys;
}
