// Generated pedestrian looks for a beach city (pure: no three.js, no DOM).
// A fixed seed builds the same set every run, so the body geometry of each
// look is shared and cached like the hand-made palettes. Each look carries
// a `zone`: 'beach' (swimwear, sundresses, sandals), 'city' (business
// wear, students, shoppers), 'park' (joggers) or 'any'; the peds system
// dresses a new walker from the zone of the place it appears in.
import { createRng } from '../core/rng.js';

// Skin tones, very fair to very deep.
export const SKIN_TONES = [
  0xf7dcc8, 0xf1c9a5, 0xeabd98, 0xe3b08a, 0xd9a87e, 0xcf9a6e, 0xc68e62, 0xb98256,
  0xad744c, 0x9a6442, 0x8d5a3b, 0x7a4b30, 0x6a402a, 0x5a3624, 0x4a2c1d, 0x3a2318,
];
const HAIR_DARK = [0x0f0c0a, 0x1b130d, 0x2a1c12, 0x3b2516, 0x4a3020];
const HAIR_LIGHT = [0x6b4428, 0x8a5a32, 0xa8482a, 0xb5752e, 0xd8b56a, 0xe6d3a3];
const HAIR_GREY = [0x8a8a8a, 0xb4b2ae, 0xd8d6d0];
const HAIR_DYED = [0x19c3c0, 0xff6f91, 0x8a5fd0];
// Brand and Miami pastel clothing colors.
const BRIGHT = [0x19c3c0, 0xff5e5b, 0xff8a2b, 0xffd23f, 0xff7aa2, 0x7ad3f0, 0xa8e6cf, 0xc3a6e0, 0xb8e05a, 0xf4f2ec];
const PASTEL = [0xfff6e8, 0xbfe3dc, 0xf6c9c0, 0xf9e2a8, 0xcfeef5, 0xf4d3e2, 0xe9e2d0, 0xd9efc2];
const DEEP = [0x2b1550, 0x1f2a44, 0x1b1b20, 0x3a5a8a, 0x4a5640, 0x5a2e3a, 0x2f4f5f];
const NEUTRAL_LEGS = [0x2b2f3a, 0x1f2026, 0x3a5a8a, 0x2c4a70, 0xc9b48a, 0xe6dfd0, 0x6a6f78, 0x8a7a5c, 0xf2f0e6];
const SHORTS = [0x2a7fb0, 0xf3ead8, 0xc9b48a, 0x3a5a8a, 0x2f6f4f, 0xff8a2b, 0x19c3c0, 0x1d2530, 0xff5e5b];
const SUITS = [0x1f2a44, 0x2b2f3a, 0x4a4f58, 0xd9d2c0, 0x8a7a5c, 0x2b1550];
const STRAW = [0xe8d6a0, 0xf2e6c4, 0xd8c08a, 0xfff6e8];
const SHADES = [0x15161a, 0x1c2a3a, 0x3a2418, 0x0d3a3a];

function figure(r, fem, old) {
  const build = fem ? r.range(0.05, 0.34) : r.range(0.42, 0.95);
  const belly = old ? r.range(0.2, 1) : r.chance(0.25) ? r.range(0.3, 0.9) : 0;
  const height = fem ? r.range(0.9, 1.0) : r.range(0.95, 1.1) - (old ? 0.03 : 0);
  const girth = Math.min(1.18, (fem ? r.range(0.92, 1.02) : r.range(0.96, 1.08)) + belly * 0.1);
  return { build: +build.toFixed(2), belly: +belly.toFixed(2), height: +height.toFixed(3), girth: +girth.toFixed(3) };
}

function hairColor(r, old) {
  if (old) return r.pick(HAIR_GREY);
  const t = r.next();
  return t < 0.5 ? r.pick(HAIR_DARK) : t < 0.9 ? r.pick(HAIR_LIGHT) : r.pick(HAIR_DYED);
}

function headFor(r, fem, old, kind) {
  if (fem) {
    if (kind === 'jog') return r.pick(['pony', 'pony', 'cap', 'bun']);
    if (kind === 'sun') return r.pick(['sunhat', 'long', 'pony', 'curly', 'afro', 'bun']);
    return r.pick(old ? ['bun', 'short', 'curly', 'sunhat'] : ['long', 'long', 'bun', 'pony', 'curly', 'afro', 'short']);
  }
  if (old) return r.pick(['bald', 'short', 'cap', 'sunhat', 'buzz']);
  if (kind === 'jog') return r.pick(['cap', 'buzz', 'short', 'curly']);
  if (kind === 'biz') return r.pick(['short', 'buzz', 'bald', 'curly']);
  return r.pick(['short', 'buzz', 'curly', 'cap', 'bald', 'afro', 'short']);
}

