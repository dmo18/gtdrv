// How AI traffic drives at real speeds (docs/DESIGN_SB.md 2.5, item C2).
// Pure: no three.js, no DOM, no allocation per call. The numbers live in
// core/realfeel.js (TRAFFIC, limitMph, cruiseMs); this file turns them into
// per-driver values and the throttle limit that holds a car to its
// pull-away rate.
import { TRAFFIC, cruiseMs, mphToMs } from './realfeel.js';

// A driver's seeded factor times the limit: 0.90 to 1.08 (never more than
// 5 mph over, cruiseMs). `u` is a draw in 0..1 from the seeded rng.
export const driverFactor = (u) => TRAFFIC.factor[0] + u * (TRAFFIC.factor[1] - TRAFFIC.factor[0]);

// Cruise speed (m/s) of a driver with `factor` on an edge: the map's mph
// tag (edge.mph) when present, else by name and class (realfeel.limitMph).
export const edgeCruise = (edge, factor) => cruiseMs(edge, factor);

// Spread over the drivers by their id (no random draw, so the sequence of
// the seeded rng stays as it was): a number in 0..1.
export const idUnit = (id, salt) => ((Math.imul((id | 0) ^ salt, 2654435761) >>> 8) & 0xffff) / 0xffff;

// Pull-away rate 1.5 to 2.5 m/s2, braking 2.5 to 3.5, turn speed 9 to 13 mph.
export const driverAccel = (id) => TRAFFIC.accel[0] + idUnit(id, 0x51ed) * (TRAFFIC.accel[1] - TRAFFIC.accel[0]);
export const driverBrake = (id) => TRAFFIC.brake[0] + idUnit(id, 0x2b7c) * (TRAFFIC.brake[1] - TRAFFIC.brake[0]);
export const driverTurn = (id) => mphToMs(TRAFFIC.turnMph[0] + idUnit(id, 0x9a3d) * (TRAFFIC.turnMph[1] - TRAFFIC.turnMph[0]));

// Throttle limiter: `st` is { acc, cap } (caller-owned). Each step it learns
// the car's real acceleration (smoothed) and moves the throttle cap so the
// car pulls away at `want` m/s2 rather than at the engine's full rate.
export const createAccelLimit = () => ({ acc: 0, cap: 1, lastSp: 0 });
export function stepAccelLimit(st, sp, throttle, want, dt) {
  const a = (sp - st.lastSp) / dt;
  st.lastSp = sp;
  st.acc += (a - st.acc) * Math.min(1, dt * 6);
  st.cap += (want - st.acc) * dt * 0.8;
  if (st.cap < 0.08) st.cap = 0.08;
  else if (st.cap > 1) st.cap = 1;
  return throttle < st.cap ? throttle : st.cap;
}
