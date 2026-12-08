// Street encounters (docs/DESIGN_PLAY.md 3.5 and 4, package 6):
// game.encounters. The director (core/encounters.js, its own createRng
// stream) offers one encounter every 60 to 90 s of free roam; this system
// places it 120 to 200 m ahead on the street the player drives on, shows
// one colored marker over the target (render/encountermark.js) and one
// line in the prompt strip (hud.setEvent, the strip gates and missions
// use; they never run together), and pays a win with turf (game.turf.add
// 'enc'), flow and one line of praise. Ignored, out of time or got away:
// the marker and the line go, the people and cars are left to the usual
// sweeps, nothing is said.
//   runaway  an Anchors car on a flee route (systems/crew.js fleePlan)
//   convoy   an Anchors van and one escort car (crew spawnGroup with a car)
//   hotcar   a parked special car, to Varga's Lift (a plain car to get into)
//   sprint   a Dune Rat on a bike beside a slow player, to the next named
//            cross street on the race rival's line (core/jobs.js rival*, read only)
// Held off (and a running one dropped) during a story mission, a gate
// run, a job, a race, above 2 stars, the intro and inside a shop.
// Without a scene or a document the marker and the bike's mesh are left
// out and the rules still run (test/encounters.test.js drives it with a
// fake game). Only the South Beach map has encounters.
//
// The last three (package 14, world/sbfinale.js), on a channel of their own
// with their own stream (LATE_SEED), so the first four's bag and places
// stay as they were: once one is unlocked (Stage Fright after C1, Tip-Off
// after D1, a Raid where the district's turf is 100) a share of the due
// offers (LATE_SHARE) goes to one of them.
//   stagefright  Kip's ramp truck parked ahead: jump it and land clean
//   tipoff       an Anchor on the sidewalk ahead: a phone photo of them
//   raid         three Anchors and their van ahead, hostile: see them off
import {
  ENC_KINDS, ENC_SEED, ENC_COLOR, PAY, GAP_MIN, GAP_MAX, ENC_TURF, RAM_MIN, VAN_RAMS, VAN_LEFT, HOTCAR_REACH, SPRINT_SLOW, SPRINT_MAX, SPRINT_PACE, AHEAD_MIN,
  createDirector, stepDirector, offerOrder, aheadDist, offered, missed, praiseLine,
  createEncounter, startEncounter, createFacts, stepEncounter, encounterLine, secondsLeft, alongLine,
} from '../core/encounters.js';
import { rivalLine, rivalStep, rivalPose, createRival, resetRival, rivalSpotFree, RIVAL_GRID_SIDE, RIVAL_LAUNCH } from '../core/jobs.js';
import { createVehicle, damageVehicle } from '../entities/vehicle.js';
import { canDrive, lanesPerDirection } from '../world/citygen.js';
import { drawnLanePoint } from '../world/junctions.js';
import { resolvePlace, STORY_MAP, STORY_PLACES } from '../world/storyplaces.js';
import { createEncounterMark, createRider } from '../render/encountermark.js';
import { fleePlan, FLEE_PLAN } from './crew.js';
import { makeRampTrailer } from '../render/jobprops.js';
import { makeSpot } from '../world/stunts.js';
import { createRng } from '../core/rng.js';
import {
  LATE_KINDS, LATE_SEED, LATE_SHARE, LATE_PAY, LATE_COLOR, LATE_PRAISE, RAID_CREW, STAGE_RAMP,
  lateUnlocked, createLate, startLate, createLateFacts, stepLate, inShot, lateLine,
} from '../world/sbfinale.js';

export const ANCHOR_CAR = 0x6a3fa6; // the Anchors' violet (core/story.js ANCHOR_VIOLET)
export const HOT_CAR = 0xff6a1a;
export const DUNE_BIKE = 0xd9b26a;
export const SPECS = { runaway: 'muscle', van: 'van', escort: 'sedan', hotcar: 'sports', sprint: 'streetbike' };
export const LIFT = STORY_PLACES['Varga\'s Lift']; // Washington Avenue at 10th Street (world/storyplaces.js)
export const ESCORT_BACK = 15; // m behind the van
export const CONVOY_PACE = 0.72; // the van's and escort's speed factor (slow)
export const SPAWN_CLEAR = 7; // m: no car this close to a spawn point
export const LABEL = { runaway: 'Runaway', convoy: 'Convoy', hotcar: 'Hot car', sprint: 'Sprint', stagefright: 'Stage Fright', tipoff: 'Tip-Off', raid: 'Raid' };
export const TIP_SIDE = 6; // m from the curb lane to the Anchor on the sidewalk
export const RAID_SIDE = 7; // m from the curb lane to the raiders by their van
const END_ROOM = 10; // m a placed point stays from the ends of its edge
const LINE_STEP = 8; // m between the sprint line's points
const LINE_PAST = 30; // m of line past the finish (the rival rides on through)
const BIKE_SHOW = 8; // s the bike rides on after a sprint ends
const WARM_PLAN = [];
const WARM_LINE = [{ x: 0, z: 0 }, { x: 40, z: 0 }, { x: 80, z: 10 }];
const span = (dx, dz) => Math.sqrt(dx * dx + dz * dz); // (Math.hypot allocates in a step)

