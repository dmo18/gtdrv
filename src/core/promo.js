// Promo codes (D, 2026-12-25): a word a player types in About's code box
// (five taps on the version line, ui/title.js) for a free thing (points, a
// car, an outfit, a weapon, a full tank, full ammo), and the one private
// developer code that opens the developer tools, which the taps alone no
// longer do. Pure rules: no DOM, no clock (the day
// is passed in), no randomness.
//
// The game makes no network requests, so every code is checked on the phone:
// - The table below holds only a SHA-256 of each code, never the word. Do not
//   write a code's word in this repository (it is public), in a test or in a
//   commit message. `node scripts/promo-code.mjs WORD ...` prints a table row.
// - A code is good for one redemption per save: `progress.promo.used` keeps
//   its id, the save and every cloud snapshot carry it, and a second try
//   gives nothing. Nothing can limit a code to one person or count its uses:
//   whoever learns the word can use it once.
// - A new code, or taking one away, needs a game update. `until` closes a
//   code after a day by the phone's own date.
// - Never in a code: Sunchaser, Tidewinder and Night Heron (achievement only,
//   core/rewardcars.js) and the story's own outfits (core/wallet.js GRANT_ONLY).
import { PRICES, MAX_OWNED, GRANT_ONLY, earn, grantOwned, owns, weaponKey } from './wallet.js';
import { fillUp, FUEL_MAX } from './fuel.js';
import { AMMO_IDS, AMMO_MAX } from './ammo.js';
import { storeBuild } from './storebuild.js';

export const CODE_MAX_TEXT = 60; // a longer paste is not a promo code
export const CODE_MIN = 4;
export const PROMO_MAX_POINTS = 50000; // the most points one code may give (the dearest car costs 30,000)
export const MAX_USED = 400;
const SALT = 'palmjacked.code.v1:';
const NEVER = ['car-sunchaser', 'car-tidewinder', 'car-nightheron'];
// Prefixes that belong to other codes typed in the same box: car looks (core/lookcode.js) and places.
export const RESERVED_PREFIXES = ['PJ-', 'GO-'];

// Reward kinds: ['points', n], ['own', key], ['fuel'], ['ammo'].
// { id: sha256 of the code, name: shown to the player, until: 'YYYY-MM-DD' or '' (no end), rewards }
export const PROMO_CODES = [
  { id: 'd4092dba92dd2e819871c598f31c4dbfb4fca2cd4a430f2bdef6685e779917b9', name: 'Welcome gift', until: '', rewards: [['points', 2500], ['fuel']] },
  { id: '076a19c1f8ba4920ac42665c5fab6c6585d045a76d389170e8b5daa98eb2dbfe', name: 'Free Pocket Coupe', until: '', rewards: [['own', 'car-pocket-coupe']] },
];
// The developer code: opens the developer tools and the testing profile (core/devtools.js, core/testmode.js).
// D chose a short one (2026-12-27): its id below can be worked back by trying every number, D was told;
// the code only reaches the isolated testing profile.
export const DEV_CODES = ['77afd1caafa01b9741502b8da42960d9f105f432c111f2df1e4eaf914a5a56d3'];

const K = new Uint32Array(64);
{
  let n = 0;
  for (let c = 2; n < 64; c++) {
    let prime = true;
    for (let d = 2; d * d <= c; d++) if (c % d === 0) { prime = false; break; }
    if (prime) K[n++] = (Math.cbrt(c) * 4294967296) >>> 0;
  }
}
const H0 = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
const rotr = (x, n) => (x >>> n) | (x << (32 - n));

/** SHA-256 of a text of plain ASCII characters (others count as '?'), as 64 hex digits. */
export function sha256Hex(text) {
  const s = String(text);
  const len = s.length;
  const total = ((len + 9 + 63) >> 6) << 6;
  const bytes = new Uint8Array(total);
  for (let i = 0; i < len; i++) { const c = s.charCodeAt(i); bytes[i] = c < 128 ? c : 63; }
  bytes[len] = 0x80;
  const bits = len * 8;
  bytes[total - 4] = (bits >>> 24) & 255;
  bytes[total - 3] = (bits >>> 16) & 255;
  bytes[total - 2] = (bits >>> 8) & 255;
  bytes[total - 1] = bits & 255;
  const h = H0.slice();
  const w = new Uint32Array(64);
  for (let o = 0; o < total; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = ((bytes[o + i * 4] << 24) | (bytes[o + i * 4 + 1] << 16) | (bytes[o + i * 4 + 2] << 8) | bytes[o + i * 4 + 3]) >>> 0;
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
  }
  let out = '';
  for (let i = 0; i < 8; i++) out += h[i].toString(16).padStart(8, '0');
  return out;
}

/** A typed code as it is compared: capitals and digits only (spaces, dashes and case never matter). '' when it cannot be one. */
export function normalizeCode(text) {
  if (typeof text !== 'string' || text.length > CODE_MAX_TEXT) return '';
  const s = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return s.length >= CODE_MIN ? s : '';
}

/** The id a code is stored under ('' for a text that cannot be a code). */
export function codeId(text) {
  const s = normalizeCode(text);
  return s ? sha256Hex(SALT + s) : '';
}

/** The table row of a typed code, or null. */
export function findPromo(text, table = PROMO_CODES) {
  const id = codeId(text);
  if (!id) return null;
  for (const e of table) if (e.id === id) return e;
  return null;
}

