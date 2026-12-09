// South Beach jobs (docs/DESIGN_SB.md "D5"): six short jobs that pay
// points. This file holds the rules only: what a job is, how a run moves
// through its stages, when it fails, what it pays and what counts as a
// photo of a landmark. No three.js, no DOM: runs in node tests.
// Places come from src/world/sbjobs.js; drawing and the HUD from
// src/systems/jobs.js.
import { JOB_PAY } from './wallet.js';

export const JOB_IDS = ['valet', 'delivery', 'taxi', 'race', 'photo', 'getaway'];
export const JOB_WORDS = { valet: 'Valet', delivery: 'Delivery', taxi: 'Taxi fare', race: 'Street race', photo: 'Photo hunt', getaway: 'Getaway' };
export const MAX_JOB_TIME = 180; // every job ends inside 3 minutes
export const COUNTDOWN = 3; // the race only
export const START_RADIUS = 8;
export const TRAVEL_LIMIT = 180; // seconds of game time to reach the start of a job taken from the phone
export const STOP_SPEED = 1.2; // m/s: slower than this is "stopped" at a pickup or drop
export const PARK_SPEED = 0.6; // m/s: stopped in the bay
export const PARK_ANGLE = 0.6; // rad off the bay's line (either way round)
export const OUT_OF_CAR_TIME = 8; // seconds out of the car before a car job fails
export const HIT_PENALTY = 0.08; // share of the top pay lost per hit
export const HIT_SPEED = 4; // m/s of impact that counts as a hit
export const PHOTO_DIST = 45; // m from the lens to the landmark at most
export const PHOTO_FILL = 0.85; // share of the half view the landmark may sit off the middle
export const bestKey = (id) => 'job-' + id;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * Points for a finished job: the top pay at the par time or better, the
 * least at the time limit, less for each hit, never under the least.
 */
export function jobPay(def, time, hits = 0) {
  const span = Math.max(1, def.limit - def.par);
  const frac = clamp01((def.limit - time) / span);
  const raw = JOB_PAY.min + (JOB_PAY.max - JOB_PAY.min) * frac - Math.max(0, hits) * HIT_PENALTY * JOB_PAY.max;
  return Math.max(JOB_PAY.min, Math.min(JOB_PAY.max, Math.round(raw / 10) * 10));
}

/** Medal of a race time, or null (the race only: def.medalTimes). */
export function jobMedal(def, time) {
  const t = def.medalTimes;
  if (!t) return null;
  return time <= t.gold ? 'gold' : time <= t.silver ? 'silver' : time <= t.bronze ? 'bronze' : null;
}

/** Why a job cannot start now, or '' when it can. facts: { mode, busy, policeOff }. */
export function startBlock(def, facts) {
  if (!def) return 'No such job here';
  if (facts.busy) return 'Finish or quit ' + facts.busy + ' first';
  if (def.needs === 'car' && facts.mode !== 'car') return def.name + ' needs a car. Get in one and press START again';
  if (def.heat && facts.policeOff) return def.name + ' needs the police. Turn them on in Settings';
  return '';
}

/** A complete, well formed job definition? Returns '' or what is wrong. */
export function checkJob(def) {
  if (!def || !JOB_IDS.includes(def.id)) return 'unknown id';
  if (!def.name || !def.blurb) return 'no name or blurb';
  if (!def.start || !isNum(def.start.x) || !isNum(def.start.z)) return 'no start';
  if (!(def.limit > 0 && def.limit <= MAX_JOB_TIME)) return 'limit over ' + MAX_JOB_TIME + ' s';
  if (!(def.par > 0 && def.par < def.limit)) return 'par not under the limit';
  if (!Array.isArray(def.stages) || !def.stages.length) return 'no stages';
  for (const s of def.stages) {
    if (!s.text) return 'stage without text';
    if (s.kind === 'board') continue;
    if (s.kind === 'photo') { if (!Array.isArray(s.targets) || s.targets.length !== 3) return 'photo stage needs three targets'; continue; }
    if (!['goto', 'park', 'safe'].includes(s.kind)) return 'unknown stage ' + s.kind;
    if (!isNum(s.x) || !isNum(s.z) || !(s.r > 0)) return 'stage without a place';
  }
  return '';
}

