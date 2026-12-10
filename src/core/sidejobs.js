// Side jobs and wanted payoffs (docs/DESIGN_PLAY.md 3.4, 3.5 and 4, package
// 10). Pure rules, no three.js, no DOM, no clock, no randomness (the system
// passes in what its own createRng stream picked).
//
// Fare Streak (any taxi): fares back to back, each 30 to 60 s. A tip meter
// (0 to 1) rises with speed, near misses and air and falls with hits; it
// carries from fare to fare. Each fare in a row adds 10 percent to the pay.
// The streak ends when a fare times out. Its level is the fares in a row.
//
// Night Shift (a patrol car): Anchors getaway cars one after another, each
// faster and with more escorts. Stop each inside 60 s (rammed to a stop or
// wrecked, the Runaway rule of core/encounters.js). The shift ends when one
// gets away. Its level is the cars stopped.
//
// Wanted trophies: the first escape at 2, 3, 4 and 5 stars hands over a
// patrol car, the Most Wanted shirt, a SWAT truck and the tank, once each
// (core/story.js `trophy` keeps the list). An escape also pays turf in the
// district where the stars were lost: 2 per star, counted as encounter turf
// (inside its cap of 10 a district).
//
// Every function below fills objects it is given; nothing allocates.
import { RAMS_STOP, RAMS_WIN, STILL_SPEED, STILL_T, STILL_NEAR } from './encounters.js';

export const SIDE_IDS = ['fare', 'shift'];
export const SIDE_NAMES = { fare: 'Fare Streak', shift: 'Night Shift' };
// What to sit in (the phone's Odd jobs rows say it).
export const SIDE_NEEDS = { fare: 'Any taxi', shift: 'A patrol car' };
// The EXTRA button's caption in the right vehicle (at most 6 letters).
export const SIDE_BUTTON = { fare: 'FARES', shift: 'SHIFT' };
export const SIDE_SEED = 51017; // the side jobs' own createRng stream
export const OFFER_SPEED = 3; // m/s: the EXTRA button offers the job only this slow

// ---- Fare Streak ----
export const FARE_MIN_S = 30, FARE_MAX_S = 60; // each fare's clock
export const FARE_PACE = 9; // m/s of straight line distance the clock allows
export const FARE_SLACK = 12; // s added to every clock (the turns, the lights)
export const FARE_MIN_M = 200, FARE_MAX_M = 380; // straight line meters to a drop
export const FARE_R = 14; // m from the drop that counts as there
export const FARE_STOP = 1.2; // m/s: stopped at the drop
export const FARE_BASE = 120, FARE_PER_M = 0.4; // points: a fare's base pay
export const TIP_TOP = 200; // points a full tip meter pays
export const TIP_START = 0.5; // the meter when a streak starts
export const STREAK_STEP = 0.1; // each fare in a row adds 10 percent
export const TIP_SPEED_FROM = 12; // m/s: faster than this the tip rises
export const TIP_SPEED_RATE = 0.004; // per second, per m/s over TIP_SPEED_FROM
export const TIP_NEAR = 0.05; // a near miss
export const TIP_AIR_RATE = 0.2; // per second with all wheels off the ground
export const TIP_HIT = 0.1; // a hit
export const HIT_MIN = 4; // m/s of impact that counts as a hit

/** A fare's clock for a drop `meters` away (straight line), whole seconds, 30 to 60. */
export function fareLimit(meters) {
  const m = Number.isFinite(meters) && meters > 0 ? meters : 0;
  return Math.max(FARE_MIN_S, Math.min(FARE_MAX_S, Math.round(FARE_SLACK + m / FARE_PACE)));
}
/** The pay factor of a fare with `k` fares already paid in this streak (1, 1.1, 1.2, ...). */
export const streakFactor = (k) => 1 + STREAK_STEP * Math.max(0, k | 0);

