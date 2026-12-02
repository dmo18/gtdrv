// First-person view math (pure: no three.js, no DOM). The eye pose on foot,
// walking head bob, the steering-wheel grip points the hands sit on, and the
// view toggle. Functions write into a caller-owned `out`, so the camera
// loop allocates nothing.

export const EYE_HEIGHT = 1.62; // m above the ground, standing
export const BOB = { amp: 0.035, rate: 0.95, maxSpeed: 6 }; // m; radians per meter walked over pi; speed cap m/s
const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

/** Walking phase after moving `speed` m/s for `dt` s (radians, wrapped). */
export function bobPhase(phase, speed, dt) {
  const p = phase + Math.min(Math.abs(speed), BOB.maxSpeed) * dt * BOB.rate * Math.PI;
  return p > TAU ? p - TAU : p;
}

/** Vertical head bob in meters: 0 at rest, 0 when motion is reduced. */
export function bobHeight(phase, speed, reduce) {
  if (reduce) return 0;
  const k = Math.min(1, Math.abs(speed) / 2);
  return Math.sin(phase * 2) * BOB.amp * k;
}

/**
 * Eye point and look direction on foot: x, z, ground y, yaw (heading
 * convention: 0 faces +x, grows toward +z) and pitch (up positive).
 * out: { x, y, z, dx, dy, dz }.
 */
export function footEye(x, groundY, z, yaw, pitch, bob, out) {
  const cp = Math.cos(pitch);
  out.x = x;
  out.y = groundY + EYE_HEIGHT + bob;
  out.z = z;
  out.dx = Math.cos(yaw) * cp;
  out.dy = Math.sin(pitch);
  out.dz = Math.sin(yaw) * cp;
  return out;
}

/** A look drag applied to state.yaw and state.pitch (radians); pitch clamped to +-limit. */
export function lookStep(state, dx, dy, drag, limit = 1.2) {
  state.yaw += dx * drag;
  if (state.yaw > Math.PI) state.yaw -= TAU;
  else if (state.yaw < -Math.PI) state.yaw += TAU;
  const p = state.pitch - dy * drag;
  state.pitch = p > limit ? limit : p < -limit ? -limit : p;
  return state;
}

/**
 * Where a hand grips the rim, in the wheel's frame (xy plane, +z toward the
 * driver), for `side` -1 (left hand, 9 o'clock at rest) or +1 (right, 3
 * o'clock) and the wheel turned `wheelDeg` (positive = clockwise as the
 * driver sees it). out: { x, y }.
 */
export function gripPoint(radius, side, wheelDeg, out) {
  const a = (side < 0 ? Math.PI : 0) - wheelDeg * DEG;
  out.x = Math.cos(a) * radius;
  out.y = Math.sin(a) * radius;
  return out;
}

/** Wheel angle in degrees for a steer input of -1..1 (matches the cabin wheel). */
export const wheelDegrees = (steer, maxDeg = 90) => Math.max(-1, Math.min(1, steer || 0)) * maxDeg;

/**
 * The view button: the index of the current view and of the kind's
 * first-person view (-1 when it has none) give the next index. The button
 * goes between the first view (third person) and the first-person one.
 */
export function toggleIndex(current, firstIdx) {
  if (firstIdx < 0) return 0;
  return current === firstIdx ? 0 : firstIdx;
}

/** A saved setting read back as a strict boolean. */
export const savedFirst = (settings) => !!settings && settings.firstPerson === true;
