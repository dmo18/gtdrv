// Walk-in places (docs/DESIGN_SB.md D2): what the three South Beach shops
// sell, what a panel shows and what a purchase does to the wallet. Prices
// live in core/wallet.js; nothing here knows three.js or the DOM, so it
// all runs in node tests.
//
//   showroom  a car and one of 12 paints; the car is delivered at the door
//   gear      weapons, through the wallet's own Shop panel (one buy flow)
//   clothing  outfits for the player's body
//
// Armor is not sold: the player on foot has health only (the walker's hp);
// no armor value is read by the damage rules, so there is nothing to sell.
import { VEHICLE_SPECS } from '../entities/vehicle.js';
import { WEAPON_IDS } from './weapons.js';
import { PAINTS } from './custom.js';
import {
  PRICES, priceOf, carKey, outfitKey, weaponKey, isFree, owns, buy, balance, BUY_OK, BUY_OWNED, BUY_POOR,
} from './wallet.js';

export const SHOP_IDS = ['showroom', 'gear', 'clothing'];
// Invented names; one greeting line each (the HUD's caption line shows about 34 letters).
export const SHOPS = {
  showroom: { id: 'showroom', name: 'Coral Motors', greeting: 'Welcome. Pick a car and a color.', counter: 'Tap ENTER: choose a car', title: 'CORAL MOTORS' },
  gear: { id: 'gear', name: 'Tidewater Gear', greeting: 'Welcome. Weapons are on the wall.', counter: 'Tap ENTER: see the weapons', title: 'TIDEWATER GEAR' },
  clothing: { id: 'clothing', name: 'Seagrape Threads', greeting: 'Welcome. Try on what you like.', counter: 'Tap ENTER: see the outfits', title: 'SEAGRAPE THREADS' },
};
export const GREETING_MAX = 34;
export const ARMOR_SOLD = false; // see the note at the top

// The 12 showroom paints: [name, color] (the first 12 of the free paint list).
export const CAR_PAINTS = PAINTS.slice(0, 12);

// Cars on sale, cheapest first: every `car-` price in the wallet table.
export const CAR_IDS = Object.keys(PRICES).filter((k) => k.startsWith('car-')).map((k) => k.slice(4))
  .filter((id) => Object.prototype.hasOwnProperty.call(VEHICLE_SPECS, id))
  .sort((a, b) => PRICES[carKey(a)] - PRICES[carKey(b)] || (a < b ? -1 : 1));

// Outfits: the colors and cut of the player's body (render/personmesh.js
// palette fields). `street` is what a new game wears; it is free.
export const OUTFITS = [
  { id: 'street', name: 'Street', look: { shirt: 0xe2733a, trousers: 0x2b3440, outfit: 'tee', hairStyle: 'short' } },
  { id: 'beach', name: 'Beach day', look: { shirt: 0x38b6a6, trousers: 0xf3ead8, outfit: 'tank', legs: 'shorts', hairStyle: 'short' } },
  { id: 'deco', name: 'Deco pastel', look: { shirt: 0xf4b6c8, trousers: 0xf2f0e6, outfit: 'tee', hairStyle: 'cap', hat: 0x8fd6cf } },
  { id: 'night', name: 'Night out', look: { shirt: 0x16181d, trousers: 0x1f2026, outfit: 'jacket', inner: 0xb03a5e, hairStyle: 'short' } },
  { id: 'track', name: 'Track suit', look: { shirt: 0xc21f1f, trousers: 0xc21f1f, outfit: 'hoodie', hairStyle: 'cap', hat: 0xf0f0ee } },
  { id: 'linen', name: 'Linen', look: { shirt: 0xf2efe4, trousers: 0xc9b48a, outfit: 'long', hairStyle: 'cap', hat: 0xd8c79a } },
  { id: 'gala', name: 'Gala suit', look: { shirt: 0x1f2a44, trousers: 0x1f2a44, outfit: 'jacket', inner: 0xf4f4f0, hairStyle: 'short' } },
];
const OUTFIT_BY_ID = Object.fromEntries(OUTFITS.map((o) => [o.id, o]));
export const outfitOf = (id) => OUTFIT_BY_ID[id] || OUTFIT_BY_ID.street;
// The player's own skin and hair never change with the clothes.
export const PLAYER_BASE = { skin: 0xc68e62, hair: 0x2a1c14 };
/** The person palette for an outfit id (an unknown id reads as the street clothes). */
export const outfitLook = (id) => ({ ...PLAYER_BASE, ...outfitOf(id).look });

