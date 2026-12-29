// Cloud saves (docs/CLOUD_SAVES.md): the rules for keeping one player's
// progress the same on two phones through Google Play Games saved games.
//
// The unit is a snapshot: the whole progress save (wallet, fuel, ammo, the
// rewarded video record, settings, garage), the explore record and the hidden
// spots. A phone takes a snapshot whole or not at all. Nothing is ever merged
// field by field: two balances cannot be added, and a reward claimed in one
// snapshot stays claimed with the points it paid.
//
// Which snapshot is newer is decided by lineage, never by clocks: each one
// has an id and the ids it was built on (`from`). If one descends from the
// other it wins; if neither does, both hold play the other lacks and the
// player chooses. A phone that was put aside for a month therefore cannot
// overwrite newer progress, whatever its date says.
//
// Never in a snapshot: the testing profile (core/testmode.js), purchases
// (`ent.` keys), photos, developer flags. Pure: no DOM, no clock, no
// randomness (ids and times are passed in).
import { SAVE_KEY, SAVE_VERSION, sanitizeProgress, saveProgress } from './save.js';
import { EXPLORE_KEY, EXPLORE_MAX_TEXT, readExplore, saveExplore } from './explore.js';
import { SPOTS_KEY, SPOTS_MAX_TEXT, sanitizeSpots, saveSpots } from '../world/hiddenspots.js';
import { TEST_FLAG } from './testmode.js';
import { balance, FREE, START_POINTS } from './wallet.js';

export const CLOUD_FORMAT = 1;
// Under a game prefix, so a full reset (core/reset.js) takes them all away.
export const CLOUD_KEY = 'palmjacked.cloud.v1';
export const PENDING_KEY = 'palmjacked.cloud.pending.v1';
export const BACKUP_KEY = 'palmjacked.cloud.backup.v1';
export const MAX_SNAPSHOT_TEXT = 400000; // Play Games takes 3 MB; a full save is well under 100 KB
const MAX_SAVE_TEXT = 100000; // as core/save.js
const MAX_CHAIN = 200;
const ID_RE = /^[a-z0-9]{8,40}$/;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const goodId = (v) => typeof v === 'string' && ID_RE.test(v);
const isText = (v, max) => typeof v === 'string' && v.length <= max;

/** 53 bit text hash as hex (cyrb53): finds damage and changes, it is not security. */
export function hashText(s) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(16).padStart(14, '0');
}

/** Unique known-good ids, newest first, capped. */
function cleanChain(...lists) {
  const out = new Set();
  for (const l of lists) {
    if (!Array.isArray(l)) continue;
    for (const id of l) {
      if (out.size >= MAX_CHAIN) return [...out];
      if (goodId(id)) out.add(id);
    }
  }
  return [...out];
}

// ---- this phone's sync record ----------------------------------------------
// on: the player turned cloud saves on. player: whose saves (stays on the
// phone). chain: the snapshot this phone's save is built on, then its
// ancestors. hash: that snapshot's content. inflight: a snapshot sent whose
// answer never came (the app was closed): recognized in the cloud next time.
export function defaultRecord() {
  return { v: 1, on: false, player: '', chain: [], hash: '', inflight: null, savedAt: 0, note: '' };
}

export function readRecord(storage) {
  const r = defaultRecord();
  try {
    const raw = JSON.parse(storage.getItem(CLOUD_KEY) || 'null');
    if (!isObj(raw)) return r;
    r.on = raw.on === true;
    if (isText(raw.player, 200)) r.player = raw.player;
    r.chain = cleanChain(raw.chain);
    if (isText(raw.hash, 40)) r.hash = raw.hash;
    if (isObj(raw.inflight) && goodId(raw.inflight.id) && isText(raw.inflight.hash, 40)) {
      r.inflight = { id: raw.inflight.id, hash: raw.inflight.hash, from: cleanChain(raw.inflight.from) };
    }
    if (Number.isFinite(raw.savedAt) && raw.savedAt > 0) r.savedAt = raw.savedAt;
    if (isText(raw.note, 40)) r.note = raw.note;
  } catch {
    // no storage or a broken record: cloud saves are off, progress untouched
  }
  return r;
}

