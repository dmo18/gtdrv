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
import { PAINTS, FINISHES, paintCode } from './custom.js';
import { statRows, showColor } from './carcard.js';
import { ADVENTURE_DEFS } from '../world/adventures.js';
import { storyGift } from './story.js';
import { dressedLook } from './charlook.js';
import {
  PRICES, priceOf, specialKey, SPECIAL_OFF, carKey, outfitKey, weaponKey, isFree, owns, buy, balance, BUY_OK, BUY_OWNED, BUY_POOR,
  UNLISTED,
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
export const CAR_IDS = Object.keys(PRICES).filter((k) => k.startsWith('car-') && !UNLISTED.includes(k)).map((k) => k.slice(4))
  .filter((id) => Object.prototype.hasOwnProperty.call(VEHICLE_SPECS, id))
  .sort((a, b) => PRICES[carKey(a)] - PRICES[carKey(b)] || (a < b ? -1 : 1));
// Cars on show but never sold: earned in South Beach (adventures and story),
// shown last with what earns them; once owned, delivered free like any car.
export const EARNED_CARS = ['sunchaser', 'tidewinder', 'nightheron'].filter((id) => Object.prototype.hasOwnProperty.call(VEHICLE_SPECS, id));
export const EARNED_TEXT = 'Earn it in South Beach';
// What earns each one (owner decision 2026-12-16): only its South Beach
// adventure. No points, no videos. The showroom shows the goal and the
// player's progress toward it, read from the explore state (core/explore.js).
const GOAL_UNIT = { clue: 'marks', hidden: 'found', lookout: 'landing', tour: 'stops' };
const GOAL_HOW = { clue: 'Follow the marks', hidden: 'Find where it hides', lookout: 'Land a helicopter on the tower', tour: 'Visit every stop' };
const goalDef = (id) => ADVENTURE_DEFS.find((d) => d.reward && d.reward.car === id && d.id.startsWith('a-sb-'))
  || ADVENTURE_DEFS.find((d) => d.reward && d.reward.car === id) || null;
const bits = (v) => { let n = 0; for (let x = v >>> 0; x; x &= x - 1) n++; return n; };
/**
 * The goal of an earned car and how far the player is: { adventure, lock,
 * how, have, need, text, hint }, or null for a car that is not earned.
 * `ex` is the explore state (game.adventures.state); without it, nothing is done yet.
 * `progress` (optional) is the economy's own { have, need, text }, which wins.
 */
export function earnedGoal(id, ex = null, progress = null) {
  if (!EARNED_CARS.includes(id)) return null;
  const d = goalDef(id);
  if (!d) return { adventure: '', lock: EARNED_TEXT, how: '', have: 0, need: 1, text: 'Not started yet', hint: '' };
  const A = ex && ex.adventures ? ex.adventures : null;
  const need = d.steps.length;
  const done = !!A && Array.isArray(A.done) && A.done.includes(d.id);
  const v = A && A.step && Number.isFinite(A.step[d.id]) ? A.step[d.id] : 0;
  let have = done ? need : Math.max(0, Math.min(need, d.order === 'any' ? bits(v) : v));
  const seen = !!A && Array.isArray(A.seen) && A.seen.includes(d.id);
  const unit = GOAL_UNIT[d.kind] || 'steps';
  let text = done ? 'Done: it is yours' : have > 0 ? have + ' of ' + need + ' ' + unit : seen ? 'Started: 0 of ' + need + ' ' + unit : 'Not started yet';
  const next = done ? null : d.order === 'any' ? d.steps.find((_, k) => !(v & (1 << k))) : d.steps[have];
  // Where to look next: the next step's own clue.
  const hint = done || !next ? '' : next.clue;
  if (progress && Number.isFinite(progress.need) && progress.need > 0) {
    have = Math.max(0, Math.min(progress.need, progress.have | 0));
    // The economy's line names the adventure ("Pastel Trail: 1 of 3 steps"); the panel shows the name already.
    if (typeof progress.text === 'string' && progress.text) text = progress.text.replace(/^[^:]*:\s*/, '');
    return { adventure: progress.name || d.name, lock: progress.lock || 'Finish the ' + d.name + ' adventure', how: GOAL_HOW[d.kind] || '', have, need: progress.need, text, hint };
  }
  return { adventure: d.name, lock: 'Finish the ' + d.name + ' adventure', how: GOAL_HOW[d.kind] || '', have, need, text, hint };
}
// Every car the showroom lists: on sale first (cheapest first), then the earned ones.
export const SHOWROOM_IDS = CAR_IDS.concat(EARNED_CARS.filter((id) => !CAR_IDS.includes(id)));
// The finishes the showroom offers: the free ones (no medals needed, custom.js FINISHES).
export const CAR_FINISHES = FINISHES.map((f, i) => [f[0], i]).filter((f) => !FINISHES[f[1]][5] && !FINISHES[f[1]][6]);
export const finishIndex = (i) => (Number.isInteger(i) && i >= 0 && i < CAR_FINISHES.length ? i : 0);
/** The paint code a showroom pick builds (custom.js paintCode: color plus finish): what is shown is what is delivered. */
export const carColor = (paint, finish = 0) => paintCode(CAR_PAINTS[paintIndex(paint)][1], CAR_FINISHES[finishIndex(finish)][1]);
// Status of a showroom line, for the badge on its tile.
export const ST_OWNED = 'owned', ST_AFFORD = 'afford', ST_SHORT = 'short', ST_LOCKED = 'locked';
const MPH = 2.23694;
/** Top speed in mph (spec.maxSpeed is m/s), a number the HUD's own speed unit matches. */
export const topMph = (id) => (VEHICLE_SPECS[id] ? Math.round(VEHICLE_SPECS[id].maxSpeed * MPH / 5) * 5 : 0);

// Outfits: the colors and cut of the player's body (render/personmesh.js
// palette fields). `street` is what a new game wears; it is free.
export const OUTFITS = [
  // The hero's own look: a coral camp shirt with a turquoise and yellow chest
  // band, open over a deep purple tee, sand cargo shorts, white sneakers, sunset
  // shades pushed up, a thin gold chain.
  { id: 'street', name: 'Street', look: { shirt: 0xff5e5b, trousers: 0xcbb68e, outfit: 'tee', camp: true, inner: 0x2b1550, pattern: 'band', accent: 0x19c3c0, accent2: 0xffd23f, legs: 'shorts', shoes: 0xf6f4ef, chain: 0xf0c048, shades: 0xff8a2b } },
  { id: 'beach', name: 'Beach day', look: { shirt: 0x38b6a6, trousers: 0xf3ead8, outfit: 'tank', legs: 'shorts' } },
  { id: 'deco', name: 'Deco pastel', look: { shirt: 0xf4b6c8, trousers: 0xf2f0e6, outfit: 'tee', hairStyle: 'cap', hat: 0x8fd6cf } },
  { id: 'night', name: 'Night out', look: { shirt: 0x16181d, trousers: 0x1f2026, outfit: 'jacket', inner: 0xb03a5e } },
  { id: 'track', name: 'Track suit', look: { shirt: 0xc21f1f, trousers: 0xc21f1f, outfit: 'hoodie', hairStyle: 'cap', hat: 0xf0f0ee } },
  { id: 'linen', name: 'Linen', look: { shirt: 0xf2efe4, trousers: 0xc9b48a, outfit: 'long', hairStyle: 'cap', hat: 0xd8c79a } },
  { id: 'gala', name: 'Gala suit', look: { shirt: 0x1f2a44, trousers: 0x1f2a44, outfit: 'jacket', inner: 0xf4f4f0 } },
  // Streetwear (owner 2026-12-22: fun, American, the TikTok generation). `gear` names the set render/persongear.js
  // draws (graphics, hats, sunglasses, loose fits); a hat outfit wears a short cut under it.
  { id: 'area305', name: '305 tee & trucker cap', look: { shirt: 0xf4f2ec, trousers: 0x8fb0d6, outfit: 'tee', legs: 'shorts', accent: 0xff5e5b, accent2: 0x19c3c0, shoes: 0xf6f4ef, hat: 0xf4f2ec, hairStyle: 'buzz', chain: 0xf0c048, gear: 'area305' } },
  { id: 'tiedye', name: 'Tie-dye & bucket hat', look: { shirt: 0x19c3c0, trousers: 0x6f93c4, outfit: 'tee', legs: 'shorts', accent: 0xffffff, shoes: 0xf6f4ef, hat: 0xf4f2ec, hairStyle: 'buzz', chain: 0xf0c048, gear: 'tiedye' } },
  { id: 'flames', name: 'Flame tee', look: { shirt: 0x16181d, trousers: 0x1b1b20, outfit: 'tee', legs: 'shorts', accent: 0xff5e1a, accent2: 0xffd23f, shoes: 0xff5e5b, gear: 'flames' } },
  { id: 'usa', name: 'USA tee', look: { shirt: 0x1f2a6b, trousers: 0xf4f2ec, outfit: 'tee', legs: 'shorts', accent: 0xd8262e, accent2: 0xffffff, shoes: 0xf6f4ef, gear: 'usa' } },
  { id: 'bighoodie', name: 'Big smiley hoodie', look: { shirt: 0xff5e5b, trousers: 0x4a5640, outfit: 'hoodie', accent: 0x19c3c0, accent2: 0xffd23f, shoes: 0xf6f4ef, gear: 'bighoodie' } },
  { id: 'miami', name: 'MIAMI hoodie', look: { shirt: 0xb9bcc2, trousers: 0x1b1b20, outfit: 'hoodie', accent: 0xff8a2b, accent2: 0x2b1550, shoes: 0xf6f4ef, gear: 'miami' } },
  { id: 'hoops', name: 'Hoops jersey 18', look: { shirt: 0x19c3c0, trousers: 0x19c3c0, outfit: 'tank', legs: 'shorts', accent: 0xff5e5b, accent2: 0xffffff, shoes: 0xff5e5b, gear: 'hoops' } },
  { id: 'gameday', name: 'Game day jersey', look: { shirt: 0x2b1550, trousers: 0x3a5a8a, outfit: 'tee', accent: 0xffffff, accent2: 0xffd23f, shoes: 0xf6f4ef, hat: 0x2b1550, hairStyle: 'buzz', gear: 'gameday' } },
  { id: 'tracksuit', name: 'Blackout tracksuit', look: { shirt: 0x1b1b20, trousers: 0x1b1b20, outfit: 'long', accent: 0xffffff, shoes: 0xf6f4ef, chain: 0xf0c048, gear: 'tracksuit' } },
  { id: 'gator', name: 'Gator hoodie', look: { shirt: 0x3f9b4b, trousers: 0x3f9b4b, outfit: 'hoodie', accent: 0xffffff, shoes: 0xf6f4ef, hat: 0x3f9b4b, hairStyle: 'buzz', gear: 'gator' } },
  { id: 'rodeo', name: 'Rodeo', look: { shirt: 0xc8372d, trousers: 0x2c4a70, outfit: 'dress', accent: 0x1b1b20, shoes: 0x6a4428, hat: 0xe8d6a0, hairStyle: 'buzz', gear: 'rodeo' } },
  { id: 'varsity', name: 'Varsity jacket', look: { shirt: 0x2b1550, trousers: 0x3a5a8a, outfit: 'jacket', inner: 0xf4f2ec, accent: 0xffd23f, accent2: 0xf4f0e4, shoes: 0xf6f4ef, hat: 0x2b1550, hairStyle: 'buzz', gear: 'varsity' } },
];
// Story outfits (docs/DESIGN_PLAY.md 3.3): handed over by a mission, worn at
// once, never sold (wallet.js GRANT_ONLY); changed at a safehouse door or at
// Seagrape Threads, where an owned one is on the rail with the rest.
export const STORY_OUTFITS = [
  { id: 'bowling', name: 'Bowling shirt', look: { shirt: 0xff9a3c, trousers: 0x2b2f3a, outfit: 'tee' } },
  { id: 'valet', name: 'Valet jacket', look: { shirt: 0x8a1f2a, trousers: 0x17181c, outfit: 'jacket', inner: 0xf2f0ea } },
  { id: 'stunt', name: 'Stunt jumpsuit', look: { shirt: 0xf2f2f0, trousers: 0xf2f2f0, outfit: 'long', hairStyle: 'cap', hat: 0xc21f1f } },
  { id: 'gold', name: 'Gold jumpsuit', look: { shirt: 0xd9a520, trousers: 0xd9a520, outfit: 'long' } },
  { id: 'press', name: 'Press vest', look: { shirt: 0x4a5640, trousers: 0xb9a27a, outfit: 'jacket', inner: 0xe8e4d8, hairStyle: 'cap', hat: 0x4a5640 } },
  { id: 'aviator', name: 'Aviator', look: { shirt: 0x6a4428, trousers: 0x3a3f2e, outfit: 'jacket', inner: 0xe8e2d0, hairStyle: 'cap', hat: 0x6a4428 } },
  // The 3 star trophy (DESIGN_PLAY.md 3.4, core/sidejobs.js TROPHIES): handed over at the first 3 star escape.
  { id: 'mostwanted', name: 'Five Star shirt', look: { shirt: 0xd8262e, trousers: 0x1b1d24, outfit: 'tee' } },
  // The seven day gift's exclusive (core/gift.js GIFT_KEY): handed over on day seven, never sold.
  { id: 'sevenday', name: 'Seven Day shirt', look: { shirt: 0x19c3c0, trousers: 0x3a2466, outfit: 'tee' } },
];
export const ALL_OUTFITS = OUTFITS.concat(STORY_OUTFITS);
const OUTFIT_BY_ID = Object.fromEntries(ALL_OUTFITS.map((o) => [o.id, o]));
export const outfitOf = (id) => OUTFIT_BY_ID[id] || OUTFIT_BY_ID.street;
// The player's own skin and hair never change with the clothes.
// `hero` gives every outfit the player's own hands and haircut.
export const PLAYER_BASE = { skin: 0xc68e62, hair: 0x2a1c14, hero: true, hairStyle: 'quiff' };
/**
 * The person palette for an outfit id (an unknown id reads as the street
 * clothes) over the player's `body` (core/charlook.js: hair, build, skin;
 * none = the body the game starts with). An outfit's cap covers the haircut.
 */
export const outfitLook = (id, body = null) => dressedLook(body, outfitOf(id).look);

const fmt = (n) => Math.floor(n).toLocaleString('en-US');

/** Everything a shop sells: [{ key, id, name, price }]. */
export function shopItems(shopId) {
  // Earned cars are shown, never sold here (price 0): their points and video unlock is the premium screen's (core/wallet.js PREMIUM).
  if (shopId === 'showroom') return SHOWROOM_IDS.map((id) => ({ key: carKey(id), id, name: VEHICLE_SPECS[id].label, price: CAR_IDS.includes(id) ? priceOf(carKey(id)) : 0 }));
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
export function carDeal(w, total, specId, paint, finish = 0) {
  const key = carKey(specId);
  const out = { result: 'unknown', charged: 0, spec: specId, color: carColor(paint, finish), deliver: false };
  // An earned car is never bought here; once the player owns it, it is delivered like a bought one.
  if (EARNED_CARS.includes(specId) ? !owns(w, key) : !CAR_IDS.includes(specId)) return out;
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
/** The outfit ids the wallet owns, shop ones first, then story ones (street always). Fills `out`. */
export function ownedOutfits(w, out = []) {
  out.length = 0;
  for (let i = 0; i < ALL_OUTFITS.length; i++) if (w && owns(w, outfitKey(ALL_OUTFITS[i].id))) out.push(ALL_OUTFITS[i].id);
  return out;
}
/** The owned outfit after the one worn now (a safehouse wardrobe: one tap, the next outfit). */
export function nextOutfit(w) {
  const worn = wornOutfit(w);
  const start = ALL_OUTFITS.findIndex((o) => o.id === worn);
  for (let k = 1; k <= ALL_OUTFITS.length; k++) {
    const o = ALL_OUTFITS[(start + k) % ALL_OUTFITS.length];
    if (owns(w, outfitKey(o.id))) return o.id;
  }
  return 'street';
}
/** The outfit id worn now. */
export const wornOutfit = (w) => (w && typeof w.outfit === 'string' && OUTFIT_BY_ID[w.outfit] && owns(w, outfitKey(w.outfit)) ? w.outfit : 'street');

/**
 * The showroom state of one car: { status, short, lock }. `offer` is the
 * economy's own answer when the game has one (core/offers.js offerFor via
 * game.wallet.offer(key): state owned | free | affordable | short | locked,
 * short, lock); without it the wallet rules here give the same answer.
 * The panel only presents it: prices and unlock rules are the economy's.
 */
export function carStatus(w, total, id, offer = null, ex = null) {
  const key = carKey(id);
  // An earned car: owned, or locked behind its adventure (never points or videos, whatever the offer says).
  if (EARNED_CARS.includes(id)) {
    const o = typeof offer === 'function' ? offer(key) : null;
    if (owns(w, key) || (o && (o.state === 'owned' || o.state === 'free'))) return { status: ST_OWNED, short: 0, lock: '' };
    return { status: ST_LOCKED, short: 0, lock: earnedGoal(id, ex, offerProgress(offer, id)).lock };
  }
  const o = typeof offer === 'function' ? offer(key) : null;
  if (o && typeof o.state === 'string') {
    let st = o.state === 'owned' || o.state === 'free' ? ST_OWNED : o.state === 'affordable' ? ST_AFFORD : o.state === 'short' ? ST_SHORT : ST_LOCKED;
    // An earned car is never sold in the showroom, even when the economy can sell it elsewhere.
    if (st !== ST_OWNED && !CAR_IDS.includes(id)) return { status: ST_LOCKED, short: 0, lock: st === ST_LOCKED ? String(o.lock || EARNED_TEXT) : EARNED_TEXT };
    return { status: st, short: st === ST_SHORT ? Math.max(0, Math.ceil(+o.short || 0)) : 0, lock: st === ST_LOCKED ? String(o.lock || EARNED_TEXT) : '' };
  }
  if (owns(w, key)) return { status: ST_OWNED, short: 0, lock: '' };
  if (!CAR_IDS.includes(id)) return { status: ST_LOCKED, short: 0, lock: EARNED_TEXT };
  const gap = priceOf(key) - balance(w, total);
  return gap > 0 ? { status: ST_SHORT, short: gap, lock: '' } : { status: ST_AFFORD, short: 0, lock: '' };
}

// The economy's own progress for an earned car (core/offers.js field `earn`:
// { id, name, done, total, earned, text }) as { have, need, text }, or null.
function offerProgress(offer, id) {
  const o = typeof offer === 'function' ? offer(carKey(id)) : null;
  const e = o && o.earn && typeof o.earn === 'object' ? o.earn : null;
  return e && Number.isFinite(e.total) && e.total > 0 ? { have: e.done, need: e.total, text: e.text, name: e.name, lock: o.lock } : null;
}
// The economy's optional video unlock for a car on sale (offer field `videos`: { need, have }), or null.
function offerVideos(offer, id) {
  const o = typeof offer === 'function' ? offer(carKey(id)) : null;
  const v = o && o.videos && typeof o.videos === 'object' ? o.videos : null;
  return v && v.need > 0 ? { need: v.need | 0, have: Math.min(v.need | 0, v.have | 0) } : null;
}

/**
 * What a buy panel shows for a shop: title, balance text, one line per
 * item (state text, flags), the action button and a message.
 * `sel` is the picked item id ('' = none), `paint` the picked paint,
 * `finish` the picked showroom finish (CAR_FINISHES index), `offer` the
 * economy's optional offer lookup (see carStatus). A paint of -1 is the
 * car as the player has it (an owned car nobody repainted here).
 */
export function panelView(shopId, w, total, sel = '', paint = 0, finish = 0, offer = null, ex = null) {
  const b = balance(w, total);
  const items = shopItems(shopId);
  const cars = shopId === 'showroom';
  // Story outfits are never sold, but an owned one hangs on the rail to wear.
  if (shopId === 'clothing') for (const o of STORY_OUTFITS) if (owns(w, outfitKey(o.id))) items.push({ key: outfitKey(o.id), id: o.id, name: o.name, price: 0 });
  const worn = wornOutfit(w);
  const lines = items.map((it) => {
    const cs = cars ? carStatus(w, total, it.id, offer, ex) : null;
    const owned = cs ? cs.status === ST_OWNED : owns(w, it.key);
    const on = shopId === 'clothing' && it.id === worn;
    const locked = !!cs && cs.status === ST_LOCKED;
    const poor = cs ? cs.status === ST_SHORT : !owned && it.price > b;
    const state = on ? 'WEARING' : owned ? 'OWNED' : locked ? 'LOCKED' : fmt(it.price);
    const line = { id: it.id, name: it.name, price: it.price, owned, on, poor, picked: it.id === sel, state };
    // An earned car's tile carries its progress (Locked 1/3).
    const goal = locked && EARNED_CARS.includes(it.id) ? earnedGoal(it.id, ex, offerProgress(offer, it.id)) : null;
    if (cs) Object.assign(line, cs, { badge: owned ? 'Owned' : goal ? 'Locked ' + goal.have + '/' + goal.need : locked ? 'Locked' : fmt(it.price) + ' pts' });
    return line;
  });
  const cur = lines.find((l) => l.picked) || null;
  const action = { label: 'Buy', enabled: false };
  let message = cars ? 'Pick a car, then a color' : 'Pick an outfit';
  if (cur) {
    const paintName = cars && paint >= 0 ? ' in ' + CAR_PAINTS[paintIndex(paint)][0] + (finishIndex(finish) ? ' ' + CAR_FINISHES[finishIndex(finish)][0].toLowerCase() : '') : '';
    if (cur.owned && cars && EARNED_CARS.includes(cur.id) && !owns(w, carKey(cur.id))) {
      // An earned car is not the wallet's: it has one copy, kept in the garages (or the safehouse bay), never delivered here.
      action.label = 'In your garage';
      message = cur.name + ': earned. Take it out at any garage';
    } else if (cur.owned) {
      action.label = cars ? 'Bring to the door' : 'Wear';
      action.enabled = !cur.on;
      message = cur.on ? 'You are wearing ' + cur.name : cars ? cur.name + paintName + ': yours. Colors are free' : cur.name + ' is yours';
    } else if (cars && cur.status === ST_LOCKED) {
      action.label = 'Locked';
      const g = earnedGoal(cur.id, ex, offerProgress(offer, cur.id));
      message = g && g.hint ? g.hint : cur.name + ': ' + cur.lock;
    } else if (cur.poor) {
      action.label = cars ? 'Need ' + fmt(cur.short) + ' more' : 'Buy';
      message = cars ? (specialKey() === carKey(cur.id) ? 'Weekly special, ' + Math.round(SPECIAL_OFF * 100) + '% off. ' : '') + fmt(cur.short) + ' more points for the ' + cur.name : 'Not enough points for ' + cur.name + ' (' + fmt(cur.price) + ')';
    } else {
      action.label = 'Buy ' + fmt(cur.price);
      action.enabled = true;
      message = cur.name + paintName + ' for ' + fmt(cur.price) + ' points';
      // The weekly special (core/special.js): said where the price is.
      if (cars && specialKey() === carKey(cur.id)) message = 'Weekly special, ' + Math.round(SPECIAL_OFF * 100) + '% off: ' + message;
    }
    // A car the story hands over: said before anyone pays for it (buying it early stays possible).
    const gift = cars && !cur.owned && cur.status !== ST_LOCKED ? storyGift(carKey(cur.id)) : '';
    if (gift) message = 'Free as the reward of ' + gift + ', or ' + fmt(cur.price) + ' points now';
  }
  // The showroom's detail of the picked car: its picture (drawn by the panel), price, status and plain bars.
  const card = cars && cur ? {
    id: cur.id, name: cur.name, owned: cur.owned, status: cur.status, short: cur.short, lock: cur.lock,
    priceText: cur.owned ? 'Yours' : cur.status === ST_LOCKED ? 'Reward' : fmt(cur.price) + ' pts',
    topText: 'Top ' + topMph(cur.id) + ' mph',
    gift: !cur.owned && cur.status !== ST_LOCKED ? storyGift(carKey(cur.id)) : '', // the mission that gives it for free
    stats: statRows(cur.id),
    // An earned car not yet earned: its goal and the player's progress, shown in its own stock color.
    earn: !cur.owned && EARNED_CARS.includes(cur.id) ? earnedGoal(cur.id, ex, offerProgress(offer, cur.id)) : null,
    showColor: !cur.owned && EARNED_CARS.includes(cur.id) ? showColor(cur.id) : -1,
    // A car on sale that optional rewarded videos can also open (never an earned car).
    videos: !cur.owned && !EARNED_CARS.includes(cur.id) ? offerVideos(offer, cur.id) : null,
  } : null;
  return {
    title: SHOPS[shopId] ? SHOPS[shopId].title : '', balance: b, balanceText: fmt(b) + ' POINTS', lines, action, message,
    paints: cars ? CAR_PAINTS : null, paint: paint < 0 ? -1 : paintIndex(paint), finishes: cars ? CAR_FINISHES : null, finish: finishIndex(finish), card,
  };
}

export { BUY_OK, BUY_OWNED, BUY_POOR };
