import { LAB_FLEET } from '../entities/labfleet.js';
import { defaultBody, sanitizeBody } from './charlook.js';
// Points as currency (docs/DESIGN_SB.md 2.8 and D3, owner decision of
// 2026-12-01 in docs/PLAN_SB.md). The lifetime score (systems/score.js)
// never drops, so records and medals keep working; the wallet stores what
// was granted on top of it, what was spent and what is owned:
//
//   balance = grant + lifetime score - spent
//
// No real money and nothing networked. Rewarded videos (core/rewarded.js) are
// optional shortcuts that a points price always matches.
// Pure: runs in node tests.

// A new game starts with a small welcome balance (D 2026-12-29: 2,500 points,
// about 10 minutes of typical play, enough for a first weapon or outfit so the
// shops work in the first session). It is spendable only: it sits in `grant`,
// never in the lifetime score, so records, medals and the three achievement
// cars are untouched. A save that already has a wallet keeps its own grant
// (sanitizeWallet), so it is given once, to new games only; the testing
// profile sets its own grant (core/testmode.js). Everything else is earned by
// play. The starter cars are owned from the start (STARTER_CARS, in FREE). LEGACY_GRANT is the pre-release allowance every
// wallet used to start with; sanitizeWallet takes it back once (see there).
export const START_POINTS = 2500;
export const LEGACY_GRANT = 1000000000;
export const MAX_GRANT = 2000000000;
export const MAX_OWNED = 200;

// Measured earning rates (docs/ECONOMY.md): scripts/earn-rate.mjs drives
// the real game on South Beach (median of 8 runs: seeds 1 to 4 on two
// machines, 10 simulated minutes each) and scripts/earn-model.mjs adds the jobs, fares and encounters from
// their own pay tables. Points a minute, and meters driven a minute.
export const MEASURED = { cruise: 113, spirited: 330, cruiseMetersPerMin: 552, spiritedMetersPerMin: 727, casual: 113, relaxed: 159, typical: 374, typicalP10: 296 };
// The rate prices are set against: what 9 in 10 typical 15 minute sessions
// earn at least (MEASURED.typicalP10, rounded down to 50). It was an assumed 300 before 0.58.
export const POINTS_PER_MINUTE = 250;
const minutes = (m) => Math.round(m * POINTS_PER_MINUTE / 100) * 100;
// Cars above the entry class cost more than their minutes (D 2026-12-30: "slow the
// middle", the first car stays fast and a full garage is 30 to 40 hours of
// typical play, which earns well above the price rate once jobs and events are
// in the mix; docs/ECONOMY.md "The long middle"). Up to 30 minutes a car costs
// its minutes; from there the factor grows evenly to CAR_TOP at 2 hours.
export const CAR_TOP = 4.5;
export const carPrice = (m) => (m <= 30 ? minutes(m) : Math.round(m * (1 + (CAR_TOP - 1) * Math.min(1, (m - 30) / 90)) * POINTS_PER_MINUTE / 500) * 500);

