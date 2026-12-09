// RESPAWN placement (H4). Pure: finds the nearest legal spot to a point.
//   car   : on a road, clear of buildings, props and other solids
//   foot  : a road or the sidewalk beside one (within SIDEWALK m of road)
//   boat  : open water
// `city` offers isLand, mainShore, shoreDist, onRoad, inBuilding (any may be
// missing in a small test world); `collision` offers resolveCircle.
const STEP = 3; // m between candidate rings
const RING = 12; // candidates on the first ring; later rings scale with radius
export const SIDEWALK = 6; // m from a road that still counts as sidewalk
// Busted or knocked out: a safehouse takes the player in only when it is
// this close (m); further away they are let go nearby instead, so a bust
// never sends them back across the map to the start.
export const HOME_NEAR = 250;

function dry(city, x, z) {
  if (!city) return true;
  if (city.isLand && !city.isLand(x, z)) return false;
  if (city.mainShore && city.mainShore(x, z) < 2) return false;
  if (city.isGround && !city.isGround(x, z)) return false;
  return true;
}

function clearOfSolids(city, collision, x, z, r) {
  if (city && city.inBuilding && city.inBuilding(x, z, r + 1)) return false;
  if (collision && collision.resolveCircle(x, z, r, 0).hit) return false;
  return true;
}

function nearRoad(city, x, z, reach) {
  if (!city || !city.onRoad) return true;
  if (city.onRoad(x, z)) return true;
  if (reach <= 0) return false;
  return city.onRoad(x + reach, z) || city.onRoad(x - reach, z) || city.onRoad(x, z + reach) || city.onRoad(x, z - reach);
}

// Is (x, z) a legal spot for `mode` ('car', 'foot' or 'boat')?
export function legalSpot(city, collision, x, z, mode) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  if (mode === 'boat') {
    if (!city || !city.shoreDist) return true;
    return city.shoreDist(x, z) < -6 && !(collision && collision.resolveCircle(x, z, 3, 0).hit);
  }
  if (!dry(city, x, z)) return false;
  if (mode === 'car') {
    if (city && city.onRoad && !(city.onRoad(x, z) && city.onRoad(x + 1.4, z) && city.onRoad(x - 1.4, z)
      && city.onRoad(x, z + 1.4) && city.onRoad(x, z - 1.4))) return false;
    return clearOfSolids(city, collision, x, z, 2.4);
  }
  return nearRoad(city, x, z, SIDEWALK) && clearOfSolids(city, collision, x, z, 0.6);
}

// Nearest legal spot within maxR of (x, z), written to out { x, z, ok }.
// A foot search that finds no road or sidewalk falls back to any dry open
// ground. When nothing qualifies out.ok is false and out is the input point.
export function findRespawnSpot(city, collision, x, z, mode, out, maxR = 150) {
  out.x = x;
  out.z = z;
  out.ok = false;
  const modes = mode === 'foot' ? ['foot', 'open'] : [mode];
  for (let m = 0; m < modes.length; m++) {
    const md = modes[m];
    const test = md === 'open'
      ? (px, pz) => dry(city, px, pz) && clearOfSolids(city, collision, px, pz, 0.6)
      : (px, pz) => legalSpot(city, collision, px, pz, md);
    if (test(x, z)) {
      out.ok = true;
      return out;
    }
    for (let r = STEP; r <= maxR; r += STEP) {
      const n = Math.max(RING, Math.round((2 * Math.PI * r) / STEP));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * 2 * Math.PI;
        const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if (test(px, pz)) {
          out.x = px;
          out.z = pz;
          out.ok = true;
          return out;
        }
      }
    }
  }
  return out;
}
