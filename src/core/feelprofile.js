import { LAB_FLEET } from '../entities/labfleet.js';
// Feel profiles (docs/FEEL.md, owner interview 2026-12-04): how the player's
// car answers by car type, on top of the planted Arcade model of
// entities/vehicle.js. Pure data and small functions: no three.js, no DOM,
// no allocation in the per-step helpers.
//
// "Handling: mix by car type (sports twitchy, trucks heavy, muscle loose),
// arcade base, forgiving." The Arcade base stays planted (the path follows
// the thumb, the rear never steps out on its own, a full wheel turns hard at
// every speed); a profile moves the answer around that base, inside the
// bands of entities/handlingbands.js. Sim reads none of this: it keeps the
// real car's numbers, and so do AI drivers and the service vehicles.
//
// One row per class:
//   turnG     share of the base full-input lateral g from 35 mph up (the
//             steering lock at speed: more is a tighter turn on a full wheel)
//   steerK    share of the player's steering rate away from the center
//             (turn-in: more is quicker to full lock)
//   yawTau    s, lag of the yaw rate behind the steering (mass feel: more is
//             slower to rotate)
//   scrubK    share of the cornering scrub (speed lost in a hard turn)
//   rollK     share of the body roll, pitchK of the dive and squat
//   hbSlide   rad, the handbrake slide a full wheel asks for (drift angle)
//   hbRate    rad/s, how fast the tail swings out on the handbrake
//   hbRec     s, time constant of the recovery after the release (rear
//             looseness: more lets the tail hang out longer)
//   driftDeg  degrees the body turns into a hard corner under power, drawn
//             about the front axle (the tail steps out on the outside of the
//             turn). Drawn only: the path stays planted.
//   driftG    g of cornering where that starts; all of it 1 g above
//   camLag    share of the chase camera's yaw lag (heavier swings wider)
export const FEEL_CLASSES = ['everyday', 'sports', 'muscle', 'luxury', 'pursuit', 'suv', 'pickup', 'van', 'heavy', 'bus', 'service', 'bike'];
export const FEEL_LABELS = {
  everyday: 'Everyday car', sports: 'Sports car', muscle: 'Muscle car', luxury: 'Luxury car', pursuit: 'Pursuit car',
  suv: 'SUV', pickup: 'Pickup truck', van: 'Van', heavy: 'Heavy truck', bus: 'Bus', service: 'Service vehicle', bike: 'Motorcycle',
};
const row = (turnG, steerK, yawTau, scrubK, rollK, pitchK, hbSlide, hbRate, hbRec, driftDeg, driftG, camLag) => Object.freeze({
  turnG, steerK, yawTau, scrubK, rollK, pitchK, hbSlide, hbRate, hbRec, driftDeg, driftG, camLag,
});
// The base row is the planted model as it was (task GRIP): every share 1.
export const FEEL_BASE = row(1, 1, 0.04, 1, 1, 1, 0.6, 2.2, 0.12, 0, 1.2, 1);
export const FEEL = Object.freeze({
  everyday: row(1, 1, 0.04, 1, 1, 1, 0.6, 2.2, 0.12, 2, 1.3, 1),
  // Twitchy and quick to turn in: the fastest wheel, the shortest lag, the tightest full-wheel turn, flat.
  sports: row(1.04, 1.18, 0.028, 0.8, 0.7, 0.8, 0.58, 2.6, 0.1, 4, 1.4, 0.85),
  // Loose in the rear: turns in like a car, the tail comes out fast and far on the handbrake and hangs out, and steps out under power.
  muscle: row(1, 1, 0.04, 1.1, 1.1, 1.25, 0.63, 3.0, 0.2, 10, 0.9, 1.1),
  // Smooth: a slower wheel and a longer lag, soft body, almost no slide.
  luxury: row(1, 0.86, 0.05, 0.9, 1.15, 1.15, 0.56, 1.9, 0.11, 1.5, 1.4, 1.15),
  pursuit: row(1.03, 1.08, 0.034, 0.9, 0.85, 0.9, 0.6, 2.4, 0.11, 3, 1.3, 0.95),
  suv: row(1, 0.94, 0.044, 1.15, 1.15, 1.2, 0.56, 1.9, 0.13, 1, 1.4, 1.2),
  // Heavy and slower to rotate.
  pickup: row(1, 0.86, 0.05, 1.25, 1.15, 1.3, 0.56, 1.8, 0.14, 2.5, 1.2, 1.3),
  van: row(0.96, 0.82, 0.05, 1.3, 1.15, 1.3, 0.54, 1.7, 0.13, 0, 1.4, 1.3),
  heavy: row(0.95, 0.8, 0.05, 1.4, 1.15, 1.4, 0.54, 1.6, 0.12, 0, 1.4, 1.45),
  bus: row(0.95, 0.8, 0.05, 1.4, 1.15, 1.4, 0.54, 1.6, 0.12, 0, 1.4, 1.5),
  // Motorcycle: quick and lean-in. The fastest wheel and the shortest lag of
  // any class (a bike turns in the moment the bars move), the tightest
  // full-wheel turn, almost no scrub (a bike keeps its speed in a corner), a
  // big roll (the mesh leans in), a light dive, a handbrake that swings the
  // tail out quickly and brings it back at once (forgiving), and a camera
  // that keeps close behind.
  bike: row(1.05, 1.3, 0.02, 0.3, 1.6, 0.9, 0.54, 2.8, 0.08, 3, 1.4, 0.8),
  service: FEEL_BASE,
});
// The class of every car in the fleet (entities/vehicle.js VEHICLE_SPECS and
// the service vehicles). A spec may also name its own (`feel`).
export const FEEL_OF = Object.freeze({
  // Lab cars drive like their donor chassis (feel class names differ for three).
  ...Object.fromEntries(Object.entries(LAB_FLEET).map(([id, car]) => [id, { compact: 'everyday', sedan: 'luxury', police: 'pursuit' }[car.base] || car.base])),
  compact: 'everyday', midsize: 'everyday', sedan: 'everyday', taxi: 'everyday', crossover: 'everyday',
  convertible: 'luxury', nightheron: 'luxury', solstice: 'luxury',
  sports: 'sports', ghostwake: 'sports', vesper: 'sports',
  muscle: 'muscle', sunchaser: 'muscle', outlaw: 'muscle',
  police: 'pursuit',
  suv: 'suv',
  pickup: 'pickup', crewcab: 'pickup', tidewinder: 'pickup',
  minivan: 'van', van: 'van',
  truck: 'heavy', semi: 'heavy',
  schoolbus: 'bus', citybus: 'bus',
  streetbike: 'bike', sportbike: 'bike',
});
export function feelClass(spec) {
  if (!spec) return 'everyday';
  if (spec.feel && FEEL[spec.feel]) return spec.feel;
  if (spec.service) return 'service';
  return FEEL_OF[spec.id] || 'everyday';
}
/** The profile of a spec (a frozen row, never allocates). */
export function feelOf(spec) {
  return FEEL[feelClass(spec)];
}
// The power slide by class (entities/vehicle.js H.ps*; owner interview:
// "sports twitchy, trucks heavy, muscle loose"): the share of the slide a
// hard steer at speed asks for. The muscle car hangs its tail out widest,
// sports and luxury cars stay tidier, tall bodies less, the van a little,
// heavy trucks, buses, service vehicles and bikes not at all.
export const POWER_SLIDE = Object.freeze({
  everyday: 1, sports: 0.85, muscle: 1.35, luxury: 0.8, pursuit: 1, suv: 0.75, pickup: 0.85, van: 0.5,
  heavy: 0, bus: 0, service: 0, bike: 0,
});
export function powerSlideShare(spec) {
  const k = POWER_SLIDE[feelClass(spec)];
  return k === undefined ? 1 : k;
}
// The turnG share fades in between these speeds (mph): in town every car
// keeps its whole lock, so the street tests (U-turn, junction turns) hold.
export const TURN_FADE = [20, 35];
export function turnShare(profile, mph) {
  const t = mph <= TURN_FADE[0] ? 0 : mph >= TURN_FADE[1] ? 1 : (mph - TURN_FADE[0]) / (TURN_FADE[1] - TURN_FADE[0]);
  return 1 + (profile.turnG - 1) * t;
}
// The drawn drift angle (rad, unsigned) a profile asks for at `latG` g of
// cornering with the throttle at `throttle` (0 to 1) at `mph`: none under
// 15 mph or under the profile's driftG, all of it 1 g above, a third of it
// off the throttle.
const RAD = Math.PI / 180;
export const DRIFT = { minMph: 15, fullMph: 30, span: 1, coast: 0.35, rise: 5, fall: 7 };
export function driftAsk(profile, latG, throttle, mph) {
  if (!(profile.driftDeg > 0) || !(mph > DRIFT.minMph)) return 0;
  const g = latG < 0 ? -latG : latG;
  const k = (g - profile.driftG) / DRIFT.span;
  if (!(k > 0)) return 0;
  const sp = mph >= DRIFT.fullMph ? 1 : (mph - DRIFT.minMph) / (DRIFT.fullMph - DRIFT.minMph);
  const th = throttle > 1 ? 1 : throttle > 0 ? throttle : 0;
  return profile.driftDeg * RAD * (k > 1 ? 1 : k) * sp * (DRIFT.coast + (1 - DRIFT.coast) * th);
}

