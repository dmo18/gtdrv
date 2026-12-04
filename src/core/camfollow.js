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
