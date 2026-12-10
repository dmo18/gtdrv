// The story's safehouses in the running game (docs/DESIGN_PLAY.md 3.3, 3.4
// and 4, package 7), generalized from package 4's Room 6: each granted
// house is a pin on the map, a respawn point (game.homeSpot), car bays (the
// reward cars, always back after a wreck), a boat slip or a helicopter pad,
// a wardrobe at its door (ENTER on foot: the next owned outfit) and a
// hideout (police.js asks `hideout`: stars clear on arrival with nobody in
// sight). The places are src/world/safehouses.js; which reward stands where
// is core/story.js (grantedOfKind, room6Bays).
//
// A bay is filled only while the player is BAY_FAR away (no car pops up in
// view), except on the first look after a load (behind the loading screen).
// Rules run with a fake game in node: no DOM, no scene needed.
import { HOUSES, HOUSE_BY_ID, housePlaces, HIDEOUT_R, DOOR_R } from '../world/safehouses.js';
import { rewardOf, room6Bays } from '../core/story.js';
import { VARGA_CODE, BIGTIDE_CODE } from '../core/custom.js';
import { nextOutfit, outfitOf } from '../core/shopstock.js';
import { createVehicle, VEHICLE_SPECS } from '../entities/vehicle.js';
import { createBoat, BOAT_SPECS } from '../entities/boat.js';
import { createAircraft, AIRCRAFT_SPECS } from '../entities/aircraft.js';
import { mooredBerth } from './fleet.js';
import { garageRemove } from '../core/garage.js';
import { trophyOf, trophyCars, TROPHIES } from '../core/sidejobs.js';
import { createTank, TANK_SPECS } from '../entities/tank.js';
import { SWAT_SPEC } from './police.js';

export const BAY_EVERY = 30; // steps between looks at the bays
export const BAY_FAR = 50; // m: a bay is filled only while the player is this far
export const BAY_MOVED = 25; // m: a bay craft driven this far away is gone from the bay
export const BAY_CLEAR = 3.5; // m: an untended car this near a bay is moved off by the valet
export const HIDE_SPEED = 3; // m/s: slower than this inside a hideout clears the stars
const CODES = { varga: VARGA_CODE, bigtide: BIGTIDE_CODE };
const MAKE = { car: createVehicle, boat: createBoat, heli: createAircraft, tank: createTank };
const SPECS = { car: VEHICLE_SPECS, boat: BOAT_SPECS, heli: AIRCRAFT_SPECS, tank: TANK_SPECS };
// Wanted trophies (docs/DESIGN_PLAY.md 3.4, package 10; core/sidejobs.js
// TROPHIES): the patrol car and the SWAT truck take Room 6's last bays (the
// story's cars keep the first ones), the tank stands on the lawn across
// Ocean Drive from the hotel. A slot's `want` is a reward id or a trophy id.
const UNIT_SPECS = { swat: SWAT_SPEC };
const wantOf = (id) => rewardOf(id) || trophyOf(id);
const LAWN_FROM = 9; // m past the bay, across the street, where the lawn search starts
const LAWN_STEP = 2;
const LAWN_CLEAR = 4; // m of clear ground around the tank
// The lawn across the street from Room 6: from the bay away from the door, the first clear ground off the road.
function lawnSpot(city, pl) {
  if (!pl || !pl.bays.length) return null;
  const b = pl.bays[0], dx = b.x - pl.door.x, dz = b.z - pl.door.z, l = Math.hypot(dx, dz) || 1;
  const ux = dx / l, uz = dz / l;
  const clear = (x, z) => (!city.isGround || city.isGround(x, z)) && !(city.inBuilding && city.inBuilding(x, z)) && !(city.onRoad && city.onRoad(x, z));
  for (let i = 0; i < 20; i++) {
    const x = b.x + ux * (LAWN_FROM + LAWN_STEP * i), z = b.z + uz * (LAWN_FROM + LAWN_STEP * i);
    if (!clear(x, z)) continue;
    const x2 = x + ux * LAWN_CLEAR, z2 = z + uz * LAWN_CLEAR;
    if (!clear(x2, z2) || !clear(x2 + uz * LAWN_CLEAR, z2 - ux * LAWN_CLEAR) || !clear(x2 - uz * LAWN_CLEAR, z2 + ux * LAWN_CLEAR)) continue;
    return { x: x2, z: z2, heading: b.heading };
  }
  return null;
}

