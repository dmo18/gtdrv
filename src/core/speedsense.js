// Speed sense (docs/FEEL.md: "faster than real life, 60 mph should feel
// like about 100: camera pull back, speed lines, wind sound"). The curves
// the chase camera, the speed lines and the wind read. Pure: no three.js,
// no DOM, no allocation.
const MPH = 2.23694;
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// A car's chase views by speed (m/s in, the knots in mph):
//   fov    degrees added to the view's own field of view: nothing parked,
//          14 at 60 mph (it was 9), 22 at 120 mph and above
//   pull   meters the camera ends up further behind the car than parked,
//          the follow's own lag counted in (chasecam.js takes followLag
//          off): a little CLOSER at speed, 0.4 at 60 mph, 0.7 from 110.
//          It was 1.9 and 3.2 further back, and the follow trailed the car
//          by another 2.3 m at 77 mph: the widened view and the distance
//          together drew the car at 38 percent of its parked size at 77
//          mph, a toy far down the street (owner on 0.58.92: "going at
//          full speed feels like you're going slow"). The widening alone
//          now does the work: the street stretches past the edges while
//          the car stays close (about 75 percent of its parked size).
//   pullTall  the same for a body 23 ft (7 m) long and up, a box truck or
//          a bus, with the follow's lag on top as before: those still drop
//          back (the tailgate would fill the view); bodies from 19 ft take
//          a share of each (chasecam.js shortBody)
//   drop   meters the camera sinks (lower and more cinematic at speed):
//          0.75 at 60 mph (it was 0.55), 0.95 from 100; the ground passes
//          the bottom edge faster the lower the eye. A tall body keeps it
//          up (chasecam.js)
//   lines  0 to 1, the speed lines at the screen edges: none up to 30 mph,
//          0.6 at 60 mph, all of them at 90 mph
//   buzz   0 to 1, the camera's road buzz: none up to 45 mph, all of it
//          at 110 mph (it began at 78 mph, above what a street allows)
export const SPEED_SENSE = Object.freeze({
  fov: [[0, 0], [30, 5.5], [60, 14], [90, 19], [120, 22]],
  pull: [[15, 0], [60, -0.4], [110, -0.7]],
  pullTall: [[15, 0], [60, 1.9], [110, 3.2]],
  drop: [[10, 0], [60, 0.75], [100, 0.95]],
  lines: [[30, 0], [60, 0.6], [90, 1]],
  buzz: [[45, 0], [110, 1]],
  ease: 0.35, // s, the pull and the drop follow the speed with this lag
});
function curve(pts, mph) {
  if (!(mph > pts[0][0])) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (mph <= pts[i][0]) return pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * (mph - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]);
  }
  return pts[pts.length - 1][1];
}
const abs = (x) => (x < 0 ? -x : x);
export const speedFov = (ms) => curve(SPEED_SENSE.fov, abs(ms) * MPH);
export const speedPull = (ms) => curve(SPEED_SENSE.pull, abs(ms) * MPH);
export const speedPullTall = (ms) => curve(SPEED_SENSE.pullTall, abs(ms) * MPH);
export const speedDrop = (ms) => curve(SPEED_SENSE.drop, abs(ms) * MPH);
export const speedLines = (ms) => smooth(curve(SPEED_SENSE.lines, abs(ms) * MPH));
export const speedBuzz = (ms) => curve(SPEED_SENSE.buzz, abs(ms) * MPH);
// The gap a follow of `rate` (1/s, camfollow.js followRate) leaves behind a
// car driving forward at ms: v / rate. Nothing in reverse (the lag closes
// the view there).
export const followLag = (ms, rate) => (ms > 0 && rate > 0 ? ms / rate : 0);

// The chase views' heading lag by speed (owner 2026-12-25, "steering and
// response especially at higher speeds needs work"): the share of the lag
// kept. All of it up to 45 mph, where the car's own turn shows on screen;
// easing to CAM_LAG.share at 85 mph and above, where the camera has dropped
// back, the car is small and turns a few degrees at most, so the view
// swinging round is the only answer the player sees. A lag there only
// delays it (0.14 s for an SUV) and makes the thumb over-correct.
export const CAM_LAG = Object.freeze({ mph: [45, 85], share: 0.5 });
export function camLagShare(ms) {
  const m = abs(ms) * MPH;
  return 1 - (1 - CAM_LAG.share) * smooth((m - CAM_LAG.mph[0]) / (CAM_LAG.mph[1] - CAM_LAG.mph[0]));
}

// Wind and tire noise (systems/audio.js): the gain of the wind rush and the
// road roar by speed. The rush was 0.3 * (v / 42)^1.6 (0.14 at 60 mph); it
// now reaches 0.22 at 60 mph and 0.43 at 100 mph, so 60 sounds like 75 did.
export const WIND = Object.freeze({ gain: 0.42, ref: 44, exp: 1.3, max: 1.25 });
export function windGain(ms) {
  const k = abs(ms) / WIND.ref;
  return WIND.gain * Math.pow(k > WIND.max ? WIND.max : k, WIND.exp);
}
