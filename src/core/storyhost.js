// Story host rules (docs/DESIGN_PLAY.md 4, package 3): how a story mission
// becomes a run of the mission runner (src/core/mission.js), the start
// ring, the lines the host shows (Next, result, reward names) and the dim
// rule for the old pins. Pure: no three.js, no DOM, no clock, no randomness.
// The game system that uses it is src/systems/story.js.
import { KINDS, checkMission, MAX_TEXT } from './mission.js';
import { formatDistance } from './units.js';
import { shortStreet } from './route.js';
import { CHAINS, CHAIN_IDS, CONTACTS, REWARD_IDS } from '../world/sbstory.js';
import { chainDoneCount, rewardOf, REWARD_WHERE } from './story.js';

export const START_R = 9; // m: the start ring's radius
export const START_SPEED = 1.5; // m/s: slower than this inside the ring offers the mission
export const BRIEF_S = 4; // s the briefing card waits before the mission starts by itself
export const RESULT_S = 4; // s the result card stays unless tapped
// The result while the car moves (QA report 0.48.2, PJ-0482-01): a compact
// medal at the top right, never over the road ahead; the full card (time,
// what you got) once the car is (nearly) still.
export const RESULT_MINI_S = 8; // s the compact medal stays while the car keeps moving
export const RESULT_MOVE = 2.5; // m/s: faster than this, the compact medal
export const RESULT_STILL = 1; // m/s: slower than this, the full card
export const CLEAR_AHEAD = 80; // m of moving traffic cleared ahead of a retry
export const NEXT_DELAY_S = 1.5; // s of play before the "Next:" line on resume
export const GOAL_R = 10; // m: a go ring's radius when the data gives none
export const STOP_R = 8; // m: a stop or park ring's radius when the data gives none
export const BEAT_NUDGE = 20; // s of no progress in a beat before its line repeats (A1)
export const WAIT_LONG = 3600; // s: a stage that waits for the host's signal, not for time
export const SKIP_LINE = 'Skipped';
export const GOLD = '#ffc83d'; // the gold Next pin
export const DIM_ALPHA = 0.35; // a dimmed gate or job pin (owner decision 5: dimmed, never locked)
export const DIM_TYPES = { street: true, stunt: true, delivery: true, boat: true, sky: true }; // gate and job pins

// The contacts' circles (docs/DESIGN_PLAY.md 2.3).
export const CONTACT_COLORS = {
  oda: '#ff9a3c', // tangerine
  pip: '#4f86d9', // wrench blue
  kip: '#f2cf3a', // show yellow
  nia: '#e0474c', // press red
  brine: '#3fb59a', // sea green
  toad: '#7ec8f2', // sky blue
};

// What the result card calls each reward (3.3). Every REWARD_ID has a name (test).
export const REWARD_NAMES = {
  'safehouse-1': 'Room 6', 'weapon-rattler': 'Pocket Rattler', 'outfit-bowling': 'Bowling shirt',
  'car-firstkeys': 'Shoreline', 'car-van': 'Hotel van', 'car-sports': 'Sports car', 'outfit-valet': 'Valet jacket',
  'weapon-buzzbox': 'Buzzbox', 'car-bigtide': 'The Big Tide', 'look-chrome': 'Chrome finish',
  'car-varga': 'Varga Special', 'look-varga': 'Varga paint', 'bike-sport': 'Sport bike',
  'car-sunchaser': 'Sunchaser', 'look-goldwheels': 'Gold wheels', 'car-ghostwake': 'Ghostwake',
  'bike-street': 'Street bike', 'outfit-stunt': 'Stunt jumpsuit', 'weapon-thumper': 'Barnyard Thumper',
  'weapon-fizzpop': 'Fizzpop Cans', 'outfit-gold': 'Gold jumpsuit', 'car-tidewinder': 'Tidewinder',
  'outfit-press': 'Press vest', 'car-nightheron': 'Night Heron', 'radio-station': 'Gullspeak late edition', // owner decision 4: headlines on the talk station, no new station
  'boat-speed': 'Speedboat', 'safehouse-brine': 'Brine\'s kiosk', 'boat-fast': 'Fast boat', 'boat-big': 'Big boat',
  'weapon-mines': 'Barnacle Mines', 'outfit-aviator': 'Aviator outfit', 'weapon-gull': 'Gull Lobber',
  'heli-search': 'Searchlight helicopter', 'safehouse-penthouse': 'Penthouse pad', 'camera-zoom': 'Camera zoom 5x',
};
export const rewardName = (id) => (Object.hasOwn(REWARD_NAMES, id) ? REWARD_NAMES[id] : String(id));
/** The result card's name of a reward with where it is now: "Hotel van in your bay", "Pocket Rattler in hand". */
export function rewardCardName(id) {
  const r = rewardOf(id);
  return rewardName(id) + (r && REWARD_WHERE[r.kind] ? ' ' + REWARD_WHERE[r.kind] : '');
}

