// The road-car bench (owner 2026-12-10, "doesn't feel like a real car"):
// the scenarios a car magazine runs, driven headless through the real
// stepVehicle by the thumb driver of test/thumbdriver.js (180 ms late,
// quantized, noisy). Test helper, not a test file: test/real-handling.test.js
// pins the Real model's numbers and scripts/handling-bench.mjs prints the
// before / after table (Arcade against Real, or an older vehicle.js).
//
// Every scenario takes the vehicle module, so the same driver can drive
// any copy of the model in any mode.
import { DT, MPH, LANE, buildPath, polyline, project, createThumb, holdSpeed, rearSlipDeg, lookTime } from './thumbdriver.js';
// The driver previews LOOK_ADD s further than test/thumbdriver.js does
// (a driver of a road car looks past the car's own 0.2 s answer; the
// same driver drives every model in the table).
export const LOOK_ADD = 0.15;
const look = (v) => lookTime(Math.max(1, Math.abs(v.speed))) + LOOK_ADD;

const G = 9.81;
const controls = () => ({ steer: 0, throttle: 0, brake: 0, handbrake: false, steerShape: true });
function startAt(mod, id, x, z, h, u) {
  const v = mod.createVehicle(id, x, z, h);
  v.vx = Math.cos(h) * u; v.vz = Math.sin(h) * u; v.speed = u;
  return v;
}
// Peak body roll (deg), lateral g and rear slip over a run, updated per step.
function track(v, o) {
  const g = Math.abs(v.accelY || 0) / G;
  if (g > o.g) o.g = g;
  const roll = Math.abs(v.roll || 0) * 180 / Math.PI;
  if (roll > o.roll) o.roll = roll;
  const sl = rearSlipDeg(v);
  if (sl > o.slip) o.slip = sl;
}

// Lane change one lane over at mph: time to settle within 0.3 m, the
// overshoot past the new lane center (m), peak g and roll.
export function laneChange(mod, id, mph, seed = 13) {
  const u = mph / MPH, v = startAt(mod, id, 0, 0, 0, u), c = controls(), drv = createThumb(mod, seed);
  const from = polyline([-100, 0, 4000, 0]), to = polyline([-100, LANE, 4000, LANE]);
  const o = { g: 0, roll: 0, slip: 0 };
  let settled = -1, over = 0;
  for (let t = 0; t < 8; t += DT) {
    holdSpeed(v, c, u);
    c.steer = drv.steer(v, t < 1 ? from : to, look(v));
    mod.stepVehicle(v, c, DT, {});
    track(v, o);
    if (t < 1) continue;
    const e = v.z - LANE;
    if (e > over) over = e;
    if (Math.abs(e) > 0.3) settled = -1;
    else if (settled < 0) settled = t - 1;
  }
  return { settle: settled < 0 ? Infinity : settled, over, ...o };
}

// Slalom: cones every gap m, the path weaving amp m each side at mph;
// the closest the body came to a cone (m, negative: hit) and the peaks.
export function slalom(mod, id, mph = 35, gap = 25, amp = 0.8, seed = 23) {
  const s = mod.VEHICLE_SPECS[id], N = 6;
  const pts = [];
  for (let x = -60; x <= gap * (N + 4); x += 0.2) {
    const env = x <= 0 ? 0 : x >= gap ? 1 : 0.5 - 0.5 * Math.cos(Math.PI * x / gap);
    const fall = x <= gap * N ? 1 : x >= gap * (N + 1) ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * (x - gap * N) / gap);
    pts.push(x, (amp + s.width / 2) * env * fall * Math.cos(Math.PI * (x - gap) / gap));
  }
  const path = polyline(pts);
  const u = mph / MPH, v = startAt(mod, id, -60, 0, 0, u), c = controls(), drv = createThumb(mod, seed);
  const o = { g: 0, roll: 0, slip: 0 };
  let next = 1, min = Infinity;
  for (let t = 0; t < 30 && next <= N; t += DT) {
    holdSpeed(v, c, u);
    c.steer = drv.steer(v, path, look(v));
    const x0 = v.x;
    mod.stepVehicle(v, c, DT, {});
    track(v, o);
    if (x0 < gap * next && v.x >= gap * next) {
      min = Math.min(min, v.z * (next % 2 ? 1 : -1) - s.width / 2);
      next++;
    }
  }
  return { min: next > N ? min : -Infinity, ...o };
}

// A 90 degree corner at mph on a lane-center arc of radius R (m): the
// worst distance off the lane center, the speed kept, the peaks.
export function corner(mod, id, mph, R, seed = 11) {
  const path = buildPath(0, 0, 0, [{ line: 60 }, { arc: R, turn: Math.PI / 2 }, { line: 80 }]);
  path.last = 0;
  const u = mph / MPH, v = startAt(mod, id, 0, 0, 0, u), c = controls(), drv = createThumb(mod, seed);
  const o = { g: 0, roll: 0, slip: 0 };
  const s1 = 60 + R * Math.PI / 2 + 20;
  let worst = 0, vMin = u;
  for (let t = 0; t < 30; t += DT) {
    holdSpeed(v, c, u);
    c.steer = drv.steer(v, path, look(v));
    mod.stepVehicle(v, c, DT, {});
    track(v, o);
    const p = project(path, v.x, v.z);
    if (p.s >= 5 && p.s <= s1) { worst = Math.max(worst, Math.abs(p.off)); vMin = Math.min(vMin, v.speed); }
    if (p.s > s1) break;
  }
  return { worst, keep: vMin / u, ...o };
}