/**
 * A run of one job. `away` true: the player is not at the start, so the
 * run begins with the trip there (no clock yet).
 */
export function createJobRun(def, away = false) {
  return {
    id: def.id, phase: away ? 'travel' : def.countdown ? 'countdown' : 'run',
    count: def.countdown ? COUNTDOWN : 0, stage: 0, steps: 0, elapsed: 0, hits: 0,
    out: 0, shots: [], msg: '', pay: 0, medal: null, travel: 0,
  };
}

const near = (f, p, r) => { const dx = f.x - p.x, dz = f.z - p.z; return dx * dx + dz * dz <= r * r; };

/** Heading `a` within `tol` of `b` or of its reverse. */
export function aligned(a, b, tol = PARK_ANGLE) {
  let d = (a - b) % Math.PI;
  if (d < 0) d += Math.PI;
  return d <= tol || Math.PI - d <= tol;
}

function fail(run, msg) {
  run.phase = 'failed';
  run.msg = msg;
  return 'fail';
}

/**
 * One fixed step. facts: { x, z, speed, heading, mode ('foot', 'car', ...),
 * inJobCar (valet: in the guest's car), carGone (the job's car is wrecked or
 * removed), heat (police level), busted (this step), down (the player
 * fell this step: ends the job in any phase) }.
 * Returns null, or what happened: 'arrived' (at the start), 'go' (countdown
 * over), 'stage' (next stage), 'done', 'fail'.
 */
export function stepJobRun(run, def, dt, f) {
  if (run.phase === 'done' || run.phase === 'failed') return null;
  if (f.down) return fail(run, 'Knocked out');
  if (run.phase === 'travel') {
    // The trip has its own clock (steps counted, no wall time): a job taken
    // far away and forgotten ends by itself and the start markers come back.
    const here = near(f, def.start, def.startR || START_RADIUS) && !(def.needs === 'car' && f.mode !== 'car');
    if (!here) return ++run.travel * dt >= TRAVEL_LIMIT ? fail(run, 'Too long getting to the start') : null;
    run.phase = def.countdown ? 'countdown' : 'run';
    return 'arrived';
  }
  if (f.busted) return fail(run, 'Busted');
  if (run.phase === 'countdown') {
    run.count -= dt;
    if (run.count > 0) return null;
    run.count = 0;
    run.phase = 'run';
    return 'go';
  }
  run.steps++;
  run.elapsed = run.steps * dt;
  if (f.carGone) return fail(run, 'The car is gone');
  if (def.maxHits >= 0 && run.hits > def.maxHits) return fail(run, def.hitFail || 'Too many hits');
  const stage = def.stages[run.stage];
  // Car jobs: out of the car for too long ends the job.
  const mustDrive = def.needs === 'car' || (def.car && run.stage > 0);
  const driving = def.car ? !!f.inJobCar : f.mode === 'car';
  if (mustDrive && !driving) {
    run.out += dt;
    if (run.out >= OUT_OF_CAR_TIME) return fail(run, def.car ? 'You left the guest\'s car' : 'You left the car');
  } else run.out = 0;
  let passed = false;
  if (stage.kind === 'goto') passed = near(f, stage, stage.r) && (!stage.stop || Math.abs(f.speed) < STOP_SPEED) && (!mustDrive || driving);
  else if (stage.kind === 'board') passed = !!f.inJobCar;
  else if (stage.kind === 'park') passed = !!f.inJobCar && near(f, stage, stage.r) && Math.abs(f.speed) < PARK_SPEED && aligned(f.heading, stage.heading);
  else if (stage.kind === 'photo') passed = stage.targets.every((t) => run.shots.includes(t));
  else if (stage.kind === 'safe') passed = !(f.heat > 0) && near(f, stage, stage.r);
  if (passed) {
    run.stage++;
    if (run.stage >= def.stages.length) {
      run.phase = 'done';
      run.time = Math.round(run.elapsed * 100) / 100;
      run.pay = jobPay(def, run.time, run.hits);
      run.medal = jobMedal(def, run.time);
      return 'done';
    }
    return 'stage';
  }
  if (run.elapsed >= def.limit) return fail(run, 'Out of time');
  return null;
}

