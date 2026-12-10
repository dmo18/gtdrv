// Police heat: the five-star ladder (docs/FEEL.md "five stars: police,
// helicopters, SWAT, military"). Pure rules, no three.js, no DOM; the
// police system (src/systems/police.js) feeds the facts and fields what
// each level calls for.
//
// The ladder (one star per level):
//   1  patrol cars follow (and pull you over when you stop)
//   2  more cars, officers step out, roadblocks ahead
//   3  the police helicopter with its searchlight, SMGs, ramming
//   4  SWAT trucks join, heavier pursuit
//   5  military: the police tank and army trucks
// Crimes raise it one level at a time (a few seconds apart). Out of every
// unit's sight long enough and they give up; lying low (stopped, unseen)
// runs that clock faster, while the helicopter's beam only slows it.
import { clamp } from './rng.js';

export const MAX_HEAT = 5;
export const HEAVY_SPEEDING = 6; // m/s over the town limit that counts
export const COOLDOWN = [0, 12, 18, 25, 32, 40]; // seconds out of sight to escape, per level
export const FINE_PER_LEVEL = 60; // points per star an arrest costs (3 stars and up; a warning at 1 or 2 stars is free)
export const ESCAPE_REWARD_PER_LEVEL = 500; // score points (MISSIONS.md)

// What each level brings.
//   units, swat, military: ground units of each kind on the chase
//   block: roadblocks of two cars ahead, one every blockEvery seconds at
//   most; heli: the police helicopter;
//   tank: the police tank; cap: every active pursuer at most (chase cars,
//   roadblock cars, vans, trucks, the helicopter and the tank: phone budget)
//   every: seconds between spawn attempts; launch: m/s a new chase unit
//   starts at; pace: top-speed multiplier of chase units.
export const LEVEL_RULES = [
  { units: 0, swat: 0, military: 0, block: false, blockEvery: 0, heli: false, tank: false, cap: 0, every: 1.2, launch: 12, pace: 1 },
  { units: 1, swat: 0, military: 0, block: false, blockEvery: 0, heli: false, tank: false, cap: 3, every: 1.2, launch: 12, pace: 1 },
  { units: 2, swat: 0, military: 0, block: true, blockEvery: 40, heli: false, tank: false, cap: 5, every: 1.0, launch: 14, pace: 1.05 },
  { units: 3, swat: 0, military: 0, block: true, blockEvery: 30, heli: true, tank: false, cap: 6, every: 0.8, launch: 17, pace: 1.1 },
  { units: 3, swat: 2, military: 0, block: true, blockEvery: 20, heli: true, tank: false, cap: 8, every: 0.6, launch: 21, pace: 1.16 },
  { units: 2, swat: 2, military: 2, block: true, blockEvery: 20, heli: true, tank: true, cap: 10, every: 0.6, launch: 21, pace: 1.16 },
];
export const heatRules = (level) => LEVEL_RULES[Math.max(0, Math.min(MAX_HEAT, level | 0))];
// Patrol cars wanted on the chase at a level (`max`: the system's cap on them).
export const unitsFor = (level, max = 3) => Math.min(heatRules(level).units, max);
// All ground units wanted on the chase (patrol cars, SWAT trucks, army trucks).
export const groundFor = (level, max = 3) => {
  const r = heatRules(level);
  return unitsFor(level, max) + r.swat + r.military;
};
// Active pursuers at most at a level (3 / 5 / 6 / 8 / 10).
export const pursuitCap = (level) => heatRules(level).cap;
// HUD stars 0..5: one per level.
export const wantedStars = (level) => Math.max(0, Math.min(MAX_HEAT, level | 0));

// Which ground unit to send next, or '' for none. `n` counts what is on
// the chase now: { police, swat, military, total } (total: every active
// pursuer, roadblocks, helicopter and tank included). Heavy units first, so
// a level step shows at once.
export function nextUnit(level, n, max = 3) {
  const r = heatRules(level);
  if (!(level > 0) || n.total >= r.cap) return '';
  if (n.military < r.military) return 'military';
  if (n.swat < r.swat) return 'swat';
  if (n.police < unitsFor(level, max)) return 'police';
  return '';
}
// Is a unit of this kind one too many at the level?
export function unitSpare(level, kind, count, max = 3) {
  const r = heatRules(level);
  const want = kind === 'swat' ? r.swat : kind === 'military' ? r.military : unitsFor(level, max);
  return count > want;
}