// One look of archetype `kind`.
function makeLook(r, kind) {
  const fem = kind === 'bikini' || kind === 'sundress' ? true : kind === 'trunks' || kind === 'biz' ? false : r.chance(0.5);
  const old = kind === 'senior' || (kind === 'tourist' && r.chance(0.4));
  const L = { skin: r.pick(SKIN_TONES), hair: hairColor(r, old), ...figure(r, fem, old), zone: 'any' };
  L.hairStyle = headFor(r, fem, old, kind === 'jog' ? 'jog' : kind === 'biz' ? 'biz' : kind === 'bikini' || kind === 'sundress' || kind === 'beach' ? 'sun' : '');
  if (L.hairStyle === 'cap') L.hat = r.pick([...BRIGHT, ...DEEP]);
  if (L.hairStyle === 'sunhat') {
    L.hat = r.pick(STRAW);
    L.accent = r.pick(BRIGHT);
    L.hairLong = fem;
  }
  // (Mostly clean shaven or stubble: a beach city's young crowd.)
  if (!fem && !old && r.chance(0.16)) L.beard = r.chance(0.25) ? 'full' : 'stubble';
  if (!fem && old && r.chance(0.25)) L.beard = r.chance(0.5) ? 'full' : 'stubble';
  switch (kind) {
    case 'trunks':
      Object.assign(L, { outfit: 'swim', legs: 'trunks', trousers: r.pick(SHORTS), shirt: 0xffffff, shoeStyle: 'sandal', shoes: r.pick(BRIGHT), zone: 'beach' });
      if (r.chance(0.5)) L.glasses = r.pick(SHADES);
      break;
    case 'bikini': {
      const c = r.pick(BRIGHT.slice(0, 9));
      Object.assign(L, { outfit: 'bikini', legs: 'trunks', shirt: c, trousers: r.chance(0.7) ? c : r.pick(BRIGHT.slice(0, 9)), shoeStyle: 'sandal', shoes: r.pick(BRIGHT), zone: 'beach' });
      L.build = Math.min(L.build, 0.3);
      if (r.chance(0.6)) L.glasses = r.pick(SHADES);
      if (r.chance(0.35)) { L.bag = 'hand'; L.bagCol = r.pick(BRIGHT); L.accent2 = 0xfff6e8; }
      break;
    }
    case 'sundress':
      Object.assign(L, { outfit: 'sundress', legs: 'bare', shirt: r.pick([...BRIGHT, ...PASTEL]), trousers: 0xf2f0e6, shoeStyle: 'sandal', shoes: r.pick([0xc9a27a, 0xf4f2ec, 0x8a5a32]), zone: 'beach' });
      L.build = Math.min(L.build, 0.3);
      if (r.chance(0.5)) Object.assign(L, { hairStyle: 'sunhat', hat: r.pick(STRAW), accent2: null, hairLong: true });
      if (r.chance(0.65)) { L.pattern = 'floral'; L.accent = r.pick(BRIGHT); L.accent2 = r.pick(PASTEL); }
      if (r.chance(0.45)) L.glasses = r.pick(SHADES);
      if (r.chance(0.3)) { L.bag = 'hand'; L.bagCol = r.pick(STRAW); L.accent2 = L.accent2 ?? r.pick(BRIGHT); }
      break;
    case 'beach':
      // Tank or tee over board shorts, sandals.
      Object.assign(L, { outfit: r.chance(0.55) ? 'tank' : 'tee', legs: 'shorts', shirt: r.pick([...BRIGHT, ...PASTEL]), trousers: r.pick(SHORTS), shoeStyle: 'sandal', shoes: r.pick(BRIGHT), zone: 'beach' });
      if (r.chance(0.3)) { L.pattern = 'stripes'; L.accent = r.pick([0xf4f2ec, ...DEEP]); }
      if (r.chance(0.5)) L.glasses = r.pick(SHADES);
      break;
    case 'tourist':
      // A loud floral shirt, shorts, maybe a backpack.
      Object.assign(L, { outfit: 'tee', legs: 'shorts', shirt: r.pick([0x19c3c0, 0xff5e5b, 0x2b1550, 0x1f2a44, 0xffd23f, 0xff8a2b]), trousers: r.pick([0xc9b48a, 0xe6dfd0, 0x3a5a8a, 0x8a7a5c]), pattern: 'floral', accent: r.pick(BRIGHT), accent2: r.pick(PASTEL), zone: 'any' });
      if (r.chance(0.5)) L.shoeStyle = 'sandal', L.shoes = 0x6b4428;
      else L.shoes = 0xe8e4da;
      if (r.chance(0.4)) { L.bag = 'back'; L.bagCol = r.pick(DEEP); }
      if (r.chance(0.5)) L.glasses = r.pick(SHADES);
      break;
    case 'jog':
      Object.assign(L, { outfit: r.chance(0.6) ? 'tank' : 'tee', legs: 'shorts', shirt: r.pick(BRIGHT), trousers: r.pick([0x1b1b20, 0x1f2a44, 0x2b1550, 0x6a6f78]), shoes: r.pick([0xf4f2ec, 0xff5e5b, 0x19c3c0, 0x1b1b20]), zone: 'park' });
      if (r.chance(0.35)) L.glasses = r.pick(SHADES);
      break;
    case 'biz':
      Object.assign(L, { outfit: 'jacket', shirt: r.pick(SUITS), inner: r.pick([0xf4f4f0, 0xcfe3f2, 0xf2e6e8]), shoes: 0x1c1a18, zone: 'city' });
      L.trousers = r.chance(0.7) ? L.shirt : r.pick(NEUTRAL_LEGS);
      if (r.chance(0.6)) L.tie = r.pick([0xff5e5b, 0x2b1550, 0x19c3c0, 0x8a1f2a, 0xffd23f]);
      else if (r.chance(0.5)) { L.bag = 'hand'; L.bagCol = r.pick([0x3a2418, 0x1b1b20]); L.accent2 = 0x3a2418; }
      break;
    case 'office':
      Object.assign(L, { outfit: r.chance(0.5) ? 'dress' : 'long', shirt: r.pick([0xf4f4f0, 0xcfe3f2, 0xf4d3e2, 0xbfe3dc, 0xf9e2a8]), trousers: r.pick(NEUTRAL_LEGS), shoes: r.pick([0x1c1a18, 0x5a3a22]), zone: 'city' });
      if (!fem && r.chance(0.35)) L.tie = r.pick([0x2b1550, 0x8a1f2a, 0x1f2a44]);
      if (fem && r.chance(0.5)) { L.bag = 'hand'; L.bagCol = r.pick([0xff5e5b, 0x2b1550, 0xc9a27a, 0x1b1b20]); L.accent2 = L.bagCol; }
      break;
    case 'student':
      Object.assign(L, { outfit: r.pick(['tee', 'hoodie', 'tee']), legs: r.chance(0.4) ? 'shorts' : 'long', shirt: r.pick([...BRIGHT, ...DEEP]), trousers: r.pick(NEUTRAL_LEGS), shoes: r.pick([0xf4f2ec, 0x1b1b20, 0xff5e5b]), bag: 'back', bagCol: r.pick([...BRIGHT, ...DEEP]), zone: 'city' });
      if (L.outfit === 'tee' && r.chance(0.3)) { L.pattern = 'stripes'; L.accent = r.pick(PASTEL); }
      break;
    case 'senior':
      Object.assign(L, { outfit: r.pick(['tee', 'tee', 'dress']), legs: r.chance(0.6) ? 'shorts' : 'long', shirt: r.pick([...PASTEL, 0x7ad3f0, 0xa8e6cf]), trousers: r.pick([0xe6dfd0, 0xc9b48a, 0x6a6f78, 0xf2f0e6]), shoes: r.pick([0xf4f2ec, 0x5a3a22]), zone: 'any' });
      if (L.outfit === 'tee' && r.chance(0.5)) { L.pattern = 'floral'; L.accent = r.pick(BRIGHT); L.accent2 = 0xfff6e8; }
      if (r.chance(0.4)) L.glasses = r.pick(SHADES);
      break;
    default:
      // Casual street wear.
      // (Beach city: tees and tanks, mostly shorts, bright colors.)
      Object.assign(L, { outfit: r.pick(['tee', 'tee', 'tee', 'tank', 'tank', 'hoodie']), legs: r.chance(0.65) ? 'shorts' : 'long', shirt: r.pick([...BRIGHT, ...BRIGHT, ...PASTEL, ...DEEP.slice(0, 3)]), trousers: r.pick(NEUTRAL_LEGS), shoes: r.pick([0xf4f2ec, 0x1b1b20, 0x5a3a22, 0xff5e5b]), zone: 'any' });
      if (r.chance(0.25) && L.outfit !== 'hoodie') { L.pattern = r.chance(0.5) ? 'stripes' : 'floral'; L.accent = r.pick(BRIGHT); L.accent2 = r.pick(PASTEL); }
      if (r.chance(0.3)) L.glasses = r.pick(SHADES);
      if (r.chance(0.2)) { L.bag = 'hand'; L.bagCol = r.pick([...BRIGHT, 0x3a2418]); L.accent2 = L.accent2 ?? 0xfff6e8; }
  }
  return L;
}

// The mix: how many looks of each archetype the generated set holds.
const MIX = [
  // (South Beach first: beach and street wear lead, business wear is the exception.)
  ['trunks', 3], ['bikini', 3], ['sundress', 3], ['beach', 4],
  ['tourist', 2], ['jog', 4], ['biz', 2], ['office', 2], ['student', 3], ['senior', 2], ['casual', 6],
];

export function generateLooks(seed = 0x5eaf00d) {
  const r = createRng(seed);
  const out = [];
  for (const [kind, n] of MIX) {
    for (let i = 0; i < n; i++) {
      const L = makeLook(r, kind);
      // Skin tones walk the whole range in steps of 7 (of 16), so the looks
      // of one kind never bunch up in one part of it.
      L.skin = SKIN_TONES[(out.length * 7 + 3) % SKIN_TONES.length];
      out.push(L);
    }
  }
  return out;
}

// How likely each zone's looks are for a new walker in a place (the rest
// come from the whole set): beach lots, beach streets, city centers, parks.
export const ZONE_SHARE = {
  beachLot: ['beach', 0.75],
  beach: ['beach', 0.3],
  downtown: ['city', 0.45],
  midtown: ['city', 0.35],
  park: ['park', 0.35],
};
