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
// Crimes raise it one level at a time, each step a little further apart
// than the last (STEP_GRACE), so a chase builds instead of jumping to five
// stars. Out of every unit's sight long enough and they give up; lying low
// (stopped, unseen) runs that clock faster, while the helicopter's beam
// only slows it. A glimpse costs some of that progress, not all of it.
//
// Chase tuning, 0.51.7 (owner: "as soon as it gets exciting, you're busted
// and that's it"): the catch is a meter (heat.bust 0..1, on the HUD) that
// fills while the police have the player stopped and drains while the
// player gets moving, never before CHASE_GRACE s into a chase.
import { clamp } from './rng.js';

export const MAX_HEAT = 5;
export const HEAVY_SPEEDING = 6; // m/s over the town limit that counts
export const COOLDOWN = [0, 9, 13, 18, 23, 28]; // seconds out of sight to escape, per level
export const FINE_PER_LEVEL = 60; // legacy per-star fine (bustFine); arrests now offer BAIL_POINTS or jail instead
// Busted (4 stars and up, 2026-12-18, owner: "getting busted and the whole
// game resetting you is very annoying"): the player picks one of three.
//   pay:   BAIL_POINTS points, stars cleared, stay where you are, a mission goes on
//   jail:  free, the old reset (stars cleared, dropped off, mission failed)
//   fight: the stars stay, the meter empties and cannot fill for REPRIEVE s
export const BAIL_POINTS = 150;
export const REPRIEVE = 12;
export const ESCAPE_REWARD_PER_LEVEL = 500; // score points (MISSIONS.md)

// The stop (finish list F6, owner 2026-12-30: "they don't really come after
// you, interact with you ... it also needs to not kill the fun because the
// cops are always after you"). Measured before: a ram at 30 mph cleared its
// own star in 25 s with a cruiser near 5 percent of the time, running raised
// nothing, and a stop was a silent toast.
//   The first star is a pull-over call. Stop and the player picks on a card
//   (ui/bustprompt.js): stay (a warning the first time in RECORD_S s, after
//   that a ticket of TICKET_POINTS), talk (TALK_CHANCE it costs nothing, else
//   the ticket, doubled on a repeat) or drive off (a pursuit: FLEE_TO stars).
//   Running: FLEE_TIME s on the move after the call makes one star
//   FLEE_TO. Running alone never goes higher; that takes ramming or violence.
//   Roadblocks at FLEE_TO stars only for a player who ran (blockDue).
//   Not always after you: for LULL s after any chase ends, and in the quiet
//   opening (facts.quiet), bumps, scares and speeding raise nothing.
// TICKET_POINTS: set by the economy thread 2026-12-30 (warning, 75, 150 = bail).
export const TICKET_POINTS = 75;
export const RECORD_S = 300;
export const TALK_CHANCE = [0.7, 0.35]; // first stop, repeat stop
export const FLEE_TIME = 12, FLEE_TO = 2;
// Running is making speed, not driving on: a calm 20 mph drive that never noticed the call is
// boxed in and stopped by the car beside it, not chased (2027-01-01: a lane-keeping autopilot at
// 20 mph was wanted up to 409 of 600 s and reached five stars; before, 5 m/s counted as running).
// The clock runs back slowly (FLEE_DECAY a second), so the corners of a real getaway do not clear it.
// 22 m/s is above every lane speed (traffic tops out at 19.9 m/s on South Beach, and the economy
// drive's calm style is capped at 22): at 15 the calm drive on 0.58.127 still "ran" on the avenues.
export const FLEE_SPEED = 22, FLEE_FOOT = 3; // m/s: faster than this after the pull-over call is running
export const FLEE_DECAY = 0.25;
// Driving offences alone (ramming, scaring people, speeding) stop at this many stars: SWAT, the
// army and the tank take violence (shots, explosions, people hurt, a police car destroyed).
export const DRIVE_MAX = 3;
// While the police are making a stop (under this many stars) a bump with a police car slower than
// RAM_POLICE_STOP m/s is no ram: the car that cuts in to box a slow driver in brakes in front of it.
export const STOP_BELOW = 3, RAM_POLICE_STOP = 10;
// Waved off: under STOP_BELOW stars in a chase that began as a stop (heat.hailed), a player who did not run and has done nothing more for
// WAVE_S s of driving on (facts.moving) with the police on them (facts.escorted) is let go
// with a word, as after a stop. A player who stops is dealt with by the stop itself.
// (The car beside a slow driver rides along and cannot make it stop: the same autopilot was
// escorted for minutes.) Counts as a warning on the record; no reward.
export const WAVE_S = [0, 30, 45];
export const LULL = 45;
/** Is the player running from the police? contact: a unit has had the player in sight this chase (the pull-over call was made). */
export const isFleeing = (speed, inCar, contact) => !!contact && Math.abs(speed || 0) > (inCar ? FLEE_SPEED : FLEE_FOOT);
export const STOP_STAY = 'stay', STOP_TALK = 'talk', STOP_RUN = 'run';
const DEAL = { fine: 0, ok: true, line: '' };
/**
 * What a stop costs. choice: STOP_STAY or STOP_TALK; repeat: stopped before
 * within RECORD_S s; roll: 0..1 from the seeded dice; money: spendable points.
 * Never more than the player has. Returns a shared { fine, ok, line }.
 */
