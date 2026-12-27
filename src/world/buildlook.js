// Building looks from the real map's OSM tags (docs/MAP.md "Building
// looks"): the decoding of a box's `tags` (world/miami.js keeps the
// footprint's or its part's look on each box) into a facade style, wall
// and roof colors and a roof shape, and the heritage areas where the
// Art Deco and MiMo kits belong. Pure: no three.js, no DOM.
//
// Tags (all optional): c wall color and rc roof color (12-bit, 4 bits a
// channel), m material, s roof shape, rm roof material, rh roof height m,
// mh min_height m, lv levels, a architecture, hi historic, y year built,
// g the height is a guess. From the county property records
// (docs/REAL_BUILDINGS.md): r, one packed number for the real
// building's use (USE_*), floor count and year built (packRecord).

// A 12-bit color (r, g, b 4 bits each) as 24-bit hex.
export function colorHex(q) {
  const r = (q >> 8) & 15, g = (q >> 4) & 15, b = q & 15;
  return (r * 17 << 16) | (g * 17 << 8) | (b * 17);
}

// Material code -> the facade style buildings.js draws (1 stucco or
// plaster, 2 concrete, 3 glass, 4 brick, 5 stone, 6 metal, 7 wood).
export const MATERIAL_STYLE = [null, 'stucco', 'office', 'glass', 'brick', 'office', 'office', 'stucco'];
// A wall color for a material that has one of its own (0: keep the palette).
export const MATERIAL_COLOR = [0, 0, 0xc9c6bf, 0, 0xa8604a, 0xd9d0bb, 0xb9bec2, 0xa88a68];
// Roof shape codes (1 flat, 2 hipped, 3 gabled, 4 pyramidal, 5 dome, 6 skillion).
export const ROOF_FLAT = 1, ROOF_HIPPED = 2, ROOF_GABLED = 3, ROOF_PYRAMIDAL = 4, ROOF_DOME = 5, ROOF_SKILLION = 6;
// Roof material -> a roof color (1 tile, 2 metal, 3 concrete, 4 glass, 5 asphalt).
const ROOF_MATERIAL_COLOR = [0, 0xb8583a, 0x9aa2a8, 0xc8c6c0, 0x6f9fb0, 0x5a5c60];
// Architecture codes: 1 Art Deco, 2 Miami Modern (MiMo), 3 Mediterranean Revival, 4 modern.
import { facadeOf } from './facades.js';

export const ARCH_DECO = 1, ARCH_MIMO = 2, ARCH_MED = 3, ARCH_MODERN = 4;

// Use classes of the county property records (tag `r`), from the Florida
// land use code of the parcel a building stands on.
export const USE_HOTEL = 1, USE_CONDO = 2, USE_SHOP = 3, USE_OFFICE = 4, USE_MIXED = 5, USE_HOUSE = 6, USE_CIVIC = 7,
  USE_PARKING = 8, USE_FOOD = 9, USE_SERVICE = 10;
export const USE_NAMES = ['', 'hotel', 'condominium or apartments', 'shop', 'office', 'shops with homes above', 'house', 'civic', 'parking', 'restaurant or night life', 'service or industry'];
/**
 * The use class of a county land use code (four digits: the Florida
 * Department of Revenue's two digit code, then the county's own two), or
 * 0 for none (vacant land, a reference folio, a code not listed).
 */
export function useOfCode(code) {
  const c = String(code || ''), d = +c.slice(0, 2), sub = +c.slice(2);
  if (c.length !== 4 || !(d > 0)) return 0;
  // The county's own half: vacant land and extra features carry no
  // building of their own; a parking lot is one whatever the owner's class.
  if (sub === 80 || sub === 81 || sub === 66) return 0;
  if (sub === 65) return USE_PARKING;
  if (sub === 3) return USE_CONDO;
  if (d === 39) return USE_HOTEL;
  if (d === 1 || d === 2) return USE_HOUSE;
  if (d === 3 || d === 4 || d === 5 || d === 7 || d === 8) return USE_CONDO;
  if (d === 12) return USE_MIXED;
  if (d === 11 || (d >= 13 && d <= 16) || d === 29 || d === 30) return USE_SHOP;
  if (d === 17 || d === 18 || d === 19 || d === 23 || d === 24) return USE_OFFICE;
  if (d === 28) return USE_PARKING;
  if (d === 21 || d === 22 || (d >= 31 && d <= 35) || d === 37) return USE_FOOD;
  if (d === 20 || d === 25 || d === 26 || d === 27 || (d >= 41 && d <= 49) || d === 91) return USE_SERVICE;
  if ((d >= 71 && d <= 79) || (d >= 83 && d <= 89)) return USE_CIVIC;
  return 0;
}
// The record tag: roof * 10000000 + use * 100000 + floors * 1000 +
// (year - 1879), a part 0 when the record lacks it (floors 1 to 99, years
// 1880 to 2030; roof 2 hipped, 3 gabled as the `s` tag, from the county's
// 3D building model, 0 flat or not in the model). One number a building keeps the region
// files inside their size limit.
const YEAR_BASE = 1879;
export function packRecord(use, floors, year, roof = 0) {
  return (roof >= 1 && roof <= 3 ? roof : 0) * 10000000 + (use | 0) * 100000 + Math.max(0, Math.min(99, floors | 0)) * 1000
    + (year > YEAR_BASE && year <= YEAR_BASE + 999 ? year - YEAR_BASE : 0);
}
/** The record tag with another roof form (0: none). */
export const withRoof = (r, roof) => ((r | 0) % 10000000) + (roof >= 1 && roof <= 3 ? roof : 0) * 10000000;
/** The real building's pitched roof from the county model (2 hipped, 3 gabled), or 0: flat, or not in the model. */
export const roofOf = (t) => (t && t.r ? Math.floor(t.r / 10000000) : 0);
/** The real building's use class (USE_*), or 0. */
export const useOf = (t) => (t && t.r ? Math.floor(t.r / 100000) % 100 : 0);
/** The real building's floor count from the county record, or 0. */
export const floorsOf = (t) => (t && t.r ? Math.floor(t.r / 1000) % 100 : 0);
/** The year a box was built: the map's start_date, else the county record's, or 0. */
export function yearOf(t) {
  if (!t) return 0;
  if (t.y) return t.y;
  const k = t.r ? t.r % 1000 : 0;
  return k ? k + YEAR_BASE : 0;
}