export function createEncounters(game, opts = {}) {
  const city = game.city;
  const on = opts.force === true || !!(city && city.mapId === STORY_MAP && Array.isArray(city.edges) && city.streetAt);
  const events = game.events || null;
  const emit = (name, payload) => { if (events && events.emit) events.emit(name, payload); };
  const director = createDirector(opts.seed === undefined ? ENC_SEED : opts.seed);
  const enc = createEncounter();
  const F = createFacts();
  const HOLD = { mission: false, gate: false, job: false, race: false, stars: 0, busy: false };
  const ORDER = new Int8Array(ENC_KINDS.length);
  const lift = on ? resolvePlace(city, LIFT) : null;
  const stats = { offers: 0, wins: 0, gone: 0, won: { runaway: 0, convoy: 0, hotcar: 0, sprint: 0 }, met: { runaway: 0, convoy: 0, hotcar: 0, sprint: 0 }, why: { runaway: '', convoy: '', hotcar: '', sprint: '' }, log: [] };
  // The last three keep their counts apart (the first four's are read by seen scripts as they are).
  stats.late = { won: { stagefright: 0, tipoff: 0, raid: 0 }, met: { stagefright: 0, tipoff: 0, raid: 0 }, why: { stagefright: '', tipoff: '', raid: '' }, rolls: 0 };
  const late = createLate();
  const LF = createLateFacts();
  const lateRng = createRng(LATE_SEED);
  const lateOpen = [];
  const latePraise = { stagefright: 0, tipoff: 0, raid: 0 };
  let lateSpot = null, lateGroup = null, lateTarget = null, lateJumped = false, lateBad = false, lateShot = false;
  let lateTrailer = null;

  // What the running encounter holds.
  let kind = '';
  let groupA = null, groupB = null; // crew groups (runaway car; convoy van and escort)
  let target = null; // the vehicle the marker is over (runaway car, van, hot car)
  let rams = 0;
  // The sprint: the Dune Rat's bike (not in game.vehicles: kinematic on its line, as the job rival).
  const bike = { v: null, line: null, sim: createRival(), finish: 0, time: 0, state: '', showT: 0 };
  const RP = { x: 0, z: 0, heading: 0 };
  let lineShown = '', lineSec = -1;

  let why = ''; // why the last try was not placed (seen scripts, tests)
  const fail = (w) => { why = w; return false; };
  // ---- the street ahead ----
  const SA = { edge: -1, name: '', cross: '', d: 0, side: 1 };
  const W = { edge: -1, from: -1, d: 0, lane: 0, street: '' };
  const LP = { x: 0, z: 0, heading: 0 };
  const sameStreet = (q, name) => (q.name || name) === name;
  // The next edge on from node `to` (arrived at along e): the same street, the straightest, drivable.
  function nextEdge(e, to, name) {
    const nd = city.nodes[to];
    const from = city.nodes[e.a === to ? e.b : e.a];
    const hx = nd.x - from.x, hz = nd.z - from.z, hl = Math.hypot(hx, hz) || 1;
    let best = null, bs = -Infinity;
    for (let i = 0; i < nd.edges.length; i++) {
      const q = city.edges[nd.edges[i]];
      if (q === e || q.ped || q.causeway || !canDrive(q, to) || !sameStreet(q, name)) continue;
      const far = city.nodes[q.a === to ? q.b : q.a];
      const dot = ((far.x - nd.x) * hx + (far.z - nd.z) * hz) / ((q.length || 1) * hl);
      if (dot < 0.3) continue;
      if (dot > bs) { bs = dot; best = q; }
    }
    return best;
  }
  // The street under (x, z): city.streetAt, else the nearest edge within 14 m that runs along
  // `heading` (a divided road's node line lies off its drawn carriageway). SA, or null.
  const NEAR = [];
  function streetOf(x, z, heading) {
    const at = city.streetAt(x, z, SA, heading);
    if (at && at.edge >= 0) return at;
    if (!city.edgesNear) return null;
    city.edgesNear(x, z, 14, NEAR);
    const hx = Math.cos(heading), hz = Math.sin(heading);
    let best = -1, bs = Infinity;
    for (let i = 0; i < NEAR.length; i++) {
      const e = city.edges[NEAR[i]];
      if (!e || e.ped || e.causeway || !e.name) continue;
      const a = city.nodes[e.a];
      const along = (x - a.x) * e.ux + (z - a.z) * e.uz;
      if (along < -2 || along > e.length + 2) continue;
      const lat = Math.abs((x - a.x) * -e.uz + (z - a.z) * e.ux);
      const align = Math.abs(hx * e.ux + hz * e.uz);
      if (align < 0.7) continue;
      const sc = lat + (1 - align) * 20;
      if (sc < bs) { bs = sc; best = e.id; }
    }
    if (best < 0 || bs > 14) return null;
    SA.edge = best; SA.name = city.edges[best].name; SA.cross = ''; SA.d = 0; SA.side = 1;
    return SA;
  }
  // `dist` m ahead of the player along the street the player is on: W (edge, from, d). False when the street ends first.
  function walkAhead(x, z, heading, dist) {
    const at = streetOf(x, z, heading);
    if (!at || at.edge < 0) return fail('off the street');
    let e = city.edges[at.edge];
    const fwd = Math.cos(heading) * e.ux + Math.sin(heading) * e.uz >= 0;
    let from = fwd ? e.a : e.b;
    if (!canDrive(e, from)) return fail('wrong way'); // the wrong way down a one-way
    const name = at.name;
    const A = city.nodes[from];
    const sx = (city.nodes[e.a === from ? e.b : e.a].x - A.x) / e.length, sz = (city.nodes[e.a === from ? e.b : e.a].z - A.z) / e.length;
    let s = Math.max(0, Math.min(e.length, (x - A.x) * sx + (z - A.z) * sz));
    let left = dist;
    for (let hop = 0; hop < 40; hop++) {
      const room = Math.min(END_ROOM, e.length / 2);
      if (s + left <= e.length - room) {
        W.edge = e.id; W.from = from; W.d = Math.max(room, s + left); W.street = name;
        return true;
      }
      left -= e.length - s;
      if (left < 0) left = 0;
      const to = e.a === from ? e.b : e.a;
      const q = nextEdge(e, to, name);
      if (!q) return fail('street ends');
      from = to; e = q; s = 0;
    }
    return fail('street ends');
  }
  function clearOfCars(x, z, r) {
    const vs = game.vehicles || [];
    for (let i = 0; i < vs.length; i++) {
      const o = vs[i];
      if (!o.removed && (o.x - x) * (o.x - x) + (o.z - z) * (o.z - z) < r * r) return false;
    }
    return true;
  }
  function addCar(specId, color, x, z, heading) {
    const v = createVehicle(specId, x, z, heading, null);
    v.color = color;
    v.encounter = true; // systems/events.js clearAhead leaves it
    if (game.addVehicle) game.addVehicle(v);
    else if (game.vehicles) game.vehicles.push(v);
    return v;
  }
  const playerCar = () => {
    const p = game.player, v = p && p.vehicle;
    return v && p.mode !== 'foot' && v.kind === 'car' ? v : null;
  };

  // ---- placing each kind (true: placed) ----
  function placeRunaway(dist) {
    const p = game.player, crew = game.crew;
    if (!crew || !crew.spawnGroup || !walkAhead(p.x, p.z, p.heading, dist)) return false;
    const e = city.edges[W.edge];
    const lane = lanesPerDirection(e, W.from === e.a) - 1; // the curb lane: out of a shop front
    drawnLanePoint(city, e, W.from, W.d, lane, LP);
    if (!clearOfCars(LP.x, LP.z, SPAWN_CLEAR)) return fail('cars there');
    const car = addCar(SPECS.runaway, ANCHOR_CAR, LP.x, LP.z, LP.heading);
    car.controls = { steer: 0, throttle: 0, brake: 0, handbrake: false };
    car.asleep = false;
    const g = crew.spawnGroup({ x: LP.x, z: LP.z, heading: LP.heading, n: 1, tag: 'enc', car, drive: 'flee', weapon: 'pistol', lane: { edge: W.edge, from: W.from, d: W.d, lane }, away: { x: p.x, z: p.z } });
    if (!g) { if (game.removeVehicle) game.removeVehicle(car); return fail('no crew'); }
    groupA = g; target = car;
    return true;
  }
  function placeConvoy(dist) {
    const p = game.player, crew = game.crew;
    if (!crew || !crew.spawnGroup || !walkAhead(p.x, p.z, p.heading, dist)) return false;
    const e = city.edges[W.edge];
    if (W.d - ESCORT_BACK < 4) return fail('edge short'); // the escort needs the same edge behind the van
    drawnLanePoint(city, e, W.from, W.d, 0, LP);
    const vx = LP.x, vz = LP.z, vh = LP.heading;
    drawnLanePoint(city, e, W.from, W.d - ESCORT_BACK, 0, LP);
    if (!clearOfCars(vx, vz, SPAWN_CLEAR) || !clearOfCars(LP.x, LP.z, SPAWN_CLEAR)) return fail('cars there');
    const van = addCar(SPECS.van, ANCHOR_CAR, vx, vz, vh);
    const esc = addCar(SPECS.escort, ANCHOR_CAR, LP.x, LP.z, LP.heading);
    for (const v of [van, esc]) { v.controls = { steer: 0, throttle: 0, brake: 0, handbrake: false }; v.asleep = false; }
    const away = { x: p.x, z: p.z };
    const a = crew.spawnGroup({ x: vx, z: vz, heading: vh, n: 2, tag: 'enc', car: van, drive: 'route', pace: CONVOY_PACE, weapon: 'pistol', lane: { edge: W.edge, from: W.from, d: W.d, lane: 0 }, away });
    const b = a ? crew.spawnGroup({ x: LP.x, z: LP.z, heading: LP.heading, n: 2, tag: 'enc', car: esc, drive: 'route', pace: CONVOY_PACE, weapon: 'mixed', lane: { edge: W.edge, from: W.from, d: W.d - ESCORT_BACK, lane: 0 }, away }) : null;
    if (!a || !b) {
      if (a) crew.despawn(a);
      if (!a && game.removeVehicle) game.removeVehicle(van);
      if (game.removeVehicle && !esc.removed) game.removeVehicle(esc);
      return fail('no crew');
    }
    groupA = a; groupB = b; target = van;
    return true;
  }
  function placeHotCar(dist) {
    const p = game.player;
    if (!lift || !walkAhead(p.x, p.z, p.heading, dist)) return false;
    const e = city.edges[W.edge];
    const lane = lanesPerDirection(e, W.from === e.a) - 1;
    drawnLanePoint(city, e, W.from, W.d, lane, LP);
    // Pulled over: toward the curb where there is room, else in the curb lane.
    const rx = -Math.sin(LP.heading), rz = Math.cos(LP.heading);
    let x = LP.x + rx * 2.2, z = LP.z + rz * 2.2;
    const col = game.collision;
    if ((city.onRoad && !city.onRoad(x, z)) || (col && col.resolveCircle && col.resolveCircle(x, z, 1.2, 0).hit)) { x = LP.x; z = LP.z; }
    if (Math.hypot(lift.x - x, lift.z - z) > HOTCAR_REACH || Math.hypot(lift.x - x, lift.z - z) < 120) return fail('lift far');
    if (!clearOfCars(x, z, SPAWN_CLEAR)) return fail('cars there');
    const car = addCar(SPECS.hotcar, HOT_CAR, x, z, LP.heading);
    car.hot = true;
    target = car;
    return true;
  }
  function placeSprint() {
    const v = playerCar();
    if (!v || Math.abs(v.speed || 0) > SPRINT_SLOW) return fail('too fast');
    const at = streetOf(v.x, v.z, v.heading);
    if (!at || at.edge < 0) return fail('off the street');
    let e = city.edges[at.edge];
    let from = Math.cos(v.heading) * e.ux + Math.sin(v.heading) * e.uz >= 0 ? e.a : e.b;
    if (!canDrive(e, from)) return fail('wrong way');
    const name = at.name;
    // The player's side offset from the edge's middle line (kept along the line).
    const A = city.nodes[from], B = city.nodes[e.a === from ? e.b : e.a];
    let ux = (B.x - A.x) / e.length, uz = (B.z - A.z) / e.length;
    const lat = (v.x - A.x) * -uz + (v.z - A.z) * ux;
    let s = Math.max(0, Math.min(e.length, (v.x - A.x) * ux + (v.z - A.z) * uz));
    const pts = [{ x: v.x, z: v.z }];
    let total = 0, finish = 0, cross = '';
    for (let hop = 0; hop < 30 && total < SPRINT_MAX + LINE_PAST; hop++) {
      const a = city.nodes[from], b = city.nodes[e.a === from ? e.b : e.a];
      ux = (b.x - a.x) / e.length; uz = (b.z - a.z) / e.length;
      for (let d = s + LINE_STEP; d < e.length; d += LINE_STEP) pts.push({ x: a.x + ux * d - uz * lat, z: a.z + uz * d + ux * lat });
      total += e.length - s;
      const to = e.a === from ? e.b : e.a;
      pts.push({ x: b.x - uz * lat, z: b.z + ux * lat });
      if (finish > 0 && total >= finish + LINE_PAST) break;
      if (!finish && total >= AHEAD_MIN) {
        const nd = city.nodes[to];
        for (let i = 0; i < nd.edges.length && !cross; i++) {
          const q = city.edges[nd.edges[i]];
          if (q !== e && q.name && q.name !== name && !q.ped) cross = q.name;
        }
        if (cross) finish = total;
      }
      const q = nextEdge(e, to, name);
      if (!q) break;
      from = to; e = q; s = 0;
    }
    if (!finish || finish > SPRINT_MAX || pts.length < 3) return fail('no cross street');
    const line = rivalLine(pts);
    // On the grid: beside the player (the side nearer the middle of the road first), else a little ahead.
    const sides = [-RIVAL_GRID_SIDE, RIVAL_GRID_SIDE];
    let side = NaN;
    for (let i = 0; i < 2 && side !== side; i++) {
      if (!rivalSpotFree(game.vehicles, null, line, 0, sides[i])) continue;
      const hx = Math.cos(v.heading), hz = Math.sin(v.heading);
      const x = v.x - hz * sides[i], z = v.z + hx * sides[i];
      if (city.onRoad && !city.onRoad(x, z)) continue;
      side = sides[i];
    }
    if (side !== side) return fail('no room beside');
    if (!bike.v) bike.v = createVehicle(SPECS.sprint, v.x, v.z, v.heading, null);
    bike.v.color = DUNE_BIKE;
    bike.line = line;
    bike.finish = finish;
    bike.time = line.total / SPRINT_PACE + RIVAL_LAUNCH / 2;
    resetRival(bike.sim, 0, side);
    bike.state = 'grid';
    bike.showT = 0;
    placeBike();
    placeBike();
    bike.v.speed = 0;
    enc.cross = cross.length > 18 ? cross.replace(/ (Street|Avenue|Drive|Road|Way)$/, '') : cross;
    return true;
  }
  function placeBike() {
    const v = bike.v;
    rivalPose(bike.line, bike.sim, RP);
    v.px = v.x; v.pz = v.z; v.pheading = v.heading;
    v.x = RP.x; v.z = RP.z; v.heading = RP.heading;
  }
  const bikeFree = (x, z) => !city.onRoad || city.onRoad(x, z);

  // ---- placing the last three (true: placed) ----
  // The curb lane `dist` m ahead, then `side` m to the right of it (LP).
  function curbAhead(dist, side) {
    const p = game.player;
    if (!walkAhead(p.x, p.z, p.heading, dist)) return false;
    const e = city.edges[W.edge];
    const lane = lanesPerDirection(e, W.from === e.a) - 1;
    drawnLanePoint(city, e, W.from, W.d, lane, LP);
    if (side) { LP.x += -Math.sin(LP.heading) * side; LP.z += Math.cos(LP.heading) * side; }
    return true;
  }
  function placeStage(dist) {
    const st = game.stunts;
    if (!st || !st.addSpot) return fail('no stunts');
    if (!curbAhead(dist, 0)) return false;
    if (!clearOfCars(LP.x, LP.z, STAGE_RAMP.slope + STAGE_RAMP.top)) return fail('cars there');
    lateSpot = makeSpot('enc_stagefright', 'Kip\'s ramp', LP.x, LP.z, LP.heading, STAGE_RAMP);
    st.addSpot(lateSpot);
    lateTarget = lateSpot;
    if (shows) {
      try {
        if (lateTrailer) game.scene.remove(lateTrailer);
        lateTrailer = makeRampTrailer(lateSpot);
        game.scene.add(lateTrailer);
      } catch { lateTrailer = null; }
    }
    return true;
  }
  function placeTip(dist) {
    const crew = game.crew;
    if (!crew || !crew.spawnGroup) return fail('no crew');
    if (!curbAhead(dist, TIP_SIDE)) return false;
    const g = crew.spawnGroup({ x: LP.x, z: LP.z, heading: LP.heading + Math.PI / 2, n: 1, tag: 'enc', weapon: 'pistol' });
    if (!g || !g.members.length) return fail('no crew');
    lateGroup = g; lateTarget = g.members[0];
    return true;
  }
  function placeRaid(dist) {
    const crew = game.crew;
    if (!crew || !crew.spawnGroup) return fail('no crew');
    if (!curbAhead(dist, 0)) return false;
    if (!clearOfCars(LP.x, LP.z, SPAWN_CLEAR)) return fail('cars there');
    const van = addCar(SPECS.van, ANCHOR_CAR, LP.x, LP.z, LP.heading);
    van.asleep = true;
    const x = LP.x - Math.sin(LP.heading) * RAID_SIDE, z = LP.z + Math.cos(LP.heading) * RAID_SIDE;
    const g = crew.spawnGroup({ x, z, heading: LP.heading, n: RAID_CREW, tag: 'enc', hostile: true, weapon: 'mixed' });
    if (!g) { if (game.removeVehicle) game.removeVehicle(van); return fail('no crew'); }
    lateGroup = g; lateTarget = van;
    return true;
  }
  // The late kinds open here now (lateOpen; reused).
  function lateOpenNow() {
    lateOpen.length = 0;
    const st = game.progress && game.progress.story;
    const p = game.player;
    const tf = game.turf;
    const d = tf && tf.districtOf ? tf.districtOf(p.x, p.z) : '';
    const here = d && tf.turf ? tf.turf(d) : 0;
    for (let i = 0; i < LATE_KINDS.length; i++) if (lateUnlocked(LATE_KINDS[i], st, here)) lateOpen.push(LATE_KINDS[i]);
    return lateOpen.length;
  }
  // A due offer that goes to one of the last three (false: the first four's director offers as before).
  function tryLate() {
    const forced = !!sys.only && LATE_KINDS.indexOf(sys.only) >= 0;
    if (sys.only && !forced) return false;
    if (!forced) {
      if (!lateOpenNow()) return false; // nothing open: no draw, the stream stays where it was
      stats.late.rolls++;
      if (lateRng.next() >= LATE_SHARE) return false;
    }
    const k = forced ? sys.only : lateOpen[Math.floor(lateRng.next() * lateOpen.length) % lateOpen.length];
    const dist = lateRng.range(AHEAD_MIN, AHEAD_MIN + 60);
    lateSpot = lateGroup = lateTarget = null;
    lateJumped = lateBad = lateShot = false;
    const ok = k === 'stagefright' ? placeStage(dist) : k === 'tipoff' ? placeTip(dist) : placeRaid(dist);
    if (!ok) { stats.late.why[k] = why; return false; }
    startLate(late, k);
    stats.offers++;
    stats.late.met[k]++;
    stats.log.push({ kind: k, t: +(game.time || 0).toFixed(1), result: '' });
    director.wait = lateRng.range(GAP_MIN, GAP_MAX);
    lineSec = -1;
    emit('encounterOffer', { kind: k });
    return true;
  }
  function endLate(result) {
    const k = late.kind;
    if (!k) return;
    const last = stats.log[stats.log.length - 1];
    if (last) { last.result = result; last.end = +(game.time || 0).toFixed(1); last.dist = Math.round(LF.dist); }
    if (result === 'won') {
      stats.wins++;
      stats.late.won[k]++;
      const p = game.player;
      if (game.flow && game.flow.feed) game.flow.feed('other', LATE_PAY[k], LABEL[k]);
      const d = game.turf && game.turf.districtOf ? game.turf.districtOf(p.x, p.z) : '';
      if (d && game.turf.add) game.turf.add(d, 'enc', ENC_TURF);
      const list = LATE_PRAISE[k];
      if (game.hud && game.hud.toast) game.hud.toast(list[latePraise[k]++ % list.length], 3, 'objective');
    } else stats.gone++;
    if (lateSpot && game.stunts && game.stunts.removeSpot) game.stunts.removeSpot(lateSpot);
    if (lateTrailer && game.scene) { game.scene.remove(lateTrailer); lateTrailer = null; }
    if (lateGroup) lateGroup.ambient = true;
    lateSpot = lateGroup = lateTarget = null;
    emit('encounterEnd', { kind: k, result });
    late.kind = '';
    if (lineShown && game.hud && game.hud.setEvent) game.hud.setEvent(null);
    lineShown = '';
  }
  function lateFacts() {
    const p = game.player, t = lateTarget;
    LF.lost = false; LF.jumped = lateJumped; LF.bad = lateBad; LF.shot = lateShot; LF.out = 0;
    if (!t || t.removed || (late.kind === 'tipoff' && (!t.active || t.group !== lateGroup))) { LF.lost = true; LF.dist = Infinity; return LF; }
    LF.dist = span(t.x - p.x, t.z - p.z);
    if (late.kind === 'raid' && lateGroup && game.crew && game.crew.status) LF.out = game.crew.status(lateGroup).out;
    return LF;
  }
  function onLatePhoto() {
    if (late.kind !== 'tipoff' || !lateTarget) return;
    const p = game.player;
    const h = Number.isFinite(game.camHeading) ? game.camHeading : p.heading || 0;
    if (inShot(p.x, p.z, h, lateTarget.x, lateTarget.z)) lateShot = true;
  }

  // ---- running one ----
  function begin(k) {
    kind = ENC_KINDS[k];
    rams = 0;
    startEncounter(enc, kind, enc.cross);
    offered(director, k);
    stats.offers++;
    stats.met[kind]++;
    stats.log.push({ kind, t: +(game.time || 0).toFixed(1), result: '' });
    lineSec = -1;
    emit('encounterOffer', { kind });
  }
  function tryOffer() {
    const n = offerOrder(director, ORDER);
    for (let i = 0; i < n; i++) {
      const k = ORDER[i], kd = ENC_KINDS[k];
      if (sys.only && kd !== sys.only) continue;
      const dist = aheadDist(director);
      enc.cross = '';
      const ok = kd === 'runaway' ? placeRunaway(dist) : kd === 'convoy' ? placeConvoy(dist) : kd === 'hotcar' ? placeHotCar(dist) : placeSprint();
      if (ok) { begin(k); return true; }
      stats.why[kd] = why;
    }
    missed(director);
    return false;
  }
  // Ends the running encounter: a win pays, anything else just leaves.
  function end(result) {
    if (!kind) return;
    const k = ENC_KINDS.indexOf(kind);
    const last = stats.log[stats.log.length - 1];
    if (last) { last.result = result; last.end = +(game.time || 0).toFixed(1); last.held = director.held; last.lost = F.lost; last.dist = Math.round(F.dist); last.rams = rams; }
    if (result === 'won') {
      stats.wins++;
      stats.won[kind]++;
      const p = game.player;
      if (game.flow && game.flow.feed) game.flow.feed('other', PAY[kind], LABEL[kind]);
      const d = game.turf && game.turf.districtOf ? game.turf.districtOf(p.x, p.z) : '';
      if (d && game.turf.add) game.turf.add(d, 'enc', ENC_TURF);
      if (game.hud && game.hud.toast) game.hud.toast(praiseLine(director, k), 3, 'objective');
    } else stats.gone++;
    // The Anchors are left to the crew's sweep of far ambient groups; the hot car to the game's sweep.
    for (const g of [groupA, groupB]) if (g) g.ambient = true;
    if (target) target.hot = false;
    groupA = groupB = null;
    target = null;
    if (bike.state) { bike.state = 'after'; bike.showT = 0; }
    emit('encounterEnd', { kind, result });
    kind = '';
    enc.kind = '';
    if (lineShown && game.hud && game.hud.setEvent) game.hud.setEvent(null);
    lineShown = '';
  }

  // The facts of this step for core/encounters.js stepEncounter.
  function facts() {
    const p = game.player;
    F.lost = false; F.wrecked = false; F.targetSpeed = 0; F.rams = rams;
    F.inTarget = false; F.destDist = Infinity; F.go = false; F.meDone = false; F.rivalDone = false;
    if (kind === 'sprint') {
      const v = bike.v;
      F.dist = span(v.x - p.x, v.z - p.z);
      const mine = playerCar();
      F.go = !!mine && Math.abs(mine.speed || 0) > 3;
      if (bike.state === 'race') {
        F.meDone = alongLine(bike.line, p.x, p.z) >= bike.finish;
        F.rivalDone = bike.sim.d >= bike.finish;
      }
      return F;
    }
    const t = target;
    if (!t || t.removed) { F.lost = true; F.dist = Infinity; return F; }
    F.dist = span(t.x - p.x, t.z - p.z);
    F.targetSpeed = Math.abs(t.speed || 0);
    F.wrecked = !!(t.wrecked || t.burning);
    if (kind === 'hotcar') {
      F.inTarget = p.vehicle === t && p.mode !== 'foot';
      if (lift) F.destDist = span(lift.x - p.x, lift.z - p.z);
      if (F.inTarget) F.dist = F.destDist;
    }
    return F;
  }

  function holdFacts() {
    HOLD.mission = !!(game.story && game.story.active);
    HOLD.gate = !!(game.streetEvents && game.streetEvents.active);
    HOLD.job = !!(game.jobs && game.jobs.active);
    HOLD.race = !!(game.activities && game.activities.active);
    HOLD.stars = game.police && Number.isFinite(game.police.stars) ? game.police.stars : (game.player && game.player.wanted) | 0;
    HOLD.busy = !!((game.introReel && game.introReel.active) || (game.interiors && game.interiors.inside) || game.phoneCheckRunning);
    return HOLD;
  }

  function stepBike(dt) {
    const v = bike.v;
    if (!v || !bike.state) return;
    if (bike.state === 'grid' && enc.phase === 'race') bike.state = 'race';
    if (bike.state === 'race' || bike.state === 'after') {
      rivalStep(bike.sim, bike.line, bike.time, dt, game.vehicles, null, playerCar(), bikeFree);
      v.speed = bike.sim.speed;
    } else v.speed = 0;
    v.wheelSpin = ((v.wheelSpin || 0) + v.speed * dt / (v.spec.wheelRadius || 0.31)) % (Math.PI * 2);
    placeBike();
    const mine = playerCar();
    v.py = v.y = mine ? mine.y || 0 : 0;
    if (bike.state === 'after') {
      bike.showT += dt;
      if (bike.showT > BIKE_SHOW || bike.sim.d >= bike.line.total) bike.state = '';
    }
  }

  // Rams: a crash between the player's car and the target (or the escort, which then turns on the player).
  if (on && events && events.on) {
    events.on('vehicleCrash', (a, b, st) => {
      if (!kind || !(st >= RAM_MIN)) return;
      const mine = playerCar();
      if (!mine || (a !== mine && b !== mine)) return;
      const o = a === mine ? b : a;
      if (o === target) {
        rams++;
        // The convoy's van is an old one: every ram takes a share of its health whatever the closing speed, so after VAN_RAMS
        // rams it is battered down to VAN_LEFT (the damaged look, warmed at load; a wreck's sooty look is not, see STATUS).
        if (kind === 'convoy' && !o.wrecked) {
          const full = (o.spec && o.spec.health) || 1000;
          const cut = Math.min(full * (1 - VAN_LEFT) / VAN_RAMS, o.health - full * VAN_LEFT);
          if (cut > 0) damageVehicle(o, cut, 'crash', mine);
        }
      }
      if (kind === 'convoy' && groupB && game.crew && (o === target || o === groupB.car) && !groupB.hostile) game.crew.order(groupB, 'chase');
    });
    // Stage Fright: the player's own landing off Kip's ramp.
    events.on('stunt', (e) => {
      if (late.kind !== 'stagefright' || !e || !lateSpot || e.spot !== lateSpot) return;
      const v = game.player && game.player.vehicle;
      if (!v || !v.air || v.air.spot !== lateSpot || v.air.on) return;
      if (e.ok) lateJumped = true;
      else lateBad = true;
    });
  }
  // Tip-Off: the phone's shutter reaches the story host (systems/phone.js); it is told here too.
  const storyHost = on ? game.story : null;
  if (storyHost && typeof storyHost.onPhoto === 'function') {
    const told = storyHost.onPhoto;
    storyHost.onPhoto = function onPhoto(...args) {
      const r = told.apply(storyHost, args);
      onLatePhoto();
      return r;
    };
  }

  // The first offer would run the placing code cold (a few ms in one step):
  // after load it is run once from the spawn without placing anything
  // (game.later, one job after the first frames). Touches no stream.
  function warm() {
    const sp = city.spawn;
    if (!sp) return;
    for (let i = 0; i < 20; i++) {
      if (!walkAhead(sp.x, sp.z, sp.heading, AHEAD_MIN + i * 4)) break;
      const e = city.edges[W.edge];
      drawnLanePoint(city, e, W.from, W.d, 0, LP);
      clearOfCars(LP.x, LP.z, SPAWN_CLEAR);
      fleePlan(city, W.edge, e.a === W.from ? e.b : e.a, sp.x, sp.z, FLEE_PLAN, WARM_PLAN);
    }
    rivalLine(WARM_LINE);
    alongLine(rivalLine(WARM_LINE), sp.x, sp.z);
    why = '';
  }
  if (on && game.later) game.later(warm);

  // ---- what is shown ----
  const shows = on && game.scene && typeof document !== 'undefined';
  const mark = shows ? createEncounterMark(game.scene) : null;
  let bikeMesh = null, rider = null;

  const sys = {
    name: 'encounters',
    get on() { return on; },
    enabled: opts.enabled !== false,
    /** Seen scripts and tests only: a kind name to offer instead of the bag's choice (null: the director chooses). */
    only: null,
    director,
    enc,
    stats,
    lift,
    get active() { return kind || late.kind || null; },
    get target() { return kind === 'sprint' ? bike.v : kind ? target : lateTarget; },
    /** The running one of the last three (late.kind '' when none; world/sbfinale.js createLate). */
    late,
    get lateSpot() { return lateSpot; },
    get lateGroup() { return lateGroup; },
    /** The late kinds open where the player is now (seen scripts, tests). */
    lateOpen() { lateOpenNow(); return lateOpen.slice(); },
    get bike() { return bike; },
    get rams() { return rams; },
    /** Why the last try to place one failed (a code; seen scripts). */
    get why() { return why; },
    /** Seconds until the director's next offer (while not held off). */
    get wait() { return director.wait; },
    /** Offer now (seen scripts and tests): the director's clock is run out. */
    offerNow() { director.wait = 0; },
    /** Drop the running encounter without a word. */
    cancel() { end('gone'); endLate('gone'); },
    /** Tip-Off's photo, as the phone's shutter would (tests). */
    photo() { onLatePhoto(); },
    fixedUpdate(dt) {
      if (!on || !sys.enabled || !game.player) return;
      const due = stepDirector(director, dt, holdFacts(), !!kind || !!late.kind);
      if (kind && director.held) end('gone');
      if (late.kind && director.held) endLate('gone');
      if (kind) {
        if (kind === 'sprint') stepBike(dt);
        const r = stepEncounter(enc, dt, facts());
        if (r) end(r);
      } else if (late.kind) {
        if (bike.state) stepBike(dt);
        const r = stepLate(late, dt, lateFacts());
        if (r) endLate(r);
      } else {
        if (bike.state) stepBike(dt);
        if (due && playerCar()) { if (!tryLate()) tryOffer(); } else if (due) missed(director);
      }
    },
    render(alpha) {
      if (!on) return;
      // The line: changed once a second at most (no string a frame).
      const hud = game.hud;
      if (kind && hud && hud.setEvent) {
        const sec = secondsLeft(enc) * 4 + (enc.phase === 'deliver' ? 1 : 0) + (enc.phase === 'race' ? 2 : 0);
        if (sec !== lineSec) { lineSec = sec; lineShown = encounterLine(enc); hud.setEvent(lineShown); }
      } else if (late.kind && hud && hud.setEvent) {
        const sec = Math.ceil(late.limit - late.t);
        if (sec !== lineSec) { lineSec = sec; lineShown = lateLine(late); hud.setEvent(lineShown); }
      }
      const time = game.time || 0;
      if (shows && (bike.state || kind === 'sprint')) {
        if (!bikeMesh && game.kinds && game.kinds.car) {
          bikeMesh = game.kinds.car.createMesh(bike.v.spec, DUNE_BIKE);
          bikeMesh.name = 'encounter-bike';
          game.scene.add(bikeMesh);
          rider = createRider(game.scene);
        }
        if (bikeMesh) {
          bikeMesh.visible = !!bike.state;
          if (bike.state) game.kinds.car.updateMesh(bikeMesh, bike.v, alpha, time);
          if (rider) rider.show(bike.v, alpha, !!bike.state);
        }
      } else if (bikeMesh && bikeMesh.visible) { bikeMesh.visible = false; if (rider) rider.show(null, 0, false); }
      if (!mark) return;
      if (late.kind) {
        const t = lateTarget;
        if (!t || t.removed) { mark.hide(); return; }
        const x = t.px !== undefined ? t.px + (t.x - t.px) * alpha : t.x, z = t.pz !== undefined ? t.pz + (t.z - t.pz) * alpha : t.z;
        mark.show(x, t.y || 0, z, late.kind === 'stagefright' ? STAGE_RAMP.height + 1 : (t.spec && t.spec.height) || 1.8, LATE_COLOR[late.kind], time, false);
        return;
      }
      if (!kind) { mark.hide(); return; }
      const color = ENC_COLOR[kind];
      if (kind === 'hotcar' && enc.phase === 'deliver' && lift) mark.show(lift.x, 0, lift.z, 0, color, time, false);
      else {
        const t = kind === 'sprint' ? bike.v : target;
        if (!t || t.removed) { mark.hide(); return; }
        const x = t.px !== undefined ? t.px + (t.x - t.px) * alpha : t.x, z = t.pz !== undefined ? t.pz + (t.z - t.pz) * alpha : t.z;
        mark.show(x, t.y || 0, z, (t.spec && t.spec.height) || 1.5, color, time, kind === 'hotcar');
      }
    },
    dispose() {
      if (mark) mark.dispose();
      if (lateTrailer && game.scene) game.scene.remove(lateTrailer);
      if (bikeMesh && game.scene) game.scene.remove(bikeMesh);
      if (rider) rider.dispose();
    },
  };
  game.encounters = sys;
  return sys;
}
