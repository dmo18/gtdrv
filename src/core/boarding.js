// Getting in and out, seen (D 2026-12-30: "Real animation now"). Before,
// one frame showed the player standing by the car and the next seated.
//
// The rule of play does not change: ENTER and EXIT still take effect in the
// same step, so the player drives off or runs at once (a chase, a mission,
// the opening and the pull-over are never held up). This module is only the
// picture of it: where the figure is and how it is posed for the fraction of
// a second after the press. Pure math, no three.js, no DOM.
//
// Everything is in the craft's own frame, in meters: x forward, y up, z to
// the right (the driver's door of a car is at negative z). The figure goes
// between three points:
//   outside  where the player stood (in) or stands now (out, moved by the player),
//   door     just outside the door, level with the seat (cars only),
//   seat     the seated figure's origin.
// `w`, the insideness, runs 0 (outside) to 1 (seated); getting out plays it
// backwards. Bikes, boats, aircraft and a car left over its hood or trunk
// have no door: the figure goes straight between outside and seat in a hop.

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const sstep = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export const BOARD = Object.freeze({
  RUN: 7, // m/s: the dash to the door
  RUN_MAX_S: 0.3, // the dash never takes longer (a press from 3.2 m away)
  IN_S: 0.36, // door to seat
  OUT_S: 0.34, // seat to door
  OUT_WALK_S: 0.14, // door to where the player stands
  CROSS_S: 0.12, // more when the seat is across the cabin (a blocked driver's door)
  OVER_MIN_S: 0.36, // no door: a hop onto a saddle, over a gunwale, into a cockpit
  OVER_MAX_S: 0.6,
  DOOR_GAP: 0.42, // m outside the body side
  DOOR_T: 0.12, // the door's swing, each way
  DOOR_OPEN: 1.05, // rad, fully open
  HOP: 0.16, // m: the arc of a hop on
  CLIMB: 0.6, // m: the arc over a hood or a trunk
  FAR: 6, // m: further than this is a rescue, not a step (swam to shore)
});

export const BOARD_NONE = 0, BOARD_IN = 1, BOARD_OUT = 2;

/** The one boarding state of the player (reused, never reallocated). */
export function createBoarding() {
  return {
    mode: BOARD_NONE, t: 0, dur: 0, fd: 0, uA: 0, // fd: the figure's own part of dur (the door shuts after it)
    car: null, fig: false, // fig: the seated figure of the craft is the one shown (else the walker's own body)
    door: false, cross: false, side: -1, arc: 0, sit: 1,
    pre: false, // the door already stands open (a carjack pulled it open)
    ox: 0, oy: 0, oz: 0, dx: 0, dz: 0, sx: 0, sy: 0, sz: 0, // oy: the ground outside, craft frame (a dock over a boat's waterline)
    yaw: 0, // the figure's heading outside, relative to the craft
  };
}

function setDoor(B, halfW) {
  // Level with the seat, a little ahead of it (the legs go in first).
  B.dx = B.sx + 0.05;
  B.dz = B.side * (halfW + BOARD.DOOR_GAP);
  B.cross = B.side * B.sz < -0.1;
}

/**
 * Begin getting in. `ox, oz` where the player stands and `yaw` the way they
 * face, `sx, sy, sz` the seat, all in the craft's frame; `halfW` half its
 * width; `door` true for a car body with doors; `sit` 1 seated, 0 on their
 * feet (a standing helm). Returns false (and plays nothing) from too far.
 */
export function planEnter(B, car, ox, oz, yaw, sx, sy, sz, halfW, door, sit = 1) {
  B.mode = BOARD_NONE;
  B.car = null;
  const far = Math.hypot(ox - sx, oz - sz);
  if (!(far < BOARD.FAR)) return false;
  B.mode = BOARD_IN;
  B.car = car;
  B.pre = false;
  B.t = 0;
  B.oy = 0;
  B.ox = ox; B.oz = oz; B.sx = sx; B.sy = sy; B.sz = sz;
  B.sit = sit;
  B.door = !!door;
  B.cross = false;
  if (B.door) {
    // The door on the player's side; from behind or ahead of the car, the seat's own.
    B.side = Math.abs(oz) > halfW * 0.6 ? (oz < 0 ? -1 : 1) : sz > 0.1 ? 1 : -1;
    setDoor(B, halfW);
    const run = Math.min(BOARD.RUN_MAX_S, Math.hypot(B.dx - ox, B.dz - oz) / BOARD.RUN);
    const seat = BOARD.IN_S + (B.cross ? BOARD.CROSS_S : 0);
    B.fd = run + seat;
    B.dur = B.fd + BOARD.DOOR_T * 0.8; // seated, then the door shuts
    B.uA = run / B.fd;
    B.arc = 0;
    B.yaw = Math.atan2(B.dz - oz, B.dx - ox);
  } else {
    B.side = oz < 0 ? -1 : 1;
    B.dur = B.fd = Math.max(BOARD.OVER_MIN_S, Math.min(BOARD.OVER_MAX_S, 0.26 + far / BOARD.RUN));
    B.uA = 0;
    B.arc = BOARD.HOP;
    B.yaw = Math.atan2(sz - oz, sx - ox);
  }
  // Already at the door: face the way they faced, not a direction made of noise.
  if (far < 0.05 || (B.door && Math.hypot(B.dx - ox, B.dz - oz) < 0.25)) B.yaw = yaw;
  return true;
}

