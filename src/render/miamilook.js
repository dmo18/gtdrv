// How a building on the real Miami map should look, worked out from its
// neighborhood (city.placeOf), its height and a seeded hash of the
// building: a facade style, a wall color from a Miami palette (pastel
// stucco, white, sand, coral, teal glass, gray concrete), a trim color
// and the extra structure buildings.js adds (fins, balconies, deco
// eyebrows, tile copings). Pure: no three.js, runs in node tests. The
// city data is never changed; the result is cached per building.
//
// The procedural island (city.map unset) keeps its own look: lookOf
// returns null there.

import { landmarkLook } from '../world/sblandmarks.js';
import { facadeOf, WIN_GLASS } from '../world/facades.js';
import {
  archOf, tagWall, tagRoof, yearOf, useOf, roofOf, ARCH_DECO, ARCH_MIMO, ARCH_MED, ARCH_MODERN,
  USE_HOUSE, USE_OFFICE, USE_CIVIC, USE_HOTEL, USE_CONDO, USE_PARKING, USE_SERVICE,
} from '../world/buildlook.js';

// Neighborhoods by character.
const TOWERS = new Set(['Downtown Miami', 'Brickell', 'Brickell Key', 'Park West', 'Edgewater', 'Margaret Pace Park', 'Bayfront Park', 'Museum Park', 'Midtown', 'Miami']);
const DECO = new Set(['Miami Beach', 'Venetian Islands', 'Hibiscus Island', 'Palm Island', 'Fisher Island']);
const LOWRISE = new Set(['Little Havana', 'Shenandoah', 'Bay Heights', 'The Roads', 'Brickell Hammock', 'Overtown', 'Civic Center', 'Allapattah', 'Wynwood', 'Design District', 'Virginia Key', 'Watson Island']);
const PORT = new Set(['Dodge Island']);

