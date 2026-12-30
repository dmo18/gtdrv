// The next goal (D 2026-12-30, from how other games keep players: a long
// goal that always feels close). What the player is saving toward, said in
// one line where a session pauses: the cheapest car on sale that is not
// owned yet, how many points are still missing, and the garage count.
// Pure: runs in node tests.
import { priceOf, balance, owns, carKey, STARTER_CARS } from './wallet.js';
import { CAR_IDS, EARNED_CARS } from './shopstock.js';
import { VEHICLE_SPECS } from '../entities/vehicle.js';

const fmt = (n) => Math.floor(n).toLocaleString('en-US');
const label = (id) => (VEHICLE_SPECS[id] && (VEHICLE_SPECS[id].label || VEHICLE_SPECS[id].name)) || id;

/**
 * { owned, of, next: { id, name, price, short } | null, text } for a wallet
 * and the lifetime score. `owned` and `of` count every car a player can
 * have: the free starters, the cars on sale and the three earned ones.
 * `short` is 0 when the next car can be bought now.
 */
export function nextGoal(w, total = 0, out = { owned: 0, of: 0, next: null, text: '' }) {
  const ids = [];
  for (const k of STARTER_CARS) { const id = k.slice(4); if (VEHICLE_SPECS[id] && !ids.includes(id)) ids.push(id); }
  for (const id of CAR_IDS) if (!ids.includes(id)) ids.push(id);
  for (const id of EARNED_CARS) if (!ids.includes(id)) ids.push(id);
  let owned = 0;
  for (const id of ids) if (w && owns(w, carKey(id))) owned++;
  out.owned = owned;
  out.of = ids.length;
  out.next = null;
  const bal = w ? balance(w, total) : 0;
  for (const id of CAR_IDS) { // cheapest first
    const key = carKey(id);
    if (w && owns(w, key)) continue;
    const price = priceOf(key); // the weekly special's price when it is this car
    out.next = { id, name: label(id), price, short: Math.max(0, price - bal) };
    break;
  }
  const garage = 'Garage ' + owned + ' of ' + ids.length;
  if (!out.next) out.text = garage + (owned >= ids.length ? ': complete' : ': the rest are earned, not bought');
  else if (out.next.short > 0) out.text = fmt(out.next.short) + ' pts to the ' + out.next.name + '  ·  ' + garage;
  else out.text = 'You can buy the ' + out.next.name + ' now  ·  ' + garage;
  return out;
}