/**
 * The pay of a fare: `meters` to the drop, `tip` the meter (0 to 1), `k`
 * fares already paid in the streak. Fills out { base, tip, total } (points).
 */
export function farePay(meters, tip, k, out = { base: 0, tip: 0, total: 0 }) {
  const f = streakFactor(k);
  const m = Number.isFinite(meters) && meters > 0 ? meters : 0;
  const t = Number.isFinite(tip) ? Math.max(0, Math.min(1, tip)) : 0;
  out.base = Math.round((FARE_BASE + m * FARE_PER_M) * f);
  out.tip = Math.round(TIP_TOP * t * f);
  out.total = out.base + out.tip;
  return out;
}

/**
 * One step of the tip meter. f: { speed (m/s), near (near misses this
 * step), air (true while airborne), hits (hits this step) }. Returns the new
 * meter, 0 to 1.
 */
export function tipStep(tip, f, dt) {
  TIP_TMP.tip = tip;
  applyTip(TIP_TMP, f, dt);
  return TIP_TMP.tip;
}
const TIP_TMP = { tip: 0.5 };
// The same step on an object's `tip` in place (the fare's run, each fixed
// step): a double handed back from a call is boxed, a field written in place is not.
function applyTip(o, f, dt) {
  let t = o.tip;
  if (!(t >= 0 && t <= 1)) t = 0.5; // TIP_START (a literal: a module constant here boxed the double every step)
  const sp = Math.abs(f.speed || 0);
  if (sp > TIP_SPEED_FROM) t += (sp - TIP_SPEED_FROM) * TIP_SPEED_RATE * dt;
  if (f.near > 0) t += TIP_NEAR * f.near;
  if (f.air) t += TIP_AIR_RATE * dt;
  if (f.hits > 0) t -= TIP_HIT * f.hits;
  o.tip = t < 0 ? 0 : t > 1 ? 1 : t;
}

/** A streak's state (one, reused by the system). */
export function createFareRun() {
  return {
    on: false, n: 0, t: 0, limit: 0, meters: 0, tip: TIP_START, result: '',
    total: 0, last: { base: 0, tip: 0, total: 0 },
  };
}
export function startStreak(run) {
  run.on = true; run.n = 0; run.t = 0; run.limit = 0; run.meters = 0; run.tip = TIP_START; run.result = ''; run.total = 0;
  run.last.base = run.last.tip = run.last.total = 0;
  return run;
}
/** The next fare: a drop `meters` away. */
export function nextFare(run, meters) {
  run.t = 0;
  run.meters = Number.isFinite(meters) && meters > 0 ? meters : 0;
  run.limit = fareLimit(run.meters);
  return run;
}
/** The facts a fare step reads (one, reused). */
export function createFareFacts() {
  return { dist: Infinity, speed: 0, near: 0, air: false, hits: 0, inTaxi: true };
}
/**
 * One fixed step of the running fare. Returns '' (on its way), 'paid' (at
 * the drop: run.last holds the pay, run.n counts it) or 'timeout' (the
 * streak is over; also when the player left the taxi).
 */
export function stepFare(run, f, dt) {
  if (!run.on) return '';
  applyTip(run, f, dt);
  run.t += dt;
  if (f.inTaxi && f.dist <= FARE_R && Math.abs(f.speed) < FARE_STOP) {
    farePay(run.meters, run.tip, run.n, run.last);
    run.n++;
    run.total += run.last.total;
    return 'paid';
  }
  if (run.t >= run.limit || !f.inTaxi) {
    run.on = false;
    run.result = 'timeout';
    return 'timeout';
  }
  return '';
}

