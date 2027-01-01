// Saving and loading progress. Saved text lives in localStorage where
// anyone can edit it, so everything read back is treated as untrusted
// and rebuilt field by field from safe defaults.
//
// Version 2 (docs/MISSIONS.md "Score"): no money, no owned craft; the
// only progression is score, high scores, best times and medals.
// Version 1 saves (no `version` field: money, owned, medals, ...) are
// migrated on load: money x 10 becomes the starting total score,
// `owned` is dropped (everything is free), and medals (including the
// `hint_` and `seen_` flags kept in that map), best times, stats and
// settings carry over unchanged. The storage key keeps its old name so
// those saves are found.
//
// Version 3 adds `session`: the last place and craft and a small garage of
// cars left behind (core/garage.js). Version 2 saves load unchanged with
// no session. Wanted level is never saved.
//
// `secrets` (hidden spots found, world/secrets.js) was added without a new
// version: saves that lack it load with none found.
//
// Maps (docs/MAP.md, milestone 3): `session.map` names the map a session
// was made on (no field: the island, where every older save was made);
// `mapSessions` keeps the sessions of the other maps, keyed by map id.
// Both were added without a new version.
//
// Version 4 adds `wallet` (core/wallet.js): points as currency. A save of
// version 1 to 3 loads with a new wallet: the starting grant once, nothing
// spent, nothing owned. Score, medals and everything else carry over.
import { defaultFuel, sanitizeFuel } from './fuel.js';
import { defaultWear, sanitizeWear } from './wear.js';
import { defaultAmmo, sanitizeAmmo, AMMO_IDS, AMMO_MAX } from './ammo.js';
import { defaultAds, sanitizeAds } from './rewarded.js';
import { defaultTestDrives, sanitizeTestDrives } from './loaner.js';
import { sanitizeSession, sanitizeMapSessions, selectMapSession } from './garage.js';
import { defaultWallet, sanitizeWallet, VIDEO_KEYS } from './wallet.js';
import { defaultPromo, sanitizePromo } from './promo.js';
import { defaultGift, sanitizeGift } from './gift.js';
import { defaultSeason, sanitizeSeason } from './season.js';
import { defaultReminders, sanitizeReminders } from './reminders.js';
import { STATION_IDS, LEGACY_STATIONS, sanitizeStation } from './radio.js';
import { PRESETS, VERDICTS } from './handlingpreset.js';
import { HUD_SIZES, DEFAULT_HUD_SIZE } from './hudsize.js';
import { SECRET_IDS, emptySecrets, secretsDone } from '../world/secrets.js';
import { regionFor, regionOfPoint, inRegion, DEFAULT_REGION } from '../world/regions.js';
import { MAP_CHOICE_KEY } from '../world/maps.js';
import { kindOfSpec } from './garage.js';
import { defaultLoop, REGION_SLUGS, TOTAL_KEYS, BEST_KEYS as LOOP_BEST_KEYS, EVENT_ID, MAX_EVENTS, MAX_DRIVEN, MAX_VALUE, MAX_WANTED_S } from './records.js';
import { sanitizeLook, isDefaultLook, MAX_LOOKS } from './custom.js';
import { sanitizeTune, isDefaultTune, tunable, MAX_TUNES } from './tuning.js';
import { sanitizeAccess } from './access.js';
import { validDay } from './daily.js';
import { defaultStory, sanitizeStory } from './story.js';
import { isQuotaError } from './storageerr.js';

export const SAVE_KEY = 'rustwater.save.v1';
export const SAVE_VERSION = 4;
const SCORE_VERSION = 2; // first version that keeps `score`
const WALLET_VERSION = 4; // first version that keeps `wallet`

