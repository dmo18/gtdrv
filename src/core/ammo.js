// Ammo reserves (docs/SOUTH_BEACH_LAUNCH.md 3, docs/ECONOMY.md). The
// player's guns draw rounds from a saved reserve per weapon
// (progress.ammo): a reload moves rounds from the reserve into the
// magazine, and a one-round weapon (launcher, throwable) takes one from the
// reserve per use. NPC arms have no reserve and stay unlimited.
//
// Refills: points (always offered, offline) per weapon or for all owned
// guns, an optional rewarded video for all of them, world pickups (a
// pickup calls addRounds), and the free floor: the starter pistol's
// reserve slowly climbs back to PISTOL_FLOOR, so the player is never
// without a gun. The wrench needs nothing.
// Pure: runs in node tests.
import { WEAPONS, WEAPON_IDS } from './weapons.js';

// Rounds a full reserve holds, and the reserve a new save starts with.
export const AMMO_MAX = { pistol: 120, fizz: 60, smg: 240, scatter: 48, sticky: 8, lobber: 10 };
export const AMMO_START = { pistol: 48, fizz: 0, smg: 0, scatter: 0, sticky: 0, lobber: 0 };
// Points per round for a points refill (a full smg reserve about 2 minutes of typical play).
export const ROUND_PRICE = { pistol: 2, fizz: 6, smg: 3, scatter: 10, sticky: 60, lobber: 50 };
export const PISTOL_FLOOR = 24; // the free floor
export const FLOOR_EVERY = 10; // simulated seconds per free pistol round below the floor
export const AMMO_IDS = Object.keys(AMMO_MAX);

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

export function defaultAmmo() {
  return { ...AMMO_START, floorT: 0 };
}

/** Hostile input reads as a new reserve; values are whole rounds in range. An old save without ammo starts at AMMO_START. */
export function sanitizeAmmo(raw) {
  const a = defaultAmmo();
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return a;
  for (const id of AMMO_IDS) if (isNum(raw[id])) a[id] = Math.max(0, Math.min(AMMO_MAX[id], Math.floor(raw[id])));
  if (isNum(raw.floorT)) a.floorT = Math.max(0, Math.min(FLOOR_EVERY, raw.floorT));
  return a;
}

/** Does weapon `id` use a reserve? (A melee weapon or an unknown id does not.) */
export const usesAmmo = (id) => Object.prototype.hasOwnProperty.call(AMMO_MAX, id) && !!WEAPONS[id] && WEAPONS[id].mag > 0;

/** Rounds a reload of `id` takes from the reserve (and removes them). */
export function takeForReload(ammo, id, need) {
  if (!usesAmmo(id)) return need;
  const n = Math.max(0, Math.min(need | 0, ammo[id] | 0));
  ammo[id] -= n;
  return n;
}

/** Adds up to `n` rounds (a pickup, a refill). Returns the rounds added. */
export function addRounds(ammo, id, n) {
  if (!usesAmmo(id) || !isNum(n) || n <= 0) return 0;
  const before = ammo[id];
  ammo[id] = Math.min(AMMO_MAX[id], before + Math.floor(n));
  return ammo[id] - before;
}

/** Points to fill weapon `id`'s reserve (0 when full). */
export function refillCost(ammo, id) {
  if (!usesAmmo(id)) return 0;
  return Math.max(0, AMMO_MAX[id] - (ammo[id] | 0)) * ROUND_PRICE[id];
}

/** Points to fill every weapon in `ids` (the owned guns). */
export function refillAllCost(ammo, ids) {
  let p = 0;
  for (let i = 0; i < ids.length; i++) p += refillCost(ammo, ids[i]);
  return p;
}

export function fillAll(ammo, ids) {
  for (let i = 0; i < ids.length; i++) if (usesAmmo(ids[i])) ammo[ids[i]] = AMMO_MAX[ids[i]];
}

/** One fixed step: the free pistol floor. */
export function stepAmmo(ammo, dt) {
  if (!ammo || !(dt > 0)) return;
  if (ammo.pistol >= PISTOL_FLOOR) { ammo.floorT = 0; return; }
  ammo.floorT += dt;
  if (ammo.floorT >= FLOOR_EVERY) { ammo.floorT -= FLOOR_EVERY; ammo.pistol++; }
}

/** Every gun id that uses a reserve, in weapon order. */
export const GUN_IDS = WEAPON_IDS.filter((id) => usesAmmo(id));
