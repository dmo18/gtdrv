// The phone camera's gallery (docs/DESIGN_SB.md "D4"): the last 12 photos,
// newest first, kept as JPEG data addresses under their own storage key on
// this device. Pure logic, runs in node tests. Nothing here touches the
// network: a photo is text in the page's own storage, nothing more.

import { isQuotaError } from './storageerr.js';

export const PHOTO_CAP = 12;
export const PHOTO_KEY = 'rustwater.photos.v1';
export const PHOTO_MAX_CHARS = 600000; // one photo as text (a 400 KB JPEG is about 534,000 characters)
// All photos together (0.16.1): the roll has its own budget, well under the
// storage quota it shares with the progress save, so photos never starve it.
export const PHOTO_BUDGET_CHARS = 1500000;
export const PHOTO_MAX_WIDTH = 960;
export const ZOOMS = [1, 2, 3];

const PREFIX = /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/;

/** True for a picture data address this game made (JPEG or PNG, base64, bounded). */
export function validPhotoData(data) {
  return typeof data === 'string' && data.length <= PHOTO_MAX_CHARS && data.length > 30 && PREFIX.test(data);
}

/** One clean photo record, or null. `label` is a short caption (place, game time). */
export function sanitizePhoto(p) {
  if (!p || typeof p !== 'object' || !validPhotoData(p.data)) return null;
  const n = (v, max) => (Number.isFinite(v) && v > 0 ? Math.min(max, Math.round(v)) : 0);
  return { data: p.data, w: n(p.w, 8192), h: n(p.h, 8192), label: typeof p.label === 'string' ? p.label.replace(/[<>&"]/g, '').slice(0, 60) : '' };
}

/** A clean list, newest first, never longer than the cap. */
export function sanitizePhotos(list, cap = PHOTO_CAP) {
  const out = [];
  if (!Array.isArray(list)) return out;
  for (const p of list) {
    const s = sanitizePhoto(p);
    if (s) out.push(s);
    if (out.length >= cap) break;
  }
  return out;
}

// With the story's camera zoom reward (D1, docs/DESIGN_PLAY.md 3.3) the steps go on to this.
export const ZOOM_TOP = 5;

/** The next zoom step (1, 2, 3, back to 1; up to `max` steps of 1 when the reward raised it, at most ZOOM_TOP). */
export function nextZoom(z, max = ZOOMS[ZOOMS.length - 1]) {
  const top = Math.max(ZOOMS[ZOOMS.length - 1], Math.min(ZOOM_TOP, Math.floor(max) || 0));
  return Number.isInteger(z) && z >= 1 && z < top ? z + 1 : 1;
}

/** Source rectangle (in frame pixels) of a centered digital zoom. */
export function zoomRect(w, h, zoom, out = {}) {
  const z = Number.isInteger(zoom) && zoom >= 1 && zoom <= ZOOM_TOP ? zoom : 1;
  out.w = w / z;
  out.h = h / z;
  out.x = (w - out.w) / 2;
  out.y = (h - out.h) / 2;
  return out;
}

/** Saved picture size: the frame's shape, at most PHOTO_MAX_WIDTH wide. */
export function photoSize(w, h, out = {}) {
  const ww = Math.max(1, Math.min(PHOTO_MAX_WIDTH, Math.round(w)));
  out.w = ww;
  out.h = Math.max(1, Math.round((ww * h) / Math.max(1, w)));
  return out;
}

/** Characters the photos of a list take as stored text. */
export function photoChars(list) {
  let n = 0;
  for (const p of list) n += p.data.length;
  return n;
}

/** Drops the oldest (last) photos until the list is within the budget. Returns how many went. */
export function trimToBudget(list, budget = PHOTO_BUDGET_CHARS) {
  let n = 0;
  while (list.length && photoChars(list) > budget) {
    list.pop();
    n++;
  }
  return n;
}

/**
 * Frees room for the progress save without a gallery at hand: the oldest
 * stored photo goes (the key itself with the last one). True when one went.
 */
export function dropOldestStored(storage) {
  try {
    if (!storage) return false;
    const raw = JSON.parse(storage.getItem(PHOTO_KEY) || 'null');
    const photos = sanitizePhotos(raw && raw.photos);
    if (!photos.length) return false;
    photos.pop();
    if (!photos.length && storage.removeItem) storage.removeItem(PHOTO_KEY);
    else storage.setItem(PHOTO_KEY, JSON.stringify({ v: 1, photos }));
    return true;
  } catch {
    return false;
  }
}

/**
 * The gallery: a ring of the newest `cap` photos. `storage` is anything with
 * getItem and setItem (localStorage, or null for none). A full storage drops
 * the oldest photos until the rest fits; no other storage failure drops any.
 */
export function createGallery(storage = null, cap = PHOTO_CAP, budget = PHOTO_BUDGET_CHARS) {
  let photos = [];
  let saved = true;
  let saveError = ''; // why the last save failed: 'quota', 'error' or ''
  function load() {
    photos = [];
    if (!storage) return 0;
    try {
      const raw = JSON.parse(storage.getItem(PHOTO_KEY) || 'null');
      photos = sanitizePhotos(raw && raw.photos, cap);
      trimToBudget(photos, budget);
    } catch {
      photos = [];
    }
    return photos.length;
  }
  function save() {
    saved = false;
    trimToBudget(photos, budget); // before the write, never after a failed one
    if (!storage) return false;
    for (;;) {
      try {
        storage.setItem(PHOTO_KEY, JSON.stringify({ v: 1, photos }));
        saved = true;
        saveError = '';
        return true;
      } catch (e) {
        // Only a full storage costs a photo (the oldest). Any other failure
        // (blocked, private mode, a passing error) loses none: they stay in
        // memory and the next change tries again.
        saveError = isQuotaError(e) ? 'quota' : 'error';
        if (saveError !== 'quota' || !photos.length) return false;
        photos.pop();
      }
    }
  }
  load();
  return {
    cap,
    get count() { return photos.length; },
    /** True when the last change reached storage (false: private mode or no storage). */
    get saved() { return saved; },
    /** Why the last save failed: 'quota' (full), 'error' (anything else), '' (it did not). */
    get saveError() { return saveError; },
    at: (i) => photos[i] || null,
    list: () => photos,
    /** Adds a photo as the newest. Returns false for a bad picture. */
    add(p) {
      const s = sanitizePhoto(p);
      if (!s) return false;
      photos.unshift(s);
      if (photos.length > cap) photos.length = cap;
      save();
      return true;
    },
    remove(i) {
      if (!(i >= 0 && i < photos.length)) return false;
      photos.splice(i, 1);
      save();
      return true;
    },
    /** The oldest photo goes (the progress save needs the room). True when one went. */
    dropOldest() {
      if (!photos.length) return false;
      photos.pop();
      save();
      return true;
    },
    load,
  };
}
