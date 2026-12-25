// Spot codes: a place in the game as a short code or a link a player sends to
// a friend, who lands there (systems/spots.js). Everything is in the code
// itself, so it works offline and nothing is uploaded. Pure rules: no
// three.js, no DOM.
//
//   GO-XXXX-XXXX   eight letters and digits (Crockford base 32 like the look
//   codes of core/lookcode.js: no I, L, O or U), 40 bits:
//   version 2, map 3, x 13, z 13, facing 3, check 6 (a mistyped character is
//   noticed 63 times in 64).
//
// x and z are whole steps of SPOT_STEP m from -SPOT_ORIGIN, in the one
// coordinate frame every map uses (docs/MAP.md), so a code means the same
// place in every version. The map is a number of SPOT_MAPS: append only.
//
// A code is only a wish: where the player really lands is decided on arrival
// (spotAllowed here, then core/teleport.js: the nearest road, sidewalk or open
// water, never inside a building). A code never opens a map: one made on a
// map the player is not on is refused.
//
// The prefix GO keeps these apart from look codes (PJ) and promo words in the
// one Codes screen (systems/codes.js asks game.spots.tryCode first).

export const SPOT_CODE_VERSION = 1;
export const SPOT_CODE_MAX_TEXT = 400; // a pasted message longer than this is cut before it is read
export const SPOT_STEP = 2; // m
export const SPOT_ORIGIN = 8192; // m: x and z from -8192 to 8190
export const SPOT_FACINGS = 8;
// Append only: the number of a map is its place in this list.
export const SPOT_MAPS = Object.freeze(['south-beach', 'miami-downtown', 'miami-beach', 'miami-north', 'miami-west', 'miami-south', 'island', 'miami']);
// The one permanent test site (docs/PROJECT_MEMORY.md 1). A link opens the game there with the spot waiting.
export const SPOT_URL = 'https://dmo18.github.io/gtdrv/';
export const SPOT_PARAM = 'go';
// A spot this close to the edge of the map (m) is not taken: the landing search must stay inside.
export const SPOT_EDGE = 40;

const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CHARS = 8;
const FIELDS = [['version', 2], ['map', 3], ['x', 13], ['z', 13], ['facing', 3]];
const BITS = FIELDS.reduce((n, f) => n + f[1], 0); // 34, then 6 of check
const CHECK = 6;

function crc6(bits) {
  let c = 0x2b;
  for (let i = 0; i < bits.length; i++) {
    const top = (c >> 5) ^ (bits.charCodeAt(i) & 1);
    c = ((c << 1) & 0x3f) ^ (top ? 0x03 : 0);
  }
  return c;
}
const bin = (v, n) => v.toString(2).padStart(n, '0');
const TAU = Math.PI * 2;

/** The code of the place (x, z) on map `mapId`, facing `heading`; '' for a map or a place no code can hold. */
export function encodeSpot(mapId, x, z, heading = 0) {
  const map = SPOT_MAPS.indexOf(mapId);
  if (map < 0 || !Number.isFinite(x) || !Number.isFinite(z)) return '';
  const v = {
    version: SPOT_CODE_VERSION,
    map,
    x: Math.round((x + SPOT_ORIGIN) / SPOT_STEP),
    z: Math.round((z + SPOT_ORIGIN) / SPOT_STEP),
    facing: ((Math.round(((Number.isFinite(heading) ? heading : 0) / TAU) * SPOT_FACINGS) % SPOT_FACINGS) + SPOT_FACINGS) % SPOT_FACINGS,
  };
  if (v.x < 0 || v.x > 8191 || v.z < 0 || v.z > 8191) return '';
  let bits = '';
  for (const [k, n] of FIELDS) bits += bin(v[k], n);
  bits += bin(crc6(bits), CHECK);
  let s = '';
  for (let i = 0; i < CHARS; i++) s += ABC[parseInt(bits.slice(i * 5, i * 5 + 5), 2)];
  return 'GO-' + s.slice(0, 4) + '-' + s.slice(4);
}

const cut = (text) => String(text == null ? '' : text).slice(0, SPOT_CODE_MAX_TEXT).toUpperCase();
const FULL = /(?:^|[^0-9A-Z])G[O0][\s-]*([0-9A-Z]{4})[\s-]*([0-9A-Z]{4})(?![0-9A-Z])/;
const START = /^\s*G[O0](?:[\s-]+[0-9A-Z\s-]*)?$/;

/**
 * Is this text meant as a spot code (a whole one anywhere in a pasted message, or one being typed: GO and
 * then letters and digits)? The Codes screen asks before it reads the text as anything else.
 */
export function looksLikeSpot(text) {
  const t = cut(text);
  return FULL.test(t) || START.test(t);
}

// The eight characters in what was typed or pasted (a whole message or a link is fine), or what there is of them.
function charsOf(text) {
  const t = cut(text);
  const m = FULL.exec(t);
  const s = m ? m[1] + m[2] : START.test(t) ? t.replace(/^\s*G[O0]/, '').replace(/[^0-9A-Z]/g, '') : '';
  return s.replace(/O/g, '0').replace(/[IL]/g, '1');
}

/**
 * Reads a code: { ok, reason, map, x, z, heading }. reason: 'empty' (no spot
 * code in the text), 'short' (still typing), 'bad' (mistyped) or 'newer'
 * (made in a later version, or on a map this version does not know).
 */
