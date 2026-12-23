// Full tuning (docs/FEEL.md "Customization: full tuning like a racing
// game"): six performance parts with levels 0 to 5 and the body kit
// (spoiler, bumpers), kept per car class (spec id) in the save next to the
// looks (core/custom.js, which keeps paint and wheels). Pure rules and data:
// no three.js, no DOM. The physics reads a tuned copy of the spec
// (tunedSpec), built once per tune and cached, so entities/vehicle.js
// derives it like any other spec and nothing is allocated per step.
//
// The cap (the handling bands of entities/handlingbands.js stay as they
// are): a tuned car never goes past the best stock car of its kind (the
// four-wheel fleet, or the bikes) in power to weight, top speed, tire grip
// and braking grip. So a slow car gains a lot and the sports car little;
// test/tuning.test.js drives every maxed car through the band checks.
import { VEHICLE_SPECS, LIGHT_MASS, createVehicle, stepVehicle } from '../entities/vehicle.js';

export const TUNE_STATS = ['engine', 'brakes', 'tires', 'susp', 'weight', 'turbo'];
export const KIT_PARTS = ['spoiler', 'bumper'];
export const MAX_LEVEL = 5;
export const MAX_TUNES = 40; // car classes with a saved tune
export const STAT_INFO = {
  engine: { name: 'Engine', what: 'More power: quicker and faster' },
  brakes: { name: 'Brakes', what: 'Stronger brakes: shorter stops' },
  tires: { name: 'Tires', what: 'Stickier tires: more grip' },
  susp: { name: 'Suspension', what: 'Lower and stiffer: less body roll' },
  weight: { name: 'Weight', what: 'Lighter: quicker off the line' },
  turbo: { name: 'Turbo', what: 'Boost pressure: power and top speed' },
};
// Points to fit level n (once per car class; a level bought stays bought).
// (Cut to about a third, D 2026-12-23: typical play earns about 22,000 points an hour, and one part to the
// top cost 92,000. All five levels of a part now cost 30,000, the price of the Kestrel.)
export const LEVEL_PRICES = [0, 1500, 2500, 5000, 8000, 13000];
// Body kit: [name, price]. Option 0 is the stock part, free.
export const SPOILERS = [['None', 0], ['Lip', 1000], ['Wing', 2000], ['Tall wing', 3000]];
export const BUMPERS = [['Stock', 0], ['Sport', 1500], ['Track', 2500]];
export const KIT = { spoiler: SPOILERS, bumper: BUMPERS };
// What one level gives (shares of the stock value; drop in m).
export const STEP = {
  engine: 0.06, // power
  turbo: 0.04, turboTop: 0.015, // power, top speed
  brakes: 0.025, // braking grip (and the brake asked with it)
  tires: 0.008, tiresLong: 0.015, // lateral grip, braking and traction grip
  susp: 0.06, drop: 0.01, // body roll, ride height (drawn)
  weight: 0.03, // mass
};
const LONG_K = 1.08; // vehicle.js: a spec without gripLong uses grip times this

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const level = (v) => (Number.isInteger(v) && v >= 0 && v <= MAX_LEVEL ? v : 0);

/** Can this car class be tuned? Cars and bikes; not the service vehicles. */
export function tunable(specOrId) {
  const s = typeof specOrId === 'string' ? (own(VEHICLE_SPECS, specOrId) ? VEHICLE_SPECS[specOrId] : null) : specOrId;
  // Only the fleet's own specs (a police unit built on a van chassis keeps its own spec untouched).
  return !!s && own(VEHICLE_SPECS, s.id) && VEHICLE_SPECS[s.id] === (s.stock || s) && !s.service;
}
export const isBike = (s) => !!s && s.body === 'bike';
/** The parts a class offers: bikes have no suspension drop and no body kit. */
export function partsOf(spec) {
  return isBike(spec) ? ['engine', 'brakes', 'tires', 'weight', 'turbo'] : TUNE_STATS;
}
export const kitOf = (spec) => (isBike(spec) ? [] : KIT_PARTS);

