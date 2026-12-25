// Speed sense (docs/FEEL.md: "faster than real life, 60 mph should feel
// like about 100: camera pull back, speed lines, wind sound"). The curves
// the chase camera, the speed lines and the wind read. Pure: no three.js,
// no DOM, no allocation.
const MPH = 2.23694;
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// A car's chase views by speed (m/s in, the knots in mph):
//   fov    degrees added to the view's own field of view: nothing parked,
//          14 at 60 mph (it was 9), 22 at 120 mph and above
//   pull   meters the camera drops back behind the car: none up to 15 mph,
//          1.9 at 60 mph, 3.2 from 110 mph
//   drop   meters the camera sinks (lower and more cinematic at speed):
//          0.55 at 60 mph; a tall body keeps it up (chasecam.js)
//   lines  0 to 1, the speed lines at the screen edges: none up to 35 mph,
//          half at 60 mph, all of them at 100 mph
export const SPEED_SENSE = Object.freeze({
  fov: [[0, 0], [30, 5.5], [60, 14], [90, 19], [120, 22]],
  pull: [[15, 0], [60, 1.9], [110, 3.2]],
  drop: [[10, 0], [60, 0.55], [100, 0.75]],
  lines: [[35, 0], [60, 0.5], [100, 1]],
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
export const speedDrop = (ms) => curve(SPEED_SENSE.drop, abs(ms) * MPH);
export const speedLines = (ms) => smooth(curve(SPEED_SENSE.lines, abs(ms) * MPH));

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
