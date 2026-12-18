// The player's shared fuel reserve (docs/SOUTH_BEACH_LAUNCH.md 3). One
// reserve for the player, saved in progress.fuel: every car the player
// drives (bought, delivered, found or stolen) draws from it, so changing
// or stealing a car never refills it. Boats, aircraft and the tank do not
// use it (they are rare and placed; a later pass may add their own).
//
// Measured (docs/ECONOMY.md, scripts/earn-rate.mjs): South Beach driving
// covers 550 m a minute cruising and 780 m a minute driven hard, so a 12 km
// reserve lasts about 22 and 15 minutes (the approved pilot is 15 to 20). The burn is per meter driven
// while moving, and a small idle burn while standing, so parking costs
// almost nothing.
//
// Refills: points (always offered, offline), an optional rewarded video
// that gives the same full refill, and a free emergency can when the
// reserve is empty (a quarter reserve, at most once every few simulated
// minutes) so the player is never stranded. When the reserve is empty the
// car still limps at LIMP_SPEED. Pure: runs in node tests.

export const FUEL_MAX = 100; // units: percent of a full reserve
export const FULL_RANGE_M = 12000; // m of driving on a full reserve (measured: 15 to 22 minutes)
export const BURN_PER_M = FUEL_MAX / FULL_RANGE_M;
export const IDLE_PER_S = FUEL_MAX / (90 * 60); // engine running, not moving: 90 minutes to empty
export const LIMP_SPEED = 6; // m/s an empty car can still crawl at
export const LOW_AT = [25, 10]; // percent: a toast as the reserve falls past each
// A full refill costs 500 points: about a quarter of what a casual player
// (lane cruising only, the lowest measured rate) earns on that tank, and
// about 6% for typical play, so ordinary play never needs a video.
export const POINTS_PER_UNIT = 5;
export const EMERGENCY_FILL = 25; // percent the free can gives
export const EMERGENCY_COOLDOWN_S = 300; // simulated seconds between free cans
export const MAX_STEP_M = 120; // a bigger jump in one step is a teleport, not driving

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function defaultFuel() {
  // level: what is left; canT: simulated seconds until the next free can.
  return { level: FUEL_MAX, canT: 0 };
}

/** Hostile input reads as a full reserve (an older save never had fuel). */
export function sanitizeFuel(raw) {
  const f = defaultFuel();
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return f;
  if (isNum(raw.level)) f.level = clamp(raw.level, 0, FUEL_MAX);
  if (isNum(raw.canT)) f.canT = clamp(raw.canT, 0, EMERGENCY_COOLDOWN_S);
  return f;
}

/**
 * One fixed step of the player's car: `meters` driven this step, `dt` the
 * step, `engine` true while the engine runs. Returns the level before the
 * step (the caller compares it against LOW_AT). The can cooldown runs on
 * every step, driving or not.
 */
export function burn(f, meters, dt, engine = true) {
  const before = f.level;
  if (isNum(dt) && dt > 0 && f.canT > 0) f.canT = Math.max(0, f.canT - dt);
  if (!engine || !(dt > 0)) return before;
  const m = isNum(meters) && meters > 0 && meters < MAX_STEP_M ? meters : 0;
  // Moving: the distance burn (it includes the engine); standing: the idle burn.
  f.level = Math.max(0, f.level - (m > 0.001 ? m * BURN_PER_M : dt * IDLE_PER_S));
  return before;
}

export const isEmpty = (f) => !!f && f.level <= 0;
export const percent = (f) => (f ? Math.round(clamp(f.level, 0, FUEL_MAX)) : 0);
/** The low-fuel mark crossed by going from `before` to `after`, or 0. */
export function crossedLow(before, after) {
  for (const m of LOW_AT) if (before > m && after <= m) return m;
  return 0;
}

/** Points for a full refill from where the reserve is now (0 when full). */
export function refillPrice(f) {
  return Math.ceil((FUEL_MAX - clamp(f.level, 0, FUEL_MAX)) * POINTS_PER_UNIT / 10) * 10;
}

export function fillUp(f) {
  f.level = FUEL_MAX;
}

/**
 * The free can is offered only when empty, off cooldown, and when the player
 * cannot pay for a refill (`canPay`): it is the safety net, not a free tank.
 * Without that rule a 25 percent can (3 km, about 5.4 minutes of cruising)
 * outlasted its own 5 minute cooldown, so a player could drive forever
 * without paying and never limp (scripts/econ-sim.mjs, probe canOnly).
 */
export const canReady = (f, canPay = false) => isEmpty(f) && !(f.canT > 0) && !canPay;
export function useCan(f, canPay = false) {
  if (!canReady(f, canPay)) return false;
  f.level = EMERGENCY_FILL;
  f.canT = EMERGENCY_COOLDOWN_S;
  return true;
}
