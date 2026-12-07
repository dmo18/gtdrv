// The three safehouses of the story (docs/DESIGN_PLAY.md 3.3 and 4, package
// 7): Room 6 at the Tangerine Court (A1), Brine's kiosk at Lummus Landing
// (E1) and the penthouse pad (F4). Each is a respawn point, car bays, an
// outfit change at its door, a hideout that clears the stars, and a pin on
// the map. Places are found on the map's own data (fronts, piers, helipads,
// curb spots), never typed coordinates. Pure: no three.js, no DOM.
import { homePlace, HIDEOUT_R } from './sbslice.js';
import { resolvePlace } from './storyplaces.js';

// Lines at most 30 characters, no dashes (a test).
export const HOUSES = [
  { id: 'room6', reward: 'safehouse-1', name: 'Room 6', color: '#ff9a3c', bays: 3, hideout: 'Cops? Never saw you. Room 6.', wardrobe: 'Room 6' },
  { id: 'kiosk', reward: 'safehouse-brine', name: 'Brine\'s kiosk', color: '#3fb59a', bays: 1, slip: true, hideout: 'Brine: what cops, dear?', wardrobe: 'Brine\'s kiosk' },
  { id: 'penthouse', reward: 'safehouse-penthouse', name: 'Penthouse pad', color: '#7ec8f2', bays: 1, pad: true, hideout: 'Toad: up here they lost you.', wardrobe: 'The penthouse' },
];
export const HOUSE_BY_ID = Object.fromEntries(HOUSES.map((h) => [h.id, h]));
export const HOUSE_IDS = HOUSES.map((h) => h.id);
export { HIDEOUT_R };
export const BAY_STEP = 6.5; // m between two curb bays (a car and a gap)
export const DOOR_R = 3; // m from the door: the wardrobe (ENTER on foot, stopped)
export const PIER = 'Lummus Landing';
const PROP_CLEAR = 2.5; // m: no street prop this near a bay

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
function propNear(city, x, z, r) {
  const ps = city.props || [];
  for (let i = 0; i < ps.length; i++) if ((ps[i].x - x) * (ps[i].x - x) + (ps[i].z - z) * (ps[i].z - z) < r * r) return true;
  return false;
}
function clearGround(city, x, z) {
  return (!city.isGround || city.isGround(x, z)) && !(city.inBuilding && city.inBuilding(x, z)) && !(city.onRoad && city.onRoad(x, z)) && !propNear(city, x, z, PROP_CLEAR);
}
// The first point from (x, z) stepping by (dx, dz) that is clear ground, or null.
function walkToClear(city, x, z, dx, dz, tries = 12) {
  for (let i = 0; i < tries; i++) {
    const px = x + dx * i, pz = z + dz * i;
    if (clearGround(city, px, pz)) return { x: px, z: pz };
  }
  return null;
}

// Room 6: the A1 bay at the hotel door, and two more along the same curb.
function room6(city) {
  const h = homePlace(city);
  if (!h) return null;
  const b = h.bay, c = Math.cos(b.heading), s = Math.sin(b.heading);
  const bays = [{ x: b.x, z: b.z, heading: b.heading }];
  for (const k of [1, -1, 2, -2, 3, -3]) {
    if (bays.length >= HOUSE_BY_ID.room6.bays) break;
    const x = b.x + c * BAY_STEP * k, z = b.z + s * BAY_STEP * k;
    if (city.inBuilding && city.inBuilding(x, z)) continue;
    if (propNear(city, x, z, PROP_CLEAR)) continue;
    bays.push({ x, z, heading: b.heading });
  }
  const lane = resolvePlace(city, { street: 'Ocean Drive', front: 'Tangerine Court' });
  return { door: h.door, start: lane ? { x: lane.x, z: lane.z, heading: lane.heading } : bays[0], bays, slip: null, pad: null };
}

// Brine's kiosk: the land end of Lummus Landing, a bay beside it, a boat slip at the pier's far end.
function kiosk(city) {
  const piers = city.piers || [];
  const p = piers.find((q) => q && q.label === PIER) || piers[0];
  if (!p || !isNum(p.x0)) return null;
  const door = walkToClear(city, p.x0, p.z0 - 7, 0, -2);
  const bay = door ? walkToClear(city, door.x - 12, door.z - 2, -2, 0) : null;
  if (!door || !bay) return null;
  return {
    door, start: { x: bay.x - 6, z: bay.z, heading: 0 },
    bays: [{ x: bay.x, z: bay.z, heading: 0 }],
    slip: { x: p.x1 - 6, z: p.z1 + 3.2, heading: 0 }, pad: null,
  };
}

// The penthouse pad: Toad's pad on the beach by the Collins hotels (the one
// roof pad of the map is outside the South Beach crop), the helicopter
// beside the city's own, a bay and the door on the sand.
function penthouse(city) {
  const hp = (city.helipads || [])[0];
  if (!hp) return null;
  const pad = walkToClear(city, hp.x + 18, hp.z, 2, 0);
  const door = walkToClear(city, hp.x, hp.z + 14, 0, 2);
  const bay = walkToClear(city, hp.x - 16, hp.z, -2, 0);
  if (!pad || !door || !bay) return null;
  return {
    door, start: { x: bay.x, z: bay.z + 7, heading: -Math.PI / 2 },
    bays: [{ x: bay.x, z: bay.z, heading: -Math.PI / 2 }],
    slip: null, pad: { x: pad.x, z: pad.z, heading: 0 },
  };
}

const MAKERS = { room6, kiosk, penthouse };

/**
 * Every safehouse's places on this map: { room6, kiosk, penthouse }, each
 * { door { x, z }, start { x, z, heading } (where Play puts the car),
 * bays [{ x, z, heading }], slip, pad } or null when the map has no such place.
 */
export function housePlaces(city) {
  const out = {};
  for (const id of HOUSE_IDS) {
    try {
      out[id] = city ? MAKERS[id](city) : null;
    } catch {
      out[id] = null;
    }
  }
  return out;
}

/** Every line the safehouses show (for the length test). */
export const houseLines = () => HOUSES.flatMap((h) => [h.name, h.hideout, 'Wardrobe: ' + h.wardrobe]);
