// Loaned cars (owner decision, 2026-12-22): a new game plays its opening
// mission in the best car Coral Motors sells, which then goes back to the
// showroom, and the showroom lends any car on sale for a short test drive:
// the first one of each model is free, later ones cost a few points or one
// optional rewarded video (asked for in the showroom only).
//
// A loaned car is never owned, never saved and never in the garage list, so
// nothing a player owns is ever taken away. The three achievement cars
// (core/rewardcars.js) are not lent: they are not in the list of cars on sale.
// Handing a car back is never a punishment: the clock holds while the
// opening mission runs, a crash ends nothing, and when time is up the car
// only loses power until the player pulls over, where their own car waits.
// Pure: no DOM, no three.js, no clock.

/** The opening's car: the dearest car on sale (Kestrel, entities/vehicle.js `sports`). */
export const LOANER_SPEC = 'sports';
export const TEST_DRIVE_S = 120; // a showroom test drive
export const OPENING_AFTER_S = 60; // the opening's car after the mission stepped aside (the player went exploring)
export const WARN_S = 20; // "bring it back" comes this long before the end
export const STOP_SPEED = 1.5; // m/s: slower than this is pulled over
export const DUE_MAX_S = 25; // s: a car still rolling this long after time is up is handed back anyway
export const TEST_PRICE_SHARE = 0.03, TEST_PRICE_MIN = 300, TEST_PRICE_MAX = 1500; // points for a test drive: 3% of the car's price
export const MAX_FREE = 64;

export const LOAN_OPENING = 'opening', LOAN_TEST = 'test';
export const PH_NONE = 'none', PH_OUT = 'out', PH_DUE = 'due';
export const EV_WARN = 'warn', EV_DUE = 'due', EV_BACK = 'back';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * The saved record (progress.testdrive): the models whose free test drive is used, and whether the
 * opening's loan was had (it is lent once: a later new game opens in the player's own car).
 */
export const defaultTestDrives = () => ({ free: [], opened: false, kept: '' });

/** Hostile input reads as a fresh record; ids not in `carIds` (when given) are dropped. */
export function sanitizeTestDrives(raw, carIds = null) {
  const t = defaultTestDrives();
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return t;
  t.opened = raw.opened === true;
  // A test drive paid for that has not started yet (no room at the door, the app closed): owed after a reload.
  if (typeof raw.kept === 'string' && raw.kept.length <= 40 && (!carIds || carIds.includes(raw.kept))) t.kept = raw.kept;
  if (!Array.isArray(raw.free)) return t;
  for (const id of raw.free) {
    if (t.free.length >= MAX_FREE) break;
    if (typeof id !== 'string' || id.length > 40 || t.free.includes(id)) continue;
    if (carIds && !carIds.includes(id)) continue;
    t.free.push(id);
  }
  return t;
}

/** Points for a test drive of a car that costs `carPrice`. */
export function testPrice(carPrice) {
  if (!isNum(carPrice) || carPrice <= 0) return 0;
  return Math.min(TEST_PRICE_MAX, Math.max(TEST_PRICE_MIN, Math.round(carPrice * TEST_PRICE_SHARE / 100) * 100));
}

export const TEST_FREE = 'free', TEST_VIDEO = 'video', TEST_POINTS = 'points';
/**
 * What a test drive of `specId` costs now, into `out`: { mode, price }.
 * mode '' = not offered (owned, not on sale, or a loan is already out).
 * `facts`: { onSale, owned, carPrice, video (a video can play now), points (the player asked for the points price), busy }.
 */
export function testOffer(td, specId, facts, out = { mode: '', price: 0 }) {
  out.mode = '';
  out.price = 0;
  if (!facts || !facts.onSale || facts.owned || facts.busy || typeof specId !== 'string') return out;
  const price = testPrice(facts.carPrice);
  if (!(price > 0)) return out;
  out.price = price;
  if (!(td && Array.isArray(td.free) && td.free.includes(specId))) { out.mode = TEST_FREE; out.price = 0; } else if (facts.video && !facts.points) out.mode = TEST_VIDEO;
  else out.mode = TEST_POINTS;
  return out;
}

