// Story rules (docs/DESIGN_PLAY.md sections 2.4, 3.2, 3.3, 3.4 and 4 package 1):
// chains and what opens when, medals, turf per district with its caps,
// grants, trophies, the gold pin (next) and the mission mercy counters.
// Pure: no three.js, no DOM, no clock, no randomness. The data is the table
// in src/world/sbstory.js.
//
// Saved shape (progress.story, added without a version bump; a save without
// it reads as a new story, bad parts are dropped by sanitizeStory):
//   { done: { id: medal }, turf: { district: 0..100 },
//     extra: { district: { flow, gate, enc, prop } },
//     granted: [reward ids], trophies: [1..5], side: { fare, shift }, seen: [contact ids] }
// `turf` is the number the UI reads; it is always recomputed from `done`
// and `extra` (the per-source counts the caps need), so a hand edited turf
// value can never stand. Everything below runs without allocating except
// the events and the one result object of finish().
import {
  MISSIONS, MISSION_BY_ID, MISSION_IDS, REWARD_IDS, CHAIN_IDS, CHAINS, TURF_DISTRICTS,
  CONTACT_IDS, CONTACTS, NEXT_ORDER,
} from '../world/sbstory.js';
import { PRICES, ownable } from './wallet.js';

export const MEDAL_RANK = { bronze: 1, silver: 2, gold: 3 };
export const MEDAL_NAMES = ['bronze', 'silver', 'gold'];

export const TURF_MAX = 100;
export const TURF_MARKS = [25, 50, 75, 100];
export const CHAIN_TURF = 60; // a chain's first finishes add this in all, split by its mission count
export const MEDAL_TURF = { bronze: 0, silver: 1, gold: 2 }; // per mission, in all (gold is silver plus 1)
export const FLOW_PER_TURF = 5000; // banked flow points per turf point
export const TURF_SOURCES = ['flow', 'gate', 'enc', 'prop'];
// Most turf points a district takes from each side source (3.2).
export const TURF_CAP = { flow: 15, gate: 10, enc: 10, prop: 5 };
// What is stored per source: flow in banked points, the others in points.
const EXTRA_CAP = { flow: TURF_CAP.flow * FLOW_PER_TURF, gate: TURF_CAP.gate, enc: TURF_CAP.enc, prop: TURF_CAP.prop };

export const MERCY_EASE_AT = [2, 4]; // misses at one checkpoint that make the target 10 percent easier
export const MERCY_STEP = 0.1;
export const MERCY_SKIP_AT = 3; // misses at one checkpoint that show SKIP
export const MAX_SIDE = 1000000;
const MAX_SCAN = 500;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const wholeIn = (v, max) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);

// Per chain: its mission ids in order, and the turf a first finish pays.
const CHAIN_LIST = {};
for (const c of CHAIN_IDS) CHAIN_LIST[c] = MISSIONS.filter((m) => m.chain === c).map((m) => m.id);
const FIRST_TURF = {};
for (const c of CHAIN_IDS) FIRST_TURF[c] = Math.floor(CHAIN_TURF / CHAIN_LIST[c].length);
const DISTRICT_CHAIN = {};
for (const c of CHAIN_IDS) DISTRICT_CHAIN[CHAINS[c].district] = c;

export function defaultStory() {
  const turf = {}, extra = {};
  for (const d of TURF_DISTRICTS) {
    turf[d] = 0;
    extra[d] = { flow: 0, gate: 0, enc: 0, prop: 0 };
  }
  return { done: {}, turf, extra, granted: [], trophies: [], side: { fare: 0, shift: 0 }, seen: [] };
}

// Turf from the story missions of one district: first finishes and medals.
function missionTurf(st, district) {
  const c = DISTRICT_CHAIN[district];
  if (!c) return 0;
  const list = CHAIN_LIST[c];
  let sum = 0;
  for (let i = 0; i < list.length; i++) {
    if (!own(st.done, list[i])) continue;
    sum += FIRST_TURF[c] + (MEDAL_TURF[st.done[list[i]]] || 0);
  }
  return sum;
}

/** The turf of a district from its parts, 0 to 100 (never read from the save). */
export function computeTurf(st, district) {
  const e = st.extra[district];
  if (!e) return 0;
  const side = Math.min(TURF_CAP.flow, Math.floor(e.flow / FLOW_PER_TURF)) + Math.min(TURF_CAP.gate, e.gate)
    + Math.min(TURF_CAP.enc, e.enc) + Math.min(TURF_CAP.prop, e.prop);
  return Math.min(TURF_MAX, missionTurf(st, district) + side);
}

