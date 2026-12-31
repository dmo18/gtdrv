// South Beach jobs (docs/DESIGN_SB.md "D5"): start markers, the run of a
// job, its HUD panel, pay and best times. Rules are in src/core/jobs.js,
// places in src/world/sbjobs.js. Markers are the activity markers
// (src/render/markers.js: no new material kinds). The panel is DOM and only
// built when a document exists; markers only when game.scene exists, so
// the logic runs in node tests. What a job shows besides its rings (the
// delivery's package, the taxi fare, the race rival's car) is state here
// and three meshes in src/render/jobprops.js, also only with a scene.
import { buildJobs } from '../world/sbjobs.js';
import { createMarkers } from '../render/markers.js';
import { createJobProps } from '../render/jobprops.js';
import { createVehicle } from '../entities/vehicle.js';
import { storyHolds } from '../core/storyhost.js';
import { createWalker } from '../entities/onfoot.js';
import { resetHeat } from './police.js';
import {
  JOB_WORDS, START_RADIUS, HIT_SPEED, bestKey, startBlock, createJobRun, stepJobRun, addShot, objectiveText,
  recordJob, landmarkInView, photoMiss, rivalLine, rivalAt, RIVAL_SPEC,
  createRival, resetRival, rivalStep, rivalPose, rivalSpotFree, RIVAL_GRID_SIDE, RIVAL_GRID_SHIFT, RIVAL_GRID_AHEAD,
} from '../core/jobs.js';

export const OFFER_SPEED = 2; // m/s: slower than this in a start zone shows the START card
import { bonusOffered, videoText } from '../ui/offers.js';
import { adLeft, watchPaused, LOADING } from './adctx.js';
import { AD_REWARDED, AD_OFF, AD_LIMIT, AD_CLAIMED } from '../core/rewarded.js';
const LEFT = { left: 0, waitS: 0 };
export const RESULT_TIME = 10; // seconds a result card stays up
export const HIT_GAP = 1; // seconds between two counted hits
export const FARE_WALK = 2.6; // m/s the fare walks to the car
export const FARE_REACH = 0.25; // m from its door spot where the fare is in
export const FARE_WAIT = 4; // seconds at most on the way to the car
export const PROPS_TIME = 10; // seconds the dropped package, the fare and the rival stay after a job
export const FARE_DOOR = 0.4; // m from the car's side to where the fare stands at its door
export const FARE_OUT = 1.9; // m right of the car's middle where the fare gets out
export const FARE_AWAY = 1.6; // m it then walks away from the car
export const FARE_STROLL = 1.3; // m/s on that walk
const CARRY = { fwd: 0.12, side: 0.36, y: 0.92 }; // the package on foot: under the right arm (seen from behind)
const ROOF = { back: 0.3, up: 0.06, height: 1.45, wide: 0.7 }; // the package in a car: on a roof rack (m behind the middle, over the roof; the rack's width as a share of the car's)
const SEAT = { x: -0.25, side: 0.19, down: 0.3, over: 0.06, lap: 0.5 }; // the fare seated: m ahead of the car's middle, share of its width, m under the roof; over: m its head is over the driver's eye point (clear of the headrest from behind); lap: m under the eye where a package lies on a seat
const OPEN_CARS = new Set(['convertible']); // no roof to put a rack on
const MAP_TYPE = { race: 'street' }; // the map and marker icon: the flag for the race, the parcel for the rest
const MAP_COLOR = { street: '#FF8A2B', delivery: '#8bd66f' };

function clock(t) {
  const s = Math.max(0, t);
  const m = Math.floor(s / 60), rest = s - m * 60, whole = Math.floor(rest);
  return m + ':' + (whole < 10 ? '0' : '') + whole + '.' + Math.floor((rest - whole) * 10);
}