export function writeRecord(storage, rec) {
  try {
    storage.setItem(CLOUD_KEY, JSON.stringify(rec));
    return true;
  } catch {
    return false;
  }
}

// ---- this phone's save -------------------------------------------------------
function readJson(storage, key, max) {
  const t = storage.getItem(key);
  if (t === null || t === undefined) return null;
  if (!isText(t, max)) return null;
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
}

/** What the player would miss: everything but settings and the place they stand. */
function contentHash(save, explore, spots) {
  const p = { ...save };
  delete p.settings;
  delete p.session;
  delete p.mapSessions;
  return hashText(JSON.stringify([p, explore, spots]));
}

/** Nothing earned, bought or finished yet (looking around for a minute does not count). */
export function isFresh(p, explore, spots) {
  return p.score.total < 500 && p.wallet.spent === 0 && (p.wallet.grant === 0 || p.wallet.grant === START_POINTS)
    && !p.wallet.owned.some((k) => !FREE.includes(k))
    && Object.keys(p.score.missions).length === 0 && Object.keys(p.bestTimes).length === 0
    && !Object.keys(p.medals).some((k) => !/^(seen|hint)_/.test(k))
    && Object.keys(p.loop.events).length === 0 && Object.keys(p.story.done || {}).length === 0
    && p.secrets.found.length === 0 && explore.garages.found.length === 0 && explore.adventures.done.length === 0
    && spots.found.length === 0;
}

/**
 * The stored save as snapshot data, or null when it must not be sent: the
 * testing profile, blocked storage, or a save written by a newer build.
 */
export function collect(storage) {
  try {
    if (!storage || storage.testProfile || storage.getItem(TEST_FLAG) === '1') return null;
    const raw = readJson(storage, SAVE_KEY, MAX_SAVE_TEXT);
    if (isObj(raw) && raw.version > SAVE_VERSION) return null;
    const ex = readExplore(readJson(storage, EXPLORE_KEY, EXPLORE_MAX_TEXT));
    if (ex.newer) return null;
    const save = sanitizeProgress(raw);
    const spots = sanitizeSpots(readJson(storage, SPOTS_KEY, SPOTS_MAX_TEXT));
    return { save, explore: ex.state, spots, hash: contentHash(save, ex.state, spots), fresh: isFresh(save, ex.state, spots) };
  } catch {
    return null;
  }
}

/** The few numbers a player tells two saves apart by. */
export function summarize(data) {
  const p = data.save;
  return {
    score: p.score.total,
    points: balance(p.wallet, p.score.total),
    cars: p.wallet.owned.filter((k) => k.startsWith('car-')).length,
    miles: Math.round(p.stats.distance / 1609.344),
    medals: Object.keys(p.medals).filter((k) => !/^(seen|hint)_/.test(k)).length + Object.values(p.loop.events).filter((e) => e.m).length,
  };
}

// ---- the snapshot text -------------------------------------------------------
export function encodeSnapshot(data, { id, from = [], savedAt = 0 }) {
  const body = JSON.stringify({ save: data.save, explore: data.explore, spots: data.spots });
  return JSON.stringify({ app: 'palmjacked', format: CLOUD_FORMAT, saveVersion: SAVE_VERSION, id, from: cleanChain(from), savedAt, sum: hashText(body), body });
}

/**
 * Untrusted text -> { state: 'ok', id, from, savedAt, data } or { state:
 * 'empty' | 'damaged' | 'newer' }. 'newer' was written by a later version of
 * the game: it is neither loaded nor replaced.
 */
