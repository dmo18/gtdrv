// Car damage that stays, and paying to repair it (D 2026-12-30: "your car
// needs to get damaged, so you have to pay to repair it").
//
// Damage is kept per car model in progress.wear.cars as a share 0..MAX_WEAR
// of the model's health, for the models the player owns. Every car of an
// owned model the player drives wears that damage (the same rule the look
// follows, systems/custom.js), so a fresh delivery, a garage, Respawn, a
// reload or another car of the model on the street never repairs it. A car
// the player does not own (stolen, lent, a mission's) is not tracked: it is
// as it stands, and it is the free way back to a working car.
//
// A damaged car always drives: power falls with damage (powerShare, at most
// POWER_LOSS), never to a stop. Repairs: points (always offered, offline),
// an optional rewarded video that gives the same full repair, the first
// repair of a save for nothing, and a free patch-up when the player cannot
// pay (back to PATCH_TO, on a cooldown) so nobody is stuck in a wreck.
// Pure: runs in node tests.

export const MAX_WEAR = 0.85; // the crash floor of the default mode (systems/combat.js CRASH_FLOOR) is 15 percent health
export const FINE_BELOW = 0.03; // less damage than this reads as fine and costs nothing (light bumps)
// A full repair costs a share of the model's price, between two bounds:
// 800 points for the starter and cheap cars (the fuel tank costs 500),
// 2,400 for the dearest (D 2026-12-30 on the card: "Make repairs dearer",
// double the first proposal). Typical play earns 300 to 500 points a minute.
export const PRICE_SHARE = 0.02, PRICE_MIN = 800, PRICE_MAX = 2400;
export const FREE_REPAIRS = 1; // the first repair of a save is on the house (it teaches the loop)
export const PATCH_TO = 0.5; // damage left after the free patch-up
export const PATCH_COOLDOWN_S = 300; // simulated seconds between free patch-ups
export const WARN_AT = [0.5, 0.75]; // a toast as damage rises past each
// Power: full down to POWER_FROM health, then falling in a line to
// 1 - POWER_LOSS at POWER_TO health and below (it was one step: 15 percent
// less under 30 percent health).
export const POWER_FROM = 0.6, POWER_TO = 0.15, POWER_LOSS = 0.25;
export const MAX_CARS = 64;

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/** The engine's share of its power at health share `hf` (0..1). */
export function powerShare(hf) {
  if (!(hf < POWER_FROM)) return 1;
  return 1 - POWER_LOSS * clamp((POWER_FROM - hf) / (POWER_FROM - POWER_TO), 0, 1);
}

export function defaultWear() {
  // cars: damage by model id; free: free repairs left; patchT: simulated seconds until the next free patch-up.
  return { cars: {}, free: FREE_REPAIRS, patchT: 0 };
}

/** Hostile input reads as no damage (an older save never had any: every car starts whole). */
export function sanitizeWear(raw) {
  const w = defaultWear();
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return w;
  if (raw.cars !== null && typeof raw.cars === 'object' && !Array.isArray(raw.cars)) {
    let n = 0;
    for (const id of Object.keys(raw.cars)) {
      if (n >= MAX_CARS) break;
      const d = raw.cars[id];
      if (!/^[a-z0-9-]{1,40}$/.test(id) || !isNum(d) || !(d > 0)) continue;
      w.cars[id] = clamp(d, 0, MAX_WEAR);
      n++;
    }
  }
  if (Number.isInteger(raw.free)) w.free = clamp(raw.free, 0, FREE_REPAIRS);
  if (isNum(raw.patchT)) w.patchT = clamp(raw.patchT, 0, PATCH_COOLDOWN_S);
  return w;
}

/** Damage of model `id` (0 = whole). */
export const wearOf = (w, id) => (w && own(w.cars, id) && isNum(w.cars[id]) ? clamp(w.cars[id], 0, MAX_WEAR) : 0);
export function setWear(w, id, d) {
  const v = clamp(isNum(d) ? d : 0, 0, MAX_WEAR);
  if (v > 0) w.cars[id] = v;
  else delete w.cars[id];
}

/** The free patch-up's cooldown runs on every step. */
export function stepWear(w, dt) {
  if (isNum(dt) && dt > 0 && w.patchT > 0) w.patchT = Math.max(0, w.patchT - dt);
}

/** The damage mark crossed by going from `before` to `after`, or 0. */
export function crossedWarn(before, after) {
  for (let i = WARN_AT.length - 1; i >= 0; i--) if (before < WARN_AT[i] && after >= WARN_AT[i]) return WARN_AT[i];
  return 0;
}

/** Whole percent of the car that is fine (100 = no damage). */
export const conditionPercent = (d) => Math.round((1 - clamp(isNum(d) ? d : 0, 0, 1)) * 100);

/** A full repair of a whole wreck of a model that sells for `carPrice` points. */
export const fullPrice = (carPrice) => clamp(Math.round((isNum(carPrice) ? carPrice : 0) * PRICE_SHARE), PRICE_MIN, PRICE_MAX);
/** Points to repair damage `d` (0 when fine): by the damage and the car's price, in tens. */
export function repairPrice(d, carPrice) {
  if (!(d >= FINE_BELOW)) return 0;
  return Math.max(10, Math.ceil(clamp(d, 0, 1) * fullPrice(carPrice) / 10) * 10);
}

/**
 * The free patch-up is the safety net, not a free repair: only for a badly
 * damaged car (more than PATCH_TO), off cooldown, when the player cannot pay
 * (`canPay`), and it leaves PATCH_TO damage.
 */
export const patchReady = (w, d, canPay = false) => d > PATCH_TO && !(w.patchT > 0) && !canPay;