// Full input held from straight at mph: the time to 63 % of the settled
// yaw rate (s), the settled lateral g, and the peaks.
export function stepSteer(mod, id, mph, steer = 1) {
  const u = Math.min(mph / MPH, mod.VEHICLE_SPECS[id].maxSpeed * 0.9);
  const v = startAt(mod, id, 0, 0, 0, u), c = controls();
  c.cornerAssist = false; // the tires' own steady turn at this speed (the corner assist would slow the car)
  for (let i = 0; i < 30; i++) { holdSpeed(v, c, u); mod.stepVehicle(v, c, DT, {}); }
  c.steer = steer;
  const o = { g: 0, roll: 0, slip: 0 }, r = [];
  for (let i = 0; i < 150; i++) { holdSpeed(v, c, u); mod.stepVehicle(v, c, DT, {}); track(v, o); r.push(v.yawRate); }
  let fin = 0;
  for (let i = 120; i < 150; i++) fin += r[i] / 30;
  let t63 = Infinity;
  for (let i = 0; i < 150; i++) if (Math.abs(r[i]) >= 0.63 * Math.abs(fin)) { t63 = (i + 1) * DT; break; }
  return { t63, gEnd: Math.abs(fin * v.speed) / G, ...o };
}

// Straight-line: 0 to 60 mph (s) and 60 to 0 mph (m), peak pitch (deg).
export function straight(mod, id) {
  let v = startAt(mod, id, 0, 0, 0, 0);
  const c = controls();
  let t = 0, pitch = 0;
  c.throttle = 1;
  for (; t < 30 && v.speed < 60 / MPH; t += DT) { mod.stepVehicle(v, c, DT, {}); pitch = Math.max(pitch, Math.abs(v.pitch)); }
  const zero60 = v.speed >= 60 / MPH ? t : Infinity;
  v = startAt(mod, id, 0, 0, 0, 60 / MPH);
  c.throttle = 0; c.brake = 1;
  let dive = 0;
  for (let i = 0; i < 900 && v.speed > 0.05; i++) { mod.stepVehicle(v, c, DT, {}); dive = Math.max(dive, Math.abs(v.pitch)); }
  return { zero60, stop60: v.x, squat: pitch * 180 / Math.PI, dive: dive * 180 / Math.PI };
}

// Lift-off and brake in a 0.7 g turn at 50 mph: the peak rear slip (deg)
// after the driver lifts or stamps on the brake mid-corner (a real car
// tucks in, a nervous one spins).
export function liftOff(mod, id, brake = false) {
  const u = 50 / MPH, v = startAt(mod, id, 0, 0, 0, u), c = controls();
  const k = 0.7 * G / (u * u);
  const share = k / (mod.playerLockCurvature || mod.fullLockCurvature)(mod.VEHICLE_SPECS[id], u);
  let slip = 0;
  for (let i = 0; i < 240; i++) {
    if (i < 150) holdSpeed(v, c, u);
    else { c.throttle = 0; c.brake = brake ? 0.8 : 0; }
    c.steer = Math.min(1, share);
    mod.stepVehicle(v, c, DT, {});
    if (i >= 150) slip = Math.max(slip, rearSlipDeg(v));
  }
  return slip;
}

export const BENCH_CARS = ['sedan', 'compact', 'sports', 'muscle', 'suv', 'pickup'];
export function bench(mod, id) {
  return {
    id,
    lc30: laneChange(mod, id, 30), lc60: laneChange(mod, id, 60),
    sl: slalom(mod, id),
    c30: corner(mod, id, 30, 30), c60: corner(mod, id, 60, 110),
    st30: stepSteer(mod, id, 30), st60: stepSteer(mod, id, 60),
    line: straight(mod, id),
    lift: liftOff(mod, id), brakeIn: liftOff(mod, id, true),
  };
}
const f = (x, n = 2) => (Number.isFinite(x) ? x.toFixed(n) : ' -- ');
export function formatBench(rows) {
  const out = ['car      lc30 s/over/g  lc60 s/over/g  slalom m/g/roll  90deg30 off/keep/g  90deg60 off/keep/g  step30 t63/g  step60 t63/g/roll  0-60 s  60-0 m  dive  lift/brake slip'];
  for (const r of rows) {
    out.push(`${r.id.padEnd(8)} ${f(r.lc30.settle)}/${f(r.lc30.over)}/${f(r.lc30.g)}  ${f(r.lc60.settle)}/${f(r.lc60.over)}/${f(r.lc60.g)}  `
      + `${f(r.sl.min)}/${f(r.sl.g)}/${f(r.sl.roll, 1)}  ${f(r.c30.worst)}/${f(r.c30.keep)}/${f(r.c30.g)}  ${f(r.c60.worst)}/${f(r.c60.keep)}/${f(r.c60.g)}  `
      + `${f(r.st30.t63)}/${f(r.st30.gEnd)}  ${f(r.st60.t63)}/${f(r.st60.gEnd)}/${f(r.st60.roll, 1)}  ${f(r.line.zero60, 1)}  ${f(r.line.stop60, 1)}  ${f(r.line.dive, 1)}  ${f(r.lift, 1)}/${f(r.brakeIn, 1)}`);
  }
  return out.join('\n');
}
