import { LAB_FLEET } from '../entities/labfleet.js';
// What a car on sale says about itself, and how to use what was bought
// (owner feedback 2026-12-08: "you can't see the pictures of the cars you're
// buying, there's no instructions on how to use it, you have no idea what
// you're upgrading"). Pure data and rules: no three.js, no DOM.
//
//   carStats(spec)        four plain bars, 0..1: Speed, Handling, Toughness, Room
//   howToUse(kind, where) the card after a buy: where it is, how to get in,
//                         the touch controls of its class in three short lines
//   UPGRADES, upgradeBar  each tuning part: an icon, one plain sentence, the
//                         bar it moves, before and after (core/tuning.js figures)
import { VEHICLE_SPECS } from '../entities/vehicle.js';
import { figures, tunedSpec, isBike } from './tuning.js';

// ---- the four bars of a car on sale ------------------------------------------------
export const STAT_BARS = ['speed', 'handling', 'toughness', 'room'];
export const STAT_NAMES = { speed: 'Speed', handling: 'Handling', toughness: 'Toughness', room: 'Room' };

// Seats and cargo, said plainly (the room bar is this, not a measured number).
const ROOM = {
  compact: [0.45, '4 seats'], midsize: [0.6, '5 seats'], sedan: [0.6, '5 seats'], taxi: [0.6, '5 seats'],
  streetbike: [0.12, '2 on the saddle'], sportbike: [0.1, '1 rider'],
  minivan: [0.9, '7 seats'], van: [1, '2 + cargo bay'], pickup: [0.7, '2 + open bed'],
  crewcab: [0.8, '5 + open bed'], crossover: [0.7, '5 seats'], suv: [0.8, '5 seats'],
  vesper: [0.25, '2 seats'], outlaw: [0.35, '2 seats'], solstice: [0.3, '2, open top'],
  convertible: [0.3, '2, open top'], truck: [0.95, '2 + box body'], muscle: [0.35, '2 seats'], sports: [0.25, '2 seats'],
};
const ROOM_BY_BODY = { bike: [0.12, '2 on the saddle'], coupe: [0.3, '2 seats'], van: [0.9, '7 seats'], pickup: [0.7, '2 + open bed'], truck: [0.95, '2 + box body'], suv: [0.8, '5 seats'] };

