// South Beach district styles (docs/DESIGN_SB.md "District styles"): one
// table for what a block may look like, read by the building style step
// (world/miami.js), the Ocean Drive fronts (world/sbfronts.js), the street
// tree pass and test/sbstyle.test.js. Pure: no three.js, no DOM.
//
// Per district:
//   styles    facade styles a building may get (render/buildings.js), by weight
//   palette   wall colors
//   maxH      m, the tallest a building may stand (taller map heights are cut)
//   floors    the usual range, for the guide
//   sign      the sign style        tree   the street tree ('palm' or 'tree')
//   furniture, lighting              words for the guide and the picture check
import { STRIP_BOX } from './sbbeach.js';
import { realHeight, tagStyle, tagWall } from './buildlook.js';

// The styles reach STYLE_PAD m past the strip box: the slice builds that
// much town round its crop as a backdrop, and it wears the same clothes.
export const STYLE_PAD = 500;
const inStyleBox = (x, z) => x >= STRIP_BOX.x0 - STYLE_PAD && x <= STRIP_BOX.x1 + STYLE_PAD && z >= STRIP_BOX.z0 - STYLE_PAD && z <= STRIP_BOX.z1 + STYLE_PAD;
// North of the style box (2026-12-06: the South Beach slice reaches
// Mid-Beach, about 47th Street): the north rows (NORTH_RULES below) dress
// every building north of the style box, but only in a build that reaches
// the map data's north strip (city.sbNorth: the South Beach slice). The
// Beach preview and the whole box keep their old look there (previews,
// no work on them, their pins stay).
export const NORTH_BOX = { x0: STRIP_BOX.x0 - STYLE_PAD, z0: -5600, x1: STRIP_BOX.x1 + 1300, z1: STRIP_BOX.z0 - STYLE_PAD };
const inNorthBox = (x, z) => x >= NORTH_BOX.x0 && x <= NORTH_BOX.x1 && z >= NORTH_BOX.z0 && z < NORTH_BOX.z1;
// West of the style and north boxes (2026-12-10: the South Beach slice
// reaches the real Biscayne Bay shore): the west rows (WEST rules below)
// dress West Avenue, Sunset Harbor, Belle Isle and the Sunset Islands, in a
// build that reaches past the style box (city.sbWest: the slice). The
// Beach preview and the whole box keep their old look there.
export const WEST_BOX = { x0: 2900, z0: NORTH_BOX.z0, x1: STRIP_BOX.x0 - STYLE_PAD, z1: STRIP_BOX.z1 + STYLE_PAD };
const inWestBox = (x, z) => x >= WEST_BOX.x0 && x < WEST_BOX.x1 && z >= WEST_BOX.z0 && z <= WEST_BOX.z1;
/** True where a styled point takes the west rows (the bay side). */
export const sbWestAt = (city, x, z) => !!city.sbWest && inWestBox(x, z);
// South of the style and west boxes (2026-12-13: the South Beach slice
// reaches South Pointe and the MacArthur Causeway): the south row dresses
// South of Fifth and South Pointe, in the same builds as the west rows
// (city.sbWest: the slice). The Beach preview and the whole box keep their
// old look there.
export const SOUTH_BOX = { x0: WEST_BOX.x0, z0: STRIP_BOX.z1 + STYLE_PAD, x1: NORTH_BOX.x1, z1: 2600 };
const inSouthBox = (x, z) => x >= SOUTH_BOX.x0 && x <= SOUTH_BOX.x1 && z > SOUTH_BOX.z0 && z <= SOUTH_BOX.z1;
/** True where a styled point takes the south row (South Pointe). */
export const sbSouthAt = (city, x, z) => !!city.sbWest && inSouthBox(x, z);
const styled = (city, x, z) => inStyleBox(x, z) || (!!city.sbNorth && inNorthBox(x, z)) || sbWestAt(city, x, z) || sbSouthAt(city, x, z);
/** True where the district rules dress the place (the style box, and the north box in a build that reaches it). */
export const sbStyled = styled;
/** True where a styled point takes the north rows (Mid-Beach). */
export const sbNorthAt = (city, x, z) => !!city.sbNorth && inNorthBox(x, z);