/** A photo of landmark `id` was taken: true when it is a new one this job wanted. */
export function addShot(run, def, id) {
  if (run.phase !== 'run') return false;
  const stage = def.stages[run.stage];
  if (!stage || stage.kind !== 'photo' || !stage.targets.includes(id) || run.shots.includes(id)) return false;
  run.shots.push(id);
  return true;
}

/** The one line that says what to do now. */
export function objectiveText(def, run, f = null) {
  if (run.phase === 'travel') return 'Go to the start' + (def.needs === 'car' ? ' in a car' : '');
  if (run.phase === 'countdown') return 'Get ready';
  if (run.phase === 'done') return 'Done';
  if (run.phase === 'failed') return run.msg;
  const stage = def.stages[run.stage];
  if (stage.kind === 'photo') return stage.text + ' ' + run.shots.length + '/' + stage.targets.length;
  if (stage.kind === 'safe' && f && f.heat > 0) return stage.hot || stage.text;
  return stage.text;
}

/** Saves a finished run's time when it is the best. Returns { newBest, best }. */
export function recordJob(progress, id, time) {
  const key = bestKey(id);
  const old = progress.bestTimes[key];
  const newBest = !(old > 0) || time < old;
  if (newBest) progress.bestTimes[key] = time;
  return { newBest, best: progress.bestTimes[key] };
}

/**
 * Is a landmark in the photo? cam: { x, z, fx, fz (unit, the way the lens
 * points on the ground plane), half (half of the view across, radians,
 * after zoom) }. mark: { x, z, nx, nz } (the middle of its street face and
 * the way that face looks). `blocked(x, z)` true inside a building.
 * Returns '' when it is, or why not: 'far', 'behind', 'side', 'hidden'.
 */
export function photoMiss(cam, mark, blocked = null, maxDist = PHOTO_DIST) {
  const dx = mark.x - cam.x, dz = mark.z - cam.z;
  const d = Math.hypot(dx, dz);
  if (d > maxDist) return 'far';
  if (d < 0.5) return 'side';
  // The lens must be on the street side of the face.
  if (-(dx * mark.nx + dz * mark.nz) < 1) return 'behind';
  const cos = (dx * cam.fx + dz * cam.fz) / d;
  if (cos < Math.cos(Math.min(1.5, cam.half * PHOTO_FILL))) return 'side';
  if (blocked) {
    // Walk the sight line up to 2 m short of the face.
    const n = Math.max(1, Math.floor((d - 2) / 2));
    for (let i = 1; i <= n; i++) {
      const t = (i * 2) / d;
      if (blocked(cam.x + dx * t, cam.z + dz * t)) return 'hidden';
    }
  }
  return '';
}

/** The first of `marks` (each with an `id`) that is in the photo, or null. */
export function landmarkInView(cam, marks, blocked = null, maxDist = PHOTO_DIST) {
  let best = null, bd = Infinity;
  for (const m of marks) {
    if (photoMiss(cam, m, blocked, maxDist)) continue;
    const d = Math.hypot(m.x - cam.x, m.z - cam.z);
    if (d < bd) { bd = d; best = m; }
  }
  return best;
}

// ---- The race rival: a pace car on a fixed line (drawn by src/systems/jobs.js) ----
export const RIVAL_SPEC = 'muscle';
export const RIVAL_LAUNCH = 4; // seconds from standing to its pace
export const RIVAL_LOOK = 6; // meters ahead its nose points at (rounds the corners)