// The toast when the level rises.
export function heatMessage(before, level) {
  if (before === 0) return 'The police want a word!';
  return level === 2 ? 'Roadblocks ahead!' : level === 3 ? 'Helicopter overhead!'
    : level === 4 ? 'SWAT is rolling in!' : level >= 5 ? 'The army is on your tail!' : 'More patrol cars on your tail';
}

const GRACE = 4; // seconds between level steps
const RAM_POINTS = 1;
const PED_POINTS = 0.5;
const SPEED_DELAY = 3; // seconds of seen speeding before it counts
const SPEED_RATE = 0.15; // points per second after that
const POINT_DECAY = 0.03;
const CALM_TIME = 10;
export const SPOTTED_RATE = 0.35; // escape clock speed while only the helicopter's beam is on you
// A unit on the chase within CLOSE_R m has the player all but in sight
// (just round the corner, turning back): the escape clock runs as slow as
// under the helicopter's beam, and lying low there is not hiding (2026-12-10:
// a cruiser driving on past a player who stopped beside it lost its star in
// 8 s while it turned round 40 to 100 m off).
export const CLOSE_R = 120;
export const HIDE_RATE = 1.5; // escape clock speed lying low (stopped, nobody sees you)
const BUST_TIME = 2.5;
const BUST_SPEED = 2;
const BUST_DIST_CAR = 7;
const BUST_DIST_FOOT = 5;

export function createHeat() {
  return {
    level: 0,
    ceiling: MAX_HEAT, // the level a street event's heat escape lets it climb to (events.js); MAX_HEAT: no limit
    points: 0, // pending infractions; 1 point = one level step
    calm: 0, // seconds since the last infraction
    grace: 0,
    unseen: 0, // seconds continuously out of sight
    cooldown: 0, // 0..1 progress toward escaping (HUD blink)
    speedTime: 0,
    bustTime: 0,
    escapedLevel: 0, // level of the last escape (for the reward)
  };
}

export function resetHeat(heat, grace = 0) {
  heat.level = 0;
  heat.points = 0;
  heat.calm = 0;
  heat.grace = grace;
  heat.unseen = 0;
  heat.cooldown = 0;
  heat.speedTime = 0;
  heat.bustTime = 0;
  return heat;
}

// One step of the heat rules. Returns 'up' when the level rose,
// 'escaped' (once) when the police lost the player, else null.
// facts: { speeding, crashedTraffic, passedCop, startledPed, seenByPolice, inCar,
//          atSea, airborne, enabled, violence (heat points this step),
//          spotted (only the helicopter sees the player), hiding (stopped,
//          out of every unit's sight) }
export function updateHeat(heat, dt, facts) {
  if (!facts || facts.enabled === false) {
    resetHeat(heat);
    return null;
  }
  if (!(dt > 0)) return null;
  if (heat.grace > 0) heat.grace = Math.max(0, heat.grace - dt);
  const away = !!(facts.atSea || facts.airborne);
  const seen = !!facts.seenByPolice && !away;

  let add = 0;
  if (facts.crashedTraffic) add += RAM_POINTS;
  // Blowing past a patrol car at heavy speed, close by: as plain to the
  // officer as a ram (the slow clock below is for speeding seen from afar).
  if (facts.passedCop) add += RAM_POINTS;
  if (facts.startledPed) add += PED_POINTS;
  if (facts.violence > 0 && Number.isFinite(facts.violence)) add += facts.violence;
  const speeding = facts.inCar && !away ? +facts.speeding || 0 : 0;
  if (speeding > HEAVY_SPEEDING && seen) {
    heat.speedTime += dt;
    if (heat.speedTime > SPEED_DELAY) add += SPEED_RATE * dt;
  } else {
    heat.speedTime = Math.max(0, heat.speedTime - dt * 0.5);
  }
  // Pending points fade only after a calm spell.
  if (add > 0) {
    heat.points = Math.min(heat.points + add, heat.level >= MAX_HEAT ? 1 : 1.5);
    heat.calm = 0;
  } else if ((heat.calm += dt) > CALM_TIME) heat.points = Math.max(0, heat.points - POINT_DECAY * dt);

  if (heat.level >= heat.ceiling && heat.points > 0.9) heat.points = 0.9; // at the ceiling: no step up
  if (heat.points >= 1 && heat.grace <= 0 && heat.level < MAX_HEAT) {
    heat.level++;
    heat.points -= 1;
    heat.grace = GRACE;
    heat.unseen = 0;
    heat.cooldown = 0;
    return 'up';
  }
  if (heat.level >= MAX_HEAT && heat.points > 1) heat.points = 1;

  if (heat.level > 0) {
    if (seen) heat.unseen = 0;
    else {
      const rate = away ? 1.5 : facts.spotted || facts.close ? SPOTTED_RATE : facts.hiding ? HIDE_RATE : 1;
      heat.unseen += dt * rate;
    }
    const need = COOLDOWN[Math.min(MAX_HEAT, heat.level)];
    heat.cooldown = clamp(heat.unseen / need, 0, 1);
    if (heat.unseen >= need) {
      heat.escapedLevel = heat.level;
      resetHeat(heat, 2);
      return 'escaped';
    }
  } else {
    heat.unseen = 0;
    heat.cooldown = 0;
  }
  return null;
}