// (Pastels and the district's white and cream: about a quarter of the
// real Ocean Drive hotels are white with pastel trim.)
const DECO_PASTEL = [0xf6c9c0, 0xf9e2a8, 0xbfe3dc, 0xc9d8f2, 0xf4d3e2, 0xd9efc2, 0xfbe9d0, 0xcfeef5, 0xe7d2f0, 0xfad7b0, 0xf2f0e6, 0xbde0c8, 0xfbf8f0, 0xf7f1e3];
export const SB_DISTRICTS = {
  oceandrive: {
    name: 'Ocean Drive Art Deco strip', styles: ['stucco'], palette: DECO_PASTEL, maxH: 22, floors: [3, 5],
    fronts: ['stepped', 'streamline', 'mediterranean'],
    neon: [0xff3a8c, 0x2ee6ff, 0x59ff9a, 0xffb02e, 0xff5a3a, 0xb46aff, 0xfff06a, 0x4a9cff],
    sign: 'neon name on the parapet, a vertical blade sign, striped awnings', tree: 'palm',
    furniture: 'cafe tables and umbrellas on the forecourt, low porch walls', lighting: 'neon tubes, warm windows, low street lamps',
  },
  lummus: {
    name: 'Beach and Lummus Park', styles: ['stucco'], palette: [0xf2f0e6, 0xbfe3dc, 0xf6c9c0, 0xf9e2a8], maxH: 12, floors: [1, 2],
    fronts: ['stepped', 'streamline', 'mediterranean'],
    sign: 'painted board', tree: 'palm',
    furniture: 'lifeguard towers, benches on the promenade, umbrellas and lounge chairs near the water', lighting: 'promenade lamps every 130 ft',
  },
  collins: {
    name: 'Collins Avenue hotels', styles: ['stucco'], palette: [0xf7efe0, 0xf2f0e6, 0xfbe9d0, 0xcfeef5, 0xf4d3e2, 0xe9e2d0, 0xbfe3dc], maxH: 40, floors: [3, 10],
    sign: 'blade sign and a name over the door', tree: 'palm',
    furniture: 'planters, valet stands, bike racks', lighting: 'street lamps, lit lobbies',
  },
  oceanfront: {
    name: 'Oceanfront hotels and condo mid-rises', styles: ['stucco'], fronts: ['stepped', 'streamline', 'mediterranean'], palette: [0xf7f4ec, 0xf2f0e6, 0xe9eef2, 0xfbe9d0, 0xdfeaf0], maxH: 60, floors: [8, 17],
    sign: 'name on the porte cochere', tree: 'palm',
    furniture: 'hedged drives, pool decks toward the beach', lighting: 'uplit palms, lit balconies',
  },
  washington: {
    name: 'Washington Avenue shops', styles: ['stucco'], palette: [0xf2e2c4, 0xf5c9a8, 0xa8dcd4, 0xf7efe0, 0xf0b9a0, 0xc8e4f0, 0xe6d9c3], maxH: 20, floors: [1, 4],
    sign: 'shop boards and awnings', tree: 'palm',
    furniture: 'bus shelters, bins, bike racks, meters', lighting: 'street lamps, lit shop windows',
  },
  lincoln: {
    name: 'Lincoln Road low shops', styles: ['stucco'], palette: [0xfffaf0, 0xf2f0e6, 0xf7efe0, 0xfbe9d0, 0xcfeef5, 0xf6c9c0], maxH: 18, floors: [1, 3],
    sign: 'flat shop boards, no blades over the walk', tree: 'palm',
    furniture: 'planters, benches, cafe umbrellas on the walk', lighting: 'low lamps, lit shop windows, neon round the shop doors',
    // Neon tubes on the shop fronts along the mall (world/sbkit.js shopNeon).
    neon: [0xff3a8c, 0x2ee6ff, 0xb46aff, 0xfff06a, 0x59ff9a, 0xffb02e],
  },
  espanola: {
    name: 'Espanola Way', styles: ['stucco'], palette: [0xf5c9a8, 0xf0b9a0, 0xf2d0a0, 0xfbe9d0, 0xe8b89a], maxH: 14, floors: [2, 3],
    sign: 'small hanging boards', tree: 'tree',
    furniture: 'cafe tables, planters', lighting: 'string lights, lanterns',
  },
  flamingo: {
    name: 'Flamingo Park apartments', styles: ['stucco'], palette: [0xe6d9c3, 0xd9b99b, 0xc9d6c2, 0xe3c7b4, 0xbfd0dc, 0xf0e4d0, 0xf7efe0, 0xf6c9c0], maxH: 34, floors: [2, 4],
    sign: 'house name by the door, no shop signs', tree: 'tree',
    furniture: 'low walls and hedges, parked cars at the curb', lighting: 'street lamps under the trees',
  },
  fifth: {
    name: '5th Street gateway', styles: ['stucco', 'stucco', 'office'], palette: [0xf7efe0, 0xf2e2c4, 0xc8e4f0, 0xe9e2d0, 0xfbe9d0], maxH: 36, floors: [2, 8],
    sign: 'shop boards, chain signs', tree: 'palm',
    furniture: 'bus shelters, signals, bins', lighting: 'tall street lamps',
  },
  citycenter: {
    name: 'City Center and Convention Center', styles: ['stucco', 'office', 'office', 'glass'], palette: [0xf2f0e6, 0xe9e2d0, 0xdfe6ea, 0xc9d8e2, 0xf7efe0], maxH: 60, floors: [2, 14],
    sign: 'civic names in metal letters', tree: 'palm',
    furniture: 'plazas, flag poles, bollards', lighting: 'tall street lamps, lit plazas',
  },
  // The north rows (Mid-Beach, 2026-12-06): east of Collins Avenue the
  // oceanfront row above; between Collins and Indian Creek the Collins row.
  arthurgodfrey: {
    name: '41st Street shops', styles: ['stucco'], palette: [0xf7efe0, 0xf2e2c4, 0xfbe9d0, 0xe9e2d0, 0xcfeef5, 0xf5c9a8], maxH: 24, floors: [1, 5],
    sign: 'shop boards and awnings, a few blade signs', tree: 'palm',
    furniture: 'bus shelters, bike racks, cafe tables on the walk', lighting: 'street lamps, lit shop windows',
  },
  midbeachhomes: {
    name: 'Mid-Beach homes and garden apartments', styles: ['stucco'], palette: [0xf7f4ec, 0xf2f0e6, 0xfbe9d0, 0xf4d3e2, 0xdfeaf0, 0xe9e2d0, 0xd9efc2], maxH: 16, floors: [1, 3],
    sign: 'house numbers on the gate, no shop signs', tree: 'tree',
    furniture: 'hedges, low walls and gates, cars in the drives', lighting: 'street lamps under the trees',
  },
  // The west rows (the bay side, 2026-12-10): West Avenue and Sunset
  // Harbor, then the islands in the bay.
  westave: {
    name: 'West Avenue towers and Sunset Harbor', styles: ['stucco'], palette: [0xf7f4ec, 0xf2f0e6, 0xfbf8f0, 0xe9eef2, 0xfbe9d0, 0xdfeaf0, 0xcfeef5], maxH: 60, floors: [3, 16],
    sign: 'names on the canopies, shop boards on Purdy Avenue', tree: 'palm',
    furniture: 'hedged drives, bike racks, cafe tables at Sunset Harbor', lighting: 'street lamps, lit lobbies and balconies over the bay',
  },
  bayhomes: {
    name: 'Belle Isle and the Sunset Islands', styles: ['stucco'], palette: [0xf7f4ec, 0xf2f0e6, 0xfbe9d0, 0xf4d3e2, 0xdfeaf0, 0xe9e2d0, 0xf6c9c0], maxH: 40, floors: [1, 3],
    sign: 'house numbers on the gate, no shop signs', tree: 'palm',
    furniture: 'hedges, gates and walls, boats at the back docks', lighting: 'street lamps under the palms',
  },
  // The south row (2026-12-13): South of Fifth and South Pointe, white and
  // cream condo towers over the park, the pier and the cut.
  southpointe: {
    name: 'South Pointe towers and South of Fifth', styles: ['stucco'], palette: [0xf7f4ec, 0xf2f0e6, 0xfbf8f0, 0xfbe9d0, 0xe9eef2, 0xcfeef5, 0xf6c9c0], maxH: 60, floors: [2, 16],
    sign: 'names on the canopies, restaurant boards by the park', tree: 'palm',
    furniture: 'hedged drives, cafe tables, benches along the park walk', lighting: 'street lamps under the palms, lit lobbies',
  },
};
export const SB_DISTRICT_IDS = Object.keys(SB_DISTRICTS);