// ---- Crashes (docs/FEEL.md: "bouncy and forgiving; big hits dent and
// smoke; wreck only on real smashes") ----
// softMph: under this closing speed a hit costs only a share of the old
//          damage table, rising from nothing at the 11 mph floor (a bump
//          does almost nothing); from softMph up the table is as it was.
// bounce:  restitution added to the old wall bounce at a soft bump (0.2
//          falling with speed), gone by about twice bounceFade (m/s), so a
//          real smash rebounds no further than before; carBounce car on car.
// big:     closing speed (mph) of a "big hit": a puff of smoke and a dent
//          at once, whatever the health.
// smokeAt / heavyAt: share of health where the hood starts to smoke and
//          where the smoke turns black (render/effects.js).
// puffS:   s the hood steams after a big hit.
export const CRASH_FEEL = Object.freeze({
  minMph: 11, softMph: 35, softExp: 1.5,
  bounce: 0.3, bounceFade: 8, bounceMass: 2600, carBounce: 0.35,
  bigMph: 35, smokeAt: 0.35, heavyAt: 0.12, puffS: 4,
});
const MPH = 2.23694;
// The share of the old damage table a hit at closing speed c (m/s) costs:
// 0 at the 11 mph floor, 1 from softMph up.
export function softShare(c) {
  const lo = CRASH_FEEL.minMph / MPH, hi = CRASH_FEEL.softMph / MPH;
  if (!(c > lo)) return 0;
  if (c >= hi) return 1;
  return Math.pow((c - lo) / (hi - lo), CRASH_FEEL.softExp);
}
// What a hit at closing speed c leaves on the body: 'none' (a bump: no
// mark), 'scuff' (a light mark), 'dent' (a big hit: dent, steam from the
// hood for puffS seconds).
export function hitMark(c) {
  return !(c > CRASH_FEEL.minMph / MPH) ? 'none' : c >= CRASH_FEEL.bigMph / MPH ? 'dent' : 'scuff';
}
