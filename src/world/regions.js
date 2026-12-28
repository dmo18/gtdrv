// Miami regions (docs/PLAN_V2.md section 3): the data box split into five
// regions that load one at a time, all in the one coordinate frame of
// docs/MAP.md (x east, z south, meters from lat 25.78, lon -80.18).
// Nothing is re-centered, so saved positions, ids and medals stay valid.
//
// Pure data and helpers: runs in node tests (no DOM, no three.js). The
// data loaders below are dynamic imports, one per region file, so the
// bundler makes one chunk per region and the game fetches only the one
// it plays (still from its own origin: no request leaves the page).
//
// The filter rule used by every placement (garages, adventures, courses,
// routes, secrets, ramps, piers, helipads, service homes): a thing
// belongs to a region when it lies at least PLACE_MARGIN m inside the
// region's crop (garages GARAGE_MARGIN m). The whole box (region null)
// holds everything. Placement code skips what a region does not hold; it
// never throws for it.
import { SB_ONLY } from './sbcontent.js';

// The data box (the bounds of src/world/data/miami.json, whole meters).
// 0.9.0 (docs/PLAN_V3.md 2.1 item 1): the data reaches the Atlantic, so
// only x1 grew (4505 to 6508); the origin, x0, z0 and z1 are as before,
// and so is the raster lattice anchored at (x0, z0) (miami.js
// RASTER_LATTICE): saved positions, ids and placed things keep their
// meaning.
// The seed of every real map's build (world/miami.js createMiamiCity; its
// textures use CITY_SEED + 7, started early in a worker by main.js).
export const CITY_SEED = 25780;
export const BOX = { x0: -4505, z0: -3891, x1: 6508, z1: 3891 };
// The north strip (2026-12-06, owner approved): OSM data past BOX's north
// edge over the Beach's columns only (miami.json `north`, lat 25.815 to
// 25.825, lon -80.165 to -80.115), so South Beach reaches Mid-Beach
// (Grand Crescent, Palm Rock). Not part of the whole box (map id `miami`):
// only a region whose crop lies in its x span builds there.
export const NORTH_STRIP = { x0: 1502, z0: -5003, x1: 6508, z1: -3891 };

// The filter margins (PLAN_V2 3.2, 3.5 rule 6).
export const PLACE_MARGIN = 40;
export const GARAGE_MARGIN = 60;
// A start place keeps this far from every region edge (3.3).
export const START_EDGE = 300;

// The region a new game starts in (2.1 item 10, owner decision 1): the
// Beach, on Ocean Drive at 10th Street. CORE_REGION is the
// region that holds the old core crop and its designed first view
// (MIAMI_SPOTS.startView, Southeast 1st Street).
// South Beach (docs/DESIGN_SB.md 2.4): the default since A1; the five
// older regions are previews (`preview: true`, "Not finished" in the picker).
export const DEFAULT_REGION = 'south-beach';
export const CORE_REGION = 'miami-downtown';

// The launch (docs/SOUTH_BEACH_LAUNCH.md 1): South Beach is the only map a
// player can reach. The other regions and the classic island keep their
// data and builds for future expansion and development checks; they load
// only from a `?map=` URL (tests, benches, the Play Lab), never from a
// menu, the travel list, a travel pad or a stored choice.
export const LAUNCH_MAPS = Object.freeze(['south-beach']);
export function isLaunchMap(id) { return LAUNCH_MAPS.includes(id); }

// The map id of the whole box: tests, benches and a development build
// (`?map=miami`); not in the picker.
export const WHOLE_BOX = 'miami';

// Travel links (3.4): at most five a region, each on a named main road
// that crosses the shared edge. (x, z) is a point on the road near the
// crop line; the build snaps it to the cut road end (city.travelPads) and
// the link of the same `id` in region `to` is its twin. `head` (bridges
// and causeways cut over water): the pad stands at the bridge head on
// the last land instead of mid-span.
const L = (id, to, road, x, z) => ({ id, to, road, x, z });
// A link whose road runs on through this region (no crop cuts it here: the
// twin of a South Beach link in the Beach preview). The build puts its pad
// on the road nearest (x, z) and the arrival on the lane that drives
// toward `heading` (the way out of South Beach).
const T = (id, to, road, x, z, heading) => ({ id, to, road, x, z, heading, through: true });