export function createJobs(game, uiRoot = null) {
  const defs = buildJobs(game.city);
  const byId = {};
  for (const d of defs) byId[d.id] = d;
  const events = game.events;
  const toast = (text, s = 3) => { if (game.hud && game.hud.toast) game.hud.toast(text, s); };
  const iconOf = (d) => MAP_TYPE[d.type] || 'delivery';
  const colorSafe = () => !!(game.progress && game.progress.settings && game.progress.settings.colorSafe === true);
  const markers = game.scene && defs.length ? createMarkers(game.scene, { seaY: game.seaY ?? 0, maxStarts: defs.length, slots: 3, colorSafe }) : null;
  const props = game.scene && defs.length ? createJobProps(game.scene) : null;
  const ui = typeof document !== 'undefined' && defs.length
    ? createPanel(uiRoot, { onStart: () => acceptOffer(), onQuit: () => abort(), onRetry: () => retry(), onClose: () => dismissResult(), bonus: () => doubleOffer(), onDouble: () => doubleIt() })
    : null;

  // The list the Jobs panel shows: the shape of an activity course.
  const list = defs.map((d) => ({ id: d.id, name: d.name, type: d.type, start: d.start, job: true, needs: d.needs, blurb: d.blurb }));
  const startMarks = defs.map((d) => ({ x: d.start.x, z: d.start.z, type: iconOf(d), color: MAP_COLOR[iconOf(d)], label: d.name }));
  const startShape = defs.map((d) => ({ type: iconOf(d), start: { x: d.start.x, z: d.start.z, y: 0 } }));

  function showIdle() {
    if (game.map) for (const m of startMarks) game.map.addMarker(m);
    if (markers) defs.forEach((d, i) => markers.showStart(i, startShape[i], d.startR || START_RADIUS));
  }
  function hideIdle() {
    if (game.map && game.map.removeMarker) for (const m of startMarks) game.map.removeMarker(m);
    if (markers) markers.hideStarts();
  }
  showIdle();

  let run = null, def = null;
  let jobCar = null; // valet: the guest's car
  let boarded = false;
  let offered = -1, blocked = -1;
  let result = null, resultTimer = 0;
  // "Double it" on the result card (D 2026-12-30: videos at the moment of need). The points a
  // video would add to the job just paid, or 0 when there is nothing to offer (no provider,
  // the testing profile, wanted, the day's limit, already doubled).
  function doubleOffer() {
    const b = game.bonus;
    if (!b || !result || !result.ok || !bonusOffered(game) || (game.player && game.player.wanted > 0)) return 0;
    return adLeft(game, 'double-reward', LEFT).left > 0 ? b.points : 0;
  }
  // The card stays up while the video plays; the game stands still under it.
  function doubleIt() {
    const b = game.bonus;
    if (!b || !doubleOffer()) return Promise.resolve(AD_OFF);
    resultTimer = 1e9;
    return watchPaused(game, () => game.wallet.doubleReward(b.claim, b.points)).then((r) => {
      resultTimer = RESULT_TIME;
      if (r === AD_REWARDED && result) result.doubled = b.points;
      return r;
    });
  }
  const CAR_SHIFT = [0, 6, -6, 12, -12]; // m along the guest car's line tried for a free place
  let hitGap = 0, busted = false, down = false, pulledOver = false;
  let heatBefore = -1; // the wanted level a heat job found when it forced its own (-1: none forced)
  let markersDirty = false, shownKey = 0;
  // ---- what the job shows: the package, the fare, the rival ----
  const parcel = { state: '', x: 0, z: 0, y: 0, heading: 0 }; // '', 'carried', 'dropped'
  const fare = { state: '', t: 0, walker: null, seat: 1, tx: 0, tz: 0 }; // '', 'wait', 'walk', 'in', 'out'; seat: the door it used (1 right, -1 left)
  const rival = { state: '', t: 0, d: 0, side: 0, line: null, time: 0, car: null, def: null, finished: false, sim: createRival(), grid: '' }; // '', 'grid', 'run', 'done'; grid: 'beside', 'lane' (next lane, ahead or behind), 'ahead' (own lane)
  const RP = { x: 0, z: 0, heading: 0 };
  let propsTimer = 0;
  const playerCar = () => { const p = game.player; return p && p.vehicle && p.mode !== 'foot' ? p.vehicle : null; };
  const solidAt = (x, z, r) => { const c = game.collision; return !!(c && c.resolveCircle && c.resolveCircle(x, z, r).hit); };
  // May a car drive at a place: roadway and no wall, post or lot car.
  const rivalFree = (x, z) => (!game.city.onRoad || game.city.onRoad(x, z)) && !solidAt(x, z, 1);
  function clearProps() {
    parcel.state = fare.state = rival.state = '';
    propsTimer = 0;
  }
  function placeFare(x, z, heading) {
    const w = fare.walker || (fare.walker = createWalker(x, z, heading));
    w.x = w.px = x; w.z = w.pz = z; w.heading = w.pheading = heading;
    w.vx = w.vz = w.speed = 0; w.moving = false;
    w.y = game.player && game.player.vehicle ? game.player.vehicle.y || 0 : 0;
  }
  // One step of the fare on foot toward (tx, tz) at `speed`; true when there (within `reach`).
  function walkFare(tx, tz, speed, reach, dt) {
    const w = fare.walker, dx = tx - w.x, dz = tz - w.z, d = Math.hypot(dx, dz);
    w.px = w.x; w.pz = w.z; w.pheading = w.heading;
    if (d <= reach) { w.speed = 0; w.moving = false; return true; }
    const step = Math.min(d, speed * dt);
    w.x += (dx / d) * step; w.z += (dz / d) * step;
    w.heading = Math.atan2(dz, dx);
    w.speed = speed; w.moving = true;
    w.stride += step * (Math.PI * 2 / 1.5);
    return false;
  }
  function placeRival() {
    const v = rival.car;
    rivalPose(rival.line, rival.sim, RP);
    v.px = v.x; v.pz = v.z; v.pheading = v.heading;
    v.x = RP.x; v.z = RP.z; v.heading = RP.heading;
    rival.d = rival.sim.d - rival.sim.d0; // meters raced
    rival.side = rival.sim.side;
  }
  // Is a grid place `side` m right of the line, `d` m down it, free: roadway, no wall, no car's body?
  function gridFree(d, side) {
    if (d < 0 || !rivalSpotFree(game.vehicles, rival.car, rival.line, d, side)) return false;
    rivalAt(rival.line, d, RP);
    return rivalFree(RP.x - Math.sin(RP.heading) * side, RP.z + Math.cos(RP.heading) * side);
  }
  // The rival's grid place: in the next lane beside the player's car (the side nearer the lane's
  // middle first), else a little ahead or behind in that lane; in front of the player in its own
  // lane only when the street has no free place beside (one lane and a full row of parked cars).
  function gridRival() {
    rivalAt(rival.line, 0, RP);
    const v = playerCar(), px = v ? v.x : game.player.x, pz = v ? v.z : game.player.z;
    const fx = Math.cos(RP.heading), fz = Math.sin(RP.heading), dx = px - RP.x, dz = pz - RP.z;
    const along = Math.max(0, Math.min(rival.line.total, dx * fx + dz * fz)), lat = Math.max(-2, Math.min(2, -dx * fz + dz * fx));
    const a = lat - RIVAL_GRID_SIDE, b = lat + RIVAL_GRID_SIDE;
    const first = Math.abs(a) <= Math.abs(b) ? a : b, second = first === a ? b : a;
    for (let i = 0; i < RIVAL_GRID_SHIFT.length; i++) {
      const d = along + RIVAL_GRID_SHIFT[i];
      const side = gridFree(d, first) ? first : gridFree(d, second) ? second : NaN;
      if (side === side) { rival.grid = i ? 'lane' : 'beside'; return resetRival(rival.sim, d, side); }
    }
    rival.grid = 'ahead';
    return resetRival(rival.sim, along + RIVAL_GRID_AHEAD, 0);
  }
  function beginProps() {
    clearProps();
    if (def.type === 'delivery') parcel.state = 'carried';
    if (def.fare) {
      let x = def.fare.x, z = def.fare.z;
      // Out of a parked car or a lamp post that stands on the spot.
      const hit = game.collision && game.collision.resolveCircle ? game.collision.resolveCircle(x, z, 0.5) : null;
      if (hit && hit.hit) { x = hit.x; z = hit.z; }
      placeFare(x, z, def.fare.heading);
      fare.state = 'wait';
    }
    if (def.rival && def.rival.length > 1) {
      if (rival.def !== def) { rival.line = rivalLine(def.rival); rival.def = def; }
      if (!rival.car) rival.car = createVehicle(RIVAL_SPEC, def.rival[0].x, def.rival[0].z, 0, null);
      rival.time = def.rivalTime;
      rival.t = 0;
      rival.finished = false;
      gridRival();
      placeRival();
      placeRival(); // twice: no slide from where it stood last
      rival.car.speed = 0;
      rival.state = 'grid';
    }
  }
  function stepProps(dt) {
    if (propsTimer > 0 && !run) {
      propsTimer -= dt;
      if (propsTimer <= 0) clearProps();
    }
    if (fare.state === 'walk') {
      // To the car's door on the fare's side; in once it stands there (or the car is gone, or it took too long).
      const w = fare.walker, v = game.player.vehicle;
      fare.t += dt;
      if (!v || fare.t > FARE_WAIT) fare.state = 'in';
      else {
        const s = Math.sin(v.heading), c = Math.cos(v.heading);
        const side = -(w.x - v.x) * s + (w.z - v.z) * c >= 0 ? 1 : -1;
        const out = ((v.spec && v.spec.width) || 1.9) / 2 + FARE_DOOR;
        fare.seat = side;
        if (walkFare(v.x - s * side * out, v.z + c * side * out, FARE_WALK, FARE_REACH, dt)) fare.state = 'in';
      }
    } else if (fare.state === 'out') walkFare(fare.tx, fare.tz, FARE_STROLL, 0.05, dt);
    if (rival.state === 'run' || rival.state === 'grid') {
      const v = rival.car, sim = rival.sim;
      if (rival.state === 'run') rivalStep(sim, rival.line, rival.time, dt, game.vehicles, v, playerCar(), rivalFree);
      v.speed = sim.speed;
      v.wheelSpin = (v.wheelSpin + v.speed * dt / (v.spec.wheelRadius || 0.33)) % (Math.PI * 2);
      placeRival();
      rival.t = sim.t;
      const mine = game.player.vehicle;
      v.py = v.y = mine ? mine.y || 0 : v.y || 0;
      if (rival.state === 'run' && sim.d >= rival.line.total) {
        rival.state = 'done';
        v.speed = 0;
        if (run) {
          rival.finished = true;
          toast('The rival finished first', 2.5);
        }
      }
    }
  }
  // After a job that went well: the package on the ground, the fare out of the car and on to the curb.
  function endProps(ok) {
    if (!ok) { clearProps(); return; }
    const p = game.player, v = p.vehicle && p.mode !== 'foot' ? p.vehicle : null;
    const h = v ? v.heading : p.walker ? p.walker.heading : p.heading || 0;
    if (parcel.state === 'carried') {
      // Set down beside the car's right door, or a step in front of the walker.
      parcel.state = 'dropped';
      parcel.x = v ? v.x - Math.sin(h) * 1.6 : p.x + Math.cos(h) * 0.8;
      parcel.z = v ? v.z + Math.cos(h) * 1.6 : p.z + Math.sin(h) * 0.8;
      parcel.y = v ? v.y || 0 : (p.walker && p.walker.y) || 0;
      parcel.heading = h;
    }
    if (fare.state === 'in' || fare.state === 'walk') {
      // Out of the right door, then a few steps away from the car (not into a wall or a parked car).
      const sx = -Math.sin(h), sz = Math.cos(h);
      placeFare(p.x + sx * FARE_OUT, p.z + sz * FARE_OUT, h + Math.PI / 2);
      fare.tx = p.x + sx * (FARE_OUT + FARE_AWAY); fare.tz = p.z + sz * (FARE_OUT + FARE_AWAY);
      if (solidAt(fare.tx, fare.tz, 0.4)) { fare.tx = fare.walker.x; fare.tz = fare.walker.z; }
      fare.state = 'out';
    } else fare.state = '';
    propsTimer = PROPS_TIME;
  }
  function renderProps(alpha) {
    const p = game.player;
    const v = p.vehicle && p.mode !== 'foot' ? p.vehicle : null;
    if (parcel.state === 'carried') {
      const w = v || p.walker;
      if (w) {
        const x = w.px + (w.x - w.px) * alpha, z = w.pz + (w.z - w.pz) * alpha, h = w.heading, c = Math.cos(h), s = Math.sin(h);
        // In a car: on a roof rack, where it is seen from outside; in an open car on the passenger seat.
        const sp = v ? v.spec : null;
        if (v && sp && OPEN_CARS.has(sp.id) && sp.eye) props.showParcel(x + c * (sp.eye.x + 0.05) + s * sp.eye.z, (v.y || 0) + sp.eye.y - SEAT.lap, z + s * (sp.eye.x + 0.05) - c * sp.eye.z, h);
        else if (v) props.showParcel(x - c * ROOF.back, (v.y || 0) + ((v.spec && v.spec.height) || ROOF.height) + ROOF.up, z - s * ROOF.back, h, ((v.spec && v.spec.width) || 1.9) * ROOF.wide);
        else props.showParcel(x + c * CARRY.fwd - s * CARRY.side, (w.y || 0) + CARRY.y, z + s * CARRY.fwd + c * CARRY.side, h);
      }
    } else if (parcel.state === 'dropped') props.showParcel(parcel.x, parcel.y, parcel.z, parcel.heading);
    else props.hideParcel();
    if (fare.state === 'wait' || fare.state === 'walk' || fare.state === 'out') props.showFare(fare.walker, alpha);
    else props.hideFare();
    if (fare.state === 'in' && v) {
      // Seated: the front passenger seat (the driver's eye point mirrored to the right).
      const sp = v.spec || null, eye = sp && sp.eye ? sp.eye : null;
      const x = v.px + (v.x - v.px) * alpha, z = v.pz + (v.z - v.pz) * alpha, h = v.heading, c = Math.cos(h), s = Math.sin(h);
      const fwd = eye ? eye.x : SEAT.x;
      const side = eye ? Math.abs(eye.z) : ((sp && sp.width) || 1.9) * SEAT.side;
      const y = (v.y || 0) + (eye ? eye.y + SEAT.over : ((sp && sp.height) || ROOF.height) - SEAT.down);
      props.showSeated(x + c * fwd - s * side, y, z + s * fwd + c * side, h);
    } else props.hideSeated();
    if (rival.state) props.showRival(rival.car, alpha, game.time || 0);
    else props.hideRival();
  }

  const facts = { x: 0, z: 0, speed: 0, heading: 0, mode: 'foot', inJobCar: false, carGone: false, heat: 0, busted: false, down: false };
  const cam = { x: 0, z: 0, fx: 1, fz: 0, half: 0.6 };
  const cp = { x: 0, z: 0, y: 0, r: 8, kind: 'ground' }, cp2 = { x: 0, z: 0, y: 0, r: 8, kind: 'ground' }, cp3 = { x: 0, z: 0, y: 0, r: 8, kind: 'ground' };

  const policeOff = () => !game.police || !game.police.heat || !!(game.progress && game.progress.settings && game.progress.settings.police === false);
  const heatLevel = () => (game.police && game.police.heat ? game.police.heat.level : 0);
  const mode = () => {
    const p = game.player;
    return p.vehicle && p.mode !== 'foot' ? p.vehicle.kind : 'foot';
  };
  function readFacts() {
    const p = game.player, v = p.vehicle && p.mode !== 'foot' ? p.vehicle : null;
    facts.x = p.x; facts.z = p.z;
    facts.mode = v ? v.kind : 'foot';
    facts.speed = v ? (Math.hypot(v.vx || 0, v.vz || 0) || Math.abs(v.speed || 0)) : 0;
    facts.heading = v ? v.heading : 0;
    facts.inJobCar = !!jobCar && v === jobCar;
    facts.carGone = !!jobCar && (!!jobCar.removed || !!jobCar.wrecked);
    facts.heat = heatLevel();
    facts.busted = busted;
    busted = false;
    facts.down = down;
    down = false;
    return facts;
  }
  const inStart = (d, p) => {
    const r = d.startR || START_RADIUS;
    const dx = p.x - d.start.x, dz = p.z - d.start.z;
    return dx * dx + dz * dz <= r * r;
  };
  const busyWith = () => {
    if (run) return def.name;
    if (storyHolds(game)) return 'the mission';
    if (game.sidejobs && game.sidejobs.active) return 'the odd job';
    // (A street event does not hold a job back: it starts by itself at a gate driven through, the job was asked for.)
    const a = game.activities && game.activities.active;
    return a ? (a.course && a.course.name) || 'the race' : '';
  };

  // The place the current stage points at (null: none), for the ring, the map and the waypoint.
  function targetOf() {
    if (!run) return null;
    if (run.phase === 'travel' || run.phase === 'countdown') return run.phase === 'travel' ? def.start : def.stages[0];
    const st = def.stages[run.stage];
    if (!st) return null;
    if (st.kind === 'photo') {
      let best = null, bd = Infinity;
      for (const m of def.marks) {
        if (run.shots.includes(m.id)) continue;
        const d = Math.hypot(m.view.x - game.player.x, m.view.z - game.player.z);
        if (d < bd) { bd = d; best = m.view; }
      }
      return best;
    }
    if (st.kind === 'board' && jobCar) return jobCar;
    return st;
  }
  function setWaypoint() {
    const t = targetOf();
    if (!game.map || !game.map.setWaypoint) return;
    if (t) game.map.setWaypoint({ x: t.x, z: t.z, label: def.name });
  }
  function clearWaypoint() {
    if (game.map && game.map.clearWaypoint) game.map.clearWaypoint();
  }

  // A free place for the guest's car: its spot, or a little along its own
  // line when a car already stands there. False: no room at all.
  function guestSpot(c, out) {
    const hx = Math.cos(c.heading), hz = Math.sin(c.heading);
    const vs = game.vehicles || [];
    for (let k = 0; k < CAR_SHIFT.length; k++) {
      const x = c.x + hx * CAR_SHIFT[k], z = c.z + hz * CAR_SHIFT[k];
      let free = true;
      for (let i = 0; i < vs.length && free; i++) if (!vs[i].removed && Math.hypot(vs[i].x - x, vs[i].z - z) < 4.5) free = false;
      if (free && k > 0 && game.collision && game.collision.resolveCircle && game.collision.resolveCircle(x, z, 1.1).hit) free = false;
      if (free) { out.x = x; out.z = z; return true; }
    }
    return false;
  }

  // What the job needs in the world when its clock starts. False: it could
  // not be set up and the run has ended (failed, with the RETRY card).
  function begin() {
    hitGap = 0;
    if (def.car) {
      // The first free bay (parked cars come and go).
      const park = def.stages.find((s) => s.kind === 'park');
      const free = def.bays.find((b) => !game.vehicles.some((v) => !v.removed && Math.hypot(v.x - b.x, v.z - b.z) < 3.5)) || def.bays[0];
      park.x = free.x; park.z = free.z; park.heading = free.heading;
      if (!guestSpot(def.car, cp)) {
        run.phase = 'failed';
        run.msg = 'No room outside, try again';
        failed();
        return false;
      }
      jobCar = createVehicle(def.car.spec, cp.x, cp.z, def.car.heading, game.rng);
      jobCar.home = { craft: jobCar }; // not swept away while the job runs
      game.addVehicle(jobCar);
      boarded = false;
    }
    if (def.heat && game.police && game.police.heat) {
      // As a street event's heat escape does it (systems/events.js): one step
      // below with a full point pending, so the police system raises it with
      // its own line and its cars turned to chase.
      const h = game.police.heat;
      heatBefore = h.level || 0;
      if (h.level < def.heat) {
        h.level = def.heat - 1; h.points = 1; h.calm = 0; h.grace = 0; h.unseen = 0; h.cooldown = 0;
      } else {
        resetHeat(h);
        h.level = def.heat;
      }
    }
    beginProps();
    toast(def.name + ': ' + objectiveText(def, run, facts), 3);
    return true;
  }

  function start(id) {
    const d = byId[id];
    const msg = startBlock(d, { mode: mode(), busy: busyWith(), policeOff: policeOff() });
    if (msg) {
      toast(msg, 3.5);
      return { ok: false, msg };
    }
    // The cold open never holds the sandbox: taking a job steps A1 aside (systems/storyslice.js).
    if (game.story && game.story.active && game.coldOpen && game.coldOpen.running) game.coldOpen.yieldTo();
    dismissResult();
    def = d;
    hideIdle();
    offered = -1;
    const away = !inStart(d, game.player);
    run = createJobRun(d, away);
    busted = down = false;
    heatBefore = -1;
    jobCar = null;
    clearProps();
    if (away) toast(d.name + ': go to the start', 3);
    else if (!begin()) return { ok: false, msg: result ? result.msg : '' };
    setWaypoint();
    markersDirty = true;
    events.emit('ui');
    return { ok: true, msg: '' };
  }

  function end(ok) {
    const id = def.id;
    if (def.heat && game.police && game.police.heat) {
      const h = game.police.heat;
      h.ceiling = 4;
      // A quit or failed heat job does not leave the stars it forced: back to
      // what the player had (never up; a bust already cleared them).
      if (!ok && heatBefore >= 0 && h.level > heatBefore) {
        resetHeat(h);
        h.level = heatBefore;
      }
    }
    heatBefore = -1;
    if (jobCar) {
      // A guest's car nobody sits in goes away after a failed job; a parked one stays where it was left.
      if (!ok && !jobCar.removed && game.player.vehicle !== jobCar && game.removeVehicle) game.removeVehicle(jobCar);
      else jobCar.home = null;
    }
    jobCar = null;
    endProps(ok);
    blocked = defs.indexOf(def);
    clearWaypoint();
    resultTimer = RESULT_TIME;
    run = null;
    markersDirty = true;
    showIdle();
    events.emit(ok ? 'jobDone' : 'jobFailed', id, result); // first: the listeners set what the card may offer (game.bonus)
    if (ui) ui.showResult(result);
    events.emit('ui');
  }

  function finish() {
    const p = game.progress;
    const rec = p ? recordJob(p, def.id, run.time) : { newBest: false, best: run.time };
    const reason = def.name + (run.medal ? ': ' + run.medal : '');
    const before = game.wallet ? game.wallet.balance : 0;
    let paid = run.pay;
    if (game.wallet && game.wallet.pay) paid = game.wallet.pay(run.pay, reason, game.player.x, game.player.z);
    else if (game.score) paid = game.score.add(run.pay, reason, game.player.x, game.player.z, true);
    if (game.score && game.score.recordCourse) game.score.recordCourse(bestKey(def.id), run.pay);
    result = {
      id: def.id, name: def.name, ok: true, time: run.time, pay: run.pay, paid, hits: run.hits, medal: run.medal,
      best: rec.best, newBest: rec.newBest, balance: game.wallet ? game.wallet.balance : before + paid, msg: '',
      rival: def.rival ? (rival.finished ? 'lost' : 'won') : '',
    };
    events.emit('progress');
    end(true);
  }

  function failed() {
    result = { id: def.id, name: def.name, ok: false, time: run.elapsed, pay: 0, paid: 0, hits: run.hits, medal: null, best: 0, newBest: false, balance: game.wallet ? game.wallet.balance : 0, msg: run.msg };
    toast(def.name + ' failed: ' + run.msg, 3);
    events.emit('fail', 'job-' + def.id, run.msg);
    end(false);
  }

  function abort() {
    if (!run) return false;
    run.phase = 'failed';
    run.msg = 'Job abandoned';
    failed();
    return true;
  }
  function retry() {
    return result && !result.ok ? start(result.id).ok : false;
  }
  function acceptOffer() {
    return !run && offered >= 0 ? start(defs[offered].id).ok : false;
  }
  function dismissResult() {
    result = null;
    resultTimer = 0;
    if (ui) ui.hideResult();
  }

  // ---- hits and busts ----
  function hit(v, impact) {
    if (!run || run.phase !== 'run' || hitGap > 0 || !(impact > HIT_SPEED)) return;
    const mine = jobCar ? v === jobCar : v === game.player.vehicle;
    if (!mine) return;
    run.hits++;
    hitGap = HIT_GAP;
    if (def.maxHits >= 0) toast('Hit ' + run.hits + ' of ' + (def.maxHits + 1), 1.5);
  }
  if (events && defs.length) {
    events.on('vehicleImpact', (v, impact) => hit(v, impact));
    events.on('vehicleCrash', (a, b, impact) => { hit(a, impact); hit(b, impact); });
    events.on('busted', (kind) => { if (run) { busted = true; pulledOver = kind === 'warning'; } });
    // Going down ends the job at its next step (Hard mode; any phase).
    events.on('playerDown', () => { if (run) down = true; });
    // A progress reset ends it at once, with no result card left behind.
    events.on('progressReset', () => {
      if (!run) return;
      run.phase = 'failed';
      run.msg = 'Progress reset';
      failed();
      dismissResult();
    });
  }

  // ---- photos (photo mode calls these) ----
  function readCam(zoom) {
    const c = game.camera;
    if (!c || !c.matrixWorld) return false;
    const e = c.matrixWorld.elements;
    const fx = -e[8], fz = -e[10], len = Math.hypot(fx, fz);
    if (!(len > 1e-4)) return false;
    cam.x = e[12]; cam.z = e[14]; cam.fx = fx / len; cam.fz = fz / len;
    const half = Math.atan(Math.tan(((c.fov || 60) * Math.PI) / 360) * (c.aspect || 1.6));
    cam.half = Math.atan(Math.tan(half) / Math.max(1, zoom || 1));
    return true;
  }
  const blockedAt = (x, z) => !!(game.city && game.city.inBuilding && game.city.inBuilding(x, z));
  const photoStage = () => (run && run.phase === 'run' && def.stages[run.stage].kind === 'photo' ? def.stages[run.stage] : null);
  /** The wanted landmark in the camera's view now, or null. */
  function inView(zoom = 1) {
    if (!photoStage() || !readCam(zoom)) return null;
    return landmarkInView(cam, def.marks, blockedAt);
  }
  /** One line for the camera's finder while a photo hunt runs ('' otherwise). */
  function viewHint(zoom = 1) {
    if (!photoStage()) return '';
    const m = inView(zoom);
    if (m) return run.shots.includes(m.id) ? m.name + ': already taken' : 'In view: ' + m.name + '. Press SNAP';
    if (!readCam(zoom)) return '';
    let why = '';
    for (const k of def.marks) {
      if (run.shots.includes(k.id)) continue;
      const miss = photoMiss(cam, k, blockedAt);
      if (miss === 'side') why = 'Turn toward ' + k.name;
      else if (miss === 'hidden' && !why) why = k.name + ' is hidden: step into the open';
    }
    return why || 'No wanted hotel in view. Go to a ring and face the front';
  }
  /** A photo was taken. Returns a line for photo mode ('' when no hunt runs). */
  function onPhoto(zoom = 1) {
    if (!photoStage()) return '';
    const m = inView(zoom);
    if (!m) return 'Photo saved, but no wanted hotel is in it';
    if (!addShot(run, def, m.id)) return m.name + ' was already taken';
    markersDirty = true;
    setWaypoint();
    toast('Photo: ' + m.name + '  ' + run.shots.length + '/' + def.marks.length, 2.5);
    return m.name + ': ' + run.shots.length + ' of ' + def.marks.length;
  }

  // ---- steps ----
  function stepIdle() {
    const p = game.player;
    if (blocked >= 0 && !inStart(defs[blocked], p)) blocked = -1;
    let here = -1;
    for (let i = 0; i < defs.length; i++) if (inStart(defs[i], p)) { here = i; break; }
    const v = p.vehicle && p.mode !== 'foot' ? p.vehicle : null;
    const speed = v ? Math.abs(v.speed || 0) : 0;
    const act = game.activities;
    const held = storyHolds(game); // a story mission holds the jobs shut; the cold open offers them (START steps it aside)
    if (here < 0 || here === blocked || speed > OFFER_SPEED * 3 || (act && (act.active || act.offer)) || held) offered = -1;
    else if (speed < OFFER_SPEED) offered = here;
  }

  function fixedUpdate(dt) {
    if (!defs.length) return;
    stepProps(dt);
    if (resultTimer > 0) {
      resultTimer -= dt;
      if (resultTimer <= 0 && ui) ui.hideResult();
    }
    if (!run) { stepIdle(); return; }
    if (hitGap > 0) hitGap -= dt;
    if (def.heat && run.phase === 'run' && game.police && game.police.heat) game.police.heat.ceiling = def.heat; // also held by systems/events.js
    const f = readFacts();
    const was = run.stage;
    const what = stepJobRun(run, def, dt, f);
    if (!what) return;
    if (what === 'arrived' && !begin()) return;
    if (what === 'go' && rival.state === 'grid') rival.state = 'run';
    if (what === 'done') { finish(); return; }
    if (what === 'fail') {
      if (run.msg === 'Busted' && pulledOver) run.msg = 'Pulled over'; // the police line said "Off with a warning"
      failed();
      return;
    }
    if (what === 'stage' && run.stage !== was) {
      const prev = def.stages[was];
      if (prev.kind === 'board') boarded = true;
      if (fare.state === 'wait') { fare.state = 'walk'; fare.t = 0; }
      if (prev.stop) toast(was === 0 && def.id === 'taxi' ? 'Fare aboard' : 'Stop made', 2);
      events.emit('checkpoint', 'job-' + def.id, run.stage, def.stages.length);
    }
    setWaypoint();
    markersDirty = true;
  }

  function syncMarkers() {
    markersDirty = false;
    markers.hideCheckpoints();
    if (!run) return;
    if (run.phase === 'travel') {
      // On the way to the start: a ring shows where (the start markers are hidden during a run).
      cp.x = def.start.x; cp.z = def.start.z; cp.r = def.startR || START_RADIUS;
      markers.showCheckpoint(0, cp, 'next');
      return;
    }
    const st = def.stages[run.stage];
    if (!st) return;
    if (st.kind === 'photo') {
      const slots = [cp, cp2, cp3];
      let k = 0;
      for (const m of def.marks) {
        if (run.shots.includes(m.id) || k >= slots.length) continue;
        slots[k].x = m.view.x; slots[k].z = m.view.z; slots[k].r = 4;
        markers.showCheckpoint(k, slots[k], 'next');
        k++;
      }
      return;
    }
    const t = st.kind === 'board' && jobCar ? jobCar : st;
    cp.x = t.x; cp.z = t.z; cp.r = st.r || 6;
    const last = run.stage === def.stages.length - 1;
    markers.showCheckpoint(0, cp, last ? 'finish' : 'next');
    const nx = def.stages[run.stage + 1];
    if (nx && nx.x !== undefined && nx.kind !== 'photo') {
      cp2.x = nx.x; cp2.z = nx.z; cp2.r = nx.r || 6;
      markers.showCheckpoint(1, cp2, run.stage + 1 === def.stages.length - 1 ? 'finish' : 'after');
    }
  }

  const PHASE_KEY = { travel: 100, countdown: 200, run: 300 };
  let goal = '', goalAge = 0;
  function render(alpha = 1) {
    if (!defs.length) return;
    if (props) renderProps(alpha);
    if (markers) {
      const key = run ? PHASE_KEY[run.phase] + run.stage : 0;
      if (key !== shownKey) { shownKey = key; markersDirty = true; goalAge = 0; }
      if (markersDirty) syncMarkers();
      markers.update(game.time || 0, game.camera ? game.camera.position : null);
    }
    if (!ui) return;
    // The objective line is text: rebuilt a few times a second, not every frame.
    if (run && --goalAge <= 0) { goal = objectiveText(def, run, facts); goalAge = 12; }
    ui.update(run, def, goal, offered >= 0 && !run ? defs[offered] : null, heatLevel(), game.progress);
  }

  return {
    name: 'jobs',
    defs,
    list,
    fixedUpdate,
    render,
    start,
    abort,
    retry,
    acceptOffer,
    dismissResult,
    doubleOffer,
    doubleIt,
    inView,
    viewHint,
    onPhoto,
    /** Best time of a job in seconds, or 0. */
    best: (id) => (game.progress && game.progress.bestTimes[bestKey(id)]) || 0,
    /** While a getaway runs the stars stay at the job's own level (systems/events.js reads this); 0 otherwise. */
    get heatCeiling() { return run && run.phase === 'run' && def.heat ? def.heat : 0; },
    get offer() { return offered >= 0 && !run ? defs[offered].id : null; },
    get car() { return jobCar; },
    /** What the job shows now (shared objects: read, do not keep): the package, the fare, the rival. */
    get parcel() { return parcel; },
    get fare() { return fare; },
    get rival() { return rival; },
    props,
    get active() {
      if (!run) return null;
      const t = targetOf();
      return {
        id: def.id, name: def.name, phase: run.phase, stage: run.stage, stages: def.stages.length, elapsed: run.elapsed, left: def.limit - run.elapsed,
        hits: run.hits, shots: run.shots.length, boarded, objective: objectiveText(def, run, facts), x: t ? t.x : 0, z: t ? t.z : 0, course: def,
      };
    },
    get lastResult() { return result; },
  };
}

