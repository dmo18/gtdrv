// Developer teleport (map, after the hidden unlock in About): where the
// player lands for a tap at (x, z). Pure: no three.js, no DOM.
//
//   on foot      : a road or sidewalk spot clear of buildings and water
//                  (a tap on the water lands on the nearest shore)
//   car or tank  : on a road, clear of buildings, props and every other
//                  vehicle's footprint (a tap on the water: the nearest road)
//   boat         : open water clear of other boats (a tap on land: the
//                  nearest open water)
//   aircraft     : in the air it keeps its height and speed and only moves
//                  over the tap; on the ground it is set down like a car
//
// out: { x, z, heading, ok, mode } with mode 'foot', 'car', 'boat' or 'air'.
import { findRespawnSpot, legalSpot, respawnHeading } from './respawn.js';
import { carOnSpot, SPAWN_GAP } from './spawnclear.js';

export const TELEPORT_REACH = 600; // m searched round the tap
export const AIR_Y = 5; // m: an aircraft above this is flying
const STEP = 3;
const RING = 12;
const near = { x: 0, z: 0, ok: false };

export function teleportMode(craft) {
  if (!craft) return 'foot';
  if (craft.kind === 'boat') return 'boat';
  if ((craft.kind === 'plane' || craft.kind === 'heli') && (craft.y || 0) > AIR_Y && !craft.onGround) return 'air';
  return 'car';
}

// Is the craft's footprint at (x, z, heading) clear of every other vehicle?
function clearOfCars(vehicles, craft, x, z, heading) {
  const s = craft.spec || craft;
  const hl = (s.length || 4.6) / 2, hw = (s.width || 1.9) / 2;
  return !carOnSpot(null, x, z, heading, hl, hw, SPAWN_GAP, craft, vehicles || []);
}

export function planTeleport(city, collision, vehicles, x, z, craft, out, reach = TELEPORT_REACH) {
  out.x = x;
  out.z = z;
  out.heading = craft ? craft.heading || 0 : 0;
  out.ok = false;
  out.mode = teleportMode(craft);
  if (!Number.isFinite(x) || !Number.isFinite(z)) return out;
  if (out.mode === 'air') {
    out.ok = true;
    return out;
  }
  if (out.mode === 'foot') {
    findRespawnSpot(city, collision, x, z, 'foot', near, reach);
    out.x = near.x;
    out.z = near.z;
    out.ok = near.ok;
    return out;
  }
  // A craft: the nearest legal spot whose footprint meets no other vehicle.
  const kind = out.mode;
  const head = (px, pz) => (kind === 'car' ? respawnHeading(city, px, pz, out.heading) : out.heading);
  let h = head(x, z);
  if (legalSpot(city, collision, x, z, kind) && clearOfCars(vehicles, craft, x, z, h)) {
    out.heading = h;
    out.ok = true;
    return out;
  }
  for (let r = STEP; r <= reach; r += STEP) {
    const n = Math.max(RING, Math.round((2 * Math.PI * r) / STEP));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * 2 * Math.PI;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (!legalSpot(city, collision, px, pz, kind)) continue;
      h = head(px, pz);
      if (!clearOfCars(vehicles, craft, px, pz, h)) continue;
      out.x = px;
      out.z = pz;
      out.heading = h;
      out.ok = true;
      return out;
    }
  }
  return out;
}