const MAX_NUM = 1e9;
const MAX_MONEY = 99999999; // v1 only: the old cap, used by the migration
const MAX_KEYS = 200;
const MAX_SCAN = 2000; // never look at more than this many keys of an object
const MAX_TEXT = 100000;
const KEY_RE = /^[a-z0-9_-]{1,40}$/;
const MEDALS = ['bronze', 'silver', 'gold'];
const QUALITIES = [0.75, 1, 1.25];
const STEERING = ['wheel', 'buttons', 'tilt', 'slider'];
const HANDLING = ['real', 'arcade', 'sim'];
const HUD_MODES = ['minimal', 'full'];
const BAD_KEYS = ['__proto__', 'constructor', 'prototype'];
const BEST_KEYS = ['combo', 'jump', 'airtime', 'drift', 'nearMiss'];

export function defaultProgress() {
  return {
    version: SAVE_VERSION,
    score: {
      total: 0, // lifetime points
      sessionBest: 0, // most points banked in one play session
      best: { combo: 0, jump: 0, airtime: 0, drift: 0, nearMiss: 0 },
      missions: {}, // id -> { best, time, done }
      courses: {}, // id -> best points from one run
    },
    wallet: defaultWallet(), // { grant, spent, owned }: balance = grant + score.total - spent
    // The shared fuel reserve (core/fuel.js). Added without a new version: saves that lack it load full.
    fuel: defaultFuel(),
    wear: defaultWear(),
    // Promo codes already used (core/promo.js). Added without a new version: saves that lack it have used none.
    promo: defaultPromo(),
    // Ammo reserves (core/ammo.js) and the rewarded video record (core/rewarded.js).
    // Added without a new version: a save without them loads the starting reserve and no videos.
    ammo: defaultAmmo(),
    ads: defaultAds(),
    // The seven day gift (core/gift.js). Added without a new version: a save without it has taken none.
    gift: defaultGift(),
    // The four week season (core/season.js). Added without a new version: a save without it starts its first season.
    season: defaultSeason(),
    // Come-back reminders (core/reminders.js). Added without a new version: a save without it has them off and was never asked.
    reminders: defaultReminders(),
    // Showroom test drives (core/loaner.js): the models whose free one is used. Added without a new version.
    testdrive: defaultTestDrives(),
    medals: {},
    bestTimes: {},
    stats: { distance: 0, flights: 0, races: 0 },
    session: null, // last place, craft and garage (null = new game)
    mapSessions: {}, // the same for maps not being played: { mapId: session }
    secrets: emptySecrets(), // { found: [ids], ghostwake: bool }
    // The loop (docs/LOOP.md): event medals, flow records, totals, the daily
    // three, the first five minutes and the looks. Added without a new
    // version: saves that lack it load with an empty one.
    loop: defaultLoop(),
    // The story (core/story.js, docs/DESIGN_PLAY.md): done missions with medals, turf per
    // district, grants. Added without a new version: saves that lack it load as a new story.
    story: defaultStory(),
    settings: {
      master: 0.8, invertPitch: false, leftHanded: false, quality: 1, police: true,
      steering: 'wheel', steerSensitivity: 1, handling: 'arcade', handlingV: 3, hud: 'minimal',
      hudSize: DEFAULT_HUD_SIZE, hudSizeV: 2,
    },
  };
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const goodKey = (k) => KEY_RE.test(k) && !BAD_KEYS.includes(k);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
// A finite number clamped to 0..max, or `fallback` for anything else.
const clampNum = (v, max = MAX_NUM, fallback = 0) => (isNum(v) ? Math.max(0, Math.min(max, v)) : fallback);

function readMap(src, accept) {
  const out = {};
  if (!isObj(src)) return out;
  let scanned = 0, n = 0;
  for (const k in src) {
    if (++scanned > MAX_SCAN || n >= MAX_KEYS) break;
    if (!own(src, k) || !goodKey(k)) continue;
    const v = accept(src[k]);
    if (v === undefined) continue;
    out[k] = v;
    n++;
  }
  return out;
}

function readScore(src, dst) {
  if (!isObj(src)) return;
  dst.total = Math.floor(clampNum(src.total));
  dst.sessionBest = Math.floor(clampNum(src.sessionBest));
  if (isObj(src.best)) {
    for (const k of BEST_KEYS) {
      if (own(src.best, k)) dst.best[k] = Math.round(clampNum(src.best[k]) * 100) / 100;
    }
    dst.best.combo = Math.min(dst.best.combo, 5);
  }
  dst.missions = readMap(src.missions, (v) => {
    if (!isObj(v)) return undefined;
    return {
      best: Math.floor(clampNum(v.best)),
      time: clampNum(v.time, 86400),
      done: v.done === true,
    };
  });
  dst.courses = readMap(src.courses, (v) => (isNum(v) ? Math.floor(clampNum(v)) : undefined));
}

// Only ids on the allow-list, each once; Ghostwake is unlocked only when
// all of them are found, whatever the stored flag says.
export function sanitizeSecrets(src) {
  const out = emptySecrets();
  if (!isObj(src) || !Array.isArray(src.found)) return out;
  const n = Math.min(src.found.length, MAX_SCAN);
  for (let i = 0; i < n; i++) {
    const id = src.found[i];
    if (typeof id === 'string' && SECRET_IDS.includes(id) && !out.found.includes(id)) out.found.push(id);
  }
  out.ghostwake = secretsDone(out);
  return out;
}

// The loop record (core/records.js defaultLoop): rebuilt field by field.
// Event ids must match the id pattern, regions and total keys are allow
// lists, vehicle classes must be known car specs, looks are whole numbers
// in range; everything is capped and unknown keys are dropped.
const EVENT_MEDALS = ['', 'bronze', 'silver', 'gold'];
export function sanitizeLoop(raw) {
  const out = defaultLoop();
  if (!isObj(raw)) return out;
  if (isObj(raw.events)) {
    let scanned = 0, n = 0;
    for (const k in raw.events) {
      if (++scanned > MAX_SCAN || n >= MAX_EVENTS) break;
      if (!own(raw.events, k) || !EVENT_ID.test(k)) continue;
      const v = raw.events[k];
      if (!isObj(v)) continue;
      const m = EVENT_MEDALS.includes(v.m) ? v.m : '';
      const b = isNum(v.b) && v.b >= 0 && v.b <= 100000 ? Math.round(v.b * 100) / 100 : NaN;
      // a medal needs a best value; JSON turns NaN into null, which reads back as no best
      out.events[k] = { m: Number.isFinite(b) ? m : '', b, n: Math.floor(clampNum(v.n, 99999)) };
      n++;
    }
  }
  for (const key of ['flow', 'dist']) {
    if (!isObj(raw[key])) continue;
    for (const s of REGION_SLUGS) {
      if (own(raw[key], s) && isNum(raw[key][s]) && raw[key][s] > 0) out[key][s] = Math.min(key === 'dist' ? 1e12 : MAX_VALUE, key === 'dist' ? raw[key][s] : Math.floor(raw[key][s]));
    }
  }
  if (isObj(raw.totals)) for (const k of TOTAL_KEYS) if (own(raw.totals, k)) out.totals[k] = Math.floor(clampNum(raw.totals[k], MAX_VALUE));
  if (isObj(raw.best)) for (const k of LOOP_BEST_KEYS) if (own(raw.best, k)) out.best[k] = Math.round(clampNum(raw.best[k], 100000) * 10) / 10;
  // The Most Wanted run (core/records.js noteWanted), added without a new version: a save without it reads 0.
  if (isNum(raw.wanted) && raw.wanted > 0) out.wanted = Math.round(clampNum(raw.wanted, MAX_WANTED_S) * 10) / 10;
  // The chase records (core/chasereport.js), added without a new version: a save without them reads 0.
  if (isNum(raw.getaway) && raw.getaway > 0) out.getaway = Math.round(clampNum(raw.getaway, MAX_WANTED_S) * 10) / 10;
  if (isNum(raw.chaseWipes) && raw.chaseWipes > 0) out.chaseWipes = Math.floor(clampNum(raw.chaseWipes, 9999));
  if (Array.isArray(raw.driven)) {
    const n = Math.min(raw.driven.length, MAX_SCAN);
    for (let i = 0; i < n && out.driven.length < MAX_DRIVEN; i++) {
      const id = raw.driven[i];
      if (typeof id === 'string' && kindOfSpec(id) && !out.driven.includes(id)) out.driven.push(id);
    }
  }
  if (isObj(raw.daily)) {
    const d = raw.daily;
    if (validDay(d.day)) out.daily.day = d.day;
    if (Array.isArray(d.done) && out.daily.day) for (let i = 0; i < 3; i++) out.daily.done[i] = d.done[i] === true;
    out.daily.streak = Math.floor(clampNum(d.streak, 99999));
  }
  if (isObj(raw.intro)) {
    out.intro.done = raw.intro.done === true;
    out.intro.step = Number.isInteger(raw.intro.step) && raw.intro.step >= 0 && raw.intro.step <= 9 ? raw.intro.step : 0;
  }
  if (isObj(raw.looks)) {
    let scanned = 0, n = 0;
    for (const k in raw.looks) {
      if (++scanned > MAX_SCAN || n >= MAX_LOOKS) break;
      if (!own(raw.looks, k) || kindOfSpec(k) !== 'car') continue;
      const l = sanitizeLook(raw.looks[k]);
      if (isDefaultLook(l)) continue;
      out.looks[k] = l;
      n++;
    }
  }
  // Tuning (core/tuning.js), added without a new version: a save without it loads with none.
  if (isObj(raw.tunes)) {
    let scanned = 0, n = 0;
    for (const k in raw.tunes) {
      if (++scanned > MAX_SCAN || n >= MAX_TUNES) break;
      if (!own(raw.tunes, k) || BAD_KEYS.includes(k) || !tunable(k)) continue;
      const t = sanitizeTune(raw.tunes[k]);
      if (isDefaultTune(t)) continue;
      out.tunes[k] = t;
      n++;
    }
  }
  return out;
}

export function sanitizeProgress(raw) {
  const p = defaultProgress();
  try {
    if (!isObj(raw)) return p;
    if (own(raw, 'version') && Number.isInteger(raw.version) && raw.version >= SCORE_VERSION) {
      readScore(raw.score, p.score);
    } else if (own(raw, 'money') && isNum(raw.money)) {
      // Version 1: the old money becomes the starting total score.
      p.score.total = Math.floor(clampNum(raw.money, MAX_MONEY)) * 10;
    }
    if (own(raw, 'version') && Number.isInteger(raw.version) && raw.version >= WALLET_VERSION && own(raw, 'wallet')) {
      p.wallet = sanitizeWallet(raw.wallet, p.score.total);
    }
    // Ammo (0.58): a save from before it gets a full reserve for every gun it
    // owns, so nobody who bought a gun finds it empty after the update.
    if (own(raw, 'ammo')) p.ammo = sanitizeAmmo(raw.ammo);
    else for (const id of AMMO_IDS) if (p.wallet.owned.includes('weapon-' + id)) p.ammo[id] = AMMO_MAX[id];
    if (own(raw, 'fuel')) p.fuel = sanitizeFuel(raw.fuel);
    if (own(raw, 'wear')) p.wear = sanitizeWear(raw.wear); // a save from before damage stayed: every car whole
    if (own(raw, 'promo')) p.promo = sanitizePromo(raw.promo);
    if (own(raw, 'ads')) p.ads = sanitizeAds(raw.ads, VIDEO_KEYS);
    if (own(raw, 'gift')) p.gift = sanitizeGift(raw.gift);
    if (own(raw, 'season')) p.season = sanitizeSeason(raw.season);
    if (own(raw, 'reminders')) p.reminders = sanitizeReminders(raw.reminders);
    if (own(raw, 'testdrive')) p.testdrive = sanitizeTestDrives(raw.testdrive);
    if (own(raw, 'session')) p.session = sanitizeSession(raw.session);
    if (own(raw, 'mapSessions')) p.mapSessions = sanitizeMapSessions(raw.mapSessions);
    if (own(raw, 'secrets')) p.secrets = sanitizeSecrets(raw.secrets);
    if (own(raw, 'loop')) p.loop = sanitizeLoop(raw.loop);
    if (own(raw, 'story')) p.story = sanitizeStory(raw.story);
    p.medals = readMap(raw.medals, (v) => (MEDALS.includes(v) ? v : undefined));
    p.bestTimes = readMap(raw.bestTimes, (v) => (
      isNum(v) && v > 0 && v < 86400 ? v : undefined));
    if (isObj(raw.stats)) {
      for (const k of ['distance', 'flights', 'races']) {
        const v = own(raw.stats, k) ? raw.stats[k] : undefined;
        if (isNum(v) && v >= 0) p.stats[k] = Math.min(v, 1e12);
      }
    }
    if (isObj(raw.settings)) {
      const s = raw.settings, d = p.settings;
      if (own(s, 'master') && isNum(s.master)) d.master = Math.max(0, Math.min(1, s.master));
      if (own(s, 'musicVol') && isNum(s.musicVol)) d.musicVol = Math.max(0, Math.min(1, s.musicVol));
      // optional volume fields, kept only when valid (absent = default level)
      for (const k of ['sfxVol', 'ambVol']) {
        if (own(s, k) && isNum(s[k])) d[k] = Math.max(0, Math.min(1, s[k]));
      }
      if (own(s, 'muteAll') && typeof s.muteAll === 'boolean') d.muteAll = s.muteAll;
      if (own(s, 'liveTime') && typeof s.liveTime === 'boolean') d.liveTime = s.liveTime;
      if (own(s, 'timeOfDay') && isNum(s.timeOfDay)) d.timeOfDay = Math.max(0, Math.min(23.5, s.timeOfDay));
      for (const k of ['invertPitch', 'leftHanded', 'police', 'music', 'mortal', 'streetLabel', 'roadArrows', 'firstPerson', 'newMenu']) {
        if (own(s, k) && typeof s[k] === 'boolean') d[k] = s[k];
      }
      if (own(s, 'quality') && QUALITIES.includes(s.quality)) d.quality = s.quality;
      // The car's camera view by name (render/chasecam.js VIEWS.car); the camera ignores an unknown one.
      if (own(s, 'carView') && typeof s.carView === 'string' && /^[A-Za-z ]{1,20}$/.test(s.carView)) d.carView = s.carView;
      // The player picked a quality, or the first-run benchmark did (core/qualitybench.js): never measured again.
      for (const k of ['qualityChosen', 'qualityBenchmarked']) {
        if (own(s, k) && s[k] === true) d[k] = true;
      }
      if (own(s, 'steering') && STEERING.includes(s.steering)) d.steering = s.steering;
      if (own(s, 'handling') && HANDLING.includes(s.handling)) d.handling = s.handling;
      // Arcade is the default again (handlingV 3, owner 2026-12-13: "a wheel in
      // Arcade Mode works best"; Real was the default from 0.39.0, handlingV 2).
      // A save from before it on Real moves to Arcade once; Sim stays Sim, and
      // a later pick of Real is kept.
      // handlingMoved: the game tells the player once, in the first car (systems/economy.js).
      if (!(own(s, 'handlingV') && s.handlingV === 3) && d.handling === 'real') { d.handling = 'arcade'; d.handlingMoved = true; }
      if (own(s, 'handlingMoved') && s.handlingMoved === true) d.handlingMoved = true;
      // Handling lab (core/handlingpreset.js): absent reads as 'standard' and 'none'.
      if (own(s, 'handlingPreset') && typeof s.handlingPreset === 'string' && PRESETS.includes(s.handlingPreset)) d.handlingPreset = s.handlingPreset;
      if (own(s, 'handlingVerdict') && typeof s.handlingVerdict === 'string' && VERDICTS.includes(s.handlingVerdict)) d.handlingVerdict = s.handlingVerdict;
      if (own(s, 'hud') && HUD_MODES.includes(s.hud)) d.hud = s.hud;
      // HUD size (core/hudsize.js, 0.49.0): a save from before it has none and loads as the default.
      // hudSizeV 2 (0.50.1): the default moved from Small to Medium. A save from 0.49.0 to 0.50.0 (no
      // hudSizeV) that still holds Small had the old default, so it moves to the new one once.
      if (own(s, 'hudSize') && HUD_SIZES.includes(s.hudSize) && (s.hudSizeV === 2 || s.hudSize !== 'small')) d.hudSize = s.hudSize;
      // Map orientation (systems/mapui.js): a strict boolean; absent reads as false (heading up).
      if (own(s, 'mapNorthUp') && typeof s.mapNorthUp === 'boolean') d.mapNorthUp = s.mapNorthUp;
      // car radio: only a known station id is kept; absent means off (core/radio.js)
      if (own(s, 'station') && typeof s.station === 'string' && (STATION_IDS.includes(s.station) || own(LEGACY_STATIONS, s.station))) d.station = sanitizeStation(s.station);
      // Accessibility (core/access.js): text size, reduce motion, high contrast, color-safe markers.
      sanitizeAccess(s, d);
      // How the touch wheel reads the thumb (ui/wheel.js): absent means 'turn' (travel round the wheel's center).
      if (own(s, 'wheelMode') && (s.wheelMode === 'turn' || s.wheelMode === 'slide')) d.wheelMode = s.wheelMode;
      if (own(s, 'steerSensitivity') && isNum(s.steerSensitivity)) {
        d.steerSensitivity = Math.round(Math.max(0.5, Math.min(1.5, s.steerSensitivity)) * 100) / 100;
      }
      // Button opacity (Settings > Controls): absent means 100 percent.
      if (own(s, 'controlOpacity') && isNum(s.controlOpacity)) d.controlOpacity = Math.round(Math.max(0.4, Math.min(1, s.controlOpacity)) * 100) / 100;
    }
  } catch {
    readFailed = true;
    return defaultProgress();
  }
  return p;
}

// ---- Reading and writing the stored save without ever destroying one ----
//
// What is in storage is one of five things, and they must not be confused:
//   missing       nothing stored: a new player
//   valid         a save this build reads in full
//   corrupt       text that is not a save (cut short, not JSON, too long, or
//                 one the reader fails on)
//   newer         a save written by a later build (the site was rolled back,
//                 or an older app opened it): this build reads what it knows
//                 and must never write over the rest
//   inaccessible  storage is missing or refuses to be read
//
// Rules, kept here so every writer (the start, autosave, backgrounding, cloud
// restore, travel, migrations) gets them through saveProgress:
// - a newer save is never written over;
// - corrupt text is copied to SAVE_BAD_KEY before the first write replaces it
//   (one copy, at most MAX_KEEP characters);
// - the valid save a run started from is copied to SAVE_GOOD_KEY once, before
//   that run's first write: the last known good copy, read when the save
//   itself turns out corrupt. It is the first thing given up when storage is full.
export const SAVE_GOOD_KEY = SAVE_KEY + '.good';
export const SAVE_BAD_KEY = SAVE_KEY + '.bad';
const MAX_KEEP = 1000000;

export { isQuotaError };

let readFailed = false; // set by sanitizeProgress's own catch, read just after a call
function readText(text) {
  if (text === null || text === undefined) return { state: 'missing', progress: null };
  if (typeof text !== 'string' || text.length > MAX_TEXT) return { state: 'corrupt', progress: null };
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    return { state: 'corrupt', progress: null };
  }
  if (!isObj(raw)) return { state: 'corrupt', progress: null };
  readFailed = false;
  const progress = sanitizeProgress(raw);
  if (readFailed) return { state: 'corrupt', progress: null };
  const newer = own(raw, 'version') && Number.isFinite(raw.version) && raw.version > SAVE_VERSION;
  return { state: newer ? 'newer' : 'valid', progress };
}