// Palettes (sRGB hex).
const GLASS = [0x5f9fb4, 0x6fb4be, 0x7fa8c4, 0x4f8aa6, 0x86bccb, 0x9cb4c6, 0x5c8fa0, 0x7ab0b0];
// Downtown curtain walls: the same teals and blues with deep blue, blue
// gray and silver green, so a row of towers is never one glass.
// (Real downtown and Brickell curtain walls read blue gray, sea green
// and silver more than saturated blue. The glass is a mirror tinted by
// this color and the sky it reflects is blue, so the tints are green,
// gray and silver with little blue of their own.)
const GLASS_DT = [0x9fb4a8, 0x8fb0a0, 0xc4c6c0, 0xb4bab6, 0x8fa0a8, 0x7f9a94, 0x9cb8b0, 0xa8aca4, 0x7fae9f, 0x94a8ac, 0x86a4b0, 0xb0bcb8];
// Residential glass: lighter, greener teal and sea blue.
const GLASS_RESI = [0x7cc4c8, 0x8ccfd0, 0x6fb7c6, 0x9cc8d4, 0x7fbcb6];
const CONDO = [0xf4f2ec, 0xeeeae0, 0xf2ede2, 0xe8e6e0, 0xe6dccb, 0xf0f0ee];
const CONCRETE = [0xd4d0c8, 0xc8c6c0, 0xbfc2c4, 0xdcd6cc, 0xb8b6b0];
const STUCCO = [0xead8b4, 0xf0b098, 0xe9b9a2, 0xf2dea4, 0xbcdcc6, 0xbfd6e6, 0xf3ede0, 0xf6cfb0, 0xe4c49a, 0xd8e4c4, 0xf2c6c6];
const WARM_BRICK = [0xb4705a, 0xa86450, 0xbc8268];
// Miami Beach deco: pastel versions of the brand colors (turquoise, coral,
// sunset orange, yellow, deep purple as lavender, sand), each with its hue
// (0 turquoise, 1 coral, 2 orange, 3 yellow, 4 purple, 5 sand) so the
// accent is never the wall's own hue.
// (White and cream bodies too: about a quarter of the real district's
// hotels are white with pastel trim and accents.)
const DECO_BODY = [0xa3e7e6, 0xffbfbd, 0xffd0aa, 0xffedb2, 0xd6c6ef, 0xfff6e8, 0xbfeedd, 0xf9c9d4, 0xc6f0ee, 0xffdcc2, 0xe2d6f4, 0xfff0c8, 0xfbf9f2, 0xf6f0e2, 0xfdfbf6];
const DECO_HUE = [0, 1, 2, 3, 4, 5, 0, 1, 0, 2, 4, 3, 5, 5, 5];
// Accents (speed lines, fin edges, stripes) and pastel trims by hue.
const DECO_ACCENT = [0x2fc4c1, 0xff6f6c, 0xff9a45, 0xf6c83a, 0x7a5aa8, 0x19a8a5];
const DECO_TRIM = [0x8fdcda, 0xffa9a6, 0xffc08e, 0xffe08a, 0xc4b0e6, 0xfff6e8];
// Miami Modern: white, cream and the palest aqua, pink and sea green.
const MIMO = [0xfbfaf6, 0xf6f3ea, 0xf3efe4, 0xe6f3f1, 0xf7e8e6, 0xe9f1ea, 0xeef2f4];
const SHED = [0xd8d8d2, 0xc4ccd0, 0xb8c4c8, 0xd6cfc0, 0x9eb0b8];
// By the real building's use and era (county property records, tag r,
// docs/REAL_BUILDINGS.md). Homes: Mediterranean Revival and Deco
// era houses in warm stucco under clay tile; postwar ranch houses pale
// under a low gray or white tile roof; modern houses white and flat.
const HOME_OLD = [0xf2dea4, 0xf6cfb0, 0xf3ede0, 0xead8b4, 0xf0c8a8, 0xf7efe0, 0xe9c9a0];
const HOME_MID = [0xf7f4ec, 0xf2f0e6, 0xfbe9d0, 0xdfeaf0, 0xf4d3e2, 0xe6f3e6, 0xfdf3c8];
const HOME_NEW = [0xfbfaf6, 0xf6f6f2, 0xf2f0ea, 0xe9e7e0, 0xdcdad4];
const ROOF_CLAY = [0xb4583c, 0xa8603e, 0xc07050, 0x9a5a48];
const ROOF_RANCH = [0xe6e4de, 0xd8d6d0, 0xbfc2c4, 0xc8b8a8];
// Civic buildings (city halls, schools, churches) and modern shops.
const CIVIC = [0xf3ede0, 0xe9e2d0, 0xe6dcc6, 0xdcd6cc, 0xf7f4ec];
const MODERN_LOW = [0xf7f4ec, 0xf2f0e6, 0xe9e7e0, 0xdfe6ea, 0xe9e2d0, 0xfbf8f0];

export function hash32(n) {
  let h = n | 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return (h ^ (h >>> 16)) >>> 0;
}
// 0..1 from a building seed and a salt.
export function unit(seed, salt) {
  return hash32(seed * 31 + salt * 1013904223) / 4294967296;
}
const pick = (arr, u) => arr[Math.min(arr.length - 1, (u * arr.length) | 0)];