/** The box's real height came from the map (a `height` or `building:levels` tag). */
export function realHeight(b) {
  return b.fp >= 0 && !b.gen && b.osm !== 'construction' && !(b.tags && b.tags.g);
}

/** Wall color from the tags (building:colo(u)r, else the material's own), or -1. */
export function tagWall(t) {
  if (!t) return -1;
  if (t.c !== undefined) return colorHex(t.c);
  if (t.m && MATERIAL_COLOR[t.m]) return MATERIAL_COLOR[t.m];
  return -1;
}
/** Roof color from the tags (roof:colo(u)r, else roof:material), or -1. */
export function tagRoof(t) {
  if (!t) return -1;
  if (t.rc !== undefined) return colorHex(t.rc);
  if (t.rm && ROOF_MATERIAL_COLOR[t.rm]) return ROOF_MATERIAL_COLOR[t.rm];
  return -1;
}
/** Facade style from building:material, or null. */
export function tagStyle(t) {
  return t && t.m ? MATERIAL_STYLE[t.m] || null : null;
}

// The heritage areas (world meters, x east, z south; the projection of
// docs/MAP.md never changes). The Miami Beach Architectural District:
// Ocean Drive, Collins and Washington Avenue from 5th Street (z about
// 610) to 23rd Street (z about -2080), the Washington Avenue side to
// about 60 m west of it. The MiMo stretch: Collins Avenue round 41st
// Street (z -3720), from about 32nd to 47th Street, the hotels on both
// sides of it.
export const DECO_Z0 = -2080, DECO_Z1 = 610;
export const MIMO_BOX = { x0: 5380, z0: -5010, x1: 5960, z1: -3150 };
// South Beach district ids (world/sbstyle.js) inside the deco district.
const DECO_SB = new Set(['oceandrive', 'collins', 'washington', 'lummus', 'oceanfront']);

/**
 * The architecture of a box: ARCH_* from its tags (building:architecture,
 * else the year built on Miami Beach), else from the heritage areas, else
 * 0 (no kit: a plausible look by type and area). `sb`: the box's South
 * Beach district id, or '' where the district rules do not run (the
 * Deco district is then read from the street grid box: x 4380 to 5300).
 */
export function archOf(b) {
  const t = b.tags;
  if (t && t.a) return t.a;
  // The city's own survey of the building names its style (world/facades.js).
  const fc = facadeOf(b.fp);
  if (fc && fc.arch) return fc.arch;
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const beach = cx > 3500;
  // The year built (the map's, else the county record's) names the era
  // on Miami Beach: Mediterranean Revival to 1929, Art Deco to 1945,
  // Miami Modern to 1966, then modern (no kit), heritage area or not.
  const y = yearOf(t);
  if (y && beach) {
    if (y <= 1929) return ARCH_MED;
    if (y <= 1945) return ARCH_DECO;
    if (y <= 1966) return ARCH_MIMO;
    return ARCH_MODERN;
  }
  if (!beach) return 0;
  if (cz >= DECO_Z0 && cz <= DECO_Z1) {
    if (b.sb) return DECO_SB.has(b.sb) ? ARCH_DECO : b.sb === 'espanola' ? ARCH_MED : 0;
    return cx >= 4380 && cx <= 5300 ? ARCH_DECO : 0;
  }
  if (cx >= MIMO_BOX.x0 && cx <= MIMO_BOX.x1 && cz >= MIMO_BOX.z0 && cz <= MIMO_BOX.z1 && b.sb !== 'midbeachhomes') return ARCH_MIMO;
  return 0;
}
