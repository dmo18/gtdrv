// Look codes: a car's look as a short code a player sends to a friend, who
// loads it in the Tuning screen (docs/UI.md "Look codes"). Everything is in
// the code itself, so it works offline and nothing is uploaded. Pure rules:
// no three.js, no DOM.
//
//   PJ-XXXXX-XXXXX   ten letters and digits (Crockford base 32: no I, L, O
//   or U, so 0 and O or 1 and I cannot be mixed up), 50 bits:
//   version 3, car class 12, paint 6, finish 4, wheels 4, tint 3, decal 4,
//   spoiler 3, bumper 3, check 8 (a CRC: a mistyped character is noticed).
//
// A code carries looks only: paint, finish, wheels, tint, decal and the body
// kit. Never points, performance levels or a vehicle: the car class is there
// to say what the look was made on. planLook() keeps every option the player
// has not opened, or a kit part they have not bought, off the car.
//
// The numbers are the look indexes of core/custom.js and core/tuning.js:
// those tables are append only (saves rely on it too), so old codes stay good.
import { LOOK_KEYS, LOOK_SIZE, PAINT_LIST, FINISHES, WHEELS, TINTS, DECALS, defaultLook, codeRgb, codeFinish, codeDecal, lockText, paintName } from './custom.js';
import { VEHICLE_SPECS } from '../entities/vehicle.js';
import { KIT, KIT_PARTS, kitOf, kitOwned, tunable } from './tuning.js';

export const LOOK_CODE_VERSION = 1;
export const LOOK_CODE_MAX_TEXT = 400; // a pasted message longer than this is cut before it is read
const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CHARS = 10;
const FIELDS = [['version', 3], ['car', 12], ['paint', 6], ['finish', 4], ['wheels', 4], ['tint', 3], ['decal', 4], ['spoiler', 3], ['bumper', 3]];
const BITS = FIELDS.reduce((n, f) => n + f[1], 0); // 42, then 8 of check

/** The 12 bit number of a car class: a hash of its id, so a new car needs no table here. */
export function carNumber(id) {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193) >>> 0;
  return (h ^ (h >>> 12) ^ (h >>> 24)) & 0xfff;
}
let carOf = null;
/** The car class of a number, or '' when this version does not know it. */
function carById(n) {
  if (!carOf) {
    carOf = new Map();
    for (const id in VEHICLE_SPECS) if (tunable(id)) carOf.set(carNumber(id), id);
  }
  return carOf.get(n) || '';
}

function crc8(bits) {
  let c = 0x5a;
  for (let i = 0; i < bits.length; i++) {
    const top = (c >> 7) ^ (bits.charCodeAt(i) & 1);
    c = ((c << 1) & 0xff) ^ (top ? 0x07 : 0);
  }
  return c;
}
const bin = (v, n) => v.toString(2).padStart(n, '0');

/** The code of a look on a car class: { paint (-1 stock), finish, wheels, tint, decal, spoiler, bumper }. */
export function encodeLook(specId, look) {
  let bits = '';
  for (const [k, n] of FIELDS) {
    const v = k === 'version' ? LOOK_CODE_VERSION : k === 'car' ? carNumber(specId) : k === 'paint' ? look.paint + 1 : look[k];
    bits += bin(Math.max(0, Math.min(2 ** n - 1, v | 0)), n);
  }
  bits += bin(crc8(bits), 8);
  let s = '';
  for (let i = 0; i < CHARS; i++) s += ABC[parseInt(bits.slice(i * 5, i * 5 + 5), 2)];
  return 'PJ-' + s.slice(0, 5) + '-' + s.slice(5);
}

// The ten characters in what was typed or pasted (a whole message is fine), or ''.
function charsOf(text) {
  const t = String(text || '').slice(0, LOOK_CODE_MAX_TEXT).toUpperCase();
  const m = /(?:^|[^0-9A-Z])PJ[\s-]*([0-9A-Z]{5})[\s-]*([0-9A-Z]{5})(?![0-9A-Z])/.exec(t);
  let s = m ? m[1] + m[2] : t.replace(/^\s*PJ[\s-]+/, '').replace(/[^0-9A-Z]/g, '');
  if (!m && s.length === CHARS + 2 && s.startsWith('PJ')) s = s.slice(2);
  return s.replace(/O/g, '0').replace(/[IL]/g, '1');
}