/** A line through `points` ({ x, z }) with its running length: { x, z, s, total, n }. */
export function rivalLine(points) {
  const n = points.length;
  const x = new Float64Array(n), z = new Float64Array(n), s = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = points[i].x; z[i] = points[i].z;
    s[i] = i ? s[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]) : 0;
  }
  return { x, z, s, n, total: n ? s[n - 1] : 0 };
}

/** Meters the rival has gone `t` seconds into a run it finishes in `time` seconds. */
export function rivalDist(line, t, time) {
  if (!(t > 0) || !(time > RIVAL_LAUNCH)) return 0;
  const v = line.total / (time - RIVAL_LAUNCH / 2);
  const d = t < RIVAL_LAUNCH ? (v * t * t) / (2 * RIVAL_LAUNCH) : v * (t - RIVAL_LAUNCH / 2);
  return d < line.total ? d : line.total;
}

function linePoint(line, d, out) {
  const n = line.n;
  if (n < 2) { out.x = n ? line.x[0] : 0; out.z = n ? line.z[0] : 0; return out; }
  let i = 1;
  while (i < n - 1 && line.s[i] < d) i++;
  const span = line.s[i] - line.s[i - 1] || 1;
  const k = (d - line.s[i - 1]) / span; // past the ends: along the first or last leg
  out.x = line.x[i - 1] + (line.x[i] - line.x[i - 1]) * k;
  out.z = line.z[i - 1] + (line.z[i] - line.z[i - 1]) * k;
  return out;
}
const AHEAD = { x: 0, z: 0 };
/** Where the rival is `d` meters down its line: out = { x, z, heading }. */
export function rivalAt(line, d, out) {
  const at = d < 0 ? 0 : d > line.total ? line.total : d;
  linePoint(line, at + RIVAL_LOOK, AHEAD);
  linePoint(line, at, out);
  out.heading = Math.atan2(AHEAD.z - out.z, AHEAD.x - out.x);
  return out;
}

// ---- The rival among other cars: beside the player on the grid, round slow cars, never inside the player's car ----
// The line and the pace above stay its plan. Each step it looks at the cars
// near its path: a car in its way that moves is followed, one that stands or
// crawls is passed on a free side, and the player's car is never overlapped
// (the rival holds back, moves over, or is shoved along). All in the frame
// of the line: `side` is meters to the right of it.
export const RIVAL_BODY = { len: 4.8, wid: 1.92 }; // RIVAL_SPEC's size (entities/vehicle.js)
export const RIVAL_GRID_SIDE = 3.2; // m beside the player on the grid
export const RIVAL_GRID_SHIFT = [0, 5.5, -5.5, 11, -11]; // m along the lane tried for a free place in the next lane
export const RIVAL_GRID_AHEAD = 8; // m in front of the player when neither side is free
export const RIVAL_SIDE_MAX = 3.6; // m off its line at most when passing
export const RIVAL_SIDE_RATE = 2.4; // m/s it moves across at most
export const RIVAL_SLOW = 4; // m/s: a car in its way slower than this is passed, a faster one followed
export const RIVAL_CATCH = 1.3; // times its pace at most when it is behind its plan
export const RIVAL_BRAKE = 6; // m/s2 it plans its stops with
const RIVAL_MARGIN = 0.35, RIVAL_NEAR = 45, CAR_LEN = 4.6, CAR_WID = 1.9;
const RV = { x: 0, z: 0, heading: 0 };

/** The rival's state: d meters down its line, side meters right of it, t seconds run, speed m/s. */
export function createRival() {
  return { d: 0, d0: 0, side: 0, want: 0, t: 0, speed: 0, yaw: 0, held: 0, passes: 0 };
}

/** Puts the rival at `d` meters down its line and `side` meters right of it, standing. */
export function resetRival(st, d = 0, side = 0) {
  st.d = st.d0 = d; st.side = st.want = side;
  st.t = 0; st.speed = 0; st.yaw = 0; st.held = 0; st.passes = 0;
  return st;
}