// ---- Night Shift ----
export const SHIFT_LIMIT = 60; // s to stop each getaway car
export const SHIFT_PACE0 = 1.15; // the first car's speed factor (crew driver; the flee default is 1.4)
export const SHIFT_PACE_STEP = 0.07; // each car faster than the one before
export const SHIFT_PACE_MAX = 1.75;
export const SHIFT_SPECS = ['sedan', 'muscle', 'muscle', 'sports']; // then sports from there
export const SHIFT_GONE = 300; // m from the player: it got away
export const SHIFT_PAY0 = 300, SHIFT_PAY_STEP = 150; // points per car stopped
export const SHIFT_AHEAD_MIN = 110, SHIFT_AHEAD_MAX = 200; // m from the player where a getaway car appears

/** The speed factor of getaway car `i` (0 based). */
export const shiftPace = (i) => Math.min(SHIFT_PACE_MAX, SHIFT_PACE0 + SHIFT_PACE_STEP * Math.max(0, i | 0));
/** Escort cars with getaway car `i`: 0, 1, 1, 2, 2, ... (at most 2: the crew cap). */
export const shiftEscorts = (i) => Math.min(2, Math.floor((Math.max(0, i | 0) + 1) / 2));
/** The body of getaway car `i`. */
export const shiftSpec = (i) => SHIFT_SPECS[Math.min(SHIFT_SPECS.length - 1, Math.max(0, i | 0))];
/** Points for stopping getaway car `i`. */
export const shiftPay = (i) => SHIFT_PAY0 + SHIFT_PAY_STEP * Math.max(0, i | 0);

export function createShiftRun() {
  return { on: false, n: 0, t: 0, stillT: 0, result: '', total: 0 };
}
export function startShift(run) {
  run.on = true; run.n = 0; run.t = 0; run.stillT = 0; run.result = ''; run.total = 0;
  return run;
}
/** The next getaway car is out: its clock starts. */
export function nextCar(run) { run.t = 0; run.stillT = 0; return run; }
export function createShiftFacts() {
  return { dist: 0, targetSpeed: 0, rams: 0, wrecked: false, lost: false, inPatrol: true };
}
/**
 * One fixed step of the shift. Returns '' (still running), 'stopped' (the
 * car is stopped: run.n counts it) or 'escaped' (it got away, or the player
 * left the patrol car: the shift is over).
 */
export function stepShift(run, f, dt) {
  if (!run.on) return '';
  run.t += dt;
  let stopped = !f.lost && (f.wrecked || f.rams >= RAMS_WIN);
  if (!stopped && !f.lost && f.rams >= RAMS_STOP && f.targetSpeed < STILL_SPEED && f.dist < STILL_NEAR) {
    run.stillT += dt;
    stopped = run.stillT >= STILL_T;
  } else if (!stopped) run.stillT = 0;
  if (stopped) {
    run.total += shiftPay(run.n);
    run.n++;
    return 'stopped';
  }
  if (f.lost || !f.inPatrol || f.dist > SHIFT_GONE || run.t >= SHIFT_LIMIT) {
    run.on = false;
    run.result = 'escaped';
    return 'escaped';
  }
  return '';
}

/** Whole seconds left on a clock (the prompt line changes once a second). */
export const clockLeft = (t, limit) => Math.max(0, Math.ceil(limit - t));
/** Whole seconds as "0:41". */
export const clockShort = (s) => { const t = Math.max(0, s | 0); return Math.floor(t / 60) + ':' + (t % 60 < 10 ? '0' : '') + (t % 60); };

// ---- wanted payoffs (3.4) ----
export const ESCAPE_TURF = 2; // turf per star lost
export const MOST_WANTED = 5; // the star level the Most Wanted record times
// The trophy of each star level (1 has none). Kinds: car (a safehouse bay),
// outfit (owned and worn at once), tank (on the lawn across from the hotel).
export const TROPHIES = {
  2: { id: 'trophy-patrol', kind: 'car', spec: 'police', name: 'Patrol car', where: 'in your bay' },
  3: { id: 'trophy-shirt', kind: 'outfit', outfit: 'mostwanted', name: 'Most Wanted shirt', where: 'worn' },
  4: { id: 'trophy-swat', kind: 'car', spec: 'suv', unit: 'swat', name: 'SWAT truck', where: 'in your bay' },
  5: { id: 'trophy-tank', kind: 'tank', spec: 'rustback', name: 'Tank', where: 'on the lawn' },
};
export const TROPHY_IDS = [2, 3, 4, 5].map((s) => TROPHIES[s].id);
const TROPHY_BY_ID = {};
for (const s of [2, 3, 4, 5]) TROPHY_BY_ID[TROPHIES[s].id] = TROPHIES[s];

