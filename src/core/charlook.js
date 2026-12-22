// The player's own body choices (owner request 2026-12-22: "make it so u
// can change/skin ur character"): hair style, hair color, build and skin
// tone, kept in the wallet as `body` and mixed into every outfit's look
// (core/shopstock.js outfitLook). The look object is the only interface to
// the body builder (render/personmesh.js resolveLook); nothing here draws.
//
// Rules: the body itself is never sold. Every hair style, natural hair
// color, build and skin tone is free. Only the dyed hair colors are
// cosmetics with a price (points, or optional rewarded videos where videos
// can play, core/wallet.js VIDEO_KEYS). Pure: no three.js, no DOM.

// The player's head is a baked model in one tone (render/personbody.js
// heroHead): until the body builder recolors it from `skin`, another tone
// would leave the face and the arms in two colors. The characters
// workstream owns that file and turns this on when the head follows.
export const BODY_SKIN_READY = false;

export const SKINS = [
  { id: 'tone1', name: 'Tone 1', rgb: 0xf1c9a5 },
  { id: 'tone2', name: 'Tone 2', rgb: 0xe3b08a },
  { id: 'tone3', name: 'Tone 3', rgb: 0xd9a87e },
  { id: 'tone4', name: 'Tone 4', rgb: 0xc68e62 }, // the body the game starts with
  { id: 'tone5', name: 'Tone 5', rgb: 0xad744c },
  { id: 'tone6', name: 'Tone 6', rgb: 0x8d5a3b },
  { id: 'tone7', name: 'Tone 7', rgb: 0x6a402a },
  { id: 'tone8', name: 'Tone 8', rgb: 0x4a2c1d },
];
export const HAIR_STYLES = [
  { id: 'quiff', name: 'Quiff' }, // the haircut the game starts with
  { id: 'short', name: 'Short' },
  { id: 'buzz', name: 'Buzz cut' },
  { id: 'curly', name: 'Curls' },
  { id: 'afro', name: 'Afro' },
  { id: 'long', name: 'Long' },
  { id: 'pony', name: 'Ponytail' },
  { id: 'bun', name: 'Bun' },
  { id: 'bald', name: 'Shaved' },
];
// `paid`: a dyed color, owned as the wallet key hair-<id> (core/wallet.js PRICES).
export const HAIR_COLORS = [
  { id: 'espresso', name: 'Espresso', rgb: 0x2a1c14 }, // the hair the game starts with
  { id: 'black', name: 'Black', rgb: 0x0f0c0a },
  { id: 'brown', name: 'Brown', rgb: 0x4a3020 },
  { id: 'chestnut', name: 'Chestnut', rgb: 0x8a5a32 },
  { id: 'auburn', name: 'Auburn', rgb: 0xa8482a },
  { id: 'blonde', name: 'Blonde', rgb: 0xd8b56a },
  { id: 'silver', name: 'Silver', rgb: 0xb4b2ae },
  { id: 'teal', name: 'Lagoon teal', rgb: 0x19c3c0, paid: true },
  { id: 'coral', name: 'Coral', rgb: 0xff5e5b, paid: true },
  { id: 'sunset', name: 'Sunset orange', rgb: 0xff8a2b, paid: true },
  { id: 'violet', name: 'Violet', rgb: 0x8a5fd0, paid: true },
  { id: 'platinum', name: 'Platinum', rgb: 0xe9e4d6, paid: true },
];
// `build` 0 slim .. 1 broad and `girth` as render/personmesh.js reads them.
export const BUILDS = [
  { id: 'slim', name: 'Slim', build: 0.3, girth: 0.95 },
  { id: 'regular', name: 'Regular', build: 0.6, girth: 1 }, // the body the game starts with
  { id: 'athletic', name: 'Athletic', build: 0.9, girth: 1.05 },
];
export const BODY_DEFAULT = { skin: 'tone4', hair: 'espresso', style: 'quiff', build: 'regular' };
export const BODY_FIELDS = ['skin', 'hair', 'style', 'build'];
const LISTS = { skin: SKINS, hair: HAIR_COLORS, style: HAIR_STYLES, build: BUILDS };
const BY_ID = {};
for (const f of BODY_FIELDS) BY_ID[f] = Object.fromEntries(LISTS[f].map((o) => [o.id, o]));
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/** The options of a body field ('skin', 'hair', 'style', 'build'), or []. */
export const bodyOptions = (field) => (own(LISTS, field) ? LISTS[field] : []);
/** One option, or null. */
export const bodyOption = (field, id) => (own(BY_ID, field) && typeof id === 'string' && own(BY_ID[field], id) ? BY_ID[field][id] : null);
export const hairKey = (id) => 'hair-' + id;
/** The dyed hair colors' wallet keys. */
export const PAID_HAIR_KEYS = HAIR_COLORS.filter((c) => c.paid).map((c) => hairKey(c.id));
/** The wallet key a body option needs owned, or '' when it is free. */
export function bodyKeyOf(field, id) {
  const o = bodyOption(field, id);
  return o && o.paid ? hairKey(id) : '';
}

export function defaultBody() {
  return { skin: BODY_DEFAULT.skin, hair: BODY_DEFAULT.hair, style: BODY_DEFAULT.style, build: BODY_DEFAULT.build };
}

/**
 * Only known option ids; a dyed color is kept only while `owned` (the
 * wallet's owned keys) holds it. Hostile input reads as the starting body.
 */
export function sanitizeBody(raw, owned = null) {
  const b = defaultBody();
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return b;
  for (const f of BODY_FIELDS) {
    const o = bodyOption(f, raw[f]);
    if (!o) continue;
    if (o.paid && !(Array.isArray(owned) && owned.includes(hairKey(o.id)))) continue;
    b[f] = o.id;
  }
  return b;
}

/**
 * The look fields a body gives (the person palette under the clothes).
 * `hero` keeps the player's own head and hands. A missing or broken body
 * reads as the starting one, which is exactly the look before 0.58.73.
 */
export function bodyLook(body = null, out = {}) {
  const pick = (f) => bodyOption(f, body && body[f]) || BY_ID[f][BODY_DEFAULT[f]];
  const build = pick('build');
  out.skin = (BODY_SKIN_READY ? pick('skin') : BY_ID.skin[BODY_DEFAULT.skin]).rgb;
  out.hair = pick('hair').rgb;
  out.hero = true;
  out.hairStyle = pick('style').id;
  out.build = build.build;
  out.girth = build.girth;
  return out;
}

// Hair the sunglasses cannot rest on (the street clothes wear them pushed up).
const NO_SHADES = ['bald', 'afro', 'buzz'];
/** An outfit's look over a body: the clothes win (a cap covers the haircut). Returns a new palette. */
export function dressedLook(body, clothes) {
  const look = bodyLook(body);
  Object.assign(look, clothes);
  if (look.shades != null && NO_SHADES.includes(look.hairStyle)) look.shades = null;
  return look;
}
