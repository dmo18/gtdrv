// The story host (docs/DESIGN_PLAY.md 4, package 3): game.story. It holds
// the story state (core/story.js) over game.progress.story, turns the
// missions of the table (world/sbstory.js, with any content a later package
// registers) into runs of the mission runner (core/mission.js) and plays
// them in the running game:
//   - the gold Next pin and the contacts' face pins on both maps (a map
//     layer), a start ring at each playable one, the "Next:" line on resume;
//   - stop in a ring: the briefing card (initials, two lines, START; it
//     starts by itself after 4 s), then the objective line in the prompt
//     strip and the GPS (game.missions.objective reads story.objective);
//   - a miss shows its line and the run is back at its checkpoint in 1 s:
//     the player in the craft the checkpoint had, pointed its way, moving
//     traffic cleared 80 m ahead; SKIP after 3 misses at one checkpoint;
//   - the result card (medal, time, what you got), saved at once;
//   - gates and jobs are held shut while a mission runs (systems/events.js
//     and systems/jobs.js read story.active), and the old gate and job pins
//     of a district are dimmed (never locked) until its first mission is done.
// Without a document or a scene the cards and rings are left out and the
// rules still run (test/storyhost.test.js drives it with a fake game).
// Only the South Beach map has a story; elsewhere game.story is inert.
//
// Events: storyStart { id }, storyStage { id, index }, storyMiss { id, index,
// reason }, storyRetry { id, index, seconds }, storyDone { id, medal, time,
// first }, storyQuit { id }, turf { district, value }, granted { reward }.
import { createStory, defaultStory } from '../core/story.js';
import {
  createMissionRun, stepMission, retryNow, skipMission, objectiveText, STEP,
  EV_STAGE, EV_DONE, EV_MISS, EV_RETRY, EV_NUDGE,
} from '../core/mission.js';
import { MISSIONS, MISSION_BY_ID, MISSION_IDS, CONTACTS, CLEAN_STYLE } from '../world/sbstory.js';
import { resolvePlace, turfDistrictFn, STORY_MAP } from '../world/storyplaces.js';
import {
  START_R, START_SPEED, BRIEF_S, RESULT_S, RESULT_MINI_S, resultLook, CLEAR_AHEAD, NEXT_DELAY_S, GOLD, DIM_TYPES,
  buildRunDef, nextLine, resultLines, districtOpen, firstName, initialsOf, colorOf, clockText, rewardCardName,
} from '../core/storyhost.js';
import { resetHeat } from '../core/heat.js';
import { kindOfSpec } from '../core/garage.js';
import { createVehicle } from '../entities/vehicle.js';
import { createBoat } from '../entities/boat.js';
import { createAircraft } from '../entities/aircraft.js';
import { createTank } from '../entities/tank.js';
import { createMarkers } from '../render/markers.js';
import { createStoryCard } from '../ui/storycard.js';

const FACTORY = { car: createVehicle, boat: createBoat, plane: createAircraft, heli: createAircraft, tank: createTank };
const MAX_PINS = 7; // the gold pin and six faces
const MAX_STAGES = 16; // checkpoint poses kept per run
const DIM_EVERY = 60; // steps between looks at the map's pin list (pins come and go with the jobs)
const POLICE_FAR = 1e9;

// The missions of each chain in order (the contact's next one is the first open and not done).
const CHAIN_LIST = {};
for (const m of MISSIONS) (CHAIN_LIST[m.chain] || (CHAIN_LIST[m.chain] = [])).push(m.id);

