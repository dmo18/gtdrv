// Street locks on premium cars (owner request 2026-12-25: "you can steal
// cars that are very nice for free; you are supposed to buy them first").
// Pure rules, no three.js, no DOM.
//
// A premium model the player does not own cannot be taken off the street:
// not from a parking spot and not from its driver. Ordinary cars are stolen
// as before. Only cars the street itself put there are locked (the parked
// car system and traffic mark them `streetCar`): a car a mission, a job, a
// garage, the showroom or the saved session hands the player is never
// locked, so nothing a player already has is taken away.
import { PRICES, carPrice, priceOf, carKey, owns, isFree } from './wallet.js';
import { isRewardCarKey } from './rewardcars.js';

// The line: a car priced at 80 minutes of play or more (Merlin, Harbor
// Patrol, Redtail, Ember 428, Voltline GT, Outlaw 728, Kestrel, Vesper GT),
// and the three achievement cars, which have no price at all. A free car
// (the Keyrunner since it became the starter) is never premium, whatever
// its list price.
export const PREMIUM_MINUTES = 80;
export const PREMIUM_PRICE = carPrice(PREMIUM_MINUTES); // the price of an 80 minute car (core/wallet.js carPrice)

export const isPremiumCar = (specId) => {
  const key = carKey(specId);
  return isRewardCarKey(key) || (priceOf(key) >= PREMIUM_PRICE && !isFree(key));
};

/** Every premium model id, dearest last (tests and the docs read it). */
export const PREMIUM_CARS = Object.keys(PRICES).filter((k) => k.startsWith('car-') && PRICES[k] >= PREMIUM_PRICE && !isFree(k))
  .sort((a, b) => PRICES[a] - PRICES[b] || (a < b ? -1 : 1)).map((k) => k.slice(4));

/**
 * Is this craft shut to the player? `w` is the wallet (core/wallet.js).
 * With no wallet (a test world without a save) nothing is locked.
 */
export function streetLocked(v, w) {
  // `shoved`: a drawn parked car that a ram turned into a real one (systems/parked.js shoveStatic).
  if (!v || (v.streetCar !== true && v.shoved !== true) || !v.spec || !w) return false;
  if (v.kind !== 'car' && v.kind !== 'bike') return false;
  return isPremiumCar(v.spec.id) && !owns(w, carKey(v.spec.id));
}

/** The prompt strip's line beside a locked car. */
export const lockPrompt = (label) => 'Locked: ' + label;

/**
 * How the car is had, one short line for a phone. `facts`: { onSale (the
 * showroom sells it), gift (the mission that gives it, '' for none), earn
 * (an achievement car's own goal line, '' for none) }.
 */
export function lockHow(specId, facts = null) {
  const f = facts || {};
  const key = carKey(specId);
  if (isRewardCarKey(key)) return f.earn ? String(f.earn) : 'Earn it in South Beach';
  if (f.gift) return 'Win it in ' + f.gift;
  if (f.onSale) return 'Buy it at Coral Motors: ' + priceOf(key).toLocaleString('en-US') + ' points';
  return 'Not for sale yet';
}