// ---------------------------------------------------------------------------
// DOM panel (only built when a document exists)
// ---------------------------------------------------------------------------

const CSS = `
.rw-job-top, .rw-job-card, .rw-job-offer {
  --rw-st: env(safe-area-inset-top, 0px);
  --rw-job-y: calc(var(--rw-st) + 120px); /* just below the HUD toast stack, where the race panel sits */
  font-family: "Outfit", system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  color: #f6efe6; box-sizing: border-box; -webkit-user-select: none; user-select: none;
}
.rw-job-off { display: none !important; }
.rw-job-top { position: absolute; left: 50%; top: var(--rw-job-y); transform: translateX(-50%); display: flex; align-items: flex-start; gap: 8px; z-index: 22; pointer-events: none; }
.rw-job-panel { width: 250px; padding: 5px 10px 6px; border-radius: 14px; text-align: center;
  background: rgba(24, 18, 15, 0.66); border: 1px solid rgba(246, 239, 230, 0.22); border-top: 3px solid #8bd66f; text-shadow: 0 1px 3px rgba(0, 0, 0, 0.7); }
.rw-job-name { font-size: 11px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: rgba(246, 239, 230, 0.75); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-job-time { font-size: 24px; font-weight: 800; line-height: 1.1; font-variant-numeric: tabular-nums; color: #e6ffd8; }
.rw-job-time.rw-job-late { color: #ff8a6a; }
.rw-job-goal { font-size: 13px; font-weight: 700; line-height: 1.2; }
.rw-job-sub { font-size: 11px; font-weight: 700; color: rgba(246, 239, 230, 0.8); font-variant-numeric: tabular-nums; min-height: 13px; }
.rw-job-quit, .rw-job-btn { pointer-events: auto; touch-action: manipulation; cursor: pointer; min-width: 48px; min-height: 48px; padding: 0 10px; border-radius: 12px;
  font: 700 12px/1 system-ui, sans-serif; letter-spacing: 0.04em; color: #f6efe6; background: rgba(24, 18, 15, 0.78); border: 1px solid rgba(246, 239, 230, 0.35); }
.rw-job-card { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); z-index: 30; pointer-events: auto; width: min(300px, 70vw); padding: 12px 16px 10px;
  border-radius: 18px; text-align: center; background: rgba(24, 18, 15, 0.9); border: 1px solid rgba(246, 239, 230, 0.25); border-top: 4px solid #8bd66f; box-shadow: 0 6px 30px rgba(0, 0, 0, 0.55); }
.rw-job-card.rw-job-bad { border-top-color: #ff8a6a; }
.rw-job-card h2 { margin: 0 0 2px; font-size: 15px; letter-spacing: 0.06em; text-transform: uppercase; }
.rw-job-big { font-size: 30px; font-weight: 900; font-variant-numeric: tabular-nums; color: #e6ffd8; }
.rw-job-line { font-size: 13px; color: rgba(246, 239, 230, 0.88); margin-top: 2px; }
.rw-job-btns { display: flex; justify-content: center; gap: 10px; margin-top: 8px; }
.rw-job-btn.rw-job-main { color: #1c2a14; background: #a5e58a; border: 2px solid #e6ffd8; font-weight: 900; font-size: 15px; min-width: 104px; }
.rw-job-offer { position: absolute; left: calc(max(env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px)) + 172px); top: var(--rw-job-y); z-index: 22; pointer-events: auto; display: flex; align-items: center; gap: 12px;
  width: min(380px, calc(100vw - 172px - 300px)); padding: 8px 10px 8px 14px; border-radius: 16px; background: rgba(24, 18, 15, 0.88);
  border: 1px solid rgba(246, 239, 230, 0.25); border-top: 4px solid #8bd66f; box-shadow: 0 6px 24px rgba(0, 0, 0, 0.5); }
.rw-job-info { flex: 1; min-width: 0; text-align: left; }
.rw-job-info h2 { margin: 0; font-size: 14px; letter-spacing: 0.05em; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-job-blurb { margin-top: 2px; font-size: 12px; line-height: 1.25; color: rgba(246, 239, 230, 0.85); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.rw-job-go { flex: none; min-width: 92px; min-height: 56px; padding: 0 14px; border-radius: 14px; cursor: pointer; touch-action: manipulation;
  font: 900 20px/1 system-ui, sans-serif; letter-spacing: 0.08em; color: #1c2a14; background: #a5e58a; border: 2px solid #e6ffd8; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4); }
@media (max-height: 380px) {
  .rw-job-top, .rw-job-offer { --rw-job-y: calc(var(--rw-st) + 116px); }
  .rw-job-panel { padding: 3px 8px 4px; }
  .rw-job-time { font-size: 21px; }
  .rw-job-card { padding: 9px 14px 8px; }
  .rw-job-big { font-size: 26px; }
  .rw-job-blurb { -webkit-line-clamp: 1; }
}
`;