/**
 * What the stored save is: { state, text }, state one of 'missing', 'valid',
 * 'corrupt', 'newer', 'inaccessible'. Reads only; never throws.
 */
export function inspectSave(storage) {
  if (!storage) return { state: 'inaccessible', text: null };
  let text;
  try {
    text = storage.getItem(SAVE_KEY);
  } catch {
    return { state: 'inaccessible', text: null };
  }
  return { state: readText(text).state, text: typeof text === 'string' ? text : null };
}

// Per storage: the text known to be safe to replace (ours, or checked), the
// newer text that blocks writing, and why the last write failed.
const memos = new WeakMap();
function memoOf(storage) {
  let m = memos.get(storage);
  if (!m) memos.set(storage, m = { seen: false, okText: null, blocked: null, backed: false, error: '' });
  return m;
}

/**
 * Why the last saveProgress on this storage returned false: 'newer' (a later
 * build's save is stored), 'quota' (no room), 'inaccessible' (cannot be read),
 * 'error' (any other failure), 'none' (no storage). '' after a good write.
 */
export function saveFailure(storage) {
  if (!storage) return 'none';
  const m = memos.get(storage);
  return m ? m.error : '';
}

export function loadProgress(storage) {
  let text;
  try {
    text = storage ? storage.getItem(SAVE_KEY) : null;
  } catch {
    return sanitizeProgress(null);
  }
  const r = readText(text);
  if (r.progress) return r.progress;
  if (r.state === 'corrupt') {
    // The save is unreadable: the copy of the last one that was good, if any.
    try {
      const good = readText(storage.getItem(SAVE_GOOD_KEY));
      if (good.state === 'valid') return good.progress;
    } catch {
      /* no copy to read */
    }
  }
  return sanitizeProgress(null);
}

