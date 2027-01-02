// The weekly special at work (core/special.js; D 2026-12-30): reads the
// calendar day at start and when the phone comes back to the game, picks the
// week's car and tells the wallet (core/wallet.js setSpecial), so every
// price the game shows and charges is the special's. Exposes what a sign or
// a menu needs to say about it. Runs without a DOM; the testing profile has
// no special (its wallet is unlimited).
import { dayKey } from '../core/daily.js';
import { weekOf, weekDaysLeft, weeklySpecial } from '../core/special.js';
import { setSpecial, listPrice, priceOf, owns, carKey, SPECIAL_OFF } from '../core/wallet.js';
import { VEHICLE_SPECS } from '../entities/vehicle.js';

export function createSpecial(game, now = () => new Date()) {
  const day = () => (typeof game.adDay === 'function' ? game.adDay() : dayKey(now()));
  const has = (key) => { const w = game.progress && game.progress.wallet; return !!w && owns(w, key); };
  let id = '', left = 0;
  /** Pick again (a new week, or the special was just bought). Returns the car id or ''. */
  function refresh() {
    const d = day();
    id = game.testMode ? '' : weeklySpecial(weekOf(d), has);
    left = id ? weekDaysLeft(d) : 0;
    setSpecial(id ? carKey(id) : '');
    return id;
  }
  refresh();
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  }
  // Bought: the next car in the cycle takes its place for the rest of the week.
  if (game.events && game.events.on) game.events.on('bought', (key) => { if (id && key === carKey(id)) refresh(); });
  return {
    name: 'special',
    refresh,
    /** The car id on special, '' for none. */
    get id() { return id; },
    /** The name of the car on special in the week of `d` (systems/reminders.js), '' for none. */
    nameOn(d) { const c = game.testMode ? '' : weeklySpecial(weekOf(d), has); return c && VEHICLE_SPECS[c] ? VEHICLE_SPECS[c].label : ''; },
    get carName() { return id && VEHICLE_SPECS[id] ? VEHICLE_SPECS[id].label : ''; },
    get price() { return id ? priceOf(carKey(id)) : 0; },
    get was() { return id ? listPrice(carKey(id)) : 0; },
    get percent() { return Math.round(SPECIAL_OFF * 100); },
    get daysLeft() { return left; },
  };
}