/** The free test drive of `specId` is used. */
export function useFree(td, specId) {
  if (!td || !Array.isArray(td.free) || td.free.includes(specId)) return false;
  td.free.push(specId);
  while (td.free.length > MAX_FREE) td.free.shift();
  return true;
}

/** A loan: nothing out. */
export const createLoan = () => ({ kind: '', spec: '', phase: PH_NONE, left: 0, warned: false, dueT: 0 });

/** Lend `spec` for `seconds` (the opening passes Infinity: its clock starts when the mission lets go). */
export function startLoan(loan, kind, spec, seconds) {
  loan.kind = kind;
  loan.spec = spec;
  loan.phase = PH_OUT;
  loan.left = seconds > 0 ? seconds : 0;
  loan.warned = false;
  loan.dueT = 0;
  return loan;
}

/** The time left is cut to `seconds` (never raised): the opening's mission ended or stepped aside. */
export function capLoan(loan, seconds) {
  if (loan.phase === PH_OUT && seconds < loan.left) loan.left = Math.max(0, seconds);
}

export function clearLoan(loan) {
  loan.kind = '';
  loan.spec = '';
  loan.phase = PH_NONE;
  loan.left = 0;
  loan.warned = false;
  loan.dueT = 0;
}

/**
 * One fixed step. `inCar`: the player sits in the loaned car; `speed` its
 * speed (m/s); `hold`: the opening mission is running (the clock waits and
 * stepping out ends nothing); `gone`: the car is wrecked or off the map.
 * Returns '' or one event: EV_WARN (once, WARN_S before the end), EV_DUE
 * (time is up: the car loses power) or EV_BACK (hand it back now; the loan
 * is cleared by the caller).
 */
export function stepLoan(loan, dt, inCar, speed, hold, gone) {
  if (loan.phase === PH_NONE) return '';
  if (gone) return hold ? '' : EV_BACK;
  if (loan.phase === PH_OUT) {
    if (hold) return '';
    if (!inCar) return EV_BACK; // stepped out: the car goes back
    loan.left -= dt;
    if (loan.left <= 0) {
      loan.left = 0;
      loan.phase = PH_DUE;
      loan.dueT = 0;
      if (Math.abs(speed) < STOP_SPEED) return EV_BACK; // already standing: no limp needed
      return EV_DUE;
    }
    if (!loan.warned && loan.left <= WARN_S) { loan.warned = true; return EV_WARN; }
    return '';
  }
  // Due: pulled over, stepped out, or still rolling long after.
  loan.dueT += dt;
  if (!inCar || Math.abs(speed) < STOP_SPEED || loan.dueT >= DUE_MAX_S) return EV_BACK;
  return '';
}

/** "1:05" for the seconds left. */
export function clockText(s) {
  const n = Math.max(0, Math.ceil(isNum(s) ? s : 0));
  return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
}

/** The showroom button for a test offer ({ mode, price }): its words and what a screen reader says, or null with no offer. */
export function testButton(offer, carName) {
  if (!offer || !offer.mode) return null;
  const pts = Math.floor(offer.price).toLocaleString('en-US');
  if (offer.mode === TEST_FREE) return { mode: TEST_FREE, label: 'Test drive free', say: 'Test drive the ' + carName + ' for two minutes, free' };
  if (offer.mode === TEST_VIDEO) return { mode: TEST_VIDEO, label: '\u25B6 Test drive', say: 'Watch an optional video to test drive the ' + carName + ' for two minutes' };
  return { mode: TEST_POINTS, label: 'Test drive ' + pts + ' pts', say: 'Test drive the ' + carName + ' for two minutes for ' + pts + ' points' };
}