// lv: the fitted level of each part; top: the highest level bought; kit:
// the fitted spoiler and bumper; kitOwn: bit i of option i bought (spoiler
// bits 0 to 3, bumper bits 4 to 6).
export function defaultTune() {
  return {
    lv: { engine: 0, brakes: 0, tires: 0, susp: 0, weight: 0, turbo: 0 },
    top: { engine: 0, brakes: 0, tires: 0, susp: 0, weight: 0, turbo: 0 },
    spoiler: 0, bumper: 0, kitOwn: 0,
  };
}
export function isDefaultTune(t) {
  if (!t) return true;
  for (const k of TUNE_STATS) if (t.lv[k] || t.top[k]) return false;
  return !t.spoiler && !t.bumper && !t.kitOwn;
}
const KIT_BIT = { spoiler: 0, bumper: 4 };
export const kitOwned = (t, part, i) => i === 0 || !!(t.kitOwn & (1 << (KIT_BIT[part] + i)));

/** A tune read from storage: whole numbers in range, anything else the default. */
export function sanitizeTune(raw) {
  const t = defaultTune();
  if (!isObj(raw)) return t;
  for (const g of ['lv', 'top']) {
    if (!isObj(raw[g])) continue;
    for (const k of TUNE_STATS) if (own(raw[g], k)) t[g][k] = level(raw[g][k]);
  }
  for (const k of TUNE_STATS) if (t.top[k] < t.lv[k]) t.top[k] = t.lv[k];
  if (Number.isInteger(raw.kitOwn) && raw.kitOwn >= 0 && raw.kitOwn < 128) t.kitOwn = raw.kitOwn & 0x7f;
  for (const p of KIT_PARTS) {
    const i = raw[p];
    if (Number.isInteger(i) && i >= 0 && i < KIT[p].length) t[p] = i;
    if (t[p] && !kitOwned(t, p, t[p])) t.kitOwn |= 1 << (KIT_BIT[p] + t[p]);
  }
  return t;
}

// ---- The cap: the best stock car of each kind -----------------------------------
const longOf = (s) => (s.gripLong > 0 ? s.gripLong : s.grip * LONG_K);
function capsOf(bike) {
  const c = { pw: 0, top: 0, grip: 0, long: 0 };
  for (const id in VEHICLE_SPECS) {
    const s = VEHICLE_SPECS[id];
    if (s.service || isBike(s) !== bike) continue;
    c.pw = Math.max(c.pw, s.power / s.mass);
    c.top = Math.max(c.top, s.maxSpeed);
    c.grip = Math.max(c.grip, s.grip);
    c.long = Math.max(c.long, longOf(s));
  }
  return Object.freeze(c);
}
export const TUNE_CAPS = Object.freeze({ car: capsOf(false), bike: capsOf(true) });
export const capsFor = (spec) => TUNE_CAPS[isBike(spec) ? 'bike' : 'car'];
// A share that may raise a value up to the cap, never above it, and never
// take away what the stock car already has.
const upTo = (base, want, cap) => Math.min(want, Math.max(base, cap));

/** The levels as a short key ('000000' is stock). */
export function levelsKey(lv) {
  let k = '';
  for (const s of TUNE_STATS) k += lv[s] | 0;
  return k;
}

/**
 * The spec values a set of levels gives (plain numbers; no allocation of a
 * spec). Writes and returns `out`: power, maxSpeed, mass, grip, gripLong,
 * brake, rollDeg, ride (m the body is drawn lower), capped flags.
 */
