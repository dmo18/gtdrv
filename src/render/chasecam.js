// Third-person chase camera. Follows the target's heading with a spring,
// orbits on drag, eases back behind after a pause and pulls in when a
// building would block the view. The target may carry `y` (height above
// ground/sea), `pitch` and `roll` (aircraft). No allocations per frame.
// Feel: a short shake on impacts (`kick(strength)`), a faint buzz at very
// high speed, a little look into turns and a small FOV kick under hard
// acceleration. All capped; `setShake(0)` turns the shakes off. Cars
// also lean and lag to show weight (LEAN).
// Cars also have two first-person views (docs/PLAN_V3.md 2.8): Hood and
// Cockpit, rigid on the car (no lag, no sideways turn look, level
// horizon), with a drag look that springs back (LOOK) and a 3 cm head
// lean into braking and bumps. The cockpit puts the interior kit of
// carinterior.js into the car and hides the exterior.
import { angleDiff, clamp } from '../core/rng.js';
import { footEye, lookStep, bobPhase, bobHeight, toggleIndex } from '../core/fpview.js';
import { followRate, followStep, zoomStep, zoomRoom, fanLimit, fanReach, leadLimit, swingStep, SWING, ZOOM, LEAD } from '../core/camfollow.js';
import { SPEED_SENSE, speedFov, speedPull, speedPullTall, speedDrop, speedBuzz, followLag, camLagShare } from '../core/speedsense.js';
import { attachInterior, carGeometry, measureCabin, eyePoint, hoodPoint, frontShell, COCKPIT_FOV_H } from './carinterior.js';

// follow: position spring rate. turn: heading spring factor.
// pitchShare / rollShare: how much of the craft's climb angle and bank the
// camera copies (planes, so the horizon moves).
const MODES = {
  // Car (0.16.1, the owner: "feels like driving really slowly"): the eye was 3.8 m up
  // and 7.5 m back, a view from a first-floor window; now 2.9 m up and 6.4 m back, so the
  // road passes under the bottom edge a quarter faster at the same speed (SPEED_FOV adds the rest).
  car: { dist: 6.4, height: 1.7, lookHeight: 0.7, lookAhead: 4, baseFov: 62, follow: 12, turn: 1, pitchShare: 0, rollShare: 0 },
  // Foot (view audit, 2026-12-22): the eye was 4 m up looking over the walker's head, so the body was a
  // fifth of the frame at its bottom edge, under the objective line. Now 2.7 m up, 5 m back, looking at
  // the head: the body fills the frame from the middle to four fifths down (heights are above the
  // target's 1.5 m, game.js).
  foot: { dist: 5.0, height: 1.2, lookHeight: 0.25, lookAhead: 0.4, baseFov: 60, follow: 12, turn: 1, pitchShare: 0, rollShare: 0 },
  boat: { dist: 10.5, height: 3.6, lookHeight: 1.4, lookAhead: 5, baseFov: 62, follow: 10, turn: 0.8, pitchShare: 0, rollShare: 0 },
  plane: { dist: 16, height: 3.8, lookHeight: 1.8, lookAhead: 12, baseFov: 64, follow: 18, turn: 1, pitchShare: 0.55, rollShare: 0.22 },
  heli: { dist: 15, height: 6.5, lookHeight: 1.8, lookAhead: 3, baseFov: 62, follow: 6, turn: 0.55, pitchShare: 0, rollShare: 0.1 },
  // Tank: behind the turret's aim (game.js passes tankAim as the target
  // heading and pitch); the drag turns the aim, not an orbit.
  tank: { dist: 11, height: 4.5, lookHeight: 2, lookAhead: 14, baseFov: 62, follow: 14, turn: 8, pitchShare: 1, rollShare: 0 },
};

// Selectable views for the VIEW button. Each view overrides parts of the
// mode above. A negative `dist` puts the camera AHEAD of the target
// (bow or cockpit view); those views skip the building pull-in.
// `fp` marks the car's first-person views: the camera sits at a point of
// the car (FIRST), `near` is the near plane. Hood's FOV 80 is horizontal
// (`fovH`, the vertical one follows the screen: 41 degrees at 915x412),
// the only reading under which the hood fills 10 to 20 percent of the
// frame from the driver's eye height; the cockpit's is horizontal too
// (COCKPIT_FOV_H, 100: 56 degrees vertical at 915x412). It was 78
// vertical, 122 across: a fish-eye with unreadable gauges.
// Bow and the aircraft cockpits were 74 to 80 degrees vertical (113 to 120
// across a 748x360 phone): fish-eyes. Now 60 to 62 (about 100 across).
// The VIEW button cycles the whole list (owner, 0.52.0: "only 2 views? Lame").
// `calm` views (Cinematic, Overhead) skip the chase views' speed pull,
// lean, turn look and speed FOV; `lag` stretches the heading lag (the
// car's yaw shows more). Bumper sits rigid just ahead of the nose.
const VIEWS = {
  car: [
    { name: 'Chase' },
    { name: 'Far chase', dist: 12.5, height: 4.8, lookHeight: 1.0, lookAhead: 7, baseFov: 66 },
    { name: 'Cinematic', calm: true, dist: 7.5, height: 0.5, lookHeight: 1.1, lookAhead: 2, baseFov: 46, follow: 5, lag: 2.6 },
    { name: 'Overhead', calm: true, dist: 4, height: 28, lookHeight: 0, lookAhead: 6, baseFov: 55, follow: 8 },
    { name: 'Bumper', fp: 'bumper', dist: -1, fovH: 92, near: 0.1 },
    { name: 'Hood', fp: 'hood', dist: -1, fovH: 80, near: 0.12 },
    { name: 'Cockpit', first: true, fp: 'cockpit', dist: -1, fovH: COCKPIT_FOV_H, near: 0.12 },
  ],
  foot: [
    { name: 'Chase' },
    // Close was 3.2 m up at 2.8 m: only the top of the head showed. Now just above the head, from the knees up.
    { name: 'Close', dist: 2.6, height: 0.35, lookHeight: 0.1, lookAhead: 0.4 },
    { name: 'Eye', first: true, fp: 'eye', dist: -1, fovH: 90, near: 0.1 },
  ],
  boat: [
    { name: 'Chase' },
    { name: 'Far chase', dist: 18, height: 6.5, lookHeight: 1.2, lookAhead: 8, baseFov: 66 },
    // `nose` (view audit, 2026-12-22): the point comes from the craft's own size (nosePoint), not one
    // fixed 2.4 m ahead of the middle, which was inside the cabin of the 9 m fisher and the 14 m yacht.
    { name: 'Bow', first: true, nose: 'bow', dist: -2.4, height: -0.1, lookHeight: -0.2, lookAhead: 40, baseFov: 60, follow: 30, turn: 1.6 },
  ],
  plane: [
    { name: 'Chase' },
    { name: 'Far chase', dist: 28, height: 7, lookHeight: 1.8, lookAhead: 20, baseFov: 66 },
    { name: 'Cockpit', first: true, nose: 'plane', dist: -1.4, height: 0.5, lookHeight: 0.4, lookAhead: 60, baseFov: 62, follow: 40, turn: 1.2, pitchShare: 0.9, rollShare: 0.8 },
  ],
  heli: [
    { name: 'Chase' },
    { name: 'Far chase', dist: 26, height: 10, lookHeight: 2, lookAhead: 6, baseFov: 66 },
    { name: 'Cockpit', first: true, nose: 'heli', dist: -1.8, height: 0.7, lookHeight: 0.3, lookAhead: 50, baseFov: 62, follow: 30, turn: 1.2, rollShare: 0.5 },
  ],
  tank: [
    { name: 'Chase' },
    { name: 'Far chase', dist: 16, height: 6.2, lookHeight: 2, lookAhead: 18, baseFov: 64 },
    { name: 'Gunner', dist: 0.6, height: 3.4, lookHeight: 3.2, lookAhead: 60, baseFov: 50, follow: 40, turn: 30 },
  ],
};