export const firstName = (contactId) => (Object.hasOwn(CONTACTS, contactId) ? CONTACTS[contactId].name.split(' ')[0] : '');
export const initialsOf = (contactId) => (Object.hasOwn(CONTACTS, contactId) ? CONTACTS[contactId].initials : '?');
export const colorOf = (contactId) => (Object.hasOwn(CONTACT_COLORS, contactId) ? CONTACT_COLORS[contactId] : GOLD);

/** 83.4 s as "1:23.4". */
export function clockText(s) {
  const t = Math.max(0, Number.isFinite(s) ? s : 0);
  const m = Math.floor(t / 60), rest = t - m * 60, whole = Math.floor(rest);
  return m + ':' + (whole < 10 ? '0' : '') + whole + '.' + Math.floor((rest - whole) * 10);
}

/**
 * The resume line, at most MAX_TEXT characters: "Next: Oda, Ocean Dr, 0.4 mi";
 * the street goes first when the line would be longer.
 */
export function nextLine(contactId, street, meters) {
  const who = firstName(contactId) || 'Next';
  const far = formatDistance(meters);
  const st = shortStreet(street || '');
  const full = 'Next: ' + who + (st ? ', ' + st : '') + ', ' + far;
  if (full.length <= MAX_TEXT) return full;
  return ('Next: ' + who + ', ' + far).slice(0, MAX_TEXT);
}

/**
 * The result card's three lines: medal, time, what you got. `name(id)` names
 * a reward (default rewardName; the game passes core/story.js rewardCardName,
 * which also says where the thing is: "Hotel van in your bay").
 */
export function resultLines(r, time, rewards, name = rewardName) {
  const medal = r && r.medal ? r.medal.charAt(0).toUpperCase() + r.medal.slice(1) + ' medal' : 'Done';
  let got = '';
  for (let i = 0; i < rewards.length; i++) got += (i ? ', ' : '') + name(rewards[i]);
  return [medal, 'Time ' + clockText(time), got ? 'You got: ' + got : (r && r.upgraded ? 'Better medal kept' : 'Replay: best medal kept')];
}

/**
 * The result's look at `speed` (m/s): 'mini' (the compact medal) or 'full'.
 * Between RESULT_STILL and RESULT_MOVE the look stays as it was, so a car
 * rolling to a stop does not flicker; with no look yet, anything faster
 * than RESULT_STILL is 'mini'. On foot it is always 'mini'; 'open' (the
 * player tapped the medal) stays the full card until closed.
 */
export function resultLook(prev, speed, onFoot = false) {
  // On foot (QA 0.48.4): the full card covered the walker's upper body and
  // the street, so a passive result stays the compact medal; a tap opens it ('open').
  if (prev === 'open') return 'open';
  if (onFoot) return 'mini';
  const s = Math.abs(speed) || 0;
  if (s > RESULT_MOVE) return 'mini';
  if (s < RESULT_STILL) return 'full';
  return prev === 'mini' || prev === 'full' ? prev : 'mini';
}

/** True when the district's chain has at least one mission done (its old pins light up). */
export function districtOpen(st, district) {
  for (let i = 0; i < CHAIN_IDS.length; i++) {
    const c = CHAIN_IDS[i];
    if (CHAINS[c].district === district) return chainDoneCount(st, c) > 0;
  }
  return true; // not a story district: never dimmed
}

// Table stage kinds (src/world/sbstory.js STAGE_KINDS) the host turns into runner stages.
const PLACE_KIND = { go: 'goto', stop: 'goto', park: 'goto' };

/**
 * One stage of the story table (or of registered content) as a runner stage,
 * or null when it cannot be run yet (a place kind with no place, a kind that
 * needs its package's content). `resolve(place)` returns { x, z } or null.
 * Runner kinds (core/mission.js KINDS) pass through. Extra fields stay on the
 * stage for the host: host ('board' | 'flow' | 'style' | ''), vehicle (the
 * craft kind or spec the stage needs), spawn, pose.
 */
