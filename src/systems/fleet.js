// Puts boats at the piers and aircraft at the airfield, and quietly
// puts a fresh one back when its spot has been empty for a while and
// the player is far away, so there is always something to ride.
//
// Nothing is built at the start (docs/PLAN_V2.md 5.3 H1): the craft are
// made in play, nearest berth first, one in a step through the shared spawn
// gate (core/spatial.js): the berths within FLEET_LIVE_M of the player, and
// later the others as the player comes near them, so no step builds a burst
// of meshes.
import { createBoat, BOAT_SPECS } from '../entities/boat.js';
import { createAircraft, AIRCRAFT_SPECS } from '../entities/aircraft.js';
import { createTank, TANK_SPECS } from '../entities/tank.js';
import { createVehicle, VEHICLE_SPECS } from '../entities/vehicle.js';
import { planBikeSpots, planShowroomCars } from '../world/bikespots.js';
import { beginSpawnStep, takeSpawn, belowLiveCap, createWarmer, SPAWNER } from '../core/spatial.js';

const RESPAWN_DIST = 260;
// Only the berths round the player hold a craft (D 2026-12-20: "when you
// exit your car ... there's no traffic anywhere"). Every berth of the map
// alive at once (41 craft on South Beach, most 1.5 to 4.5 km off) took the
// room under the shared live cap (core/spatial.js LIVE_CAP) that the curb
// cars need, so 8 of the 40 parked cars stood round the player. A berth
// is filled once the player comes within FLEET_LIVE_M, and an untouched
// craft at its berth is put away again past FLEET_DROP_M (far past where a
// craft is drawn, so nobody sees it go); its fixed color brings it back the same.
export const FLEET_LIVE_M = 700, FLEET_DROP_M = 900;
const AT_BERTH_M = 1.5; // a craft this near its berth, never boarded, is untouched
const ADOPT_R = 40; // m: as session.js NEAR_FLEET
// The special craft. Nothing is bought any more: they sit at their
// berths from the start like every other craft.
export const PREMIUM = ['jet', 'stunt', 'heavyheli', 'yacht'];

// Boats are moored alongside their pier: the city's berth is 3.2 m out
// from the pier edge, so the hull floated 1 to 2 m off it and the player
// could not step out at the berth ("Pull up to a pier to get out", every
// berth of the five regions). The berth slides sideways until the hull's
// side is BERTH_GAP off the nearest pier within BERTH_REACH (the step out,
// onfoot.js exitPosition, lands 0.8 m past the hull, clear of the pier rail).
export const BERTH_GAP = 0.15, BERTH_REACH = 8;
export function mooredBerth(s, piers, out = { x: s.x, z: s.z }) {
  out.x = s.x;
  out.z = s.z;
  const spec = BOAT_SPECS[s.spec];
  if (!spec || !piers) return out;
  let best = null, bd = BERTH_REACH, bx = 0, bz = 0;
  for (const p of piers) {
    const px = Math.max(p.x0, Math.min(p.x1, s.x)), pz = Math.max(p.z0, Math.min(p.z1, s.z));
    const d = Math.hypot(px - s.x, pz - s.z);
    if (d > 1e-6 && d < bd) { bd = d; best = p; bx = px; bz = pz; }
  }
  const want = spec.width / 2 + BERTH_GAP;
  if (!best || bd <= want) return out;
  const k = (bd - want) / bd;
  out.x = s.x + (bx - s.x) * k;
  out.z = s.z + (bz - s.z) * k;
  return out;
}