export function saveProgress(storage, progress) {
  if (!storage) return false;
  const m = memoOf(storage);
  m.error = '';
  let cur;
  try {
    cur = storage.getItem(SAVE_KEY);
  } catch {
    m.error = 'inaccessible';
    return false;
  }
  if (!m.seen || cur !== m.okText) {
    // Not the text this run last wrote or checked: look before writing over it.
    const state = cur !== null && cur === m.blocked ? 'newer' : readText(cur).state;
    if (state === 'newer') {
      m.blocked = cur;
      m.error = 'newer';
      return false;
    }
    try {
      if (state === 'corrupt' && typeof cur === 'string' && cur.length <= MAX_KEEP) storage.setItem(SAVE_BAD_KEY, cur);
      else if (state === 'valid' && !m.backed) storage.setItem(SAVE_GOOD_KEY, cur);
    } catch {
      /* no room for the copy: the player's new progress still gets saved */
    }
    if (state === 'valid') m.backed = true;
  }
  let text;
  try {
    // Written through the sanitiser so only known, valid fields are stored.
    text = JSON.stringify(sanitizeProgress({ ...progress, version: SAVE_VERSION }));
  } catch {
    m.error = 'error';
    return false;
  }
  try {
    storage.setItem(SAVE_KEY, text);
  } catch (e) {
    let err = e;
    if (isQuotaError(e) && storage.removeItem) {
      // No room: the last known good copy is given up before anything of the player's.
      try {
        if (storage.getItem(SAVE_GOOD_KEY) !== null) {
          storage.removeItem(SAVE_GOOD_KEY);
          storage.setItem(SAVE_KEY, text);
          err = null;
        }
      } catch (e2) {
        err = e2;
      }
    }
    if (err) {
      m.error = isQuotaError(err) ? 'quota' : 'error';
      return false;
    }
  }
  m.seen = true;
  m.okText = text;
  return true;
}

