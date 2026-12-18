// Side jobs and wanted payoffs in the running game (docs/DESIGN_PLAY.md 3.4,
// 3.5 and 4, package 10): game.sidejobs. The rules are core/sidejobs.js.
//
//   Fare Streak  in any taxi: fares back to back to curb points 200 to 380 m
//                away (its own createRng stream), each on a 30 to 60 s
//                clock, the GPS on the drop, the tip meter in the prompt
//                strip. Paid through the wallet like the old jobs.
//   Night Shift  in a patrol car: Anchors getaway cars on a flee route
//                (crew spawnGroup, as the Runaway encounter), each faster
//                and with more escorts; ram each to a stop inside 60 s.
// Both start by tapping the vehicle's EXTRA button (the context button a
// service vehicle already has; offered only while stopped in the right car)
// or START on the Jobs panel's Odd jobs rows (pause menu, Jobs). No menu, no new button. Each
// ladder's level best is saved in progress.story.side (core/story.js).
// While one runs, the street encounters are held off (their `enabled`).
//
// Wanted payoffs: every escape (the police losing the player, or the
// hideout clearing the stars) pays turf in the district where it happened
// (2 per star, encounter turf, inside its cap), the first escape at 2 to 5
// stars hands over a trophy once (a patrol car and a SWAT truck in Room 6's
// bays, the Most Wanted shirt worn, the tank on the lawn: systems/
// safehouses.js stands them) with one card; the longest time held at 5
// stars is the Most Wanted record (core/records.js noteWanted).
//
// Without a scene or a document the marker is left out and the rules still
// run (test/sidejobs.test.js drives it with a fake game). Only the South
// Beach map has side jobs and trophies.
import {
  SIDE_IDS, SIDE_NAMES, SIDE_NEEDS, SIDE_BUTTON, SIDE_SEED, OFFER_SPEED, FARE_MIN_M, FARE_MAX_M, HIT_MIN,
  SHIFT_AHEAD_MIN, SHIFT_AHEAD_MAX, SHIFT_LIMIT, MOST_WANTED,
  createFareRun, startStreak, nextFare, createFareFacts, stepFare,
  createShiftRun, startShift, nextCar, createShiftFacts, stepShift, shiftPace, shiftEscorts, shiftSpec,
  clockLeft, clockShort, fareLine, shiftLine, PAID_LINE, STREAK_OVER, STOPPED_LINE, SHIFT_OVER, NEED_LINE, BUSY_LINE, bestLine,
  trophyFor, trophyCard, escapeTurf,
} from '../core/sidejobs.js';
import { RAM_MIN } from '../core/encounters.js';
import { createStory } from '../core/story.js';
import { createRng } from '../core/rng.js';
import { loopOf, noteWanted, wantedText } from '../core/records.js';
import { grantOwned } from '../core/wallet.js';
import { createVehicle } from '../entities/vehicle.js';
import { canDrive, lanesPerDirection } from '../world/citygen.js';
import { drawnLanePoint } from '../world/junctions.js';
import { createRouter, createRoute } from '../core/route.js';
import { STORY_MAP, turfDistrictFn } from '../world/storyplaces.js';
import { createEncounterMark } from '../render/encountermark.js';

export const ANCHOR_CAR = 0x6a3fa6; // the Anchors' violet (systems/encounters.js ANCHOR_CAR)
export const FARE_COLOR = 0xffc83d; // the drop's marker
export const SHIFT_COLOR = 0xa45cf0; // the getaway car's marker (the Runaway's)
export const SHIFT_GAP = 3; // s between one getaway car stopped and the next
export const ESCORT_BACK = 14; // m behind the getaway car, per escort
export const SPAWN_CLEAR = 7; // m: no car this close to a getaway car's spawn point
const EDGE_MIN = 30; // m: shorter edges are not used for drops and spawns
const TRIES = 80;
const FARE_PICKS = 8, FARE_DETOUR = 1.6, FARE_DETOUR_M = 60; // see newDrop
const span = (dx, dz) => Math.sqrt(dx * dx + dz * dz);