// The five regions. `crop` is exact (3.2); `start` is the region's
// designed start place (a named street, 300 m or more from every edge, a
// long straight with room ahead for the first view's cars). It is the one
// source: the build snaps its spawn to it, world/regioncontent.js
// (REGION_STARTS) re-snaps the same numbers and core/travel.js
// regionStart() hands it to travel. The numbers are the snapped lane
// point itself (to 0.1 m), so the table and the spawn agree (pinned by
// test/regioncontent.test.js). Downtown's is MIAMI_SPOTS.spawn.
// 0.9.0: North, West and South re-snapped (0.4 to 2.0 m) when the lanes
// moved to the road profile (world/roadprofile.js: right-hand lane of the
// real lane count and width, not 2.0 or 2.6 m off the line).
export const REGIONS = [
  {
    id: 'miami-downtown', name: 'Downtown and the Bay', crop: { x0: -2700, z0: -2700, x1: 2450, z1: 1900 }, preview: true,
    start: null, // MIAMI_SPOTS.spawn and startView (Southeast 1st Street)
    links: [
      // 2026-12-13 (owner: "both, islet first"): MacArthur drives straight
      // into South Beach (the finished default) instead of the Beach preview.
      L('sb-downtown-macarthur', 'south-beach', 'MacArthur Causeway', 2450, 678),
      L('downtown-north-biscayne', 'miami-north', 'Biscayne Boulevard', -936, -2699),
      L('downtown-north-nw2', 'miami-north', 'Northwest 2nd Avenue', -1923, -2700),
      L('downtown-west-sw8', 'miami-west', 'Southwest 8th Street', -2700, 1555),
      L('downtown-west-flagler', 'miami-west', 'West Flagler Street', -2700, 696),
      L('downtown-south-brickell', 'miami-south', 'Brickell Avenue', -1165, 1900),
      L('downtown-south-miamiave', 'miami-south', 'South Miami Avenue', -1320, 1900),
    ],
  },
  {
    id: 'miami-beach', name: 'Miami Beach and the Islands', crop: { x0: 1400, z0: -3891, x1: 6508, z1: 3891 }, preview: true,
    // The South Beach launch garages, adventures and routes (world/sbcontent.js)
    // lie in this crop too; they belong to the slice.
    leaves: SB_ONLY,
    // The unnamed northbound fork follows the merged Alton lanes up to
    // West 34th Street. Only its independent stretch needs a new edge.
    streets: {
      westboundCauseway: 'Julia Tuttle Causeway',
      fork: { street: 'Alton Road', cross: 'West 34th Street', x: 4388.7, z: -3376.5 },
    },
    // Ocean Drive at 10th Street (2.1 item 10), just north of the
    // junction. The plan asks for "facing north, the sea on the right",
    // but the data maps Ocean Drive from 5th to 15th Street as one-way
    // southbound (oneway=yes, 1 lane), so the legal start faces south with
    // Lummus Park and the sea on the left; flip `heading` (to -1.38) only
    // with the owner's word.
    // The numbers are the snapped lane point (test/regioncontent.test.js).
    start: { street: 'Ocean Drive', x: 4957.9, z: -124.5, heading: 1.766 },
    links: [
      L('north-beach-tuttle', 'miami-north', 'Julia Tuttle Causeway', 1400, -3392),
      // The ways back into South Beach (A1). 2026-12-10: the slice reaches
      // the real bay shore (x0 3150), so its links are the MacArthur
      // Washington Avenue at its south edge (arrive southbound, out of
      // the slice; the MacArthur Causeway and Alton Road carriageways are
      // joined at the cut, no road end) and the Venetian Causeway (Venetian Way) at its
      // west edge (arrive westbound), not 5th Street and Dade Boulevard.
      T('sb-beach-venetian', 'south-beach', 'Venetian Way', 3050, -1263, Math.PI),
    ],
  },
  {
    id: 'miami-north', name: 'Wynwood and the North Side', crop: { x0: -4505, z0: -3891, x1: 1500, z1: -1500 }, preview: true,
    start: { street: 'Northwest 34th Street', x: -2445.8, z: -3146.8, heading: -0.034 },
    links: [
      L('downtown-north-biscayne', 'miami-downtown', 'Biscayne Boulevard', -900, -1507),
      L('downtown-north-nw2', 'miami-downtown', 'Northwest 2nd Avenue', -1886, -1500),
      L('north-beach-tuttle', 'miami-beach', 'Julia Tuttle Causeway', 1500, -3404),
      L('north-west-nw12', 'miami-west', 'Northwest 12th Avenue', -3517, -1500),
    ],
  },
  {
    id: 'miami-west', name: 'Little Havana and Civic Center', crop: { x0: -4505, z0: -1700, x1: -1900, z1: 2050 }, preview: true,
    start: { street: 'Southwest 5th Street', x: -3029.4, z: 1244.9, heading: -0.036 },
    links: [
      L('downtown-west-sw8', 'miami-downtown', 'Southwest 8th Street', -1906, 1529),
      L('downtown-west-flagler', 'miami-downtown', 'West Flagler Street', -1900, 641),
      L('north-west-nw12', 'miami-north', 'Northwest 12th Avenue', -3523, -1700),
      L('west-south-sw12', 'miami-south', 'Southwest 12th Avenue', -3433, 2050),
    ],
  },
  {
    id: 'miami-south', name: 'The Roads and the South Shore', crop: { x0: -4505, z0: 1850, x1: 1400, z1: 3891 }, preview: true,
    start: { street: 'Southwest 1st Avenue', x: -1904.3, z: 2447.2, heading: 2.488 },
    links: [
      L('downtown-south-brickell', 'miami-downtown', 'Brickell Avenue', -1145, 1850),
      L('downtown-south-miamiave', 'miami-downtown', 'South Miami Avenue', -1322, 1850),
      L('west-south-sw12', 'miami-west', 'Southwest 12th Avenue', -3439, 1850),
    ],
  },
  // South Beach (docs/DESIGN_SB.md 2.4, item A1): 5th to 17th Street,
  // Washington Avenue and one to four blocks west of it to the Atlantic.
  // 2026-12-06 (owner approved): north to Mid-Beach, about 47th Street
  // (z0 -1460 to -4575), so Grand Crescent and Palm Rock stand in it, and
  // east to x1 6300 (was 5500: the shore runs north-east, 6000 at 44th
  // Street). The north part reads the data's north strip (NORTH_STRIP).
  // z0 -4575 crosses West 46th Street and Collins Avenue square on (no
  // street runs along it within 20 m for more than 90 m); x0 4317 is kept
  // and crosses North Bay Road and Alton Road on the slant north of 41st
  // Street (each cut ends at a road-end barrier).
  // The design's crop had x0 4300; it is moved 17 m east (the 40 m A1 may
  // move an edge) because Jefferson Avenue ran 9 to 17 m outside it for
  // 500 m (5th to 10th Street): the line now keeps 26 m or more from
  // Jefferson in the south and from Meridian Avenue in the north (the
  // avenues lean against each other), so no street runs along it.
  // Last in the table, so overlap rules of the older regions stay as
  // they were (regionsAt, regionOfPoint).
  {
    // 2026-12-10 (owner: the map must be real; there was no bay to drive a
    // boat on): west to x0 3150, past the real Biscayne Bay shore (West
    // Avenue, Sunset Harbor, Belle Isle and the Sunset Islands are in;
    // the cut beyond is the real bay). x0 crosses the Julia Tuttle
    // Causeway, the Venetian Causeway and Rivo Alto's Island Avenue square
    // on; no street runs along it. 5934 to 8254 buildings (budget 10500).
    id: 'south-beach', name: 'South Beach', crop: { x0: 3150, z0: -4575, x1: 6300, z1: 1790 },
    // Seagrape Airstrip (owner choice 2026-12-13, "both, islet first"): an
    // invented runway islet in the open bay off North Bay Road, reached by a
    // short causeway west from West 44th Street (real Miami Beach has no
    // airport). Built by world/miami.js like Gullwing, mirrored (`flip`: the
    // islet lies west of its street). The bay there is about 950 m wide.
    airfield: { street: 'West 44th Street', x: 4247, z: -4236, isletX0: 3230, isletX1: 4010, flip: true, name: 'Seagrape Airstrip', depot: 'Seagrape Depot', causeway: 'Seagrape Causeway' },
    // Hand content the slice now holds but the Beach preview owns (each
    // adventure, garage and locked route is in one region only; the Beach
    // Mile needs the Sandbar adventure, which lies outside the slice).
    leaves: ['a-beach-mile', 'a-sandbar', 'g-beach', 'street-x-beach'],
    // (A1c: re-snapped 1.2 m east: Ocean Drive parks on its west curb only, 6.3 m wide.)
    // (2026-12-27: 1.2 m west, the lane between the real curbs, parked on both sides.)
    start: { street: 'Ocean Drive', x: 4957.9, z: -124.5, heading: 1.766 },
    // Street overrides (A1b, docs/SB_STREETS.md), read by the road build for
    // this region only (the previews and their pins do not change):
    // curbParking: streets that park on both curbs (Collins Avenue, one lane
    //   each way, keeps its curbs even beside its center turn lane);
    // keepPairs: one-way pairs kept as a divided road with a median
    //   (world/pairmerge.js would merge Washington Avenue into one road);
    // medians: the median those halves are moved apart to make (m);
    // capClass: the class whose lane caps a street gets (17th Street is
    //   tagged 2 + 2; a tertiary is capped at 1 + 1).
    // cover: the ground as the public aerial photo shows it (world/cover.js).
    cover: true,
    streets: {
      // realWidths: curb to curb as the county's road edges have it (world/realstreets.js), over what the lines below would give.
      realWidths: true,
      curbParking: ['Washington Avenue', 'Collins Avenue'],
      keepPairs: ['Washington Avenue'],
      // medians: a planted median (m) between the kept pair's halves.
      medians: { 'Washington Avenue': 6.2 },
      capClass: { '17th Street': 'secondary' },
      // parkRight: one-way streets that park on their right curb only
      //   (Ocean Drive runs south: the west curb; Lummus Park is the east side).
      parkRight: ['Ocean Drive'],
    },
    // Two travel links to the Beach preview (2.4); every other cut road
    // ends at its road-end barrier. 5th Street: the eastbound carriageway
    // (arrival faces in); Dade Boulevard at the west edge (2026-12-06;
    // Collins Avenue at the old north edge before: the new north edge is
    // past the Beach preview's crop, and the Julia Tuttle Causeway is a
    // dropped freeway on the island).
    links: [
      L('sb-downtown-macarthur', 'miami-downtown', 'MacArthur Causeway', 3150, 870),
      L('sb-beach-venetian', 'miami-beach', 'Venetian Way', 3150, -1270),
    ],
  },
];