/** Rewrites st.turf from its parts. Returns st. */
export function refreshTurf(st) {
  for (let i = 0; i < TURF_DISTRICTS.length; i++) st.turf[TURF_DISTRICTS[i]] = computeTurf(st, TURF_DISTRICTS[i]);
  return st;
}

/** Rebuilds a story from anything: allow-lists, caps, bad data dropped. Never throws. */
export function sanitizeStory(raw) {
  const out = defaultStory();
  try {
    if (!isObj(raw)) return out;
    if (isObj(raw.done)) {
      for (let i = 0; i < MISSION_IDS.length; i++) {
        const id = MISSION_IDS[i];
        if (own(raw.done, id) && typeof raw.done[id] === 'string' && own(MEDAL_RANK, raw.done[id])) out.done[id] = raw.done[id];
      }
    }
    if (isObj(raw.extra)) {
      for (const d of TURF_DISTRICTS) {
        const e = own(raw.extra, d) ? raw.extra[d] : null;
        if (!isObj(e)) continue;
        for (const s of TURF_SOURCES) out.extra[d][s] = wholeIn(own(e, s) ? e[s] : 0, EXTRA_CAP[s]);
      }
    }
    readIds(raw.granted, REWARD_IDS, out.granted);
    readIds(raw.seen, CONTACT_IDS, out.seen);
    if (Array.isArray(raw.trophies)) {
      const n = Math.min(raw.trophies.length, MAX_SCAN);
      for (let i = 0; i < n; i++) {
        const v = raw.trophies[i];
        if (Number.isInteger(v) && v >= 1 && v <= 5 && !out.trophies.includes(v)) out.trophies.push(v);
      }
      out.trophies.sort((a, b) => a - b);
    }
    if (isObj(raw.side)) {
      out.side.fare = wholeIn(own(raw.side, 'fare') ? raw.side.fare : 0, MAX_SIDE);
      out.side.shift = wholeIn(own(raw.side, 'shift') ? raw.side.shift : 0, MAX_SIDE);
    }
    return refreshTurf(out);
  } catch {
    return defaultStory();
  }
}

function readIds(src, allowed, dst) {
  if (!Array.isArray(src)) return;
  const n = Math.min(src.length, MAX_SCAN);
  for (let i = 0; i < n; i++) {
    const id = src[i];
    if (typeof id === 'string' && allowed.includes(id) && !dst.includes(id)) dst.push(id);
  }
}

export function isDefaultStory(st) {
  return JSON.stringify(st) === JSON.stringify(defaultStory());
}

// ---- reading the state (no allocation) ----

/** Missions of a chain with a medal. */
export function chainDoneCount(st, chain) {
  const list = CHAIN_LIST[chain];
  let n = 0;
  for (let i = 0; i < list.length; i++) if (own(st.done, list[i])) n++;
  return n;
}
export const chainFinished = (st, chain) => chainDoneCount(st, chain) === CHAIN_LIST[chain].length;
export const medalOf = (st, id) => (own(st.done, id) ? st.done[id] : null);

function needHolds(st, chain, need) {
  if (typeof need === 'string') return own(st.done, need);
  if (need.any) {
    for (let i = 0; i < need.any.length; i++) if (own(st.done, need.any[i])) return true;
    return false;
  }
  let n = 0;
  for (let i = 0; i < CHAIN_IDS.length; i++) {
    const c = CHAIN_IDS[i];
    if (c === chain) continue;
    if (need.chains !== undefined ? chainDoneCount(st, c) >= need.min : chainFinished(st, c)) n++;
  }
  return n >= (need.chains !== undefined ? need.chains : need.finished);
}

/** True when the mission's needs all hold (a mission with a medal stays open for replay). */
export function isOpen(st, id) {
  if (!own(MISSION_BY_ID, id)) return false;
  const m = MISSION_BY_ID[id];
  for (let i = 0; i < m.needs.length; i++) if (!needHolds(st, m.chain, m.needs[i])) return false;
  return true;
}

