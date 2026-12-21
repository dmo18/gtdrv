// The Tuning screen's camera on the street and its rev preview. Pure rules
// (no three.js, no DOM, no wall clock), run in node tests.
//
//   camera  a finger turns the view round the car and tilts it, two fingers
//           (or the zoom buttons) move it closer; picking a part swings it to
//           the side that shows the part; walls and other cars pull it in
//   rev     hold to rev: revs climb with the car's power for its weight, sit
//           on the limiter, and fall back to idle after the button is let go

export const TUNE_CAM = {
  distMin: 4.6, distMax: 13, dist: 9.6, // m from the car's middle
  pitchMin: 0.03, pitchMax: 1.2, pitch: 0.2, // rad above the level
  drag: 0.008, // rad a CSS pixel
  step: 1.25, // a tap of a zoom button
  look: 0.35, // m over the road: under the car's middle, so the car sits above the buttons
  fov: 46,
  ease: 7, // 1/s
  gap: 0.35, // m kept off a wall
};
// Where the camera stands for a part: the angle from the car's nose (rad), the tilt.
const FRONT = [0.62, 0.2], REAR = [Math.PI - 0.62, 0.26], SIDE = [1.25, 0.1];
const FACE = { spoiler: REAR, wheels: SIDE, tires: SIDE, brakes: SIDE, susp: SIDE };
export const partFace = (part) => (Object.hasOwn(FACE, part) ? FACE[part] : FRONT);

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

export function createTuneCam() {
  return { yaw: 0, pitch: TUNE_CAM.pitch, dist: TUNE_CAM.dist, toYaw: 0, toPitch: TUNE_CAM.pitch, toDist: TUNE_CAM.dist, reach: TUNE_CAM.dist };
}
export function dragTuneCam(c, dx, dy) {
  // The finger moves the view itself: no easing behind it.
  if (Number.isFinite(dx)) c.yaw = c.toYaw = wrap(c.yaw + dx * TUNE_CAM.drag);
  if (Number.isFinite(dy)) c.pitch = c.toPitch = clamp(c.pitch + dy * TUNE_CAM.drag, TUNE_CAM.pitchMin, TUNE_CAM.pitchMax);
}
/** ratio over 1: closer. */
export function zoomTuneCam(c, ratio) {
  if (Number.isFinite(ratio) && ratio > 0) c.toDist = clamp(c.toDist / ratio, TUNE_CAM.distMin, TUNE_CAM.distMax);
}

/**
 * How far from (x, z) the view line along `yaw` stays clear, up to `dist` (m).
 * heightAt(x, z): the solid height there, or null; cars: other vehicles
 * ({ x, z, spec }), `self` left out. No allocation.
 */
export function clearReach(x, y, z, yaw, pitch, dist, heightAt, cars, self) {
  const cx = Math.cos(yaw) * Math.cos(pitch), cz = Math.sin(yaw) * Math.cos(pitch), sy = Math.sin(pitch);
  for (let d = 2.4; d <= dist + TUNE_CAM.gap; d += 0.3) {
    const px = x + cx * d, pz = z + cz * d, h = TUNE_CAM.look + sy * d;
    let hit = !!heightAt && heightAt(px, pz) > y + h - 0.2;
    if (!hit && cars && h < 2) {
      for (let i = 0; i < cars.length; i++) {
        const v = cars[i];
        if (v === self || !v || v.removed) continue;
        const dx = v.x - px, dz = v.z - pz, r = ((v.spec && v.spec.width) || 1.9) * 0.5 + 0.4;
        // Along the car's length and across it.
        const hx = Math.cos(v.heading || 0), hz = Math.sin(v.heading || 0);
        if (Math.abs(dx * hz - dz * hx) < r && Math.abs(dx * hx + dz * hz) < ((v.spec && v.spec.length) || 4.6) * 0.5 + 0.4) { hit = true; break; }
      }
    }
    if (hit) return Math.max(TUNE_CAM.distMin * 0.75, d - TUNE_CAM.gap - 0.3);
  }
  return dist;
}

/** Swing to a part; of the car's two sides, the one with more room. snap: at once. */
export function facePart(c, part, heading, roomAt, snap = false) {
  const f = partFace(part);
  const a = wrap(heading + f[0]), b = wrap(heading - f[0]);
  c.toYaw = roomAt && roomAt(b, f[1]) > roomAt(a, f[1]) + 0.5 ? b : a;
  c.toPitch = f[1];
  if (snap) { c.yaw = c.toYaw; c.pitch = c.toPitch; c.dist = c.toDist; c.reach = c.dist; }
}

/** One frame: eases to where it should be. */
export function stepTuneCam(c, dt) {
  const k = dt > 0 ? 1 - Math.exp(-TUNE_CAM.ease * Math.min(dt, 0.1)) : 0;
  c.yaw = wrap(c.yaw + wrap(c.toYaw - c.yaw) * k);
  c.pitch += (c.toPitch - c.pitch) * k;
  c.dist += (c.toDist - c.dist) * k;
}

// ---- hold to rev ----
export const REV = { top: 1, up: 1.5, down: 1.1, idle: 0.12, fade: 0.8, tail: 0.5 };
export function createRev() {
  return { active: false, held: false, car: null, rpm: REV.idle, load: 0, level: 0, pull: 1, limT: 0, tail: 0 };
}
/** pull: power for weight against a middling car (1); a stronger car's revs climb sooner. */
export const revPull = (spec) => (spec && spec.power > 0 && spec.mass > 0 ? clamp(Math.sqrt(spec.power / spec.mass / 0.075), 0.6, 2) : 1);
export function holdRev(r, car, pull) {
  if (!r.active || r.car !== car) { r.rpm = REV.idle; r.load = 0; r.level = 0; }
  r.car = car;
  r.pull = pull;
  r.active = r.held = true;
  r.tail = REV.tail;
}
export function stepRev(r, dt) {
  if (!r.active) return;
  if (r.held) {
    r.level = Math.min(1, r.level + dt * 12);
    r.rpm = Math.min(REV.top, r.rpm + REV.up * r.pull * dt);
    // The limiter: the spark cuts in and out, the revs flutter.
    let cut = false;
    if (r.rpm > 0.97) {
      r.limT += dt;
      cut = (r.limT * 14) % 1 < 0.45;
      if (cut) r.rpm -= 0.035;
    } else r.limT = 0;
    r.load = cut ? 0 : 1;
    return;
  }
  r.load = 0;
  r.rpm = Math.max(REV.idle, r.rpm - REV.down * dt);
  if (r.rpm > REV.idle) return;
  // A moment at idle, then it fades out.
  if ((r.tail -= dt) > 0) return;
  r.level = Math.max(0, r.level - dt / REV.fade);
  if (r.level <= 0) stopRev(r);
}
export function stopRev(r) {
  r.active = r.held = false;
  r.level = r.load = 0;
  r.rpm = REV.idle;
  r.car = null;
}