export function decodeSpot(text) {
  const out = { ok: false, reason: 'bad', map: '', x: 0, z: 0, heading: 0 };
  if (!looksLikeSpot(text)) { out.reason = 'empty'; return out; }
  const s = charsOf(text);
  if (s.length < CHARS) { out.reason = 'short'; return out; }
  if (s.length > CHARS) return out;
  let bits = '';
  for (const c of s) {
    const i = ABC.indexOf(c);
    if (i < 0) return out;
    bits += bin(i, 5);
  }
  if (crc6(bits.slice(0, BITS)) !== parseInt(bits.slice(BITS), 2)) return out;
  const v = {};
  let at = 0;
  for (const [k, n] of FIELDS) { v[k] = parseInt(bits.slice(at, at + n), 2); at += n; }
  if (v.version !== SPOT_CODE_VERSION) { out.reason = v.version > SPOT_CODE_VERSION ? 'newer' : 'bad'; return out; }
  if (v.map >= SPOT_MAPS.length) { out.reason = 'newer'; return out; }
  out.ok = true;
  out.reason = '';
  out.map = SPOT_MAPS[v.map];
  out.x = v.x * SPOT_STEP - SPOT_ORIGIN;
  out.z = v.z * SPOT_STEP - SPOT_ORIGIN;
  out.heading = (v.facing / SPOT_FACINGS) * TAU;
  return out;
}

export const SPOT_SAYS = {
  short: 'A spot code is GO and 8 letters and digits.',
  bad: 'That spot code is not right. Check each letter.',
  newer: 'That spot was shared from a newer version. Update the game first.',
  map: 'That spot is in a part of Miami that is not open yet.',
  edge: 'That spot is outside the map.',
};

/**
 * May a decoded spot be gone to on the map being played? '' or the reason
 * key of SPOT_SAYS. `city`: { mapId, region: { crop }, cut } (any may be
 * missing). A code never changes the map, so a spot on a map that is not
 * open cannot be reached with one; the place must lie inside the played
 * map's crop (SPOT_EDGE m in), or its land cut on a map without a crop.
 */
export function spotAllowed(spot, city) {
  if (!spot || !spot.ok) return 'bad';
  const mapId = (city && (city.mapId || city.map)) || 'island';
  if (spot.map !== mapId) return 'map';
  const box = (city && city.region && city.region.crop) || (city && city.cut) || null;
  if (box && (spot.x < box.x0 + SPOT_EDGE || spot.x > box.x1 - SPOT_EDGE || spot.z < box.z0 + SPOT_EDGE || spot.z > box.z1 - SPOT_EDGE)) return 'edge';
  return '';
}

/** The link that opens the game with this spot waiting. */
export const spotLink = (code) => SPOT_URL + '?' + SPOT_PARAM + '=' + code;

/** The spot code text of a page address's query ('' when it has none). Never throws. */
export function spotFromSearch(search) {
  try {
    const v = new URLSearchParams(String(search || '')).get(SPOT_PARAM);
    return v ? String(v).slice(0, 40) : '';
  } catch {
    return '';
  }
}

/** The same query without the spot (so a reload does not go there again): '' or '?a=b'. */
export function searchWithoutSpot(search) {
  try {
    const q = new URLSearchParams(String(search || ''));
    q.delete(SPOT_PARAM);
    const s = q.toString();
    return s ? '?' + s : '';
  } catch {
    return '';
  }
}

/**
 * The message a player sends: the place by name and the link (the code is in it). The box that takes a
 * typed code sits behind the About screen's hidden unlock (D 2026-12-25), so the message does not send
 * a friend looking for it.
 */
export function spotMessage(place, code) {
  return 'Meet me ' + (place ? 'on ' + place : 'at my spot') + ' in Palmjacked: ' + spotLink(code);
}

// ---- the name of a place ------------------------------------------------------
const NEAR = [];
/**
 * A street name for (x, z): 'Ocean Drive at 10th Street', 'Ocean Drive', or ''
 * with no named street within `reach` m. `city`: { edges, nodes, edgesNear } (a
 * map without them names nothing).
 */
export function spotPlace(city, x, z, reach = 80) {
  if (!city || typeof city.edgesNear !== 'function' || !city.edges || !city.nodes) return '';
  NEAR.length = 0;
  city.edgesNear(x, z, reach, NEAR);
  let best = null, bd = reach * reach, bt = 0;
  for (let k = 0; k < NEAR.length; k++) {
    const e = city.edges[NEAR[k]];
    if (!e || !e.name || e.ped) continue;
    const a = city.nodes[e.a];
    let t = (x - a.x) * e.ux + (z - a.z) * e.uz;
    t = t < 0 ? 0 : t > e.length ? e.length : t;
    const px = a.x + e.ux * t - x, pz = a.z + e.uz * t - z;
    const d2 = px * px + pz * pz;
    if (d2 < bd) { bd = d2; best = e; bt = t; }
  }
  if (!best) return '';
  // The cross street at the nearer end, when that end is close enough to say "at".
  const end = bt < best.length / 2 ? best.a : best.b;
  const off = Math.min(bt, best.length - bt);
  let cross = '';
  if (off < 90) {
    for (let k = 0; k < NEAR.length && !cross; k++) {
      const e = city.edges[NEAR[k]];
      if (e && e !== best && (e.a === end || e.b === end) && e.name && e.name !== best.name && !e.ped) cross = e.name;
    }
  }
  return cross ? best.name + ' at ' + cross : best.name;
}