export const REGION_IDS = REGIONS.map((r) => r.id);

// Region budget (3.2), pinned by test/regions.test.js. 0.9.0: land
// 14 to 14.5 km2, deliberately: docs/PLAN_V3.md 2.1 item 1 grows the
// Beach crop to the Atlantic (x 1400 to 6508, 14.3 km2 of land) and makes
// memory the test of it (cut at z = -2400 only if it misses): measured
// 147 MB at start against Downtown's 148 MB (0.8.0 tree: 143 and 145),
// within the +10 MB of PLAN_V3 section 7. Buildings stay at 10500.
export const REGION_BUDGET = { buildings: 10500, landKm2: 14.5 };

// The region of an id, or null (the island, the whole box, junk). Pure.
export function regionFor(id) {
  for (let i = 0; i < REGIONS.length; i++) if (REGIONS[i].id === id) return REGIONS[i];
  return null;
}

// The filter rule: (x, z) is at least `margin` m inside the region's
// crop. region: a region object, an id, a city (its `region`), or null
// (the whole box: always true). Edges of the crop that are the data
// box's own edges count too (nothing lies past them).
export function inRegion(region, x, z, margin = PLACE_MARGIN) {
  // A city carries `region` (null for the whole box); a region has
  // `crop`; an id that is no region holds nothing (the whole box's id
  // holds everything).
  if (typeof region === 'string') {
    if (region === WHOLE_BOX) return true;
    region = regionFor(region);
    if (!region) return false;
  }
  const r = region && 'region' in region ? region.region : region;
  if (!r) return true;
  const c = r.crop;
  return x >= c.x0 + margin && x <= c.x1 - margin && z >= c.z0 + margin && z <= c.z1 - margin;
}

