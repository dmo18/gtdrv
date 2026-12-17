// Service calls in the running game: game.serviceCalls. The rules are
// core/servicecalls.js. Sit in a tow truck, a garbage truck or a fire truck
// for a few seconds (no story mission, job or side job running) and
// dispatch gives a call: a stalled car to tow in, four full bins and the
// works yard, or a car fire to hose down. The GPS and a floating marker
// point at the goal; the strip shows the step and the clock. The trucks'
// own EXTRA buttons (HOOK, LIFT, WATER: systems/service.js) do the work.
//
// Without a scene the marker is left out and the rules still run
// (test/servicecalls.test.js drives it with a fake game). Only the South
// Beach map has calls (its fire house, tow lot and works yard).
import {
  CALL_SEED, CALL_FOR, CALL_NAMES, CALL_WAIT, CALL_COOL, TOW_MIN_M, TOW_MAX_M, FIRE_MIN_M, FIRE_MAX_M, FIRE_HOLD_M,
  BIN_LOOK_M, DISPATCH, DONE_LINE, FAIL_LINE,
  createCall, startCall, createCallFacts, stepCall, callLine,
} from '../core/servicecalls.js';
import { createRng } from '../core/rng.js';
import { createVehicle } from '../entities/vehicle.js';
import { canDrive, lanesPerDirection } from '../world/citygen.js';
import { drawnLanePoint } from '../world/junctions.js';
import { createRouter, createRoute } from '../core/route.js';
import { STORY_MAP } from '../world/storyplaces.js';
import { inRegion } from '../world/regions.js';
import { createEncounterMark } from '../render/encountermark.js';

export const CALL_COLOR = { tow: 0xffa200, trash: 0x3fd07a, fire: 0xff3b30 };
export const STALLED_SPECS = ['sedan', 'compact', 'midsize'];
export const STALLED_COLORS = [0x2a9df4, 0xff7a3d, 0xf2e6c8, 0x7a52c7];
export const FIRE_HEALTH = 0.15; // share of full health a call's burning car starts at (under combat's BURN_BELOW)
const EDGE_MIN = 30;
const TRIES = 80;
const PICKS = 8, DETOUR = 1.6, DETOUR_M = 60; // see pickPoint
const span = (dx, dz) => Math.sqrt(dx * dx + dz * dz);

