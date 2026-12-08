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

/**
 * The camera's distance after dt. cur: the distance now, want: the free
 * distance asked for, roomFor: seconds `want` has been over `cur` without a
 * break (zoomRoom keeps it).
 */
export function zoomStep(cur, want, dt, roomFor = Infinity) {
  if (!(dt > 0) || want === cur) return cur;
  if (want < cur) {
    const gap = cur - want, cap = Math.min(ZOOM.inMax * dt, ZOOM.stepMax), least = ZOOM.inMin * dt;
    let step = gap * (1 - Math.exp(-ZOOM.inRate * dt));
    if (step < least) step = least < gap ? least : gap;
    return cur - (step < cap ? step : cap);
  }
  if (!(roomFor >= ZOOM.hold)) return cur;
  const gap = want - cur, cap = Math.min(ZOOM.outMax * dt, ZOOM.stepMax);
  const step = gap * (1 - Math.exp(-ZOOM.outRate * dt));
  return cur + (step < cap ? step : cap);
}

/** The distance a blocker at `hit` m on a fan line `phi` rad off the view line allows. */
export function fanLimit(hit, phi) {
  const off = (phi < 0 ? -phi : phi) - ZOOM.fanStep;
  return off > 0 ? hit + ZOOM.fanK * off : hit;
}

/** The hold clock for zoomStep: seconds `want` has been over `cur` without a break, after dt more. */
export function zoomRoom(roomFor, cur, want, dt) {
  return want > cur + 0.01 ? roomFor + dt : 0;
}
