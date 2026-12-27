// Which map to play. The real Miami map (world/miami.js, docs/MAP.md) is
// the default; the procedural island is picked with ?map=island; a Miami
// region (world/regions.js, docs/PLAN_V2.md 3) by its id. Pure: runs in
// node tests.
/* global __PROD__ */
import { DISTRICTS } from './citygen.js';
import { groundOf } from './ground.js';
import { REGION_IDS, regionFor, loadRegionData, WHOLE_BOX, DEFAULT_REGION, isLaunchMap } from './regions.js';

// The island's name for its coast (the economy's 'shore' flag).
export const SHORE_NAME = 'The Strand';

// 'miami' is the whole data box (tests, benches, ?map=miami); the region
// ids load one region each.
export const MAP_IDS = ['island', WHOLE_BOX, ...REGION_IDS];

// A new player (no URL choice, no stored choice) plays the default region,
// the Beach (regions.js DEFAULT_REGION, 0.9.0).
export const DEFAULT_MAP = DEFAULT_REGION;

// The URL parameter wins (tests and links); otherwise the map the player
// picked in Settings (stored as its own key, see main.js); otherwise Miami.
export const MAP_CHOICE_KEY = 'rustwater.map';

export function mapFromSearch(search = '', stored = null) {
  let v = null;
  try {
    v = new URLSearchParams(search).get('map');
  } catch {
    // unreadable search string: fall through to the stored choice
  }
  if (MAP_IDS.includes(v)) return v;
  // A stored choice of a map that is not open at launch (picked before
  // 0.58, or by a development link) plays the default: its session stays
  // parked in the save (core/garage.js selectMapSession).
  return isLaunchMap(stored) ? stored : DEFAULT_MAP;
}

// Development maps (docs/SOUTH_BEACH_LAUNCH.md 1): a ?map= link to a map
// that is not open at launch works only for testing. Allowed on a local test
// server (plain http on the loopback: the smoke, seen and Play Lab scripts
// and `npm run dev`), in the web preview build, or with the storage flag
// DEV_MAPS_KEY set to '1' by hand. The Android app (https://localhost) and
// the published web game (https) never open one from a link.
export const DEV_MAPS_KEY = 'rustwater.devMaps';
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);
/** May a ?map= link open a map that is not open at launch? */
export function devMapAccess(loc = null, flag = null, preview = false) {
  if (preview === true || flag === '1') return true;
  return !!loc && loc.protocol === 'http:' && LOOPBACK.has(loc.hostname);
}
/**
 * The map to play, as mapFromSearch, but a link to a map that is not open
 * at launch is followed only with development access (devMapAccess);
 * otherwise the player's stored launch map or the default plays.
 */
export function pickMap(search = '', stored = null, dev = false) {
  const id = mapFromSearch(search, stored);
  if (dev || isLaunchMap(id)) return id;
  return isLaunchMap(stored) ? stored : DEFAULT_MAP;
}

// The street net of a map worked out ahead (scripts/bakenet.mjs; world/
// ground.js usePack): its own chunk beside the map's data, bytes or null.
const NETS = {
  'south-beach': () => import('./net/south-beach.js'),
};
async function loadNet(id) {
  if (!Object.prototype.hasOwnProperty.call(NETS, id)) return null;
  const s = atob((await NETS[id]()).default), u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u;
}

// The laser scan of the mainland's buildings (world/homes.js addScan), once,
// for the maps that hold a part of it.
const BEACH_ONLY = ['south-beach', 'miami-beach'];
let scan = null;
function loadScan(id) {
  if (BEACH_ONLY.includes(id)) return null;
  return scan || (scan = Promise.all([import('./homes.js'), import('./homes-main.gen.js'), import('./lidarshapes-main.gen.js')])
    .then(([{ addScan }, { HOME_CODES }, { LIDAR_SHAPES, LIDAR_GONE }]) => {
      const s = { HOME_CODES, LIDAR_SHAPES, LIDAR_GONE };
      addScan(s, s);
      return s;
    }));
}

// The city of a map id, built from its own data chunk (the data is
// bundled with the game and fetched from the page's own origin, never
// from elsewhere): null for the island (createGame generates it), a
// region's city for a region id, the whole box for 'miami' (not in the
// production bundle). Throws for an id that is not a map.
// `gate`: a promise to wait for before the long build starts (main.js).
// `tap`: called with (id, data, net) before the long build, for a caller
// that builds the same city elsewhere too (render/tilefetch.js).
export async function loadMapCity(id, gate = null, tap = null) {
  if (id === 'island') return null;
  const region = regionFor(id);
  if (region) {
    const [{ createMiamiCity }, data, net, , scanned] = await Promise.all([import('./miami.js'), loadRegionData(id), loadNet(id), gate, loadScan(id)]);
    if (tap) {
      // (A worker builds its own copy of the city: the scan goes with the data.)
      try { tap(id, scanned ? { ...data, scan: scanned } : data, net); } catch { /* the page builds alone */ }
    }
    const city = lockTravel(id, createMiamiCity(data, { region }));
    if (net) groundOf(city).usePack(net);
    return city;
  }
  // The whole box is for tests, benches and a development build only: the
  // production bundle (define __PROD__) never imports its data file.
  if (id === WHOLE_BOX && !(typeof __PROD__ !== 'undefined' && __PROD__)) {
    const [{ createMiamiCity }, m] = await Promise.all([import('./miami.js'), import('./data/miami.json'), loadScan(id)]);
    return createMiamiCity(m.default || m);
  }
  throw new Error('maps: unknown map ' + String(id).slice(0, 40));
}

// A launch map keeps only the travel pads that lead to another launch map;
// the others stay on `city.lockedPads` (their road ends keep the barrier,
// and the event spots still keep clear of them, so the layout does not
// move). A development map (?map=) keeps every pad. Returns the city.
export function lockTravel(id, city) {
  if (!city || !isLaunchMap(id) || !Array.isArray(city.travelPads)) return city;
  const open = [], locked = [];
  for (const p of city.travelPads) (isLaunchMap(p.to) ? open : locked).push(p);
  city.travelPads = open;
  city.lockedPads = locked;
  return city;
}

// What the HUD shows for a point: `out.key` is the district key the
// economy's first-visit flags use (`seen_<key>`, 'shore' for the coast),
// `out.name` the text. The island shows its district names (The Strand
// on the shore); a real map shows the real neighborhood, bridge or
// water name (city.placeOf) and keys 'shore' when out on the water.
// Fills and returns `out` (no allocation: the HUD calls it every frame).
export function hudPlace(city, x, z, out) {
  if (city.placeOf) {
    out.key = city.shoreDist(x, z) < 0 ? 'shore' : city.districtOf(x, z);
    out.name = city.placeOf(x, z);
    return out;
  }
  out.key = city.shoreDist(x, z) < 34 && !city.onRoad(x, z) ? 'shore' : city.districtOf(x, z);
  out.name = out.key === 'shore' ? SHORE_NAME : DISTRICTS[out.key].name;
  return out;
}