function createPanel(uiRoot, handlers) {
  if (!document.getElementById('rw-job-styles')) {
    const st = document.createElement('style');
    st.id = 'rw-job-styles';
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  const root = uiRoot || document.body;
  const el = (tag, cls, parent, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    parent.appendChild(e);
    return e;
  };
  // Buttons must not start a camera drag or steer underneath them.
  const press = (btn, fn) => {
    btn.type = 'button';
    btn.addEventListener('pointerdown', (e) => e.stopPropagation());
    btn.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
  };
  const top = el('div', 'rw-job-top rw-job-off', root);
  const panel = el('div', 'rw-job-panel', top);
  const nameEl = el('div', 'rw-job-name', panel);
  const timeEl = el('div', 'rw-job-time', panel);
  const goalEl = el('div', 'rw-job-goal', panel);
  const subEl = el('div', 'rw-job-sub', panel);
  const quit = el('button', 'rw-job-quit', top, 'Quit');
  quit.setAttribute('aria-label', 'Quit the job');
  press(quit, handlers.onQuit);

  const card = el('div', 'rw-job-card rw-job-off', root);
  const offer = el('div', 'rw-job-offer rw-job-off', root);
  const info = el('div', 'rw-job-info', offer);
  const offerName = el('h2', '', info);
  const offerBlurb = el('div', 'rw-job-blurb', info);
  const offerBest = el('div', 'rw-job-sub', info);
  const go = el('button', 'rw-job-go', offer, 'START');
  press(go, handlers.onStart);

  const last = { on: false, name: '', time: '', goal: '', sub: '', late: false, offer: '' };
  const set = (key, node, text) => {
    if (last[key] === text) return;
    last[key] = text;
    node.textContent = text;
  };

  function update(run, def, goal, offerDef, heat, progress) {
    const oid = offerDef ? offerDef.id : '';
    if (oid !== last.offer) {
      last.offer = oid;
      offer.classList.toggle('rw-job-off', !offerDef);
      if (offerDef) {
        offerName.textContent = JOB_WORDS[offerDef.type] + ': ' + offerDef.name;
        offerBlurb.textContent = offerDef.blurb;
        const best = progress && progress.bestTimes[bestKey(offerDef.id)];
        offerBest.textContent = (best > 0 ? 'Best ' + clock(best) + ', ' : '') + 'limit ' + clock(offerDef.limit).slice(0, -2) + (offerDef.needs === 'car' ? ', needs a car' : ', car or on foot');
        go.setAttribute('aria-label', 'Start ' + offerDef.name);
      }
    }
    const on = !!run;
    if (on !== last.on) {
      last.on = on;
      top.classList.toggle('rw-job-off', !on);
    }
    if (!on) return;
    set('name', nameEl, JOB_WORDS[def.type] + ': ' + def.name);
    const left = def.limit - run.elapsed;
    set('time', timeEl, run.phase === 'travel' ? '-:--' : run.phase === 'countdown' ? String(Math.max(1, Math.ceil(run.count))) : clock(left));
    const late = run.phase === 'run' && left < 15;
    if (late !== last.late) {
      last.late = late;
      timeEl.classList.toggle('rw-job-late', late);
    }
    set('goal', goalEl, goal);
    let sub = '';
    if (def.heat && run.phase === 'run') sub = heat > 0 ? 'Police: ' + heat + (heat === 1 ? ' star' : ' stars') : 'Police lost';
    else if (def.maxHits >= 0 && run.phase === 'run') sub = 'Hits ' + run.hits + ' (fails at ' + (def.maxHits + 1) + ')';
    else if (def.medalTimes && run.phase !== 'travel') sub = 'Gold ' + clock(def.medalTimes.gold).slice(0, -2) + '  Stage ' + Math.min(def.stages.length, run.stage + 1) + '/' + def.stages.length;
    else if (run.phase === 'run' && run.hits > 0) sub = 'Hits ' + run.hits + ' (each costs pay)';
    set('sub', subEl, sub);
  }

  function showResult(r) {
    card.textContent = '';
    card.classList.toggle('rw-job-bad', !r.ok);
    el('h2', '', card, r.name);
    if (r.ok) {
      el('div', 'rw-job-big', card, '+' + r.pay.toLocaleString('en-US'));
      el('div', 'rw-job-line', card, 'Time ' + clock(r.time) + (r.medal ? ', ' + r.medal + ' medal' : '') + (r.hits ? ', hits ' + r.hits : ''));
      el('div', 'rw-job-line', card, r.newBest ? 'New best time!' : 'Best ' + clock(r.best));
      if (r.rival) el('div', 'rw-job-line', card, r.rival === 'won' ? 'You beat the rival' : 'The rival was first');
    } else {
      el('div', 'rw-job-big', card, 'Failed');
      el('div', 'rw-job-line', card, r.msg);
    }
    const row = el('div', 'rw-job-btns', card);
    const extra = r.ok && handlers.bonus ? handlers.bonus() : 0;
    if (extra > 0) {
      const big = card.querySelector ? card.querySelector('.rw-job-big') : null;
      const note = el('div', 'rw-job-line', card, '');
      note.dataset.role = 'job-double-msg';
      card.insertBefore(note, row);
      const dbl = el('button', 'rw-job-btn rw-job-main', row, 'DOUBLE IT  +' + extra.toLocaleString('en-US'));
      dbl.dataset.role = 'job-double';
      dbl.setAttribute('aria-label', 'Watch a video to add ' + extra.toLocaleString('en-US') + ' points');
      note.textContent = 'Optional: watch a video to double it.';
      press(dbl, () => {
        if (dbl.disabled) return;
        dbl.disabled = true;
        note.textContent = LOADING;
        handlers.onDouble().then((code) => {
          if (code === AD_REWARDED) {
            if (big) big.textContent = '+' + (r.pay + extra).toLocaleString('en-US');
            note.textContent = 'Doubled. Thanks for watching.';
            dbl.remove();
          } else {
            note.textContent = videoText(code, '');
            dbl.disabled = code === AD_LIMIT || code === AD_CLAIMED || code === AD_OFF;
          }
        });
      });
    }
    if (!r.ok) {
      const again = el('button', 'rw-job-btn rw-job-main', row, 'RETRY');
      again.setAttribute('aria-label', 'Retry ' + r.name);
      press(again, handlers.onRetry);
    }
    const close = el('button', 'rw-job-btn', row, r.ok ? 'OK' : 'CLOSE');
    press(close, handlers.onClose);
    card.classList.remove('rw-job-off');
  }
  function hideResult() {
    card.classList.add('rw-job-off');
  }
  return { update, showResult, hideResult };
}