function mix(a, b, t) {
  const r = ((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * t;
  const g = ((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t;
  const bl = (a & 255) + ((b & 255) - (a & 255)) * t;
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl);
}
// A small per-building shift in brightness and warmth, so a row of the
// same palette entry is never uniform.
function vary(hex, u) {
  const f = 0.94 + u * 0.1;
  const w = (u - 0.5) * 10;
  const r = Math.max(0, Math.min(255, ((hex >> 16) & 255) * f + w)) | 0;
  const g = Math.max(0, Math.min(255, ((hex >> 8) & 255) * f)) | 0;
  const b = Math.max(0, Math.min(255, (hex & 255) * f - w)) | 0;
  return (r << 16) | (g << 8) | b;
}

const cache = new WeakMap();

// Footprints of the real map: a tower's outline comes cut into several
// boxes sharing b.fp. Per city, once: fp -> { n boxes, main (the box
// with the largest area), seed }. A box with no footprint is its own.
const FOOT = new WeakMap();
function footOf(city, b) {
  if (!(b.fp >= 0) || !city.buildings) return { n: 1, main: b, seed: b.vseed | 0 };
  let M = FOOT.get(city);
  if (!M) {
    M = new Map();
    for (const q of city.buildings) {
      if (!(q.fp >= 0)) continue;
      const a = (q.x1 - q.x0) * (q.z1 - q.z0);
      const F = M.get(q.fp);
      // A footprint drawn as its building:parts: the crown goes on its tallest part.
      if (!F) M.set(q.fp, { n: 1, main: q, area: a, h: q.h, seed: hash32(q.fp + 0x5eed) });
      else {
        F.n++;
        if (q.part ? q.h > F.h || (q.h === F.h && a > F.area) : a > F.area) { F.main = q; F.area = a; F.h = q.h; }
      }
    }
    FOOT.set(city, M);
  }
  return M.get(b.fp) || { n: 1, main: b, seed: b.vseed | 0 };
}

// Brand colors for crown lights (index into the details atlas cells
// lit0..lit4: turquoise, coral, sunset orange, yellow, deep purple).
export const CROWN_LIT = [0x19c3c0, 0xff5e5b, 0xff8a2b, 0xffd23f, 0x8a4fe0];

// The skyline shape of a downtown tower box (L.tower):
// corner 0 square, 1 chamfered, 2 rounded (a lone box of glass);
// crown 0 roof plant and antennas, 1 glass lantern, 2 stepped glass
// crown, 3 glass crown screen, 4 spire; podium 0 none, else the
// podium height in floors (a lone, wide box: the tower steps in above);
// setback: 1 when the upper floors step back; lit: crown light color
// (CROWN_LIT index, -1 none).
function towerShape(L, b, F, fu) {
  const minDim = Math.min(b.x1 - b.x0, b.z1 - b.z0);
  const glass = L.style === 'glass';
  L.corner = L.solo && glass && L.balconies !== 3 && minDim >= 16 ? (fu(20) < 0.3 ? 1 : fu(20) < 0.55 ? 2 : 0) : 0;
  L.podium = L.solo && minDim >= 24 && b.h >= 55 && fu(23) < 0.6 ? 3 + ((fu(24) * 4) | 0) : 0;
  L.setback = L.solo && b.h > 70 && minDim > 20 && !L.corner && fu(25) < 0.55 ? 1 : 0;
  // The crown is the footprint's: a screen (3) or plain roof (0) on every
  // box of it, a lantern, stepped crown or spire on its main box only.
  const k = b.h < 50 ? 0 : glass || L.style === 'office' ? pick([0, 1, 2, 3, 4, 3, 1, 3], fu(21)) : pick([0, 3, 1, 3], fu(21));
  L.crown = k === 3 || k === 0 || L.main || L.solo ? k : 0;
  if (L.corner && L.crown !== 0) L.crown = 3;
  // Crown screen height in floors, the same on every box.
  L.crownH = 1.6 + fu(27) * 0.8;
  L.lit = b.h >= 60 && fu(22) < 0.75 ? Math.min(4, (fu(26) * 5) | 0) : -1;
}

// {style, wall, tint, trim, fins, balconies, deco, tile, roof} or null.
export function lookOf(city, b) {
  if (!city || city.map !== 'miami') return null;
  let L = cache.get(b);
  if (L) return L;
  L = computeLook(city, b);
  measured(L, b);
  // A well known building: the real one's colors and facade type over
  // the seeded look (world/sblandmarks.js).
  const lm = b.fp >= 0 ? landmarkLook(b.fp) : null;
  if (lm) {
    if (lm.style) L.style = lm.style;
    if (lm.wall !== undefined) { L.wall = lm.wall; L.tint = lm.wall; }
    if (lm.trim !== undefined) L.trim = lm.trim;
    if (lm.roof !== undefined) L.roof = lm.roof;
    if (lm.tile !== undefined) L.tile = lm.tile;
    if (lm.fins !== undefined) L.fins = lm.fins;
    if (lm.balconies !== undefined) L.balconies = lm.balconies;
    L.landmark = true;
  }
  cache.set(b, L);
  return L;
}

// What the photos show of the real walls over the seeded look: the paint,
// balconies or none, a glass front (world/facades.js).
function measured(L, b) {
  const f = facadeOf(b.fp);
  if (!f) return;
  if (f.win === WIN_GLASS && L.style === 'stucco' && !L.deco && !L.mimo) { L.style = 'glass'; L.wall = L.tint = 0x8fb0bd; }
  if (f.wall >= 0 && L.style !== 'glass') { L.wall = L.tint = f.wall; }
  if (L.style === 'stucco' && !L.deco) {
    if (f.balconies === 2) L.balconies = Math.max(2, L.balconies);
    else if (f.balconies === 1) L.balconies = 0;
  }
}

function computeLook(city, b) {
  const s = b.vseed | 0;
  const u = (k) => unit(s, k);
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const place = (city.placeOf && city.placeOf(cx, cz)) || '';
  const L = { style: b.style, wall: b.color, tint: b.tint, trim: 0xf2f0ea, fins: 0, balconies: 0, deco: false, tile: false, roof: 0xd6d4ce, place };
  const st = b.style;
  if (st === 'container' || st === 'hangar' || b.depot) return L;
  if (st === 'house') {
    L.wall = vary(pick(STUCCO, u(1)), u(2));
    L.tint = L.wall;
    L.roof = pick([0xb4583c, 0xa8603e, 0xc07050, 0x9a5a48, 0x8a8e94], u(3));
    return applyTags(L, b);
  }
  if (st === 'shed') {
    L.wall = vary(pick(SHED, u(1)), u(2));
    L.tint = L.wall;
    return applyTags(L, b);
  }
  const tall = b.h >= 30;
  // Art Deco and MiMo only where the map's tags or the heritage areas say
  // so (world/buildlook.js archOf); elsewhere on Miami Beach a low
  // building gets the plain low-rise look below.
  const arch = archOf(b);
  const use = useOf(b.tags), year = yearOf(b.tags);
  if (use === USE_HOUSE && b.h <= 14 && DECO.has(place)) {
    // A real house (county record): by its era, never a hotel kit.
    const old = year > 0 && year <= 1945, mid = year > 1945 && year <= 1989;
    L.style = old ? 'havana' : 'stucco';
    L.tint = vary(pick(old ? HOME_OLD : mid ? HOME_MID : HOME_NEW, u(5)), u(6));
    L.trim = old ? 0xf8f6f0 : 0xffffff;
    // (Its real roof: pitched under tile when the county model says so, else flat.)
    L.tile = roofOf(b.tags) >= 2;
    L.wall = L.tint;
    L.roof = old ? pick(ROOF_CLAY, u(10)) : mid ? pick(ROOF_RANCH, u(10)) : 0xe8e6e0;
    L.home = true;
    return applyTags(L, b);
  }
  if (TOWERS.has(place) && tall) {
    // Downtown and Brickell towers: one look for every box of a
    // footprint (a tower cut into several boxes must not change style
    // from box to box), with its skyline shape (towerShape).
    const F = footOf(city, b);
    const fu = (k) => unit(F.seed, k);
    const r = fu(4);
    L.tower = true;
    L.solo = F.n === 1;
    L.main = F.main === b;
    if (r < 0.4) {
      // Curtain-wall office glass.
      L.style = 'glass';
      L.tint = vary(pick(GLASS_DT, fu(5)), fu(6));
      L.trim = pick([0xe8eaec, 0xb8c0c6, 0x8c969e], fu(7));
      L.fins = fu(8) < 0.6 ? (fu(9) < 0.5 ? 2 : 3) : 0;
    } else if (r < 0.64) {
      // Residential glass: wrap-round balconies, white slab edges, glass rails.
      L.style = 'glass';
      L.tint = vary(pick(GLASS_RESI, fu(5)), fu(6));
      L.trim = 0xf6f6f2;
      L.balconies = 3;
    } else if (r < 0.88) {
      // A white condo tower with a balcony on every floor.
      L.style = 'stucco';
      L.tint = vary(pick(CONDO, fu(5)), fu(6));
      L.trim = 0xffffff;
      L.balconies = 2;
    } else {
      L.style = 'office';
      L.tint = vary(pick(CONCRETE, fu(5)), fu(6));
      L.trim = 0xe6e4de;
      L.fins = 2;
    }
    towerShape(L, b, F, fu);
    // A low step of a tower drawn as its parts (under half its top): a
    // podium of light concrete and ribbon windows, no balconies or fins.
    if (b.part && b.h < F.h * 0.5) {
      L.style = 'office';
      L.tint = vary(pick(CONCRETE, fu(11)), fu(12));
      L.balconies = 0;
      L.fins = 0;
      L.crown = 0;
      L.lit = -1;
    }
    L.wall = L.tint;
    L.roof = pick([0xd8d6d0, 0xc8c6c0, 0xb8b4ac, 0xe0ded8], fu(10));
    return applyTags(L, b);
  } else if (arch === ARCH_MIMO && b.h >= 9) {
    // Miami Modern (Collins Avenue round 41st Street): white and pale
    // pastel slabs, a balcony or eyebrow on every floor, slim fins.
    L.style = 'stucco';
    L.tint = vary(pick(MIMO, u(5)), u(6));
    L.trim = 0xffffff;
    L.balconies = b.h >= 20 ? 2 : 1;
    L.fins = b.h >= 30 ? 2 : 0;
    L.mimo = true;
  } else if (arch === ARCH_DECO && b.h < 30) {
    L.style = 'stucco';
    const k = Math.min(DECO_BODY.length - 1, (u(5) * DECO_BODY.length) | 0), hue = DECO_HUE[k];
    L.tint = vary(DECO_BODY[k], u(6));
    // Two accent hues, neither the wall's; the trim white or a third pastel.
    const a1 = (hue + 1 + ((u(11) * 4) | 0)) % 5, a2 = (a1 + 1 + ((u(12) * 3) | 0)) % 5;
    L.accent = DECO_ACCENT[a1 === hue ? (a1 + 1) % 5 : a1];
    L.accent2 = DECO_ACCENT[a2 === hue ? (a2 + 2) % 5 : a2];
    // White trim on most (the district's pastel walls with white bands).
    L.trim = u(7) < 0.85 || hue === 5 ? 0xfbfaf6 : DECO_TRIM[a2 === hue ? 5 : a2];
    L.deco = true;
  } else if ((DECO.has(place) && b.h >= 18) || (TOWERS.has(place) && b.h >= 18)) {
    // Collins Avenue and the Beach's condo towers: mostly white and cream
    // concrete with a balcony on every floor (glass rails), some in pale
    // blue-green glass. (In the Deco district and on the MiMo stretch: no
    // glass curtain walls.)
    // (By the real building: an office tower is glass or concrete with
    // no balconies; a hotel or condominium of this century is glass more
    // often than one of the last, and one built before 1990 never is.)
    const beach = DECO.has(place);
    const glassOdds = !beach ? 0.25 : use === USE_OFFICE ? 0.7 : year >= 2000 ? 0.45 : year > 0 && year < 1990 ? 0 : 0.2;
    L.style = u(4) >= glassOdds || arch === ARCH_DECO || arch === ARCH_MIMO ? 'stucco' : 'glass';
    if (beach && (use === USE_OFFICE || use === USE_CIVIC || use === USE_PARKING) && L.style === 'stucco') L.style = 'office';
    L.tint = L.style === 'glass' ? vary(pick(beach ? GLASS_RESI : GLASS, u(5)), u(6)) : vary(pick(CONDO, u(5)), u(6));
    L.trim = 0xffffff;
    L.balconies = L.style === 'stucco' ? (beach && b.h >= 30 ? 2 : 1) : L.style === 'office' ? 0 : beach ? 1 : 0;
    L.fins = (L.style === 'glass' && !beach) || (L.style !== 'stucco' && use === USE_OFFICE) ? 2 : 0;
    if (L.style === 'office') L.tint = vary(pick(use === USE_PARKING ? CONCRETE : CIVIC, u(5)), u(6));
  } else if (PORT.has(place)) {
    L.style = 'office';
    L.tint = vary(pick(CONCRETE, u(5)), u(6));
  } else if (place === 'Wynwood' && st === 'brick') {
    L.tint = vary(pick(WARM_BRICK, u(5)), u(6));
    L.trim = 0xe8e0d0;
  } else if (DECO.has(place) && (arch === ARCH_MODERN || use === USE_OFFICE || use === USE_CIVIC || use === USE_PARKING || use === USE_SERVICE) && arch !== ARCH_MED) {
    // Miami Beach low-rise by the real building's use and era: a modern
    // shop, office, garage or civic building is a plain flat-roofed box in
    // white, cream or concrete, never a clay tile cottage.
    const plain = use === USE_OFFICE || use === USE_CIVIC || use === USE_PARKING || use === USE_SERVICE;
    L.style = plain ? 'office' : 'stucco';
    L.tint = vary(pick(use === USE_PARKING || use === USE_SERVICE ? CONCRETE : plain ? CIVIC : MODERN_LOW, u(5)), u(6));
    L.trim = 0xf8f6f0;
    if (!plain && (use === USE_CONDO || use === USE_HOTEL) && b.h >= 9) L.balconies = 1;
  } else {
    // Low-rise stucco: Little Havana, Shenandoah and the like.
    const r = u(4);
    L.style = b.h <= 16 && (r < 0.62 || arch === ARCH_MED) ? 'havana' : r < 0.95 ? 'stucco' : 'office';
    L.tint = L.style === 'office' ? vary(pick(CONCRETE, u(5)), u(6)) : vary(pick(STUCCO, u(5)), u(6));
    L.trim = u(7) < 0.75 ? 0xf8f6f0 : mix(L.tint, 0xffffff, 0.55);
    L.tile = L.style === 'havana' && u(8) < 0.7;
    if (LOWRISE.has(place) && b.h > 20) L.balconies = 1;
    // Mediterranean Revival (tags, Espanola Way): terracotta tile.
    if (arch === ARCH_MED) L.tile = true;
  }
  L.wall = L.tint;
  L.roof = pick([0xd8d6d0, 0xc8c6c0, 0xb8b4ac, 0xe0ded8], u(10));
  return applyTags(L, b);
}

// The map's own look over the guess (OSM tags on the box, world/buildlook.js):
// wall color (building:colo(u)r, else the material's), roof color and
// roof shape. A box cut from a building:part is one piece of a real
// stepped shape: no invented podium or setback.
function applyTags(L, b) {
  const t = b.tags;
  if (b.part) { L.podium = 0; L.setback = 0; L.corner = 0; }
  if (!t) return L;
  // Built before 1950 (start_date) or historic: masonry, not a glass curtain wall.
  if ((t.hi || (t.y && t.y < 1950)) && L.style === 'glass') {
    L.style = 'office';
    L.tint = L.wall = 0xe6dcc6;
    L.trim = 0xf4eee0;
    L.fins = 0;
    L.balconies = 0;
  }
  // A building with a county record: clay tile where the county's 3D
  // model shows a pitched roof and nowhere else (a flat roof stays flat).
  if (t.r && !L.tower && !L.deco && !L.mimo && L.style !== 'glass' && b.h < 20) L.tile = roofOf(t) >= 2;
  const w = tagWall(t);
  if (w >= 0) { L.wall = w; L.tint = w; }
  const r = tagRoof(t);
  if (r >= 0) L.roof = r;
  if (t.s > 1) {
    L.roofShape = t.s;
    L.roofH = t.rh || 0;
    if (L.tower) { L.crown = 0; L.lit = -1; }
  }
  return L;
}
