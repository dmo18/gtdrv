// Hidden spots on the Miami maps: a real door that opens onto a small
// minigame. No pin, no hint: the player finds the door by walking up to
// it, and the ENTER prompt is the only sign. Pure logic (no three.js, no
// DOM); systems/hiddenspots.js runs it in the game.
//
// The first one: Shaare Ezra Sephardic Congregation, 945 West 41st Street,
// Miami Beach (the landmark 'shaare-ezra' in world/landmarkshapes.js, on
// its map footprint). Its door is in the middle of the 41st Street face.
// Walking in plays Forshay Minyan Rush (public/minyan/), D's game.
//
// Found spots are saved under their own localStorage key (SPOTS_KEY), like
// core/explore.js does, so an older build never drops them. Text read back
// is untrusted: only known ids survive.
//
// Coordinates: x east, z south, meters. Heading 0 faces +x.
import { SHAARE_EZRA, DECO_VAULT, GRAND_CRESCENT, centroid, faceFrame, landmarkShapesOf } from './landmarkshapes.js';

export const SPOT_R = 3.5; // m from the door that offers ENTER (as a shop door, world/interiors.js ENTER_R)
export const SPOT_OUT = 1.2; // m in front of the face where the door spot stands
export const SPOT_BONUS = 750; // points the first time a spot is found (as a secret, world/secrets.js)
export const SPOTS_KEY = 'rustwater.spots.v1';
export const SPOTS_MAX_TEXT = 2000;

// `poly` is the footprint, `face` the index of the point that starts the
// street face (the door is in its middle).
export const HIDDEN_SPOTS = [
  {
    id: 'shaare-ezra',
    name: 'Shaare Ezra',
    landmark: 'shaare-ezra',
    poly: SHAARE_EZRA,
    face: 1,
    game: 'Forshay Minyan Rush',
    page: 'minyan/index.html',
    prompt: 'Tap ENTER: step inside Shaare Ezra',
  },
  // South Beach launch spots (v0.58): doors with no minigame (`page` null).
  // ENTER opens onto a short discovery line (`note`); the first visit
  // counts as a find, like the minigame door.
  {
    id: 'vault-stacks',
    name: 'The Vault Stacks',
    landmark: 'wolfsonian',
    poly: DECO_VAULT,
    face: 2, // the back face, on the service alley
    game: null,
    page: null,
    note: 'Behind the service door: rows of old neon signs, ticket booths and a jukebox that still plays.',
    prompt: 'Tap ENTER: try the service door',
  },
  {
    id: 'crescent-cellar',
    name: 'The Crescent Cellar',
    landmark: 'fontainebleau',
    poly: GRAND_CRESCENT,
    face: 31, // the west side, off Collins Avenue
    game: null,
    page: null,
    note: 'Down the back stairs: a forgotten bowling alley from the hotel\'s first summer, pins still standing.',
    prompt: 'Tap ENTER: try the side door',
  },
];
export const SPOT_IDS = HIDDEN_SPOTS.map((d) => d.id);

/** The door of a spot: { x, z } on the ground in front of the street face, and the heading into the building. */
export function doorOf(def) {
  const P = def.poly, n = P.length / 2, a = def.face % n, b = (def.face + 1) % n;
  const [cx, cz] = centroid(P);
  const S = faceFrame(P[2 * a], P[2 * a + 1], P[2 * b], P[2 * b + 1], cx, cz);
  const [x, z] = S.at(S.len / 2, SPOT_OUT);
  return { x, z, heading: Math.atan2(-S.nz, -S.nx) };
}

/** The spots that stand on this map (their landmark is built here). */
export function spotsIn(city) {
  if (!city || !city.landmarkSites) return [];
  const built = new Set(landmarkShapesOf(city).list.map((L) => L.shape.id));
  const out = [];
  for (const def of HIDDEN_SPOTS) {
    if (!built.has(def.landmark)) continue;
    const d = doorOf(def);
    out.push({ def, x: d.x, z: d.z, heading: d.heading });
  }
  return out;
}

/** The spot whose door is within r of (x, z), or null. Allocates nothing. */
export function spotAt(spots, x, z, r = SPOT_R) {
  for (let i = 0; i < spots.length; i++) {
    const s = spots[i], dx = s.x - x, dz = s.z - z;
    if (dx * dx + dz * dz <= r * r) return s;
  }
  return null;
}

export const emptySpots = () => ({ found: [], plays: 0 });

/** Rebuilds a saved record from known ids and a clamped count. */
export function sanitizeSpots(raw) {
  const out = emptySpots();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  if (Array.isArray(raw.found)) for (const id of raw.found) if (SPOT_IDS.includes(id) && !out.found.includes(id)) out.found.push(id);
  const n = Number(raw.plays);
  out.plays = Number.isFinite(n) ? Math.max(0, Math.min(1e6, Math.floor(n))) : 0;
  return out;
}

export function loadSpots(storage) {
  try {
    const text = storage ? storage.getItem(SPOTS_KEY) : null;
    if (typeof text === 'string' && text.length <= SPOTS_MAX_TEXT) return sanitizeSpots(JSON.parse(text));
  } catch {
    /* a broken record starts empty */
  }
  return emptySpots();
}

export function saveSpots(storage, state) {
  try {
    if (storage) storage.setItem(SPOTS_KEY, JSON.stringify(sanitizeSpots(state)));
    return true;
  } catch {
    return false;
  }
}

/** Marks a spot found and counts a play. True the first time it is found. */
export function enterSpot(state, id) {
  state.plays = Math.min(1e6, (state.plays | 0) + 1);
  if (!SPOT_IDS.includes(id) || state.found.includes(id)) return false;
  state.found.push(id);
  return true;
}