export function translateStage(s, resolve, hooks = false) {
  if (!s || typeof s.kind !== 'string') return null;
  const out = { ...s };
  if (!(s.limit > 0)) delete out.limit;
  const k = s.kind;
  if (KINDS.indexOf(k) >= 0) {
    if (k === 'race' && !hooks) return null; // who finished first: the content's snapshot hook says
    if ((k === 'goto' || k === 'deliver') && !(Number.isFinite(s.x) && Number.isFinite(s.z))) {
      const p = s.at && resolve ? resolve(s.at) : null;
      if (!p) return null;
      out.x = p.x; out.z = p.z;
    }
    return out;
  }
  if (PLACE_KIND[k]) {
    let x = s.x, z = s.z;
    if (!(Number.isFinite(x) && Number.isFinite(z))) {
      const p = s.at && resolve ? resolve(s.at) : null;
      if (!p) return null;
      x = p.x; z = p.z;
    }
    out.kind = 'goto';
    out.x = x; out.z = z;
    out.r = s.r > 0 ? s.r : k === 'go' ? GOAL_R : STOP_R;
    if (k !== 'go') out.stop = true;
    return out;
  }
  if (k === 'board') { out.kind = 'wait'; out.wait = WAIT_LONG; out.beat = true; out.host = 'board'; return out; }
  if (k === 'beat') { out.kind = 'wait'; out.wait = s.wait > 0 ? s.wait : WAIT_LONG; out.beat = true; out.host = 'flow'; if (!(s.nudge > 0)) out.nudge = BEAT_NUDGE; return out; }
  if (k === 'hold') {
    out.kind = 'timer';
    if (s.style > 0) { out.host = 'style'; out.hold = s.hold > 0 ? s.hold : 1 / 60; return out; }
    if (!hooks) return null; // which condition: the content's snapshot hook says
    out.hold = s.hold > 0 ? s.hold : 1;
    return out;
  }
  if (k === 'photo') { out.kind = 'photograph'; out.need = s.need >= 1 ? s.need : 1; return out; }
  if (k === 'wreck' || k === 'clear') { out.kind = 'destroy'; out.need = s.need >= 1 ? s.need : 1; return out; }
  if (k === 'tail') {
    if (!s.spawn && !hooks) return null;
    out.kind = 'chase'; out.mode = 'beside'; out.dist = s.dist > 0 ? s.dist : 70; out.near = s.near > 0 ? s.near : 25;
    out.lose = s.lose > 0 ? s.lose : 120; out.hold = s.hold > 0 ? s.hold : 30;
    return out;
  }
  // safe, defend, collect, rings: their packages add the content (or write runner kinds directly).
  return null;
}

/**
 * A story mission (a table row, or a row with registered content laid over
 * it) as a runner definition: { def, why }. def is null with a reason when
 * it cannot be played yet (a stub, a stage without a place, a bad stage).
 * content: { stages?, par?, snapshot?, enter? } (registered by a package).
 */
export function buildRunDef(row, content, resolve) {
  if (!row) return { def: null, why: 'unknown' };
  const src = content && Array.isArray(content.stages) ? content.stages : row.stages;
  if (row.stub && !(content && Array.isArray(content.stages))) return { def: null, why: 'stub' };
  if (!Array.isArray(src) || !src.length) return { def: null, why: 'no stages' };
  const hooks = !!(content && typeof content.snapshot === 'function');
  const stages = [];
  for (let i = 0; i < src.length; i++) {
    const t = translateStage(src[i], resolve, hooks);
    if (!t) return { def: null, why: 'stage ' + i + ' (' + src[i].kind + ') needs content' };
    stages.push(t);
  }
  stages[0].checkpoint = true;
  const par = content && content.par ? content.par : row.par;
  const def = { id: row.id, stages, par: par || null };
  const bad = checkMission(def);
  return bad ? { def: null, why: bad } : { def, why: '' };
}

/** Every reward id of the table has a name (for tests and the card). */
export const unnamedRewards = () => REWARD_IDS.filter((id) => !Object.hasOwn(REWARD_NAMES, id));

/** Does a story mission hold the player now? The cold open does not: other play steps it aside (coldOpen.yieldTo). */
export function storyHolds(game) {
  return !!(game.story && game.story.active) && !(game.coldOpen && game.coldOpen.running);
}
