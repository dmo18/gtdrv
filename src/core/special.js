// The weekly special (D 2026-12-30): one car on sale is a quarter cheaper
// (core/wallet.js SPECIAL_OFF) from Monday to Sunday, a reason to look in at
// Coral Motors every week. Nothing is lost by missing one: every car stays
// on sale at its list price and comes around again. Pure: the day comes in
// as a number (core/daily.js dayKey), the week is counted from it.
import { PRICES, STARTER_CARS, carKey, carPrice } from './wallet.js';
import { CAR_IDS } from './shopstock.js';
import { validDay } from './daily.js';

// Cars that can be the special: on sale, not a starter, above the entry class
// (a quarter off a 5,000 point car is not worth a billboard). Dearest last.
export const SPECIAL_FROM = carPrice(40);
export const SPECIAL_CARS = CAR_IDS.filter((id) => !STARTER_CARS.includes(carKey(id)) && PRICES[carKey(id)] >= SPECIAL_FROM);

const DAY_MS = 86400000;
/** Days since 1970-01-01 of a yyyymmdd day key (a calendar count: no clock, no time zone). */
export const dayNumber = (day) => Math.floor(Date.UTC(Math.floor(day / 10000), Math.floor(day / 100) % 100 - 1, day % 100) / DAY_MS);
/** The week a day is in, Monday first (1970-01-01 was a Thursday). */
export const weekOf = (day) => (validDay(day) ? Math.floor((dayNumber(day) + 3) / 7) : 0);
/** Days the week still has, today included (7 on Monday, 1 on Sunday). */
export const weekDaysLeft = (day) => (validDay(day) ? 7 - ((dayNumber(day) + 3) % 7) : 0);

// A fixed shuffle step that is coprime with any list length up to 30, so every car has its week before one repeats.
const STEP = 7;
/**
 * The special of a week: the same car for everyone that week, moved on to
 * the next one in the cycle while `owned(key)` says the player has it.
 * Returns the car id, or '' when every candidate is owned or the week is 0.
 */
export function weeklySpecial(week, owned = null) {
  const n = SPECIAL_CARS.length;
  if (!n || !(week > 0)) return '';
  const step = n % STEP === 0 ? 1 : STEP;
  for (let i = 0; i < n; i++) {
    const id = SPECIAL_CARS[(week * step + i * step) % n];
    if (!owned || !owned(carKey(id))) return id;
  }
  return '';
}
