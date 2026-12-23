// Chain B, Pink Slips (docs/DESIGN_PLAY.md 2.4 chain B and 4, package 8) in
// the running game: B1 Shakedown Lap, B2 Hot Wire, B3 Midnight Mile and
// B4 Title Fight, laid over the story table with game.story.register. The
// courses, the places and Pip's lines are src/world/sbpinks.js.
//
//   - Races: up to three rivals, each the race job's pace car (core/jobs.js
//     rivalStep, reused unchanged) on its own lane line; the grid (the
//     player in front, rivals beside where a lane is free, else in rows
//     behind); a rival over the line first is a miss and the rematch is back
//     on the grid after the runner's retry time (1 s). Each rematch the
//     rivals are 3 percent slower, never under 85 percent (rivalPace).
//     The player drives through the gates in order; the last is the finish.
//   - B1: Pip's muscle car on the grid; the last 300 m down Lincoln Road.
//   - B2: three marked cars, a 6 minute clock (a clock out keeps the cars
//     delivered), one star per theft held at two, a wrecked car back where
//     it stood; the third car is driven round the block by an Anchors valet
//     (a crew car, when game.crew is there).
//   - B3: Ocean Drive at night, traffic cleared ahead, BOOST full at every
//     cross street.
//   - B4: the champion on the curb lane to the Grand Crescent, two stars at
//     17th, the roadblock at 30th (open on the curb side), restart at the
//     last of three checkpoints level with him.
//
// The rival cars are drawn (render/jobprops.js createRivalCars) only when
// game.scene exists; the rules run with a fake game in node (test/storypinks.test.js).
import {
  PIP, RIVALS, GATE_R, GRID_ROW, rivalPace,
  b1Course, b3Course, b4Course, b2Places, b1Stages, b2Stages, b3Stages, b4Stages, lineMeters, lineAt,
  B1_SPEED, B1_SPREAD, B3_SPEED, B3_SPREAD, B4_SPEED, B4_SPREAD, B4_STARS,
  B2_CLOCK, B2_STARS, B2_WRECK_LINE, B2_DAMAGE_LINE, B2_DAMAGE,
} from '../world/sbpinks.js';
import { rivalLine, createRival, resetRival, rivalStep, rivalPose, rivalSpotFree } from '../core/jobs.js';
import { resetHeat } from '../core/heat.js';
import { createVehicle } from '../entities/vehicle.js';
import { createRivalCars, RIVAL_COLOR } from '../render/jobprops.js';

const STEP = 1 / 60;
const CAP = 128; // vehicles a rival looks at (the nearest; the tail is DUMMY)
const NEAR_M = 70; // m from a rival: a car it may meet
const DUMMY = { removed: true, x: 0, z: 0, heading: 0, speed: 0, spec: null };
const VARGA = 0xc4361c; // Pip's muscle car (core/custom.js STORY_PAINTS 'Varga Special')
const RIVAL_COLORS = [RIVAL_COLOR, 0x3a2d6e, 0xb02a7a];
const CHAMP_COLOR = 0x14161c;
const B3_HOUR = 23; // Midnight Mile: night on Ocean Drive
const CLEAR_EVERY = 30; // steps between two traffic sweeps ahead (B3)
const BOOST_R = 14; // m from a cross street's line that refill BOOST (B3)
const B1_RING_BACK = 22; // m behind the grid: B1's start ring