export function tunedValues(base, lv, out = {}) {
  const c = capsFor(base), bike = isBike(base);
  const e = level(lv.engine), b = level(lv.brakes), t = level(lv.tires), s = bike ? 0 : level(lv.susp), w = level(lv.weight), tb = level(lv.turbo);
  let mass = base.mass * (1 - STEP.weight * w);
  // A vehicle over LIGHT_MASS keeps its own steering lock (vehicle.js steerMaxOf): never cross it.
  if (base.mass > LIGHT_MASS && mass <= LIGHT_MASS) mass = LIGHT_MASS + 1;
  // Power to weight: never past the best stock car (or this car's own, if it is the best).
  const pwCap = Math.max(c.pw, base.power / base.mass);
  if (base.power / mass > pwCap) mass = base.power / pwCap;
  const wantP = base.power * (1 + STEP.engine * e) * (1 + STEP.turbo * tb);
  const power = Math.max(base.power, Math.min(wantP, pwCap * mass));
  const wantTop = base.maxSpeed * (1 + STEP.turboTop * tb);
  const maxSpeed = upTo(base.maxSpeed, wantTop, c.top);
  const grip = upTo(base.grip, base.grip * (1 + STEP.tires * t), c.grip);
  const long0 = longOf(base);
  const gripLong = upTo(long0, long0 * (1 + STEP.tiresLong * t) * (1 + STEP.brakes * b), c.long);
  out.power = power;
  out.maxSpeed = maxSpeed;
  out.mass = mass;
  out.grip = grip;
  out.gripLong = gripLong;
  // The brake asked keeps its ratio to what the tires give (vehicle.js CLASS_HANDLING: 1.06 with ABS).
  out.brake = base.brake * gripLong / long0;
  out.rollDeg = base.rollDeg > 0 ? base.rollDeg * (1 - STEP.susp * s) : base.rollDeg;
  // The body sits lower (drawn: render/tunekit.js); the center of gravity is
  // left where it is (a lower one shifts the launch's load transfer and the
  // quickest stock car would lose a little off the line).
  out.ride = STEP.drop * s;
  out.cappedPower = wantP > power + 1e-9;
  out.cappedTop = wantTop > maxSpeed + 1e-9;
  out.cappedGrip = base.grip * (1 + STEP.tires * t) > grip + 1e-9 || long0 * (1 + STEP.tiresLong * t) * (1 + STEP.brakes * b) > gripLong + 1e-9;
  return out;
}

// One tuned spec per class and set of levels, made once (a handful per
// session): a plain copy of the stock spec with the tuned numbers, so
// vehicle.js derives and caches it like any spec. Stock levels give the stock spec.
const specCache = new Map();
const TV = {};
export function tunedSpec(base, lv) {
  if (!base || !tunable(base)) return base;
  const stock = VEHICLE_SPECS[base.id];
  const key = levelsKey(lv);
  if (key === '000000') return stock;
  const ck = stock.id + ':' + key;
  let s = specCache.get(ck);
  if (s) return s;
  tunedValues(stock, lv, TV);
  s = Object.assign({}, stock, {
    power: TV.power, maxSpeed: TV.maxSpeed, mass: TV.mass, grip: TV.grip, gripLong: TV.gripLong, brake: TV.brake, rollDeg: TV.rollDeg,
    ride: TV.ride, tuned: key, stock,
  });
  specCache.set(ck, s);
  return s;
}
/** The stock spec of a spec that may be tuned. */
export const stockSpec = (s) => (s && s.stock ? s.stock : s);

// ---- Measured figures for the screen (a short run of the real model) ----------
const MPH = 2.23694, FT = 0.3048, KW_HP = 1.341, KG_LB = 2.20462;
const DT = 1 / 60;
const CTL = { steer: 0, throttle: 0, brake: 0, handbrake: false };
const figCache = new WeakMap();
/**
 * { hp, t60 (s), top (mph), stop (ft from 60 mph), grip (g), lb, roll (deg),
 * ride (in lower than stock) } of a spec, measured on the model on a flat dry
 * road; cached per spec (made on a tap, never per frame).
 */