/** The trophy of a star level, or null (1 star, bad input). */
export const trophyFor = (stars) => (Number.isInteger(stars) && Object.hasOwn(TROPHIES, stars) ? TROPHIES[stars] : null);
/** A trophy by its id ('trophy-patrol'), or null. */
export const trophyOf = (id) => (typeof id === 'string' && Object.hasOwn(TROPHY_BY_ID, id) ? TROPHY_BY_ID[id] : null);
/** Turf an escape at `stars` pays the district where it happened. */
export const escapeTurf = (stars) => ESCAPE_TURF * Math.max(0, Math.min(5, stars | 0));

/**
 * The trophy cars standing in Room 6's bays, in bay order from the last
 * bay back: the SWAT truck, then the patrol car. Fills out (cleared) with
 * trophy ids from the saved trophy list. Returns out.
 */
export function trophyCars(trophies, out = []) {
  out.length = 0;
  if (!Array.isArray(trophies)) return out;
  if (trophies.includes(4)) out.push(TROPHIES[4].id);
  if (trophies.includes(2)) out.push(TROPHIES[2].id);
  return out;
}

/** The trophy card's three lines: { title, lines: [a, b, c] } in `out`. */
export function trophyCard(stars, out = { title: '', lines: ['', '', ''] }) {
  const t = trophyFor(stars);
  out.title = stars + ' star escape';
  out.lines[0] = 'First time at ' + stars + ' stars';
  out.lines[1] = t ? 'Trophy: ' + t.name : '';
  out.lines[2] = t ? t.name + ' ' + t.where : '';
  return out;
}

// ---- the lines (prompt strip and toasts, at most 30 characters each) ----
/** "Fare 3 · 0:41 · tip 64%" (the clock text from the system). */
export function fareLine(run, clock) {
  return 'Fare ' + (run.n + 1) + ' · ' + clock + ' · tip ' + Math.round(run.tip * 100) + '%';
}
/** "Getaway 2 · 0:41" */
export function shiftLine(run, clock) {
  return 'Getaway ' + (run.n + 1) + ' · ' + clock;
}
export const PAID_LINE = 'Fare paid +';
export const STREAK_OVER = 'Streak over: ';
export const STOPPED_LINE = 'Stopped +';
export const SHIFT_OVER = 'Shift over: ';
export const NEED_LINE = { fare: 'Get in a taxi first', shift: 'Get in a patrol car first' };
export const BUSY_LINE = 'Finish what runs first';
/** "Best 4 fares" / "Best 2 cars" / "No best yet". */
export function bestLine(id, best) {
  if (!(best > 0)) return 'No best yet';
  return 'Best ' + best + (id === 'fare' ? (best === 1 ? ' fare' : ' fares') : best === 1 ? ' car' : ' cars');
}
/** Every fixed line (for the length test). */
export const sideLines = () => [
  ...Object.values(SIDE_NAMES), ...Object.values(SIDE_NEEDS), ...Object.values(NEED_LINE), BUSY_LINE,
  PAID_LINE + '9999', STREAK_OVER + '99 fares', STOPPED_LINE + '9999', SHIFT_OVER + '99 cars',
  bestLine('fare', 99), bestLine('shift', 99), ...[2, 3, 4, 5].flatMap((s) => { const c = trophyCard(s); return [c.title, ...c.lines]; }),
];
