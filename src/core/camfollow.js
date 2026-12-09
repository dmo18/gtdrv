// The chase camera's follow, exact for any frame length (0.16.1 glitch A).
// Pure: no three.js, no DOM, no allocation.
//
// Before, the camera eased toward its spot behind the car by a share
// k = min(1, rate * dt) of the gap each drawn frame. Behind a car at a
// steady speed v that settles at a gap of v * (1 - rate * dt) / rate, which
// depends on the frame length: 1.14 m at 38 mph on 16.7 ms frames, 0.71 m on
// 33 ms frames, nothing at all on a frame of 83 ms or more. Every long frame
// pulled the camera up to the car and the next short ones let it fall back,
// so on the screen the car jumped back and ahead by up to 1.1 m at 38 mph
// (1.8 m at 60 mph) whenever the phone missed a frame.
//
// followStep is the exact answer of x' = rate * (target - x) for a target
// that moved in a straight line from t0 to t1 during dt: the gap behind a
// steady target is v / rate whatever the frame length, and two frames of
// dt / 2 give the same place as one of dt.

/** The follow rate that keeps the old 60 frames a second gap: rate / (1 - rate / 60). */
export function followRate(rate) {
  return rate < 55 ? rate / (1 - rate / 60) : 660;
}

/** Where a follower at x is after dt, chasing a target that went from t0 to t1. */
export function followStep(x, t0, t1, rate, dt) {
  if (!(dt > 0) || !(rate > 0)) return x;
  const a = rate * dt;
  const e = Math.exp(-a);
  const c = a > 1e-6 ? (1 - e) / a : 1;
  return t1 - (t1 - t0) * c - (t0 - x) * e;
}

// The chase camera's pull-in (0.19.x, the owner's flight recorder: camera
// jumps of 1.9 to 2.5 ft at 2 to 3 mph beside a hotel wall). Before, the
// distance behind the car was set to the free length of the view line at
// once whenever something stood in it, so a wall corner, a palm trunk or a
// lamp post that came into the line moved the camera up to 5 m in one frame
// (1 m on screen after the follow spring), and it flickered while the edge
// went in and out of the line.
//
// zoomStep eases the distance both ways and never faster than a cap:
//   in   toward a nearer `want` at ZOOM.inRate a second, at most ZOOM.inMax m/s
//        (0.2 m in a 60 Hz frame) and at least ZOOM.inMin m/s, so it gets
//        there in a finite time and not by an endless tail; never more
//        than ZOOM.stepMax m in one frame however long the frame (under
//        the flight recorder's CAM_JUMP_M, so a missed frame is no jump);
//   out  only after there has been room for more for ZOOM.hold s without a
//        break (the hysteresis: an edge that leaves the line and comes
//        back does not pump the camera), then at ZOOM.outRate a second, at
//        most ZOOM.outMax m/s.
// fanLimit is what lets the ease finish in time: the camera looks along a
// fan of lines to both sides of its own, and a blocker `phi` rad off the
// line already limits the distance: to its own distance on the nearest
// fan line (it may be anywhere between that line and the view line), and
// to ZOOM.fanK m more for each further rad. So the pull-in starts before a
// corner reaches the line and is done when it does (up to a swing of
// inMax / fanK = 1 rad/s).
export const ZOOM = {
  inRate: 12, inMax: 12, inMin: 1.5, stepMax: 0.4, outRate: 2, outMax: 6, hold: 0.3,
  fanStep: 0.14, fanN: 4, fanK: 12,
  thin: 0.45, // round posts under this radius (m) never pull the camera in
};

// The travel lead. A target that carries its camera sideways (a car backing up fast while
// the camera stays where it was, a helicopter sliding) brings the camera's line to a
// building's corner at the target's speed: the free distance drops by meters from one
// frame to the next, and no ease can follow a step (the 2 hour soak: 1.44 m in one frame,
// backing up at 20 mph). So the line is also looked at from where the target will be, at
// n times up to t seconds ahead, and the time it is first blocked is narrowed down
// (`fine` halvings). A line with h m free that will be blocked in tau seconds lets the
// camera be h plus what the ease covers in that time (leadLimit): the wanted distance
// then comes in steadily, which zoomStep follows exactly (its lead).
export const LEAD = { t: 0.5, n: 5, fine: 3, min: 2, max: 90, every: 0.3 }; // every: m between the points looked at along a line
export function leadLimit(h, tau, inMax = ZOOM.inMax) {
  return h + inMax * 0.9 * (tau > 0 ? tau : 0);
}

/**
 * The camera's distance after dt. cur: the distance now, want: the free
 * distance asked for, roomFor: seconds `want` has been over `cur` without a
 * break (zoomRoom keeps it), lead: how far `want` came in since the last
 * frame (0: not known).
 */