export function isDevCode(text, list = DEV_CODES) {
  if (storeBuild()) return false; // the store build has no developer code (C7)
  const id = codeId(text);
  return !!id && list.includes(id);
}

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** A thing a code may hand over: sold in a store, never an achievement car or a story item. */
export const promoKeyAllowed = (key) => typeof key === 'string' && own(PRICES, key) && PRICES[key] > 0 && !NEVER.includes(key) && !GRANT_ONLY.includes(key);

/** What is wrong with a table (for the test and scripts/promo-code.mjs): [] when it is sound. */
export function tableProblems(table = PROMO_CODES, dev = DEV_CODES) {
  const bad = [];
  const seen = new Set();
  const idOk = (id) => typeof id === 'string' && /^[0-9a-f]{64}$/.test(id);
  for (const id of dev) {
    if (!idOk(id)) bad.push('developer code id is not a SHA-256');
    if (seen.has(id)) bad.push('developer code listed twice');
    seen.add(id);
  }
  table.forEach((e, i) => {
    const at = 'row ' + i + ': ';
    if (!e || !idOk(e.id)) { bad.push(at + 'id is not a SHA-256'); return; }
    if (seen.has(e.id)) bad.push(at + 'the same code twice');
    seen.add(e.id);
    if (typeof e.name !== 'string' || !e.name || e.name.length > 40) bad.push(at + 'needs a name of 1 to 40 characters');
    if (e.until !== '' && !(typeof e.until === 'string' && DAY_RE.test(e.until))) bad.push(at + 'until is "" or YYYY-MM-DD');
    if (!Array.isArray(e.rewards) || !e.rewards.length) { bad.push(at + 'gives nothing'); return; }
    let points = 0;
    for (const r of e.rewards) {
      const kind = Array.isArray(r) ? r[0] : '';
      if (kind === 'points') {
        if (!Number.isInteger(r[1]) || r[1] <= 0) bad.push(at + 'points must be a whole number above 0');
        else points += r[1];
      } else if (kind === 'own') {
        if (!promoKeyAllowed(r[1])) bad.push(at + String(r[1]) + ' cannot be given by a code');
      } else if (kind !== 'fuel' && kind !== 'ammo') bad.push(at + 'unknown reward ' + String(kind));
    }
    if (points > PROMO_MAX_POINTS) bad.push(at + 'more than ' + PROMO_MAX_POINTS + ' points');
  });
  return bad;
}

export function defaultPromo() {
  return { used: [] };
}

/** Only well-formed ids, each once. Hostile input reads as nothing used. */
export function sanitizePromo(raw) {
  const p = defaultPromo();
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.used)) return p;
  for (let i = 0; i < raw.used.length && i < MAX_USED * 2 && p.used.length < MAX_USED; i++) {
    const v = raw.used[i];
    if (typeof v === 'string' && /^[0-9a-f]{16}$/.test(v) && !p.used.includes(v)) p.used.push(v);
  }
  return p;
}

const shortId = (id) => id.slice(0, 16);
export const promoUsed = (progress, entry) => !!(progress && progress.promo && Array.isArray(progress.promo.used) && progress.promo.used.includes(shortId(entry.id)));

const fmt = (n) => n.toLocaleString('en-US');

/**
 * Redeem a table row on a progress save, once. `today` is the phone's day as
 * 'YYYY-MM-DD' ('' skips the end date check). `nameOf(key)` gives a thing's
 * shown name. Returns { ok, reason, lines }: reason '' when ok, else 'used',
 * 'expired' or 'error'; lines say what was given, one per reward.
 * The code is marked used before anything is given, so no failure can pay twice.
 */
export function redeemPromo(progress, entry, today = '', nameOf = null) {
  const out = { ok: false, reason: 'error', lines: [] };
  if (!progress || !progress.wallet || !Array.isArray(progress.wallet.owned) || !entry || typeof entry.id !== 'string' || !Array.isArray(entry.rewards)) return out;
  if (!progress.promo || !Array.isArray(progress.promo.used)) progress.promo = defaultPromo();
  if (promoUsed(progress, entry)) { out.reason = 'used'; return out; }
  if (entry.until && typeof today === 'string' && DAY_RE.test(today) && today > entry.until) { out.reason = 'expired'; return out; }
  if (progress.promo.used.length >= MAX_USED) return out;
  progress.promo.used.push(shortId(entry.id));
  const w = progress.wallet;
  const label = (key) => (typeof nameOf === 'function' && nameOf(key)) || key;
  for (const r of entry.rewards) {
    const kind = r[0];
    if (kind === 'points') {
      const got = Number.isInteger(r[1]) ? earn(w, Math.min(r[1], PROMO_MAX_POINTS)) : 0;
      if (got > 0) out.lines.push('+' + fmt(got) + ' points');
    } else if (kind === 'own') {
      const key = r[1];
      if (!promoKeyAllowed(key)) continue;
      if (owns(w, key)) out.lines.push(label(key) + ': already yours');
      else if (w.owned.length >= MAX_OWNED || !grantOwned(w, key)) out.lines.push(label(key) + ': could not be added');
      else out.lines.push(label(key) + (key.startsWith('car-') ? ' is yours: pick it up at Coral Motors' : ' is yours'));
    } else if (kind === 'fuel') {
      if (progress.fuel) {
        const before = progress.fuel.level;
        fillUp(progress.fuel);
        out.lines.push(before >= FUEL_MAX ? 'Fuel: already full' : 'Full tank');
      }
    } else if (kind === 'ammo') {
      if (progress.ammo) {
        let any = false;
        for (const id of AMMO_IDS) if (owns(w, weaponKey(id))) { progress.ammo[id] = AMMO_MAX[id]; any = true; }
        if (any) out.lines.push('Full ammo');
      }
    }
  }
  out.ok = true;
  out.reason = '';
  return out;
}