// Every point of a list ({x, z} objects) is in the region.
export function holdsAll(region, points, margin = PLACE_MARGIN) {
  for (const p of points) if (!inRegion(region, p.x, p.z, margin)) return false;
  return true;
}

// Every {x, z} point (and every {x0, z0, x1, z1} rect's corners) found
// anywhere in a plain data value (a hand table such as a course spec).
export function pointsIn(value, out = []) {
  if (Array.isArray(value)) {
    for (const v of value) pointsIn(v, out);
  } else if (value && typeof value === 'object') {
    if (typeof value.x === 'number' && typeof value.z === 'number') out.push({ x: value.x, z: value.z });
    if (typeof value.x0 === 'number' && typeof value.z0 === 'number' && typeof value.x1 === 'number' && typeof value.z1 === 'number') {
      out.push({ x: value.x0, z: value.z0 }, { x: value.x1, z: value.z1 });
    }
    for (const k of Object.keys(value)) if (value[k] && typeof value[k] === 'object') pointsIn(value[k], out);
  }
  return out;
}

// The ids of the regions holding (x, z) (default region first where
// regions overlap, then table order).
export function regionsAt(x, z, margin = PLACE_MARGIN) {
  const out = [];
  for (const r of REGIONS) if (inRegion(r, x, z, margin)) out.push(r.id);
  return out;
}

