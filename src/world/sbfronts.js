// B3 Ocean Drive street fronts (docs/DESIGN_SB.md B3). Pure: no three.js,
// no DOM. Two parts:
//  - planFronts(city): one front per real footprint that faces Ocean Drive
//    between 5th and 15th Street: a flat face laid parallel to the street
//    just in front of the footprint's boxes, with a recipe (style, pastel
//    colors, eyebrows, fin, porch, awnings, sign, cafe tables) drawn from a
//    seeded createRng. Names come from the map's building name when it is
//    one of the game's invented names (brandnames.js), else an invented name.
//  - emitFront(front, sink, detail): the geometry of one front as quads and
//    triangles into three builders (body: lit walls; win: night-lit windows;
//    neon: sign letters and tubes). Letters are stroke quads, so no texture
//    and no new shader program is needed.
import { createRng } from '../core/rng.js';
import { SB_DISTRICTS } from './sbstyle.js';
import { BRAND_RENAMES } from './brandnames.js';
import { frontMatch, registerRow } from './sbmatch.js';
import { yearOf, useOf, floorsOf, USE_HOTEL, USE_CONDO, USE_SHOP, USE_FOOD, USE_MIXED } from './buildlook.js';

export const STREET = 'Ocean Drive';
// 5th Street to 15th Street on the South Beach slice (z south, meters).
export const Z_SOUTH = 600, Z_NORTH = -860;
export const MAX_GAP = 22;
export const MIN_H = 6; // m of height at least (kiosks stay as they are) // m from the face to the curb at most
export const MIN_W = 6; // m of face at least
export const TABLE_CURB_MIN = 0.5; // m between any table and the curb
export const TRI_NEAR = 900, TRI_FAR = 250;
// A lidar height is the roof top (parapets, the tower or fin of a Deco
// hotel): the face stops under it by its parapet, and by this much more
// when the front has a fin (the fin's crown stands over the top).
// Storey and bay sizes of the district's 1930s hotels (m).
export const LIDAR_FIN = 1.5, FLOOR_H = 3.1, BAY_W = 3.6;
// Styles, wall colors and neon colors: the Ocean Drive row of the district
// table (world/sbstyle.js, docs/DESIGN_SB.md "District styles").
const DECO = SB_DISTRICTS.oceandrive;
export const STYLES = DECO.fronts;

const PASTEL = DECO.palette;
const ACCENT = [0x2a9d9d, 0xe8607a, 0xf2a03c, 0x4a78c8, 0x38b08a, 0xd84a6a, 0x7a5ac0, 0xe8c040];
const NEON = DECO.neon;
const AWNING = [0xd8403a, 0x2f8f7a, 0x2c5aa0, 0xf0b840, 0xe86a9a, 0x1f8f98, 0xf07a30, 0xf4f0e4];
const TRIM = [0xfffaf0, 0xffffff, 0xf7f2e6];
const UMBRELLA = [0xf4f0e4, 0xd8403a, 0x2c5aa0, 0xf0b840, 0x2f8f7a, 0xe86a9a];

// Chain names stay off the signs (no brand marks): these fronts get an invented name.
// Only the game's own invented names (brandnames.js) go on a sign as they
// are: any other map name is a real business, so its front keeps its place
// as a named front (`real`, jobs and photo hunts use it) under an invented name.
const INVENTED = new Set(BRAND_RENAMES.map((r) => r[1]));
const CHAIN = /walgreens|cvs|burger king|adidas|armani|marriott|crowne plaza|hilton|mcdonald|starbucks|subway|7-eleven|wendy/i;
const CAFE = /cafe|café|bar\b|restaurant|grill|market|cantina|pizza|diner|willie|cortadito/i;
const INV_A = ['Flamingo', 'Coral', 'Tangerine', 'Seafoam', 'Marlin', 'Pelican Bay', 'Sunray', 'Tidewater', 'Mango Moon', 'Blue Heron', 'Palmetto', 'Starfish', 'Lagoon', 'Trade Wind', 'Sandbar', 'Sea Grape', 'Conch', 'Jade Wave', 'Aurora', 'Saltaire', 'Sundial', 'Parrot', 'Zephyr', 'Lighthouse', 'Mariner', 'Oleander', 'Calypso', 'Dune', 'Regatta', 'Meridian'];
// A second pool for fronts that stand on a real business: it shares no word
// with INV_A, so those names never take one an unnamed front would draw.
const INV_REAL = ['Coquina', 'Sea Breeze', 'Sapphire', 'Driftwood', 'Pearl', 'Sunset', 'Hibiscus', 'Mangrove', 'Seahorse', 'Coconut', 'Caribe', 'Bayshore', 'Sandpiper', 'Cabana', 'Moonrise', 'Gardenia', 'Tropic', 'Nautilus', 'Jasmine', 'Riptide', 'Sea Star', 'Palm Breeze', 'Sunfish', 'Cove', 'Shoreline', 'Seaglass', 'Bluewater', 'Pompano', 'Orchid', 'Saltwind'];
const INV_HOTEL = ['Hotel', 'Court', 'Arms', 'House', 'Plaza', 'Inn'];
const INV_CAFE = ['Cafe', 'Grill', 'Cantina', 'Terrace', 'Kitchen'];
const INV_SHOP = ['Shop', 'Gallery', 'Swim', 'Gifts'];

