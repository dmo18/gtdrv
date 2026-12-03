// The phone camera's gallery (docs/DESIGN_SB.md "D4"): the last 12 photos,
// newest first, kept as JPEG data addresses under their own storage key on
// this device. Pure logic, runs in node tests. Nothing here touches the
// network: a photo is text in the page's own storage, nothing more.

export const PHOTO_CAP = 12;
export const PHOTO_KEY = 'rustwater.photos.v1';
export const PHOTO_MAX_CHARS = 600000; // one photo as text (a 400 KB JPEG is about 534,000 characters)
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

/** The next zoom step (1, 2, 3, back to 1). */
export function nextZoom(z) {
  const i = ZOOMS.indexOf(z);
  return ZOOMS[(i + 1) % ZOOMS.length];
}

/** Source rectangle (in frame pixels) of a centered digital zoom. */
export function zoomRect(w, h, zoom, out = {}) {
  const z = ZOOMS.includes(zoom) ? zoom : 1;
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

/**
 * The gallery: a ring of the newest `cap` photos. `storage` is anything with
 * getItem and setItem (localStorage, or null for none). A full storage drops
 * the oldest photos until the rest fits.
 */
export function createGallery(storage = null, cap = PHOTO_CAP) {
  let photos = [];
  let saved = true;
  function load() {
    photos = [];
    if (!storage) return 0;
    try {
      const raw = JSON.parse(storage.getItem(PHOTO_KEY) || 'null');
      photos = sanitizePhotos(raw && raw.photos, cap);
    } catch {
      photos = [];
    }
    return photos.length;
  }
  function save() {
    saved = false;
    if (!storage) return false;
    for (;;) {
      try {
        storage.setItem(PHOTO_KEY, JSON.stringify({ v: 1, photos }));
        saved = true;
        return true;
      } catch {
        if (!photos.length) return false;
        photos.pop(); // storage full: the oldest goes
      }
    }
  }
  load();
  return {
    cap,
    get count() { return photos.length; },
    /** True when the last change reached storage (false: private mode or no storage). */
    get saved() { return saved; },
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
    load,
  };
}