export function decodeSnapshot(text) {
  if (text === '' || text === null || text === undefined) return { state: 'empty' };
  if (!isText(text, MAX_SNAPSHOT_TEXT)) return { state: 'damaged' };
  try {
    const s = JSON.parse(text);
    if (!isObj(s) || s.app !== 'palmjacked' || !Number.isInteger(s.format)) return { state: 'damaged' };
    if (s.format > CLOUD_FORMAT || s.saveVersion > SAVE_VERSION) return { state: 'newer' };
    if (!goodId(s.id) || typeof s.body !== 'string' || hashText(s.body) !== s.sum) return { state: 'damaged' };
    const b = JSON.parse(s.body);
    if (!isObj(b) || !isObj(b.save)) return { state: 'damaged' };
    const ex = readExplore(b.explore);
    if (ex.newer) return { state: 'newer' };
    const save = sanitizeProgress(b.save), spots = sanitizeSpots(b.spots);
    return {
      state: 'ok', id: s.id, from: cleanChain(s.from), savedAt: Number.isFinite(s.savedAt) && s.savedAt > 0 ? s.savedAt : 0,
      data: { save, explore: ex.state, spots, hash: contentHash(save, ex.state, spots), fresh: isFresh(save, ex.state, spots) },
    };
  } catch {
    return { state: 'damaged' };
  }
}

// ---- the decision --------------------------------------------------------------
/** A snapshot whose answer was lost (app closed) is in the cloud: it is ours. Changes and returns `rec`. */
export function adoptInflight(rec, heads) {
  const f = rec.inflight;
  if (f && heads.some((h) => h.state === 'ok' && (h.id === f.id || h.from.includes(f.id)))) {
    rec.chain = cleanChain([f.id], f.from);
    rec.hash = f.hash;
    rec.inflight = null;
  }
  return rec;
}

/**
 * What to do with this phone's save (`local`, from collect) and the cloud's
 * versions (`heads`, decoded; more than one while Play Games holds a
 * conflict). Returns { act } with act one of
 *   'none'     nothing to send or load
 *   'push'     send this phone's save (it holds everything the cloud has)
 *   'same'     the cloud holds this very save (`head`): only the record moves
 *   'pull'     load `head` (it holds everything this phone has)
 *   'ask'      both hold play the other lacks: `choices` are the cloud ones,
 *              `local` says whether this phone's save is a choice too
 *   'newer'    the cloud save needs a newer version of the game
 *   'damaged'  the cloud save cannot be read: only the player may replace it
 *   'deleted'  the cloud save this phone followed is gone
 */
export function decide(rec, local, heads) {
  const live = heads.filter((h) => h.state !== 'empty');
  if (live.some((h) => h.state === 'newer')) return { act: 'newer' };
  if (!live.length) {
    if (rec.chain.length) return { act: 'deleted' };
    return { act: local.fresh ? 'none' : 'push' };
  }
  const ok = live.filter((h) => h.state === 'ok');
  if (!ok.length) return { act: 'damaged' };
  const dirty = local.hash !== rec.hash;
  const at = rec.chain[0] || '';
  // Cloud versions no other version is built on, and this phone's is not either.
  const tops = ok.filter((h, i) => !rec.chain.includes(h.id)
    && !ok.some((o, j) => o !== h && (o.from.includes(h.id) || (o.id === h.id && j < i))));
  if (!tops.length) return { act: dirty || live.length > 1 ? 'push' : 'none' };
  // This phone holds nothing new: never played, or unchanged since a snapshot the cloud built on.
  const covered = (h) => (!at && local.fresh) || h.data.hash === local.hash || (!dirty && !!at && h.from.includes(at));
  if (tops.length === 1 && tops[0].data.hash === local.hash) return { act: 'same', head: tops[0] };
  if (tops.length === 1 && covered(tops[0])) return { act: 'pull', head: tops[0] };
  return { act: 'ask', choices: tops, local: !tops.some(covered) };
}

/** The lineage of a save the player kept over every version in `heads`. */
export const chainOver = (rec, heads) => cleanChain(rec.chain, ...heads.filter((h) => h.state === 'ok').map((h) => [h.id, ...h.from]));