export function createFleet(game) {
  const spots = [];
  for (const s of game.city.boatSpots) spots.push({ ...s, ...mooredBerth(s, game.city.piers), make: createBoat, craft: null, made: false });
  for (const s of game.city.aircraftSpots) spots.push({ ...s, make: createAircraft, craft: null, made: false });
  // Tanks wait at the depot and in Cinder Row (docs/ARMS.md section 3).
  for (const s of game.city.tankSpots || []) spots.push({ ...s, make: createTank, craft: null, made: false });
  // Two motorcycles wait at the curb by the car showroom (world/bikespots.js).
  for (const s of planBikeSpots(game.city)) spots.push({ ...s, make: createVehicle, craft: null, made: false });
  // The Vesper GT, Outlaw 728 and Solstice RS wait behind the showroom's delivery spot.
  for (const s of planShowroomCars(game.city)) spots.push({ ...s, make: createVehicle, craft: null, made: false });
  // The first mesh of each berth's model is built behind the title (or at Play, game.finishWarm),
  // not by the fill: the first of a model cost 14 to 94 ms in node, and the far berths (the
  // Seagrape Airstrip's dozen aircraft) were filled one every FAR_EVERY steps in the first
  // seconds of play, a hitch each (plan 2.2). Later ones of a model reuse its parts.
  // The body color is baked into a model's parts, so each berth's color is fixed here (by its
  // index, no draw) and that model and color is the one warmed.
  const models = [];
  const seenModel = new Set();
  for (let i = 0; i < spots.length; i++) {
    const s = spots[i];
    const spec = s.make === createBoat ? BOAT_SPECS[s.spec] : s.make === createAircraft ? AIRCRAFT_SPECS[s.spec]
      : s.make === createTank ? TANK_SPECS[s.spec] : VEHICLE_SPECS[s.spec];
    if (!spec) continue;
    if (s.make !== createVehicle && spec.colors && spec.colors.length) s.color = spec.colors[(i * 7 + 3) % spec.colors.length];
    s.kind = s.make === createBoat ? 'boat' : s.make === createAircraft ? spec.kind : s.make === createTank ? 'tank' : 'car';
    const key = spec.id + ':' + s.color;
    if (seenModel.has(key)) continue;
    seenModel.add(key);
    models.push([s.kind, spec, s.color]);
  }
  const warmer = createWarmer(models, 6, 4);
  let timer = 0;
  let order = null; // spot indices, nearest the player first (set on the first step)
  let next = 0;

  function fill(s) {
    s.made = true;
    const c = s.make(s.spec, s.x, s.z, s.heading, game.rng);
    if (!game.kinds[c.kind]) return;
    if (s.color !== undefined) c.color = s.color;
    c.home = s;
    s.craft = c;
    game.addVehicle(c);
  }

  // A craft of this spec already by the berth (a restored save made it
  // before the berth was filled, or one the player left there) becomes the
  // berth's own: never two. True when one did.
  function adopt(s) {
    const vs = game.vehicles || [];
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i];
      if (!v.removed && !v.home && v.spec && v.spec.id === s.spec && Math.hypot(v.x - s.x, v.z - s.z) < ADOPT_R) {
        v.home = s;
        s.craft = v;
        s.made = true;
        return true;
      }
    }
    return false;
  }

  // The first fill, by distance from the player: the berths within
  // FLEET_LIVE_M. Returns true when done.
  function stepFirstFill() {
    const p = game.player;
    const px = p ? p.x : 0, pz = p ? p.z : 0;
    if (!order) {
      const d = spots.map((s) => Math.hypot(s.x - px, s.z - pz));
      order = spots.map((s, i) => i).sort((a, b) => d[a] - d[b] || a - b);
    }
    while (next < order.length && spots[order[next]].made) next++;
    if (next >= order.length) return true;
    const s = spots[order[next]];
    if (Math.hypot(s.x - px, s.z - pz) > FLEET_LIVE_M) return true; // the rest wait for the player to come near
    if (adopt(s)) {
      next++;
      return next >= order.length;
    }
    // Under the live cap (the parked cars make room within a scan).
    if (!belowLiveCap(game) || !takeSpawn(game)) return false;
    fill(s);
    next++;
    return next >= order.length;
  }

  let filled = false;
  const sys = {
    name: 'fleet',
    spots,
    get ready() {
      return filled;
    },
    // Up to n berth models built now (game.finishWarm); true while some are left.
    warm(n) {
      warmer.buildNow(game, n);
      return !warmer.done;
    },
    get warmed() {
      return warmer.done;
    },
    fixedUpdate(dt) {
      beginSpawnStep(game, SPAWNER.fleet);
      warmer.step(game);
      if (!filled) filled = stepFirstFill();
      timer -= dt;
      if (timer > 0) return;
      timer = 2;
      const p = game.player;
      for (const s of spots) {
        const ds = Math.hypot(p.x - s.x, p.z - s.z);
        const c = s.craft;
        if (!s.made) {
          // Not made yet, or put away: made once the player is near.
          if (ds > FLEET_LIVE_M || adopt(s)) continue;
          if (belowLiveCap(game) && takeSpawn(game)) fill(s);
          else timer = 0; // gate full this step: try again next step
          continue;
        }
        const away = !c || c.removed || Math.hypot(c.x - s.x, c.z - s.z) > 25 || c.wrecked;
        if (!away) {
          // Untouched at its berth and the player far off: put away.
          if (ds > FLEET_DROP_M && c !== p.vehicle && !c.driver && Math.hypot(c.x - s.x, c.z - s.z) < AT_BERTH_M) {
            game.removeVehicle(c);
            if (c.home === s) c.home = null;
            s.craft = null;
            s.made = false;
          }
          continue;
        }
        if (c && c === p.vehicle) continue;
        if (ds < RESPAWN_DIST) continue;
        // Clear away a wreck or abandoned craft that is also far from the player.
        if (c && !c.removed && Math.hypot(p.x - c.x, p.z - c.z) > RESPAWN_DIST) game.removeVehicle(c);
        if (!c || c.removed) {
          s.craft = null;
          s.made = false; // a fresh one when the player is near (above)
          if (ds <= FLEET_LIVE_M) {
            if (belowLiveCap(game) && takeSpawn(game)) fill(s);
            else timer = 0;
          }
        } else s.craft = null;
      }
    },
  };
  return sys;
}