/** The gold pin: the next open mission without a medal, or null when all are done. */
export function nextMission(st) {
  if (isOpen(st, 'A5') && !own(st.done, 'A5')) return MISSION_BY_ID.A5;
  for (let i = 0; i < NEXT_ORDER.length; i++) {
    const id = NEXT_ORDER[i];
    if (!own(st.done, id) && isOpen(st, id)) return MISSION_BY_ID[id];
  }
  return null;
}

/** Fills `out` (cleared) with the ids of contacts whose chain is open and not finished. Returns out. */
export function openContacts(st, out) {
  out.length = 0;
  for (let i = 0; i < CONTACT_IDS.length; i++) {
    const c = CONTACTS[CONTACT_IDS[i]].chain;
    if (chainFinished(st, c)) continue;
    const list = CHAIN_LIST[c];
    for (let j = 0; j < list.length; j++) {
      if (!own(st.done, list[j]) && isOpen(st, list[j])) { out.push(CONTACT_IDS[i]); break; }
    }
  }
  return out;
}

/** Whole story in percent: the mean of the six district turfs, rounded ("South Beach 41 percent yours"). */
export function turfPercent(st) {
  let sum = 0;
  for (let i = 0; i < TURF_DISTRICTS.length; i++) sum += st.turf[TURF_DISTRICTS[i]];
  return Math.round(sum / TURF_DISTRICTS.length);
}

/** The highest of 25, 50, 75, 100 passed going from `before` to `after`, else 0 (for the toast). */
export function turfMarkCrossed(before, after) {
  for (let i = TURF_MARKS.length - 1; i >= 0; i--) if (before < TURF_MARKS[i] && after >= TURF_MARKS[i]) return TURF_MARKS[i];
  return 0;
}

/** Mercy for a miss count at one checkpoint: steps 0 to 2 (each 10 percent easier) and whether SKIP shows. */
export function mercyFor(misses, out = { steps: 0, ease: 0, skip: false }) {
  out.steps = (misses >= MERCY_EASE_AT[0] ? 1 : 0) + (misses >= MERCY_EASE_AT[1] ? 1 : 0);
  out.ease = out.steps * MERCY_STEP;
  out.skip = misses >= MERCY_SKIP_AT;
  return out;
}

// ---- the story object a system holds ----

/**
 * Rules over one story state (progress.story). `emit(name, payload)` is
 * optional: storyStart, storyDone, turf, granted (payloads as DESIGN_PLAY.md 4).
 * The state object is changed in place, so game.progress.story stays the one
 * saved object; call it again with a fresh state after a reset.
 */
