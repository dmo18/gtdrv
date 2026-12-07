// Where story places are (docs/DESIGN_PLAY.md 4, package 3): a mission's
// PLACE names streets and fronts, never coordinates, and is resolved here
// from the map's own data the way src/world/sbjobs.js finds the jobs. Also
// the turf district of a point (the six of src/world/sbstory.js). Pure: no
// three.js, no DOM.
import { junction, edgeBeside, lanePoint } from './sbjobs.js';
import { sbDistricts } from './sbstyle.js';

export const STORY_MAP = 'south-beach';
export const END_GAP = 14; // m: a place stays this far from either end of its street edge (out of the junction)
export const PIER_REACH = 60; // m round a pier that count as the pier district

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// The story's own place names (docs/DESIGN_PLAY.md 2.3) are not names on the
// map: each stands for a real named front or a junction of the South Beach
// map. Ocean Drive is one way south here, so the Tangerine Court is a hotel
// past the 8th Street ramp of A1 (Hotel Conch, between 6th and 7th), not one
// near 12th as the design first said.
export const STORY_PLACES = {
  'Tangerine Court': { street: 'Ocean Drive', front: 'HOTEL CONCH' },
  'Varga\'s Lift': { street: 'Washington Avenue', cross: '10th Street' },
  'Club Undertow': { street: 'Collins Avenue', cross: '13th Street' },
  'Lummus Park lawn': { street: 'Ocean Drive', cross: '9th Street' },
  'Toad\'s helipad': { street: 'Ocean Drive', cross: '11th Street' }, // the beach helipad east of Ocean Drive between 10th and 11th
};
const ALIAS = {};
for (const k of Object.keys(STORY_PLACES)) ALIAS[norm(k)] = STORY_PLACES[k];
/** The map place a story name stands for ({ street, front } or { street, cross }), or null. */
export const storyAlias = (name) => ALIAS[norm(name)] || null;

// A named thing on the map: a street front, a landmark, a fixed place or a pier.
function namedPoint(city, name, out) {
  const want = norm(name);
  if (!want) return false;
  for (const f of city.fronts || []) {
    if (f && norm(f.name) === want) {
      out.x = f.ox + f.tx * f.w / 2; out.z = f.oz + f.tz * f.w / 2;
      return true;
    }
  }
  for (const l of city.mapLandmarks || []) if (l && norm(l.name) === want) { out.x = l.x; out.z = l.z; return true; }
  for (const p of city.pois || []) if (p && norm(p.label) === want) { out.x = p.x; out.z = p.z; return true; }
  for (const p of city.piers || []) if (p && norm(p.label) === want) { out.x = (p.x0 + p.x1) / 2; out.z = (p.z0 + p.z1) / 2; return true; }
  return false;
}

// The length-weighted middle of a street's edges (a point near the street).
function streetMiddle(city, name, out) {
  let sx = 0, sz = 0, n = 0;
  for (const e of city.edges) {
    if (e.name !== name || e.ped || e.bridge) continue;
    const a = city.nodes[e.a], b = city.nodes[e.b];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    sx += (a.x + b.x) / 2 * l; sz += (a.z + b.z) / 2 * l; n += l;
  }
  if (!(n > 0)) return false;
  out.x = sx / n; out.z = sz / n;
  return true;
}

/**
 * A PLACE ({ street, cross?, front? }) as a point in the driving lane of
 * `street`: { x, z, heading, street, how } or null when the street is not on
 * this map. `how` says what was found: 'cross' (the junction), 'front' (a
 * named front, landmark, place or pier), 'street' (the street's middle: the
 * name was not found). A place given as { x, z, heading? } is taken as is.
 */
export function resolvePlace(city, place) {
  if (!city || !place || typeof place !== 'object' || !Array.isArray(city.edges) || !Array.isArray(city.nodes)) return null;
  if (isNum(place.x) && isNum(place.z)) return { x: place.x, z: place.z, heading: isNum(place.heading) ? place.heading : 0, street: place.street || '', how: 'point' };
  // A story name (STORY_PLACES) stands for its map place.
  const alias = place.front ? storyAlias(place.front) : null;
  if (alias) place = alias;
  if (typeof place.street !== 'string' || !place.street) return null;
  const t = { x: NaN, z: NaN };
  let how = '';
  if (place.cross) {
    const n = junction(city, place.street, place.cross);
    if (n >= 0) { t.x = city.nodes[n].x; t.z = city.nodes[n].z; how = 'cross'; }
  }
  if (!how && place.front && namedPoint(city, place.front, t)) how = 'front';
  if (!how) {
    if (!streetMiddle(city, place.street, t)) return null;
    how = 'street';
  }
  const eb = edgeBeside(city, place.street, t.x, t.z);
  if (!eb) return null;
  const gap = Math.min(END_GAP, eb.len / 2);
  const lp = lanePoint(city, eb.from, eb.to, Math.max(gap, Math.min(eb.len - gap, eb.along)));
  return { x: lp.x, z: lp.z, heading: lp.heading, street: place.street, how };
}

/**
 * The door of a named front (a map name or a story name that stands for a
 * front): { x, z } on the sidewalk, or null.
 */
export function frontDoor(city, name) {
  if (!city || !Array.isArray(city.fronts)) return null;
  const alias = storyAlias(name);
  const want = norm(alias && alias.front ? alias.front : name);
  for (const f of city.fronts) {
    if (!f || norm(f.name) !== want) continue;
    if (f.door && isNum(f.door.x) && isNum(f.door.z)) return { x: f.door.x, z: f.door.z };
    return { x: f.ox + f.tx * f.w / 2, z: f.oz + f.tz * f.w / 2 };
  }
  return null;
}

/**
 * The turf district (src/world/sbstory.js TURF_DISTRICTS) of a point on the
 * South Beach map, or '' (outside the six, or another map). Built once per
 * city; the returned function does not allocate.
 */
export function turfDistrictFn(city) {
  if (!city || city.mapId !== STORY_MAP || !Array.isArray(city.edges)) return () => '';
  let style;
  try {
    style = sbDistricts(city);
  } catch {
    return () => '';
  }
  // Ocean Drive's north end: the oceanfront south of it is Ocean Drive's park side.
  let odNorth = Infinity;
  for (const e of city.edges) {
    if (e.name !== 'Ocean Drive') continue;
    odNorth = Math.min(odNorth, city.nodes[e.a].z, city.nodes[e.b].z);
  }
  const piers = city.piers || [];
  return (x, z) => {
    for (let i = 0; i < piers.length; i++) {
      const p = piers[i];
      if (x > p.x0 - PIER_REACH && x < p.x1 + PIER_REACH && z > p.z0 - PIER_REACH && z < p.z1 + PIER_REACH) return 'pier';
    }
    const d = style(x, z);
    switch (d) {
      case 'oceandrive': return 'oceandrive';
      case 'oceanfront': return z >= odNorth ? 'oceandrive' : 'collins';
      case 'lummus': return 'lummus';
      case 'washington': case 'fifth': return 'washington';
      case 'lincoln': case 'espanola': return 'lincoln';
      case 'collins': return 'collins';
      default: return '';
    }
  };
}