export function figures(spec) {
  let f = figCache.get(spec);
  if (f) return f;
  const v = createVehicle(spec.id, 0, 0, 0);
  v.spec = spec;
  CTL.throttle = 1; CTL.brake = 0;
  let t60 = 0, top = 0, last = 0;
  for (let i = 1; i <= 60 * 70; i++) {
    stepVehicle(v, CTL, DT, null);
    if (!t60 && v.speed >= 26.82) t60 = i * DT;
    if (v.speed > top) top = v.speed;
    if (i % 120 === 0) {
      if (t60 && top - last < 0.02) break;
      last = top;
    }
  }
  const b = createVehicle(spec.id, 0, 0, 0);
  b.spec = spec;
  b.vx = b.speed = 26.82;
  CTL.throttle = 0; CTL.brake = 1;
  for (let i = 0; i < 1200 && b.speed > 1e-6; i++) stepVehicle(b, CTL, DT, null);
  CTL.brake = 0;
  const ride = spec.ride > 0 ? spec.ride : 0;
  f = Object.freeze({
    hp: Math.round(spec.power * KW_HP), t60: Math.round(t60 * 10) / 10, top: Math.round(top * MPH),
    stop: Math.round(Math.hypot(b.x, b.z) / FT), grip: Math.round(spec.grip * 100) / 100,
    lb: Math.round(spec.mass * KG_LB / 10) * 10, roll: Math.round((spec.rollDeg || 0) * 10) / 10,
    ride: Math.round(ride / 0.0254 * 10) / 10,
  });
  figCache.set(spec, f);
  return f;
}

// The figures each part changes: [label, key, unit, lower is better].
export const FIGURES = {
  engine: [['Power', 'hp', ' hp', false], ['0 to 60', 't60', ' s', true], ['Top speed', 'top', ' mph', false]],
  turbo: [['Power', 'hp', ' hp', false], ['0 to 60', 't60', ' s', true], ['Top speed', 'top', ' mph', false]],
  brakes: [['60 to 0', 'stop', ' ft', true], ['0 to 60', 't60', ' s', true]],
  tires: [['Grip', 'grip', ' g', false], ['60 to 0', 'stop', ' ft', true], ['0 to 60', 't60', ' s', true]],
  susp: [['Body roll', 'roll', '°', true], ['Lowered', 'ride', ' in', false]],
  weight: [['Weight', 'lb', ' lb', true], ['0 to 60', 't60', ' s', true], ['Top speed', 'top', ' mph', false]],
};

/**
 * The highest level of `stat` that still changes this car, with the other parts as fitted in `lv`
 * (the cap: levels past it would be paid for and change nothing). 0 when no level changes it.
 */
const GAIN_KEYS = ['power', 'maxSpeed', 'mass', 'grip', 'gripLong', 'brake', 'rollDeg', 'ride'];
const GV = {};
export function usefulMax(base, lv, stat) {
  const a = Object.assign({}, lv);
  const sig = (L) => { a[stat] = L; tunedValues(base, a, GV); let k = ''; for (const g of GAIN_KEYS) k += (typeof GV[g] === 'number' ? GV[g].toFixed(6) : '') + '|'; return k; };
  let best = 0, prev = sig(0);
  for (let L = 1; L <= MAX_LEVEL; L++) { const cur = sig(L); if (cur !== prev) best = L; prev = cur; }
  return best;
}

// ---- Buying -----------------------------------------------------------------------
/** Points to go from the fitted level to `to` (levels bought before are free). */
export function levelPrice(t, stat, to) {
  let p = 0;
  for (let k = t.top[stat] + 1; k <= to; k++) p += LEVEL_PRICES[k];
  return p;
}
export const kitPrice = (t, part, i) => (kitOwned(t, part, i) ? 0 : KIT[part][i][1]);

/**
 * Fit a level (stat) or a kit option (part). `spend(points)` takes the
 * points and returns false when the balance is short. Returns
 * { ok, charged, reason } (reason 'poor', 'bad' or 'same').
 */