/**
 * Reads a code: { ok, reason, specId, look }. reason: 'empty', 'short' (still
 * typing), 'bad' (mistyped or no code) or 'newer' (made in a later version).
 * specId is '' for a car this version does not have. A number past the end of
 * a table reads as undefined in `look`: the option is not in this version.
 */
export function decodeLook(text) {
  const out = { ok: false, reason: 'bad', specId: '', look: null };
  const s = charsOf(text);
  if (!s) { out.reason = 'empty'; return out; }
  if (s.length < CHARS) { out.reason = 'short'; return out; }
  if (s.length > CHARS) return out;
  let bits = '';
  for (const c of s) {
    const i = ABC.indexOf(c);
    if (i < 0) return out;
    bits += bin(i, 5);
  }
  if (crc8(bits.slice(0, BITS)) !== parseInt(bits.slice(BITS), 2)) return out;
  const v = {};
  let at = 0;
  for (const [k, n] of FIELDS) { v[k] = parseInt(bits.slice(at, at + n), 2); at += n; }
  if (v.version !== LOOK_CODE_VERSION) { out.reason = v.version > LOOK_CODE_VERSION ? 'newer' : 'bad'; return out; }
  v.paint -= 1;
  const look = {};
  for (const k of LOOK_KEYS) look[k] = v[k] < LOOK_SIZE[k] ? v[k] : undefined;
  for (const k of KIT_PARTS) look[k] = v[k] < KIT[k].length ? v[k] : undefined;
  out.ok = true; out.reason = ''; out.specId = carById(v.car); out.look = look;
  return out;
}

/**
 * The look to put in a code: the saved look and the fitted kit. A car in the
 * color it came in says so by name when that color is one of the paints (a
 * car bought at Coral Motors in Teal shares Teal, not "stock").
 */
export function lookToShare(look, tune, color = null) {
  const l = Object.assign(defaultLook(), look, { spoiler: tune.spoiler, bumper: tune.bumper });
  if (l.paint < 0 && Number.isFinite(color)) {
    const rgb = codeRgb(color);
    l.paint = PAINT_LIST.findIndex((p) => p[1] === rgb);
    if (!l.finish && codeFinish(color) < FINISHES.length) l.finish = codeFinish(color);
    if (!l.decal && codeDecal(color) < DECALS.length) l.decal = codeDecal(color);
  }
  return l;
}

const PART = {
  paint: ['Paint', (i) => paintName(i)], finish: ['Finish', (i) => FINISHES[i][0]], wheels: ['Wheels', (i) => WHEELS[i][0]],
  tint: ['Tint', (i) => TINTS[i][0]], decal: ['Decal', (i) => DECALS[i][0]],
  spoiler: ['Spoiler', (i) => KIT.spoiler[i][0]], bumper: ['Bumpers', (i) => KIT.bumper[i][0]],
};

/**
 * What loading `look` on this car does: { look, set, kept, same }.
 * look: the look the car ends up with; set: [{ key, i, text }] that change;
 * kept: [{ key, text, why }] the player cannot use yet, so the car keeps its
 * own part. now: the car's look with its kit; open(key, i): is a look option
 * open; tune: the class tune (its bought kit parts).
 */
export function planLook(spec, now, look, tune, open) {
  const out = { look: Object.assign({}, now), set: [], kept: [], same: true };
  const kit = kitOf(spec);
  for (const key of [...LOOK_KEYS, ...KIT_PARTS]) {
    const isKit = KIT_PARTS.includes(key);
    if (isKit && !kit.includes(key)) continue; // a bike has no body kit
    const i = look[key];
    if (i === undefined) { out.kept.push({ key, text: PART[key][0], why: 'update the game' }); continue; }
    if (i === now[key]) continue;
    const text = PART[key][1](i);
    if (isKit ? !kitOwned(tune, key, i) : !open(key, i)) {
      out.kept.push({ key, text: text + (isKit ? ' ' + PART[key][0].toLowerCase() : ''), why: isKit ? KIT[key][i][1].toLocaleString('en-US') + ' pts' : lockText(key, i) || 'story reward' });
      continue;
    }
    out.look[key] = i;
    out.set.push({ key, i, text: PART[key][0] + ': ' + text });
  }
  out.same = !out.set.length;
  return out;
}

/** The message that goes with a shared code. */
export const lookMessage = (car, code) => 'My ' + car + ' in Palmjacked. Load this look in Tuning, Look code: ' + code;