export function createStory(state = defaultStory(), emit = null) {
  const st = state;
  const mercy = { misses: 0, steps: 0, ease: 0, skip: false };
  let active = null, missIndex = -1, skipped = false;
  const send = (name, payload) => { if (emit) emit(name, payload); };

  const setMisses = (n) => { mercy.misses = n; mercyFor(n, mercy); };

  function grant(id) {
    if (typeof id !== 'string' || !REWARD_IDS.includes(id) || st.granted.includes(id)) return false;
    st.granted.push(id);
    send('granted', { reward: id });
    return true;
  }

  function setTurf(d) {
    const before = st.turf[d];
    st.turf[d] = computeTurf(st, d);
    if (st.turf[d] !== before) send('turf', { district: d, value: st.turf[d] });
    return st.turf[d] - before;
  }

  return {
    state: st,
    get active() { return active; },
    mercy,
    isOpen: (id) => isOpen(st, id),
    medal: (id) => medalOf(st, id),
    next: () => nextMission(st),
    contacts: (out = []) => openContacts(st, out),
    turf: (d) => (own(st.turf, d) ? st.turf[d] : 0),
    percent: () => turfPercent(st),
    granted: (id) => st.granted.includes(id),
    grant,

    /** Starts an open mission when none runs. Returns the mission or null. */
    start(id) {
      if (active || !isOpen(st, id)) return null;
      active = id;
      missIndex = -1;
      skipped = false;
      setMisses(0);
      send('storyStart', { id });
      return MISSION_BY_ID[id];
    },
    /** Leaves the running mission with no result (quit). */
    abort() { active = null; },

    /** A miss at checkpoint `index`. Misses count per checkpoint; a new index starts at 1. Returns the mercy object. */
    miss(index) {
      if (!active) return mercy;
      if (index !== missIndex) { missIndex = index; setMisses(0); }
      setMisses(mercy.misses + 1);
      return mercy;
    },
    /** The player passed a checkpoint: its miss count is forgotten. */
    checkpoint() { missIndex = -1; setMisses(0); },
    /** SKIP tapped (only while mercy.skip, or `always` for a mission that shows SKIP all the time): the mission can end with bronze at best. */
    skip(always = false) {
      if (!active || !(mercy.skip || always === true)) return false;
      skipped = true;
      return true;
    },

    /**
     * Ends the running mission with a medal ('bronze' to 'gold'; skipped
     * parts cap it at bronze). A better medal replaces a worse one, never the
     * reverse. First finishes pay chain turf and hand over the rewards.
     * Returns { id, medal, first, upgraded, turf, rewards } or null.
     */
    finish(medal, time = 0) {
      if (!active || !own(MEDAL_RANK, medal)) return null;
      const id = active, m = MISSION_BY_ID[id];
      if (skipped) medal = 'bronze';
      const old = medalOf(st, id);
      const first = old === null;
      const upgraded = !first && MEDAL_RANK[medal] > MEDAL_RANK[old];
      if (first || upgraded) st.done[id] = medal;
      active = null;
      const rewards = [];
      // An `earned` reward (the tutorial's car) is for a run played to its end: a skipped run
      // leaves it for a later full one, first or not. Every other reward comes with the first finish.
      for (let i = 0; i < m.reward.length; i++) {
        const rid = m.reward[i];
        if (REWARDS[rid] && REWARDS[rid].earned ? skipped : !first) continue;
        if (grant(rid)) rewards.push(rid);
      }
      const gain = setTurf(CHAINS[m.chain].district);
      send('storyDone', { id, medal: st.done[id], time, first, skipped });
      return { id, medal: st.done[id], first, upgraded, turf: gain, rewards };
    },

    /**
     * Side turf: source 'flow' (banked points), 'gate', 'enc' or 'prop'
     * (points). Caps per district hold. Returns the turf the district gained.
     */
    addTurf(district, source, amount) {
      if (!own(st.extra, district) || !own(EXTRA_CAP, source)) return 0;
      const n = typeof amount === 'number' && Number.isFinite(amount) && amount > 0 ? amount : 0;
      const e = st.extra[district];
      e[source] = source === 'flow' ? Math.min(EXTRA_CAP.flow, e.flow + Math.floor(n)) : Math.min(EXTRA_CAP[source], e[source] + Math.floor(n));
      return setTurf(district);
    },
    /** First escape at a star level (1 to 5): true the first time only. */
    trophy(stars) {
      if (!Number.isInteger(stars) || stars < 1 || stars > 5 || st.trophies.includes(stars)) return false;
      st.trophies.push(stars);
      st.trophies.sort((a, b) => a - b);
      return true;
    },
    /** A contact's first card was shown. */
    markSeen(id) {
      if (typeof id !== 'string' || !CONTACT_IDS.includes(id) || st.seen.includes(id)) return false;
      st.seen.push(id);
      return true;
    },
    /** Side job bests ('fare' or 'shift'): only a higher level is kept. */
    sideBest(key, level) {
      if ((key !== 'fare' && key !== 'shift') || !Number.isFinite(level)) return false;
      const v = wholeIn(level, MAX_SIDE);
      if (v <= st.side[key]) return false;
      st.side[key] = v;
      return true;
    },
  };
}

// ---- turf on the map and in the street (DESIGN_PLAY.md 3.2, package 5) ----

// The Anchors' violet (a district at 0) and each district's own pastel at
// 100 (one of its colors in DESIGN_SB.md section 7; the pier has no row
// there and takes a deco green). The maps blend between the two.
export const ANCHOR_VIOLET = 0x6a3fa6;
export const TURF_PASTEL = {
  oceandrive: 0xf6c9c0, washington: 0xf5c9a8, lummus: 0xf9e2a8, lincoln: 0xcfeef5, pier: 0xd9efc2, collins: 0xbfe3dc,
};
// Short names for the map numbers and the toasts (at most 12 letters).
export const TURF_SHORT = {
  oceandrive: 'Ocean Drive', washington: 'Washington', lummus: 'Lummus Park', lincoln: 'Lincoln Road', pier: 'The pier', collins: 'Collins',
};
// The Anchors' flags and cabanas: tier 0 leaves at 50, tier 1 at 100 (3.2 "Street").
export const PROP_LEAVE = [50, 100];
// Ambient Anchors gather only in districts under this (3.5).
export const CREW_HOLD = 50;