/** A sign text from a map name: upper case, plain letters, at most 18 characters, whole words. */
export function signText(name) {
  let s = String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
  s = s.split(/,| - | by /i)[0];
  s = s.replace(/\b(South Beach|Miami Beach|Miami)\b/gi, ' ').replace(/[^A-Za-z0-9&' -]/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase();
  if (s.length > 18) {
    const words = s.split(' ');
    let out = '';
    for (const w of words) {
      if ((out + ' ' + w).trim().length > 18) break;
      out = (out + ' ' + w).trim();
    }
    s = out || s.slice(0, 18);
  }
  s = s.replace(/( AND| &| OF| THE)$/, '').trim();
  return s;
}

/** True when a map name may go on a sign (present, not a chain, not a street or plain label). */
export function usableName(name) {
  if (!name || CHAIN.test(name)) return false;
  if (/\bStreet\b|Parking|Department|Garage/i.test(name)) return false;
  return signText(name).length >= 3;
}

/** An invented sign name of a kind ('hotel', 'cafe' or 'shop'), drawn from rng. */
function inventName(rng, kind, pool = INV_A) {
  const a = rng.pick(pool), b = rng.pick(kind === 'hotel' ? INV_HOTEL : kind === 'cafe' ? INV_CAFE : INV_SHOP);
  return (kind === 'hotel' && b === 'Hotel' ? 'HOTEL ' + a : a + ' ' + b).toUpperCase();
}

const dot2 = (ax, az, bx, bz) => ax * bx + az * bz;

/**
 * The fronts of a city: [] when the map has no such street. Each front:
 * { id, fp, name, real, kind, ox, oz, tx, tz, nx, nz, w, h, gap, depth,
 *   boxes, door: {x, z}, recipe, tables: [{x, z, color}] }.
 * (ox, oz) is the left end of the face seen from the street, t runs to the
 * right along it, n points at the street. Also sets city.frontBoxes (a Set
 * of the building boxes behind a front, read by render/buildings.js).
 */
export function planFronts(city, opts = {}) {
  const zS = opts.zSouth ?? Z_SOUTH, zN = opts.zNorth ?? Z_NORTH;
  const edges = [];
  if (!city || !city.edges || !city.buildings) return [];
  for (const e of city.edges) {
    if (e.name !== STREET || e.bridge) continue;
    const a = city.nodes[e.a], b = city.nodes[e.b];
    if (Math.max(a.z, b.z) < zN || Math.min(a.z, b.z) > zS) continue;
    edges.push(e);
  }
  const fronts = [];
  // Box -> its front (render/buildings.js paints the building behind a
  // front in the front's colors, so its massing reads as one building).
  city.frontBoxes = new Map();
  if (!edges.length) return fronts;
  let bx0 = Infinity, bx1 = -Infinity;
  for (const e of edges) for (const k of [e.a, e.b]) { bx0 = Math.min(bx0, city.nodes[k].x); bx1 = Math.max(bx1, city.nodes[k].x); }
  const groups = new Map();
  for (const b of city.buildings) {
    if (b.fp < 0 || b.landmark || b.x1 < bx0 - 90 || b.x0 > bx1 + 90 || b.z1 < zN || b.z0 > zS) continue;
    let g = groups.get(b.fp);
    if (!g) groups.set(b.fp, (g = []));
    g.push(b);
  }
  const mapB = city.fpNames;
  const seed = (city.seed | 0) ^ 0x5b3f;
  const usedNames = new Set();
  const raw = [];
  for (const [fp, boxes] of groups) {
    let cx = 0, cz = 0;
    for (const b of boxes) { cx += (b.x0 + b.x1) / 2; cz += (b.z0 + b.z1) / 2; }
    cx /= boxes.length; cz /= boxes.length;
    // Nearest stretch of the street.
    let best = null, bd = Infinity, bs = 0;
    for (const e of edges) {
      const a = city.nodes[e.a];
      const s = Math.max(0, Math.min(e.length, dot2(cx - a.x, cz - a.z, e.ux, e.uz)));
      const d = Math.hypot(cx - a.x - e.ux * s, cz - a.z - e.uz * s);
      if (d < bd) { bd = d; best = e; bs = s; }
    }
    const e = best, a = city.nodes[e.a];
    if (bs <= 0.01 || bs >= e.length - 0.01) {
      // Past the end of the street: only when still beside it.
      const along = dot2(cx - a.x, cz - a.z, e.ux, e.uz);
      if (along < -4 || along > e.length + 4) continue;
    }
    // n: across the street, pointing from the building at the road.
    let nx = -e.uz, nz = e.ux;
    const rx = a.x + e.ux * bs, rz = a.z + e.uz * bs;
    if (dot2(rx - cx, rz - cz, nx, nz) < 0) { nx = -nx; nz = -nz; }
    const tx = nz, tz = -nx; // to the right, seen from the street
    // The boxes that reach the street side, and the face in front of them.
    let maxN = -Infinity;
    const reach = (b) => Math.max(dot2(b.x0, b.z0, nx, nz), dot2(b.x1, b.z0, nx, nz), dot2(b.x0, b.z1, nx, nz), dot2(b.x1, b.z1, nx, nz));
    for (const b of boxes) maxN = Math.max(maxN, reach(b));
    let t0 = Infinity, t1 = -Infinity, h = 0, minReach = maxN, lidar = false, levels = 0, year = 0, use = 0, floorsRec = 0;
    for (const b of boxes) {
      const r = reach(b);
      if (r < maxN - 5) continue;
      minReach = Math.min(minReach, r);
      h = Math.max(h, b.h);
      // The real height's source (docs/MAP.md "Heights from open data"):
      // a lidar height is the roof top, parapet and crown included.
      if (b.tags && b.tags.hs) lidar = true;
      if (b.tags && b.tags.lv > levels) levels = b.tags.lv;
      // The real building (county record, docs/REAL_BUILDINGS.md).
      if (b.tags) { year = year || yearOf(b.tags); use = use || useOf(b.tags); floorsRec = Math.max(floorsRec, floorsOf(b.tags)); }
      // The box's street-side corners (the two that reach furthest).
      const cs = [[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1]].sort((p, q) => dot2(q[0], q[1], nx, nz) - dot2(p[0], p[1], nx, nz));
      for (let k = 0; k < 2; k++) {
        const t = dot2(cs[k][0], cs[k][1], tx, tz);
        t0 = Math.min(t0, t); t1 = Math.max(t1, t);
      }
    }
    const roadN = dot2(rx, rz, nx, nz);
    const curb = roadN - (e.width / 2 + Math.abs(e.off || 0)); // n of the curb line on this side
    // A matched front with a big rounded corner stands that radius in
    // front of its boxes (their square corner must stay behind the
    // curve), where the forecourt has the room.
    const mm = frontMatch(fp);
    const push = mm && mm.rounded && mm.roundR ? Math.max(0, Math.min(mm.roundR, curb - maxN - 0.15 - 2.6)) : 0;
    const plane = maxN + 0.15 + push;
    const gap = curb - plane;
    if (gap > MAX_GAP || gap < 0.4 || t1 - t0 < MIN_W || h < MIN_H) continue;
    raw.push({ fp, boxes, e, nx, nz, tx, tz, t0, t1, plane, h, lidar, gap, levels: levels || floorsRec, year, use, depth: Math.max(1.2, maxN - minReach + 1.2) + push, push, sidewalk: e.sidewalk || 1.8 });
  }
  // Nearest to the street first; a front hidden behind another footprint is dropped.
  raw.sort((p, q) => p.gap - q.gap || p.fp - q.fp);
  const kept = [];
  for (const f of raw) {
    const mid = (f.t0 + f.t1) / 2;
    let hidden = false;
    for (const tt of [f.t0 + (f.t1 - f.t0) * 0.25, mid, f.t0 + (f.t1 - f.t0) * 0.75]) {
      for (let o = 1.5; o < f.gap && !hidden; o += 1.5) {
        const x = tt * f.tx + (f.plane + o) * f.nx, z = tt * f.tz + (f.plane + o) * f.nz;
        if (city.inBuilding && city.inBuilding(x, z)) hidden = true;
      }
    }
    if (!hidden) kept.push(f);
  }
  // Along the street (south to north): neighbors that overlap share the difference.
  const along = (f, t) => -(t * f.tz + f.plane * f.nz); // north is up the street
  kept.sort((p, q) => along(p, (p.t0 + p.t1) / 2) - along(q, (q.t0 + q.t1) / 2));
  for (let i = 0; i + 1 < kept.length; i++) {
    const p = kept[i], q = kept[i + 1];
    // p's north end and q's south end, as t on each face (t runs north when n points east).
    const pn = p.tz < 0 ? 't1' : 't0', qs = q.tz < 0 ? 't0' : 't1';
    const sp = along(p, p[pn]), sq = along(q, q[qs]);
    const over = sp - sq + 0.3;
    if (over > 0) {
      const cut = over / 2;
      p[pn] += pn === 't1' ? -cut : cut;
      q[qs] += qs === 't0' ? cut : -cut;
    }
  }
  let id = 0;
  for (const f of kept) {
    const w = f.t1 - f.t0;
    if (w < MIN_W) continue;
    const rng = createRng((seed ^ Math.imul(f.fp + 1, 0x9e3779b1)) >>> 0);
    const src = mapB && mapB.get(f.fp);
    let name = '', real = false, kind = '';
    if (src && usableName(src.name)) {
      kind = CAFE.test(src.name) ? 'cafe' : src.kind === 'retail' ? 'shop' : 'hotel';
      if (INVENTED.has(src.name)) name = signText(src.name);
      else {
        const nr = createRng((seed ^ Math.imul(f.fp + 7, 0x85ebca6b)) >>> 0);
        for (let tries = 0; tries < 40 && (!name || usedNames.has(name)); tries++) name = inventName(nr, kind, INV_REAL);
      }
      if (usedNames.has(name)) name = '';
      else real = true;
    }
    const roll = rng.next();
    if (!name) {
      // The real building's use when the county record has one, else a roll.
      kind = f.use === USE_HOTEL || f.use === USE_CONDO ? 'hotel' : f.use === USE_FOOD || f.use === USE_MIXED ? 'cafe' : f.use === USE_SHOP ? 'shop'
        : roll < 0.55 ? 'hotel' : roll < 0.85 ? 'cafe' : 'shop';
      for (let tries = 0; tries < 40 && (!name || usedNames.has(name)); tries++) name = inventName(rng, kind);
      if (usedNames.has(name)) name = name + ' ' + (id + 2);
    }
    usedNames.add(name);
    const ox = f.t0 * f.tx + f.plane * f.nx, oz = f.t0 * f.tz + f.plane * f.nz;
    const recipe = makeRecipe(rng, w, f.h, f.gap, f.sidewalk, kind, name, f.levels, f.lidar, f.year, frontMatch(f.fp) || registerRow(f.fp));
    f.h = recipe.h;
    if (recipe.roundR) recipe.roundR = f.push >= 0.6 ? f.push : 0; // the curve is as deep as the face stands out
    const front = {
      id: id++, fp: f.fp, name, real, kind, year: f.year, matched: !!frontMatch(f.fp), ox, oz, tx: f.tx, tz: f.tz, nx: f.nx, nz: f.nz, w, h: f.h, gap: f.gap, depth: f.depth,
      sidewalk: f.sidewalk, boxes: f.boxes, recipe, tables: [],
      door: { x: ox + f.tx * w / 2 + f.nx * 0.6, z: oz + f.tz * w / 2 + f.nz * 0.6 },
    };
    // Cafe tables in the forecourt: behind the sidewalk, in front of the porch.
    const r = recipe;
    if (r.tables > 0) {
      const oMin = (r.porch ? r.porchD : 0) + 1.0, oMax = f.gap - f.sidewalk - 0.9;
      if (oMax >= oMin) {
        const step = (w - 3) / r.tables;
        for (let k = 0; k < r.tables; k++) {
          const a = 1.5 + step * (k + 0.5), o = oMin + (oMax - oMin) * (r.tables > 1 && oMax - oMin > 2.2 ? (k % 2 ? 0.8 : 0.2) : 0.5);
          if (Math.abs(a - w / 2) < 1.3) continue; // keep the door path clear
          front.tables.push({ x: ox + f.tx * a + f.nx * o, z: oz + f.tz * a + f.nz * o, a, o, color: r.court && r.court.umbrella !== undefined ? r.court.umbrella : UMBRELLA[(r.umbrella + (r.mixUmbrellas ? k : 0)) % UMBRELLA.length] });
        }
      }
    }
    for (const b of f.boxes) city.frontBoxes.set(b, front);
    fronts.push(front);
  }
  return fronts;
}

/** The recipe of one front from its rng (pure numbers and colors). */
export function makeRecipe(rng, w, h, gap, sidewalk, kind, name, levels = 0, lidar = false, year = 0, match = null) {
  // Over the Art Deco strip's height (the oceanfront towers at the north
  // end): streamline only, the one front style of that district.
  let style = h > DECO.maxH ? (rng.chance(0.6) ? 'streamline' : 'streamline') : rng.pick(['stepped', 'stepped', 'streamline', 'streamline', 'mediterranean']);
  // The real building's era (county record): Mediterranean Revival to
  // 1929, the two Deco fronts to 1945, plain streamline after.
  const modern = year >= 1967;
  if (year > 0 && h <= DECO.maxH) style = year <= 1929 ? 'mediterranean' : year <= 1945 ? (style === 'mediterranean' ? 'stepped' : style) : 'streamline';
  // A hand-matched front (world/sbmatch.js): the real one's style.
  if (match && match.style) style = match.style;
  if (!STYLES.includes(style)) style = STYLES[0];
  const parapet = style === 'mediterranean' ? 0.7 : rng.range(1.0, 1.7);
  const finRoll = style !== 'mediterranean' && w >= 9 && rng.chance(0.8) && !modern;
  const fin = match && match.fin !== undefined ? match.fin && style !== 'mediterranean' : finRoll;
  // The face's height (`h` of the recipe and the front): the map's
  // height, or under a lidar roof top (the highest point: the parapet, or
  // the fin's crown when the front has one) by what the front adds on top.
  // (A matched front's height is its roof deck: the parapet's top is the deck.)
  if (match && match.deck) h = Math.max(MIN_H, Math.floor((match.deck - parapet) * 10) / 10);
  else if (lidar) h = Math.max(MIN_H, Math.round((h - parapet - (fin ? LIDAR_FIN : 0)) * 10) / 10);
  const gf = Math.min(4.2, Math.max(3.4, h * 0.34));
  // Floors: the map's levels (the ground floor is one) when it has them,
  // else the height over the district's 3.1 m storeys.
  // (Levels that would make a storey under 2.6 m or over 4.4 m are not
  // this face's: a record of the whole parcel, an old tag.)
  const byHeight = Math.max(1, Math.min(12, Math.round((h - gf) / FLOOR_H)));
  let floors = levels >= 2 && Math.abs(levels - 1 - (h - gf) / 3.1) <= 2 ? Math.max(1, Math.min(12, levels - 1)) : byHeight;
  if (floors !== byHeight && ((h - gf) / floors < 2.6 || (h - gf) / floors > 4.4)) floors = byHeight;
  // A hand-matched front: the real count of storeys seen in its photo
  // (the ground floor is one), unless the map's height cannot hold them.
  if (match && match.floors >= 2 && (h - gf) / (match.floors - 1) >= 2.2 && (h - gf) / (match.floors - 1) <= 5.2) floors = match.floors - 1;
  // Bays of the real width; an odd count on a wide face, so the door and
  // the fin take the middle bay of a symmetric front.
  let bays = Math.max(2, Math.min(9, Math.round(w / BAY_W)));
  if (w >= 9 && bays % 2 === 0) bays += w / BAY_W > bays && bays < 9 ? 1 : -1;
  if (match && match.bays >= 1 && w / match.bays >= 2.2) bays = Math.min(9, match.bays);
  const body = rng.pick(PASTEL);
  let accent = rng.pick(ACCENT), accent2 = rng.pick(ACCENT);
  if (accent2 === accent) accent2 = ACCENT[(ACCENT.indexOf(accent) + 3) % ACCENT.length];
  const room = gap - sidewalk; // forecourt depth
  const porch = room > 3.2 && rng.chance(kind === 'shop' ? 0.3 : 0.75);
  const porchD = porch ? Math.min(3, room - 1.6) : 0;
  const free = room - porchD;
  const words = name.split(' ');
  const blade = words.reduce((p, q) => (q.length > p.length && q.length <= 10 ? q : p), '');
  const out = {
    h, style, gf, floors, bays, body, trim: rng.pick(TRIM), accent, accent2,
    neon: rng.pick(NEON), neon2: rng.pick(NEON),
    parapet, fin,
    finW: Math.min(3.4, Math.max(1.6, w * 0.16)),
    blade: blade.length >= 3 && blade.length <= 10 ? blade : '',
    // Many windows: one ribbon window a floor (keeps the triangle budget).
    ribbon: floors * bays > 30,
    eyebrows: style === 'streamline' || floors * bays > 30 ? 'band' : style === 'stepped' ? 'each' : 'none',
    rounded: style === 'streamline' && w >= 10,
    portholes: style !== 'mediterranean' && rng.chance(0.6),
    glassBlock: style !== 'mediterranean' && rng.chance(0.5),
    stripes: rng.int(2, 3),
    porch, porchD,
    awning: rng.pick(AWNING), awningStripe: rng.chance(0.5),
    awnings: !porch || rng.chance(0.5),
    lit: rng.range(0.45, 0.75), winSeed: rng.int(1, 1e9),
    tables: kind === 'shop' || free < 2.4 ? 0 : Math.max(0, Math.min(kind === 'cafe' ? 5 : 3, Math.floor((w - 3) / 3.4))),
    umbrella: rng.int(0, UMBRELLA.length - 1), mixUmbrellas: rng.chance(0.3),
  };
  // A building of this half century: white or cream, no portholes or
  // glass block, a flat band of eyebrows.
  if (modern && !match) {
    out.body = MODERN_BODY[out.winSeed % MODERN_BODY.length];
    out.portholes = false;
    out.glassBlock = false;
    out.rounded = false;
    out.eyebrows = 'band';
  }
  // The hand-matched look over the pick (never the sizes: h, floors, bays
  // and the porch depth stay what the map and the forecourt give).
  if (match) {
    for (const k of MATCH_KEYS) if (match[k] !== undefined) out[k] = match[k];
    if (match.finScale && out.fin) out.finW = Math.min(4.6, out.finW * match.finScale);
    if (match.finW && out.fin) out.finW = Math.min(w * 0.4, match.finW);
    if (out.porch && !porch) out.porch = false; // no room for one
    if (match.tables !== undefined) out.tables = Math.min(out.tables, match.tables);
    out.fin = fin;
    if (out.style === 'mediterranean') { out.rounded = false; out.portholes = false; out.glassBlock = false; }
  }
  return out;
}
const MODERN_BODY = [0xf2f0e6, 0xfbf8f0, 0xf7f1e3]; // the whites and creams of the district's palette
const MATCH_KEYS = ['body', 'trim', 'accent', 'accent2', 'neon', 'neon2', 'rounded', 'eyebrows', 'portholes', 'glassBlock', 'stripes', 'porch', 'awnings', 'awning',
  // The shape of the real front (world/sbmatch.js "Shape keys").
  'brow', 'panel', 'ground', 'finBody', 'finEdge', 'finUp', 'finAt', 'finCap', 'crown', 'tint', 'pilasters', 'tower', 'center', 'roundSide', 'roundR', 'ribbon', 'court', 'piers', 'tubes'];

// ---- Stroke letters: segments on a 4 by 6 grid (x0, y0, x1, y1 per stroke). ----
const G = {
  A: '0004 0426 2644 4440 0343', B: '0006 0636 3645 4533 0333 3342 4230 3000', C: '4606 0600 0040', D: '0006 0636 3644 4442 4230 3000',
  E: '4606 0600 0040 0333', F: '4606 0600 0333', G: '4606 0600 0040 4043 4323', H: '0006 4046 0343', I: '2026', J: '4640 4000 0002',
  K: '0006 0346 0340', L: '0600 0040', M: '0006 0623 2346 4640', N: '0006 0640 4046', O: '0006 0646 4640 4000', P: '0006 0646 4643 4303',
  Q: '0006 0646 4640 4000 2240', R: '0006 0646 4643 4303 2340', S: '4606 0603 0343 4340 4000', T: '0646 2620', U: '0600 0040 4046',
  V: '0620 2046', W: '0610 1024 2430 3046', X: '0046 0640', Y: '0623 4623 2320', Z: '0646 4600 0040',
  0: '0006 0646 4640 4000 0046', 1: '2026 1526', 2: '0646 4643 4303 0300 0040', 3: '0646 4640 4000 1343', 4: '0603 0343 4640',
  5: '4606 0603 0343 4340 4000', 6: '4606 0600 0040 4043 4303', 7: '0646 4610', 8: '0006 0646 4640 4000 0343', 9: '4046 4606 0603 0343',
  '&': '0343 2125', "'": '2526', '-': '1333',
};
const GLYPH = {};
for (const k in G) GLYPH[k] = G[k].split(' ').map((s) => [+s[0], +s[1], +s[2], +s[3]]);
/** Strokes of a character ([] for a space or an unknown one). */
export const glyph = (ch) => GLYPH[ch] || [];
/** Strokes in a text. */
export function strokeCount(text) {
  let n = 0;
  for (const ch of text) n += glyph(ch).length;
  return n;
}

const hash = (a, b) => {
  let t = (Math.imul(a + 0x7ed55d16, 0x9e3779b1) ^ Math.imul(b + 0x165667b1, 0x85ebca6b)) >>> 0;
  t ^= t >>> 15; t = Math.imul(t, 0x2c1b3c6d); t ^= t >>> 12;
  return (t >>> 0) / 4294967296;
};
const mix = (a, b, t) => {
  const r = ((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t, g = ((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t, bl = (a & 255) * (1 - t) + (b & 255) * t;
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl);
};
const WARM = [0xffd9a0, 0xffe6b8, 0xffc98a, 0xfff0d0];
const GLASS_DARK = 0x2c3e50;
// A tube's glow band: its half width past the tube (m), and its shade at the tube and at the edge.
const GLOW_W = 0.32, GLOW = 0.7, GLOW_EDGE = 0.04;

const annexStart = (AX, w) => (AX.side === 'right' ? w : -AX.w);
const annexDepth = (AX) => Math.min(AX.d || 8, 12);

/**
 * What a matched front's street level makes solid: the store beside the
 * building and the low wall along the sidewalk, as boxes on the map's axes
 * [x0, z0, x1, z1, h] for the collision world (the picture and the wall a
 * car meets must agree).
 */
export function frontSolids(fronts) {
  const out = [];
  for (const f of fronts || []) {
    const C = f.recipe && f.recipe.court;
    if (!C) continue;
    // A front may stand a little off the map's axes: short pieces keep each box tight.
    const put = (a0, a1, o0, o1, h) => {
      const n = Math.max(1, Math.ceil((a1 - a0) / 1.5));
      for (let k = 0; k < n; k++) piece(a0 + ((a1 - a0) * k) / n, a0 + ((a1 - a0) * (k + 1)) / n, o0, o1, h);
    };
    const piece = (a0, a1, o0, o1, h) => {
      const xa = f.ox + f.tx * a0 + f.nx * o0, za = f.oz + f.tz * a0 + f.nz * o0;
      const xb = f.ox + f.tx * a1 + f.nx * o1, zb = f.oz + f.tz * a1 + f.nz * o1;
      const xc = f.ox + f.tx * a0 + f.nx * o1, zc = f.oz + f.tz * a0 + f.nz * o1;
      const xd = f.ox + f.tx * a1 + f.nx * o0, zd = f.oz + f.tz * a1 + f.nz * o0;
      out.push([Math.min(xa, xb, xc, xd), Math.min(za, zb, zc, zd), Math.max(xa, xb, xc, xd), Math.max(za, zb, zc, zd), h, f.fp]);
    };
    let x0 = 0, x1 = f.w;
    if (C.annex) {
      const a0 = annexStart(C.annex, f.w);
      x0 = Math.min(x0, a0); x1 = Math.max(x1, a0 + C.annex.w);
      put(a0, a0 + C.annex.w, -annexDepth(C.annex), 0, C.annex.h || 4);
    }
    const wo = f.gap - f.sidewalk - 0.35, mid = f.w / 2;
    if (C.wall && wo > 1.6) {
      const wh = 0.14 + (C.wall.h || 0.9);
      if (mid - 1.5 - (x0 + 0.2) >= 1) put(x0 + 0.2, mid - 1.5, wo - 0.28, wo, wh);
      if (x1 - 0.2 - (mid + 1.5) >= 1) put(mid + 1.5, x1 - 0.2, wo - 0.28, wo, wh);
    }
  }
  return out;
}

/**
 * Writes the geometry of `front` into sink.body, sink.win and sink.neon
 * (each with MeshBuilder's quad and tri), and the night glow round the
 * tubes into sink.glow when the sink has one. detail: 0 Low, 1 Normal, 2 High.
 * opts.neon false leaves the letters out (the tier's lit sign count; the
 * outline tubes stay on Normal and High); opts.far true writes only the
 * face, parapet and awnings, and no neon at all.
 */
export function emitFront(front, sink, detail = 1, opts = {}) {
  const { ox, oz, tx, tz, nx, nz, w, h, recipe: R } = front;
  const far = !!opts.far;
  // signs: the name and the blade (the tier's lit sign count); a front
  // without them still keeps its outline tubes on Normal and High.
  const signs = opts.neon !== false;
  const B = sink.body, W = sink.win, N = far || (!signs && detail === 0) ? null : sink.neon;
  // A quad from four local points (a along the face, o out from it, y up),
  // counter-clockwise seen from its front; the normal comes from the points.
  const lq = (b, a0, o0, y0, a1, o1, y1, a2, o2, y2, a3, o3, y3, color, s = 1) => {
    const ax = ox + tx * a0 + nx * o0, az = oz + tz * a0 + nz * o0, bx = ox + tx * a1 + nx * o1, bz = oz + tz * a1 + nz * o1;
    const cx = ox + tx * a2 + nx * o2, cz = oz + tz * a2 + nz * o2, dx = ox + tx * a3 + nx * o3, dz = oz + tz * a3 + nz * o3;
    const ux = bx - ax, uy = y1 - y0, uz = bz - az, vx = dx - ax, vy = y3 - y0, vz = dz - az;
    let px = uy * vz - uz * vy, py = uz * vx - ux * vz, pz = ux * vy - uy * vx;
    const l = Math.hypot(px, py, pz) || 1;
    px /= l; py /= l; pz /= l;
    b.quad(ax, y0, az, bx, y1, bz, cx, y2, cz, dx, y3, dz, color, px, py, pz, 0, 0, 1, 1, s);
  };
  const ltri = (b, a0, o0, y0, a1, o1, y1, a2, o2, y2, color, s = 1) => {
    const ax = ox + tx * a0 + nx * o0, az = oz + tz * a0 + nz * o0, bx = ox + tx * a1 + nx * o1, bz = oz + tz * a1 + nz * o1;
    const cx = ox + tx * a2 + nx * o2, cz = oz + tz * a2 + nz * o2;
    const ux = bx - ax, uy = y1 - y0, uz = bz - az, vx = cx - ax, vy = y2 - y0, vz = cz - az;
    let px = uy * vz - uz * vy, py = uz * vx - ux * vz, pz = ux * vy - uy * vx;
    const l = Math.hypot(px, py, pz) || 1;
    b.tri(ax, y0, az, bx, y1, bz, cx, y2, cz, color, px / l, py / l, pz / l, 0, 0, 0, 0, 0, 0, s);
  };
  const face = (b, a0, a1, y0, y1, o, color, s = 1) => lq(b, a0, o, y0, a1, o, y0, a1, o, y1, a0, o, y1, color, s);
  const top = (b, a0, a1, o0, o1, y, color, s = 1) => lq(b, a0, o1, y, a1, o1, y, a1, o0, y, a0, o0, y, color, s);
  const under = (b, a0, a1, o0, o1, y, color, s = 0.6) => lq(b, a0, o0, y, a1, o0, y, a1, o1, y, a0, o1, y, color, s);
  const left = (b, a, o0, o1, y0, y1, color, s = 0.82) => lq(b, a, o0, y0, a, o1, y0, a, o1, y1, a, o0, y1, color, s);
  const right = (b, a, o0, o1, y0, y1, color, s = 0.9) => lq(b, a, o1, y0, a, o0, y0, a, o0, y1, a, o1, y1, color, s);
  // A box standing out from the face: front, two sides, top and (flag) underside.
  const box = (b, a0, a1, o0, o1, y0, y1, color, bottom = false, topColor = color) => {
    face(b, a0, a1, y0, y1, o1, color);
    left(b, a0, o0, o1, y0, y1, color);
    right(b, a1, o0, o1, y0, y1, color);
    top(b, a0, a1, o0, o1, y1, topColor, 1.05);
    if (bottom) under(b, a0, a1, o0, o1, y0, color);
  };
  // A stroke (a tube or a letter stroke) from (a0, y0) to (a1, y1), `th` thick, on the plane o.
  const stroke = (b, a0, y0, a1, y1, th, o, color) => {
    let dx = a1 - a0, dy = y1 - y0;
    const l = Math.hypot(dx, dy) || 1;
    dx /= l; dy /= l;
    const ex = dx * th * 0.5, ey = dy * th * 0.5, wx = -dy * th * 0.5, wy = dx * th * 0.5;
    lq(b, a0 - ex - wx, o, y0 - ey - wy, a1 + ex - wx, o, y1 + ey - wy, a1 + ex + wx, o, y1 + ey + wy, a0 - ex + wx, o, y0 - ey + wy, color);
  };
  // Text centered on ac, base y, letter height lh, on the plane o. vertical: stacked top down.
  const text = (b, str, ac, y, lh, o, color, vertical = false, script = false) => {
    const u = lh / 6, cw = u * 4, gapW = u * 1.6, th = Math.max(0.06, u * 1.05);
    if (vertical) {
      let yy = y;
      for (const ch of str) {
        yy -= lh;
        for (const s of glyph(ch)) stroke(b, ac - cw / 2 + s[0] * u, yy + s[1] * u, ac - cw / 2 + s[2] * u, yy + s[3] * u, th, o, color);
        yy -= u * 1.6;
      }
      return;
    }
    const total = str.length * cw + (str.length - 1) * gapW;
    let a = ac - total / 2;
    // Script: the letters lean forward (a brush-written hotel name).
    const k = script ? 0.24 : 0;
    for (const ch of str) {
      for (const s of glyph(ch)) stroke(b, a + s[0] * u + s[1] * u * k, y + s[1] * u, a + s[2] * u + s[3] * u * k, y + s[3] * u, th, o, color);
      a += cw + gapW;
    }
    if (script && detail > 0) {
      // A swash: an underline that sweeps up into a curl at its start.
      const a0 = ac - total / 2 - u * 2.2, a1 = ac + total / 2 + u * 1.2, yb = y - u * 1.5;
      stroke(b, a0 + u * 1.4, yb, a1, yb, th, o, color);
      stroke(b, a0, yb + u * 2.6, a0 + u * 1.4, yb, th, o, color);
      stroke(b, a1, yb, a1 + u * 1.6, yb + u * 1.4, th, o, color);
    }
  };
  // A neon tube: a hot core and, on Normal and High when the sink has a
  // glow builder, a soft band either side of it (bright at the tube, dark
  // at its edge) that the front mesh shows only after dark.
  const G = sink.glow || null;
  const tube = (b, a0, y0, a1, y1, th, o, color) => {
    stroke(b, a0, y0, a1, y1, th, o, color);
    if (detail === 0 || !G || b !== N) return;
    let dx = a1 - a0, dy = y1 - y0;
    const l = Math.hypot(dx, dy) || 1, gw = th * 0.5 + GLOW_W;
    dx /= l; dy /= l;
    const wx = -dy * gw, wy = dx * gw, oo = o - 0.015;
    const sx = a0 - dx * GLOW_W, sy = y0 - dy * GLOW_W, ex = a1 + dx * GLOW_W, ey = y1 + dy * GLOW_W;
    const px = ox + nx * oo, pz = oz + nz * oo;
    for (const sd of [-1, 1]) {
      // From the core line out to one edge; corners counter-clockwise seen from the street.
      const q0 = sd < 0 ? sx - wx : sx, r0 = sd < 0 ? sy - wy : sy, q1 = sd < 0 ? ex - wx : ex, r1 = sd < 0 ? ey - wy : ey;
      const q2 = sd < 0 ? ex : ex + wx, r2 = sd < 0 ? ey : ey + wy, q3 = sd < 0 ? sx : sx + wx, r3 = sd < 0 ? sy : sy + wy;
      const e = GLOW_EDGE, c = GLOW;
      G.quad(px + tx * q0, r0, pz + tz * q0, px + tx * q1, r1, pz + tz * q1, px + tx * q2, r2, pz + tz * q2, px + tx * q3, r3, pz + tz * q3,
        color, nx, 0, nz, 0, 0, 1, 1, sd < 0 ? e : c, sd < 0 ? e : c, sd < 0 ? c : e, sd < 0 ? c : e);
    }
  };

  const top0 = h + R.parapet; // top of the face
  const d = front.depth;
  const cr = R.rounded && !far ? (R.roundR ? Math.min(R.roundR, w * 0.3) : Math.min(1.6, w * 0.08)) : 0; // rounded corner radius
  // One rounded corner only (a matched front on a street corner): the other end stays square.
  const crL = R.roundSide === 'right' ? 0 : cr, crR = R.roundSide === 'left' ? 0 : cr;
  const BR = R.brow === undefined ? R.trim : R.brow; // the eyebrows' color
  const seg = detail === 0 ? 2 : 4;
  // ---- The face itself, its returns and its cap. ----
  face(B, crL, w - crR, 0, top0, 0, R.body);
  if (cr > 0) {
    // Quarter-round corners: the face turns back into the returns.
    for (const side of [0, 1]) {
      if ((side === 0 ? crL : crR) === 0) continue;
      for (let k = 0; k < seg; k++) {
        const p0 = (k / seg) * Math.PI / 2, p1 = ((k + 1) / seg) * Math.PI / 2;
        const a0 = cr - Math.sin(p0) * cr, o0 = -cr + Math.cos(p0) * cr, a1 = cr - Math.sin(p1) * cr, o1 = -cr + Math.cos(p1) * cr;
        const sh = 1 - 0.18 * ((k + 0.5) / seg);
        if (side === 0) lq(B, a1, o1, 0, a0, o0, 0, a0, o0, top0, a1, o1, top0, R.body, sh);
        else lq(B, w - a0, o0, 0, w - a1, o1, 0, w - a1, o1, top0, w - a0, o0, top0, R.body, sh + 0.06);
      }
    }
  }
  left(B, 0, -d, -crL, 0, top0, R.body);
  right(B, w, -d, -crR, 0, top0, R.body);
  top(B, 0, w, -d, cr > 0 ? -cr : 0, top0, mix(R.trim, 0x808080, 0.3));
  // Coping line along the top.
  if (R.style !== 'mediterranean') box(B, crL, w - crR, 0, 0.14, top0 - 0.22, top0 + 0.06, R.trim, true);
  else {
    // Clay tile coping and a small center gable.
    box(B, 0, w, 0, 0.3, top0 - 0.1, top0 + 0.16, 0xb8583a, true);
    if (!far) {
      const m = w / 2, gw = Math.min(4, w * 0.3);
      ltri(B, m - gw, 0.02, top0 + 0.16, m + gw, 0.02, top0 + 0.16, m, 0.02, top0 + 1.5, R.body);
      lq(B, m - gw, 0.3, top0 + 0.16, m, 0.3, top0 + 1.62, m, -0.2, top0 + 1.62, m - gw, -0.2, top0 + 0.16, 0xb8583a);
      lq(B, m, 0.3, top0 + 1.62, m + gw, 0.3, top0 + 0.16, m + gw, -0.2, top0 + 0.16, m, -0.2, top0 + 1.62, 0xc0684a);
    }
  }
  // ---- Stepped parapet in the middle (ziggurat). ----
  const mid = w / 2;
  const crown = R.crown === undefined ? R.style === 'stepped' : !!R.crown;
  if (crown) {
    const sw = Math.min(w * 0.5, 9);
    for (let k = 0; k < (far ? 1 : 3); k++) {
      const hw = sw * (0.5 - k * 0.13), y = top0 + k * 0.55;
      box(B, mid - hw, mid + hw, -0.5, 0.1, y, y + 0.6, k % 2 ? R.trim : R.body);
    }
  }
  const fh = (h - R.gf) / R.floors;
  const bayW = (w - 2 * Math.max(cr, 0.6)) / R.bays, a00 = Math.max(cr, 0.6);
  const finMid = R.finAt ? Math.max(R.finW / 2 + 0.6, Math.min(w - R.finW / 2 - 0.6, w * R.finAt)) : mid;
  const finA0 = finMid - R.finW / 2, finA1 = finMid + R.finW / 2;
  const inFin = (a0, a1) => R.fin && a1 > finA0 - 0.1 && a0 < finA1 + 0.1;
  // ---- Upper floors: windows, eyebrows, stripes. ----
  {
    const ribbon = R.ribbon || far;
    for (let f = 0; f < R.floors; f++) {
      const y0 = R.gf + f * fh + fh * 0.28, y1 = R.gf + f * fh + fh * 0.8;
      // The wall between the windows in its own color (a matched front).
      if (R.panel !== undefined && !far) face(B, a00, w - a00, y0, y1, 0.025, R.panel);
      if (ribbon) {
        const lit = hash(R.winSeed + f, 77) < R.lit;
        for (const [e0, e1] of R.fin ? [[a00 + 0.4, finA0 - 0.3], [finA1 + 0.3, w - a00 - 0.4]] : [[a00 + 0.4, w - a00 - 0.4]]) {
          face(W, e0, e1, y0, y1, 0.04, lit ? WARM[(f + R.winSeed) & 3] : GLASS_DARK);
        }
      }
      for (let k = 0; k < R.bays && !ribbon; k++) {
        const a0 = a00 + k * bayW + bayW * 0.16, a1 = a00 + (k + 1) * bayW - bayW * 0.16;
        if (inFin(a0, a1)) continue;
        const porthole = R.portholes && f === R.floors - 1 && (k === 0 || k === R.bays - 1);
        const lit = hash(R.winSeed + f, k) < R.lit;
        const color = lit ? WARM[(f * 7 + k * 3 + R.winSeed) & 3] : GLASS_DARK;
        const b = W; // (2026-12-20) dark ones too: glass by day (frontmesh.js glassWindows)
        if (porthole) {
          // A porthole: an eight-sided window in a trim ring.
          const ca = (a0 + a1) / 2, cy = (y0 + y1) / 2, r = Math.min((a1 - a0) / 2, (y1 - y0) / 2) * 0.82, n = detail === 0 ? 6 : 8;
          for (let i = 0; i < n; i++) {
            const p0 = (i / n) * 2 * Math.PI, p1 = ((i + 1) / n) * 2 * Math.PI;
            ltri(b, ca, 0.05, cy, ca + Math.cos(p0) * r, 0.05, cy + Math.sin(p0) * r, ca + Math.cos(p1) * r, 0.05, cy + Math.sin(p1) * r, color, lit ? 1 : 0.9);
            if (detail > 0) lq(B, ca + Math.cos(p0) * r, 0.06, cy + Math.sin(p0) * r, ca + Math.cos(p0) * r * 1.22, 0.06, cy + Math.sin(p0) * r * 1.22, ca + Math.cos(p1) * r * 1.22, 0.06, cy + Math.sin(p1) * r * 1.22, ca + Math.cos(p1) * r, 0.06, cy + Math.sin(p1) * r, R.trim);
          }
          continue;
        }
        face(b, a0, a1, y0, y1, 0.04, color);
        if (R.style === 'mediterranean') {
          // An arched head over the window.
          ltri(b, a0, 0.04, y1, a1, 0.04, y1, (a0 + a1) / 2, 0.04, y1 + (a1 - a0) * 0.32, color);
        } else if (detail > 0) {
          // A center mullion.
          face(B, (a0 + a1) / 2 - 0.04, (a0 + a1) / 2 + 0.04, y0, y1, 0.06, R.trim);
        }
        if (R.eyebrows === 'each') {
          const e0 = a0 - 0.25, e1 = a1 + 0.25;
          face(B, e0, e1, y1 + 0.1, y1 + 0.24, 0.6, BR);
          top(B, e0, e1, 0, 0.6, y1 + 0.24, BR, 1.05);
          under(B, e0, e1, 0, 0.6, y1 + 0.1, BR, 0.55);
        }
      }
      if (R.eyebrows === 'band' && !far) {
        // One eyebrow ledge across the floor, wrapping to the corners.
        const y = y1 + 0.1;
        const wl = R.roundR ? crL : crL * 0.4, wr = R.roundR ? crR : crR * 0.4;
        for (const [e0, e1] of R.fin ? [[wl, finA0], [finA1, w - wr]] : [[wl, w - wr]]) {
          face(B, e0, e1, y, y + 0.14, 0.7, BR);
          top(B, e0, e1, 0, 0.7, y + 0.14, BR, 1.05);
          under(B, e0, e1, 0, 0.7, y, BR, 0.55);
          // The ledge follows a rounded corner back to the side wall (a matched front).
          if (R.roundR && cr > 0) {
            for (const side of [0, 1]) {
              if ((side === 0 ? crL : crR) === 0 || (side === 0 ? e0 > crL : e1 < w - crR)) continue;
              const n = detail === 0 ? 2 : 4, ro = cr + 0.7;
              for (let k = 0; k < n; k++) {
                const p0 = (k / n) * Math.PI / 2, p1 = ((k + 1) / n) * Math.PI / 2;
                const a0 = cr - Math.sin(p0) * ro, o0 = -cr + Math.cos(p0) * ro, a1 = cr - Math.sin(p1) * ro, o1 = -cr + Math.cos(p1) * ro;
                const i0 = cr - Math.sin(p0) * cr, j0 = -cr + Math.cos(p0) * cr, i1 = cr - Math.sin(p1) * cr, j1 = -cr + Math.cos(p1) * cr;
                if (side === 0) {
                  lq(B, a1, o1, y, a0, o0, y, a0, o0, y + 0.14, a1, o1, y + 0.14, BR, 0.9);
                  lq(B, a1, o1, y + 0.14, a0, o0, y + 0.14, i0, j0, y + 0.14, i1, j1, y + 0.14, BR, 1.05);
                } else {
                  lq(B, w - a0, o0, y, w - a1, o1, y, w - a1, o1, y + 0.14, w - a0, o0, y + 0.14, BR, 0.95);
                  lq(B, w - a0, o0, y + 0.14, w - a1, o1, y + 0.14, w - i1, j1, y + 0.14, w - i0, j0, y + 0.14, BR, 1.05);
                }
              }
            }
          }
          if (detail > 0) {
            // A second, shallower ledge under it in the accent color (layered eyebrows).
            face(B, e0 + 0.15, e1 - 0.15, y - 0.16, y, 0.4, R.accent);
            under(B, e0 + 0.15, e1 - 0.15, 0, 0.4, y - 0.16, R.accent, 0.6);
          }
        }
      }
    }
    // Racing stripes under the parapet.
    for (let k = 0; k < R.stripes && !far; k++) {
      const y = h - 0.15 + k * 0.3;
      for (const [e0, e1] of R.fin ? [[crL, finA0], [finA1, w - crR]] : [[crL, w - crR]]) face(B, e0, e1, y, y + 0.14, 0.03, k % 2 ? R.accent2 : R.accent);
    }
    // Color blocking: tinted panels flanking the fin (or the middle bay)
    // from the ground floor to the coping, under the windows and ledges.
    if (R.center) {
      // A matched front's middle bay: its own color from the ground floor
      // up, standing over the parapet (a raised center, a stepped tower).
      const c0 = mid - R.center.w / 2, c1 = mid + R.center.w / 2, up = R.center.up || 0;
      face(B, c0, c1, R.gf, top0 - 0.22, 0.02, R.center.color);
      if (up > 0) {
        box(B, c0, c1, -Math.min(d, 2.5), 0.1, top0 - 0.22, top0 + up, R.center.color);
        if (!far) box(B, c0 - 0.1, c1 + 0.1, 0, 0.2, top0 + up - 0.12, top0 + up + 0.06, R.trim, true);
        // A stepped top: narrower blocks over the raised bay (1 to 3).
        for (let k = 1; k <= (R.center.steps || 0); k++) {
          const hw = ((c1 - c0) / 2) * (1 - k * 0.24), y = top0 + up + (k - 1) * 0.7;
          box(B, mid - hw, mid + hw, -Math.min(d, 2), 0.1, y, y + 0.7, R.center.color);
        }
      }
      // Vertical stripes up the middle bay (2 to 4), in the accent color.
      for (let k = 0; k < (far ? 0 : R.center.stripes || 0); k++) {
        const a = c0 + ((c1 - c0) * (k + 0.5)) / R.center.stripes;
        face(B, a - 0.18, a + 0.18, R.gf + 0.2, top0 + up - 0.2, up > 0 ? 0.11 : 0.03, R.accent);
      }
    } else if (!far && R.style !== 'mediterranean' && R.tint !== false) {
      const tint = typeof R.tint === 'number' ? R.tint : mix(R.body, R.accent, 0.42);
      if (R.fin) {
        face(B, finA0 - 1.0, finA0, R.gf, top0 - 0.22, 0.02, tint);
        face(B, finA1, finA1 + 1.0, R.gf, top0 - 0.22, 0.02, tint);
      } else face(B, mid - Math.min(2.2, bayW * 0.7), mid + Math.min(2.2, bayW * 0.7), R.gf, top0 - 0.22, 0.02, tint);
    }
    // Corner pilasters in the accent color.
    if (!cr && R.style !== 'mediterranean' && !far && R.pilasters !== false) {
      box(B, 0, 0.5, 0, 0.12, R.gf, top0, mix(R.body, R.accent, 0.35));
      box(B, w - 0.5, w, 0, 0.12, R.gf, top0, mix(R.body, R.accent, 0.35));
    }
  }
  // ---- A matched front's corner tower and ground floor color. ----
  if (R.tower) {
    // The end bay in its own color, standing over the parapet as a tower.
    const tw = Math.min(R.tower.w, w * 0.45), t0 = R.tower.side === 'right' ? w - tw : 0, up = R.tower.up || 0;
    face(B, t0, t0 + tw, R.gf, top0 - 0.22, 0.02, R.tower.color);
    if (up > 0) {
      box(B, t0, t0 + tw, -Math.min(d, tw), 0.1, top0 - 0.22, top0 + up, R.tower.color);
      if (!far) box(B, t0 - 0.1, t0 + tw + 0.1, 0, 0.2, top0 + up - 0.12, top0 + up + 0.06, R.trim, true);
    }
  }
  if (R.ground !== undefined && !far) face(B, crL, w - crR, 0, R.gf - 0.1, 0.03, R.ground);
  // ---- Center fin with the vertical sign blade. ----
  const finTop = top0 + (R.fin ? (R.finUp === undefined ? 2.6 : R.finUp) : 0);
  const FB = R.finBody === undefined ? R.trim : R.finBody;
  if (R.fin) {
    box(B, finA0, finA1, -0.4, 0.45, R.gf, finTop, FB);
    // Pylons either side of the fin, a step lower (a matched front).
    if (R.finEdge !== undefined) {
      box(B, finA0 - 0.7, finA0, -0.3, 0.3, R.gf, finTop - 1.2, R.finEdge);
      box(B, finA1, finA1 + 0.7, -0.3, 0.3, R.gf, finTop - 1.2, R.finEdge);
    }
    if (!far && R.finCap !== false) {
      box(B, finMid - R.finW * 0.28, finMid + R.finW * 0.28, -0.3, 0.55, finTop, finTop + 1.1, R.accent);
      if (detail > 0) {
        // A stepped cap and a spire on the fin.
        box(B, finMid - R.finW * 0.16, finMid + R.finW * 0.16, -0.2, 0.4, finTop + 1.1, finTop + 1.5, R.trim);
        box(B, finMid - 0.06, finMid + 0.06, 0.04, 0.16, finTop + 1.5, finTop + 3.1, R.trim);
        box(B, finMid - 0.16, finMid + 0.16, -0.06, 0.26, finTop + 2.2, finTop + 2.5, R.accent2);
      }
    }
    if (!far) {
      // Glass block strip or accent stripes up the fin.
      if (R.glassBlock) {
        const g0 = finMid - R.finW * 0.3, g1 = finMid + R.finW * 0.3, gy0 = R.gf + 0.6, gy1 = h - 0.4;
        if (!R.blade) {
          face(W, g0, g1, gy0, gy1, 0.47, 0xc8f0e8);
          const rows = Math.min(10, Math.max(3, Math.round((gy1 - gy0) / 0.8)));
          if (detail > 0) for (let k = 1; k < rows; k++) face(B, g0, g1, gy0 + ((gy1 - gy0) * k) / rows - 0.03, gy0 + ((gy1 - gy0) * k) / rows + 0.03, 0.49, R.trim, 0.9);
          if (detail > 0) face(B, finMid - 0.03, finMid + 0.03, gy0, gy1, 0.49, R.trim, 0.9);
        }
      } else {
        face(B, finA0 + 0.12, finA0 + 0.3, R.gf + 0.4, finTop - 0.3, 0.47, R.accent);
        face(B, finA1 - 0.3, finA1 - 0.12, R.gf + 0.4, finTop - 0.3, 0.47, R.accent);
      }
    }
    if (N && signs && R.blade && !front.shop) {
      // The blade: the name stacked down the fin.
      const avail = finTop - 0.5 - (R.gf + 0.8);
      const lh = Math.min(R.finW * 0.5 * 1.5, avail / (R.blade.length * 1.27));
      text(N, R.blade, finMid, finTop - 0.4, lh, 0.5, R.neon, true);
      if (detail > 0) {
        if (R.tubes !== false) stroke(N, finA0 + 0.08, R.gf + 0.5, finA0 + 0.08, finTop - 0.15, 0.07, 0.5, R.neon2);
        if (R.tubes !== false) stroke(N, finA1 - 0.08, R.gf + 0.5, finA1 - 0.08, finTop - 0.15, 0.07, 0.5, R.neon2);
      }
    }
  }
  // ---- Ground floor: shop windows with lit interiors, door, porch, awnings. ----
  const pd = R.porchD;
  if (!far) {
    // Base course.
    face(B, cr, w - cr, 0, 0.5, 0.05, mix(R.body, 0x606060, 0.35));
    const shopLit = front.kind === 'hotel' ? 0xffe2b0 : front.kind === 'cafe' ? 0xffd08a : 0xf4f6ff;
    for (let k = 0; k < R.bays; k++) {
      const a0 = a00 + k * bayW + 0.3, a1 = a00 + (k + 1) * bayW - 0.3;
      const isDoor = mid > a00 + k * bayW && mid <= a00 + (k + 1) * bayW;
      if (isDoor) {
        // The door: two glass leaves in a trim frame.
        const d0 = Math.max(a0, mid - 1.1), d1 = Math.min(a1, mid + 1.1);
        face(B, d0 - 0.12, d1 + 0.12, 0.16, 2.75, 0.05, R.trim);
        face(W, d0, (d0 + d1) / 2 - 0.04, 0.2, 2.6, 0.07, shopLit);
        face(W, (d0 + d1) / 2 + 0.04, d1, 0.2, 2.6, 0.07, shopLit);
        continue;
      }
      // A lit shop window with dark shapes of what stands inside.
      face(W, a0, a1, 0.7, R.gf - 0.9, 0.05, shopLit);
      if (detail > 0) {
        const n = Math.max(1, Math.min(3, Math.floor((a1 - a0) / 1.1)));
        for (let i = 0; i < n; i++) {
          const c = a0 + ((a1 - a0) * (i + 0.5)) / n, r = hash(R.winSeed + k * 13, i + 50);
          const sw = 0.22 + r * 0.2, sh = front.kind === 'shop' ? 1.5 + r * 0.25 : 0.7 + r * 0.6;
          face(B, c - sw, c + sw, 0.7, 0.7 + sh, 0.07, front.kind === 'shop' ? [0x503040, 0x304a60, 0x5a4a30][i % 3] : 0x4a3a30, 0.8);
          if (front.kind === 'shop') face(B, c - 0.11, c + 0.11, 0.7 + sh, 0.95 + sh, 0.07, 0x6a5040, 0.8);
        }
        face(B, a0 - 0.08, a1 + 0.08, R.gf - 0.9, R.gf - 0.8, 0.07, R.trim);
      }
    }
  }
  if (R.porch) {
    // The porch: a flat roof on columns over the terrace.
    const y0 = R.gf - 0.45, y1 = R.gf + 0.05;
    box(B, 0.2, w - 0.2, 0, pd, y0, y1, R.trim, true, mix(R.trim, 0x808080, 0.25));
    if (!far) {
      face(B, 0.2, w - 0.2, y0 + 0.14, y0 + 0.3, pd + 0.02, R.accent);
      const cols = Math.max(2, Math.min(R.bays + 1, detail === 0 ? 3 : 6));
      for (let k = 0; k < cols; k++) {
        const c = 0.5 + ((w - 1) * k) / (cols - 1);
        if (Math.abs(c - mid) < 1.2) continue;
        box(B, c - 0.16, c + 0.16, pd - 0.36, pd - 0.04, 0, y0, R.trim);
      }
      if (detail > 0) {
        // A roof terrace on the porch: a pipe rail with posts.
        const ro = pd - 0.12, r0 = 0.35, r1 = w - 0.35;
        face(B, r0, r1, y1 + 0.86, y1 + 0.94, ro, R.trim);
        face(B, r0, r1, y1 + 0.45, y1 + 0.5, ro, R.trim, 0.92);
        under(B, r0, r1, ro - 0.06, ro, y1 + 0.86, R.trim);
        const posts = Math.max(2, Math.min(9, Math.round((r1 - r0) / 1.8) + 1));
        for (let k = 0; k < posts; k++) {
          const c = r0 + ((r1 - r0) * k) / (posts - 1);
          face(B, c - 0.04, c + 0.04, y1, y1 + 0.94, ro + 0.01, R.trim);
        }
        left(B, r0, 0.1, ro, y1 + 0.86, y1 + 0.94, R.trim);
        right(B, r1, 0.1, ro, y1 + 0.86, y1 + 0.94, R.trim);
      }
    }
  }
  if (R.awnings) {
    // Sloped awnings over the bays (or one across the porch front).
    const ay = R.porch ? R.gf - 0.45 : R.gf - 0.35, ao = R.porch ? pd : 0.05, drop = 0.75, out = 1.25;
    const n = far ? 1 : R.bays;
    for (let k = 0; k < n; k++) {
      const a0 = far ? a00 : a00 + k * bayW + 0.15, a1 = far ? w - a00 : a00 + (k + 1) * bayW - 0.15;
      const col = R.awningStripe && k % 2 ? 0xf4f0e4 : R.awning;
      lq(B, a0, ao + out, ay - drop, a1, ao + out, ay - drop, a1, ao, ay, a0, ao, ay, col);
      if (!far) {
        lq(B, a0, ao + out, ay - drop - 0.22, a1, ao + out, ay - drop - 0.22, a1, ao + out, ay - drop, a0, ao + out, ay - drop, col, 0.85);
        lq(B, a0, ao, ay - drop, a1, ao, ay - drop, a1, ao + out, ay - drop, a0, ao + out, ay - drop, col, 0.5); // underside
        if (detail > 0) {
          ltri(B, a0, ao, ay - drop, a0, ao + out, ay - drop, a0, ao, ay, col, 0.75);
          ltri(B, a1, ao + out, ay - drop, a1, ao, ay - drop, a1, ao, ay, col, 0.8);
        }
      }
    }
  }
  // ---- The sign: the name in neon letters, and tubes along the lines of the face. ----
  if (N) {
    const nameLen = front.name.length;
    const signOnPorch = R.porch && pd >= 1.5;
    const availW = (R.fin && !signOnPorch ? Math.min(finA0 - a00, 9) : w - 2 * a00 - 1) * 0.92;
    const lh = Math.max(0.35, Math.min(signOnPorch ? 0.8 : 1.05, availW / (nameLen * 0.667 + (nameLen - 1) * 0.267) * 1));
    if (front.shop || !signs) {
      // A walk-in place (world/sbplaces.js): the shop's own board over the door is the one name here.
    } else if (signOnPorch) {
      // On the porch roof edge, standing letters.
      text(N, front.name, mid, R.gf + 0.16 + (detail > 0 ? lh * 0.25 : 0), lh, pd - 0.05, R.neon, false, true);
    } else if (R.fin) {
      // Left of the fin, under the parapet stripes.
      const l2 = Math.min(lh, 0.75);
      text(N, front.name, (a00 + finA0) / 2, R.gf + 0.2 + (detail > 0 ? l2 * 0.25 : 0), l2, 0.09, R.neon, false, true);
    } else {
      text(N, front.name, mid, Math.max(R.gf + 0.2, top0 - 0.35 - lh - (R.style === 'mediterranean' ? 0.5 : 0)), lh, 0.09, R.neon, false, true);
    }
    // Tubes: the parapet outlined (top and both edges), the crown steps,
    // the eyebrows, and round the door.
    if (R.tubes !== false) tube(N, cr + 0.1, top0 - 0.32, w - cr - 0.1, top0 - 0.32, 0.1, 0.22, R.neon2);
    if (detail > 0 && R.tubes !== false) {
      if (R.style !== 'mediterranean') {
        tube(N, cr + 0.1, R.gf + 0.1, cr + 0.1, top0 - 0.32, 0.08, 0.22, R.neon2);
        tube(N, w - cr - 0.1, R.gf + 0.1, w - cr - 0.1, top0 - 0.32, 0.08, 0.22, R.neon2);
      }
      if (crown) {
        // Each step of the ziggurat crown traced in the second color.
        const sw = Math.min(w * 0.5, 9);
        for (let k = 0; k < 3; k++) {
          const hw = sw * (0.5 - k * 0.13) - 0.08, y = top0 + k * 0.55 + 0.5;
          tube(N, mid - hw, y, mid + hw, y, 0.08, 0.17, k % 2 ? R.neon2 : R.neon);
        }
      }
      if (R.fin) tube(N, finA0 + 0.08, finTop - 0.15, finA1 - 0.08, finTop - 0.15, 0.07, 0.5, R.neon2);
      if (R.eyebrows === 'band') {
        // A tube under the lip of every eyebrow, the colors alternating.
        for (let f = 0; f < R.floors; f++) {
          const y = R.gf + f * fh + fh * 0.8 + 0.17, col = f % 2 ? R.neon : R.neon2;
          if (R.fin) {
            tube(N, cr * 0.4 + 0.15, y, finA0 - 0.1, y, 0.06, 0.74, col);
            tube(N, finA1 + 0.1, y, w - cr * 0.4 - 0.15, y, 0.06, 0.74, col);
          } else tube(N, cr * 0.4 + 0.15, y, w - cr * 0.4 - 0.15, y, 0.06, 0.74, col);
        }
      } else if (R.eyebrows === 'each' && R.floors > 0) {
        const y = R.gf + (R.floors - 1) * fh + fh * 0.8 + 0.12;
        tube(N, a00, y, w - a00, y, 0.06, 0.64, R.neon);
      }
      if (R.style === 'streamline' && !R.fin) tube(N, cr + 0.1, top0 - 0.6, w - cr - 0.1, top0 - 0.6, 0.06, 0.22, R.neon);
      if (!R.porch) {
        stroke(N, mid - 1.3, 0.3, mid - 1.3, 2.85, 0.06, 0.09, R.neon);
        stroke(N, mid + 1.3, 0.3, mid + 1.3, 2.85, 0.06, 0.09, R.neon);
        stroke(N, mid - 1.3, 2.85, mid + 1.3, 2.85, 0.06, 0.09, R.neon);
      } else tube(N, 0.3, R.gf - 0.4, w - 0.3, R.gf - 0.4, 0.06, pd + 0.03, R.neon2);
    }
  }
  // ---- Tall piers up the face and past the roof line, each with a cap
  // (world/sbmatch.js `piers`): the vertical fins of a real front. ----
  if (R.piers) {
    const PR = R.piers, n = PR.n || 3, pw = PR.w || 0.9, span = w * (PR.span || 0.36), col = PR.color === undefined ? R.body : PR.color;
    const yTop = top0 + (PR.up || 1.2);
    for (let k = 0; k < n; k++) {
      const c = mid + (n > 1 ? (k / (n - 1) - 0.5) * span : 0);
      box(B, c - pw / 2, c + pw / 2, 0, 0.55, R.gf, yTop, col);
      if (!far) box(B, c - pw / 2 - 0.12, c + pw / 2 + 0.12, 0, 0.7, yTop, yTop + 0.3, R.trim);
    }
  }
  // ---- A matched front's street level: the low wall along the sidewalk,
  // the store beside the building, a hedge (world/sbmatch.js `court`). ----
  if (R.court && !far) {
    const C = R.court, wo = front.gap - front.sidewalk - 0.35;
    const AX = C.annex || null;
    // The store beside the building: one low storey flush with the face,
    // a glass front, a roof terrace with a rail.
    let x0 = 0, x1 = w;
    if (AX) {
      const a0 = annexStart(AX, w), a1 = a0 + AX.w, ah = AX.h || 4, ad = annexDepth(AX);
      x0 = Math.min(x0, a0); x1 = Math.max(x1, a1);
      face(B, a0, a1, 0, ah, 0, AX.color);
      left(B, a0, -ad, 0, 0, ah, AX.color);
      right(B, a1, -ad, 0, 0, ah, AX.color);
      top(B, a0, a1, -ad, 0, ah, mix(AX.color, 0x808080, 0.25), 1.05);
      face(W, a0 + 0.5, a1 - 0.5, 0.5, ah - 0.9, 0.04, front.kind === 'hotel' ? 0xffe2b0 : 0xf4f6ff);
      face(B, a0, a1, ah - 0.25, ah + 0.05, 0.12, R.trim);
      if (detail > 0) {
        const n = Math.max(2, Math.round(AX.w / 2.6));
        for (let k = 1; k < n; k++) face(B, a0 + (AX.w * k) / n - 0.05, a0 + (AX.w * k) / n + 0.05, 0.5, ah - 0.9, 0.06, R.trim);
        if (AX.terrace !== false) {
          face(B, a0 + 0.1, a1 - 0.1, ah + 0.9, ah + 0.98, -0.1, R.trim);
          for (let k = 0; k <= n; k++) face(B, a0 + 0.1 + ((AX.w - 0.2) * k) / n - 0.04, a0 + 0.1 + ((AX.w - 0.2) * k) / n + 0.04, ah, ah + 0.98, -0.09, R.trim);
        }
      }
    }
    // Wide steps up to the door, a slab narrower than the last each time.
    if (C.steps && detail > 0) {
      const n = Math.min(4, C.steps), so = R.porch ? R.porchD : 0.3;
      for (let k = 0; k < n; k++) box(B, mid - 1.6 - k * 0.2, mid + 1.6 + k * 0.2, so, so + 0.34 * (k + 1), 0.14, 0.14 + 0.13 * (n - k), C.stepColor === undefined ? 0xd9d4c8 : C.stepColor);
    }
    // One long canopy over the forecourt on thin posts.
    if (C.canopy) {
      const K = C.canopy, ky = K.h || 3.2, kd = Math.min(K.d || 4, Math.max(1.5, wo - 0.2));
      box(B, 0.3, w - 0.3, 0.05, kd, ky, ky + 0.16, K.color, true, K.color);
      face(B, 0.3, w - 0.3, ky - 0.4, ky, kd, K.color, 0.9);
      if (detail > 0) {
        const n = Math.max(2, Math.round(w / 5));
        for (let k = 0; k <= n; k++) { const c = 0.4 + ((w - 0.8) * k) / n; if (Math.abs(c - mid) > 0.8) face(B, c - 0.05, c + 0.05, 0.14, ky, kd - 0.1, 0x55585c); }
      }
    }
    if (C.wall && wo > 1.6) {
      const WL = C.wall, wh = WL.h || 0.9, col = WL.color === undefined ? R.trim : WL.color, th = 0.28;
      const style = WL.style || 'plain';
      // The wall along the sidewalk edge, open at the door path.
      const yb = 0.14, yt = yb + wh;
      for (const [e0, e1] of [[x0 + 0.2, mid - 1.5], [mid + 1.5, x1 - 0.2]]) {
        if (e1 - e0 < 1) continue;
        if (style === 'plain') box(B, e0, e1, wo - th, wo, yb, yt, col);
        else if (style === 'rail' || style === 'lattice') {
          // Posts and rails: a pipe or timber rail, or (lattice) a tall garden fence.
          const rails = style === 'lattice' ? 4 : 2, sp = style === 'lattice' ? 0.9 : 1.7;
          box(B, e0, e1, wo - 0.1, wo, yt - 0.09, yt, col);
          if (detail > 0) {
            for (let k = 1; k < rails; k++) face(B, e0, e1, yb + (wh * k) / rails - 0.04, yb + (wh * k) / rails + 0.04, wo - 0.02, col);
            const n = Math.max(1, Math.round((e1 - e0) / sp));
            for (let k = 0; k <= n; k++) { const c = e0 + ((e1 - e0) * k) / n; face(B, c - 0.06, c + 0.06, yb, yt, wo, col); }
          }
        } else {
          // A base under a coping, piers between: a concrete fence of openings
          // (pierced: narrow slots; arches: wide bays with haunches).
          const base = Math.min(0.38, wh * 0.35), sp = style === 'pierced' ? 0.8 : 2.2, pw = style === 'pierced' ? 0.24 : 0.2;
          box(B, e0, e1, wo - th, wo, yb, yb + base, col);
          box(B, e0, e1, wo - th - 0.04, wo + 0.04, yt - 0.14, yt, col);
          if (detail > 0) {
            const n = Math.max(1, Math.min(9, Math.round((e1 - e0) / sp)));
            for (let k = 0; k <= n; k++) {
              const c = e0 + ((e1 - e0) * k) / n;
              face(B, Math.max(e0, c - pw), Math.min(e1, c + pw), yb + base, yt - 0.14, wo, col);
              if (style === 'arches' && k < n) {
                const c1 = e0 + ((e1 - e0) * (k + 1)) / n, hh = Math.min(0.3, wh * 0.3), hw = Math.min(0.5, (c1 - c) * 0.25);
                ltri(B, c + pw, wo, yt - 0.14 - hh, c + pw + hw, wo, yt - 0.14, c + pw, wo, yt - 0.14, col);
                ltri(B, c1 - pw - hw, wo, yt - 0.14, c1 - pw, wo, yt - 0.14 - hh, c1 - pw, wo, yt - 0.14, col);
              }
            }
          }
        }
        // End piers with a ball on top (a balustrade's urns).
        if (WL.urns && detail > 0) {
          const c = e1 < mid ? e1 - 0.25 : e0 + 0.25; // the pier beside the door path
          face(B, c - 0.25, c + 0.25, yb, yt + 0.12, wo + 0.06, col);
          box(B, c - 0.16, c + 0.16, wo - th * 0.5 - 0.16, wo - th * 0.5 + 0.16, yt + 0.12, yt + 0.5, WL.urn === undefined ? col : WL.urn);
        }
      }
      // A round opening standing on the wall (a ring gate beside the door).
      if (WL.ring && detail > 0) {
        const rc = Math.max(x0 + 2, Math.min(x1 - 2, x0 + (x1 - x0) * WL.ring)), r1 = WL.ringR || 1.3, r0 = r1 * 0.68, cy = 0.14 + r1;
        const n = 10;
        for (let i = 0; i < n; i++) {
          const p0 = (i / n) * 2 * Math.PI, p1 = ((i + 1) / n) * 2 * Math.PI;
          lq(B, rc + Math.cos(p0) * r0, wo, cy + Math.sin(p0) * r0, rc + Math.cos(p0) * r1, wo, cy + Math.sin(p0) * r1, rc + Math.cos(p1) * r1, wo, cy + Math.sin(p1) * r1, rc + Math.cos(p1) * r0, wo, cy + Math.sin(p1) * r0, col);
          lq(B, rc + Math.cos(p0) * r1, wo, cy + Math.sin(p0) * r1, rc + Math.cos(p0) * r1, wo - th, cy + Math.sin(p0) * r1, rc + Math.cos(p1) * r1, wo - th, cy + Math.sin(p1) * r1, rc + Math.cos(p1) * r1, wo, cy + Math.sin(p1) * r1, col, 0.85);
        }
      }
      // A clipped hedge behind the wall.
      if (C.hedge) for (const [e0, e1] of [[x0 + 0.4, mid - 1.7], [mid + 1.7, x1 - 0.4]]) if (e1 - e0 > 1) box(B, e0, e1, wo - th - 0.75, wo - th - 0.05, 0.14, 0.14 + Math.min(1.1, wh + 0.2), 0x3f7a3a, false, 0x4a8a44);
    }
  }
  // ---- Cafe tables, chairs and umbrellas. ----
  if (!far) {
    const GY = 0.16;
    for (const t of front.tables) {
      const { a, o } = t;
      // Table: a square top; one post carries the table and the umbrella.
      box(B, a - 0.42, a + 0.42, o - 0.42, o + 0.42, GY + 0.7, GY + 0.76, 0xe8e2d4, false, 0xf4efe2);
      const big = R.court && R.court.bigUmbrellas, uy = GY + (big ? 2.4 : 2.15), ur = big ? 1.9 : 1.25, peak = uy + (big ? 0.75 : 0.45);
      lq(B, a - 0.04, o, GY, a + 0.04, o, GY, a + 0.04, o, uy, a - 0.04, o, uy, 0x55585c);
      lq(B, a, o - 0.04, GY, a, o + 0.04, GY, a, o + 0.04, uy, a, o - 0.04, uy, 0x55585c, 0.85);
      // Umbrella: a low four-sided canopy with a scalloped valance.
      ltri(B, a - ur, o + ur, uy, a + ur, o + ur, uy, a, o, peak, t.color);
      ltri(B, a + ur, o + ur, uy, a + ur, o - ur, uy, a, o, peak, t.color, 0.9);
      ltri(B, a + ur, o - ur, uy, a - ur, o - ur, uy, a, o, peak, t.color, 0.8);
      ltri(B, a - ur, o - ur, uy, a - ur, o + ur, uy, a, o, peak, t.color, 0.88);
      under(B, a - ur, a + ur, o - ur, o + ur, uy, t.color, 0.55);
      if (detail === 0) continue;
      lq(B, a - ur, o + ur, uy - 0.2, a + ur, o + ur, uy - 0.2, a + ur, o + ur, uy, a - ur, o + ur, uy, 0xf4f0e4, 0.95);
      // Two bistro chairs, one each side along the face: a seat on a leg and a back.
      for (const sd of [-1, 1]) {
        const c = a + sd * 0.85;
        box(B, c - 0.21, c + 0.21, o - 0.21, o + 0.21, GY + 0.4, GY + 0.45, 0x8a6a48, false, 0xa07a50);
        lq(B, c - 0.04, o, GY, c + 0.04, o, GY, c + 0.04, o, GY + 0.4, c - 0.04, o, GY + 0.4, 0x55585c);
        const bk = c + sd * 0.19;
        lq(B, bk, sd > 0 ? o - 0.2 : o + 0.2, GY + 0.45, bk, sd > 0 ? o + 0.2 : o - 0.2, GY + 0.45, bk, sd > 0 ? o + 0.2 : o - 0.2, GY + 0.92, bk, sd > 0 ? o - 0.2 : o + 0.2, GY + 0.92, 0x8a6a48, 0.9);
      }
    }
  }
}

/**
 * The far look of a front's neon: its parapet outlined (the top and both
 * edges) in a thicker tube, so the strip still glows down the street past
 * the near radius. 6 triangles into one builder (quad as MeshBuilder's).
 */
export function emitOutline(front, b) {
  const { ox, oz, tx, tz, nx, nz, w, h, recipe: R } = front;
  if (!R || R.tubes === false) return;
  const top0 = h + R.parapet, y0 = R.style === 'mediterranean' ? top0 - 0.7 : R.gf, th = 0.2, o = 0.24, y1 = top0 - 0.3;
  const P = (a, y, i) => { _op[i * 3] = ox + tx * a + nx * o; _op[i * 3 + 1] = y; _op[i * 3 + 2] = oz + tz * a + nz * o; };
  const q = (a0, ya, a1, yb, color) => {
    P(a0, ya, 0); P(a1, ya, 1); P(a1, yb, 2); P(a0, yb, 3);
    b.quad(_op[0], _op[1], _op[2], _op[3], _op[4], _op[5], _op[6], _op[7], _op[8], _op[9], _op[10], _op[11], color, nx, 0, nz);
  };
  q(0.1, y1 - th / 2, w - 0.1, y1 + th / 2, R.neon2);
  q(0.1 - th / 2, y0, 0.1 + th / 2, y1, R.neon2);
  q(w - 0.1 - th / 2, y0, w - 0.1 + th / 2, y1, R.neon2);
}
const _op = new Float64Array(12);

/** A sink that only counts (tests, budgets): { body, win, neon, glow, tris() }. */
export function countSink() {
  const mk = () => ({ q: 0, t: 0, bad: 0, quad(...v) { this.q++; if (!v.every(Number.isFinite)) this.bad++; }, tri(...v) { this.t++; if (!v.every(Number.isFinite)) this.bad++; } });
  const s = { body: mk(), win: mk(), neon: mk(), glow: mk() };
  s.tris = () => (s.body.q + s.win.q + s.neon.q + s.glow.q) * 2 + s.body.t + s.win.t + s.neon.t + s.glow.t;
  s.bad = () => s.body.bad + s.win.bad + s.neon.bad + s.glow.bad;
  return s;
}