/**
 * Begin getting out to `ox, oz` (the exit spot, craft frame). `halfL` half
 * the craft's length: a car left over its hood or trunk (both sides blocked)
 * is climbed out of. Returns false from too far (a rescue to the shore).
 */
export function planExit(B, car, ox, oz, sx, sy, sz, halfW, halfL, door, sit = 1) {
  B.mode = BOARD_NONE;
  B.car = null;
  if (!(Math.hypot(ox - sx, oz - sz) < BOARD.FAR)) return false;
  B.mode = BOARD_OUT;
  B.car = car;
  B.t = 0;
  B.oy = 0;
  B.ox = ox; B.oz = oz; B.sx = sx; B.sy = sy; B.sz = sz;
  B.sit = sit;
  B.yaw = 0;
  B.side = oz < 0 ? -1 : 1;
  B.cross = false;
  B.door = !!door && Math.abs(oz) > halfW && Math.abs(ox) < halfL;
  if (B.door) {
    setDoor(B, halfW);
    B.dur = B.fd = BOARD.OUT_S + BOARD.OUT_WALK_S + (B.cross ? BOARD.CROSS_S : 0);
    B.uA = BOARD.OUT_WALK_S / B.dur;
    B.arc = 0;
  } else {
    B.dur = B.fd = door ? BOARD.OVER_MAX_S : 0.42;
    B.uA = 0;
    B.arc = door ? BOARD.CLIMB : BOARD.HOP;
  }
  return true;
}

/** Getting out: the player has moved; `ox, oz` is where they stand now (craft frame). */
export function moveOutside(B, ox, oz) {
  B.ox = ox;
  B.oz = oz;
}

/** One fixed step. Returns true on the step the move ends. */
export function stepBoarding(B, dt) {
  if (B.mode === BOARD_NONE) return false;
  B.t += dt;
  if (B.t < B.dur) return false;
  B.mode = BOARD_NONE;
  B.car = null;
  return true;
}

export function stopBoarding(B) {
  B.mode = BOARD_NONE;
  B.car = null;
}

/** A pose record for boardingPose. */
export function makeBoardPose() {
  return { x: 0, y: 0, z: 0, face: 0, sit: 0, crouch: 0, hands: 0, run: 0, door: 0, side: -1, w: 0 };
}

/**
 * The figure at `t` seconds into the move (the state's own clock plus the
 * drawn fraction of a step), written into `out`:
 *   x, y, z  the figure's origin in the craft's frame
 *   face     0 facing as outside (B.yaw, or the walker's own heading), 1 facing the craft's way
 *   sit      weight of the seated pose, crouch of the duck through the door
 *   hands    0 hands free, 1 on the wheel or the bars
 *   run      1 while it dashes
 *   door     0 shut to 1 open, on side `side`
 *   w        insideness 0..1
 */
export function boardingPose(B, t, out) {
  const u = B.fd > 0 ? clamp01(t / B.fd) : 1;
  const w = B.mode === BOARD_OUT ? 1 - u : u;
  out.w = w;
  out.side = B.side;
  if (!B.door) {
    const e = w * w * (3 - 2 * w);
    out.x = B.ox + (B.sx - B.ox) * e;
    out.z = B.oz + (B.sz - B.oz) * e;
    out.y = B.oy + (B.sy - B.oy) * e + B.arc * Math.sin(Math.PI * w);
    out.face = sstep(0.15, 0.75, w);
    out.sit = B.sit * sstep(0.45, 0.95, w);
    out.crouch = Math.sin(Math.PI * w) * 0.45;
    out.hands = sstep(0.7, 1, w);
    out.run = w < 0.3 ? 1 : 0;
    out.door = 0;
    return out;
  }
  if (w < B.uA) {
    const a = w / B.uA;
    out.x = B.ox + (B.dx - B.ox) * a;
    out.z = B.oz + (B.dz - B.oz) * a;
    out.y = B.oy;
    out.face = 0.5 * sstep(0.5, 1, a);
    out.sit = 0;
    out.crouch = 0.3 * a * a;
    out.hands = 0;
    out.run = 1;
  } else {
    const b = B.uA < 1 ? (w - B.uA) / (1 - B.uA) : 1;
    const e = b * b * (3 - 2 * b);
    out.x = B.dx + (B.sx - B.dx) * e;
    out.z = B.dz + (B.sz - B.dz) * e;
    out.y = B.oy + (B.sy - B.oy) * e;
    out.face = 0.5 + 0.5 * sstep(0, 0.45, b);
    out.sit = B.sit * sstep(0.25, 0.9, b);
    out.crouch = 0.3 + 0.55 * Math.sin(Math.PI * Math.min(1, b * 1.15)) - 0.3 * b;
    if (out.crouch < 0) out.crouch = 0;
    out.hands = sstep(0.65, 1, b);
    out.run = 0;
  }
  // The door swings open ahead of the figure and shuts behind it.
  const T = BOARD.DOOR_T;
  if (B.mode === BOARD_IN) {
    const at = Math.max(0, B.uA * B.fd - T);
    out.door = (B.pre ? 1 : sstep(at, at + T, t)) * (1 - sstep(B.dur - T, B.dur, t));
  } else {
    out.door = sstep(0, T, t) * (1 - sstep(B.dur - T, B.dur, t));
  }
  return out;
}
