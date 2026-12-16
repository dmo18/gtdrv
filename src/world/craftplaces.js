// Extra craft at real places of a region, on top of the generated pier and
// helipad (world/regioncontent.js dressRegion): a dock on a creek with jet
// skis and a speedboat, and a film-set backlot with a tank (D 2026-12-10:
// "there's really no place to drive boats or fly airplanes ... I don't see
// tanks anywhere"). Every place also gets a map icon (city.pois).
//
// Pure and seeded by position only: no DOM, no three.js, no randomness, so
// the same region data always gives the same places. A place that does not
// fit (no water, no open ground) is skipped, never forced.
import { openGroundNear } from './secrets.js';

const hyp = Math.hypot;
const r1 = (v) => Math.round(v * 10) / 10;
const TAU = Math.PI * 2;
const NEAR = [];

// The places of each region. anchor: a real point (x east, z south, m)
// that the search starts from; reach: how far from it a spot may be.
//   dock: { label, anchor, reach, boats: [spec ids], minWidth }
//     a short dock along the bank of a creek or canal, boats moored beside
//     it bow along the bank (the creek stays open to drive).
//   backlot: { label, anchor, reach, tanks: [spec ids] }
//     open ground (a parking lot) with the tanks parked side by side.
export const CRAFT_PLACES = {
  'south-beach': {
    piers: [
      // Sunset Harbor, by Purdy Avenue and 18th Street: the real marina on
      // the Biscayne Bay shore. A pier straight out west into the bay, with
      // a seaplane at its end (the bay is 600 m and more wide here and runs
      // 4 km north and south).
      { label: 'Sunset Harbor Marina', from: { x: 3530, z: -1530 }, dx: -1, dz: 0, boats: ['speedboat', 'yacht', 'jetski', 'fisher'], seaplane: true },
      // The marina by Alton Road below 5th Street (v0.58): boats on the bay
      // south of Venetian Way, which the causeway fill cuts off from Sunset
      // Harbor, so the ship channel and the south bay have their own.
      { label: 'Pointe Marina', from: { x: 4000, z: 1000 }, dx: -1, dz: 0, boats: ['speedboat', 'dinghy', 'jetski', 'fisher'] },
    ],
    docks: [
      // Indian Creek by 41st Street: the real creek between Indian Creek
      // Drive and Pine Tree Drive, about 60 to 120 m wide, lined with
      // private docks; it runs north past the edge of the map.
      { label: 'Indian Creek Dock', anchor: { x: 5530, z: -3700 }, reach: 420, boats: ['jetski', 'speedboat', 'jetski'], minWidth: 45 },
    ],
    backlots: [
      // The surface lots by Collins Park and 21st Street, where film and
      // photo shoots set up by the beach. The tank is a film prop on a
      // movie set (Teen tone: a set piece, not an army base).
      { label: 'Collins Park Backlot', anchor: { x: 5210, z: -1865 }, reach: 260, tanks: ['rustback'] },
    ],
  },
};

// A seaplane berth beside a pier (any pier rect, axis-aligned, running
// out to sea along (dx, dz)): fuselage along the deck near its far end,
// SEAPLANE_OFF m from the deck edge (the side exit, width / 2 + 0.8 m
// from the center, lands about a meter in on the deck; the high wing
// passes over the rail), clear of the moored boats, open water ahead.
// Returns an aircraft spot or null.
export const SEAPLANE_OFF = 5.6;
export function seaplaneBerth(city, pier, dx, dz) {
  const half = dx ? (pier.z1 - pier.z0) / 2 : (pier.x1 - pier.x0) / 2;
  const ex = dx ? (dx > 0 ? pier.x1 : pier.x0) : (pier.x0 + pier.x1) / 2;
  const ez = dz ? (dz > 0 ? pier.z1 : pier.z0) : (pier.z0 + pier.z1) / 2;
  const px = -dz, pz = dx;
  for (const side of [1, -1]) {
    const x = r1(ex - dx * 4.8 + px * side * (half + SEAPLANE_OFF)), z = r1(ez - dz * 4.8 + pz * side * (half + SEAPLANE_OFF));
    if (city.shoreDist(x, z) > -6) continue;
    if ((city.boatSpots || []).some((b) => hyp(b.x - x, b.z - z) < 12)) continue;
    let open = true;
    for (let d = 10; d <= 120 && open; d += 10) if (city.shoreDist(x + dx * d, z + dz * d) > -8) open = false;
    if (!open) continue;
    return { x, z, heading: Math.atan2(dz, dx), spec: 'seaplane' };
  }
  return null;
}

const rectDist = (r, x, z) => hyp(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));

// The downhill direction of the shore field at (x, z): toward the water.
function towardWater(city, x, z, out) {
  const gx = city.shoreDist(x + 3, z) - city.shoreDist(x - 3, z);
  const gz = city.shoreDist(x, z + 3) - city.shoreDist(x, z - 3);
  const l = hyp(gx, gz) || 1;
  out.x = -gx / l;
  out.z = -gz / l;
  return out;
}