export function fit(t, part, i, spend) {
  const out = { ok: false, charged: 0, reason: 'bad' };
  if (TUNE_STATS.includes(part)) {
    if (!Number.isInteger(i) || i < 0 || i > MAX_LEVEL) return out;
    if (t.lv[part] === i) { out.reason = 'same'; return out; }
    const price = levelPrice(t, part, i);
    if (price > 0 && !spend(price)) { out.reason = 'poor'; return out; }
    t.lv[part] = i;
    if (i > t.top[part]) t.top[part] = i;
    out.ok = true; out.charged = price; out.reason = '';
    return out;
  }
  if (KIT_PARTS.includes(part)) {
    if (!Number.isInteger(i) || i < 0 || i >= KIT[part].length) return out;
    if (t[part] === i) { out.reason = 'same'; return out; }
    const price = kitPrice(t, part, i);
    if (price > 0 && !spend(price)) { out.reason = 'poor'; return out; }
    t[part] = i;
    t.kitOwn |= i ? 1 << (KIT_BIT[part] + i) : 0;
    out.ok = true; out.charged = price; out.reason = '';
    return out;
  }
  return out;
}

const fmt = (n) => Math.round(n).toLocaleString('en-US');
const figText = (v, unit) => (unit === ' s' ? v.toFixed(1) : unit === ' g' ? v.toFixed(2) : unit === '°' || unit === ' in' ? v.toFixed(1) : fmt(v)) + unit;

/**
 * What the detail pane of a performance part shows: the fitted and the
 * previewed level, the figures before and after, the price and the button.
 * base: the stock spec; t: the tune; draft: the level being looked at.
 */
export function statView(base, t, stat, draft, balancePts) {
  const now = t.lv[stat];
  const lv = Object.assign({}, t.lv);
  const before = figures(tunedSpec(base, lv));
  lv[stat] = draft;
  const spec = tunedSpec(base, lv);
  const after = figures(spec);
  const rows = FIGURES[stat].map(([label, key, unit, lowGood]) => {
    const a = before[key], b = after[key];
    return { label, before: figText(a, unit), after: figText(b, unit), better: a === b ? 0 : (b < a) === lowGood ? 1 : -1 };
  });
  const tv = tunedValues(base, lv, {});
  const capped = (stat === 'engine' || stat === 'turbo' || stat === 'weight') ? tv.cappedPower || (stat === 'turbo' && tv.cappedTop) : stat === 'tires' || stat === 'brakes' ? tv.cappedGrip : false;
  const price = levelPrice(t, stat, draft);
  const action = { label: now ? 'Fitted' : 'Stock', enabled: false };
  let message = STAT_INFO[stat].what;
  if (draft !== now) {
    if (price > balancePts) { action.label = 'BUY'; message = 'Not enough points (' + fmt(price) + ')'; }
    else { action.label = price > 0 ? 'Buy ' + fmt(price) : 'Fit'; action.enabled = true; message = price > 0 ? 'Level ' + draft + ' for ' + fmt(price) + ' points' : 'Level ' + draft + ': already yours'; }
  }
  if (capped && draft > 0) message = 'Capped: no quicker than the best stock car';
  // A level past what this car can use is never sold (it would change nothing).
  const useful = usefulMax(base, t.lv, stat);
  if (draft !== now && price > 0 && draft > useful) {
    action.label = 'No gain';
    action.enabled = false;
    message = useful > t.top[stat] ? 'Level ' + useful + ' is the most this car can use' : 'Already at its best: nothing to gain here';
  }
  return { stat, useful, name: STAT_INFO[stat].name, now, draft, top: t.top[stat], max: MAX_LEVEL, rows, price, action, message, capped, spec };
}

/** The detail pane of a body kit part. */
export function kitView(t, part, draft, balancePts) {
  const now = t[part];
  const price = kitPrice(t, part, draft);
  const action = { label: now ? 'Fitted' : 'Stock', enabled: false };
  let message = part === 'spoiler' ? 'A wing on the trunk' : 'Front and rear bumpers';
  if (draft !== now) {
    if (price > balancePts) { action.label = 'BUY'; message = 'Not enough points (' + fmt(price) + ')'; }
    else { action.label = price > 0 ? 'Buy ' + fmt(price) : 'Fit'; action.enabled = true; message = KIT[part][draft][0] + (price > 0 ? ' for ' + fmt(price) + ' points' : ': already yours'); }
  }
  return { part, now, draft, options: KIT[part].map((o, i) => ({ name: o[0], price: kitPrice(t, part, i), on: i === now, picked: i === draft })), action, message };
}