export function createServiceCalls(game, opts = {}) {
  const city = game.city;
  const on = opts.force === true || !!(city && city.mapId === STORY_MAP && Array.isArray(city.edges) && city.edges.length && Array.isArray(city.nodes));
  const events = game.events || null;
  const emit = (name, payload) => { if (events && events.emit) events.emit(name, payload); };
  const toast = (text, s = 3, kind = 'objective') => { if (text && game.hud && game.hud.toast) game.hud.toast(text, s, kind); };
  const rng = createRng(opts.seed === undefined ? CALL_SEED : opts.seed);
  const run = createCall(), F = createCallFacts();
  const stats = { started: [], done: [], failed: [], why: '' };

  // Streets a stalled or burning car may stand on: drivable, named, long enough.
  const cand = [];
  if (on) {
    for (const e of city.edges) {
      if (!e || e.ped || e.causeway || e.bridge || !e.name || !(e.length >= EDGE_MIN)) continue;
      cand.push(e.id);
    }
  }

  const OBJ = { x: 0, z: 0, label: '', heading: NaN, direct: false };
  let waitT = 0, coolT = 0, truck = null, target = null, base0 = 0, dumps0 = 0, lineKey = -1;
  let goalOn = false;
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
  // A curb lane point `min` to `max` m (straight line) from the player, picked by the calls' own stream.
  function pickOnce(min, max) {
    const p = game.player;
    if (!p || !cand.length) return why('no streets');
    for (let k = 0; k < TRIES; k++) {
      const e = city.edges[cand[rng.int(0, cand.length - 1)]];
      const fwd = e.oneway ? true : rng.next() < 0.5;
      const from = fwd ? e.a : e.b;
      if (!canDrive(e, from)) continue;
      const d = e.length * (0.35 + 0.3 * rng.next());
      const lane = lanesPerDirection(e, from === e.a) - 1;
      drawnLanePoint(city, e, from, d, lane, LP);
      const dist = span(LP.x - p.x, LP.z - p.z);
      if (dist < min || dist > max) continue;
      if (city.region && !inRegion(city.region, LP.x, LP.z, 40)) continue;
      if (!clearOfCars(LP.x, LP.z, 8)) continue;
      return true;
    }
    return why('no place');
  }

  // A call across the water (a 500 m line, a 3 km drive round the bay) could not be made on its clock:
  // a point whose driving route is over DETOUR times the line (plus DETOUR_M) is drawn again, and
  // after PICKS draws the shortest drive found stands. One route search a draw, only when a call starts.
  let router = null, route = null;
  function pickPoint(min, max) {
    const p = game.player;
    let bx = 0, bz = 0, bh = 0, best = Infinity, found = false;
    for (let k = 0; k < PICKS; k++) {
      if (!pickOnce(min, max)) break;
      found = true;
      const line = span(LP.x - p.x, LP.z - p.z);
      if (!router) { router = createRouter(city); route = createRoute(); }
      const drive = router.search(p.x, p.z, p.heading, LP.x, LP.z, route) ? route.length : Infinity;
      const over = drive - (line * DETOUR + DETOUR_M);
      if (over < best) { best = over; bx = LP.x; bz = LP.z; bh = LP.heading; }
      if (over <= 0) break;
    }
    if (!found) return false;
    LP.x = bx; LP.z = bz; LP.heading = bh;
    return true;
  }

  // ---- what the player sits in ----
  const playerTruck = () => {
    const p = game.player, v = p && p.vehicle;
    return v && p.mode !== 'foot' && v.kind === 'car' && !v.wrecked && v.spec && CALL_FOR[v.spec.id] ? v : null;
  };
  function busy() {
    return !!((game.story && game.story.active) || (game.jobs && game.jobs.active) || (game.activities && game.activities.active)
      || (game.streetEvents && game.streetEvents.active) || (game.introReel && game.introReel.active) || (game.sidejobs && game.sidejobs.active));
  }

  // ---- paying ----
  function pay(points, reason) {
    const p = game.player;
    if (game.wallet && game.wallet.pay) return game.wallet.pay(points, reason, p.x, p.z);
    if (game.score && game.score.add) return game.score.add(points, reason, p.x, p.z, true);
    return 0;
  }

  // ---- the call's car ----
  function addCar(x, z, heading) {
    let v;
    try { v = createVehicle(STALLED_SPECS[rng.int(0, STALLED_SPECS.length - 1)], x, z, heading, null); } catch { return null; }
    v.color = STALLED_COLORS[rng.int(0, STALLED_COLORS.length - 1)];
    v.home = { craft: v }; // not swept away while the call runs
    v.callCar = true;
    if (game.addVehicle) game.addVehicle(v);
    else if (game.vehicles) game.vehicles.push(v);
    return v;
  }
  function dropTarget() {
    const c = target;
    target = null;
    if (!c || c.removed) return;
    c.home = null; // traffic may sweep it now, out of sight
    c.callCar = false;
  }
  const svcStats = () => (game.service && game.service.stats) || null;
  const yards = (kind) => ((game.service && game.service.spots) || []).filter((s) => s.kind === kind && s.yard);
  function nearestYard(kind, out) {
    const p = game.player;
    let bd = Infinity;
    for (const s of yards(kind)) {
      const d = span(s.x - p.x, s.z - p.z);
      if (d < bd) { bd = d; out.x = s.x; out.z = s.z; }
    }
    return bd < Infinity;
  }

  function start(kind) {
    const v = playerTruck();
    if (!v) return false;
    if (kind === 'tow') {
      if (!yards('towtruck').length) return why('no tow yard');
      if (!pickPoint(TOW_MIN_M, TOW_MAX_M)) return false;
      target = addCar(LP.x, LP.z, LP.heading);
      if (!target) return why('no car');
      target.asleep = true;
    } else if (kind === 'trash') {
      if (!yards('garbage').length) return why('no works yard');
    } else if (kind === 'fire') {
      if (!pickPoint(FIRE_MIN_M, FIRE_MAX_M)) return false;
      target = addCar(LP.x, LP.z, LP.heading);
      if (!target) return why('no car');
      const max = (target.spec && target.spec.health) || 1000;
      target.health = max * FIRE_HEALTH;
      target.ignite = true; // combat lights it; it smolders (burnT held) until the truck is close
    }
    const st = svcStats();
    base0 = !st ? 0 : kind === 'tow' ? st.towed : kind === 'trash' ? st.bins : 0;
    truck = v;
    startCall(run, kind);
    dumps0 = svcStats() ? svcStats().dumps : 0;
    stats.started.push(kind);
    lineKey = -1;
    toast(DISPATCH[kind], 3.5);
    emit('serviceCall', { kind, on: true });
    return true;
  }

  function end(result) {
    const kind = run.kind;
    if (result === 'done') {
      pay(run.pay, CALL_NAMES[kind]);
      toast(DONE_LINE[kind] + ' +' + run.pay, 3.5);
      stats.done.push(kind);
    } else {
      toast(FAIL_LINE[run.result] || 'Call closed.', 3);
      stats.failed.push(kind + ':' + run.result);
      if (run.on) run.on = false;
    }
    if (kind !== 'tow' || result !== 'done') dropTarget();
    target = null;
    truck = null;
    goalOn = false;
    coolT = CALL_COOL;
    waitT = 0;
    if (game.hud && game.hud.setEvent) game.hud.setEvent(null);
    emit('serviceCall', { kind, on: false, result });
  }

  // The goal the GPS and the marker show now (OBJ), or none.
  function aim() {
    goalOn = false;
    const k = run.kind;
    if (k === 'tow') {
      if (run.stage === 0 && target && !target.removed) { OBJ.x = target.x; OBJ.z = target.z; OBJ.label = 'Stalled car'; goalOn = true; } else if (run.stage === 1 && nearestYard('towtruck', OBJ)) { OBJ.label = 'Tow lot'; goalOn = true; }
    } else if (k === 'trash') {
      if (run.stage === 0) {
        const p = game.player;
        const b = game.service && game.service.findBin ? game.service.findBin(p, BIN_LOOK_M) : null;
        if (b) { OBJ.x = b.x; OBJ.z = b.z; OBJ.label = 'Full bin'; goalOn = true; }
      } else if (nearestYard('garbage', OBJ)) { OBJ.label = 'Works yard'; goalOn = true; }
    } else if (k === 'fire' && target && !target.removed) { OBJ.x = target.x; OBJ.z = target.z; OBJ.label = 'Car fire'; goalOn = true; }
  }

  let binLookT = 0;
  function stepRun(dt) {
    const v = playerTruck();
    F.inTruck = !!v && v === truck;
    const st = svcStats();
    F.hooked = false;
    F.handedIn = false;
    F.gone = false;
    F.doused = false;
    if (run.kind === 'tow') {
      const sv = truck && truck.svc;
      F.hooked = !!(sv && target && sv.hook === target);
      F.handedIn = !!(st && st.towed > base0 && target && target.removed);
      F.gone = !!(target && (target.removed || target.wrecked) && !F.handedIn);
    } else if (run.kind === 'trash') {
      F.binsDone = st ? st.bins - base0 : 0;
      F.handedIn = !!(st && st.dumps > dumps0);
      if (run.stage === 0) dumps0 = st ? st.dumps : 0; // a dump before the bins are done does not count
    } else if (run.kind === 'fire' && target) {
      F.doused = !!target.doused;
      F.gone = !!(target.removed || target.wrecked);
      // The fire holds until the truck is close: the countdown to the blast starts there.
      if (target.burning && !F.doused && truck && span(truck.x - target.x, truck.z - target.z) > FIRE_HOLD_M) target.burnT = 0;
    }
    const stage0 = run.stage;
    const r = stepCall(run, F, dt);
    if (r) { end(r); return; }
    binLookT -= dt;
    // The bin search walks lots: twice a second is enough (and at once on a new stage).
    if (run.kind !== 'trash' || binLookT <= 0 || run.stage !== stage0) { aim(); binLookT = 0.5; }
  }

  // ---- marker ----
  const shows = !!game.scene && typeof document !== 'undefined' && !opts.noMark;
  const mark = shows ? createEncounterMark(game.scene) : null;

  const sys = {
    name: 'serviceCalls',
    stats,
    run,
    get active() { return run.on ? run.kind : null; },
    get target() { return target; },
    /** What systems/missions.js hands the GPS while a call runs, or null. */
    get objective() { return run.on && goalOn ? OBJ : null; },
    /** Start a call now (a test, a tool). True when it started. */
    start(kind) { return !run.on && !!CALL_FOR[(playerTruck() || { spec: {} }).spec.id] && CALL_FOR[playerTruck().spec.id] === kind && start(kind); },
    /** Close the running call (no pay). */
    cancel() { if (run.on) { run.result = 'left'; end('failed'); } },
    fixedUpdate(dt) {
      if (!on || !game.player) return;
      if (run.on) {
        if (busy()) { run.result = 'left'; end('failed'); return; }
        stepRun(dt);
        return;
      }
      if (coolT > 0) coolT -= dt;
      const v = playerTruck();
      if (!v || busy() || game.player.wanted > 0) { waitT = 0; return; }
      waitT += dt;
      if (waitT >= CALL_WAIT && coolT <= 0) {
        waitT = 0;
        if (!start(CALL_FOR[v.spec.id])) coolT = CALL_COOL; // no place now: try again later
      }
    },
    render() {
      if (!on) return;
      const hud = game.hud;
      if (run.on && hud && hud.setEvent) {
        const left = Math.ceil(run.limit - run.t);
        const key = left * 100 + run.stage * 10 + run.bins;
        if (key !== lineKey) {
          lineKey = key;
          hud.setEvent(CALL_NAMES[run.kind] + ': ' + callLine(run));
        }
      }
      if (!mark) return;
      if (run.on && goalOn) {
        const t = (run.kind === 'tow' && run.stage === 0) || run.kind === 'fire' ? target : null;
        mark.show(OBJ.x, 0, OBJ.z, t && t.spec ? t.spec.height || 1.5 : 0, CALL_COLOR[run.kind], game.time || 0, run.kind === 'fire');
      } else mark.hide();
    },
    dispose() { if (mark) mark.dispose(); },
  };
  game.serviceCalls = sys;
  return sys;
}