// The ranges the bars run over: the stock fleet of road cars and bikes (not the service vehicles).
function rangeOf(pick) {
  let lo = Infinity, hi = -Infinity;
  for (const id in VEHICLE_SPECS) {
    const s = VEHICLE_SPECS[id];
    if (s.service) continue;
    const v = pick(s);
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return [lo, hi];
}
const R_TOP = rangeOf((s) => s.maxSpeed), R_PW = rangeOf((s) => s.power / s.mass), R_GRIP = rangeOf((s) => s.grip);
const R_MASS = rangeOf((s) => s.mass), R_HP = rangeOf((s) => s.health);
const unit = (v, r) => (r[1] > r[0] ? Math.max(0, Math.min(1, (v - r[0]) / (r[1] - r[0]))) : 0.5);
// A bar never reads as empty: 0.1 is the least shown.
const bar = (x) => Math.round((0.1 + 0.9 * Math.max(0, Math.min(1, x))) * 100) / 100;

/**
 * The four bars of a car class, each 0.1..1, and the room line:
 * { speed, handling, toughness, room, roomText }. Made on a tap, not per frame.
 */
export function carStats(specOrId) {
  const s = typeof specOrId === 'string' ? VEHICLE_SPECS[specOrId] : specOrId;
  if (!s) return { speed: 0.1, handling: 0.1, toughness: 0.1, room: 0.1, roomText: '' };
  const key = LAB_FLEET[s.id]?.base || s.id;
  const room = Object.hasOwn(ROOM, key) ? ROOM[key] : ROOM_BY_BODY[s.body] || [0.6, '5 seats'];
  // Speed: top speed and pull (power to weight). Handling: tire grip, and a light car turns in sooner.
  // Toughness: how much a crash takes (health), and a heavy body shoves others aside.
  return {
    speed: bar(0.55 * unit(s.maxSpeed, R_TOP) + 0.45 * unit(s.power / s.mass, R_PW)),
    handling: bar(0.75 * unit(s.grip, R_GRIP) + 0.25 * (1 - unit(s.mass, R_MASS))),
    toughness: bar(0.7 * unit(s.health, R_HP) + 0.3 * unit(s.mass, R_MASS)),
    room: bar(room[0]),
    roomText: room[1],
  };
}

/** The bars as rows for a panel: [{ id, label, value (0..1), text }]. */
export function statRows(specOrId) {
  const st = carStats(specOrId);
  return STAT_BARS.map((id) => ({ id, label: STAT_NAMES[id], value: st[id], text: id === 'room' ? st.roomText : barWord(st[id]) }));
}
/** A bar in one plain word (read out by a screen reader, and under the bar on a short screen). */
export function barWord(v) {
  return v >= 0.85 ? 'Top' : v >= 0.65 ? 'High' : v >= 0.4 ? 'Medium' : 'Low';
}

/** The color a car's picture tile shows: its most colorful stock color (white and black read as plain). */
export function showColor(specOrId) {
  const s = typeof specOrId === 'string' ? VEHICLE_SPECS[specOrId] : specOrId;
  if (!s || !Array.isArray(s.colors) || !s.colors.length) return 0xa9aeb4;
  let best = s.colors[0], bs = -1;
  for (const c of s.colors) {
    const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
    const hi = Math.max(r, g, b), lo = Math.min(r, g, b);
    const sat = hi > 0 ? (hi - lo) / hi : 0;
    const v = sat * Math.min(1, hi / 160);
    if (v > bs) { bs = v; best = c; }
  }
  return best;
}

// ---- how to use it ----------------------------------------------------------------------
// The touch layout is ui/touch.js: in a car or on a bike the steering wheel
// is on the left, GAS and BRAKE (hold to back up) and HAND on the right;
// HORN has its own button; the MORE fan holds the rest, RADIO too (car and boat only).
export const CONTROL_CLASSES = ['car', 'bike', 'boat', 'plane', 'heli', 'tank'];
export const HOWTO_CONTROLS = {
  car: [
    'Left thumb: turn the wheel to steer.',
    'Right thumb: GAS to go, BRAKE to stop or back up, HAND to slide.',
    'HORN is beside the wheel. Radio: MORE, then RADIO. EXIT gets out.',
  ],
  bike: [
    'Left thumb: turn the wheel to lean and steer.',
    'Right thumb: GAS to go, BRAKE to stop or back up, HAND to slide.',
    'HORN is beside the wheel. Radio: MORE, then RADIO. EXIT gets off.',
  ],
  boat: [
    'Left thumb: turn the wheel to steer.',
    'Right thumb: GAS to go, BRAKE to slow down or back up.',
    'HORN is beside the wheel. Radio: MORE, then RADIO. EXIT at a pier.',
  ],
  plane: [
    'Left thumb: the stick pitches and rolls the plane.',
    'Right thumb: THRUST to speed up, BRAKE on the runway.',
    'Land slowly before you EXIT.',
  ],
  heli: [
    'Left thumb: the stick tilts the helicopter to fly that way.',
    'Right thumb: UP to climb, DOWN to come down.',
    'Set down before you EXIT.',
  ],
  tank: [
    'Left thumb: the stick drives the tank.',
    'Right side: drag to aim the turret, CANNON to fire.',
    'EXIT gets out.',
  ],
};
const NOUN = { car: 'car', bike: 'bike', boat: 'boat', plane: 'plane', heli: 'helicopter', tank: 'tank' };
// Where a bought craft waits: [place id, the line on the card].
export const HOWTO_WHERE = {
  door: 'Parked at the curb right outside the door.',
  garage: 'Waiting in your garage bay.',
  safehouse: 'Waiting at your safehouse bay.',
  berth: 'Tied up at its pier.',
  field: 'Waiting at the airfield.',
};

/** The class of the controls a spec or kind uses ('car' for a car spec, 'bike' for a bike). */
export function controlClass(specOrKind) {
  if (typeof specOrKind === 'string') return CONTROL_CLASSES.includes(specOrKind) ? specOrKind : Object.hasOwn(VEHICLE_SPECS, specOrKind) && isBike(VEHICLE_SPECS[specOrKind]) ? 'bike' : 'car';
  if (!specOrKind) return 'car';
  return isBike(specOrKind) ? 'bike' : 'car';
}

/**
 * The card after a buy: { title, where, enter, controls: [3 lines], gps }.
 * name: what it is called ('Tern'); cls: a control class or a spec;
 * where: a HOWTO_WHERE key.
 */
export function howToUse(name, cls, where = 'door') {
  const c = controlClass(cls);
  const noun = NOUN[c];
  return {
    title: 'Your ' + (name || noun) + ' is ready',
    where: HOWTO_WHERE[where] || HOWTO_WHERE.door,
    enter: 'Walk up to it and tap ENTER to get ' + (c === 'bike' ? 'on.' : 'in.'),
    controls: HOWTO_CONTROLS[c].slice(),
    gps: 'Your GPS points to it.',
    cls: c,
  };
}

// ---- upgrades -----------------------------------------------------------------------------
// Each part of the Tuning screen: the icon (ui/tuning.js draws it), one plain
// sentence of what it changes, and the bar it moves ('' for looks only).
export const UPGRADES = {
  engine: { icon: 'engine', say: 'More power, so the car pulls harder from a stop.', bar: 'accel' },
  turbo: { icon: 'turbo', say: 'Boost for more power and a higher top speed.', bar: 'top' },
  brakes: { icon: 'brakes', say: 'Stronger brakes, so you stop in a shorter distance.', bar: 'stop' },
  tires: { icon: 'tires', say: 'Stickier tires, so you slide less in turns.', bar: 'grip' },
  susp: { icon: 'susp', say: 'Lower, stiffer springs, so the body leans less in turns.', bar: 'corner' },
  weight: { icon: 'weight', say: 'Lighter parts, so the car gets going quicker.', bar: 'accel' },
  spoiler: { icon: 'spoiler', say: 'A wing on the trunk. Looks only, no speed change.', bar: '' },
  bumper: { icon: 'bumper', say: 'New front and rear bumpers. Looks only.', bar: '' },
  paint: { icon: 'paint', say: 'A new color for this model. Free, looks only.', bar: '' },
  finish: { icon: 'paint', say: 'How the paint takes the light. Free, looks only.', bar: '' },
  wheels: { icon: 'wheels', say: 'New rims for this model. Free, looks only.', bar: '' },
  tint: { icon: 'tint', say: 'Darker glass all round. Free, looks only.', bar: '' },
  decal: { icon: 'decal', say: 'Racing stripes over the hood, roof and trunk. Free, looks only.', bar: '' },
  code: { icon: 'code', say: 'Send this look to a friend, or load theirs. Looks only.', bar: '' },
};
export const UPGRADE_BARS = { accel: 'Acceleration', top: 'Top speed', stop: 'Stopping', grip: 'Grip', corner: 'Cornering' };
// The ranges a bar runs over (figures of core/tuning.js: seconds, mph, feet, g, degrees).
const BAR_RANGE = { accel: [18, 2.8], top: [60, 170], stop: [200, 85], grip: [0.55, 1.2], corner: [8, 0] };
const BAR_UNIT = { accel: ' s to 60', top: ' mph', stop: ' ft to stop', grip: ' g', corner: ' deg lean' };
const FIG_KEY = { accel: 't60', top: 'top', stop: 'stop', grip: 'grip', corner: 'roll' };
/** One figure on a bar, 0.05..1 (a bigger bar is always better). */
export function figureBar(barId, v) {
  const r = BAR_RANGE[barId];
  if (!r || !Number.isFinite(v)) return 0.05;
  return Math.round(Math.max(0.05, Math.min(1, (v - r[0]) / (r[1] - r[0]))) * 1000) / 1000;
}

/**
 * The bar of a performance part, before (the fitted level) and after (the
 * level being looked at): { id, label, before, after, beforeNum, afterNum, unit, beforeText, afterText }
 * or null for a looks-only part. base: the stock spec; lv: the fitted levels.
 * Runs the short model of core/tuning.js figures (cached per tuned spec).
 */
export function upgradeBar(base, lv, part, draft) {
  const u = UPGRADES[part];
  if (!u || !u.bar || !base) return null;
  const fk = FIG_KEY[u.bar];
  const a = figures(tunedSpec(base, lv))[fk];
  const next = Object.assign({}, lv);
  next[part] = draft;
  const b = figures(tunedSpec(base, next))[fk];
  const num = (v) => (fk === 't60' || fk === 'roll' ? v.toFixed(1) : fk === 'grip' ? v.toFixed(2) : String(Math.round(v)));
  const un = BAR_UNIT[u.bar];
  return {
    id: u.bar, label: UPGRADE_BARS[u.bar], before: figureBar(u.bar, a), after: figureBar(u.bar, b),
    beforeNum: num(a), afterNum: num(b), unit: un, beforeText: num(a) + un, afterText: num(b) + un,
  };
}