export function createSideJobs(game, opts = {}) {
  const city = game.city;
  const on = opts.force === true || !!(city && city.mapId === STORY_MAP && Array.isArray(city.edges) && city.edges.length && Array.isArray(city.nodes));
  const events = game.events || null;
  const emit = (name, payload) => { if (events && events.emit) events.emit(name, payload); };
  const toast = (text, s = 3, kind = 'objective') => { if (text && game.hud && game.hud.toast) game.hud.toast(text, s, kind); };
  const rng = createRng(opts.seed === undefined ? SIDE_SEED : opts.seed);
  const fare = createFareRun(), FF = createFareFacts();
  const shift = createShiftRun(), SF = createShiftFacts();
  const stats = { fares: [], cars: [], trophies: [], escapes: [], turf: [], wanted: [], why: '' };
  const districtOf = opts.districtOf || (on ? turfDistrictFn(city) : () => '');

  // Edges a drop or a getaway car may use: drivable, named, long enough, in a turf district.
  const cand = [];
  if (on) {
    for (const e of city.edges) {
      if (!e || e.ped || e.causeway || e.bridge || !e.name || !(e.length >= EDGE_MIN)) continue;
      const a = city.nodes[e.a], b = city.nodes[e.b];
      if (!a || !b || !districtOf((a.x + b.x) / 2, (a.z + b.z) / 2)) continue;
      cand.push(e.id);
    }
  }

  let job = ''; // 'fare' | 'shift' | ''
  const drop = { x: 0, z: 0, on: false };
  // What systems/missions.js hands the GPS while a side job runs (no allocation):
  // the fare's drop, or the getaway car (a new route once it has moved 25 m).
  const OBJ = { x: 0, z: 0, label: '', heading: NaN, direct: false };
  const CAR_OBJ = { x: 0, z: 0, label: 'Getaway car', heading: NaN, direct: false };
  let target = null, groupA = null;
  const escorts = [null, null];
  let rams = 0, hits = 0, passes0 = 0, gapT = 0;
  let encWas = true, encHeld = false;
  let lineKey = -1, lineShown = '';

  // ---- places ----
  const W = { edge: -1, from: -1, d: 0, lane: 0 };
  const LP = { x: 0, z: 0, heading: 0 };
  const why = (w) => { stats.why = w; return false; };
  function clearOfCars(x, z, r) {
    const vs = game.vehicles || [];
    for (let i = 0; i < vs.length; i++) {
      const o = vs[i];
      if (o && !o.removed && (o.x - x) * (o.x - x) + (o.z - z) * (o.z - z) < r * r) return false;
    }
    return true;
  }
  // A curb lane point `min` to `max` m (straight line) from the player, picked by the side jobs' own stream.
  // `ahead`: in front of the player's heading for the first half of the tries. W and LP hold it.
  function pickPoint(min, max, ahead, clear) {
    const p = game.player;
    if (!p || !cand.length) return why('no streets');
    const hx = Math.cos(p.heading || 0), hz = Math.sin(p.heading || 0);
    for (let k = 0; k < TRIES; k++) {
      const e = city.edges[cand[rng.int(0, cand.length - 1)]];
      const fwd = e.oneway ? true : rng.next() < 0.5;
      const from = fwd ? e.a : e.b;
      if (!canDrive(e, from)) continue;
      const d = e.length * (0.35 + 0.3 * rng.next());
      const lane = lanesPerDirection(e, from === e.a) - 1;
      drawnLanePoint(city, e, from, d, lane, LP);
      const dx = LP.x - p.x, dz = LP.z - p.z, dist = span(dx, dz);
      if (dist < min || dist > max) continue;
      if (ahead && k < TRIES / 2 && dx * hx + dz * hz < dist * 0.3) continue;
      if (clear > 0 && !clearOfCars(LP.x, LP.z, clear)) continue;
      W.edge = e.id; W.from = from; W.d = d; W.lane = lane;
      return true;
    }
    return why('no place');
  }

  // ---- what the player sits in ----
  const playerCar = () => {
    const p = game.player, v = p && p.vehicle;
    return v && p.mode !== 'foot' && v.kind === 'car' && !v.wrecked ? v : null;
  };
  const isTaxi = (v) => !!(v && v.spec && v.spec.id === 'taxi');
  const isPatrol = (v) => !!(v && v.spec && v.spec.police && v.kind === 'car');
  const fits = (id, v) => (id === 'fare' ? isTaxi(v) : isPatrol(v));
  function busy() {
    return !!((game.story && game.story.active) || (game.jobs && game.jobs.active) || (game.activities && game.activities.active)
      || (game.streetEvents && game.streetEvents.active) || (game.introReel && game.introReel.active));
  }
  /** The side job the EXTRA button offers now ('fare', 'shift') or ''. */
  function offer() {
    if (!on || job || busy()) return '';
    const v = playerCar();
    if (!v || Math.abs(v.speed || 0) >= OFFER_SPEED) return '';
    return isTaxi(v) ? 'fare' : isPatrol(v) ? 'shift' : '';
  }

  // The EXTRA button (systems/service.js sets it each step from hudFor):
  // in a stopped taxi or patrol car it offers the side job.
  const svc = game.service;
  if (on && svc && typeof svc.hudFor === 'function') {
    const base = svc.hudFor;
    svc.hudFor = (v, out) => {
      const r = out ? base(v, out) : base(v);
      if (r && !r.can && v && v === playerCar()) {
        const id = offer();
        if (id) { r.can = true; r.text = SIDE_BUTTON[id]; r.fill = -1; r.weak = false; }
      }
      return r;
    };
  }

  // ---- saved bests ----
  const storyState = () => (game.progress && game.progress.story && typeof game.progress.story === 'object' ? game.progress.story : null);
  function best(id) {
    const st = storyState();
    return st && st.side && st.side[id] > 0 ? st.side[id] : 0;
  }
  function keepBest(id, level) {
    const st = storyState();
    if (!st || !st.side) return false;
    const ok = createStory(st).sideBest(id, level);
    if (ok) emit('progress');
    return ok;
  }

  // ---- paying ----
  function pay(points, reason) {
    const p = game.player;
    if (game.wallet && game.wallet.pay) return game.wallet.pay(points, reason, p.x, p.z);
    if (game.score && game.score.add) return game.score.add(points, reason, p.x, p.z, true);
    return 0;
  }

  // ---- Fare Streak ----
  // The fare's clock is timed from the straight line, so a drop across water
  // (a 300 m line, a 3 km drive round the bay) could not be made and ended the
  // streak. A drop whose driving route is longer than FARE_DETOUR times the line
  // (plus FARE_DETOUR_M) is drawn again; after FARE_PICKS draws the shortest drive
  // found stands. One route search a draw (well under 1 ms on a desktop), only when a fare starts.
  let router = null, route = null;
  function driveLength(x, z) {
    const p = game.player;
    if (!router) { router = createRouter(city); route = createRoute(); }
    return router.search(p.x, p.z, p.heading, x, z, route) ? route.length : Infinity;
  }
  function newDrop() {
    let bx = 0, bz = 0, best = Infinity, found = false;
    for (let k = 0; k < FARE_PICKS; k++) {
      if (!pickPoint(FARE_MIN_M, FARE_MAX_M, false, 0)) break;
      found = true;
      const line = span(LP.x - game.player.x, LP.z - game.player.z);
      const drive = city.nodes ? driveLength(LP.x, LP.z) : line;
      const over = drive - (line * FARE_DETOUR + FARE_DETOUR_M);
      if (over < best) { best = over; bx = LP.x; bz = LP.z; }
      if (over <= 0) break;
    }
    if (!found) return false;
    LP.x = bx; LP.z = bz;
    drop.x = LP.x; drop.z = LP.z; drop.on = true;
    nextFare(fare, span(drop.x - game.player.x, drop.z - game.player.z));
    OBJ.x = drop.x; OBJ.z = drop.z; OBJ.label = 'Fare ' + (fare.n + 1);
    if (game.map && game.map.setWaypoint) game.map.setWaypoint({ x: drop.x, z: drop.z, label: OBJ.label });
    return true;
  }
  function stepFareJob(dt) {
    const p = game.player, v = playerCar();
    FF.dist = span(drop.x - p.x, drop.z - p.z);
    FF.speed = v ? Math.abs(v.speed || 0) : 0;
    const passes = game.flow && Number.isFinite(game.flow.passes) ? game.flow.passes : 0;
    FF.near = Math.max(0, passes - passes0);
    passes0 = passes;
    FF.air = !!v && ((v.air && v.air.on) || ((v.y || 0) > 0.3 && !v.stuntRamp));
    FF.hits = hits;
    hits = 0;
    FF.inTaxi = isTaxi(v);
    const r = stepFare(fare, FF, dt);
    if (r === 'paid') {
      const L = fare.last;
      pay(L.total, 'Fare paid');
      stats.fares.push({ n: fare.n, tip: L.tip, base: L.base, total: L.total, meter: +fare.tip.toFixed(3), t: +fare.t.toFixed(1), limit: fare.limit, meters: Math.round(fare.meters) });
      toast(PAID_LINE + L.total + ' (tip ' + L.tip + ')', 2.5, 'score');
      keepBest('fare', fare.n);
      emit('fareDone', { n: fare.n, tip: L.tip, total: L.total });
      if (!newDrop()) end('timeout');
    } else if (r === 'timeout') end('timeout');
  }

  // ---- Night Shift ----
  function addCar(specId, x, z, heading) {
    const v = createVehicle(specId, x, z, heading, null);
    v.color = ANCHOR_CAR;
    v.encounter = true; // systems/events.js clearAhead leaves it
    v.controls = { steer: 0, throttle: 0, brake: 0, handbrake: false };
    v.asleep = false;
    if (game.addVehicle) game.addVehicle(v);
    else if (game.vehicles) game.vehicles.push(v);
    return v;
  }
  function spawnGetaway() {
    const p = game.player, crew = game.crew;
    if (!crew || !crew.spawnGroup) return why('no crew');
    if (!pickPoint(SHIFT_AHEAD_MIN, SHIFT_AHEAD_MAX, true, SPAWN_CLEAR)) return false;
    const i = shift.n, pace = shiftPace(i);
    const e = city.edges[W.edge];
    const car = addCar(shiftSpec(i), LP.x, LP.z, LP.heading);
    const away = { x: p.x, z: p.z };
    const g = crew.spawnGroup({ x: LP.x, z: LP.z, heading: LP.heading, n: 1, tag: 'shift', car, drive: 'flee', pace, weapon: 'pistol', lane: { edge: W.edge, from: W.from, d: W.d, lane: W.lane }, away });
    if (!g) { if (game.removeVehicle) game.removeVehicle(car); return why('no crew'); }
    groupA = g; target = car; rams = 0;
    for (let k = 0; k < shiftEscorts(i); k++) {
      const d = W.d - ESCORT_BACK * (k + 1);
      if (d < 4) break;
      drawnLanePoint(city, e, W.from, d, W.lane, LP);
      if (!clearOfCars(LP.x, LP.z, SPAWN_CLEAR)) continue;
      const ec = addCar('sedan', LP.x, LP.z, LP.heading);
      const eg = crew.spawnGroup({ x: LP.x, z: LP.z, heading: LP.heading, n: 1, tag: 'shift', car: ec, drive: 'flee', pace, weapon: 'pistol', lane: { edge: W.edge, from: W.from, d, lane: W.lane }, away });
      if (!eg) { if (game.removeVehicle) game.removeVehicle(ec); break; }
      escorts[k] = eg;
    }
    nextCar(shift);
    emit('shiftCar', { n: i + 1, pace });
    return true;
  }
  // The getaway car and its escorts are left to the crew's sweep of far ambient groups.
  function releaseCar() {
    if (groupA) groupA.ambient = true;
    for (let k = 0; k < escorts.length; k++) { if (escorts[k]) escorts[k].ambient = true; escorts[k] = null; }
    groupA = null;
    target = null;
  }
  function stepShiftJob(dt) {
    if (!target) {
      gapT -= dt;
      if (gapT <= 0 && !spawnGetaway()) gapT = 1; // try again in a second
      if (!isPatrol(playerCar())) end('escaped');
      return;
    }
    const p = game.player;
    SF.lost = !!target.removed;
    SF.dist = SF.lost ? Infinity : span(target.x - p.x, target.z - p.z);
    SF.targetSpeed = Math.abs(target.speed || 0);
    SF.wrecked = !!(target.wrecked || target.burning);
    SF.rams = rams;
    SF.inPatrol = isPatrol(playerCar());
    const r = stepShift(shift, SF, dt);
    if (r === 'stopped') {
      const pts = shift.total - (stats.cars.length ? stats.cars[stats.cars.length - 1].sum : 0);
      pay(pts, 'Getaway stopped');
      stats.cars.push({ n: shift.n, pts, sum: shift.total, t: +shift.t.toFixed(1), rams, wrecked: SF.wrecked });
      toast(STOPPED_LINE + pts, 2.5, 'score');
      keepBest('shift', shift.n);
      emit('shiftStopped', { n: shift.n });
      releaseCar();
      gapT = SHIFT_GAP;
    } else if (r === 'escaped') end('escaped');
  }

  // ---- starting and ending ----
  function begin(id) {
    job = id;
    hits = 0; rams = 0;
    passes0 = game.flow && Number.isFinite(game.flow.passes) ? game.flow.passes : 0;
    const enc = game.encounters;
    if (enc) {
      if (enc.active && enc.cancel) enc.cancel();
      encWas = enc.enabled !== false;
      enc.enabled = false;
      encHeld = true;
    }
    lineKey = -1;
    if (id === 'fare') {
      startStreak(fare);
      if (!newDrop()) { end('none'); return false; }
      toast(SIDE_NAMES.fare + ': drive the fare', 3);
    } else {
      startShift(shift);
      gapT = 0;
      if (!spawnGetaway()) gapT = 1;
      toast(SIDE_NAMES.shift + ': stop the getaway', 3);
    }
    emit('sideStart', { id });
    return true;
  }
  function end(result) {
    if (!job) return;
    const id = job;
    job = '';
    const level = id === 'fare' ? fare.n : shift.n;
    fare.on = false; shift.on = false;
    drop.on = false;
    releaseCar();
    if (game.map && game.map.clearWaypoint) game.map.clearWaypoint();
    if (lineShown && game.hud && game.hud.setEvent) game.hud.setEvent(null);
    lineShown = '';
    if (encHeld && game.encounters) game.encounters.enabled = encWas;
    encHeld = false;
    if (result !== 'quit' && result !== 'none') {
      toast((id === 'fare' ? STREAK_OVER : SHIFT_OVER) + bestLine(id, level).replace('Best ', '').replace('No best yet', 'none'), 3.5);
      keepBest(id, level);
    }
    emit('sideEnd', { id, level, result });
  }
  function start(id) {
    if (!on || !SIDE_IDS.includes(id)) return { ok: false, msg: 'Not on this map' };
    if (job || busy()) return { ok: false, msg: BUSY_LINE };
    if (!fits(id, playerCar())) return { ok: false, msg: NEED_LINE[id] };
    return begin(id) ? { ok: true, msg: '' } : { ok: false, msg: stats.why || 'No fare here' };
  }

  // ---- crashes: the fare's hits, the getaway car's rams ----
  if (on && events && events.on) {
    events.on('vehicleCrash', (a, b, st) => {
      if (!job) return;
      const mine = playerCar();
      if (!mine || (a !== mine && b !== mine)) return;
      const o = a === mine ? b : a;
      if (job === 'fare') { if (st >= HIT_MIN) hits++; return; }
      if (!(st >= RAM_MIN)) return;
      if (o === target) rams++;
      for (let k = 0; k < escorts.length; k++) {
        const g = escorts[k];
        if (g && game.crew && game.crew.order && (o === target || o === g.car) && !g.hostile) game.crew.order(g, 'chase');
      }
    });
  }

  // ---- wanted payoffs ----
  let lastStars = 0, held5 = 0, escT = -1e9;
  const CARD = { title: '', lines: ['', '', ''] };
  function award(stars) {
    const t = trophyFor(stars);
    if (!t) return;
    const w = game.progress && game.progress.wallet;
    if (t.kind === 'outfit' && w) {
      grantOwned(w, 'outfit-' + t.outfit);
      w.outfit = t.outfit; // worn at once (systems/interiors.js dresses the body)
    } else if (game.safehouses && game.safehouses.kick) game.safehouses.kick();
    trophyCard(stars, CARD);
    const shown = game.story && game.story.showCard ? game.story.showCard({ title: CARD.title, medal: 'gold', lines: CARD.lines }) : false;
    if (!shown) toast(CARD.lines[1], 4);
    stats.trophies.push(stars);
    emit('trophy', { stars, id: t.id });
  }
  /** An escape at `stars` (the police lost the player, or the hideout cleared the stars). */
  function escaped(stars) {
    const L = Math.max(0, Math.min(5, stars | 0));
    const now = game.time || 0;
    if (!on || L < 1 || now - escT < 1) return; // police.js may announce one twice
    escT = now;
    const p = game.player;
    stats.escapes.push(L);
    const d = p ? districtOf(p.x, p.z) : '';
    if (d && game.turf && game.turf.add) stats.turf.push({ d, stars: L, gain: game.turf.add(d, 'enc', escapeTurf(L)) });
    const st = storyState();
    if (st && trophyFor(L) && createStory(st).trophy(L)) award(L);
    emit('progress');
  }
  if (on && events && events.on) {
    events.on('policeEscaped', (level) => escaped(level));
    events.on('hideout', () => escaped(lastStars));
  }
  function stepWanted(dt) {
    const pol = game.police;
    const stars = pol && Number.isFinite(pol.stars) ? pol.stars : 0;
    if (stars >= MOST_WANTED) held5 += dt;
    else if (held5 > 0) {
      const s = held5;
      held5 = 0;
      stats.wanted.push(+s.toFixed(1));
      if (game.progress && noteWanted(loopOf(game.progress), s)) {
        toast('Five-star record: ' + wantedText(s), 3, 'score');
        emit('progress');
      }
    }
    lastStars = stars;
  }

  // ---- what is shown ----
  const shows = on && game.scene && typeof document !== 'undefined';
  const mark = shows ? createEncounterMark(game.scene) : null;

  const sys = {
    name: 'sidejobs',
    get on() { return on; },
    stats,
    fare,
    shift,
    drop,
    get active() { return job || null; },
    // The fare's drop or the getaway car for the GPS (systems/missions.js), else null.
    get objective() {
      if (job === 'fare') return drop.on ? OBJ : null;
      if (job !== 'shift' || !target || target.removed) return null;
      CAR_OBJ.x = target.x; CAR_OBJ.z = target.z;
      return CAR_OBJ;
    },
    get target() { return target; },
    get rams() { return rams; },
    get offer() { return offer(); },
    get heldAtFive() { return held5; },
    /** The phone's Odd jobs rows for the two ladders. */
    rows: () => SIDE_IDS.map((id) => ({ id, name: SIDE_NAMES[id], needs: SIDE_NEEDS[id], best: bestLine(id, best(id)) })),
    best,
    /** Start a side job ('fare' or 'shift'): { ok, msg }. */
    start,
    /** End the running side job without a result. */
    quit() { end('quit'); },
    /** An escape at `stars` (tests; police.js and the hideout call it through their events). */
    escaped,
    fixedUpdate(dt) {
      if (!on || !game.player) return;
      stepWanted(dt);
      if (!job) {
        const id = offer();
        if (id && game.input && game.input.consume && game.input.consume('extra')) start(id);
        return;
      }
      if (busy()) { end('quit'); return; }
      if (job === 'fare') stepFareJob(dt);
      else stepShiftJob(dt);
    },
    render(alpha) {
      if (!on) return;
      const hud = game.hud;
      if (job && hud && hud.setEvent) {
        const run = job === 'fare' ? fare : shift;
        const left = job === 'fare' ? clockLeft(fare.t, fare.limit) : target ? clockLeft(shift.t, SHIFT_LIMIT) : -1;
        const key = left * 1000 + (job === 'fare' ? Math.round(fare.tip * 100) : 0) + run.n * 1e7;
        if (key !== lineKey) {
          lineKey = key;
          lineShown = job === 'fare' ? fareLine(fare, clockShort(left)) : left >= 0 ? shiftLine(shift, clockShort(left)) : 'Next getaway coming';
          hud.setEvent(lineShown);
        }
      }
      if (!mark) return;
      const time = game.time || 0;
      if (job === 'fare' && drop.on) mark.show(drop.x, 0, drop.z, 0, FARE_COLOR, time, false);
      else if (job === 'shift' && target && !target.removed) {
        const t = target;
        const x = t.px !== undefined ? t.px + (t.x - t.px) * alpha : t.x, z = t.pz !== undefined ? t.pz + (t.z - t.pz) * alpha : t.z;
        mark.show(x, t.y || 0, z, (t.spec && t.spec.height) || 1.5, SHIFT_COLOR, time, false);
      } else mark.hide();
    },
    dispose() { if (mark) mark.dispose(); },
  };
  game.sidejobs = sys;
  return sys;
}
