// Where the three walk-in places stand on South Beach (docs/DESIGN_SB.md
// D2). Pure. Each place takes the door of a real street front on Ocean
// Drive (world/sbfronts.js planFronts, city.fronts): the three fronts with
// an invented name that are nearest the start, so no real venue's name is
// turned into a shop. The widest of the three is the car showroom.
import { SHOP_IDS } from '../core/shopstock.js';
import { createWalker, stepWalker } from '../entities/onfoot.js';

export const PLACE_MAX_M = 400; // a place is at most this far from the start

// Can a walker get from the sidewalk in front of a face to its door spot?
function walkable(f, reach, city) {
  const ox = f.door.x - f.nx * 0.6, oz = f.door.z - f.nz * 0.6;
  const far = Math.max(1.5, f.gap - 0.9);
  if (plantAcross(city, ox + f.nx * far, oz + f.nz * far, ox + f.nx * 0.9, oz + f.nz * 0.9)) return false;
  return reach(ox + f.nx * far, oz + f.nz * far, ox + f.nx * 0.9, oz + f.nz * 0.9);
}
// A hedge, a bed of shrubs or a fence lies across the way to the door.
// They are soft (walked through, world/propsolid.js), but a shop door
// behind a hedge still reads wrong: such a front is passed over, as it
// was when a hedge was solid.
const ROWS = new Set(['hedge', 'bed', 'fence']);
const FEATS = [];
function plantAcross(city, x0, z0, x1, z1) {
  if (!city || !city.lotAt || !city.dressLot) return false;
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.25));
  let last = null;
  for (let k = 0; k <= n; k++) {
    const x = x0 + ((x1 - x0) * k) / n, z = z0 + ((z1 - z0) * k) / n;
    const lot = city.lotAt(x, z);
    if (!lot) continue;
    if (lot !== last) { city.dressLot(lot, FEATS); last = lot; }
    for (const q of FEATS) {
      if (!ROWS.has(q.kind)) continue;
      const c = Math.cos(q.heading || 0), s = Math.sin(q.heading || 0), dx = x - q.x, dz = z - q.z;
      if (Math.abs(dx * c + dz * s) <= (q.l || 0) / 2 + 0.35 && Math.abs(-dx * s + dz * c) <= (q.w || 0) / 2 + 0.35) return true;
    }
  }
  return false;
}

/**
 * A reach test on a collision world: a walker (entities/onfoot.js) is
 * walked from one point toward the other, sliding along what it meets, and
 * has 15 s to come within half a meter.
 */
export function walkReach(collision) {
  const world = { collision, city: null, crafts: [] };
  const ctl = { moveX: 0, moveY: 1 };
  return (x0, z0, x1, z1) => {
    const w = createWalker(x0, z0, 0);
    for (let n = 0; n < 900; n++) {
      if (Math.hypot(x1 - w.x, z1 - w.z) < 0.5) return true;
      stepWalker(w, ctl, 1 / 60, world, Math.atan2(z1 - w.z, x1 - w.x));
    }
    return false;
  };
}

/**
 * The places of a city: [{ id, front, door: { x, z }, frame, car: { x, z,
 * heading } }], in SHOP_IDS order; an empty list on a map without fronts.
 * door: where the player stands to be offered ENTER (on the street side);
 * frame: the door's frame for world/interiors.js; car: where a bought car
 * is put (the curb lane in front of the door, facing with the traffic).
 * reach(x0, z0, x1, z1): optional, true when a walker gets from the first
 * point to the second (walkReach on the street's collision); a front whose
 * door cannot be walked to from the sidewalk (a hedge in the way) is
 * passed over.
 */
export function planPlaces(city, reach = null) {
  const fronts = city && Array.isArray(city.fronts) ? city.fronts : [];
  const sp = city && city.spawn;
  if (!fronts.length || !sp) return [];
  const dist = (f) => Math.hypot(f.door.x - sp.x, f.door.z - sp.z);
  const near = [];
  for (const f of fronts.filter((f) => !f.real && dist(f) <= PLACE_MAX_M).sort((a, b) => dist(a) - dist(b) || a.id - b.id)) {
    if (near.length < 3 && (!reach || walkable(f, reach, city))) near.push(f);
  }
  if (near.length < 3) return [];
  // The widest front is the showroom; the other two keep their order from the start.
  let wide = 0;
  for (let i = 1; i < 3; i++) if (near[i].w > near[wide].w) wide = i;
  const rest = near.filter((_, i) => i !== wide);
  const pick = { showroom: near[wide], gear: rest[0], clothing: rest[1] };
  return SHOP_IDS.map((id) => {
    const f = pick[id];
    // front.door is 0.6 m in front of the face, at its middle.
    const frame = { ox: f.door.x - f.nx * 0.6, oz: f.door.z - f.nz * 0.6, tx: f.tx, tz: f.tz, nx: f.nx, nz: f.nz };
    const out = f.gap + 0.9; // past the curb, in the curb lane
    return {
      id, front: f.id, name: f.name,
      door: { x: frame.ox + f.nx * 0.9, z: frame.oz + f.nz * 0.9 },
      frame,
      car: { x: frame.ox + f.nx * out, z: frame.oz + f.nz * out, heading: Math.atan2(f.nx, -f.nz) },
    };
  });
}

/**
 * Marks the fronts that hold a place (front.shop = the place's id), so the
 * street front leaves its own neon name out (world/sbfronts.js emitFront)
 * and the shop's name board is the one name on the building.
 */
export function markShopFronts(city, places) {
  const fronts = city && Array.isArray(city.fronts) ? city.fronts : [];
  for (const f of fronts) if (f.shop) f.shop = '';
  for (const pl of places || []) {
    const f = fronts.find((x) => x.id === pl.front);
    if (f) f.shop = pl.id;
  }
  return places;
}