const MIN_CLEAR = 0.6; // camera never gets closer than this to ground/sea
const SAMPLES = 10;
// Canopies (collision.canopyAt): m kept clear under one, and how far along the
// view line beyond and short of the camera they are looked for.
export const CANOPY_PAD = 0.3, CANOPY_LOOK = 0.7;
// The fan of view lines (core/camfollow.js): cos and sin of each step.
const FAN_C = [], FAN_S = [];
for (let k = 1; k <= ZOOM.fanN; k++) { FAN_C.push(Math.cos(k * ZOOM.fanStep)); FAN_S.push(Math.sin(k * ZOOM.fanStep)); }
// Feel tuning per mode: turn look (meters of look shift per rad/s at
// speed), accel FOV kick (degrees per m/s^2), speed buzz on or off.
const FEEL = {
  car: { turnLook: 0.9, fovKick: 0.32, buzz: 1 },
  foot: { turnLook: 0, fovKick: 0, buzz: 0 },
  boat: { turnLook: 0.6, fovKick: 0.2, buzz: 0.6 },
  plane: { turnLook: 0.4, fovKick: 0.12, buzz: 0.4 },
  heli: { turnLook: 0.3, fovKick: 0.1, buzz: 0.2 },
  tank: { turnLook: 0, fovKick: 0, buzz: 0 },
};
const MAX_SHAKE_ROT = 0.022; // radians at full trauma
const MAX_SHAKE_POS = 0.06; // meters at full trauma
const MAX_BUZZ = 0.005; // radians at very high speed (it was 0.0035 and began at 78 mph: never seen in town)
// Aim view (on foot, FIRE held or locked): over the right shoulder.
// The view turns only with the drag (or a lock), never by itself.
export const AIM = {
  dist: 3.2, side: 0.6, pivot: 1.55, fov: 55, ease: 0.2,
  drag: 0.0042, // radians per pixel of drag
  pitchMin: -0.6, pitchMax: 0.7,
};
// Tank aim: drag turns it (radians per pixel as AIM.drag), pitch limits.
export const TANK_AIM = { pitchMin: -0.3, pitchMax: 0.42 };
// The Bumper view's point (car local, m): just ahead of the body's front,
// at bumper height. From the body's bounds when there is a mesh.
export function bumperPoint(spec, body) {
  let front = (spec.length || 4.6) / 2;
  if (body) {
    if (!body.boundingBox && body.computeBoundingBox) body.computeBoundingBox();
    if (body.boundingBox && Number.isFinite(body.boundingBox.max.x)) front = body.boundingBox.max.x;
  }
  return { x: front + 0.08, y: clamp((spec.height || 1.45) * 0.36, 0.42, 0.9), z: 0 };
}
// The forward views of a boat or aircraft (Bow, Cockpit): how far ahead of the craft's middle (m) and
// how high above its `y` the camera sits, from the craft's size. Writes out.ahead / out.up; returns
// false (the view's own fixed numbers stay) without a spec.
//   bow:   just past the stem, at deck height (1 m on a runabout, 2 m on the yacht)
//   plane: just past the nose, on the thrust line
//   heli:  at the windshield (the length counts the tail boom: the cabin's front is about a quarter of it ahead)
export function nosePoint(kind, spec, out) {
  if (!spec || !(spec.length > 0)) return false;
  const h = spec.height > 0 ? spec.height : 1.5;
  if (kind === 'bow') { out.ahead = spec.length / 2 + 0.15; out.up = clamp(0.6 + 0.3 * h, 0.9, 2.0); } else if (kind === 'plane') { out.ahead = spec.length / 2 + 0.2; out.up = clamp(0.5 * h, 1.0, 2.2); } else if (kind === 'heli') { out.ahead = Math.max(1.8, 0.24 * spec.length); out.up = clamp(0.62 * h, 1.6, 2.8); } else return false;
  return true;
}
const smooth01 = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
// Car weight (docs/REVAMP.md 6.3), the same in both handling modes: the
// chase views lag the car's heading by a 0.12 s time constant (task DRIVE:
// was 0.18; the view shows where the car is going, with no lag that makes
// the player over-correct), roll up to 2 degrees into a turn and pitch
// down up to 1.5 degrees under braking. They look up to `lookDeg` degrees
// into the turn by the steering (smoothed over `lookEase` s), in place of
// the slow sideways look shift from the yaw rate the other kinds use (it
// swayed the view after every correction). These limits are what the
// settings show the player; `setLean(false)` and prefers-reduced-motion
// turn the roll and pitch off.
export const LEAN = {
  yawLag: 0.12, // s
  lookDeg: 4, lookEase: 0.1, // degrees at full steering, s
  rollMaxDeg: 2, rollPerG: 2.2, // degrees of roll per g of cornering, capped
  pitchMaxDeg: 1.5, pitchPerG: 1.6, // degrees of pitch per g of braking, capped
  ease: 0.15, // s, smoothing of the roll and pitch themselves
};
// First-person look (docs/PLAN_V3.md 2.8 item 2): the drag turns the head
// up to yawMax each way and pitchMax up or down; released, it springs
// back with time constant `ret` (s) after `hold` s without drag when the
// input has no `lookHeld` flag (keyboard, tests). Radians per pixel.
// Share of a car's slide angle (v.slide) the chase camera turns back toward the travel.
export const SLIDE_CAM = 0.5;
// The chase view's distance with the car's acceleration (m per m/s^2, capped at max m).
export const ACCEL_PULL = { k: 0.04, max: 0.35 };
export const LOOK = { drag: 0.006, yawMax: (110 * Math.PI) / 180, pitchMax: (25 * Math.PI) / 180, ret: 0.06, hold: 0.08 };
// First-person framing: the hood's front edge sits at `hoodShare` of the
// frame height from the bottom (the plan's 10 to 20 percent) by a small
// camera pitch within `hoodPitch` (degrees); the cockpit looks level.
// The head leans up to `lean` m.
export const FIRST = { hoodShare: 0.15, hoodPitch: [-12, 8], lean: 0.03 };
const BOOST_FOV = 9; // degrees of extra field of view at full boost
// The view widens with speed (degrees per m/s, up to 50 m/s). A car's chase
// views follow core/speedsense.js instead (docs/FEEL.md: 14 degrees at 60
// mph, it was 9; the camera also drops back and sinks, speedPull, speedDrop).
export const SPEED_FOV = 0.22;
// The look point's sink per meter of the camera's speed drop (place()).
export const LOOK_SINK = 1.4;
const RAD = Math.PI / 180;
// A car's chase views keep their width from a 16:9 screen up (0.13.7, the
// owner: "a single city block feels like it takes an hour"). baseFov is
// vertical, so a wider screen saw more to the sides: 62 degrees vertical
// is 94 across at 16:9 but 104 across a 748x360 phone and 106 across the
// S24 Ultra, and the street, the cars and the facades all came out about a
// fifth smaller and slower on the screen than the view was made for.
// Past CHASE_ASPECT the vertical angle narrows so the width stays the
// 16:9 one (52 degrees vertical at 2.2:1); the speed, kick and boost
// widening still add on top.
export const CHASE_ASPECT = 16 / 9;
export function chaseBaseFov(baseFov, aspect) {
  if (!(aspect > CHASE_ASPECT)) return baseFov;
  return (2 * Math.atan((Math.tan((baseFov * RAD) / 2) * CHASE_ASPECT) / aspect)) / RAD;
}
// The share of the speed sink a body takes: all of it up to 5 ft (1.5 m)
// tall, none from 6.6 ft (2 m), where the camera would look into the tailgate.
function lowBody(target) {
  const sp = target.vehicle && target.vehicle.spec;
  return sp && sp.height > 1.5 ? clamp((2 - sp.height) / 0.5, 0, 1) : 1;
}
// The share of the close chase view a body takes at speed (carPull): all of it up to 19 ft (5.8 m)
// long, none from 23 ft (7 m), a box truck or a bus, whose tailgate would fill the view.
function shortBody(target) {
  const sp = target.vehicle && target.vehicle.spec;
  return sp && sp.length > 5.8 ? clamp((7 - sp.length) / 1.2, 0, 1) : 1;
}
function prefersReducedMotion() {
  try {
    return typeof globalThis.matchMedia === 'function' && !!globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function createChaseCamera(camera) {
  let mode = MODES.car;
  let modeKey = 'car';
  const viewIdx = { car: 0, foot: 0, boat: 0, plane: 0, heli: 0, tank: 0 }; // remembered per kind
  // The view each kind was on before its view now (swapView: a tap on VIEW goes back to it); -1 = none yet.
  const backIdx = { car: -1, foot: -1, boat: -1, plane: -1, heli: -1, tank: -1 };
  let viewName = 'Chase';
  // Build the active mode from the base mode plus the chosen view.
  function applyMode() {
    const base = MODES[modeKey] || MODES.car;
    const list = VIEWS[modeKey] || VIEWS.car;
    const view = list[viewIdx[modeKey] % list.length] || list[0];
    mode = Object.assign({}, base, view);
    if (!view.fp) mode.fp = null;
    viewName = view.name;
    feel = FEEL[modeKey] || FEEL.car;
    curDist = mode.dist;
    wantNear = view.near || baseNear;
    fp.yaw = 0;
    fp.pitch = 0;
    if (!(mode.fp === 'cockpit' && modeKey === 'car') && fp.att) {
      fp.att.detach();
      fp.att = null;
    }
  }
  const nose = { ahead: 0, up: 0 };
  const baseNear = camera.near || 0.5;
  let wantNear = baseNear;
  // First-person state: look yaw / pitch (rad), seconds since the last
  // drag, head lean (m, car frame), the car whose points are cached, the
  // attached interior.
  const fp = {
    yaw: 0, pitch: 0, since: 99, headX: 0, headY: 0, headVY: 0, lastY: null, lastVY: 0,
    veh: null, vmesh: null, cab: null, eye: null, hood: null, bumper: null, hoodDrop: 0.3, att: null, bias: 0,
  };
  let camHeading = 0; // smoothed follow heading
  let camPitch = 0; // smoothed share of the target's climb angle
  let camRoll = 0; // smoothed share of the target's bank
  let orbitYaw = 0; // drag offset around the target
  let orbitPitch = 0; // drag offset in height (meters)
  let sinceDrag = 99;
  let curDist = mode.dist;
  let zoomClear = 0; // s there has been room for a farther camera (core/camfollow.js zoomRoom)
  let curFov = camera.fov || mode.baseFov;
  let px = 0, py = 0, pz = 0; // smoothed camera position
  let lastA = 0, swingRate = 0; // the camera's angle round the target last frame, and its swing (rad/s)
  let lastWant = 0; // the free distance of the last frame (zoomStep's lead)
  let revHeld = false, catching = false, pulling = false; // the heading was not followed (reversing); it is catching up (core/camfollow.js SWING)
  let tgx = 0, tgz = 0, haveTg = false; // the target's place last frame (its travel, for the lead)
  let ltx = 0, lty = 0, ltz = 0, haveLast = false; // the spot it followed last frame (core/camfollow.js)
  let feel = FEEL.car;
  let shakeScale = 1;
  let trauma = 0; // 0..1, from impacts
  let shakeT = 0;
  let lastHeading = null, lastSpeed = 0;
  let turnLook = 0; // smoothed sideways look shift (m)
  let steerLook = 0; // car chase views: smoothed look into the turn (rad)
  let spPull = 0, spDrop = 0; // car chase views: the pull back and the sink by speed (m)
  let accel = 0; // smoothed forward acceleration (m/s^2)
  let fovKick = 0;
  let yawRateEst = 0; // target heading rate (rad/s), last step
  let leanOn = !prefersReducedMotion();
  let leanRoll = 0, leanPitch = 0; // radians, into the turn / nose down
  // Aim view state: `aim.yaw/pitch` is where the crosshair points; the aim
  // controller (combathud.js) may steer it for a lock-on.
  // holdDrag: a lock is steering, the drag does not turn the aim.
  // holdOrbit: drive-by fire is held, the orbit does not ease back.
  const aim = { on: false, k: 0, yaw: 0, pitch: 0, dragScale: 1, holdDrag: false, holdOrbit: false };
  // The crosshair ray of the last placed frame (camera position and the
  // unit view direction before shake).
  const ray = { x: 0, y: 0, z: 0, dx: 1, dy: 0, dz: 0 };
  // Tank mode: world yaw / pitch the turret is asked to aim along. The
  // drag turns it; a lock (systems/armor.js) steers it with holdDrag.
  const tankAim = { yaw: 0, pitch: 0.1, holdDrag: false, dragScale: 1 };
  // Effects hook (systems/cinematic.js): extra yaw (rad), distance and
  // height (m) behind the target, and a FOV zoom fraction. `touched` is set
  // whenever the player drags the camera, so an effect can cancel itself.
  const fx = { yaw: 0, dist: 0, rise: 0, zoom: 0, touched: false };
  let lastCol = null; // the collision world of the last update (snap uses it)

  // Distance at which the view line from the target back to the camera
  // is first blocked, or `dist` if it is clear. Height-aware: roofs below
  // the view line do not count, so flying high is never pulled in.
  // `n` samples along it; `thin`: round posts under that radius are left out.
  function clearDist(collision, x, y0, z, bx, bz, dist, y1, n = SAMPLES, thin = 0) {
    if (typeof collision.heightAt === 'function') {
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        const d = dist * t;
        const lineY = y0 + (y1 - y0) * t;
        if (collision.heightAt(x + bx * d, z + bz * d, thin) > lineY - 0.3) {
          // Refine between the last clear sample and this one.
          let lo = d - dist / n, hi = d;
          for (let k = 0; k < 4; k++) {
            const m = (lo + hi) / 2;
            if (collision.heightAt(x + bx * m, z + bz * m, thin) > y0 + (y1 - y0) * (m / dist) - 0.3) hi = m;
            else lo = m;
          }
          return lo;
        }
      }
      return dist;
    }
    if (typeof collision.raycast === 'function' && y0 < 6) return collision.raycast(x, z, bx, bz, dist);
    return dist;
  }

  function place(target, dt, collision, snap) {
    const a = camHeading + orbitYaw + (mode.dist > 0.5 ? fx.yaw : 0);
    // How fast the camera swings round its target (rad/s), for the fan.
    swingRate = snap || !(dt > 0) || !haveLast ? 0 : Math.abs(angleDiff(a, lastA)) / dt;
    lastA = a;
    const cp = Math.cos(camPitch), sp = Math.sin(camPitch);
    const bx = -Math.cos(a) * cp, bz = -Math.sin(a) * cp;
    const baseY = (target.y || 0) + (target.height || 0);
    const fxOn = mode.dist > 0.5; // the effects hook skips bumper and cockpit views
    // A forward view sits at the craft's own nose (nosePoint); its look height keeps the view's offset.
    const nosed = !!mode.nose && !!target.vehicle && nosePoint(mode.nose, target.vehicle.spec, nose);
    const noseRise = nosed ? nose.up - (target.height || 0) : 0;
    const rise = (nosed ? noseRise : mode.height) + orbitPitch + (fxOn ? fx.rise - spDrop : 0);
    // The target's travel since the last frame (m/s), for the lead below.
    let tvx = 0, tvz = 0;
    const tdt = target.dt > 0 ? target.dt : dt;
    if (!snap && haveTg && tdt > 0) {
      tvx = (target.x - tgx) / tdt;
      tvz = (target.z - tgz) / tdt;
    }
    tgx = target.x; tgz = target.z; haveTg = true;
    // Pull in when something solid is between the target and the camera.
    let want = (nosed ? -nose.ahead : mode.dist) + (fxOn ? fx.dist + spPull : 0);
    if (collision && mode.dist > 0.5) {
      const reach = want + 0.5;
      const y0 = baseY + mode.lookHeight, slope = (baseY + rise - sp * reach - y0) / reach;
      let lim = clearDist(collision, target.x, y0, target.z, bx, bz, reach, y0 + slope * reach, SAMPLES, ZOOM.thin);
      // The fan: lines to both sides, each only as long as it could matter
      // (fanLimit), so a corner that swings toward the line pulls the
      // camera in before it gets there.
      if (typeof collision.heightAt === 'function') {
        // A fast swing needs the pull-in sooner (core/camfollow.js fanReach).
        const fk = fanReach(swingRate);
        for (let k = 0; k < ZOOM.fanN; k++) {
          const phi = (k + 1) * ZOOM.fanStep, r = Math.min(lim, reach) - fk * k * ZOOM.fanStep;
          if (r < 0.7) break;
          const n = Math.ceil(r / 0.7), c = FAN_C[k], s = FAN_S[k];
          let h = clearDist(collision, target.x, y0, target.z, bx * c - bz * s, bz * c + bx * s, r, y0 + slope * r, n, ZOOM.thin);
          if (h < r && fanLimit(h, phi, fk) < lim) lim = fanLimit(h, phi, fk);
          h = clearDist(collision, target.x, y0, target.z, bx * c + bz * s, bz * c - bx * s, r, y0 + slope * r, n, ZOOM.thin);
          if (h < r && fanLimit(h, phi, fk) < lim) lim = fanLimit(h, phi, fk);
        }
      }
      // The travel lead (core/camfollow.js LEAD): only for a target that moves across its
      // camera's line, so a car driven forward (the line trails it) costs nothing here.
      if (typeof collision.heightAt === 'function' && cp > 0.2) {
        const across = Math.abs(tvx * bz - tvz * bx) / cp, sp2 = tvx * tvx + tvz * tvz;
        if (across > LEAD.min && sp2 < LEAD.max * LEAD.max) {
          const r = Math.min(lim, reach), ln = Math.ceil(r / LEAD.every);
          for (let k = 1; k <= LEAD.n && r > 0.7; k++) {
            const tau = k * LEAD.t / LEAD.n;
            let h = clearDist(collision, target.x + tvx * tau, y0, target.z + tvz * tau, bx, bz, r, y0 + slope * r, ln, ZOOM.thin);
            if (h < r) {
              // When between the last clear time and this one?
              let lo = tau - LEAD.t / LEAD.n, hi = tau;
              for (let q = 0; q < LEAD.fine; q++) {
                const m = (lo + hi) / 2;
                const hm = clearDist(collision, target.x + tvx * m, y0, target.z + tvz * m, bx, bz, r, y0 + slope * r, ln, ZOOM.thin);
                if (hm < r) { hi = m; h = hm; } else lo = m;
              }
              const l2 = leadLimit(h, lo);
              if (l2 < lim) lim = l2;
              break;
            }
          }
        }
      }
      if (lim < reach) want = Math.max(1.2, lim - 0.6);
    }
    // Ease in and out (core/camfollow.js zoomStep): never a one-frame
    // move, and out only after there has been room for a moment.
    if (snap) { curDist = want; zoomClear = 0; } else {
      zoomClear = zoomRoom(zoomClear, curDist, want, dt);
      curDist = zoomStep(curDist, want, dt, zoomClear, lastWant - want);
    }
    lastWant = want;
    pulling = curDist > want + 0.05;

    const tx = target.x + bx * curDist;
    const tz = target.z + bz * curDist;
    let ty = baseY + rise - sp * curDist;
    // Duck under a canopy (cafe tables, beach umbrellas: collision.canopyAt):
    // their shade overhangs far past the pole that collides, right at a
    // walker's camera height (phone flag 13: the camera sat in a cafe
    // umbrella). Looked for at the camera and CANOPY_LOOK m either side
    // along its line, so the dip starts before the camera gets there and
    // eases in with the follow below. The view stays at full distance.
    if (collision && mode.dist > 0.5 && typeof collision.canopyAt === 'function') {
      let low = 0;
      for (let k = -1; k <= 1; k++) {
        const d = curDist + k * CANOPY_LOOK;
        if (d < 0.3) continue;
        const c = collision.canopyAt(target.x + bx * d, target.z + bz * d, ty, CANOPY_PAD);
        if (c && (!low || c < low)) low = c;
      }
      // On foot a canopy between the camera and the walker hides them whole
      // (the first mission ends at a hotel door behind a cafe umbrella): the
      // sight line is looked along too, and the camera goes under the shade.
      if (modeKey === 'foot' && !low) {
        const eye = baseY + mode.lookHeight;
        for (let d = CANOPY_LOOK; d < curDist; d += CANOPY_LOOK) {
          const c = collision.canopyAt(target.x + bx * d, target.z + bz * d, eye + (ty - eye) * (d / curDist), CANOPY_PAD);
          if (c && (!low || c < low)) low = c;
        }
      }
      if (low && ty > low - CANOPY_PAD) ty = Math.max(baseY + mode.lookHeight, low - CANOPY_PAD);
    }
    if (snap || !haveLast) {
      // A snap at speed starts where the follow will settle: its lag behind the car (spPull took it off).
      if (snap) { const lag = carChase() ? followLag(target.speed || 0, followRate(mode.follow)) * shortBody(target) : 0; px = tx + bx * lag; py = ty; pz = tz + bz * lag; }
      ltx = tx; lty = ty; ltz = tz;
      haveLast = true;
    }
    if (!snap) {
      // Exact for any frame length (core/camfollow.js): a long frame no
      // longer pulls the camera up to the car and lets it fall back after.
      // target.dt (game.js): the time the target moved through, when it is
      // not the frame's own length.
      const rate = followRate(mode.follow), fdt = target.dt > 0 ? target.dt : dt;
      px = followStep(px, ltx, tx, rate, fdt);
      py = followStep(py, lty, ty, rate, fdt);
      pz = followStep(pz, ltz, tz, rate, fdt);
      ltx = tx; lty = ty; ltz = tz;
    }
    // A canopy reached faster than the dip eased in (a swing at its edge): never inside it.
    if (collision && mode.dist > 0.5 && typeof collision.canopyAt === 'function') {
      const c = collision.canopyAt(px, pz, py);
      if (c && py > c - 0.05) py = Math.max(baseY + mode.lookHeight, c - 0.05);
    }
    // The last resort. The distance above is eased and the position lags
    // behind it again (a heli's follow rate 6 took 25 frames), and a snap
    // had no collision at all: the camera sat inside a tower beside a
    // parked heli, or a building that turned in between faster than the
    // fan could see it coming. When the eased point is inside something,
    // bring it in along its own line to the target at once. One height
    // query a frame while clear.
    if (collision && mode.dist > 0.5 && typeof collision.heightAt === 'function') {
      const ox = px - target.x, oz = pz - target.z;
      const L = Math.sqrt(ox * ox + oz * oz);
      if (L > 1.2 && collision.heightAt(px, pz, ZOOM.thin) > py - 0.3) {
        const y0 = baseY + mode.lookHeight;
        const hit = clearDist(collision, target.x, y0, target.z, ox / L, oz / L, L, py, SAMPLES, ZOOM.thin);
        const keep = Math.max(1.2, hit - 0.6);
        if (keep < L) {
          const f = keep / L;
          px = target.x + ox * f;
          pz = target.z + oz * f;
          py = y0 + (py - y0) * f;
          if (keep < curDist) curDist = keep;
        }
      }
    }
    // Stay above the ground or sea, and above a roof the target is over.
    let floor = MIN_CLEAR;
    if (collision && typeof collision.heightAt === 'function') {
      const gh = collision.heightAt(px, pz);
      if (gh > 0 && gh <= baseY + mode.lookHeight) floor = gh + MIN_CLEAR;
    }
    if (!(py >= floor)) py = floor;

    const spd = Math.abs(target.speed || 0);
    const ahead = modeKey === 'tank' ? mode.lookAhead : mode.lookAhead * Math.min(1, 0.3 + spd / 25);
    const ch = Math.cos(target.heading), sh = Math.sin(target.heading);
    // Car chase views: the look point moves sideways so the view turns
    // steerLook into the turn as seen from the camera.
    const side = carChase() ? Math.tan(steerLook) * (curDist + ahead) : turnLook;
    let lx = target.x + ch * ahead - sh * side;
    let ly = baseY + (nosed ? noseRise + mode.lookHeight - mode.height : mode.lookHeight) + sp * ahead;
    // The eye sank with speed (spDrop): the look point sinks with it and a little more, so the car keeps
    // its place in the frame with road under its wheels instead of sliding to the bottom edge.
    if (spDrop > 0) ly -= spDrop * LOOK_SINK;
    let lz = target.z + sh * ahead + ch * side;
    let cx = px, cy = py, cz = pz;
    const s = smooth01(aim.k);
    if (s > 0) {
      // Over the shoulder: pivot at the shoulder, back along the aim, out
      // to the right. Rigid (no lag) so the crosshair stays put.
      const cy0 = Math.cos(aim.yaw), sy0 = Math.sin(aim.yaw);
      const cpa = Math.cos(aim.pitch), spa = Math.sin(aim.pitch);
      const fx = cy0 * cpa, fy = spa, fz = sy0 * cpa;
      const pivY = (target.y || 0) + AIM.pivot;
      const sx = target.x - sy0 * AIM.side, sz = target.z + cy0 * AIM.side;
      let back = AIM.dist;
      if (collision) {
        const hit = clearDist(collision, sx, pivY, sz, -cy0, -sy0, AIM.dist * cpa + 0.4, pivY - spa * (AIM.dist + 0.4));
        if (hit < AIM.dist * cpa + 0.4) back = Math.max(0.5, (hit - 0.35) / Math.max(0.3, cpa));
      }
      let ax = sx - fx * back, ay = pivY - fy * back, az = sz - fz * back;
      if (!(ay >= MIN_CLEAR)) ay = MIN_CLEAR;
      cx += (ax - cx) * s;
      cy += (ay - cy) * s;
      cz += (az - cz) * s;
      ax += fx * 30;
      ay += fy * 30;
      az += fz * 30;
      lx += (ax - lx) * s;
      ly += (ay - ly) * s;
      lz += (az - lz) * s;
    }
    camera.position.set(cx, cy, cz);
    camera.lookAt(lx, ly, lz);
    const rdx = lx - cx, rdy = ly - cy, rdz = lz - cz;
    const rl = Math.sqrt(rdx * rdx + rdy * rdy + rdz * rdz) || 1;
    ray.x = cx; ray.y = cy; ray.z = cz;
    ray.dx = rdx / rl; ray.dy = rdy / rl; ray.dz = rdz / rl;
    // A little bank with the craft (right side down = clockwise from behind),
    // plus the car's lean into the turn and its pitch under braking.
    const rz = camRoll + leanRoll;
    if (rz > 1e-4 || rz < -1e-4) camera.rotateZ(-rz);
    if (leanPitch > 1e-5) camera.rotateX(-leanPitch);
    applyShake(spd);
  }

  // Smooth pseudo-noise from a few incommensurate sines (no allocation).
  function wobble(t, a, b, c) {
    return Math.sin(t * a) * 0.5 + Math.sin(t * b + 1.3) * 0.3 + Math.sin(t * c + 2.1) * 0.2;
  }
  function applyShake(spd) {
    if (!(shakeScale > 0)) return;
    const k = trauma * trauma * shakeScale;
    let rx = 0, ry = 0, rz = 0;
    if (k > 1e-4) {
      rx = wobble(shakeT, 31, 47, 71) * MAX_SHAKE_ROT * k;
      ry = wobble(shakeT, 27, 53, 67) * MAX_SHAKE_ROT * k;
      rz = wobble(shakeT, 23, 41, 61) * MAX_SHAKE_ROT * 0.6 * k;
      camera.position.x += wobble(shakeT, 37, 59, 83) * MAX_SHAKE_POS * k;
      camera.position.y += wobble(shakeT, 29, 43, 79) * MAX_SHAKE_POS * k;
    }
    // Road buzz by speed (core/speedsense.js: from 45 mph, all of it at 110).
    const b = feel.buzz * shakeScale * speedBuzz(spd);
    if (b > 0) {
      rx += wobble(shakeT, 61, 89, 113) * MAX_BUZZ * b;
      ry += wobble(shakeT, 57, 97, 127) * MAX_BUZZ * b * 0.6;
    }
    if (rx || ry || rz) {
      camera.rotateX(rx);
      camera.rotateY(ry);
      camera.rotateZ(rz);
    }
  }

  // Look-into-turn and acceleration estimates from the target's motion.
  function updateFeel(target, dt) {
    if (!(dt > 0)) return;
    shakeT += dt;
    if (shakeT > 1000) shakeT -= 1000;
    trauma = Math.max(0, trauma - dt * 1.7);
    const spd = target.speed || 0;
    if (lastHeading === null) {
      lastHeading = target.heading;
      lastSpeed = spd;
    }
    const yawRate = angleDiff(target.heading, lastHeading) / dt;
    lastHeading = target.heading;
    yawRateEst = yawRate;
    const fwd = Math.max(0, spd);
    if (carChase()) {
      // Look into the turn by the steering (rigid, quick, no sway).
      const v = target.vehicle;
      const st = v && Number.isFinite(v.steer) && fwd > 0.5 ? clamp(v.steer, -1, 1) : 0;
      steerLook += (st * LEAN.lookDeg * RAD - steerLook) * (1 - Math.exp(-dt / LEAN.lookEase));
      turnLook = 0;
    } else {
      steerLook = 0;
      const wantLook = mode.calm ? 0 : clamp(yawRate * Math.min(fwd, 30) * 0.06 * feel.turnLook, -1.4, 1.4);
      turnLook += (wantLook - turnLook) * Math.min(1, 2.5 * dt);
    }
    const a = clamp((spd - lastSpeed) / dt, -30, 30);
    lastSpeed = spd;
    accel += (a - accel) * Math.min(1, 4 * dt);
    const wantKick = shakeScale > 0 ? clamp(accel * feel.fovKick, 0, 4) : 0; // Reduce motion (shake 0): no FOV kick either
    fovKick += (wantKick - fovKick) * Math.min(1, (wantKick > fovKick ? 3 : 1.5) * dt);
    // Weight: roll into the turn from the cornering g, pitch from braking.
    let wantRoll = 0, wantPitch = 0;
    if (leanOn && carChase()) {
      const latG = (yawRate * fwd) / 9.81;
      wantRoll = clamp(latG * LEAN.rollPerG, -LEAN.rollMaxDeg, LEAN.rollMaxDeg) * RAD;
      wantPitch = clamp((-accel / 9.81) * LEAN.pitchPerG, 0, LEAN.pitchMaxDeg) * RAD;
    }
    const ke = 1 - Math.exp(-dt / LEAN.ease);
    leanRoll += (wantRoll - leanRoll) * ke;
    leanPitch += (wantPitch - leanPitch) * ke;
  }

  // BOOST widens the view by up to BOOST_FOV degrees (not with reduced motion).
  let boostFov = 0;
  function updateFov(spd, dt, snap, boost = 0) {
    const wantB = leanOn ? BOOST_FOV * clamp(boost, 0, 1) : 0;
    boostFov = snap ? wantB : boostFov + (wantB - boostFov) * Math.min(1, 4 * dt);
    const chaseFov = modeKey === 'car' && !mode.fp && !mode.calm;
    const base = chaseFov ? chaseBaseFov(mode.baseFov, camera.aspect) : mode.baseFov;
    const want = base + (chaseFov ? speedFov(spd) : Math.min(spd, 50) * SPEED_FOV) + fovKick + boostFov;
    const next = snap ? want : curFov + (want - curFov) * Math.min(1, 3 * dt);
    curFov = next;
    // The aim view blends its own FOV in with the same 0.2 s ease.
    const s = smooth01(aim.k);
    let fov = s > 0 ? next + (AIM.fov - next) * s : next;
    if (fx.zoom > 0) fov *= 1 - fx.zoom;
    if (Math.abs(fov - camera.fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }

  function setAim(on, instant = false) {
    const next = !!on && modeKey === 'foot';
    if (next && !aim.on && aim.k <= 0) {
      aim.yaw = Math.atan2(ray.dz, ray.dx);
      aim.pitch = 0;
    }
    if (!next && aim.on) {
      camHeading = aim.yaw;
      orbitYaw = 0;
      orbitPitch = 0;
      sinceDrag = 99;
    }
    aim.on = next;
    if (instant) aim.k = next ? 1 : 0;
  }

  // ---- first person (cars) ----
  // Cache the car's camera points when the car (or its mesh) changes,
  // and attach the interior in the cockpit.
  function syncFirst(v) {
    const mesh = v && v.mesh && v.mesh.userData && v.mesh.userData.rig ? v.mesh : null;
    if (fp.veh !== v || fp.vmesh !== mesh || !fp.eye) {
      fp.veh = v;
      fp.vmesh = mesh;
      const spec = (v && v.spec) || { id: '?', length: 4.6, width: 1.85, height: 1.45 };
      // A motorcycle has no cabin to measure or interior to build: the rider's eye is the spec's.
      if (mesh && spec.body !== 'bike') {
        const geo = carGeometry(mesh);
        fp.cab = measureCabin(spec, geo.body, geo.glass);
        fp.eye = eyePoint(spec, fp.cab);
        fp.hood = hoodPoint(fp.cab, fp.eye);
        // The hood's front edge as seen from the hood camera: the least
        // steep drop to any front shell point, as a slope.
        let drop = Infinity;
        if (geo.body) {
          const g = frontShell(geo.body, fp.cab);
          const pa = g.attributes.position.array, ix = g.index.array;
          for (let i = 0; i < ix.length; i++) {
            const k = ix[i] * 3;
            const dx = pa[k] - fp.hood.x;
            if (dx < 0.3 || Math.abs(pa[k + 2]) > 0.5) continue;
            const sl = (fp.hood.y - pa[k + 1]) / dx;
            if (sl < drop) drop = sl;
          }
        }
        fp.hoodDrop = Number.isFinite(drop) ? drop : 0.3;
        fp.bumper = bumperPoint(spec, geo.body);
      } else {
        // No mesh (tests, a car being swapped): points from the spec.
        const e = spec.eye;
        fp.cab = null;
        fp.eye = e && Number.isFinite(e.x) ? { x: e.x, y: e.y, z: e.z } : { x: spec.length * 0.2 - 1.05, y: spec.height * 0.81, z: -spec.width * 0.215 };
        fp.hood = { x: spec.length * 0.2, y: fp.eye.y, z: 0 };
        fp.hoodDrop = 0.3;
        fp.bumper = bumperPoint(spec, null);
      }
      fp.lastY = null;
    }
    const want = mode.fp === 'cockpit' && mesh && !(v && v.spec && v.spec.body === 'bike') ? v : null;
    if (fp.att && (fp.att.vehicle !== want || fp.att.mesh !== mesh)) {
      fp.att.detach();
      fp.att = null;
    }
    if (want && !fp.att) fp.att = attachInterior(want);
  }

  // Vertical field of view (degrees) for a horizontal one at the
  // camera's aspect.
  const vfovOf = (h) => (2 * Math.atan(Math.tan((h * RAD) / 2) / Math.max(0.5, camera.aspect || 1))) / RAD;

  function stepFirst(target, dt, input) {
    const lx = input ? input.lookX || 0 : 0, ly = input ? input.lookY || 0 : 0;
    if (lx || ly) {
      fp.yaw = clamp(fp.yaw + lx * LOOK.drag, -LOOK.yawMax, LOOK.yawMax);
      fp.pitch = clamp(fp.pitch - ly * LOOK.drag, -LOOK.pitchMax, LOOK.pitchMax);
      input.lookX = 0;
      input.lookY = 0;
      fp.since = 0;
    } else if (dt > 0) {
      fp.since += dt;
    }
    const held = (input && input.lookHeld === true) || fp.since < LOOK.hold;
    if (!held && dt > 0) {
      const k = 1 - Math.exp(-dt / LOOK.ret);
      fp.yaw -= fp.yaw * k;
      fp.pitch -= fp.pitch * k;
    }
    // Head lean: forward into braking (car frame +x), a damped spring
    // kicked by the car's vertical acceleration (bumps, curbs, landings).
    if (dt > 0) {
      const wantX = clamp(-accel / 9.81, 0, 1) * FIRST.lean;
      fp.headX += (wantX - fp.headX) * (1 - Math.exp(-dt / 0.12));
      const y = target.y || 0;
      if (fp.lastY === null) { fp.lastY = y; fp.lastVY = 0; }
      const vy = (y - fp.lastY) / dt;
      const ay = clamp((vy - fp.lastVY) / dt, -80, 80);
      fp.lastY = y;
      fp.lastVY = vy;
      fp.headVY += (-fp.headY * 300 - fp.headVY * 24 - ay * 0.9) * dt;
      fp.headY = clamp(fp.headY + fp.headVY * dt, -FIRST.lean, FIRST.lean);
      if (fp.headY === FIRST.lean || fp.headY === -FIRST.lean) fp.headVY *= 0.5;
    }
  }

  // Camera at the car's eye (cockpit) or hood point, rigid on the car's
  // ground frame: the yaw and slope of the car, never its body roll, so
  // the horizon stays level.
  function placeFirst(target) {
    const p = mode.fp === 'cockpit' ? fp.eye : mode.fp === 'bumper' ? fp.bumper : fp.hood;
    const lxl = p.x + fp.headX, lyl = p.y + fp.headY, lzl = p.z;
    let cx, cy, cz, yaw, slope;
    const mesh = fp.vmesh;
    if (mesh) {
      const e = mesh.matrix.elements;
      cx = e[0] * lxl + e[4] * lyl + e[8] * lzl + e[12];
      cy = e[1] * lxl + e[5] * lyl + e[9] * lzl + e[13];
      cz = e[2] * lxl + e[6] * lyl + e[10] * lzl + e[14];
      yaw = Math.atan2(e[2], e[0]);
      slope = Math.asin(clamp(e[1], -1, 1));
    } else {
      yaw = target.heading;
      slope = 0;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      cx = target.x + c * lxl - s * lzl;
      cy = (target.y || 0) + lyl;
      cz = target.z + s * lxl + c * lzl;
    }
    // Framing pitch: the hood edge or the gauge cluster where FIRST puts it.
    let bias = 0;
    if (mode.fp === 'hood') {
      const vh = (fovOfFirst() / 2) * RAD;
      bias = Math.atan((1 - 2 * FIRST.hoodShare) * Math.tan(vh)) - Math.atan(fp.hoodDrop);
      bias = clamp(bias, FIRST.hoodPitch[0] * RAD, FIRST.hoodPitch[1] * RAD);
    }
    fp.bias = bias;
    const a = yaw + fp.yaw, pt = slope + bias + fp.pitch;
    const dx = Math.cos(a) * Math.cos(pt), dy = Math.sin(pt), dz = Math.sin(a) * Math.cos(pt);
    camera.position.set(cx, cy, cz);
    camera.lookAt(cx + dx * 10, cy + dy * 10, cz + dz * 10);
    ray.x = cx; ray.y = cy; ray.z = cz;
    ray.dx = dx; ray.dy = dy; ray.dz = dz;
    px = cx; py = cy; pz = cz;
    applyShake(Math.abs(target.speed || 0));
  }

  const fovOfFirst = () => (mode.fovH ? vfovOf(mode.fovH) : mode.baseFov);
  function fovFirst() {
    const fov = fovOfFirst();
    curFov = fov;
    if (Math.abs(fov - camera.fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  }

  function syncNear() {
    if (camera.near !== wantNear) {
      camera.near = wantNear;
      camera.updateProjectionMatrix();
    }
  }
  let heldView = -1, heldKey = ''; // the view the replay put aside (holdChase)
  const firstOn = () => !!mode.fp && modeKey === 'car';
  // On foot, the Eye view: standing eye height, own look, body hidden by the game.
  const footEyeOn = () => modeKey === 'foot' && mode.fp === 'eye';
  const eye = { yaw: 0, pitch: 0, phase: 0, init: false, out: { x: 0, y: 0, z: 0, dx: 1, dy: 0, dz: 0 } };
  let preferFirst = false;
  let carView = ''; // the car view the player picked last (by name), '' = by preferFirst
  function placeEye(target) {
    const o = footEye(target.x, target.y || 0, target.z, eye.yaw, eye.pitch, bobHeight(eye.phase, target.speed || 0, !leanOn), eye.out);
    camera.position.set(o.x, o.y, o.z);
    camera.lookAt(o.x + o.dx * 10, o.y + o.dy * 10, o.z + o.dz * 10);
    ray.x = o.x; ray.y = o.y; ray.z = o.z;
    ray.dx = o.dx; ray.dy = o.dy; ray.dz = o.dz;
    px = o.x; py = o.y; pz = o.z;
  }
  function stepEye(target, dt, input) {
    if (!eye.init) { eye.yaw = target.heading; eye.pitch = 0; eye.init = true; }
    if (input && (input.lookX || input.lookY)) {
      lookStep(eye, input.lookX, input.lookY, LOOK.drag);
      input.lookX = 0;
      input.lookY = 0;
    }
    eye.phase = bobPhase(eye.phase, target.speed || 0, dt);
  }
  // A car's chase views (Chase, Far chase): not first person, not calm, not aiming.
  // The chase distance a car's speed adds (m, core/speedsense.js). A car stays close: the curve is
  // the distance as drawn, so the follow's own lag behind a moving car (v / rate) is taken off.
  // A long body (`k` 0, shortBody) drops back as before, the lag on top.
  const carPull = (target, spd, k) => k * (speedPull(spd) - followLag(target.speed || 0, followRate(mode.follow))) + (1 - k) * speedPullTall(spd);
  const carChase = () => modeKey === 'car' && !mode.fp && !mode.calm && mode.dist > 0.5 && aim.k <= 0;

  return {
    update(target, dt, input, collision) {
      lastCol = collision || null;
      syncNear();
      if (footEyeOn()) {
        aim.k = 0;
        stepEye(target, dt, input);
        placeEye(target);
        fovFirst();
        return;
      }
      if (firstOn()) {
        if (input && (input.lookX || input.lookY)) fx.touched = true;
        aim.k = 0;
        syncFirst(target.vehicle || null);
        updateFeel(target, dt);
        stepFirst(target, dt, input);
        camHeading = target.heading;
        orbitYaw = 0;
        orbitPitch = 0;
        placeFirst(target);
        fovFirst();
        if (fp.att) fp.att.update(target.vehicle);
        return;
      }
      // Ease the aim view in and out (AIM.ease seconds).
      if (input && (input.lookX || input.lookY)) fx.touched = true;
      if (dt > 0) aim.k = clamp(aim.k + (aim.on ? dt : -dt) / AIM.ease, 0, 1);
      if (aim.on && input && (input.lookX || input.lookY)) {
        // Aiming: the drag turns the aim itself (slower over a target).
        if (!aim.holdDrag) {
          const g = AIM.drag * aim.dragScale;
          aim.yaw = angleDiff(aim.yaw + input.lookX * g, 0);
          aim.pitch = clamp(aim.pitch - input.lookY * g, AIM.pitchMin, AIM.pitchMax);
        }
        input.lookX = 0;
        input.lookY = 0;
        sinceDrag = 0;
      } else if (modeKey === 'tank' && input && (input.lookX || input.lookY)) {
        if (!tankAim.holdDrag) {
          const g = AIM.drag * tankAim.dragScale;
          tankAim.yaw = angleDiff(tankAim.yaw + input.lookX * g, 0);
          tankAim.pitch = clamp(tankAim.pitch - input.lookY * g, TANK_AIM.pitchMin, TANK_AIM.pitchMax);
        }
        input.lookX = 0;
        input.lookY = 0;
        sinceDrag = 0;
      } else if (input && (input.lookX || input.lookY)) {
        orbitYaw += input.lookX * 0.006;
        orbitPitch = clamp(orbitPitch + input.lookY * 0.01, Math.min(0, -mode.height + 0.6), 6);
        input.lookX = 0;
        input.lookY = 0;
        sinceDrag = 0;
      } else {
        sinceDrag += dt;
      }
      orbitYaw = angleDiff(orbitYaw, 0);
      const spd = Math.abs(target.speed || 0);
      // After ~2 s without drag while moving, ease back behind.
      if (sinceDrag > 2 && spd > 1.5 && !aim.holdOrbit) {
        const k = Math.min(1, 1.5 * dt);
        orbitYaw -= orbitYaw * k;
        orbitPitch -= orbitPitch * k;
      }
      // Heading spring, faster at speed. Only follow while moving forward
      // or standing, so reversing does not swing the camera around.
      const rate = (1.5 + Math.min(spd, 60) * 0.12) * mode.turn;
      if (aim.k > 0) {
        // The chase view waits behind the aim, so leaving it is seamless.
        camHeading = aim.yaw;
        orbitYaw = 0;
        orbitPitch = 0;
      } else if (modeKey === 'car' && mode.dist > 0.5 && (target.speed || 0) > -2) {
        // Chase views: a fixed lag, so the car's yaw shows (0.12 s times the
        // car class's camLag, core/feelprofile.js: a heavy truck swings wider).
        // The calm views keep their whole lag; the others shed part of it at speed (camLagShare).
        const tv = target.vehicle, lagK = (tv && tv.feel && tv.feel.camLag > 0 ? tv.feel.camLag : 1) * (mode.lag || 1) * (mode.calm ? 1 : camLagShare(spd));
        // In a slide (the power slide or the handbrake's) the camera looks
        // between the nose and the way the car is going (SLIDE_CAM of the
        // slide off the nose), so the road ahead stays in view.
        // Real handling (entities/vehicle.js REAL) has no asked slide: its
        // slide is the real one, the nose off the way the car is going.
        const sl = tv && tv.slide ? tv.slide : tv && tv.aR && spd > 3 ? clamp(angleDiff(target.heading, Math.atan2(tv.vz, tv.vx)), -1, 1) : 0;
        const diff = angleDiff(target.heading - SLIDE_CAM * sl, camHeading);
        const step = diff * (1 - Math.exp(-Math.max(0, dt) / (LEAN.yawLag * lagK)));
        // Back behind a car that has stopped reversing: a turn, not a whip.
        if (revHeld) { revHeld = false; catching = true; }
        if (catching && Math.abs(diff) < SWING.done) catching = false;
        camHeading += catching ? swingStep(step, dt, pulling) : step;
      } else if ((target.speed || 0) > -2 || modeKey === 'tank') {
        camHeading += angleDiff(target.heading, camHeading) * Math.min(1, rate * dt);
      } else if (modeKey === 'car') revHeld = true;
      camHeading = angleDiff(camHeading, 0);
      const ks = Math.min(1, 3 * dt);
      camPitch += (clamp((target.pitch || 0) * mode.pitchShare, -0.6, 0.6) - camPitch) * ks;
      camRoll += (clamp((target.roll || 0) * mode.rollShare, -0.35, 0.35) - camRoll) * ks;
      updateFeel(target, dt);
      // Speed sense: the chase views drop back and sink with speed (exact for any frame length).
      const cc = carChase(), ksp = dt > 0 ? 1 - Math.exp(-dt / SPEED_SENSE.ease) : 0;
      // Weight: the view hangs back as the car pulls away and closes in as it
      // dives under the brakes (ACCEL_PULL m per m/s^2, capped; off with Reduce motion).
      const aPull = cc && leanOn ? clamp(accel * ACCEL_PULL.k, -ACCEL_PULL.max, ACCEL_PULL.max) : 0;
      const low = cc ? lowBody(target) : 0;
      spPull += ((cc ? carPull(target, spd, shortBody(target)) + aPull : 0) - spPull) * ksp;
      spDrop += ((cc ? speedDrop(spd) * low : 0) - spDrop) * ksp;
      place(target, dt, collision, false);
      updateFov(spd, dt, false, target.boost);
    },
    // `collision`: the world the camera is in now. Left out, the world of the last update
    // is used: wrong when the cut is between worlds (out of a shop's room onto the street:
    // the room's walls were asked, the camera stood behind the shop front and was pulled in
    // in one move a few frames later).
    snap(target, collision) {
      if (collision !== undefined) lastCol = collision || null;
      camHeading = target.heading;
      revHeld = false;
      catching = false;
      camPitch = clamp((target.pitch || 0) * mode.pitchShare, -0.6, 0.6);
      camRoll = clamp((target.roll || 0) * mode.rollShare, -0.35, 0.35);
      orbitYaw = 0;
      orbitPitch = 0;
      sinceDrag = 99;
      lastHeading = null;
      turnLook = 0;
      steerLook = 0;
      leanRoll = 0;
      leanPitch = 0;
      accel = 0;
      fovKick = 0;
      trauma = 0;
      aim.on = false;
      aim.k = 0;
      syncNear();
      if (footEyeOn()) {
        eye.yaw = target.heading; eye.pitch = 0; eye.init = true;
        placeEye(target);
        fovFirst();
        return;
      }
      if (firstOn()) {
        syncFirst(target.vehicle || null);
        fp.yaw = 0; fp.pitch = 0; fp.headX = 0; fp.headY = 0; fp.headVY = 0; fp.lastY = null;
        placeFirst(target);
        fovFirst();
        if (fp.att) fp.att.update(target.vehicle);
        return;
      }
      // The last world seen by update: a snap beside a tower pulls in too.
      const cc = carChase(), sp0 = Math.abs(target.speed || 0);
      const low = cc ? lowBody(target) : 0;
      spPull = cc ? carPull(target, sp0, shortBody(target)) : 0;
      spDrop = cc ? speedDrop(sp0) * low : 0;
      place(target, 0, lastCol, true);
      updateFov(Math.abs(target.speed || 0), 0, true, target.boost);
    },
    setMode(m) {
      modeKey = MODES[m] ? m : 'car';
      // The saved choice: first person where the kind has it, else chase.
      const list = VIEWS[modeKey] || VIEWS.car;
      const fi = list.findIndex((v) => v.first);
      const ci = modeKey === 'car' && carView ? list.findIndex((v) => v.name === carView) : -1;
      if (ci >= 0) viewIdx.car = ci;
      else if (fi >= 0 && (preferFirst || viewIdx[modeKey] === fi)) viewIdx[modeKey] = preferFirst ? fi : 0;
      eye.init = false;
      applyMode();
      if (modeKey !== 'foot') setAim(false, true);
    },
    // Aim view on or off (foot only). Turning it on starts the aim where
    // the camera already looks (level), so nothing jumps.
    setAim,
    aim,
    ray,
    tankAim,
    fx,
    // Where the view points now, as yaw (heading convention).
    viewYaw: () => Math.atan2(ray.dz, ray.dx),
    // The VIEW button: next camera view for the current kind of craft.
    // Returns the new view's name for a toast.
    cycleView() {
      const list = VIEWS[modeKey] || VIEWS.car;
      if (heldView >= 0 && heldKey === modeKey) { viewIdx[modeKey] = heldView; heldView = -1; }
      backIdx[modeKey] = viewIdx[modeKey];
      viewIdx[modeKey] = (viewIdx[modeKey] + 1) % list.length;
      const v = list[viewIdx[modeKey]];
      preferFirst = !!v.first;
      if (modeKey === 'car') carView = v.name;
      eye.init = false;
      applyMode();
      orbitYaw = 0;
      orbitPitch = 0;
      return viewName;
    },
    // The VIEW button held (ui/touch.js, the view ring): this view of the kind by name, saved like a
    // cycled one. Returns the view's name, or '' when the kind has no such view.
    pickView(name) {
      const list = VIEWS[modeKey] || VIEWS.car;
      const i = list.findIndex((v) => v.name === name);
      if (i < 0) return '';
      if (heldView >= 0 && heldKey === modeKey) heldView = -1;
      if (i === viewIdx[modeKey] && viewName === name) return viewName;
      backIdx[modeKey] = viewIdx[modeKey];
      viewIdx[modeKey] = i;
      preferFirst = !!list[i].first;
      if (modeKey === 'car') carView = name;
      eye.init = false;
      applyMode();
      orbitYaw = 0;
      orbitPitch = 0;
      return viewName;
    },
    // VIEW tapped (owner 2026-12-23: seven taps round a car's views was no way to get one back): the
    // view the kind was on before this one, so a tap goes back and forth between the player's last two.
    // With none before (a new session), from Chase to the kind's first-person view (the tank: its
    // Gunner), from any other view to Chase. The ring (pickView) reaches the rest. Returns the name.
    swapView() {
      const list = VIEWS[modeKey] || VIEWS.car;
      if (heldView >= 0 && heldKey === modeKey) { viewIdx[modeKey] = heldView; heldView = -1; }
      const cur = viewIdx[modeKey] % list.length;
      let to = backIdx[modeKey];
      if (!(to >= 0 && to < list.length) || to === cur) {
        const fi = list.findIndex((v) => v.first);
        to = cur !== 0 ? 0 : fi > 0 ? fi : list.length - 1;
      }
      if (to === cur) return viewName;
      backIdx[modeKey] = cur;
      viewIdx[modeKey] = to;
      preferFirst = !!list[to].first;
      if (modeKey === 'car') carView = list[to].name;
      eye.init = false;
      applyMode();
      orbitYaw = 0;
      orbitPitch = 0;
      return viewName;
    },
    // The view a tap on VIEW would go to now (the ring's middle names it), '' when it would stay.
    swapName() {
      const list = VIEWS[modeKey] || VIEWS.car;
      const cur = viewIdx[modeKey] % list.length;
      let to = backIdx[modeKey];
      if (!(to >= 0 && to < list.length) || to === cur) {
        const fi = list.findIndex((v) => v.first);
        to = cur !== 0 ? 0 : fi > 0 ? fi : list.length - 1;
      }
      return to === cur ? '' : list[to].name;
    },
    // The one VIEW button: Chase and the kind's first-person view. Kinds
    // without one (tank) stay on Chase. Returns the view's name.
    toggleFirst() {
      const list = VIEWS[modeKey] || VIEWS.car;
      const fi = list.findIndex((v) => v.first);
      if (fi < 0) return viewName;
      viewIdx[modeKey] = toggleIndex(viewIdx[modeKey], fi);
      preferFirst = viewIdx[modeKey] === fi;
      eye.init = false;
      applyMode();
      orbitYaw = 0;
      orbitPitch = 0;
      return viewName;
    },
    // The replay (0.48.3): the kind's Chase view while it plays when the
    // view now is first person (the body is hidden and the cockpit sits on
    // the camera there); false lets go and brings the view back. Returns
    // true when it switched.
    holdChase(on) {
      if (on) {
        if (heldView >= 0 || !(firstOn() || footEyeOn())) return false;
        heldView = viewIdx[modeKey];
        heldKey = modeKey;
        viewIdx[modeKey] = 0;
        applyMode();
        return true;
      }
      if (heldView < 0) return false;
      if (heldKey === modeKey) {
        viewIdx[modeKey] = heldView;
        applyMode();
      }
      heldView = -1;
      return true;
    },
    setPreferFirst(on) { preferFirst = !!on; },
    // The car's saved view by name (settings.carView); '' or unknown: by preferFirst.
    setCarView(name) { carView = typeof name === 'string' && VIEWS.car.some((v) => v.name === name) ? name : ''; },
    getCarView: () => carView,
    // The names the VIEW button goes through for the kind now.
    viewNames: () => (VIEWS[modeKey] || VIEWS.car).map((v) => v.name),
    getPreferFirst: () => preferFirst,
    getView() {
      return viewName;
    },
    // First person (Hood or Cockpit in a car): true while it is the view.
    isFirstPerson: () => firstOn() || footEyeOn(),
    // The first-person state for tests and the UI test: look (degrees),
    // the eye and hood points (car local), the framing pitch (degrees),
    // the attached interior (or null).
    getFirst: () => ({
      view: firstOn() ? mode.fp : null, yawDeg: fp.yaw / RAD, pitchDeg: fp.pitch / RAD, biasDeg: (fp.bias || 0) / RAD,
      eye: fp.eye, hood: fp.hood, head: { x: fp.headX, y: fp.headY }, interior: fp.att, near: camera.near, cab: fp.cab,
    }),
    // Pick a view by name (tests, the UI test). Returns false if the kind has none.
    setView(name) {
      const list = VIEWS[modeKey] || VIEWS.car;
      const i = list.findIndex((v) => v.name === name);
      if (i < 0) return false;
      viewIdx[modeKey] = i;
      applyMode();
      orbitYaw = 0;
      orbitPitch = 0;
      return true;
    },
    // Car lean (roll into turns, pitch under braking) on or off; the
    // limits are LEAN. Reduced motion starts it off.
    setLean(on) {
      leanOn = !!on;
      if (!leanOn) { leanRoll = 0; leanPitch = 0; }
    },
    // Current follow heading (rad) and lean (degrees), for tests and the HUD.
    getSpeedSense: () => ({ pull: spPull, drop: spDrop, dist: curDist, fov: curFov }),
    getLean: () => ({ on: leanOn, heading: camHeading, rollDeg: leanRoll / RAD, pitchDeg: leanPitch / RAD, yawRate: yawRateEst, lookDeg: steerLook / RAD }),
    // Impact shake: strength is the closing speed in m/s.
    kick(strength) {
      if (!(strength > 1.5)) return;
      trauma = Math.min(1, trauma + Math.min(0.85, (strength - 1.5) / 18));
    },
    // 0 turns shakes off, 1 is normal (clamped to 0..1.5).
    setShake(scale) {
      shakeScale = clamp(+scale || 0, 0, 1.5);
    },
  };
}