export function createStoryPinks(game) {
  const story = game.story;
  const city = game.city;
  const on = !!(story && story.on && city);
  const toast = (t, s = 3) => { if (game.hud && game.hud.toast) game.hud.toast(t, s, 'info'); };
  const heatOf = () => (game.police && game.police.heat ? game.police.heat : null);

  // ---- courses and places (once) ----
  const C1 = on ? b1Course(city) : null;
  const C3 = on ? b3Course(city) : null;
  const C4 = on ? b4Course(city) : null;
  const P2 = on ? b2Places(city) : null;
  const COURSE = { B1: C1, B3: C3, B4: C4 };
  const SPEED = { B1: B1_SPEED, B3: B3_SPEED, B4: B4_SPEED };
  const SPREAD = { B1: B1_SPREAD, B3: B3_SPREAD, B4: B4_SPREAD };
  const SPECS = { B1: ['muscle', 'muscle', 'muscle'], B3: ['muscle', 'sports', 'muscle'], B4: ['sports'] };
  const COLORS = { B1: RIVAL_COLORS, B3: RIVAL_COLORS, B4: [CHAMP_COLOR] };
  // The rivals' lines as the race job's lines (core/jobs.js rivalLine), made once.
  const LINES = {};
  for (const id of ['B1', 'B3', 'B4']) if (COURSE[id]) LINES[id] = COURSE[id].lines.map((l) => rivalLine(l.pts));
  // B3: where BOOST refills (the cross streets on the player's line).
  const CROSS = C3 ? C3.crosses.map((s) => lineAt(C3.player, s)) : [];

  // ---- the rivals ----
  const rivals = [];
  for (let k = 0; k < RIVALS; k++) rivals.push({ k, on: false, sim: createRival(), line: null, time: 0, car: null, spec: '', color: RIVAL_COLOR, done: false });
  const cars = [];
  for (let i = 0; i < CAP; i++) cars.push(DUMMY);
  let carsN = 0;
  const RP = { x: 0, z: 0, heading: 0 };
  const free = (x, z) => (!city.onRoad || city.onRoad(x, z)) && !solidAt(x, z);
  function solidAt(x, z) {
    const c = game.collision;
    return !!(c && c.resolveCircle && c.resolveCircle(x, z, 1).hit);
  }
  // The roadway under the rival's body (its middle and four corners 0.3 m in,
  // the measure of caraudit): rivalStep may move it over for a car or shove it
  // aside from the player's; never past the curb. Back toward its line until on.
  function onRoadway(v) {
    const sfc = city && typeof city.surfaceAt === 'function' ? city.surfaceAt : null;
    if (!sfc) return true;
    if (sfc(v.x, v.z) !== 1) return false;
    const ch = Math.cos(v.heading), sh = Math.sin(v.heading);
    const hl = ((v.spec && v.spec.length) || 4.8) / 2 - 0.3, hw = ((v.spec && v.spec.width) || 1.92) / 2 - 0.3;
    for (let c = 0; c < 4; c++) {
      const al = c & 1 ? hl : -hl, la = c & 2 ? hw : -hw;
      if (sfc(v.x + ch * al - sh * la, v.z + sh * al + ch * la) !== 1) return false;
    }
    return true;
  }
  function keepOnRoad(r) {
    const st = r.sim;
    if (!city || typeof city.surfaceAt !== 'function') return;
    for (let i = 0; i < 16 && st.side !== 0; i++) {
      rivalPose(r.line, st, RP);
      RV_PROBE.x = RP.x; RV_PROBE.z = RP.z; RV_PROBE.heading = RP.heading; RV_PROBE.spec = r.car.spec;
      if (onRoadway(RV_PROBE)) return;
      const m = Math.abs(st.side) < 0.3 ? Math.abs(st.side) : 0.3;
      st.side += st.side > 0 ? -m : m;
      st.want = st.side;
      st.yaw = 0;
    }
  }
  const RV_PROBE = { x: 0, z: 0, heading: 0, spec: null };
  const playerCar = () => { const p = game.player; return p && p.vehicle && p.mode !== 'foot' ? p.vehicle : null; };

  // The cars near the rivals (or near x, z), the rivals' own last; the rest DUMMY. No allocation.
  function fillCars(x, z, useRivals) {
    const vs = game.vehicles || [];
    let n = 0;
    for (let i = 0; i < vs.length && n < CAP - RIVALS; i++) {
      const v = vs[i];
      if (!v || v.removed) continue;
      let near = false;
      if (useRivals) {
        for (let k = 0; k < RIVALS && !near; k++) {
          const r = rivals[k];
          if (r.on && r.car && (v.x - r.car.x) * (v.x - r.car.x) + (v.z - r.car.z) * (v.z - r.car.z) < NEAR_M * NEAR_M) near = true;
        }
      } else near = (v.x - x) * (v.x - x) + (v.z - z) * (v.z - z) < NEAR_M * NEAR_M;
      if (near) cars[n++] = v;
    }
    for (let k = 0; k < RIVALS; k++) if (rivals[k].on && rivals[k].car && useRivals) cars[n++] = rivals[k].car;
    for (let i = n; i < carsN; i++) cars[i] = DUMMY;
    carsN = n;
  }

  function placeCar(r, snap) {
    const v = r.car;
    rivalPose(r.line, r.sim, RP);
    if (snap) { v.px = RP.x; v.pz = RP.z; v.pheading = RP.heading; } else { v.px = v.x; v.pz = v.z; v.pheading = v.heading; }
    v.x = RP.x; v.z = RP.z; v.heading = RP.heading;
    v.speed = r.sim.speed;
    v.wheelSpin = ((v.wheelSpin || 0) + v.speed * STEP / ((v.spec && v.spec.wheelRadius) || 0.33)) % (Math.PI * 2);
    const mine = game.player.vehicle;
    v.py = v.y = mine ? mine.y || 0 : 0;
  }

  // The rivals of race `id` on the grid at path meters `gridS`: in front only
  // beside the player (another lane), else in rows behind. Pace: `pace`.
  function gridRivals(id, gridS, pace) {
    const course = COURSE[id], lines = LINES[id];
    const p = game.player;
    fillCars(p.x, p.z, false);
    for (let k = 0; k < RIVALS; k++) {
      const r = rivals[k];
      if (k >= course.lines.length) { r.on = false; continue; }
      const spec = SPECS[id][k];
      if (!r.car || r.spec !== spec) { r.car = createVehicle(spec, 0, 0, 0, null); r.spec = spec; }
      r.color = COLORS[id][k];
      r.line = lines[k];
      r.done = false;
      const d0 = lineMeters(course.lines[k], gridS);
      let d = -1;
      for (let row = 0; row < 6 && d < 0; row++) {
        const dd = d0 - row * GRID_ROW;
        if (dd < 0) break;
        if (!rivalSpotFree(cars, r.car, r.line, dd, 0)) continue;
        resetRival(r.sim, dd, 0);
        rivalPose(r.line, r.sim, RP);
        if (!free(RP.x, RP.z)) continue;
        d = dd;
      }
      if (d < 0) d = Math.max(0, d0 - GRID_ROW * (k + 1));
      resetRival(r.sim, d, 0);
      r.time = Math.max(5, (r.line.total - d) / (SPEED[id] * SPREAD[id][k] * pace));
      r.on = true;
      placeCar(r, true);
      r.car.speed = 0;
      // The next rival sees this one on the grid.
      if (carsN < CAP) cars[carsN++] = r.car;
    }
  }
  function stopRivals() {
    for (let k = 0; k < RIVALS; k++) rivals[k].on = false;
    if (props) props.hideAll();
  }

  // ---- props (only with a scene) ----
  const scene = game.scene || null;
  let props = null;
  if (scene && on) {
    try { props = createRivalCars(scene); } catch (e) { props = null; if (game.errors && game.errors.report) game.errors.report('storypinks.props', e); }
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
  const release = (v) => { if (v) v.home = null; };
  const clearNear = (x, z, r) => { if (game.traffic && game.traffic.clearNear) game.traffic.clearNear(x, z, r); };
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
  // The player's car on the grid, standing, pointed down the course.
  function toGrid(x, z, h) {
    const p = game.player, v = playerCar();
    if (v) {
      v.x = v.px = x; v.z = v.pz = z; v.heading = v.pheading = h;
      v.vx = v.vz = 0; v.speed = 0; v.yawRate = 0;
      v.throttle = v.brake = 0;
      v.meshDirty = true;
    }
    p.x = x; p.z = z; p.heading = h;
    clearNear(x, z, 14);
    clearNear(x + Math.cos(h) * 40, z + Math.sin(h) * 40, 46);
    if (game.snapCam) game.snapCam();
  }

  // ---- run state (one mission at a time) ----
  let mine = '';
  let gate = 0, gFrom = 0, gTo = 0, won = false, lapSaid = false, mallSaid = false;
  let muscle = null;
  let block = [];
  let clock = -1, clockOut = false;
  const marked = [null, null, null];
  let valet = null; // the crew group driving the third car
  let crossBits = 0, clearT = 0;
  const S = {
    B1: b1Stages(C1), B2: b2Stages(P2), B3: b3Stages(C3), B4: b4Stages(C4),
  };
  // The marked cars' curb spots are kept free of curb cars (as the safehouses keep their bays).
  const parked = game.parkedCars;
  if (P2 && parked && parked.spots) {
    for (const ps of parked.spots) {
      if (!ps) continue;
      for (const c of P2.cars) if (!c.moving && Math.abs(ps.x - c.x) < 3 && Math.abs(ps.z - c.z) < 3) ps.used = true;
    }
  }

  // ---- races (B1, B3, B4) ----
  function raceGo(run, s) {
    return run.phase === 'run' && s.kind === 'race' && run.ss * STEP + 1e-9 >= (s.countdown > 0 ? s.countdown : 0);
  }
  function stepRace(W, run, s) {
    const course = COURSE[mine];
    const p = game.player;
    // The player through the gates, in order (one may be clipped by a corner: the next counts too).
    if (raceGo(run, s)) {
      for (let k = 0; k < 2 && gate < gTo; k++) {
        const g = course.gates[gate];
        if ((p.x - g.x) * (p.x - g.x) + (p.z - g.z) * (p.z - g.z) <= GATE_R * GATE_R) { gate++; markGate(); continue; }
        if (gate + 1 < gTo) {
          const g2 = course.gates[gate + 1];
          if ((p.x - g2.x) * (p.x - g2.x) + (p.z - g2.z) * (p.z - g2.z) <= GATE_R * GATE_R) { gate += 2; markGate(); continue; }
        }
        break;
      }
      if (mine === 'B1' && gate < course.gates.length) {
        const gs = course.gates[gate].s;
        if (!lapSaid && gs > course.lapS) { lapSaid = true; toast(PIP.lap); }
        if (!mallSaid && gs > course.mallS) { mallSaid = true; toast(PIP.mall); }
      }
      // The rivals, each on its plan.
      fillCars(0, 0, true);
      const pc = playerCar();
      for (let k = 0; k < RIVALS; k++) {
        const r = rivals[k];
        if (!r.on || r.done) continue;
        rivalStep(r.sim, r.line, r.time, STEP, cars, r.car, pc, free);
        keepOnRoad(r);
        placeCar(r, false);
        if (r.sim.d >= r.line.total - 0.01) {
          r.done = true;
          r.car.speed = 0;
          if (gate < course.gates.length) won = true; // a rival over the line before the player
        }
      }
      if (mine === 'B3') stepB3(p);
      if (mine === 'B4') { const h = heatOf(); if (h && s.leg > 0) h.ceiling = B4_STARS; }
    } else if (run.phase === 'run') {
      for (let k = 0; k < RIVALS; k++) if (rivals[k].on) placeCar(rivals[k], false);
    }
    W.finished = gate >= gTo;
    W.rivalDone = won;
    s.failText = won ? (mine === 'B4' ? 'The champion won' : 'Rival won') : undefined;
  }
  function markGate() {
    const course = COURSE[mine];
    if (!course) return;
    if (gate < gTo) { const g = course.gates[gate]; story.mark(g.x, g.z, GATE_R); } else story.mark(0, 0, 0);
  }
  function stepB3(p) {
    const v = playerCar();
    for (let i = 0; i < CROSS.length; i++) {
      if (crossBits & (1 << i)) continue;
      const c = CROSS[i];
      if ((p.x - c.x) * (p.x - c.x) + (p.z - c.z) * (p.z - c.z) > BOOST_R * BOOST_R) continue;
      crossBits |= 1 << i;
      if (v) { v.boostMeter = 1; v.boostLock = false; }
      if (i === 0) toast(PIP.boost, 2);
    }
    // Traffic cleared ahead (the curb cars stay).
    if (++clearT >= CLEAR_EVERY) {
      clearT = 0;
      const course = C3;
      for (let i = gate; i < gate + 3 && i < course.gates.length; i++) clearNear(course.gates[i].x, course.gates[i].z, 34);
    }
  }
  function enterRace(id, run, s, retry) {
    const course = COURSE[id];
    const pace = rivalPace(run.misses, run.ease);
    const g = s.gates;
    gFrom = g[0]; gTo = g[1];
    gate = gFrom;
    won = false;
    let gridS = course.gridS;
    if (id === 'B4') gridS = course.checks[s.leg];
    if (!retry && (id !== 'B4' || s.leg === 0)) {
      // The start: the player's car on the grid.
      toGrid(s.pose.x, s.pose.z, s.pose.heading);
    }
    if (id === 'B3') { crossBits = 0; clearT = CLEAR_EVERY; if (!retry && game.daynight && game.daynight.setHour) game.daynight.setHour(B3_HOUR); }
    if (retry || id !== 'B4' || s.leg === 0) gridRivals(id, gridS, pace);
    if (id === 'B4' && s.leg > 0) {
      raiseHeat(B4_STARS);
      if (!retry) toast(s.leg === 1 ? PIP.stars : PIP.block);
      else toast(PIP.level, 2);
    } else if (retry) toast(PIP.lost, 2);
    else toast(id === 'B4' ? PIP.champ : id === 'B3' ? PIP.night : PIP.grid);
    if (id === 'B1') { lapSaid = false; mallSaid = false; }
    markGate();
  }

  // ---- B1 ----
  function enterB1(run, index, retry) {
    const s = S.B1[index];
    if (s.kind === 'race') return enterRace('B1', run, s, retry);
    if (!retry) {
      if (!muscle || muscle.removed || muscle.wrecked) {
        const g = C1.grid;
        clearNear(g.x, g.z, 10);
        if (muscle) { release(muscle); drop(muscle); } // the wreck makes room
        muscle = addCar('muscle', g.x, g.z, g.heading, VARGA);
      }
      toast(PIP.muscle);
    }
  }
  // ---- B3, B4 ----
  function enterB3(run, index, retry) {
    const s = S.B3[index];
    if (s.kind === 'race') enterRace('B3', run, s, retry);
  }
  function enterB4(run, index, retry) {
    const s = S.B4[index];
    if (s.kind === 'race') return enterRace('B4', run, s, retry);
    if (!retry && !block.length && C4) {
      for (const b of C4.block) {
        clearNear(b.x, b.z, 6);
        const v = addCar('van', b.x, b.z, b.heading, RIVAL_COLOR);
        if (v) { v.asleep = true; block.push(v); }
      }
    }
  }

  // ---- B2 ----
  function spawnMarked(i) {
    const c = P2.cars[i];
    const old = marked[i];
    if (old && old !== game.player.vehicle) { release(old); drop(old); }
    if (valet && i === 2 && game.crew && game.crew.despawn) { try { game.crew.despawn(valet); } catch { /* gone */ } valet = null; }
    clearNear(c.x, c.z, 8);
    const v = addCar(c.spec, c.x, c.z, c.heading, c.color);
    marked[i] = v;
    if (!v) return;
    v.storyMark = true;
    if (c.moving && game.crew && game.crew.spawnGroup && c.edge >= 0) {
      try {
        valet = game.crew.spawnGroup({ x: c.x, z: c.z, heading: c.heading, n: 1, tag: 'story-valet', hostile: false, car: v, drive: 'patrol', lane: { edge: c.edge, from: c.from, d: c.d, lane: 0 } });
      } catch {
        valet = null;
      }
    }
    if (!valet || i !== 2) v.asleep = true;
  }
  function enterB2(run, index, retry) {
    const i = index >> 1;
    if (index === 0 && !retry) {
      for (let k = 0; k < 3; k++) spawnMarked(k);
      clock = B2_CLOCK;
      toast(PIP.hot);
    }
    if (retry) {
      clock = B2_CLOCK; // a clock out (or a wreck) keeps the cars delivered: the run is back at this car
      clockOut = false;
      const v = marked[i];
      if (!v || v.removed || v.wrecked || (v.spec && v.spec.health > 0 && v.health < v.spec.health * (1 - B2_DAMAGE)) || Math.hypot(v.x - P2.cars[i].x, v.z - P2.cars[i].z) > 6) spawnMarked(i);
      toast(PIP.back, 2);
      return;
    }
    if (index & 1) {
      // A theft: one star more, held at two.
      const h = heatOf();
      raiseHeat(Math.min(B2_STARS, (h ? h.level | 0 : 0) + 1));
      if (h) h.ceiling = B2_STARS;
      toast(PIP.stole, 2);
    } else if (i === 2) toast(PIP.valet);
  }
  function snapB2(W, run, s) {
    if (run.phase === 'run' && clock > 0) {
      clock -= STEP;
      if (clock <= 0) { clock = 0; clockOut = true; }
    }
    const i = run.stage >> 1, v = game.player.vehicle, c = marked[i];
    if (s.kind === 'wait') W.beat = !!c && v === c && !c.wrecked;
    else {
      W.inCraft = !!c && v === c && !c.wrecked && !c.removed;
      W.cargo = !!c && !c.wrecked && !c.removed;
      const h = heatOf();
      if (h && h.ceiling !== B2_STARS && h.level > 0) h.ceiling = B2_STARS;
    }
    s.failText = !W.cargo ? B2_WRECK_LINE : W.damage > B2_DAMAGE ? B2_DAMAGE_LINE : undefined;
    if (clockOut && run.phase === 'run') { W.busted = true; s.failText = 'Out of time'; clockOut = false; }
  }

  // ---- registering ----
  const enters = { B1: enterB1, B2: enterB2, B3: enterB3, B4: enterB4 };
  function content(id, stages, extra) {
    return Object.assign({
      stages,
      snapshot(g, W, run, s) {
        if (id === 'B2') return snapB2(W, run, s);
        const v = game.player.vehicle;
        if (s.kind === 'wait' && id === 'B1') W.beat = !!muscle && v === muscle;
        if (s.kind === 'race') stepRace(W, run, s);
      },
      ride: (s) => (id === 'B1' && s.kind === 'wait' ? muscle : null),
      enter(g, run, index, retry) {
        mine = id;
        try {
          enters[id](run, index, retry);
        } catch (e) {
          if (game.errors && game.errors.report) game.errors.report('storypinks.enter', e);
        }
      },
      aim(out) {
        const run = story.run;
        if (!run || mine !== id) return false;
        const s = story.stage;
        if (s && s.kind === 'race' && COURSE[id] && gate < gTo) { const gg = COURSE[id].gates[gate]; out.x = gg.x; out.z = gg.z; return true; }
        if (id === 'B2' && s && s.kind === 'wait') { const c = marked[run.stage >> 1]; if (c && !c.removed) { out.x = c.x; out.z = c.z; return true; } }
        if (id === 'B1' && s && s.kind === 'wait' && muscle && !muscle.removed) { out.x = muscle.x; out.z = muscle.z; return true; }
        return false;
      },
    }, extra);
  }
  const why = {};
  // B1's ring is a little behind the grid, where Pip's muscle car waits.
  const b1Ring = C1 ? lineAt(C1.player, C1.gridS - B1_RING_BACK) : null;
  if (on && S.B1) why.B1 = story.register('B1', content('B1', S.B1, { start: { x: b1Ring.x, z: b1Ring.z, heading: b1Ring.heading, street: 'Washington Avenue' } }));
  if (on && S.B2) why.B2 = story.register('B2', content('B2', S.B2, { clock: () => (mine === 'B2' ? clock : -1) }));
  if (on && S.B3) why.B3 = story.register('B3', content('B3', S.B3, { start: { x: C3.grid.x, z: C3.grid.z, heading: C3.grid.heading, street: 'Ocean Drive' } }));
  if (on && S.B4) why.B4 = story.register('B4', content('B4', S.B4, { start: { x: C4.grid.x, z: C4.grid.z, heading: C4.grid.heading, street: 'Collins Avenue' } }));

  function endMine(done) {
    if (!mine) return;
    stopRivals();
    if (mine === 'B1') { release(muscle); muscle = null; }
    if (mine === 'B2') {
      for (let k = 0; k < 3; k++) { if (!done) drop(marked[k]); release(marked[k]); marked[k] = null; }
      if (valet && game.crew && game.crew.despawn) { try { game.crew.despawn(valet); } catch { /* gone */ } }
      valet = null;
      clock = -1;
      if (done) clearHeat();
    }
    if (mine === 'B4') {
      for (const v of block) { release(v); drop(v); }
      block = [];
      if (done) clearHeat();
    }
    if (story.mark) story.mark(0, 0, 0);
    mine = '';
  }

  const events = game.events;
  if (on && events && events.on) {
    events.on('storyDone', (e) => { if (e && e.id === mine) { if (e.id === 'B1' || e.id === 'B3') toast(PIP.won); endMine(true); } });
    events.on('storyQuit', () => endMine(false));
    events.on('progressReset', () => endMine(false));
  }

  const sys = {
    name: 'storypinks',
    why,
    courses: COURSE,
    places: P2,
    rivals,
    get mine() { return mine; },
    get gate() { return gate; },
    get gateFrom() { return gFrom; },
    get gateTo() { return gTo; },
    get clock() { return clock; },
    get marked() { return marked; },
    get muscle() { return muscle; },
    get block() { return block; },
    /** Cars delivered to the lift in the running B2 (the stages behind it). */
    get delivered() { const r = story.run; return mine === 'B2' && r ? r.stage >> 1 : 0; },
    /** The rivals' share of their pace now (1 at the first race). */
    get pace() { const r = story.run; return r ? rivalPace(r.misses, r.ease) : 1; },
    fixedUpdate() {
      if (!on) return;
      if (mine && story.active !== mine) endMine(false); // a load or a reset dropped the run
    },
    render(alpha) {
      if (!props) return;
      for (let k = 0; k < RIVALS; k++) {
        const r = rivals[k];
        if (r.on && r.car && mine) props.show(k, r.car, alpha, game.time || 0, r.color);
        else props.hide(k);
      }
    },
    dispose() {
      endMine(false);
      if (props) props.dispose();
    },
  };
  game.storyPinks = sys;
  return sys;
}