export function stopDeal(choice, repeat, roll, money, out = DEAL) {
  const talk = choice === STOP_TALK;
  out.ok = talk ? roll < TALK_CHANCE[repeat ? 1 : 0] : true;
  let fine = talk ? (out.ok ? 0 : TICKET_POINTS * (repeat ? 2 : 1)) : repeat ? TICKET_POINTS : 0;
  fine = Math.max(0, Math.min(fine, Number.isFinite(money) ? Math.floor(money) : 0));
  out.fine = fine;
  out.line = talk
    ? out.ok ? 'The officer buys it. Off you go!' : fine > 0 ? `Nice try. Ticket: ${fine} points.` : 'Nice try. Off with a warning.'
    : fine > 0 ? `Ticket: ${fine} points. Stars cleared.` : 'Pulled over! Off with a warning.';
  return out;
}

// What each level brings.
//   units, swat, military: ground units of each kind on the chase
//   block: roadblocks of two cars ahead, one every blockEvery seconds at
//   most, the first not before blockAfter seconds of the chase; heli: the police helicopter;
//   tank: the police tank; cap: every active pursuer at most (chase cars,
//   roadblock cars, vans, trucks, the helicopter and the tank: phone budget)
//   every: seconds between spawn attempts; launch: m/s a new chase unit
//   starts at; pace: top-speed multiplier of chase units.
// Seconds a 2 star chase runs before its first roadblock (tuning value). At 0
// a block stood about 10 s into every 2 star chase since 0.58.47 freed the
// live cap for it: a short low chase should be outrun first. Higher levels
// block at once.
export const BLOCK_AFTER_2 = 40;
export const LEVEL_RULES = [
  { units: 0, swat: 0, military: 0, block: false, blockEvery: 0, heli: false, tank: false, cap: 0, every: 1.2, launch: 12, pace: 1 },
  { units: 1, swat: 0, military: 0, block: false, blockEvery: 0, heli: false, tank: false, cap: 3, every: 1.2, launch: 12, pace: 1 },
  { units: 2, swat: 0, military: 0, block: true, blockAfter: BLOCK_AFTER_2, blockEvery: 40, heli: false, tank: false, cap: 5, every: 1.0, launch: 14, pace: 1.05 },
  { units: 3, swat: 0, military: 0, block: true, blockEvery: 30, heli: true, tank: false, cap: 6, every: 0.8, launch: 17, pace: 1.1 },
  { units: 3, swat: 2, military: 0, block: true, blockEvery: 20, heli: true, tank: false, cap: 8, every: 0.6, launch: 21, pace: 1.16 },
  { units: 2, swat: 2, military: 2, block: true, blockEvery: 20, heli: true, tank: true, cap: 10, every: 0.6, launch: 21, pace: 1.16 },
];
/** May this chase have a roadblock yet? chase: seconds since the stars came on (heat.chase). */
// (At two stars only in a pursuit, `pursuit`: two stars from bumps alone are a stop. pursuitOn(heat) says which.)
export const pursuitOn = (heat) => !!heat.ran || !heat.hailed;
export const blockDue = (level, chase, pursuit = true) => { const r = heatRules(level); return !!r.block && chase >= (r.blockAfter || 0) && (level > FLEE_TO || !!pursuit); };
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