// ---- loading a snapshot ----------------------------------------------------------
// The running game holds the old progress in memory and saves it when the page
// goes away, so a snapshot is staged, the page reloads, and applyPending puts
// it in place before anything reads the save (main.js). `token` names this one
// restore, so a restart halfway never replaces the backup with a half-loaded save.
export function stageRestore(storage, data, { token, chain, dirty = false, savedAt = 0 }) {
  try {
    storage.setItem(PENDING_KEY, JSON.stringify({ token, chain: cleanChain(chain), dirty, savedAt, save: data.save, explore: data.explore, spots: data.spots }));
    return true;
  } catch {
    return false;
  }
}

// Picture quality belongs to the phone, not to the player.
const DEVICE_SETTINGS = ['quality', 'qualityChosen', 'qualityBenchmarked'];

/**
 * Boot: puts a staged snapshot in place. The save it replaces is kept as the
 * backup (readBackup). All or nothing: if storage refuses part of it, the old
 * save goes back and cloud saves turn off with a note. Returns 'none',
 * 'restored' or 'failed'. Never throws.
 */
export function applyPending(storage) {
  let text;
  try {
    if (!storage || storage.getItem(TEST_FLAG) === '1') return 'none'; // waits for the normal profile
    text = storage.getItem(PENDING_KEY);
    if (!text) return 'none';
  } catch {
    return 'none';
  }
  const old = {};
  const keys = [SAVE_KEY, EXPLORE_KEY, SPOTS_KEY];
  let read = false;
  try {
    const p = JSON.parse(text);
    if (!isObj(p) || !isObj(p.save) || typeof p.token !== 'string') throw new Error('bad');
    for (const k of keys) old[k] = storage.getItem(k);
    read = true;
    // Closed halfway last time: the backup already holds the save from before.
    let kept = null;
    try { kept = JSON.parse(storage.getItem(BACKUP_KEY) || 'null'); } catch { kept = null; }
    if (!kept || kept.token !== p.token) storage.setItem(BACKUP_KEY, JSON.stringify({ token: p.token, keys: old }));
    const save = sanitizeProgress(p.save);
    const mine = sanitizeProgress(readJson(storage, SAVE_KEY, MAX_SAVE_TEXT)).settings;
    if (old[SAVE_KEY]) {
      for (const k of DEVICE_SETTINGS) {
        if (mine[k] === undefined) delete save.settings[k];
        else save.settings[k] = mine[k];
      }
    }
    if (!saveProgress(storage, save) || !saveExplore(storage, p.explore || {}) || !saveSpots(storage, p.spots)) throw new Error('full');
    const rec = readRecord(storage);
    rec.chain = cleanChain(p.chain);
    rec.hash = p.dirty ? '' : collect(storage).hash;
    rec.inflight = null;
    rec.savedAt = Number.isFinite(p.savedAt) ? p.savedAt : 0;
    rec.note = 'restored';
    if (!writeRecord(storage, rec)) throw new Error('full');
    storage.removeItem(PENDING_KEY);
    return 'restored';
  } catch {
    try {
      storage.removeItem(PENDING_KEY); // room first
      if (read) {
        for (const k of keys) {
          if (old[k] === null || old[k] === undefined) storage.removeItem(k);
          else storage.setItem(k, old[k]);
        }
      }
      writeRecord(storage, { ...readRecord(storage), on: false, note: 'failed' });
    } catch {
      // storage is gone: nothing more can be done
    }
    return 'failed';
  }
}

/** The save the last restore replaced, as snapshot data, or null. */
export function readBackup(storage) {
  try {
    const b = JSON.parse(storage.getItem(BACKUP_KEY) || 'null');
    if (!isObj(b) || !isObj(b.keys)) return null;
    const view = { getItem: (k) => (typeof b.keys[k] === 'string' ? b.keys[k] : null) };
    const data = collect(view);
    return data && !data.fresh ? data : null;
  } catch {
    return null;
  }
}