// Water from (x, z) straight along (dx, dz) to the far bank (m), up to max.
function waterRun(city, x, z, dx, dz, max) {
  let d = 0;
  while (d < max && city.shoreDist(x + dx * d, z + dz * d) < 0) d += 1;
  return d;
}

// A dock on the bank nearest `anchor`: the bank runs along one axis (the
// dock is a rect like every pier), land behind it is clear of roads and
// buildings, the water in front is at least minWidth wide all along.
// Returns { pier, boats } or null.
export function findBankDock(city, place) {
  const { anchor, reach = 400, boats = [], minWidth = 40, label } = place;
  const n = { x: 0, z: 0 };
  // The deck starts INLAND m back from the water line and runs DECK m out:
  // the drawn bank (lot cells) reaches a few meters past the line, and the
  // boats must float in water that looks like water.
  const LEN = 34, DECK = 7, INLAND = 2;
  const c = city.crop;
  for (let r = 0; r <= reach; r += 6) {
    const steps = r ? Math.max(8, Math.round((TAU * r) / 6)) : 1;
    for (let k = 0; k < steps; k++) {
      const a = (k / steps) * TAU;
      const x = anchor.x + Math.cos(a) * r, z = anchor.z + Math.sin(a) * r;
      if (c && (x < c.x0 + 60 || x > c.x1 - 60 || z < c.z0 + 60 || z > c.z1 - 60)) continue;
      const s = city.shoreDist(x, z);
      if (s < 0.5 || s > 2.5) continue;
      towardWater(city, x, z, n);
      // The bank must run along an axis (within about 25 degrees).
      const alongX = Math.abs(n.z) > 0.9, alongZ = Math.abs(n.x) > 0.9;
      if (!alongX && !alongZ) continue;
      const wx = alongZ ? Math.sign(n.x) : 0, wz = alongX ? Math.sign(n.z) : 0;
      const ax = alongZ ? 0 : 1, az = alongZ ? 1 : 0; // along the bank
      // The water edge, the deck from 1 m on land to DECK m out.
      let ex = x, ez = z;
      for (let i = 0; i < 12 && city.shoreDist(ex, ez) > 0; i++) { ex += wx * 0.5; ez += wz * 0.5; }
      const x0 = ex - wx * INLAND - ax * (LEN / 2), x1 = ex + wx * DECK + ax * (LEN / 2);
      const z0 = ez - wz * INLAND - az * (LEN / 2), z1 = ez + wz * DECK + az * (LEN / 2);
      const pier = { x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1) };
      if ((city.piers || []).some((p) => rectDist(p, ex, ez) < 120)) continue;
      // All along the bank: water in front at least minWidth across, land behind.
      let ok = true;
      for (let t = -LEN / 2; t <= LEN / 2 && ok; t += 4) {
        const bx = ex + ax * t, bz = ez + az * t;
        if (city.shoreDist(bx + wx * (DECK + 1), bz + wz * (DECK + 1)) > -1) ok = false;
        else if (waterRun(city, bx + wx * (DECK + 1), bz + wz * (DECK + 1), wx, wz, minWidth) < minWidth - DECK - 1) ok = false;
        else if (!city.isLand(bx - wx * 3, bz - wz * 3)) ok = false;
      }
      if (!ok) continue;
      // The bank behind: no road, no building within 8 m of the deck.
      for (let d = 0; d <= 8 && ok; d += 2) {
        for (let t = -LEN / 2; t <= LEN / 2 && ok; t += 4) {
          const bx = ex + ax * t - wx * d, bz = ez + az * t - wz * d;
          if (city.onRoad(bx, bz)) ok = false;
        }
      }
      if (!ok) continue;
      city.buildingsNear(pier.x0 - 2, pier.z0 - 2, pier.x1 + 2, pier.z1 + 2, NEAR);
      if (NEAR.length) continue;
      // The boats, bow along the bank, one after another beside the deck.
      const heading = Math.atan2(az, ax);
      const spots = [];
      let along = -LEN / 2 + 5;
      for (const spec of boats) {
        const half = spec === 'jetski' ? 0.6 : spec === 'speedboat' ? 1.2 : 2;
        const len = spec === 'jetski' ? 3.2 : spec === 'speedboat' ? 6.6 : 10;
        const off = DECK + half + 0.4;
        const bx = ex + ax * (along + len / 2) + wx * off, bz = ez + az * (along + len / 2) + wz * off;
        if (city.shoreDist(bx, bz) > -(half + 0.5)) { ok = false; break; }
        spots.push({ x: r1(bx), z: r1(bz), heading, spec });
        along += len + 2;
      }
      if (!ok || along > LEN / 2 + 8) continue;
      pier.label = label;
      pier.dock = true;
      return { pier, boats: spots, x: r1(ex), z: r1(ez), wx, wz };
    }
  }
  return null;
}