export function createStorySystem(game, uiRoot = null, opts = {}) {
  const city = game.city;
  const on = opts.force === true || !!(city && city.mapId === STORY_MAP);
  const events = game.events || null;
  const emit = (name, payload) => { if (events && events.emit) events.emit(name, payload); };
  const toast = (text, s = 3, kind = 'objective') => { if (game.hud && game.hud.toast) game.hud.toast(text, s, kind); };

  // ---- the story state over game.progress.story ----
  let core = null;
  function bind() {
    if (!game.progress) game.progress = {};
    if (!game.progress.story || typeof game.progress.story !== 'object') game.progress.story = defaultStory();
    core = createStory(game.progress.story, emit);
    pinsDirty = true;
  }

  // ---- places and runnable definitions (made once, cleared on register) ----
  const content = {}; // id -> content a package registered
  const defs = {}; // id -> { def, why }
  const places = {}; // id -> resolved start { x, z, heading, street } or null
  const resolve = (p) => resolvePlace(city, p);
  function runDef(id) {
    if (!Object.hasOwn(defs, id)) defs[id] = on && Object.hasOwn(MISSION_BY_ID, id) ? buildRunDef(MISSION_BY_ID[id], content[id], resolve) : { def: null, why: on ? 'unknown' : 'no story on this map' };
    return defs[id];
  }
  function startPlace(id) {
    if (!Object.hasOwn(places, id)) {
      const c = content[id];
      const m = MISSION_BY_ID[id];
      places[id] = on && m ? resolvePlace(city, c && c.start ? c.start : m.start) : null;
    }
    return places[id];
  }

  // ---- pins (a map layer) and start rings ----
  const pinPool = [];
  for (let i = 0; i < MAX_PINS; i++) pinPool.push({ x: 0, z: 0, type: 'story-face', color: GOLD, label: '', text: '', id: '', contact: '', dim: false });
  const pins = [];
  let gold = null;
  let pinsDirty = true;
  const contactsTmp = [];
  const ringIds = [];
  const ringShape = [];
  for (let i = 0; i < MAX_PINS; i++) ringShape.push({ type: 'story', start: { x: 0, z: 0, y: 0 } });
  const rings = game.scene && typeof document !== 'undefined' && on
    ? createMarkers(game.scene, { seaY: game.seaY ?? 0, maxStarts: MAX_PINS, slots: 1, colorSafe: () => !!(game.progress && game.progress.settings && game.progress.settings.colorSafe === true) })
    : null;
  const goalShape = { x: 0, z: 0, r: 10, kind: 'ground', y: 0, dir: 0 };

  // A content's `offer(game)` answering false keeps its start ring off (the
  // cold open has no ring under ?autostart, so the gate proofs never meet it).
  function ringAllowed(id) {
    const c = content[id];
    if (!c || typeof c.offer !== 'function') return true;
    try {
      return c.offer(game) !== false;
    } catch {
      return true;
    }
  }

  function contactMission(cid) {
    const list = CHAIN_LIST[CONTACTS[cid].chain];
    for (let i = 0; i < list.length; i++) if (!core.medal(list[i]) && core.isOpen(list[i])) return list[i];
    return null;
  }
  function putPin(id, type) {
    const p = startPlace(id);
    if (!p || pins.length >= MAX_PINS) return null;
    const m = MISSION_BY_ID[id];
    const pin = pinPool[pins.length];
    pin.x = p.x; pin.z = p.z; pin.type = type; pin.id = id; pin.contact = m.giver;
    pin.color = type === 'story-next' ? GOLD : colorOf(m.giver);
    pin.text = initialsOf(m.giver);
    pin.label = firstName(m.giver) + ': ' + m.title;
    pins.push(pin);
    return pin;
  }
  function rebuildPins() {
    pinsDirty = false;
    pins.length = 0;
    gold = null;
    ringIds.length = 0;
    if (!on) return;
    const nx = core.next();
    if (nx) gold = putPin(nx.id, 'story-next');
    core.contacts(contactsTmp);
    for (let i = 0; i < contactsTmp.length; i++) {
      const mid = contactMission(contactsTmp[i]);
      if (mid && (!nx || mid !== nx.id)) putPin(mid, 'story-face');
    }
    // A finished mission asked for again (REPLAY in the Jobs panel): its pin and ring are back until it is played.
    if (replayId && !pins.some((q) => q.id === replayId)) putPin(replayId, 'story-face');
    for (let i = 0; i < pins.length; i++) if (runDef(pins[i].id).def && ringAllowed(pins[i].id)) ringIds.push(pins[i].id);
    showRings();
    refreshDim(true);
  }
  function showRings() {
    if (!rings) return;
    rings.hideStarts();
    if (run) return;
    for (let i = 0; i < ringIds.length; i++) {
      const p = startPlace(ringIds[i]);
      const sh = ringShape[i];
      sh.start.x = p.x; sh.start.z = p.z;
      rings.showStart(i, sh, START_R);
    }
  }

  // Old gate and job pins: dimmed in a district until its first story mission is done (owner decision 5).
  const districtOf = on ? turfDistrictFn(city) : () => '';
  const markerDistrict = new WeakMap();
  let dimCount = -1, dimT = 0;
  function refreshDim(force) {
    const ms = game.map && game.map.markers;
    if (!ms || (!force && ms.length === dimCount)) return;
    dimCount = ms.length;
    for (let i = 0; i < ms.length; i++) {
      const m = ms[i];
      if (!m || !DIM_TYPES[m.type]) continue;
      let d = markerDistrict.get(m);
      if (d === undefined) { d = districtOf(m.x, m.z); markerDistrict.set(m, d); }
      m.dim = on && d !== '' && !districtOpen(core.state, d);
    }
  }
  const layer = game.map && game.map.addLayer && on ? game.map.addLayer({ id: 'story', markers: () => pins }) : null;

  // ---- cards ----
  const card = on ? createStoryCard(uiRoot, { onStart: () => { if (offered) begin(offered); }, onSkip: () => sys.skip(), onClose: () => tapResult() }) : null;

  // ---- the running mission ----
  let run = null, def = null, mission = null, cont = null;
  let offered = null, offerT = 0, refused = null;
  let replayId = null; // a finished mission the player asked to play again (not saved: asked for anew after a reload)
  let resultT = 0, nextAfterResult = false;
  let look = ''; // the result's look: 'mini' while the car moves, 'full' when still (storyhost resultLook)
  let lastResult = null;
  let starts = 0;
  let missT = 0;
  let shots = 0, shots0 = 0, wreck0 = 0, style = 0;
  let beatSum = -1, beatRun = 0;
  let busted = false, pulledOver = false; // pulledOver: the stop was a 1 or 2 star warning (the miss line says so)
  let target = null, group = null;
  let lineKey = -1;
  let playT = 0, nextShown = false;
  const poses = [];
  for (let i = 0; i < MAX_STAGES; i++) poses.push({ set: false, x: 0, z: 0, heading: 0, kind: 'foot', spec: '', color: -1 });
  const OBJ = { x: 0, z: 0, label: '', heading: NaN, direct: false, through: false };
  const W = {
    x: 0, z: 0, speed: 0, mode: 'foot', inCraft: false, down: false, busted: false, heat: 0, style: 0,
    cargo: true, damage: 0, tx: 0, tz: 0, tAlive: 0, tGone: false, wrecked: 0, shots: 0, pursuerDist: POLICE_FAR,
    finished: false, rivalDone: false, holdOk: false, beat: false,
  };

  const flowWrecks = () => (game.flow ? game.flow.wrecks || 0 : 0);
  function flowBeat() {
    const f = game.flow;
    if (!f) return false;
    const sum = (f.passes || 0) + (f.smashes || 0) + (f.rams || 0) + (f.wrecks || 0);
    const r = f.run || 0;
    const beat = beatSum >= 0 && (sum !== beatSum || r > beatRun);
    beatSum = sum; beatRun = r;
    return beat;
  }
  function craftOk(s, v) {
    if (!v || v.wrecked || v.removed) return false;
    const want = s.vehicle;
    if (!want) return true;
    if (want === v.kind || (want === 'air' && (v.kind === 'plane' || v.kind === 'heli'))) return true;
    return !!v.spec && v.spec.id === want;
  }
  function nearestPursuer(x, z) {
    const cars = game.police && game.police.cars;
    if (!cars) return POLICE_FAR;
    let best = POLICE_FAR * POLICE_FAR;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!c || c.removed || c.role !== 'chase') continue;
      const d = (c.x - x) * (c.x - x) + (c.z - z) * (c.z - z);
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }

  function fill(s) {
    const p = game.player, v = p.vehicle, w = p.walker;
    W.x = p.x; W.z = p.z;
    W.speed = v ? Math.abs(v.speed || 0) : w ? Math.abs(w.speed || 0) : 0;
    W.mode = v ? (v.kind === 'plane' || v.kind === 'heli' ? 'air' : v.kind) : 'foot';
    W.inCraft = craftOk(s, v);
    W.down = !v && !!w && !!w.life && w.life !== 'ok';
    W.busted = busted;
    busted = false;
    W.heat = game.police && game.police.heat ? game.police.heat.level : 0;
    // A row that asks for a clean run instead of stunt points (world/sbstory.js
    // `clean`): the style score is CLEAN_STYLE while nothing was missed.
    W.style = def.par && def.par.clean ? (run.totalMisses > 0 ? 0 : CLEAN_STYLE) : style;
    W.cargo = true;
    W.damage = v && v.spec && v.spec.health > 0 ? Math.max(0, Math.min(1, 1 - Math.max(0, v.health) / v.spec.health)) : 0;
    W.tGone = false;
    W.tAlive = 0;
    if (target) {
      W.tx = target.x; W.tz = target.z;
      W.tGone = !!target.removed;
      W.tAlive = target.wrecked || target.removed ? 0 : 1;
    } else if (group && game.crew && game.crew.status) {
      W.tAlive = game.crew.status(group).alive;
    }
    W.wrecked = flowWrecks() - wreck0;
    if (group && game.crew && game.crew.status && s.host === 'crew') W.wrecked = game.crew.status(group).out;
    W.shots = shots - shots0;
    W.pursuerDist = nearestPursuer(p.x, p.z);
    W.finished = false;
    W.rivalDone = false;
    W.holdOk = s.host === 'style' ? style >= s.style : false;
    W.beat = s.host === 'board' ? craftOk(s, v) : s.host === 'flow' ? flowBeat() : false;
    if (cont && cont.snapshot) cont.snapshot(game, W, run, s);
    // The craft this stage waits for was wrecked or taken away: a miss, so the
    // retry brings a new one (it used to wait forever).
    if (!W.beat && rideLost(s)) { s.failText = RIDE_LOST; W.busted = true; rideMiss = s; }
  }
  const RIDE_LOST = 'Your ride is gone';
  let rideMiss = null; // the stage whose line says so (cleared at the retry)
  function rideLost(s) {
    const v = cont && cont.ride ? cont.ride(s) : null;
    return !!v && (!!v.wrecked || !!v.removed);
  }

  // The player's pose as a checkpoint (or the stage's own pose when it gives one).
  function recordPose(index) {
    const ps = poses[index];
    if (!ps) return;
    const s = def.stages[index], p = game.player, v = p.vehicle;
    const given = s.pose ? resolvePlace(city, s.pose) : null;
    ps.set = true;
    ps.x = given ? given.x : p.x;
    ps.z = given ? given.z : p.z;
    ps.heading = given ? given.heading : v ? v.heading : p.walker ? p.walker.heading : p.heading || 0;
    const spec = s.pose && s.pose.vehicle ? s.pose.vehicle : v && v.spec ? v.spec.id : '';
    ps.kind = spec ? kindOfSpec(spec) || (v ? v.kind : 'car') : s.pose && s.pose.foot ? 'foot' : v ? v.kind : 'foot';
    ps.spec = spec;
    ps.color = v && typeof v.color === 'number' ? v.color : -1;
  }

  function leaveCraft(v) {
    const p = game.player;
    v.driver = null;
    p.vehicle = null;
    if (game.setPlayerMode) game.setPlayerMode('foot');
    else p.mode = 'foot';
    if (events) events.emit('exit', v);
  }
  // Retry: the player back at the checkpoint, in its craft, pointed its way; traffic ahead cleared.
  function placeAtPose(ps, keepHeat) {
    const p = game.player;
    if (game.carjack && game.carjack.cancel) game.carjack.cancel();
    // Knocked out: up again at the checkpoint, or the same fall would be a miss at every retry.
    if (p.walker && p.walker.life && p.walker.life !== 'ok' && game.combat && game.combat.reviveAt) game.combat.reviveAt(ps.x, ps.z);
    let v = p.vehicle;
    const h = ps.heading;
    if (ps.kind === 'foot') {
      if (v) leaveCraft(v);
      const w = p.walker;
      if (w) {
        w.x = w.px = ps.x; w.z = w.pz = ps.z; w.heading = w.pheading = h;
        w.vx = w.vz = 0; w.speed = 0;
      }
    } else {
      if (!v || v.wrecked || v.removed || (ps.spec && (!v.spec || v.spec.id !== ps.spec))) {
        if (v) leaveCraft(v);
        const make = FACTORY[ps.kind] || createVehicle;
        let nv;
        try {
          nv = make(ps.spec || 'sedan', ps.x, ps.z, h, game.rng || null);
        } catch {
          nv = null;
        }
        if (nv && game.addVehicle) {
          if (ps.color >= 0) nv.color = ps.color;
          nv.storyCraft = true;
          game.addVehicle(nv);
          if (game.enterVehicle) game.enterVehicle(nv);
          else { nv.driver = 'player'; p.vehicle = nv; p.mode = nv.kind; }
        }
        v = p.vehicle;
      }
      if (v) {
        v.x = v.px = ps.x; v.z = v.pz = ps.z; v.heading = v.pheading = h;
        v.vx = v.vz = 0; v.speed = 0; v.yawRate = 0;
        if (v.vy !== undefined) v.vy = 0;
        v.throttle = v.brake = 0;
        if (v.spec && v.spec.health > 0) v.health = v.spec.health;
        v.onFire = false;
        v.burning = undefined;
        v.asleep = false;
        v.meshDirty = true;
      }
    }
    p.x = ps.x; p.z = ps.z; p.heading = h;
    const tr = game.traffic;
    if (tr && tr.clearNear) {
      tr.clearNear(ps.x, ps.z, 12);
      const half = CLEAR_AHEAD / 2;
      tr.clearNear(ps.x + Math.cos(h) * half, ps.z + Math.sin(h) * half, half + 6);
    }
    if (!keepHeat && game.police && game.police.heat) {
      resetHeat(game.police.heat, 3);
      p.wanted = 0;
    }
    if (game.snapCam) game.snapCam();
  }

  function despawn() {
    if (group && game.crew && game.crew.despawn) game.crew.despawn(group);
    group = null;
    target = null;
  }
  function spawnFor(s) {
    despawn();
    const sp = s.spawn;
    if (!sp || !game.crew || !game.crew.spawnGroup) return;
    const c = sp.crew || sp;
    const p = game.player;
    const h = p.vehicle ? p.vehicle.heading : p.heading || 0;
    const ahead = c.ahead > 0 ? c.ahead : 0;
    const x = Number.isFinite(c.x) ? c.x : p.x + Math.cos(h) * ahead;
    const z = Number.isFinite(c.z) ? c.z : p.z + Math.sin(h) * ahead;
    group = game.crew.spawnGroup({ x, z, heading: Number.isFinite(c.heading) ? c.heading : h, n: c.n || 2, tag: 'story', hostile: !!c.hostile, car: c.car || null, drive: c.drive || null, weapon: c.weapon });
    target = group && group.car ? group.car : null;
  }

  function enterStage(index, retry) {
    const s = def.stages[index];
    shots0 = shots;
    wreck0 = flowWrecks();
    beatSum = -1;
    flowBeat();
    if (s.spawn || retry) spawnFor(s);
    if (!retry && s.checkpoint && index > 0) recordPose(index);
    if (rings) {
      if (s.kind === 'goto' || s.kind === 'deliver') {
        goalShape.x = s.x; goalShape.z = s.z; goalShape.r = run.eff.r || s.r || 10; goalShape.kind = 'ground';
        rings.showCheckpoint(0, goalShape, 'next');
      } else rings.hideCheckpoint(0);
    }
    lineKey = -1;
    if (cont && cont.enter) cont.enter(game, run, index, retry);
    emit('storyStage', { id: mission.id, index });
  }

  function clearRun() {
    despawn();
    run = null; def = null; mission = null; cont = null;
    if (card) card.skip(false);
    if (rings) rings.hideCheckpoint(0);
    if (game.hud && game.hud.setEvent) game.hud.setEvent(null);
    lineKey = -1;
    pinsDirty = true;
  }

  function blockReason() {
    const p = game.player;
    if (game.phoneCheckRunning || (game.introReel && game.introReel.active) || (game.carjack && game.carjack.busy)) return '';
    if (game.streetEvents && game.streetEvents.active) return 'Finish the event first';
    if (game.jobs && game.jobs.active) return 'Finish the job first';
    if (game.activities && game.activities.active) return 'Finish the race first';
    if (game.police && game.police.stars > 0) return 'Lose the police first';
    if (p.walker && p.walker.life && p.walker.life !== 'ok') return '';
    return null;
  }

  /** Starts mission `id` now (the ring and the card are the usual way in). True when it started. */
  function begin(id) {
    if (run || !on) return false;
    const rd = runDef(id);
    if (!rd.def) return false;
    if (!core.start(id)) return false;
    def = rd.def;
    mission = MISSION_BY_ID[id];
    cont = content[id] || null;
    const st = game.progress && game.progress.settings;
    run = createMissionRun(def, { seed: 7001 + MISSION_IDS.indexOf(id) * 1009 + starts++, hard: !!(st && st.mortal === true) });
    offered = null; offerT = 0;
    if (id === replayId) replayId = null;
    if (card) { card.hideBrief(); card.hideResult(); }
    resultT = 0;
    style = 0;
    busted = false; // a stop from before this mission is not its miss
    for (let i = 0; i < poses.length; i++) poses[i].set = false;
    recordPose(0);
    if (rings) rings.hideStarts();
    enterStage(0, false);
    toast(mission.title, 3, 'objective');
    return true;
  }

  function finishRun() {
    const res = core.finish(run.medal, run.time);
    const title = mission.title;
    const time = run.time;
    clearRun();
    if (!res) return;
    lastResult = { id: res.id, title, medal: res.medal, first: res.first, time, rewards: res.rewards, lines: resultLines(res, time, res.rewards, rewardCardName) };
    openResult({ title, medal: res.medal, lines: lastResult.lines });
    nextAfterResult = true;
    emit('storyResult', { id: res.id, medal: res.medal }); // the success chime (systems/audio.js)
    emit('progress'); // progress saves at each result card (2.1)
  }

  // The car's speed (m/s) for the result's look.
  function moveSpeed() {
    const v = game.player && game.player.vehicle;
    return v ? Math.abs(v.speed || 0) : 0;
  }
  // On foot (walking, just out of the car): the result stays compact.
  function onFoot() {
    const p = game.player;
    return !!p && !p.vehicle;
  }
  function paintLook() {
    if (card) card.mini(look === 'mini');
  }

  // Shows a result (mission or trophy): the compact medal while the car moves, else the full card.
  function openResult(info) {
    look = resultLook('', moveSpeed(), onFoot());
    if (card) { card.result(info); paintLook(); }
    resultT = look === 'mini' ? RESULT_MINI_S : RESULT_S;
  }

  // Each step while a result shows: the look follows the car, and a stop gives the full card its 4 s.
  function lookResult() {
    const l = resultLook(look, moveSpeed(), onFoot());
    if (l === look) return;
    look = l;
    paintLook();
    if (l === 'full' && resultT < RESULT_S) resultT = RESULT_S;
  }

  // A tap: the compact medal opens to the full card (it stays open, 4 s); a tap on the full card closes it.
  function tapResult() {
    if (resultT <= 0) return;
    if (look !== 'mini') { closeResult(); return; }
    look = 'open';
    paintLook();
    if (resultT < RESULT_S) resultT = RESULT_S;
  }

  function closeResult() {
    resultT = 0;
    look = '';
    if (card) card.hideResult();
    if (nextAfterResult) { nextAfterResult = false; showNext(); }
  }

  function showNext() {
    if (pinsDirty) rebuildPins();
    if (!gold) return false;
    const p = game.player;
    const pl = startPlace(gold.id);
    toast(nextLine(gold.contact, pl ? pl.street : '', Math.hypot(gold.x - p.x, gold.z - p.z)), 5, 'objective');
    return true;
  }

  function hudVisible() {
    return !uiRoot || !uiRoot.style || uiRoot.style.visibility !== 'hidden';
  }

  // The objective line in the prompt strip: the stage's text (or the miss line), with the clock when it has one.
  function paintLine() {
    const hud = game.hud;
    if (!hud || !hud.setEvent || !run) return;
    const s = def.stages[run.stage];
    let lim = run.phase === 'run' && run.eff.limit > 0 ? Math.max(0, Math.ceil(run.eff.limit - run.ss * STEP)) : -1;
    // A content's own clock (a mission-wide one, B2 Hot Wire) shows the same way.
    if (lim < 0 && run.phase === 'run' && cont && typeof cont.clock === 'function') {
      const c = cont.clock();
      if (c >= 0) lim = Math.max(0, Math.ceil(c));
    }
    // A content's own words for the stage as things stand (the opening's lap once the police are lost), else the stage's.
    const alt = run.phase === 'run' && cont && typeof cont.line === 'function' ? cont.line(s) || '' : '';
    const key = run.stage * 100000 + (run.phase === 'retry' ? 50000 : 0) + (alt ? 25000 : 0) + (lim + 1);
    if (key === lineKey) return;
    lineKey = key;
    const t = alt || objectiveText(run);
    hud.setEvent(lim >= 0 ? t + ' · ' + clockText(lim).slice(0, -2) : t);
    // A content that counts its stages as lessons (the opening's tutorial) shows how far it is.
    if (hud.setEventSteps) hud.setEventSteps(cont && cont.steps ? run.stage : -1, def.stages.length);
    if (run.phase === 'retry' && s && hud.eventPop) hud.eventPop();
  }

  function stepRun(dt) {
    const s = def.stages[run.stage];
    fill(s);
    const ev = stepMission(run, dt, W);
    if (ev === EV_STAGE) {
      if (def.stages[run.stage].checkpoint) core.checkpoint();
      enterStage(run.stage, false);
    } else if (ev === EV_MISS) {
      if (run.msg === 'Busted' && pulledOver) run.msg = 'Pulled over'; // the police line said "Off with a warning"
      pulledOver = false;
      core.miss(run.cp);
      if (def.par && def.par.clean) run.style = 0; // no longer a clean run
      missT = game.time || 0;
      if (rings) rings.hideCheckpoint(0);
      emit('storyMiss', { id: mission.id, index: run.stage, reason: run.msg });
    } else if (ev === EV_RETRY) {
      afterRetry();
    } else if (ev === EV_DONE) {
      finishRun();
      return;
    } else if (ev === EV_NUDGE) {
      toast(objectiveText(run), 3, 'objective');
    }
    // The cold open's SKIP says what it skips (QA 0.58.25: a bare SKIP beside "Hold GAS" read as unclear).
    if (card && run) card.skip(run.canSkip || !!(cont && cont.skipAlways), cont && cont.skipAlways ? 'SKIP INTRO' : 'SKIP');
    paintLine();
  }
  function afterRetry() {
    const ps = poses[run.cp];
    const s = def.stages[run.cp];
    if (ps && ps.set) placeAtPose(ps, !!s.keepHeat);
    if (rideMiss) { rideMiss.failText = undefined; rideMiss = null; }
    enterStage(run.stage, true);
    // A first stage makes its craft only on a fresh start: start it afresh when the craft is gone.
    if (rideLost(s) && cont.enter) cont.enter(game, run, run.stage, false);
    emit('storyRetry', { id: mission.id, index: run.stage, seconds: (game.time || 0) - missT });
  }

  function stepIdle(dt) {
    if (pinsDirty) rebuildPins();
    const p = game.player;
    let here = null;
    // Two missions can start at one door: the one asked for again comes first.
    if (replayId && ringIds.includes(replayId)) {
      const pl = startPlace(replayId);
      if ((p.x - pl.x) * (p.x - pl.x) + (p.z - pl.z) * (p.z - pl.z) <= START_R * START_R) here = replayId;
    }
    for (let i = 0; i < ringIds.length && !here; i++) {
      const pl = startPlace(ringIds[i]);
      const dx = p.x - pl.x, dz = p.z - pl.z;
      if (dx * dx + dz * dz <= START_R * START_R && !ringAllowed(ringIds[i])) continue;
      if (dx * dx + dz * dz <= START_R * START_R) { here = ringIds[i]; break; }
    }
    if (!here) {
      refused = null;
      if (offered) { offered = null; offerT = 0; if (card) card.hideBrief(); }
      return;
    }
    if (offered) {
      if (offered !== here) { offered = null; if (card) card.hideBrief(); return; }
      offerT += dt;
      if (offerT + 1e-9 >= BRIEF_S) begin(offered);
      return;
    }
    // Refused here once (stars up, say): the toast is not repeated, but the ring opens as soon as the reason is gone.
    if (here === refused) { if (blockReason() !== null) return; refused = null; }
    const v = p.vehicle;
    const speed = v ? Math.abs(v.speed || 0) : p.walker ? Math.abs(p.walker.speed || 0) : 0;
    if (speed >= START_SPEED) return;
    const why = blockReason();
    if (why !== null) {
      if (why) { toast(why, 3, 'info'); refused = here; }
      return;
    }
    offered = here;
    offerT = 0;
    const m = MISSION_BY_ID[here];
    if (card) card.brief({ initials: initialsOf(m.giver), color: colorOf(m.giver), title: firstName(m.giver) + ': ' + m.title, lines: m.brief });
  }

  // ---- events from the rest of the game ----
  const grantHandlers = [];
  if (events && events.on) {
    events.on('busted', (kind) => { busted = true; pulledOver = kind === 'warning'; });
    events.on('stunt', (e) => { if (run && e && e.ok && e.points > 0) style += e.points; });
    events.on('progressReset', () => { if (run) { core.abort(); clearRun(); } replayId = null; bind(); });
    events.on('granted', (e) => {
      const id = e && e.reward;
      if (!id) return;
      for (let i = 0; i < grantHandlers.length; i++) {
        const g = grantHandlers[i];
        if (id === g.prefix || id.startsWith(g.prefix)) {
          try {
            g.fn(id, game);
          } catch (err) {
            if (game.errors && game.errors.report) game.errors.report('story.grant', err);
          }
        }
      }
    });
    events.on('storyDone', () => {
      pinsDirty = true;
      // The mission ended with a result: what it made and the player still has is theirs like any car taken on the
      // street. After QUIT, or a reload in the middle, it stays the mission's: never saved, never stored
      // (a mission's reward craft was kept that way without finishing the mission).
      const vs = game.vehicles;
      if (vs) for (let i = 0; i < vs.length; i++) if (vs[i].storyCraft) vs[i].storyCraft = false;
    });
  }

  bind();

  const sys = {
    name: 'story',
    get on() { return on; },
    get state() { return core.state; },
    next: () => core.next(),
    contacts: (out = []) => core.contacts(out),
    turf: (d) => core.turf(d),
    percent: () => core.percent(),
    grant: (id) => core.grant(id),
    medal: (id) => core.medal(id),
    isOpen: (id) => core.isOpen(id),
    /** The running mission's id, or null. */
    get active() { return run ? mission.id : null; },
    /** The runner state of the running mission (read only), or null. */
    get run() { return run; },
    /** The registered content of the running mission (read only), or null. */
    get content() { return cont; },
    /** The runner stage of the running mission (read only), or null. */
    get stage() { return run ? def.stages[run.stage] : null; },
    get mercy() { return core.mercy; },
    get lastResult() { return lastResult; },
    get offered() { return offered; },
    get resultOn() { return resultT > 0; },
    /** The showing result's look: 'mini' (the compact medal), 'full', or '' with none. */
    get resultLook() { return resultT > 0 ? look : ''; },
    /** The pins on the maps (gold first); the gold one, or null. */
    pins,
    get pin() { if (pinsDirty) rebuildPins(); return gold; },
    /**
     * The gold pin while no mission runs and its start ring can be walked
     * into (systems/objective.js points the idle arrow at it), or null.
     */
    get nextPin() {
      if (run || !on) return null;
      if (pinsDirty) rebuildPins();
      return gold && ringAllowed(gold.id) ? gold : null;
    },
    /** Where the GPS points while a mission runs (game.missions.objective reads it). */
    get objective() {
      if (!run || run.phase !== 'run') return null;
      const s = def.stages[run.stage];
      OBJ.direct = false; // a content's aim may set it (a goal straight ahead on the player's street)
      OBJ.through = s.kind === 'goto' && !s.stop; // a gate driven through, not a place to stop at (the GPS does not say "You have arrived")
      if (cont && cont.objective && cont.objective(game, run, s, OBJ)) { OBJ.label = s.text; if (s.mode === 'foot') OBJ.direct = true; return OBJ; } // a content's moving target (it fills OBJ.x, OBJ.z)
      if (s.kind === 'goto' || s.kind === 'deliver') { OBJ.x = s.x; OBJ.z = s.z; } else if (s.kind === 'chase' && target) { OBJ.x = target.x; OBJ.z = target.z; } else if (!(cont && typeof cont.aim === 'function' && cont.aim(OBJ))) return null; // a content's own goal (a race's next gate, a car to steal)
      OBJ.label = s.text;
      if (s.mode === 'foot') OBJ.direct = true; // a place walked to (a door a few steps away): the arrow only, no road route round the block
      return OBJ;
    },
    /**
     * Finished missions that can still earn a better medal: [{ id, title, medal }], in story order.
     * The opening is left out (it lends a car once and plays before the city opens).
     */
    replayable() {
      const out = [];
      if (!on) return out;
      for (const id of MISSION_IDS) {
        const md = core.medal(id);
        if (id !== 'A1' && md && md !== 'gold' && runDef(id).def && startPlace(id)) out.push({ id, title: MISSION_BY_ID[id].title, medal: md });
      }
      return out;
    },
    /** REPLAY: the finished mission's pin and start ring come back and the GPS points there. True when set. */
    replay(id) {
      if (!on || run || id === 'A1' || !core.medal(id) || !runDef(id).def) return false;
      const pl = startPlace(id);
      if (!pl) return false;
      replayId = id;
      pinsDirty = true;
      if (game.map && game.map.setWaypoint) game.map.setWaypoint({ x: pl.x, z: pl.z, label: MISSION_BY_ID[id].title });
      return true;
    },
    get replaying() { return replayId; },
    /** Start an open mission now (a test, the Jobs panel, a replay). True when it started. */
    start(id) { return begin(id); },
    /** Can mission `id` be played now: '' or why not. */
    why: (id) => runDef(id).why,
    ready: (id) => !!runDef(id).def,
    placeOf: (id) => startPlace(id),
    districtOf: (x, z) => districtOf(x, z),
    /**
     * A package lays its content over a table row: { stages, par?, start?,
     * snapshot?(game, w, run, stage), enter?(game, run, index, retry),
     * ride?(stage) (the craft a boarding stage waits for: wrecked or removed
     * is a miss, and the retry makes a new one), aim?(out) (fills out.x, out.z, out.label: the GPS goal when the stage
     * has none of its own), clock?() (seconds left on a mission-wide clock,
     * shown in the objective line; below 0: none) }.
     * Stages are table kinds (sbstory STAGE_KINDS) or runner kinds
     * (core/mission.js KINDS), with places as PLACE (`at`) or x, z.
     * Returns '' or why it cannot be played.
     */
    register(id, c) {
      if (!Object.hasOwn(MISSION_BY_ID, id) || !c || typeof c !== 'object') return 'unknown mission';
      if (run && mission.id === id) return 'running';
      content[id] = c;
      delete defs[id];
      delete places[id];
      pinsDirty = true;
      return runDef(id).why;
    },
    /**
     * The goal ring of the running mission at (x, z), radius r (a content's
     * own goal: a race's next gate); r <= 0 hides it. Without a scene, nothing.
     * Optional: kind 'ring' (a sky course ring at height y facing heading
     * dir) or 'pad' (a ground ring raised to y: a roof), as render/markers.js draws them.
     */
    mark(x, z, r, y = 0, kind = 'ground', dir = 0) {
      if (!rings || !run) return;
      if (!(r > 0)) { rings.hideCheckpoint(0); return; }
      goalShape.x = x; goalShape.z = z; goalShape.r = r;
      goalShape.kind = kind === 'ring' || kind === 'pad' ? kind : 'ground';
      goalShape.y = y; goalShape.dir = dir;
      rings.showCheckpoint(0, goalShape, 'next');
    },
    /** fn(rewardId, game) runs when a reward whose id starts with `prefix` is granted. */
    onGrant(prefix, fn) {
      if (typeof prefix === 'string' && typeof fn === 'function') grantHandlers.push({ prefix, fn });
    },
    /** The phone's shutter fired (systems/phone.js). */
    onPhoto() {
      shots++;
      if (run && cont && cont.photo) cont.photo(game, run, def.stages[run.stage]); // a content judges what the lens saw (chain D)
    },
    /** Retry at once (no wait). */
    retry() {
      if (!run || !retryNow(run)) return false;
      afterRetry();
      return true;
    },
    /** SKIP (offered after 3 misses at one checkpoint): the next checkpoint, bronze at best. */
    skip() {
      if (!run) return false;
      // A content with `skipAlways` (the cold open) shows SKIP all the time:
      // it goes to stage `skipTo` (its last leg), and from there ends the mission.
      const always = !!(cont && cont.skipAlways);
      if (!run.canSkip && !always) return false;
      if (always) run.canSkip = true;
      core.skip(always);
      const to = always ? (run.stage < (cont.skipTo | 0) ? cont.skipTo | 0 : def.stages.length) : -1;
      const ev = skipMission(run, to);
      if (ev === EV_DONE) { finishRun(); return true; }
      if (ev === EV_STAGE) {
        core.checkpoint();
        recordPose(run.stage);
        enterStage(run.stage, false);
      }
      if (card) card.skip(run.canSkip);
      return ev !== 0;
    },
    /** QUIT (Pause only): leaves the mission with no result. */
    quit() {
      if (!run) return false;
      const id = mission.id;
      core.abort();
      clearRun();
      emit('storyQuit', { id });
      return true;
    },
    closeResult,
    tapResult,
    showNext,
    /**
     * A card outside a mission (package 10: a wanted trophy), the result
     * card's look: { title, medal, lines: [a, b, c] }. Not while a mission
     * runs or a result shows. True when shown.
     */
    showCard(info) {
      if (!on || run || resultT > 0 || !info || !Array.isArray(info.lines)) return false;
      openResult(info);
      nextAfterResult = false;
      return true;
    },
    fixedUpdate(dt) {
      if (!on) return;
      if (game.progress && game.progress.story !== core.state) {
        if (run) { core.abort(); clearRun(); }
        bind();
      }
      if (resultT > 0) {
        lookResult();
        resultT -= dt;
        if (resultT <= 0) closeResult();
      }
      if (!nextShown) {
        if (hudVisible() && !(game.introReel && game.introReel.active)) playT += dt;
        if (playT >= NEXT_DELAY_S) { nextShown = true; if (!run) showNext(); }
      }
      if (++dimT >= DIM_EVERY) { dimT = 0; refreshDim(false); }
      if (run) stepRun(dt);
      else stepIdle(dt);
    },
    render() {
      if (rings && game.camera) rings.update(game.time || 0, game.camera.position);
    },
    dispose() {
      if (layer) layer.remove();
      if (rings) rings.dispose();
    },
  };
  game.story = sys;
  return sys;
}