/** The map tint of a district at turf `value` (0 to 100) as 0xrrggbb: violet at 0, its pastel at 100. -1 for an unknown district. */
export function turfTint(district, value) {
  if (!own(TURF_PASTEL, district)) return -1;
  const v = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  const t = Math.max(0, Math.min(TURF_MAX, v)) / TURF_MAX;
  const a = ANCHOR_VIOLET, b = TURF_PASTEL[district];
  let out = 0;
  for (let s = 16; s >= 0; s -= 8) {
    const ca = (a >> s) & 255, cb = (b >> s) & 255;
    out |= Math.round(ca + (cb - ca) * t) << s;
  }
  return out;
}

/** The number on the big map: "Ocean Drive 64". */
export const turfLabel = (district, value) => (own(TURF_SHORT, district) ? TURF_SHORT[district] + ' ' + wholeIn(value, TURF_MAX) : '');

/** The line at the top of the big map: "South Beach 41 percent yours". */
export const turfLine = (st) => 'South Beach ' + turfPercent(st) + ' percent yours';

/** The toast when a district crosses a mark (25, 50, 75, 100), or ''. At most 30 characters. */
export function turfToast(district, mark) {
  if (!own(TURF_SHORT, district)) return '';
  const n = TURF_SHORT[district];
  if (mark === 25 || mark === 75) return n + ': ' + mark + ' percent yours';
  if (mark === 50) return n + ': Anchors pack up';
  if (mark === 100) return n + ' is all yours';
  return '';
}

/** True while an Anchor prop of `tier` (0 or 1) still stands in a district at `turf`. */
export const propStands = (tier, turf) => turf < PROP_LEAVE[tier === 1 ? 1 : 0];

// ---- rewards (DESIGN_PLAY.md 3.3, package 7) ----

// What each reward id of the table is in the game. Plain names only (a test
// resolves each against the weapon, vehicle, boat, aircraft, outfit and look
// tables). Kinds:
//   weapon    { weapon }        owned and in the hand at once
//   car       { spec, color?, code? } parked in a safehouse bay, always back after a wreck
//   boat      { spec }          kept at the kiosk's slip on the pier
//   heli      { spec }          kept on the penthouse pad
//   outfit    { outfit }        owned and worn at once
//   look      { key, index? }   opens a paint, finish or wheel in Customize
//   safehouse { house }         respawn, bays, wardrobe, hideout, map pin (world/safehouses.js)
//   radio                       the talk station's headlines (owner decision 4)
//   zoom      { zoom }          photo mode zooms this far (core/photomode.js fovMinFor)
// `code` names a story paint code of core/custom.js ('varga', 'bigtide').
export const FIRST_KEYS = 'car-firstkeys';
export const FIRST_KEYS_SPEC = 'convertible'; // the Shoreline
export const FIRST_KEYS_COLOR = 0xff6b5c; // coral
export const REWARDS = {
  'safehouse-1': { kind: 'safehouse', house: 'room6' },
  'safehouse-brine': { kind: 'safehouse', house: 'kiosk' },
  'safehouse-penthouse': { kind: 'safehouse', house: 'penthouse' },
  'weapon-rattler': { kind: 'weapon', weapon: 'pistol' },
  'weapon-buzzbox': { kind: 'weapon', weapon: 'smg' },
  'weapon-thumper': { kind: 'weapon', weapon: 'scatter' },
  'weapon-fizzpop': { kind: 'weapon', weapon: 'fizz' },
  'weapon-mines': { kind: 'weapon', weapon: 'sticky' },
  'weapon-gull': { kind: 'weapon', weapon: 'lobber' },
  // First Keys: the car the opening's tutorial pays (owner 2026-12-25: "learn and earn your first
  // new shiny car"). `earned`: only a run played to its end hands it over (createStory finish).
  'car-firstkeys': { kind: 'car', spec: FIRST_KEYS_SPEC, color: FIRST_KEYS_COLOR, earned: true },
  'car-van': { kind: 'car', spec: 'van', color: 0xff9a3c },
  'car-sports': { kind: 'car', spec: 'sports', color: 0x1d2a44 },
  'car-varga': { kind: 'car', spec: 'muscle', code: 'varga' },
  'bike-sport': { kind: 'car', spec: 'sportbike' },
  'car-sunchaser': { kind: 'car', spec: 'sunchaser' },
  'car-ghostwake': { kind: 'car', spec: 'ghostwake' },
  'bike-street': { kind: 'car', spec: 'streetbike' },
  'car-tidewinder': { kind: 'car', spec: 'tidewinder' },
  'car-nightheron': { kind: 'car', spec: 'nightheron' },
  'car-bigtide': { kind: 'car', spec: 'convertible', code: 'bigtide' },
  'boat-speed': { kind: 'boat', spec: 'speedboat' },
  'boat-fast': { kind: 'boat', spec: 'jetski' },
  'boat-big': { kind: 'boat', spec: 'yacht' },
  'heli-search': { kind: 'heli', spec: 'heli' },
  'outfit-bowling': { kind: 'outfit', outfit: 'bowling' },
  'outfit-valet': { kind: 'outfit', outfit: 'valet' },
  'outfit-stunt': { kind: 'outfit', outfit: 'stunt' },
  'outfit-gold': { kind: 'outfit', outfit: 'gold' },
  'outfit-press': { kind: 'outfit', outfit: 'press' },
  'outfit-aviator': { kind: 'outfit', outfit: 'aviator' },
  'look-varga': { kind: 'look', key: 'paint' },
  'look-goldwheels': { kind: 'look', key: 'wheels', index: 5 },
  'look-chrome': { kind: 'look', key: 'finish', index: 5 },
  'radio-station': { kind: 'radio' },
  'camera-zoom': { kind: 'zoom', zoom: 5 },
};
// Where the result card says the thing is (3.3: "a car in the safehouse bay, a weapon in the hand").
export const REWARD_WHERE = {
  weapon: 'in hand', car: 'in your bay', boat: 'at the pier', heli: 'on the pad', outfit: 'worn',
  look: 'in Customize', safehouse: 'on the map', radio: 'on the radio', zoom: 'in photo mode',
};
// Safehouse 1 has one bay until A4 (Counting Night) is done; then three (3.3).
export const ROOM6_BAYS = [1, 3];
// The camera's zoom without the reward (core/photo.js ZOOMS).
export const BASE_ZOOM = 3;