// The part of segment a-b inside STRIP_BOX (Liang-Barsky), into OUT as
// [ax, az, bx, bz]; false when none. The districts are a rule of the
// place: the slice (roads cut at its crop) and the whole map (the same
// roads running on) must read the same lines, so only what lies in the
// box is read.
const OUT = [0, 0, 0, 0];
function clip(ax, az, bx, bz, B = STRIP_BOX) {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dz = bz - az;
  for (let k = 0; k < 4; k++) {
    const p = k === 0 ? -dx : k === 1 ? dx : k === 2 ? -dz : dz;
    const q = k === 0 ? ax - B.x0 : k === 1 ? B.x1 - ax : k === 2 ? az - B.z0 : B.z1 - az;
    if (p === 0) { if (q < 0) return false; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
  }
  OUT[0] = ax + dx * t0; OUT[1] = az + dz * t0; OUT[2] = ax + dx * t1; OUT[3] = az + dz * t1;
  return true;
}
// x of a named street at z (its points in the box sorted by z, the ends held).
function streetLine(city, name, B = STRIP_BOX) {
  const pts = [];
  for (const e of city.edges) {
    if (e.name !== name) continue;
    const a = city.nodes[e.a], b = city.nodes[e.b];
    if (!clip(a.x, a.z, b.x, b.z, B)) continue;
    pts.push([OUT[1], OUT[0]], [OUT[3], OUT[2]]);
  }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return (z) => {
    if (!pts.length) return NaN;
    if (z <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) {
      if (z <= pts[i][0]) {
        const a = pts[i - 1], b = pts[i], t = b[0] - a[0] > 0.01 ? (z - a[0]) / (b[0] - a[0]) : 0;
        return a[1] + (b[1] - a[1]) * t;
      }
    }
    return pts[pts.length - 1][1];
  };
}
// z of a named cross street: the mean along its length inside the box,
// to the nearest meter.
function streetZ(city, name) {
  let s = 0, n = 0;
  for (const e of city.edges) {
    if (e.name !== name) continue;
    const a = city.nodes[e.a], b = city.nodes[e.b];
    if (!clip(a.x, a.z, b.x, b.z)) continue;
    const l = Math.hypot(OUT[2] - OUT[0], OUT[3] - OUT[1]);
    s += ((OUT[1] + OUT[3]) / 2) * l; n += l;
  }
  return n ? Math.round(s / n) : NaN;
}

/**
 * The district of a point: (x, z) -> an id of SB_DISTRICTS. The rules, in
 * order (z grows south):
 *   5th Street and south, from its north side half block, west of the
 *   Ocean Drive blocks                    fifth
 *   in the beach strip                    lummus
 *   east of Ocean Drive, or east of Collins north of Ocean Drive's end   oceanfront
 *   the east half of the Collins to Ocean Drive blocks                   oceandrive
 *   within 55 m of Lincoln Road, west of Collins                         lincoln
 *   east of the middle of the Washington to Collins blocks               collins
 *   north of Lincoln Road                 citycenter
 *   within 30 m of Espanola Way, west of Washington                      espanola
 *   within 55 m of Washington Avenue      washington
 *   the rest (west)                       flamingo
 */
export function sbDistricts(city) {
  const south = southDistricts(city);
  const north = city.sbNorth ? northDistricts(city) : null;
  const west = city.sbWest ? westDistricts(city) : null;
  if (!north && !west) return south;
  return (x, z) => (west && inWestBox(x, z) ? west(x, z) : west && inSouthBox(x, z) ? 'southpointe' : north && inNorthBox(x, z) ? north(x, z) : south(x, z));
}

/**
 * The west rows (z grows south), west of the style and north boxes in a
 * build that reaches them:
 *   north of Dade Boulevard (the Sunset Islands)              bayhomes
 *   110 m or more west of West Avenue (Belle Isle, the bay)    bayhomes
 *   the rest (West Avenue, Sunset Harbor, Alton Road)          westave
 */
function westDistricts(city) {
  const wa = streetLine(city, 'West Avenue', WEST_BOX);
  return (x, z) => {
    if (z < -1750) return 'bayhomes';
    const xw = wa(z);
    if (Number.isFinite(xw) && x < xw - 110) return 'bayhomes';
    return 'westave';
  };
}

/**
 * The north rows (z grows south), north of the style box in a build that
 * reaches the north strip:
 *   east of Collins Avenue                                  oceanfront
 *   within 60 m of 41st Street, 60 m or more west of Collins  arthurgodfrey
 *   within 130 m west of Collins (to Indian Creek)          collins
 *   the rest (west of the creek)                            midbeachhomes
 */
function northDistricts(city) {
  const co = streetLine(city, 'Collins Avenue', NORTH_BOX);
  const seg = [];
  for (const e of city.edges) {
    if (e.name !== '41st Street') continue;
    const a = city.nodes[e.a], b = city.nodes[e.b];
    seg.push(a.x, a.z, b.x, b.z);
  }
  const near41 = (x, z, r) => {
    for (let i = 0; i < seg.length; i += 4) {
      const sx = seg[i + 2] - seg[i], sz = seg[i + 3] - seg[i + 1], l2 = sx * sx + sz * sz || 1;
      const t = Math.max(0, Math.min(1, ((x - seg[i]) * sx + (z - seg[i + 1]) * sz) / l2));
      const dx = seg[i] + sx * t - x, dz = seg[i + 1] + sz * t - z;
      if (dx * dx + dz * dz < r * r) return true;
    }
    return false;
  };
  return (x, z) => {
    const xc = co(z);
    if (x > xc) return 'oceanfront';
    if (x < xc - 60 && near41(x, z, 60)) return 'arthurgodfrey';
    if (x > xc - 130) return 'collins';
    return 'midbeachhomes';
  };
}

function southDistricts(city) {
  const od = streetLine(city, 'Ocean Drive'), co = streetLine(city, 'Collins Avenue'), wa = streetLine(city, 'Washington Avenue');
  let odNorth = Infinity;
  for (const e of city.edges) {
    if (e.name !== 'Ocean Drive') continue;
    const a = city.nodes[e.a], b = city.nodes[e.b];
    if (clip(a.x, a.z, b.x, b.z)) odNorth = Math.min(odNorth, OUT[1], OUT[3]);
  }
  const z5 = streetZ(city, '5th Street'), zL = streetZ(city, 'Lincoln Road'), zE = streetZ(city, 'Española Way');
  const strip = city.beachStrip || null;
  return (x, z) => {
    const xo = od(z), xc = co(z), xw = wa(z);
    if (z > z5 - 70 && x <= (xo + xc) / 2) return 'fifth';
    if (strip && strip.d(x, z) >= 0) return 'lummus';
    if (z >= odNorth - 20) {
      if (x > xo) return 'oceanfront';
      if (x > (xo + xc) / 2) return 'oceandrive';
    } else if (x > xc) return 'oceanfront';
    if (Math.abs(z - zL) < 55 && x < xc - 20) return 'lincoln';
    if (x > (xw + xc) / 2) return 'collins';
    if (z < zL) return 'citycenter';
    if (Math.abs(z - zE) < 30 && x < xw - 12) return 'espanola';
    if (Math.abs(x - xw) < 55) return 'washington';
    return 'flamingo';
  };
}

/**
 * The district of one footprint (its boxes): that of its lead box (the
 * westmost, then northmost: the same box in every build), but a footprint
 * on the Collins side whose east end reaches the Ocean Drive half of the
 * block (a hotel through the block) belongs to Ocean Drive.
 */
export function leadBox(boxes) {
  let lead = boxes[0];
  for (const b of boxes) if (b.x0 < lead.x0 || (b.x0 === lead.x0 && b.z0 < lead.z0)) lead = b;
  return lead;
}
export function footprintDistrict(at, boxes) {
  const lead = leadBox(boxes);
  let id = at((lead.x0 + lead.x1) / 2, (lead.z0 + lead.z1) / 2);
  if (id === 'collins') {
    let east = lead;
    for (const b of boxes) if (b.x1 > east.x1 || (b.x1 === east.x1 && b.z0 < east.z0)) east = b;
    if (at(east.x1 - 4, (east.z0 + east.z1) / 2) === 'oceandrive') id = 'oceandrive';
  }
  return id;
}

/**
 * Sets the district id (b.sb), style, color and tint of every building
 * whose footprint leads inside STRIP_BOX grown by STYLE_PAD, from the table, and cuts a
 * height over the district's cap (landmarks keep theirs). The boxes of
 * one footprint share district, style and color. A rule of the place:
 * the same in the slice, the Beach region and the whole map (the random
 * stream of a footprint comes from its lead box's corner, rngAt(x, z)).
 */
export function applyDistrictStyles(city, buildings, rngAt, glassTints) {
  const at = sbDistricts(city);
  const groups = new Map();
  for (const b of buildings) {
    if (b.fp < 0) continue;
    const g = groups.get(b.fp);
    if (g) g.push(b); else groups.set(b.fp, [b]);
  }
  const byFp = new Map(), ONE = [null];
  for (let k = 0; k < buildings.length; k++) {
    const b = buildings[k];
    let c = b.fp >= 0 ? byFp.get(b.fp) : null;
    if (c === undefined || c === null) {
      ONE[0] = b;
      const boxes = b.fp >= 0 ? groups.get(b.fp) : ONE, lead = leadBox(boxes);
      if (!styled(city, (lead.x0 + lead.x1) / 2, (lead.z0 + lead.z1) / 2)) c = false;
      else {
        const id = footprintDistrict(at, boxes), D = SB_DISTRICTS[id], r = rngAt(lead.x0, lead.z0);
        const style = r.pick(D.styles);
        c = { id, style, color: r.pick(D.palette), tint: style === 'glass' ? r.pick(glassTints) : 0 };
      }
      if (b.fp >= 0) byFp.set(b.fp, c);
    }
    if (!c) continue;
    b.sb = c.id;
    if (b.landmark) continue;
    const D = SB_DISTRICTS[c.id];
    // The cap is for a guessed height: a height from the map (OSM height
    // or levels, world/buildlook.js realHeight) is the real building's.
    if (b.h > D.maxH && !realHeight(b)) b.h = D.maxH;
    // The map's own material and color win over the district's palette.
    const ts = tagStyle(b.tags), tw = tagWall(b.tags);
    b.style = ts || c.style;
    b.color = tw >= 0 ? tw : c.color;
    b.tint = b.style === 'glass' ? (c.tint || glassTints[0]) : b.color;
  }
  // Street trees by district: palms or shade trees, never both on a block.
  for (const f of city.furniture || []) {
    if ((f.type !== 'streettree' && f.type !== 'palmtree') || f.osm || !styled(city, f.x, f.z)) continue;
    f.type = SB_DISTRICTS[at(f.x, f.z)].tree === 'palm' ? 'palmtree' : 'streettree';
  }
}