/** Where the rival is: out = { x, z, heading } (the line's point moved `side` to the right). */
export function rivalPose(line, st, out) {
  rivalAt(line, st.d, out);
  const h = out.heading;
  out.x -= Math.sin(h) * st.side;
  out.z += Math.cos(h) * st.side;
  out.heading = h + st.yaw;
  return out;
}

// Is the strip `side` m right of the line, from a0 to a1 m ahead of the pose (x, z, h), clear of cars?
function stripFree(cars, self, skip, x, z, h, side, a0, a1) {
  const fx = Math.cos(h), fz = Math.sin(h);
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i];
    if (c === self || c === skip || c.removed) continue;
    const dx = c.x - x, dz = c.z - z;
    if (dx * dx + dz * dz > RIVAL_NEAR * RIVAL_NEAR) continue;
    const sp = c.spec, half = (RIVAL_BODY.len + (sp && sp.length > 0 ? sp.length : CAR_LEN)) / 2;
    const along = dx * fx + dz * fz;
    if (along < a0 - half || along > a1 + half) continue;
    const lat = -dx * fz + dz * fx;
    if (Math.abs(lat - side) < (RIVAL_BODY.wid + (sp && sp.width > 0 ? sp.width : CAR_WID)) / 2 + RIVAL_MARGIN) return false;
  }
  return true;
}

/** Is the place `d` m down the line and `side` m right of it clear of every car's body (with a small margin)? */
export function rivalSpotFree(cars, self, line, d, side) {
  rivalAt(line, d, RV);
  return !cars || stripFree(cars, self, null, RV.x, RV.z, RV.heading, side, -0.5, 0.5);
}

/**
 * One fixed step of the rival. cars: the live vehicles (each { x, z,
 * heading, speed, spec? }); self: the rival's own vehicle in that list (or
 * null); player: the player's car (or null); free(x, z): may a car drive
 * there (roadway, no wall), or null for anywhere. Returns st.
 */