export function zoomStep(cur, want, dt, roomFor = Infinity, lead = 0) {
  if (!(dt > 0) || want === cur) return cur;
  if (want < cur) {
    const gap = cur - want, cap = Math.min(ZOOM.inMax * dt, ZOOM.stepMax), least = ZOOM.inMin * dt;
    let step = gap * (1 - Math.exp(-ZOOM.inRate * dt));
    if (step < least) step = least < gap ? least : gap;
    // lead: how far `want` came in since the last frame. The rate alone
    // trails a distance that shrinks steadily by its speed / inRate (0.75 m
    // backing up at 20 mph toward a wall: the eased point got into the wall
    // and the last resort moved it 1.1 m at once, the 2 hour soak), so the
    // step is at least what `want` just did, within the same caps.
    if (lead > step) step = lead < gap ? lead : gap;
    return cur - (step < cap ? step : cap);
  }
  if (!(roomFor >= ZOOM.hold)) return cur;
  const gap = want - cur, cap = Math.min(ZOOM.outMax * dt, ZOOM.stepMax);
  const step = gap * (1 - Math.exp(-ZOOM.outRate * dt));
  return cur + (step < cap ? step : cap);
}

/** The distance a blocker at `hit` m on a fan line `phi` rad off the view line allows. */
export function fanLimit(hit, phi, k = ZOOM.fanK) {
  const off = (phi < 0 ? -phi : phi) - ZOOM.fanStep;
  return off > 0 ? hit + k * off : hit;
}

// The fan's allowance for a camera that swings at `w` rad/s (the burn-in,
// docs/BURNIN.md): fanK m per rad is right up to a swing of inMax / fanK =
// 1 rad/s. Faster, a blocker `phi` off the line is on it in phi / w s, and
// the ease gets only inMax * phi / w m done by then, so the allowance is
// that (with a fifth to spare). At rest and in slow turns it is fanK.
export function fanReach(w) {
  const a = w < 0 ? -w : w;
  if (!(a * ZOOM.fanK > ZOOM.inMax * 0.8)) return ZOOM.fanK;
  return (ZOOM.inMax * 0.8) / a;
}

// The camera's swing back behind a car that has stopped reversing (the
// burn-in): while a car backs up faster than 2 m/s the camera does not
// follow its heading (render/chasecam.js), so it can stand far off the
// car's line, and when the car slowed it caught up by the chase view's
// 0.12 s lag: a half turn in a quarter second, up to 12.9 rad/s, into
// whatever stood beside the car (a jump of up to 1.4 m in 31 of 72 swings
// beside the hotels of Collins Avenue). The catch-up turns at most
// SWING.rate rad/s until it is within SWING.done rad of the car's heading,
// and SWING.slow rad/s while the camera is still pulling in: the fan sees
// 0.56 rad to the side, which at 2.4 rad/s is 0.23 s, too short for a
// pull-in of 3 m; at 0.8 rad/s (under inMax / fanK) the ease is done in time.
export const SWING = { rate: 2.4, slow: 0.8, done: 0.06 };
/** The heading step of this frame during the catch-up: `step` rad asked for, at most SWING.rate * dt (SWING.slow * dt while `pulling` in). */
export function swingStep(step, dt, pulling = false) {
  const cap = (pulling ? SWING.slow : SWING.rate) * (dt > 0 ? dt : 0);
  return step > cap ? cap : step < -cap ? -cap : step;
}

/** The hold clock for zoomStep: seconds `want` has been over `cur` without a break, after dt more. */
export function zoomRoom(roomFor, cur, want, dt) {
  return want > cur + 0.01 ? roomFor + dt : 0;
}

// The height a craft is drawn at between two steps, and the height the
// camera follows (the burn-in, docs/BURNIN.md). A car's height before the
// step was never kept (only x, z and the heading were; boats, aircraft and
// tanks keep their own), so `py` stood at 0 and the camera's target in a
// jump or on a ramp was alpha * y: on a 120 Hz screen, which draws two
// frames a step, the height the camera followed and looked at went to half
// the car's height and back every other frame (1.3 m at the top of the
// Ocean Drive Kicker), and a long frame after short ones moved the camera
// 2.5 ft up at once. keepShown is called for every craft before its step
// (game.js); shownY is the height between the two.
export function keepShown(v) {
  v.px = v.x;
  v.pz = v.z;
  v.py = Number.isFinite(v.y) ? v.y : 0;
  v.pheading = v.heading;
}
export function shownY(v, alpha) {
  const y = Number.isFinite(v.y) ? v.y : 0;
  // A sleeping craft is not stepped, so its height before the step is not kept: it stands at its own.
  return !v.asleep && Number.isFinite(v.py) ? v.py + (y - v.py) * alpha : y;
}