// The region a whole-box position belongs to (rule 3.5.2): Downtown
// where regions overlap; Downtown when there is none.
export function regionOfPoint(x, z, margin = 0) {
  if (!(Number.isFinite(x) && Number.isFinite(z))) return DEFAULT_REGION;
  const ids = regionsAt(x, z, margin);
  return ids.length ? ids[0] : DEFAULT_REGION;
}

// The data of one region, as its own chunk (src/world/data/miami-<id>.json,
// written by scripts/split-map.mjs). One static import() per file, so the
// bundler splits them; resolves to the parsed JSON.
const LOADERS = {
  'miami-downtown': () => import('./data/miami-downtown.json'),
  'miami-beach': () => import('./data/miami-beach.json'),
  'miami-north': () => import('./data/miami-north.json'),
  'miami-west': () => import('./data/miami-west.json'),
  'miami-south': () => import('./data/miami-south.json'),
  'south-beach': () => import('./data/south-beach.json'),
};
export async function loadRegionData(id) {
  const f = Object.prototype.hasOwnProperty.call(LOADERS, id) ? LOADERS[id] : null;
  if (!f) throw new Error('regions: no data for ' + String(id).slice(0, 40));
  const m = await f();
  return m.default || m;
}

// ---- Fingerprints (test/regions.test.js) ----
// FNV-1a over the exact values: numbers by their 8 bytes, strings by
// their UTF-16 code units, typed arrays by their bytes. Two cities with
// the same fingerprint have the same nodes, edges, buildings, lots and
// lot grid, value for value.
const F64 = new Float64Array(1), U32 = new Uint32Array(F64.buffer);
function mix(h, v) {
  h ^= v & 0xff; h = Math.imul(h, 16777619);
  h ^= (v >>> 8) & 0xff; h = Math.imul(h, 16777619);
  h ^= (v >>> 16) & 0xff; h = Math.imul(h, 16777619);
  h ^= v >>> 24; return Math.imul(h, 16777619);
}
function hashValue(h, v) {
  if (typeof v === 'number') {
    F64[0] = v;
    return mix(mix(mix(h, 1), U32[0]), U32[1]);
  }
  if (typeof v === 'string') {
    h = mix(mix(h, 2), v.length);
    for (let i = 0; i < v.length; i++) h = mix(h, v.charCodeAt(i));
    return h;
  }
  if (typeof v === 'boolean') return mix(h, v ? 3 : 4);
  if (v === null || v === undefined) return mix(h, 5);
  if (ArrayBuffer.isView(v)) {
    const b = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
    h = mix(mix(h, 6), b.length);
    for (let i = 0; i < b.length; i++) { h ^= b[i]; h = Math.imul(h, 16777619); }
    return h;
  }
  if (Array.isArray(v)) {
    h = mix(mix(h, 7), v.length);
    for (const x of v) h = hashValue(h, x);
    return h;
  }
  if (typeof v === 'object') {
    const keys = Object.keys(v);
    h = mix(mix(h, 8), keys.length);
    for (const k of keys) h = hashValue(hashValue(h, k), v[k]);
    return h;
  }
  return h; // functions are not data
}
const hex = (h) => (h >>> 0).toString(16).padStart(8, '0');

// { nodes, edges, buildings, lots, lotGrid } as hex hashes, plus counts.
export function cityFingerprint(city) {
  const g = city.lotGrid;
  return {
    nodes: hex(hashValue(0x811c9dc5, city.nodes)),
    edges: hex(hashValue(0x811c9dc5, city.edges)),
    buildings: hex(hashValue(0x811c9dc5, city.buildings)),
    lots: hex(hashValue(0x811c9dc5, city.lots)),
    lotGrid: g ? hex(hashValue(hashValue(hashValue(0x811c9dc5, [g.x0, g.z0, g.cell, g.w, g.h]), g.id), g.type)) : '',
    counts: { nodes: city.nodes.length, edges: city.edges.length, buildings: city.buildings.length, lots: city.lots.length },
  };
}