// Rules 3.5.2 and 3.5.3 (docs/PLAN_V2.md): players of 0.4.0 to 0.6.0 played
// the whole box ('miami', stored or just the default). Once, the stored map
// choice becomes the region that holds the saved Miami position (Downtown
// where regions overlap, Downtown with no saved position), and the Miami
// session is COPIED into that region's slot when its place is 60 m or more
// inside the crop (the 'miami' slot itself is never touched; the runtime
// check placeValid decides whether Continue is offered). The choice is
// rewritten, so this happens once. Returns the stored choice afterwards
// (null: nothing stored). Never throws.
export const MIGRATE_INSIDE = 60;
export function migrateMapChoice(storage, key = MAP_CHOICE_KEY) {
  let stored;
  try {
    stored = storage ? storage.getItem(key) : null;
  } catch {
    return null;
  }
  try {
    const progress = loadProgress(storage);
    const parked = progress.mapSessions;
    const ses = progress.session && progress.session.map === 'miami' ? progress.session : (own(parked, 'miami') ? parked.miami : null);
    if (stored !== 'miami' && !(stored === null && ses)) return migrateSouthBeach(storage, typeof stored === 'string' && stored.length < 40 && /^[a-z-]+$/.test(stored) ? stored : null, key);
    const placed = !!ses && ses.mode !== 'start';
    const id = placed ? regionOfPoint(ses.x, ses.z) : DEFAULT_REGION;
    const region = regionFor(id);
    const current = progress.session && progress.session.map === id;
    if (placed && region && !current && !own(parked, id) && inRegion(region, ses.x, ses.z, MIGRATE_INSIDE)) {
      const copy = sanitizeSession({ ...ses, map: id });
      if (copy && copy.map === id && copy.mode !== 'start') {
        parked[id] = copy;
        saveProgress(storage, progress);
      }
    }
    storage.setItem(key, id);
    return migrateSouthBeach(storage, id, key);
  } catch {
    return stored;
  }
}