// Rule: the cheapest item costs 5 minutes of normal play; cars run from 20
// minutes to 135,000 points (carPrice above). Keys are `weapon-<id>` (core/weapons.js), `car-<spec id>`
// (entities/vehicle.js) and `outfit-<id>` (core/shopstock.js, D2).
export const PRICES = {
  'weapon-pistol': minutes(5),
  'weapon-fizz': minutes(8),
  'weapon-smg': minutes(12),
  'weapon-scatter': minutes(15),
  'weapon-sticky': minutes(20),
  'weapon-lobber': minutes(30),
  'car-compact': carPrice(20),
  'car-streetbike': carPrice(30),
  'car-sportbike': carPrice(80),
  'car-sedan': carPrice(25),
  'car-midsize': carPrice(25),
  'car-taxi': carPrice(30),
  'car-pickup': carPrice(35),
  'car-van': carPrice(35),
  'car-minivan': carPrice(35),
  'car-crossover': carPrice(40),
  'car-crewcab': carPrice(45),
  'car-suv': carPrice(50),
  'car-convertible': carPrice(60),
  'car-truck': carPrice(70),
  'car-muscle': carPrice(90),
  'car-sports': carPrice(120),
  // Newer models (the v5 fleet, entities/labfleet.js), priced by the class
  // they match plus a small premium. Priced is not listed: whether the
  // showroom offers one is the showroom's choice (and a lab model needs the
  // owner's promotion approval first, CLAUDE.md).
  'car-pocket-coupe': carPrice(25),
  'car-baywood-grand': carPrice(35),
  'car-tradewind': carPrice(45),
  'car-causeway-xl': carPrice(60),
  'car-solstice': carPrice(70),
  'car-harbor-patrol': carPrice(80),
  'car-ember-428': carPrice(100),
  'car-voltline-gt': carPrice(100),
  'car-outlaw': carPrice(105),
  'car-keyrunner': carPrice(115),
  'car-vesper': carPrice(120),
  // Customization that medals open can also be bought (core/custom.js LOOK_BUY).
  'look-finish-4': minutes(15), // Pearl
  'look-finish-5': minutes(35), // Chrome
  'look-wheels-5': minutes(25), // Gold wheels
  'outfit-beach': minutes(5),
  'outfit-deco': minutes(6),
  'outfit-night': minutes(8),
  'outfit-track': minutes(8),
  'outfit-linen': minutes(10),
  'outfit-gala': minutes(15),
  // Streetwear looks (owner request 2026-12-22): points, or optional videos (VIDEO_KEYS).
  'outfit-area305': minutes(10),
  'outfit-tiedye': minutes(10),
  'outfit-flames': minutes(10),
  'outfit-usa': minutes(10),
  'outfit-bighoodie': minutes(12),
  'outfit-miami': minutes(12),
  'outfit-hoops': minutes(12),
  'outfit-gameday': minutes(15),
  'outfit-tracksuit': minutes(15),
  'outfit-gator': minutes(20),
  'outfit-rodeo': minutes(20),
  'outfit-varsity': minutes(24),
  // Dyed hair colors (core/charlook.js; every natural color, haircut, build and skin tone is free).
  'hair-teal': minutes(5),
  'hair-coral': minutes(5),
  'hair-sunset': minutes(5),
  'hair-violet': minutes(5),
  'hair-platinum': minutes(5),
};
// Priced but not in the showroom's list (core/shopstock.js CAR_IDS): the v5
// models the showroom does not sell yet. (Vesper GT, Outlaw 728 and Harbor
// Patrol went on sale on the owner's word, 2026-12-25: they stand on the
// street, locked until owned (core/carlock.js), so they must be buyable.)
// Sunchaser, Tidewinder and Night Heron have no price at all: they are
// achievement rewards only (core/rewardcars.js, owner decision 2026-12-16).
export const UNLISTED = Object.keys(PRICES).filter((k) => k.startsWith('car-') && PRICES[k] > 0 && [
  'solstice',
].includes(k.slice(4)));
// Optional video unlocks (owner decision 2026-12-16: advanced cars and
// customization, never the three achievement cars): completed videos that
// open each key, about 12 minutes of typical play per video, at most 5 a
// day (core/rewarded.js LIMITS.unlock). The points price always works too.
export const VIDEO_KEYS = [
  'car-causeway-xl', 'car-ember-428', 'car-voltline-gt',
  // The Kestrel: the car a new game opens in on loan (core/loaner.js, owner decision 2026-12-22:
  // the player works back to it with points or optional videos).
  'car-sports',
  'look-finish-4', 'look-finish-5', 'look-wheels-5',
  // The player's looks (owner request 2026-12-22: character skins, "more videos"): every outfit the
  // clothing shop sells and the dyed hair colors. Story outfits stay story rewards.
  'outfit-beach', 'outfit-deco', 'outfit-night', 'outfit-track', 'outfit-linen', 'outfit-gala',
  'outfit-area305', 'outfit-tiedye', 'outfit-flames', 'outfit-usa', 'outfit-bighoodie', 'outfit-miami', 'outfit-hoops', 'outfit-gameday', 'outfit-tracksuit', 'outfit-gator', 'outfit-rodeo', 'outfit-varsity',
  'hair-teal', 'hair-coral', 'hair-sunset', 'hair-violet', 'hair-platinum',
];
// Up to 15,000 points a video stands for 12 minutes of the price rate (3,000 points); above that for 5,000
// points, the most one video ever pays anywhere (systems/wallet.js DOUBLE_MAX), so the dearest car is 27 videos.
export const VIDEO_STEP = 12 * POINTS_PER_MINUTE, VIDEO_STEP_TOP = 5000, VIDEO_STEP_UNTIL = 15000;
export const videosFor = (price) => Math.max(1, price <= VIDEO_STEP_UNTIL ? Math.ceil(price / VIDEO_STEP) : Math.max(Math.ceil(VIDEO_STEP_UNTIL / VIDEO_STEP), Math.ceil(price / VIDEO_STEP_TOP)));
export const VIDEO_UNLOCK = Object.fromEntries(VIDEO_KEYS.map((k) => [k, videosFor(PRICES[k])]));
// What a job pays (D5). Fixed numbers since 0.58 (they were 3 and 6 minutes
// of the assumed rate, the same 900 and 1800): the measured rate depends on
// them, so they must not move with it.
export const JOB_PAY = { min: 900, max: 1800 };
// The basic free vehicles (launch plan 2): sedan, SUV and pickup, and since
// v0.58 the contemporary Baywood Grand (V5 model), which a new game starts in
// (owner playtest 2026-12-16: the Brigham sedan looked dated as a first
// impression). Ownership is derived (owns: free or owned), so every existing
// save keeps what it had and gains it; nothing is taken away.
// The showroom still lists them; taking delivery costs nothing.
// The Keyrunner joined them when it became the car a new game hands over
// (owner 2026-12-27: the blue Baywood Grand sedan "says I was just fired from
// my job"; the first car has to look like fun; D picked the coral red
// Keyrunner over the Ember 428 and the Pocket Coupe). The Baywood stays free.
export const STARTER_CARS = ['car-keyrunner', 'car-baywood-grand', 'car-sedan', 'car-suv', 'car-pickup'];
// The car a new game, and a fresh start without a favorite, puts the player in:
// the coral red sports car.
export const STARTER_SPEC = 'keyrunner';
// The starter until then, whose paint rule below is still needed for old saves.
export const OLD_STARTER_SPEC = 'baywood-grand';
// The Baywood Grand's factory paint was an indigo (0x392965) until 0.58.51; on a
// phone it read purple (owner 2026-12-20: "the first car ... is still
// purple"), so it is a clear blue now. A car a save kept in the old factory
// paint comes back in the new one (finish and decal bits kept); any other
// color is the player's own and stays.
export const OLD_STARTER_RGB = 0x392965;
export function starterPaint(specId, color) {
  if (specId !== OLD_STARTER_SPEC || typeof color !== 'number' || color % 0x1000000 !== OLD_STARTER_RGB) return color;
  return color - OLD_STARTER_RGB + LAB_FLEET[OLD_STARTER_SPEC].color;
}
// Owned from the start and never sold: the player always has something in hand.
export const FREE = ['weapon-wrench', 'outfit-street', ...STARTER_CARS];
// Story things that no shop sells (docs/DESIGN_PLAY.md 3.3, owner decision 1):
// the story hands them over (grantOwned), they are never priced or bought.
// The outfits are core/shopstock.js STORY_OUTFITS (a test keeps the two lists one).
export const GRANT_ONLY = [
  'outfit-bowling', 'outfit-valet', 'outfit-stunt', 'outfit-gold', 'outfit-press', 'outfit-aviator',
  'outfit-mostwanted', // the 3 star trophy (core/sidejobs.js TROPHIES)
  'outfit-sevenday', // the seven day gift's exclusive (core/gift.js GIFT_KEY)
];

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const whole = (v, max) => (isNum(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);

export const weaponKey = (id) => 'weapon-' + id;
export const carKey = (id) => 'car-' + id;
export const outfitKey = (id) => 'outfit-' + id;
/** The price of a key, or 0 for a free or unknown one. */
// The weekly special (core/special.js; D 2026-12-30): one car on sale is SPECIAL_OFF cheaper for a
// week. The system that knows the date sets it (systems/special.js); with none set every price is its
// list price. PRICES itself never changes, so the street locks and the sort order stay as they are.
export const SPECIAL_OFF = 0.25;
let special = '';
/** Put a car on special ('' or anything that is not a priced car: no special). Returns the key now on special. */
export function setSpecial(key) {
  special = typeof key === 'string' && key.startsWith('car-') && own(PRICES, key) && PRICES[key] > 0 && !FREE.includes(key) ? key : '';
  return special;
}
export const specialKey = () => special;
/** The list price of a key, whatever is on special. */
export const listPrice = (key) => (typeof key === 'string' && own(PRICES, key) ? PRICES[key] : 0);
/** What a key costs now: its list price, or the special's. */
export const priceOf = (key) => (key === special && special ? Math.round(PRICES[key] * (1 - SPECIAL_OFF) / 100) * 100 : listPrice(key));
export const isFree = (key) => FREE.includes(key);
/** A key the wallet can hold as owned: a priced one or a story one. */
export const ownable = (key) => typeof key === 'string' && (own(PRICES, key) || GRANT_ONLY.includes(key));

export function defaultWallet() {
  // hand, gun: the weapon in the hand on foot and the drive-by gun ('' = not chosen yet).
  // outfit: the clothes worn ('' = the ones the game starts with).
  // refunded: the REFUNDS ids already settled for this wallet (each is paid at most once).
  // body: the player's own hair, build and skin (core/charlook.js); free choices, kept with the wallet.
  return { grant: START_POINTS, spent: 0, owned: [], hand: '', gun: '', outfit: '', refunded: [], body: defaultBody() };
}

/**
 * Only known keys, each once; `spent` never above grant + total. Hostile input reads as a new wallet.
 * Save migration (launch plan 2): a wallet still holding the pre-release
 * LEGACY_GRANT loses it once. What was granted on top of it (gifts, refunds)
 * stays, everything owned stays, and `spent` restarts at 0, because what was
 * bought was paid from the allowance: the balance becomes exactly the points
 * the player earned (lifetime score plus gifts). Lifetime score, records and
 * medals are untouched. A migrated wallet is below LEGACY_GRANT, so this runs once.
 */
export function sanitizeWallet(raw, total = 0) {
  const w = defaultWallet();
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return w;
  if (own(raw, 'grant') && isNum(raw.grant)) w.grant = whole(raw.grant, MAX_GRANT);
  const legacy = w.grant >= LEGACY_GRANT;
  if (legacy) w.grant -= LEGACY_GRANT;
  w.spent = legacy ? 0 : Math.min(whole(raw.spent, MAX_GRANT * 2), w.grant + whole(total, MAX_GRANT));
  if (Array.isArray(raw.owned)) {
    const n = Math.min(raw.owned.length, 2000);
    for (let i = 0; i < n && w.owned.length < MAX_OWNED; i++) {
      const k = raw.owned[i];
      if (ownable(k) && !w.owned.includes(k)) w.owned.push(k);
    }
  }
  // The weapon in hand is kept only while it is owned.
  for (const f of ['hand', 'gun']) {
    const k = typeof raw[f] === 'string' ? weaponKey(raw[f]) : '';
    if (k && (isFree(k) || w.owned.includes(k))) w[f] = raw[f];
  }
  // Settled refunds. A legacy wallet paid for everything from the allowance, so it has nothing to refund.
  if (legacy) w.refunded = REFUNDS.map((r) => r.id);
  else if (Array.isArray(raw.refunded)) for (const r of REFUNDS) if (raw.refunded.includes(r.id)) w.refunded.push(r.id);
  // The outfit worn is kept only while it is owned.
  if (typeof raw.outfit === 'string' && raw.outfit.length < 30 && w.owned.includes(outfitKey(raw.outfit))) w.outfit = raw.outfit;
  // The body: known options only, a dyed hair color only while it is owned (a save from before has none: the starting body).
  w.body = sanitizeBody(raw.body, w.owned);
  return w;
}

/**
 * Refunds for things that were sold and later became free (owner approval
 * 2026-12-17). Baywood Grand: the showroom sold it for 8800 points (35
 * minutes at 250 a minute) in 0.58.1 and 0.58.2 only, the two builds published
 * between it entering the showroom and becoming a free starter (0.58.3,
 * 2026-12-16 22:43 UTC). Points were the only way to get it (never a video or
 * a reward), and a wallet that still held the pre-release allowance loses it
 * on load before anything can be bought, so a normal save that lists the car
 * as owned paid exactly 8800 earned points. Builds before 0.58.1 never priced
 * it. The amount is fixed here, not read from PRICES, so a later price change
 * cannot change what was paid.
 *
 * Keyrunner: sold for 28800 points (115 minutes), or opened by 10 optional
 * videos, until it became the free starter (owner 2026-12-27). A save that
 * lists it as owned got it one of those two ways; the save does not say
 * which, so both get the full price back (no live videos were ever on, so a
 * video unlock there came from a test provider only).
 */
export const REFUNDS = [
  { id: 'baywood-grand-0.58.3', key: 'car-baywood-grand', points: 8800, label: 'Baywood Grand' },
  { id: 'keyrunner-starter', key: 'car-keyrunner', points: 28800, label: 'Keyrunner' },
];

/**
 * Pays every refund this wallet has not settled yet, once. A wallet that owns
 * the key (it was bought) gets the points and loses the now redundant owned
 * entry (the key is free, so it stays usable). Every refund is then marked
 * settled, owned or not, so it can never pay again; with the owned entry gone
 * even an older build that drops the mark cannot pay it twice.
 * Never call it on the testing profile (its privileges own everything free).
 * Returns the refunds paid, as [{ label, points }] (empty when none).
 */
export function applyRefunds(w) {
  const paid = [];
  if (!w || !Array.isArray(w.owned)) return paid;
  if (!Array.isArray(w.refunded)) w.refunded = [];
  for (const r of REFUNDS) {
    if (w.refunded.includes(r.id)) continue;
    w.refunded.push(r.id);
    const i = w.owned.indexOf(r.key);
    if (i < 0) continue;
    w.owned.splice(i, 1);
    const got = earn(w, r.points);
    if (got > 0) paid.push({ label: r.label, points: got });
  }
  return paid;
}

/** Points the player can spend now. `total` is the lifetime score. */
export function balance(w, total = 0) {
  return Math.max(0, whole(w.grant, MAX_GRANT) + whole(total, MAX_GRANT) - whole(w.spent, MAX_GRANT * 2));
}

export function canAfford(w, total, price) {
  return isNum(price) && price >= 0 && Math.floor(price) <= balance(w, total);
}

/** Points paid straight into the wallet (a gift, a refund). Returns the points added. */
export function earn(w, points) {
  if (!isNum(points) || points <= 0) return 0;
  const before = w.grant;
  w.grant = Math.min(MAX_GRANT, w.grant + Math.round(points));
  return w.grant - before;
}

/** The only way the balance goes down. Refuses a price above the balance. */
export function spend(w, total, price) {
  if (!isNum(price) || price < 0 || !canAfford(w, total, price)) return false;
  w.spent += Math.floor(price);
  return true;
}

export const owns = (w, key) => isFree(key) || w.owned.includes(key);

// Results of buy.
export const BUY_OK = 'ok', BUY_OWNED = 'owned', BUY_UNKNOWN = 'unknown', BUY_POOR = 'poor', BUY_FULL = 'full';

/** Buys a priced key once: buying it again charges nothing. */
export function buy(w, total, key) {
  if (owns(w, key)) return BUY_OWNED;
  if (!own(PRICES, key)) return BUY_UNKNOWN;
  if (w.owned.length >= MAX_OWNED) return BUY_FULL;
  if (!spend(w, total, priceOf(key))) return BUY_POOR;
  w.owned.push(key);
  return BUY_OK;
}

/**
 * A story grant (docs/DESIGN_PLAY.md 4 package 7): the key is owned from now
 * on and nothing is charged (grant, spent and the balance stay as they are).
 * True when it was newly marked; false when already owned, unknown or full.
 */
export function grantOwned(w, key) {
  if (!w || !Array.isArray(w.owned) || !ownable(key) || owns(w, key) || w.owned.length >= MAX_OWNED) return false;
  w.owned.push(key);
  return true;
}