export function rivalStep(st, line, time, dt, cars, self, player, free) {
  const d0 = st.d;
  st.t += dt;
  const pace = time > RIVAL_LAUNCH ? line.total / (time - RIVAL_LAUNCH / 2) : 0;
  const plan = st.d0 + rivalDist(line, st.t, time) * (line.total > 0 ? 1 - st.d0 / line.total : 0);
  let step = plan - d0;
  const onPlan = step <= pace * RIVAL_CATCH * dt;
  if (!onPlan) step = pace * RIVAL_CATCH * dt;
  if (step < 0) step = 0;
  rivalAt(line, d0, RV);
  const x = RV.x, z = RV.z, h = RV.heading, fx = Math.cos(h), fz = Math.sin(h);
  // The nearest car in the way at the side it is on now.
  const look = 7 + st.speed * 1.2;
  let block = null, bAlong = 0, bLat = 0, bHalf = 0, bClear = 0;
  for (let i = 0; cars && i < cars.length; i++) {
    const c = cars[i];
    if (c === self || c.removed) continue;
    const dx = c.x - x, dz = c.z - z;
    if (dx * dx + dz * dz > RIVAL_NEAR * RIVAL_NEAR) continue;
    const along = dx * fx + dz * fz;
    const sp = c.spec, half = (RIVAL_BODY.len + (sp && sp.length > 0 ? sp.length : CAR_LEN)) / 2;
    if (along <= half * 0.5 || along > look + half) continue;
    const lat = -dx * fz + dz * fx, clear = (RIVAL_BODY.wid + (sp && sp.width > 0 ? sp.width : CAR_WID)) / 2 + RIVAL_MARGIN;
    if (Math.abs(lat - st.side) >= clear) continue;
    if (!block || along < bAlong) { block = c; bAlong = along; bLat = lat; bHalf = half; bClear = clear; }
  }
  let limited = false;
  if (block) {
    const vf = (block.speed || 0) * Math.cos((block.heading || 0) - h);
    if (vf < RIVAL_SLOW) {
      // Round it: the side nearer the line first, if a car may drive there and nobody is on it.
      const a = bLat - bClear - 0.2, b = bLat + bClear + 0.2;
      const first = Math.abs(a) <= Math.abs(b) ? a : b, second = first === a ? b : a;
      let pick = NaN;
      for (let k = 0; k < 2 && pick !== pick; k++) {
        const c = k ? second : first;
        if (Math.abs(c) > RIVAL_SIDE_MAX) continue;
        if (free && !free(x + fx * bAlong - fz * c, z + fz * bAlong + fx * c)) continue;
        if (!stripFree(cars, self, block, x, z, h, c, -2, bAlong + bHalf + 4)) continue;
        pick = c;
      }
      if (pick === pick && pick !== st.want) { st.want = pick; st.passes++; }
    }
    // Behind it: no faster than a stop in the room left allows.
    const room = bAlong - bHalf - 1.2;
    const most = ((vf > 0 ? vf : 0) + Math.sqrt(2 * RIVAL_BRAKE * (room > 0 ? room : 0))) * dt;
    if (step > most) { step = most; limited = true; }
  } else if (st.want !== 0 && stripFree(cars, self, null, x, z, h, 0, -3, look)) st.want = 0;
  if (limited) st.held += dt;
  // Across: no faster than a car can move over at its speed, a crawl at least.
  const dSide = st.want - st.side;
  let yaw = 0;
  if (dSide !== 0) {
    const fwd = step / dt;
    const rate = Math.max(0.6, Math.min(RIVAL_SIDE_RATE, fwd * 0.5)) * dt;
    const move = dSide > rate ? rate : dSide < -rate ? -rate : dSide;
    st.side += move;
    yaw = Math.atan2(move, step > 0.02 ? step : 0.02);
    if (yaw > 0.35) yaw = 0.35; else if (yaw < -0.35) yaw = -0.35;
  }
  st.yaw += (yaw - st.yaw) * Math.min(1, dt * 6);
  st.d = onPlan && !limited && plan >= d0 ? plan : d0 + step; // on its plan: the plan's own number, so it ends on its time
  if (st.d > line.total) st.d = line.total;
  // The player's car: never inside it. The smaller way out is taken.
  if (player && !player.removed) {
    rivalAt(line, st.d, RV);
    const gx = Math.cos(RV.heading), gz = Math.sin(RV.heading);
    const dx = player.x - RV.x, dz = player.z - RV.z;
    const sp = player.spec;
    const along = dx * gx + dz * gz, lat = -dx * gz + dz * gx - st.side;
    const penA = (RIVAL_BODY.len + (sp && sp.length > 0 ? sp.length : CAR_LEN)) / 2 + 0.2 - Math.abs(along);
    const penL = (RIVAL_BODY.wid + (sp && sp.width > 0 ? sp.width : CAR_WID)) / 2 + 0.1 - Math.abs(lat);
    if (penA > 0 && penL > 0) {
      if (penA <= penL) {
        // The player ahead: hold back. The player behind: shoved along.
        st.d += along > 0 ? -penA : penA;
        if (st.d < 0) st.d = 0; else if (st.d > line.total) st.d = line.total;
      } else {
        st.side += lat > 0 ? -penL : penL;
        st.want = st.side;
      }
    }
  }
  st.speed = (st.d - d0) / dt;
  return st;
}

/** Do the rival at its pose and a car overlap (boxes along the rival's heading, the car as its own length and width)? */
export function rivalOverlaps(line, st, car) {
  rivalAt(line, st.d, RV);
  const gx = Math.cos(RV.heading), gz = Math.sin(RV.heading);
  const dx = car.x - RV.x, dz = car.z - RV.z, sp = car.spec;
  const along = Math.abs(dx * gx + dz * gz), lat = Math.abs(-dx * gz + dz * gx - st.side);
  return along < (RIVAL_BODY.len + (sp && sp.length > 0 ? sp.length : CAR_LEN)) / 2 && lat < (RIVAL_BODY.wid + (sp && sp.width > 0 ? sp.width : CAR_WID)) / 2;
}