export function createSafehouses(game) {
  const story = game.story;
  const city = game.city;
  const on = !!(story && story.on && city);
  const places = on ? housePlaces(city) : {};
  const toast = (t, s = 3) => { if (game.hud && game.hud.toast) game.hud.toast(t, s, 'info'); };
  const st = () => (game.progress && game.progress.story) || null;
  const granted = (id) => { const s = st(); return !!(s && Array.isArray(s.granted) && s.granted.includes(id)); };
  const isOpen = (h) => !!places[h.id] && granted(h.reward);

  // ---- slots: every bay, slip and pad of every house (made once) ----
  const slots = [];
  for (const h of HOUSES) {
    const pl = places[h.id];
    if (!pl) continue;
    pl.bays.forEach((b, i) => slots.push({ house: h.id, kind: 'car', index: i, x: b.x, z: b.z, heading: b.heading, want: '', craft: null }));
    if (pl.slip) slots.push({ house: h.id, kind: 'boat', index: 0, x: pl.slip.x, z: pl.slip.z, heading: pl.slip.heading, want: '', craft: null });
    if (pl.pad) slots.push({ house: h.id, kind: 'heli', index: 0, x: pl.pad.x, z: pl.pad.z, heading: pl.pad.heading, want: '', craft: null });
    const lawn = h.id === 'room6' ? lawnSpot(city, pl) : null;
    if (lawn) slots.push({ house: h.id, kind: 'tank', index: 0, x: lawn.x, z: lawn.z, heading: lawn.heading, want: '', craft: null });
  }
  let room6Slots = 0;
  for (const s of slots) if (s.house === 'room6' && s.kind === 'car') room6Slots++;
  const TROPHY_CARS = [];
  // The bays are kept free of curb cars (as service.js keeps its homes' spots).
  const parked = game.parkedCars;
  if (parked && parked.spots) {
    for (const ps of parked.spots) {
      if (!ps) continue;
      for (const s of slots) if (s.kind === 'car' && Math.abs(ps.x - s.x) < 3 && Math.abs(ps.z - s.z) < 3) ps.used = true;
    }
  }

  // ---- which reward stands in which slot ----
  // (core/story.js grantedOfKind says the same order; this walks the list in
  // place, so a step allocates nothing.)
  let carAt = -1;
  function nextCar(g) {
    while (carAt >= 0) {
      const id = g[carAt--], r = rewardOf(id);
      if (r && r.kind === 'car') return id;
    }
    return '';
  }
  function newest(g, kind) {
    for (let i = g.length - 1; i >= 0; i--) { const r = rewardOf(g[i]); if (r && r.kind === kind) return g[i]; }
    return '';
  }
  function plan() {
    for (let i = 0; i < slots.length; i++) slots[i].want = '';
    const S = st();
    if (!S || !Array.isArray(S.granted)) return;
    const g = S.granted;
    const boat = newest(g, 'boat'), heli = newest(g, 'heli');
    // Trophy cars stand in Room 6's last bays (the SWAT truck last), the story's cars in the bays before them.
    trophyCars(S.trophies, TROPHY_CARS);
    const tank = Array.isArray(S.trophies) && S.trophies.includes(5) ? TROPHIES[5].id : '';
    // Cars are dealt newest first: Room 6's open bays, then the kiosk's, then the penthouse's.
    carAt = g.length - 1;
    for (let k = 0; k < HOUSES.length; k++) {
      const h = HOUSES[k];
      if (!isOpen(h)) continue;
      const room = h.id === 'room6';
      const nt = room ? Math.min(TROPHY_CARS.length, room6Slots) : 0;
      const open = room ? Math.min(room6Bays(S), room6Slots - nt) : h.bays;
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        if (s.house !== h.id) continue;
        if (s.kind === 'car') s.want = room && s.index >= room6Slots - nt ? TROPHY_CARS[room6Slots - 1 - s.index] : s.index < open ? nextCar(g) : '';
        else if (s.kind === 'tank') s.want = tank;
        else s.want = s.kind === 'boat' ? boat : heli;
      }
    }
  }

  const near = (ax, az, bx, bz, r) => (ax - bx) * (ax - bx) + (az - bz) * (az - bz) <= r * r;
  const drop = (v) => { if (v && !v.removed && game.player.vehicle !== v && game.removeVehicle) game.removeVehicle(v); };
  const BERTH = { x: 0, z: 0 };

  function make(s) {
    const r = wantOf(s.want);
    if (!r || !SPECS[s.kind] || !Object.hasOwn(SPECS[s.kind], r.spec) || !game.addVehicle) return null;
    let x = s.x, z = s.z;
    if (s.kind === 'boat') {
      mooredBerth({ x, z, spec: r.spec }, city.piers, BERTH);
      x = BERTH.x; z = BERTH.z;
    }
    let v;
    try { v = MAKE[s.kind](r.spec, x, z, s.heading, game.rng || null); } catch { return null; }
    if (game.kinds && !game.kinds[v.kind]) return null;
    const spec = SPECS[s.kind][r.spec];
    if (r.unit && UNIT_SPECS[r.unit]) { v.spec = UNIT_SPECS[r.unit]; v.health = v.spec.health; v.color = v.spec.colors[0]; } // the SWAT truck: the SUV chassis in its unit's paint
    else v.color = r.code ? CODES[r.code] : r.color != null ? r.color : spec.colors ? spec.colors[0] : v.color;
    v.home = s; // not swept away (game.js keeps a craft whose home holds it)
    v.bay = true;
    v.reward = s.want;
    v.asleep = true;
    s.craft = v;
    game.addVehicle(v);
    return v;
  }

  let first = true;
  /** Puts each slot's reward in place. `force`: even with the player near (a load, a mission's end). */
  function stepSlots(force) {
    plan();
    const p = game.player;
    if (!p) return;
    const pv = p.vehicle;
    for (let si = 0; si < slots.length; si++) {
      const s = slots[si];
      const c = s.craft;
      const here = c && !c.removed && !c.wrecked && c.reward === s.want && near(c.x, c.z, s.x, s.z, BAY_MOVED);
      if (here && s.want) continue;
      // An old craft out of its bay or of the wrong reward lets go of the slot.
      if (c && (c.removed || c.reward !== s.want || c.wrecked || !near(c.x, c.z, s.x, s.z, BAY_MOVED))) {
        if (c.home === s) c.home = null;
        if (!c.removed && c !== pv && (c.reward !== s.want || c.wrecked) && near(c.x, c.z, s.x, s.z, BAY_MOVED)) drop(c);
        s.craft = null;
      }
      if (!s.want || s.craft) continue;
      if (!force && near(p.x, p.z, s.x, s.z, BAY_FAR)) continue;
      if (pv && near(pv.x, pv.z, s.x, s.z, BAY_CLEAR + 1)) continue; // the player's own car stands there: later
      // Whatever stands in the bay (a car parked there) is moved off by the valet.
      const vs = game.vehicles || [];
      for (let i = vs.length - 1; i >= 0; i--) {
        const o = vs[i];
        if (!o || o.removed || o === pv || o.driver || !near(o.x, o.z, s.x, s.z, BAY_CLEAR)) continue;
        if (o.home && o.home !== s && o.home.craft === o) continue; // another slot's or berth's own
        if (o.garageEntry && game.garage) { garageRemove(game.garage, o.garageEntry); o.garageEntry = null; }
        o.home = null;
        drop(o);
      }
      make(s);
    }
  }

  // ---- pins on the map ----
  const pins = [];
  const pinOf = {};
  for (const h of HOUSES) if (places[h.id]) pinOf[h.id] = { x: places[h.id].door.x, z: places[h.id].door.z, type: 'garage', color: h.color, label: h.name, text: '' };
  let pinMask = -1;
  function refreshPins() {
    let mask = 0;
    for (let k = 0; k < HOUSES.length; k++) if (isOpen(HOUSES[k])) mask |= 1 << k;
    if (mask === pinMask) return; // rebuilt only when a house opens (a step allocates nothing)
    pinMask = mask;
    pins.length = 0;
    for (let k = 0; k < HOUSES.length; k++) if (mask & (1 << k)) pins.push(pinOf[HOUSES[k].id]);
  }
  const layer = on && game.map && game.map.addLayer ? game.map.addLayer({ id: 'home', markers: () => pins }) : null;

  // ---- the nearest open house ----
  function nearest(x, z) {
    let best = null, bd = Infinity;
    for (let k = 0; k < HOUSES.length; k++) {
      const h = HOUSES[k];
      if (!isOpen(h)) continue;
      const d = places[h.id].door;
      const dd = (d.x - x) * (d.x - x) + (d.z - z) * (d.z - z);
      if (dd < bd) { bd = dd; best = h; }
    }
    return best;
  }
  if (on) {
    /**
     * Respawn and Play (combat.js, session.js): fills out with the nearest
     * open house's door { x, z, heading } and its car start { sx, sz, sh }.
     */
    game.homeSpot = (out, x, z) => {
      const p = game.player;
      const h = nearest(Number.isFinite(x) ? x : p ? p.x : 0, Number.isFinite(z) ? z : p ? p.z : 0);
      if (!h) return false;
      const pl = places[h.id];
      out.x = pl.door.x; out.z = pl.door.z; out.heading = pl.start.heading;
      out.sx = pl.start.x; out.sz = pl.start.z; out.sh = pl.start.heading;
      out.house = h.id;
      return true;
    };
  }

  // A hideout: an open house's bay, slip, pad or door within HIDEOUT_R of (x, z).
  function hideoutAt(x, z) {
    for (let k = 0; k < HOUSES.length; k++) {
      const h = HOUSES[k];
      if (!isOpen(h)) continue;
      const pl = places[h.id];
      if (near(x, z, pl.door.x, pl.door.z, HIDEOUT_R)) return h;
    }
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      if (isOpen(HOUSE_BY_ID[s.house]) && near(x, z, s.x, s.z, HIDEOUT_R)) return HOUSE_BY_ID[s.house];
    }
    return null;
  }

  // ---- the wardrobe at the door ----
  let prompt = null;
  function atDoor() {
    const p = game.player, w = p && p.walker;
    if (!p || p.vehicle || !w || (w.life && w.life !== 'ok')) return null;
    for (let k = 0; k < HOUSES.length; k++) {
      const h = HOUSES[k];
      if (!isOpen(h)) continue;
      const d = places[h.id].door;
      if (near(w.x, w.z, d.x, d.z, DOOR_R)) return h;
    }
    return null;
  }

  let t = 0;
  const sys = {
    name: 'safehouses',
    places,
    slots,
    pins,
    /** The craft standing in a house's slot (kind 'car' bay `index`, or 'boat', 'heli'), or null. */
    craftAt(house, index = 0, kind = 'car') {
      for (const s of slots) if (s.house === house && s.kind === kind && s.index === index) return s.craft && !s.craft.removed ? s.craft : null;
      return null;
    },
    /** Open houses' ids (for tests and the seen script). */
    open: () => HOUSES.filter(isOpen).map((h) => h.id),
    /** A grant or a mission's end: look at the bays on the next step. */
    kick() { t = BAY_EVERY; pinMask = -1; refreshPins(); },
    /** Look at the bays now (`force`: even with the player near). */
    fill(force = false) { if (on) stepSlots(force); },
    /**
     * The police hook (systems/police.js): stars on, nobody in sight, the
     * player at (x, z) slower than HIDE_SPEED. Returns the house's line when
     * it is a hideout (the stars clear), else ''.
     */
    hideout(x, z, speed) {
      if (!on || !(Math.abs(speed) < HIDE_SPEED)) return '';
      const h = hideoutAt(x, z);
      return h ? h.hideout : '';
    },
    /** 'Tap ENTER: change clothes' at an open house's door (game.js shows the ENTER button), else null. */
    get prompt() { return prompt; },
    /** ENTER at a door: the next owned outfit goes on. True when it took the key. */
    use() {
      if (!on || !atDoor()) return false;
      const w = game.progress && game.progress.wallet;
      if (!w) return false;
      const id = nextOutfit(w);
      w.outfit = id === 'street' ? '' : id;
      toast('Wearing: ' + outfitOf(id).name, 2);
      if (game.events && game.events.emit) game.events.emit('progress');
      return true;
    },
    step() {
      if (!on) return;
      const h = atDoor();
      prompt = h ? 'Tap ENTER: change clothes' : null;
      if (++t < BAY_EVERY && !first) return;
      t = 0;
      refreshPins();
      // Not while a story mission runs: its own cars stand near the bays.
      if (story.active) return;
      stepSlots(first);
      first = false;
    },
    dispose() { if (layer) layer.remove(); },
  };
  refreshPins();
  if (on && game.police) game.police.hideout = sys.hideout;
  game.safehouses = sys;
  return sys;
}