// South Beach becomes the default (docs/DESIGN_SB.md 2.4, item A1). Once
// (flag SB_FLAG), a stored choice of the Beach or none becomes South
// Beach. A saved Beach session 60 m or more inside the slice moves there
// with its position, car and garage (the Beach slot is then empty);
// anywhere else it stays parked under mapSessions and the slice starts
// at its start place. Score, records and settings are global and are not
// touched. Returns the stored choice afterwards (null: nothing stored and
// nothing to move). Never throws.
export const SB_FLAG = 'rustwater.sbDefault';
export const SB_REGION = 'south-beach', SB_FROM = 'miami-beach';
export function migrateSouthBeach(storage, stored, key = MAP_CHOICE_KEY) {
  try {
    if (!storage || storage.getItem(SB_FLAG)) return stored;
    // The flag is written last on every path, so a failed write (storage
    // full) leaves the move to be tried again on the next start.
    if (stored !== null && stored !== SB_FROM) { storage.setItem(SB_FLAG, '1'); return stored; }
    const sb = regionFor(SB_REGION);
    const progress = loadProgress(storage);
    const parked = progress.mapSessions;
    const hasBeach = (progress.session && progress.session.map === SB_FROM) || own(parked, SB_FROM);
    if (stored === null && !hasBeach) { storage.setItem(SB_FLAG, '1'); return null; } // a new player: the default is South Beach already
    if (hasBeach && sb && !own(parked, SB_REGION) && !(progress.session && progress.session.map === SB_REGION)) {
      const ses = selectMapSession(progress, SB_FROM);
      if (ses && ses.mode !== 'start' && inRegion(sb, ses.x, ses.z, MIGRATE_INSIDE)) {
        // Cars left in the garage move only if they stand inside the
        // slice; the others stay in the Beach, which keeps a slot for them.
        const all = Array.isArray(ses.garage) ? ses.garage : [];
        const here = all.filter((g) => inRegion(sb, g.x, g.z, 0));
        const rest = all.filter((g) => !inRegion(sb, g.x, g.z, 0));
        const moved = sanitizeSession({ ...ses, map: SB_REGION, garage: here });
        if (moved && moved.map === SB_REGION) {
          progress.session = moved;
          if (rest.length) {
            const left = sanitizeSession({ map: SB_FROM, mode: 'start', garage: rest });
            if (left) progress.mapSessions[SB_FROM] = left;
          }
          if (!saveProgress(storage, progress)) return stored; // try again next start
        }
      }
    }
    storage.setItem(key, SB_REGION);
    storage.setItem(SB_FLAG, '1');
    return SB_REGION;
  } catch {
    return stored;
  }
}