// Seconds after a step to this level before the next step may come.
export const STEP_GRACE = [0, 8, 12, 16, 20, 20];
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
export const HIDE_RATE = 2; // escape clock speed lying low (stopped, nobody sees you)
// Seconds of escape progress one second in sight costs (it used to reset at once).
export const SEEN_DRAIN = 3;
export const BUST_TIME = 4.5; // s stopped beside a police car to fill the bust meter
export const FOOT_BUST_TIME = 2.5; // s on foot within an officer's reach
export const BUST_DRAIN = 0.5; // meter per second drained while the player gets free (2 s from full)
export const CHASE_GRACE = 6; // s into a chase before the meter may fill at all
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
    bust: 0, // 0..1 bust meter (HUD); full: caught
    chase: 0, // seconds since the stars came on
    reprieve: 0, // seconds left in which the bust meter cannot fill ("keep fighting")
    escapedLevel: 0, // level of the last escape (for the reward)
    hailed: false, // this chase began as a stop for a driving offence (set by updateHeat; stars a mission stages, and violence, are pursuits)
    escort: 0, // seconds driven on calmly with the police on the player (WAVE_S: waved off)
    flee: 0, // seconds running with a unit on the player (FLEE_TIME: a pursuit)
    ran: false, // this chase became a pursuit by running or driving off from a stop
    lull: 0, // seconds left in which minor offences raise nothing (after a chase; not cleared by resetHeat)
    record: 0, // seconds left in which a stop is a repeat (not cleared by resetHeat)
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
  heat.bust = 0;
  heat.chase = 0;
  heat.reprieve = 0;
  heat.flee = 0;
  heat.escort = 0;
  heat.ran = false;
  heat.hailed = false;
  return heat;
}

// One step of the heat rules. Returns 'up' when the level rose,
// 'escaped' (once) when the police lost the player, else null.
// facts: { speeding, crashedTraffic, passedCop, startledPed, seenByPolice, inCar,
//          atSea, airborne, enabled, violence (heat points this step),
//          spotted (only the helicopter sees the player), hiding (stopped,
//          out of every unit's sight), quiet (the quiet opening),
//          fleeing (isFleeing: making speed after the pull-over call),
//          moving (faster than the catch rule's standstill), escorted (a unit
//          that has found the player sees them or is close by) }
// Also returns 'fled' when running turned the first star into a pursuit, and
// 'waved' (once) when the police let a calm player go (WAVE_S).
export function updateHeat(heat, dt, facts) {
  if (!facts || facts.enabled === false) {
    resetHeat(heat);
    return null;
  }
  if (!(dt > 0)) return null;
  if (heat.grace > 0) heat.grace = Math.max(0, heat.grace - dt);
  const away = !!(facts.atSea || facts.airborne);
  const seen = !!facts.seenByPolice && !away;

  if (heat.lull > 0) heat.lull = Math.max(0, heat.lull - dt);
  if (heat.record > 0) heat.record = Math.max(0, heat.record - dt);
  // Left alone: just after a chase, and in the quiet opening, minor offences raise nothing.
  const minor = !(heat.level === 0 && (heat.lull > 0 || facts.quiet));
  let add = 0;
  if (!minor) {
    heat.speedTime = 0;
    if (facts.violence > 0 && Number.isFinite(facts.violence)) add += facts.violence;
    return stepLevel(heat, dt, facts, add, away, seen);
  }
  if (facts.crashedTraffic) add += RAM_POINTS;
  // Blowing past a patrol car at heavy speed, close by: as plain to the
  // officer as a ram (the slow clock below is for speeding seen from afar).
  if (facts.passedCop) add += RAM_POINTS;
  if (facts.startledPed) add += PED_POINTS;
  const speeding = facts.inCar && !away ? +facts.speeding || 0 : 0;
  if (speeding > HEAVY_SPEEDING && seen) {
    heat.speedTime += dt;
    if (heat.speedTime > SPEED_DELAY) add += SPEED_RATE * dt;
  } else {
    heat.speedTime = Math.max(0, heat.speedTime - dt * 0.5);
  }
  // Driving alone (bumps, scares, speeding) never brings the heavy response (DRIVE_MAX).
  if (heat.level >= DRIVE_MAX) add = 0;
  if (facts.violence > 0 && Number.isFinite(facts.violence)) add += facts.violence;
  return stepLevel(heat, dt, facts, add, away, seen);
}