// Open ground for the backlot nearest `anchor`: a disc wide enough for the
// tanks side by side. Returns { x, z, tanks: [{ x, z, heading, spec }] } or null.
export function findBacklot(city, place) {
  const { anchor, reach = 240, tanks = [] } = place;
  const R = 6 + 4 * Math.max(0, tanks.length - 1);
  for (let r = 0; r <= reach; r += 4) {
    const steps = r ? Math.max(8, Math.round((TAU * r) / 4)) : 1;
    for (let k = 0; k < steps; k++) {
      const a = (k / steps) * TAU;
      const x = r1(anchor.x + Math.cos(a) * r), z = r1(anchor.z + Math.sin(a) * r);
      if (!openGroundNear(city, x, z, R, 6)) continue;
      // The tanks face the nearest road (drive straight off the lot).
      let best = 0, bd = Infinity;
      for (let i = 0; i < 16; i++) {
        const h = (i / 16) * TAU;
        let d = 0;
        while (d < 80 && !city.onRoad(x + Math.cos(h) * d, z + Math.sin(h) * d)) d += 2;
        if (d < bd) { bd = d; best = h; }
      }
      const out = [];
      tanks.forEach((spec, i) => {
        const side = (i - (tanks.length - 1) / 2) * 8;
        out.push({ x: r1(x - Math.sin(best) * side), z: r1(z + Math.cos(best) * side), heading: Math.round(best * 100) / 100, spec, place: 'backlot' });
      });
      return { x, z, tanks: out };
    }
  }
  return null;
}

// A pier straight out from `from` along (dx, dz) (an axis): walks to the
// water line, then LEN m out (8 m back on land), boats on both sides as
// the hand piers (miami.js addPier). Returns { pier, boats, x, z } or null
// when there is no water within 120 m or the bank end is built on.
export function straightPier(city, place) {
  const { from, dx, dz, boats = [], label } = place;
  let x = from.x, z = from.z;
  for (let k = 0; k < 60 && city.shoreDist(x, z) > 0; k++) { x += dx * 2; z += dz * 2; }
  if (city.shoreDist(x, z) > 0) return null;
  const LEN = 64, HALF = 2.6;
  const ex = x + dx * LEN, ez = z + dz * LEN;
  const bx = x - dx * 8, bz = z - dz * 8;
  const pier = dx
    ? { x0: Math.min(bx, ex), x1: Math.max(bx, ex), z0: z - HALF, z1: z + HALF }
    : { x0: x - HALF, x1: x + HALF, z0: Math.min(bz, ez), z1: Math.max(bz, ez) };
  for (let d = 12; d <= LEN + 30; d += 6) if (city.shoreDist(x + dx * d, z + dz * d) > -2) return null;
  city.buildingsNear(pier.x0 - 1, pier.z0 - 1, pier.x1 + 1, pier.z1 + 1, NEAR);
  if (NEAR.length) return null;
  pier.label = label;
  const spots = boats.map((spec, k) => {
    const side = k % 2 ? 1 : -1;
    const d = 22 + Math.floor(k / 2) * 18;
    const off = HALF + 3.2;
    return { x: r1(dx ? x + dx * d : x + side * off), z: r1(dx ? z + side * off : z + dz * d), heading: Math.atan2(dz, dx), spec };
  });
  return { pier, boats: spots, x: r1(x), z: r1(z), dx, dz };
}

// Adds the region's piers, docks and backlots to the city (piers, boatSpots,
// tankSpots, pois). Idempotent (city.craftPlaces).
export function placeRegionCraft(city) {
  const region = city && city.region;
  const t = region && CRAFT_PLACES[region.id];
  if (!t || city.craftPlaces) return city;
  city.craftPlaces = { piers: [], docks: [], backlots: [] };
  for (const place of t.piers || []) {
    const p = straightPier(city, place);
    if (!p) continue;
    city.piers.push(p.pier);
    for (const b of p.boats) city.boatSpots.push(b);
    city.pois.push({ type: 'marina', x: r1(p.x + p.dx * 20), z: r1(p.z + p.dz * 20), label: place.label });
    if (place.seaplane) {
      const sea = seaplaneBerth(city, p.pier, p.dx, p.dz);
      if (sea) {
        city.aircraftSpots.push(sea);
        city.pois.push({ type: 'seaplane', x: sea.x, z: sea.z, label: 'Seaplane' });
      }
    }
    city.craftPlaces.piers.push(p);
  }
  for (const place of t.docks || []) {
    const d = findBankDock(city, place);
    if (!d) continue;
    city.piers.push(d.pier);
    for (const b of d.boats) city.boatSpots.push(b);
    city.pois.push({ type: 'marina', x: r1(d.x + d.wx * 12), z: r1(d.z + d.wz * 12), label: place.label });
    city.craftPlaces.docks.push(d);
  }
  for (const place of t.backlots || []) {
    const b = findBacklot(city, place);
    if (!b) continue;
    if (!city.tankSpots) city.tankSpots = [];
    for (const s of b.tanks) {
      city.tankSpots.push(s);
      for (let i = (city.parkingSpots || []).length - 1; i >= 0; i--) {
        if (hyp(city.parkingSpots[i].x - s.x, city.parkingSpots[i].z - s.z) < 8) city.parkingSpots.splice(i, 1);
      }
    }
    city.pois.push({ type: 'backlot', x: b.x, z: b.z, label: place.label });
    city.craftPlaces.backlots.push(b);
  }
  return city;
}