// Pulled over? facts: { playerSpeed, copDist (nearest police car center,
// meters), onFoot, inCar }. Returns true on the step the bust happens.
export function updateBust(heat, dt, facts) {
  if (heat.level <= 0 || !facts) {
    heat.bustTime = 0;
    return false;
  }
  const d = facts.copDist;
  if (facts.onFoot) {
    heat.bustTime = 0;
    return d < BUST_DIST_FOOT;
  }
  if (facts.inCar && Math.abs(facts.playerSpeed) < BUST_SPEED && d < BUST_DIST_CAR) {
    heat.bustTime += dt;
    if (heat.bustTime >= BUST_TIME) {
      heat.bustTime = 0;
      return true;
    }
  } else heat.bustTime = 0;
  return false;
}

// The catch rule the police system runs (docs/PLAYTEST.md 2: a chase that
// catches the player needs an ending at every star level). It is
// updateBust's rule, unchanged, plus "cornered": stopped in a car with
// CORNER_UNITS police units (cars, or officers on foot) within CORNER_DIST
// m for CORNER_TIME s, however far the nearest car's center is. One clock
// (heat.bustTime) for both: cornered fills it slower.
//   1 or 2 stars: BUST_WARNING ("Pulled over! Off with a warning.")
//   3 stars and up: BUST_ARREST ("Busted": a small fine, stars cleared,
//   dropped off at home)
// Giving up means holding fire too: while `fighting` (the player did
// violence in the last CORNER_TIME s) the cornered clock stays at 0.
// facts: updateBust's, plus units (police units within CORNER_DIST m)
// and fighting.
export const CORNER_TIME = 4;
export const CORNER_DIST = 20;
export const CORNER_UNITS = 2;
export const ARREST_FROM = 3; // stars
export const BUST_NONE = 0, BUST_WARNING = 1, BUST_ARREST = 2;
export function updateCatch(heat, dt, facts) {
  if (heat.level <= 0 || !facts) {
    heat.bustTime = 0;
    return BUST_NONE;
  }
  const kind = heat.level >= ARREST_FROM ? BUST_ARREST : BUST_WARNING;
  if (facts.onFoot) {
    heat.bustTime = 0;
    return facts.copDist < BUST_DIST_FOOT ? kind : BUST_NONE;
  }
  if (facts.inCar && Math.abs(facts.playerSpeed) < BUST_SPEED) {
    if (facts.copDist < BUST_DIST_CAR) heat.bustTime += dt;
    else if (facts.units >= CORNER_UNITS && !facts.fighting) heat.bustTime += dt * (BUST_TIME / CORNER_TIME);
    else heat.bustTime = 0;
    if (heat.bustTime >= BUST_TIME) {
      heat.bustTime = 0;
      return kind;
    }
  } else heat.bustTime = 0;
  return BUST_NONE;
}

// The fine of an arrest: FINE_PER_LEVEL a star, never more than the player has.
export function bustFine(level, money) {
  const m = Number.isFinite(money) ? Math.floor(money) : 0;
  return Math.max(0, Math.min(FINE_PER_LEVEL * Math.max(0, level | 0), m));
}

export const escapeReward = (level) => ESCAPE_REWARD_PER_LEVEL * Math.max(0, level | 0);