function stepLevel(heat, dt, facts, add, away, seen) {
  // Pending points fade only after a calm spell.
  if (add > 0) {
    heat.points = Math.min(heat.points + add, heat.level >= MAX_HEAT ? 1 : 1.5);
    heat.calm = 0;
  } else if ((heat.calm += dt) > CALM_TIME) heat.points = Math.max(0, heat.points - POINT_DECAY * dt);

  if (heat.level >= heat.ceiling && heat.points > 0.9) heat.points = 0.9; // at the ceiling: no step up
  if (heat.points >= 1 && heat.grace <= 0 && heat.level < MAX_HEAT) {
    if (heat.level === 0) {
      heat.chase = 0;
      heat.hailed = !(facts.violence > 0);
    } else if (facts.violence > 0) heat.hailed = false;
    heat.level++;
    heat.points -= 1;
    heat.grace = STEP_GRACE[heat.level];
    heat.unseen = 0;
    heat.cooldown = 0;
    return 'up';
  }
  if (heat.level >= MAX_HEAT && heat.points > 1) heat.points = 1;

  // Running from the first star: a pursuit (never higher by running alone).
  if (heat.level > 0 && heat.level < FLEE_TO && heat.level < heat.ceiling) {
    if (facts.fleeing && !away) heat.flee += dt;
    else heat.flee = Math.max(0, heat.flee - dt * FLEE_DECAY);
    if (heat.flee >= FLEE_TIME) {
      heat.flee = 0;
      heat.ran = true;
      heat.level = FLEE_TO;
      heat.grace = STEP_GRACE[heat.level];
      heat.unseen = 0;
      heat.cooldown = 0;
      return 'fled';
    }
  } else heat.flee = 0;

  // Waved off (WAVE_S).
  if (heat.level > 0 && heat.level < STOP_BELOW && heat.hailed && !heat.ran && !away) {
    if (add > 0 || facts.fleeing) heat.escort = 0;
    else if (facts.escorted && facts.moving) heat.escort += dt;
    if (heat.escort >= WAVE_S[heat.level]) {
      resetHeat(heat, 2);
      heat.record = RECORD_S;
      return 'waved';
    }
  } else heat.escort = 0;

  if (heat.level > 0) {
    heat.chase += dt;
    if (seen) heat.unseen = Math.max(0, heat.unseen - dt * SEEN_DRAIN);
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
// (The plain pull-over half of updateCatch, kept for its tests.)
export function updateBust(heat, dt, facts) {
  if (heat.level <= 0 || !facts) {
    heat.bust = 0;
    return false;
  }
  const r = updateCatch(heat, dt, facts.onFoot ? facts : { ...facts, units: 0, fighting: false });
  return r !== BUST_NONE;
}

// The catch rule the police system runs (docs/PLAYTEST.md 2: a chase that
// catches the player needs an ending at every star level). One meter,
// heat.bust 0..1, shown on the HUD under the stars:
//   stopped in a car within BUST_DIST_CAR m of a police car: full in BUST_TIME s
//   "cornered", stopped in a car with CORNER_UNITS police units (cars, or
//   officers on foot) within CORNER_DIST m: full in CORNER_TIME s
//   on foot within BUST_DIST_FOOT m of a police car or officer: full in FOOT_BUST_TIME s
// Anything else (driving off, backing out, running clear) drains it at
// BUST_DRAIN a second, so a scrape that gets free keeps the chase going.
// It never fills in the first CHASE_GRACE s of a chase, nor while
// heat.reprieve runs (the player chose to keep fighting).
//   1 or 2 stars: BUST_WARNING ("Pulled over! Off with a warning.")
//   3 stars: no catch at all; outrun them or fight
//   4 stars and up: BUST_ARREST (the player picks: pay BAIL_POINTS, jail,
//   or keep fighting; systems/police.js)
// Giving up means holding fire too: while `fighting` (the player did
// violence in the last CORNER_TIME s) cornering does not count.
// facts: { playerSpeed, copDist, onFoot, inCar, units (police units within
// CORNER_DIST m), fighting }.
export const CORNER_TIME = 6;
export const CORNER_DIST = 20;
export const CORNER_UNITS = 2;
export const WARN_UNTIL = 2; // stars: a pull-over warning at this level and below
export const ARREST_FROM = 4; // stars: an arrest from here up (owner 2026-12-18: only at a really high level)
export const BUST_NONE = 0, BUST_WARNING = 1, BUST_ARREST = 2;
export function updateCatch(heat, dt, facts) {
  if (heat.level <= 0 || !facts) {
    heat.bust = 0;
    return BUST_NONE;
  }
  if (!(dt > 0)) return BUST_NONE;
  if (heat.reprieve > 0) heat.reprieve = Math.max(0, heat.reprieve - dt);
  const kind = heat.level >= ARREST_FROM ? BUST_ARREST : BUST_WARNING;
  let fill = 0;
  if (heat.reprieve > 0 || (heat.level > WARN_UNTIL && heat.level < ARREST_FROM)) {
    // no catch
  } else if (facts.onFoot) {
    if (facts.copDist < BUST_DIST_FOOT) fill = 1 / FOOT_BUST_TIME;
  } else if (facts.inCar && Math.abs(facts.playerSpeed) < BUST_SPEED) {
    if (facts.copDist < BUST_DIST_CAR) fill = 1 / BUST_TIME;
    else if (facts.units >= CORNER_UNITS && !facts.fighting) fill = 1 / CORNER_TIME;
  }
  if (fill > 0 && heat.chase >= CHASE_GRACE) {
    heat.bust += dt * fill;
    if (heat.bust >= 1 - 1e-9) {
      heat.bust = 0;
      return kind;
    }
  } else if (fill <= 0) heat.bust = Math.max(0, heat.bust - dt * BUST_DRAIN);
  return BUST_NONE;
}

// Can the player pay their way out of an arrest?
/**
 * The RESPAWN button while wanted: 'free' (no stars, or the testing profile), 'paid' (BAIL_POINTS were
 * taken from `wallet`, the stars clear) or 'keep' (too few points: the stars stay).
 */
export function respawnToll(stars, wallet, free = false) {
  if (!(stars > 0) || free) return 'free';
  return wallet && typeof wallet.spendPoints === 'function' && wallet.spendPoints(BAIL_POINTS, 'Respawn') ? 'paid' : 'keep';
}
export const canPayBail = (money) => Number.isFinite(money) && money >= BAIL_POINTS;

// The fine of an arrest: FINE_PER_LEVEL a star, never more than the player has.
export function bustFine(level, money) {
  const m = Number.isFinite(money) ? Math.floor(money) : 0;
  return Math.max(0, Math.min(FINE_PER_LEVEL * Math.max(0, level | 0), m));
}

export const escapeReward = (level) => ESCAPE_REWARD_PER_LEVEL * Math.max(0, level | 0);