/** The reward of an id, or null. */
export const rewardOf = (id) => (typeof id === 'string' && own(REWARDS, id) ? REWARDS[id] : null);

/** The wallet key a reward marks owned ('weapon-pistol', 'car-sports', 'outfit-bowling'), or ''. */
export function rewardWalletKey(id) {
  const r = rewardOf(id);
  if (!r) return '';
  let k = '';
  if (r.kind === 'weapon') k = 'weapon-' + r.weapon;
  else if (r.kind === 'outfit') k = 'outfit-' + r.outfit;
  else if (r.kind === 'car' && !r.code && own(PRICES, 'car-' + r.spec)) k = 'car-' + r.spec; // a story paint makes it the story's own car
  return k && ownable(k) ? k : '';
}

/**
 * The mission that gives the wallet's `key` for free (a car on sale that the story also hands over):
 * its title, or '' when no mission does. The shop says so, so nobody pays for a gift on its way.
 */
const GIFT = {};
for (const m of MISSIONS) for (const r of m.reward) { const k = rewardWalletKey(r); if (k && !GIFT[k]) GIFT[k] = m.title; }
export const storyGift = (key) => GIFT[key] || '';

/** How many bays Room 6 has now. */
export const room6Bays = (st) => ROOM6_BAYS[own(st.done, 'A4') || st.granted.includes('weapon-buzzbox') ? 1 : 0];

/**
 * The granted rewards of `kind` ('car', 'boat', 'heli'), newest first, in
 * `out` (cleared). Bays are dealt from it: the newest stands at Room 6.
 */
export function grantedOfKind(st, kind, out = []) {
  out.length = 0;
  for (let i = st.granted.length - 1; i >= 0; i--) {
    const r = rewardOf(st.granted[i]);
    if (r && r.kind === kind) out.push(st.granted[i]);
  }
  return out;
}

/** The zoom photo mode reaches: 5 with the reward, else 3. */
export const cameraZoom = (st) => (st && Array.isArray(st.granted) && st.granted.includes('camera-zoom') ? REWARDS['camera-zoom'].zoom : BASE_ZOOM);