const fmt = (n) => Math.floor(n).toLocaleString('en-US');

/** Everything a shop sells: [{ key, id, name, price }]. */
export function shopItems(shopId) {
  if (shopId === 'showroom') return CAR_IDS.map((id) => ({ key: carKey(id), id, name: VEHICLE_SPECS[id].label, price: priceOf(carKey(id)) }));
  if (shopId === 'clothing') return OUTFITS.map((o) => ({ key: outfitKey(o.id), id: o.id, name: o.name, price: priceOf(outfitKey(o.id)) }));
  if (shopId === 'gear') return WEAPON_IDS.filter((id) => !isFree(weaponKey(id))).map((id) => ({ key: weaponKey(id), id, name: id, price: priceOf(weaponKey(id)) }));
  return [];
}

export const paintIndex = (i) => (Number.isInteger(i) && i >= 0 && i < CAR_PAINTS.length ? i : 0);

/**
 * Buy (or take delivery again of) a car in a paint. Returns
 * { result, charged, spec, color }: result is a wallet BUY_ code; a car
 * already owned is delivered again for nothing (result 'owned').
 * `deliver` is true when a car should be put at the door.
 */
export function carDeal(w, total, specId, paint) {
  const key = carKey(specId);
  const out = { result: 'unknown', charged: 0, spec: specId, color: CAR_PAINTS[paintIndex(paint)][1], deliver: false };
  if (!CAR_IDS.includes(specId)) return out;
  const before = balance(w, total);
  out.result = buy(w, total, key);
  out.charged = before - balance(w, total);
  out.deliver = out.result === BUY_OK || out.result === BUY_OWNED;
  return out;
}

/**
 * Buy an outfit (once) and put it on; an owned one is just put on.
 * Returns { result, charged, worn }.
 */
export function outfitDeal(w, total, id) {
  const out = { result: 'unknown', charged: 0, worn: false };
  if (!OUTFIT_BY_ID[id]) return out;
  const before = balance(w, total);
  out.result = buy(w, total, outfitKey(id));
  out.charged = before - balance(w, total);
  if (out.result === BUY_OK || out.result === BUY_OWNED) {
    w.outfit = id === 'street' ? '' : id;
    out.worn = true;
  }
  return out;
}
/** The outfit id worn now. */
export const wornOutfit = (w) => (w && typeof w.outfit === 'string' && OUTFIT_BY_ID[w.outfit] && owns(w, outfitKey(w.outfit)) ? w.outfit : 'street');

/**
 * What a buy panel shows for a shop: title, balance text, one line per
 * item (state text, flags), the action button and a message.
 * `sel` is the picked item id ('' = none), `paint` the picked paint.
 */
export function panelView(shopId, w, total, sel = '', paint = 0) {
  const b = balance(w, total);
  const items = shopItems(shopId);
  const worn = wornOutfit(w);
  const lines = items.map((it) => {
    const owned = owns(w, it.key);
    const on = shopId === 'clothing' && it.id === worn;
    return { id: it.id, name: it.name, price: it.price, owned, on, poor: !owned && it.price > b, picked: it.id === sel, state: on ? 'WEARING' : owned ? 'OWNED' : fmt(it.price) };
  });
  const cur = lines.find((l) => l.picked) || null;
  const action = { label: 'BUY', enabled: false };
  let message = shopId === 'showroom' ? 'Pick a car, then a color' : 'Pick an outfit';
  if (cur) {
    const paintName = shopId === 'showroom' ? ' in ' + CAR_PAINTS[paintIndex(paint)][0] : '';
    if (cur.owned) {
      action.label = shopId === 'showroom' ? 'DELIVER' : 'WEAR';
      action.enabled = !cur.on;
      message = cur.on ? 'You are wearing ' + cur.name : shopId === 'showroom' ? cur.name + paintName + ': yours, brought to the door for free' : cur.name + ' is yours';
    } else if (cur.poor) {
      action.label = 'BUY';
      message = 'Not enough points for ' + cur.name + ' (' + fmt(cur.price) + ')';
    } else {
      action.label = 'BUY ' + fmt(cur.price);
      action.enabled = true;
      message = cur.name + paintName + ' for ' + fmt(cur.price) + ' points';
    }
  }
  return { title: SHOPS[shopId] ? SHOPS[shopId].title : '', balance: b, balanceText: fmt(b) + ' POINTS', lines, action, message, paints: shopId === 'showroom' ? CAR_PAINTS : null, paint: paintIndex(paint) };
}

export { BUY_OK, BUY_OWNED, BUY_POOR };
