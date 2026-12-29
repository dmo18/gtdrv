// Street events in the game (docs/LOOP.md section b): the gates of
// world/eventspots.js, the run of core/streetevents.js, medals and records,
// the instant retry, and the gate meshes (three instanced draws, built only
// when game.scene exists). Driving through a gate starts its event at once;
// the status is one line in the prompt strip (hud.setEvent), the start and
// the result are one line each in the top stack. No menu, no card.
import { spotCull } from '../render/boxcull.js';
import { drawnQuality } from '../core/tiers.js';
import { inView } from '../core/viewcheck.js';
import * as THREE from 'three';
import { placeEvents, eventRamps, regionSlug } from '../world/eventspots.js';
import {
  createEventRun, statusKey, statusLine, eventPoints, TEMPLATE_INFO, GATE_MIN_SPEED, WRECK_POINTS, cap, heatCeiling,
  valueText, clock,
} from '../core/streetevents.js';
import { formatDistance } from '../core/units.js';
import { storyHolds } from '../core/storyhost.js';
import { loopOf, recordEvent, recordTry, noteBest } from '../core/records.js';
import { resetHeat, MAX_HEAT } from './police.js';
import { createVehicle, VEHICLE_SPECS } from '../entities/vehicle.js';
import { streetLocked } from '../core/carlock.js';

export const RETRY_S = 9; // seconds the RETRY button stays after an event
// After a run that missed a medal (or the next one) RETRY stays longer: the player reads what fell
// short, and one tap still puts them back before the gate (0.14.1 review: failure was not useful).
export const RETRY_MISS_S = 20;
// While the GPS leads to a gate the player chose (Records Route, Daily Go, RETRY), another gate
// on the way does not start (0.14.1 review: 6 of 36 approaches started the wrong event). Driving
// through that same gate again within HELD_AGAIN_S starts it: the player meant it.
export const HELD_AGAIN_S = 40;
export const TRACK_HELD_LINE = 'Not on route: again to start.';
// The intro's first run teaches passing moving cars ("Pass the slow cars"): there only near
// misses, head-on misses and clean passes count, not close shaves of parked cars (0.14.1 review:
// the bronze came from parked cars while the player saw no pass on a moving one).
export const PARKED_LINE = 'Parked cars do not count.';
export const WRONG_WAY_LINE = 'Wrong way: turn around.';
// Every line this system puts in the top stack fits it at 700x278 (232 px: about 30 characters).
export function eventStartLine(ev, intro = false) {
  const t = ev.targets, v = (m) => valueText(ev.tpl, t[m]);
  switch (ev.tpl) {
    case 'trap': return 'Trap: ' + v('bronze') + ' for bronze';
    case 'miss': return intro ? 'Pass ' + t.bronze + ' slow cars for bronze' : 'Pass cars: ' + t.bronze + ' for bronze';
    case 'jump': return 'Ramp: ' + v('bronze') + ' for bronze';
    case 'dash': return 'Drop: ' + v('bronze') + ' for bronze';
    case 'heat': return 'Lose them: ' + v('bronze') + ' for bronze';
    default: return 'Smash: ' + t.bronze + ' for bronze';
  }
}
export const GATE_H = 5; // m, the posts
const GATE_FAR = 450, GATE_FAR_LOW = 300; // m: past this a gate is a few pixels in the haze
export const HELD_LINE = 'Not now: follow the GPS first.'; // a gate driven through while the intro leads elsewhere
export const TRACK_NEAR = 32; // m: this close to a tracked gate the GPS lets go (it would call the gate "arrived")
export const LINE_UP_M = 130; // m: on the gate's street, facing its way, within this of it the GPS lets go as well
const CURTAIN_OPACITY = 0.2;
// A jump's run-up and landing are kept clear of driven traffic in the lane (0.13.4 play test:
// on a one-lane street between parked rows, Ocean Dr, a car pulling in at the light ahead left
// the run-up at 22 mph, 31 ft and no medal three runs in four, with no way round it). At the
// start everything in the lane up to JUMP_CLEAR_PAST m past the ramp goes, then every
// JUMP_CLEAR_EVERY s what comes in farther than JUMP_CLEAR_NEAR m ahead. Parked cars stay.
export const JUMP_CLEAR_PAST = 40, JUMP_CLEAR_NEAR = 30, JUMP_CLEAR_EVERY = 0.25;
// A near-miss run needs cars to pass (0.13.4 play test: on Biscayne Blvd and Alton Rd the
// thumb driver met 0 to 3 cars in its lane in 45 s, 0 or 1 pass, never bronze). While one
// runs, every MISS_STAGE_EVERY s with the car moving and no car in the lane MISS_LANE[0] to
// MISS_LANE[1] m ahead, one slow car is staged MISS_STAGE_AHEAD m ahead (traffic's own spawn
// distance is 90 m, so it never pops up in view), as the intro's first run does.
// MISS_SIDE: m to the side that counts as ahead on the road (traffic stages in the curb lane:
// on a three-lane boulevard that is 4 to 6 m over from the middle lane).
export const MISS_STAGE_EVERY = 3, MISS_LANE = [25, 170], MISS_SIDE = 7, MISS_STAGE_SPEED = 6, MISS_STAGE_MOVING = 8;
const MISS_STAGE_AHEAD = [125];
// A rush drop is a race against the clock: a queue standing at a light 45 to 110 m ahead in the
// lane (G1 grid, ev_beach_dash_2: a car at 0 mph 160 m in, rammed, two stars, no medal in two of
// three tries) is taken away every DASH_CLEAR_EVERY s, out of view. Moving traffic stays.
export const DASH_CLEAR_EVERY = 0.5, DASH_CLEAR_FAR = 180, DASH_CLEAR_NEAR = 90; // (0.15 review L3: a car standing 45 m ahead vanished in plain view; the near edge is at the far end of the street view)
export const TRACK_EXPIRE_S = 300, TRACK_EXPIRE_M = 1500; // a chosen gate holds the others shut at most this long / far (M3)

export function createStreetEvents(game, opts = {}) {
  const city = game.city;
  const list = Array.isArray(opts.events) ? opts.events : placeEvents(city);
  const slug = regionSlug(city);
  const bus = game.events;
  // The jump ramps join the city's ramps before the stunt system is built
  // (game.js makes it after the missions system): it flies them, draws
  // them and keeps their own stunt medals like every other ramp.
  if (city && Array.isArray(city.rampSpots)) {
    for (const r of eventRamps(list)) if (!city.rampSpots.some((s) => s.id === r.id)) city.rampSpots.push(r);
  }
  const run = createEventRun();
  const loop = () => loopOf(game.progress);
  // The intro's own first run (the first gate while the intro is not done): it counts passes on moving cars only.
  // (Not when the tutorial staged no slow cars, the quiet start of core/quietstart.js:
  // the run is then an ordinary one, parked cars count and the lines say so.)
  let introPlain = false;
  const introRun = (ev) => !!ev.intro && !loop().intro.done && !introPlain;
  const toast = (text, s, kind) => { if (game.hud && game.hud.toast) game.hud.toast(text, s, kind); };

  let last = null; // the event last run (for RETRY)
  let lastResult = null; // { id, tpl, result, medal, value, points, newBest, newMedal, why }
  const RESULT = { id: '', tpl: '', result: '', medal: null, value: NaN, points: 0, newBest: false, newMedal: false, why: '' };
  let retryT = 0;
  let tracked = null; // an event the player is being led to (intro, records, daily)
  let trackLabel = '';
  let trackT = 0; // simulated seconds the tracked gate has been tracked
  let passes0 = 0, smash0 = 0; // flow counters when the run began
  let jumpSeen = 0, escaped = false, busted = false;
  let lineKey = -2, shownLine = null;
  let px = NaN, pz = NaN;
  let nearGate = false, linedUp = false;
  let wrongT = 0;
  let clearT = 0;
  // The intro's gate (or garage): while set, every other gate stays shut (holdOthers).
  let only = null;
  let heldEv = null, heldT = 0; // a gate refused while the GPS led elsewhere, and how long ago
  let shaves = 0; // close shaves of parked cars so far (the intro's first run does not count them)
  let shaves0 = 0, parkedSaid = false;
  let chosen = null; // a gate the player was put before (RETRY, Daily Go): it starts even while held
  const F = { x: 0, z: 0, px: 0, pz: 0, speed: 0, inCar: false, wrecked: false, passes: 0, smashes: 0, jump: 0, escaped: false, busted: false, stars: 0 };
  // heading: the way the GPS arrives (a gate: from behind); direct: the arrow points at it, no route (systems/objective.js)
  const OBJ = { x: 0, z: 0, label: '', heading: NaN, direct: false };

  const smashCount = () => {
    const f = game.flow;
    return f ? f.smashes * WRECK_POINTS.prop + f.rams * WRECK_POINTS.ram + f.wrecks * WRECK_POINTS.craft : 0;
  };
  const policeOn = () => !!game.police && !(game.progress && game.progress.settings && game.progress.settings.police === false);

  function begin(ev) {
    if (run.on) return false;
    const v = game.player.vehicle;
    if (!v || v.kind !== 'car' || v.wrecked) return false;
    if (ev.tpl === 'heat' && !policeOn()) { toast('Police chases are off in Settings', 2.5, 'info'); return false; }
    run.start(ev);
    last = ev;
    chosen = null;
    retryT = 0;
    if (tracked === ev) { tracked = null; trackLabel = ''; }
    passes0 = game.flow ? game.flow.passes : 0;
    shaves0 = shaves;
    parkedSaid = false;
    smash0 = smashCount();
    heldEv = null;
    jumpSeen = 0;
    escaped = busted = false;
    lineKey = -2;
    if (game.flow) game.flow.setEvent(true);
    if (ev.tpl === 'heat') {
      // One step below, with a full point pending: the police system raises
      // it on its next step, with its own line and its cars turned to chase.
      const h = game.police.heat;
      if (h.level < ev.level) {
        h.level = ev.level - 1;
        h.points = 1;
        h.calm = 0; // after a calm spell pending points fade, and 1 would fall short of the step
        h.grace = 0;
        h.unseen = 0;
        h.cooldown = 0;
      } else {
        // Stars carried over from an earlier chase (or the same level, half lost): the escape is
        // timed from a fresh set at the gate's own level, so the bronze is fair (G1 grid: runs
        // that began with more stars than the gate's never reached it).
        resetHeat(h);
        h.level = ev.level;
      }
    }
    run.daily = game.daily ? game.daily.slotFor(ev, v) : -1;
    toast(eventStartLine(ev, introRun(ev)), 4, 'objective');
    if (bus) {
      bus.emit('checkpoint', 'event');
      bus.emit('streetEventStart', ev);
    }
    markTarget(ev);
    clearT = 0;
    if (ev.tpl === 'jump') clearRunUp(ev, 2);
    return true;
  }
  // Seen by the player now: in the picture (core/viewcheck.js).
  // (No credit for a building in the way here: a low wall or hedge in the
  // collision does not hide a car on the street; probe 2026-12-10.)
  const seenCar = (o) => inView(game, o.x, o.z, 3);
  // A slow car to pass, far ahead in the lane, when the lane ahead is empty (a near-miss run).
  function stagePass(v) {
    const tr = game.traffic;
    if (!v || !tr || !tr.stageAhead || Math.abs(v.speed || 0) < MISS_STAGE_MOVING) return 0;
    const fx = Math.cos(v.heading), fz = Math.sin(v.heading);
    const vs = game.vehicles;
    for (let i = 0; i < vs.length; i++) {
      const o = vs[i];
      if (o === v || o.kind !== 'car' || o.parked || !(o.ai || o.driver) || o.wrecked) continue;
      if (Math.cos(o.heading - v.heading) < 0.5) continue; // oncoming: a head-on miss, gone in a moment
      const dx = o.x - v.x, dz = o.z - v.z;
      const al = dx * fx + dz * fz;
      if (al > MISS_LANE[0] && al < MISS_LANE[1] && Math.abs(-dx * fz + dz * fx) < MISS_SIDE) return 0;
    }
    return tr.stageAhead(v.x, v.z, fx, fz, MISS_STAGE_AHEAD, MISS_STAGE_SPEED);
  }
  // The lane from `from` m ahead to JUMP_CLEAR_PAST m past the ramp, while the ramp is still ahead.
  function clearRunUp(ev, from) {
    const p = game.player;
    const ahead = (ev.tx - p.x) * ev.dx + (ev.tz - p.z) * ev.dz;
    if (ahead > 0) sys.clearAhead(ahead + JUMP_CLEAR_PAST, from, true);
  }

  function finish(result) {
    const ev = run.ev;
    const L = loop();
    const r = RESULT;
    r.id = ev.id; r.tpl = ev.tpl; r.result = result; r.medal = run.medal; r.value = run.value; r.why = run.why;
    r.points = 0; r.newBest = false; r.newMedal = false; r.daily = -1;
    r.next = ''; r.short = NaN; r.shortText = '';
    if (result === 'done') {
      const rec = recordEvent(L, ev, run.value, run.medal);
      r.newBest = rec.newBest;
      r.newMedal = rec.newMedal;
      r.points = eventPoints(run.medal, rec.newBest, rec.newMedal || (run.daily >= 0 && !!run.medal));
      if (ev.tpl === 'jump') noteBest(L, 'jumpFt', run.value);
      // Straight into the score, quietly: the result line says the medal.
      if (r.points > 0 && game.score && game.score.bankFlow) game.score.bankFlow(r.points, true);
      if (run.medal) r.daily = run.daily;
    } else recordTry(L, ev);
    shortOf(ev, result, r);
    lastResult = r;
    retryT = run.medal === 'gold' ? RETRY_S : RETRY_MISS_S;
    if (game.flow) {
      game.flow.setEvent(false);
      // Finishing an event banks the run (with the tier bonus).
      if (result === 'done') game.flow.bank('event');
    }
    toast(resultText(run) + (r.newBest && run.medal ? '  New best!' : ''), 4.5, 'objective');
    if (game.hud && game.hud.flowPop && run.medal) game.hud.flowPop('medal', 1);
    const calm = !!(game.progress && game.progress.settings && game.progress.settings.reduceMotion);
    if (run.medal && !calm) {
      if (game.hitStop) game.hitStop(3);
      if (run.medal === 'gold' && game.slowmo && game.slowmo.trigger) game.slowmo.trigger();
    }
    if (bus) {
      // 'reward' is the chime, 'fail' the low tone (systems/audio.js).
      if (run.medal) bus.emit('reward', r.points, 'event'); else bus.emit('fail', ev.id, run.why || 'No medal');
      bus.emit('streetEventEnd', r);
      // Saved at the next quiet moment (systems/missions.js), not in the middle of this step.
      if (game.loopSave) game.loopSave(); else bus.emit('progress');
    }
    markTarget(null);
    if (game.hud && game.hud.setEvent) game.hud.setEvent(null);
    shownLine = null;
    retryShown = false;
  }

  // What fell short of the next medal, into r: r.next (the medal), r.short (in the value's own
  // unit: mph, ft, passes, smashes, seconds; meters or stars on a fail), r.shortText ("7 mph short
  // of bronze"). On a fail without a value: how far the run was from its end ("0.1 mi to the drop").
  function shortOf(ev, result, r) {
    const t = ev.targets, more = TEMPLATE_INFO[ev.tpl].more;
    const m = run.medal === 'gold' ? '' : run.medal === 'silver' ? 'gold' : run.medal === 'bronze' ? 'silver' : 'bronze';
    r.next = m;
    if (!m) return;
    const p = game.player;
    if (result === 'done' && Number.isFinite(run.value)) {
      const gap = more ? t[m] - run.value : run.value - t[m];
      r.short = gap;
      const n = Math.max(1, Math.ceil(gap));
      if (ev.tpl === 'trap') r.shortText = n + ' mph short of ' + m;
      else if (ev.tpl === 'jump') r.shortText = n + ' ft short of ' + m;
      else if (ev.tpl === 'dash' || ev.tpl === 'heat') r.shortText = clock(n) + ' over ' + m;
      else r.shortText = n + ' short of ' + m;
      return;
    }
    // A fail: the count so far still says what was missing; else where the run stood.
    if (ev.tpl === 'miss' || ev.tpl === 'wreck') {
      r.short = Math.max(1, t[m] - run.count);
      r.shortText = run.count + ' of ' + t[m] + ' for ' + m;
    } else if (ev.tpl === 'trap' || ev.tpl === 'jump' || ev.tpl === 'dash') {
      const d = Math.hypot(ev.tx - p.x, ev.tz - p.z);
      r.short = d;
      const far = formatDistance(Math.max(3, Math.round(d / 3) * 3));
      if (ev.tpl === 'trap') r.shortText = 'trap line ' + far + ' on';
      else if (ev.tpl === 'dash') r.shortText = far + ' to the drop';
      else if (run.why === 'Bad landing') { r.short = NaN; r.shortText = 'land flat for ' + valueText(ev.tpl, t[m]); }
      else r.shortText = 'ramp ' + far + ' on';
    } else if (ev.tpl === 'heat') {
      const stars = game.police && game.police.heat ? game.police.heat.level : 0;
      r.short = stars;
      r.shortText = stars > 0 ? (stars === 1 ? '1 star' : stars + ' stars') + ' still on you' : 'stay out of sight';
    }
  }
  // The result line, short enough for the narrowest top stack ("Silver! 84 mph", "Out of time:
  // no medal", "No medal: 55 mph"); what fell short of the next medal is in the prompt strip
  // while RETRY is on offer ("7 mph short of gold").
  function resultText(st) {
    if (st.medal) return cap(st.medal) + '! ' + valueText(st.ev.tpl, st.value);
    if (st.result === 'fail') return st.why + ': no medal';
    return 'No medal: ' + valueText(st.ev.tpl, st.value);
  }
  // The running line of a counting event names the medal its target is for ("Passes 1/2 bronze · 0:31").
  function countLine(st) {
    const ev = st.ev, t = ev.targets, n = st.count;
    const m = n < t.bronze ? 'bronze' : n < t.silver ? 'silver' : 'gold';
    return (ev.tpl === 'miss' ? 'Passes ' : 'Smashed ') + n + '/' + t[m] + ' ' + m + ' \u00b7 ' + clock(Math.max(0, Math.ceil(ev.limit - st.t)));
  }
  // A counted pass or smash: the event line pops, and on reaching a medal (or on the first pass
  // of the intro's run) one line says so: the player sees at once what counted.
  function counted(ev, before, now) {
    if (game.hud && game.hud.eventPop) game.hud.eventPop();
    const t = ev.targets;
    let reached = '';
    if (before < t.bronze && now >= t.bronze) reached = 'bronze';
    if (before < t.silver && now >= t.silver) reached = 'silver';
    if (before < t.gold && now >= t.gold) reached = 'gold';
    if (reached) {
      const nx = reached === 'bronze' ? 'silver' : reached === 'silver' ? 'gold' : '';
      toast(cap(reached) + '!' + (nx ? ' ' + (t[nx] - now) + ' more for ' + nx : ''), 2.5, 'objective');
    } else if (introRun(ev) && before === 0) {
      toast('1 pass! ' + (t.bronze - now) + ' more for bronze', 2.5, 'objective');
    }
  }
  let retryShown = false; // the prompt strip shows what fell short while RETRY is on offer

  // Put the player's car `back` m before the gate, facing it, standing
  // still. With `specId`, in a fresh car of that class (the daily twist).
  // Refused while the police are after the player (not for a retry of a
  // heat escape) or on foot without a class to give.
  function stage(ev, specId = null) {
    const p = game.player;
    if (!ev || run.on || storyHolds(game)) return false; // a mission holds the gates shut: going there would only strand it
    if (p.vehicle && p.vehicle.kind !== 'car' && !specId) return false;
    if (!p.vehicle && !specId) specId = 'sedan';
    if (game.carjack && game.carjack.busy) return false;
    const rx = -ev.dz, rz = ev.dx; // right of the gate direction
    let back = ev.back || 30;
    let x = ev.x - ev.dx * back + rx * (ev.side || 0), z = ev.z - ev.dz * back + rz * (ev.side || 0);
    // Traffic standing on the spot makes room.
    const vs = game.vehicles;
    for (let i = vs.length - 1; i >= 0; i--) {
      const o = vs[i];
      if (o === p.vehicle || o.kind !== 'car') continue;
      const dx = o.x - x, dz = o.z - z;
      const along = dx * ev.dx + dz * ev.dz;
      if (Math.abs(-dx * ev.dz + dz * ev.dx) < 3.2 && along > -8 && along < back + 6) {
        if (o.ai || o.parked) game.removeVehicle(o);
        else if (along < 7 && along > -7) { back = Math.max(8, back - 8); x += ev.dx * 8; z += ev.dz * 8; }
      }
    }
    let v = p.vehicle;
    if (specId && (!v || v.spec.id !== specId || v.wrecked) && Object.hasOwn(VEHICLE_SPECS, specId)) {
      const nv = createVehicle(specId, x, z, ev.heading, game.rng);
      // A premium model the player does not own is lent for the run only (core/carlock.js):
      // not kept in the garage, not tuned, and shut again once the run is over.
      nv.streetCar = true;
      if (streetLocked(nv, game.progress ? game.progress.wallet : null)) nv.loan = nv.eventCar = true;
      else nv.streetCar = false;
      game.addVehicle(nv);
      if (v) { v.driver = null; p.vehicle = null; if (bus) bus.emit('exit', v); }
      game.enterVehicle(nv);
      v = nv;
    }
    if (!v || v.wrecked) return false;
    if (game.coldOpen && game.coldOpen.running) game.coldOpen.yieldTo(); // the opening never holds the sandbox
    v.x = v.px = x;
    v.z = v.pz = z;
    v.heading = v.pheading = ev.heading;
    v.vx = v.vz = 0;
    v.speed = 0;
    v.yawRate = 0;
    if (v.air) v.air.on = false;
    v.airPitch = v.airRoll = 0;
    v.asleep = false;
    v.meshDirty = true;
    p.x = x;
    p.z = z;
    p.heading = ev.heading;
    px = x;
    pz = z;
    if (game.police && game.police.heat) resetHeat(game.police.heat, 2);
    p.wanted = 0;
    if (game.flow) game.flow.setEvent(false);
    if (game.snapCam) game.snapCam();
    retryT = 0;
    tracked = ev;
    chosen = ev;
    heldEv = null;
    trackLabel = '';
    if (bus) bus.emit('ui', 'event');
    return true;
  }
  function retry() {
    if (!last || run.on) return false;
    return stage(last);
  }

  // ---- events from the rest of the game ----
  if (bus) {
    bus.on('stunt', (e) => {
      if (!run.on || run.ev.tpl !== 'jump' || !e || e.spot !== run.ev.ramp) return;
      const v = game.player.vehicle;
      if (!v || !v.air || v.air.spot !== e.spot || v.air.on) return;
      jumpSeen = e.ok ? e.dist : -1;
    });
    bus.on('policeEscaped', () => { escaped = true; });
    bus.on('policePaid', () => { busted = true; }); // stars paid off are not an escape
    // Close shaves of parked cars: the flow counts them as passes, the intro's first run does not.
    bus.on('scored', (amount, reason) => { if (amount > 0 && reason === 'Close shave') shaves++; });
    bus.on('busted', () => { busted = true; });
    // RESPAWN clears the stars (game.js 'respawn'): that is not an escape either, the run ends with no medal.
    bus.on('respawn', () => { if (run.on && run.ev.tpl === 'heat') finish(run.abort('Respawned')); });
    bus.on('progressReset', () => { if (run.on) { run.abort('Reset'); markTarget(null); } last = null; lastResult = null; retryT = 0; tracked = null; only = null; introPlain = false; });
  }
  // RETRY: the offer cell above MORE, for a few seconds after an event.
  let action = null;
  if (game.touch && game.touch.registerAction) {
    action = game.touch.registerAction({
      id: 'eventretry', label: 'Retry the event', text: 'RETRY', group: 'primary', modes: ['car', 'foot'],
      icon: '<path d="M4 12a8 8 0 1 0 3-6.2"/><path d="M4 4v5h5"/>',
      press() { retry(); },
      visible: () => retryT > 0 && !!last && !run.on,
    });
  }

  // ---- gate meshes (browser only) ----
  let gates = null;
  function buildGates() {
    const n = list.length + 1; // the last instance is the target line of a running event
    const postGeo = new THREE.BoxGeometry(0.34, GATE_H, 0.34).translate(0, GATE_H / 2, 0);
    const beamGeo = new THREE.BoxGeometry(0.3, 0.55, 1).translate(0, GATE_H - 0.28, 0);
    const curtainGeo = new THREE.PlaneGeometry(1, GATE_H - 0.6).rotateY(Math.PI / 2).translate(0, (GATE_H - 0.6) / 2, 0);
    const solid = new THREE.MeshBasicMaterial({ fog: true });
    // The curtain is one flat sheet that writes no depth: one pass draws the same picture as
    // three.js's back-then-front pair, with one shader program instead of two.
    const veil = new THREE.MeshBasicMaterial({ transparent: true, opacity: CURTAIN_OPACITY, depthWrite: false, side: THREE.DoubleSide, fog: true, forceSinglePass: true });
    const posts = new THREE.InstancedMesh(postGeo, solid, n * 2);
    const beams = new THREE.InstancedMesh(beamGeo, solid, n);
    const veils = new THREE.InstancedMesh(curtainGeo, veil, n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), t = new THREE.Vector3(), c = new THREE.Color();
    const up = new THREE.Vector3(0, 1, 0);
    const ground = city && city.groundAt ? city.groundAt : null;
    const at = new Float32Array(n * 2).fill(Infinity), spots = new Float32Array(n * 4), size = new Float32Array(n);
    const place = (i, x, z, heading, w, color, show = true) => {
      at[i * 2] = show ? x : Infinity;
      at[i * 2 + 1] = show ? z : Infinity;
      spots[i * 4] = x;
      spots[i * 4 + 2] = z;
      size[i] = show ? w + 6 : 0;
      const y = ground ? ground(x, z) || 0 : 0;
      const k = show ? 1 : 0;
      const half = w + 0.5;
      q.setFromAxisAngle(up, -heading);
      const rx = -Math.sin(heading), rz = Math.cos(heading); // across the street
      c.set(color);
      for (let side = 0; side < 2; side++) {
        const d = side ? half : -half;
        t.set(x + rx * d, y, z + rz * d);
        s.set(k, k, k);
        m.compose(t, q, s);
        posts.setMatrixAt(i * 2 + side, m);
        posts.setColorAt(i * 2 + side, c);
      }
      t.set(x, y, z);
      s.set(k, k, k * half * 2);
      m.compose(t, q, s);
      beams.setMatrixAt(i, m);
      beams.setColorAt(i, c);
      veils.setMatrixAt(i, m);
      veils.setColorAt(i, c);
      posts.instanceMatrix.needsUpdate = beams.instanceMatrix.needsUpdate = veils.instanceMatrix.needsUpdate = true;
      posts.instanceColor.needsUpdate = beams.instanceColor.needsUpdate = veils.instanceColor.needsUpdate = true;
    };
    list.forEach((ev, i) => place(i, ev.x, ev.z, ev.heading, ev.w, TEMPLATE_INFO[ev.tpl].color));
    place(list.length, 0, 0, 0, 1, '#ffffff', false);
    for (const mesh of [posts, beams, veils]) {
      spotCull(mesh, spots);
      mesh.matrixAutoUpdate = false;
      mesh.name = 'event-gates';
      game.scene.add(mesh);
    }
    veils.renderOrder = 2;
    // Not drawn while no gate within `far` m is in the picture (three draws for nothing otherwise).
    const near = (c, far) => {
      for (let i = 0; i < n; i++) {
        const dx = at[i * 2] - c.x, dz = at[i * 2 + 1] - c.z;
        spots[i * 4 + 3] = dx * dx + dz * dz < far * far ? size[i] : 0;
      }
    };
    return { place, near, veil, n: list.length };
  }
  if (game.scene && typeof document !== 'undefined') gates = buildGates();
  // The white line of a running trap, the beacon gate of a drop.
  function markTarget(ev) {
    if (!gates) return;
    if (ev && ev.tpl === 'trap') gates.place(gates.n, ev.tx, ev.tz, Math.atan2(ev.tdz, ev.tdx), ev.tw || ev.w, '#ffffff');
    else if (ev && ev.tpl === 'dash') gates.place(gates.n, ev.tx, ev.tz, ev.heading, 5, '#8bd66f');
    else gates.place(gates.n, 0, 0, 0, 1, '#ffffff', false);
  }
  // Map icons (both maps).
  const marks = list.map((ev) => ({ x: ev.x, z: ev.z, type: TEMPLATE_INFO[ev.tpl].icon, color: TEMPLATE_INFO[ev.tpl].color, label: ev.name }));
  if (game.map && game.map.addMarker) for (const mk of marks) game.map.addMarker(mk);

  function targetDist(ev, p) {
    if (ev.tpl === 'trap' || ev.tpl === 'jump' || ev.tpl === 'dash') return Math.hypot(ev.tx - p.x, ev.tz - p.z);
    return 0;
  }

  const sys = {
    name: 'streetEvents',
    list,
    slug,
    run,
    begin,
    stage,
    retry,
    // Lead the player to a gate (GPS turn by turn through game.missions.objective).
    // `ev`: an event, or any { x, z, name } (the intro's garage). `label`:
    // the line the objective shows instead of the event's name (the intro's line).
    track(ev, label = '') {
      if ((ev || null) !== tracked) { nearGate = false; linedUp = false; heldEv = null; }
      if ((ev || null) !== tracked) trackT = 0;
      tracked = ev || null; trackLabel = label || '';
    },
    // The intro leads to one gate (or a garage) at a time: meanwhile a gate already played does
    // not start again when driven through (0.13.4 play test: the GPS line to the purple gate ran
    // back through the red gate just escaped, and the ramp beat became three police chases).
    // New gates still start (an intro left half done never shuts the map). null opens them all.
    holdOthers(ev) { only = ev || null; },
    get held() { return only; },
    // The tutorial's first run without staged slow cars (the quiet start).
    setIntroPlain(on) { introPlain = !!on; },
    // Stopped traffic in the lane ahead of the player makes room (the start
    // of the intro: the first gate must be reachable without a queue).
    // `from`: only traffic at least this far ahead (the far end of the view, where it is small).
    // `all`: moving traffic too (the intro's first run keeps its lane open; parked cars stay).
    // Only cars out of the player's sight go (owner 2026-12-10: cars
    // "glitching in and out of frame ... This shouldn't happen anywhere in
    // the game"; core/viewcheck.js). `inSight`: for a caller that must clear
    // whatever is seen (none now).
    clearAhead(dist = 90, from = 2, all = false, inSight = false) {
      const p = game.player, v = p.vehicle;
      if (!v) return 0;
      const fx = Math.cos(v.heading), fz = Math.sin(v.heading);
      let n = 0;
      const vs = game.vehicles;
      for (let i = vs.length - 1; i >= 0; i--) {
        const o = vs[i];
        if (o === v || o.kind !== 'car' || !o.ai || o.cop || o.police || o.encounter) continue; // police chasing in the lane and a street encounter's cars are never removed
        const dx = o.x - v.x, dz = o.z - v.z;
        const al = dx * fx + dz * fz;
        // anything within 35 m, and whatever stands still farther on;
        // a car staged for the first run only when it stands (a queue)
        const standing = Math.abs(o.speed || 0) < 2;
        if (al > from && al < dist && Math.abs(-dx * fz + dz * fx) < 3.4 && (o.staged ? standing : all || al < 35 || standing) && (inSight || !seenCar(o))) { game.removeVehicle(o); n++; }
      }
      return n;
    },
    get tracked() { return tracked; },
    // Give up the running event (it counts as a try; RETRY is offered).
    cancel(why = 'Given up') {
      if (!run.on) return false;
      run.abort(why);
      finish('fail');
      return true;
    },
    dismissRetry() { retryT = 0; },
    get active() { return run.on ? run : null; },
    get lastResult() { return lastResult; },
    get retryLeft() { return retryT; },
    get retryAction() { return action; },
    byId: (id) => list.find((e) => e.id === id) || null,
    // Where the objective arrow and the GPS point: the drop of a running
    // rush drop, else the gate the player is being led to.
    get objective() {
      if (run.on) {
        if (run.ev.tpl !== 'dash') return null;
        OBJ.x = run.ev.tx; OBJ.z = run.ev.tz; OBJ.label = 'Drop on ' + run.ev.to; OBJ.heading = NaN; OBJ.direct = false;
        return OBJ;
      }
      if (tracked) {
        // Not for the last few meters: the gate is in view, and the GPS would call the gate "arrived" before it is crossed.
        // A gate is approached from behind: the GPS leads to a point 18 m before it, in the lane.
        const p = game.player;
        const a = tracked.dx !== undefined ? Math.min(18, tracked.back || 18) : 0;
        const ax = a ? tracked.x - tracked.dx * a - tracked.dz * (tracked.side || 0) : tracked.x;
        const az = a ? tracked.z - tracked.dz * a + tracked.dx * (tracked.side || 0) : tracked.z;
        const d = Math.hypot(ax - p.x, az - p.z);
        // On the gate's own street, before it and facing its way, the gate is straight ahead: the GPS
        // lets go there too (0.14.1 approach grid: a car weaving round parked cars near the junction
        // behind the gate snapped to the cross street, the route flipped to a 2.8 km loop and back,
        // and the car circled 40 to 70 m short of the gate).
        if (a) {
          const ox = p.x - tracked.x, oz = p.z - tracked.z;
          const al = ox * tracked.dx + oz * tracked.dz, lat = Math.abs(-ox * tracked.dz + oz * tracked.dx);
          const v = p.vehicle;
          const c = Math.cos((v ? v.heading : p.heading || 0) - tracked.heading);
          if (!linedUp) linedUp = al > -LINE_UP_M && al < -2 && lat < tracked.w + 3 && c > 0.7;
          else linedUp = al > -LINE_UP_M - 20 && al < 0 && lat < tracked.w + 6 && c > 0.3;
        } else linedUp = false;
        if (d < TRACK_NEAR || linedUp) nearGate = true; else if (d > TRACK_NEAR + 14) nearGate = false;
        OBJ.label = trackLabel || cap(tracked.name);
        if (nearGate && a) {
          // the arrow (and its distance) on the gate itself: no route, so no "arrived" before it is crossed
          OBJ.x = tracked.x; OBJ.z = tracked.z; OBJ.heading = NaN; OBJ.direct = true;
          return OBJ;
        }
        if (nearGate) return null;
        OBJ.x = ax; OBJ.z = az; OBJ.direct = false;
        // The route arrives the gate's way, so it never leads through the gate backward to its approach point.
        OBJ.heading = a ? tracked.heading : NaN;
        return OBJ;
      }
      return null;
    },
    fixedUpdate(dt) {
      const p = game.player;
      const v = p.vehicle;
      if (retryT > 0) retryT -= dt;
      if (wrongT > 0) wrongT -= dt;
      // A gate chosen from the records, the daily or RETRY holds the other gates shut only while
      // it is near and fresh: past 5 simulated minutes or 1500 m it is let go (the intro's own lead stays).
      if (tracked) {
        trackT += dt;
        if (tracked.tpl && tracked !== only) {
          const tx = tracked.x - p.x, tz = tracked.z - p.z;
          if (trackT > TRACK_EXPIRE_S || tx * tx + tz * tz > TRACK_EXPIRE_M * TRACK_EXPIRE_M) { tracked = null; trackLabel = ''; nearGate = false; linedUp = false; heldEv = null; }
        }
      }
      if (heldEv) { heldT += dt; if (heldT >= HELD_AGAIN_S) heldEv = null; }
      if (game.police && game.police.heat) game.police.heat.ceiling = run.on && run.ev.tpl === 'heat' ? heatCeiling(run.ev.level) : (game.jobs && game.jobs.heatCeiling) || MAX_HEAT; // a getaway job (systems/jobs.js) holds its own stars
      const inCar = !!v && v.kind === 'car';
      if (run.on) {
        F.x = p.x; F.z = p.z; F.px = Number.isFinite(px) ? px : p.x; F.pz = Number.isFinite(pz) ? pz : p.z;
        F.speed = v ? Math.abs(v.speed || 0) : 0;
        F.inCar = inCar;
        F.wrecked = !!(v && v.wrecked);
        const f = game.flow;
        const pn = f ? f.passes : 0, sn = smashCount();
        F.passes = pn - passes0; passes0 = pn;
        if (shaves !== shaves0) {
          if (introRun(run.ev)) {
            // parked cars are not what the first run teaches: they pay flow, not the count
            F.passes = Math.max(0, F.passes - (shaves - shaves0));
            if (!parkedSaid && run.count < run.ev.targets.bronze) { parkedSaid = true; toast(PARKED_LINE, 3, 'objective'); }
          }
          shaves0 = shaves;
        }
        const count0 = run.count;
        F.smashes = sn - smash0; smash0 = sn;
        F.jump = jumpSeen; jumpSeen = 0;
        F.escaped = escaped; F.busted = busted;
        escaped = busted = false;
        F.stars = game.police ? game.police.heat.level : 0;
        const res = run.step(dt, F);
        if ((run.ev.tpl === 'miss' || run.ev.tpl === 'wreck') && run.count > count0) counted(run.ev, count0, run.count);
        if (res) finish(res);
        else if (run.ev.tpl === 'jump' && (clearT -= dt) <= 0) { clearT = JUMP_CLEAR_EVERY; clearRunUp(run.ev, JUMP_CLEAR_NEAR); }
        else if (run.ev.tpl === 'miss' && (clearT -= dt) <= 0) { clearT = MISS_STAGE_EVERY; stagePass(v); }
        else if (run.ev.tpl === 'dash' && (clearT -= dt) <= 0) { clearT = DASH_CLEAR_EVERY; sys.clearAhead(DASH_CLEAR_FAR, DASH_CLEAR_NEAR, false); }
      } else if (inCar && !v.wrecked && Number.isFinite(px) && !game.phoneCheckRunning && !(game.story && game.story.active) && !(game.encounters && game.encounters.active) && !(game.sidejobs && game.sidejobs.active)) { // a story mission, a street encounter or a side job (package 10) holds the gates shut
        // Through a gate, the right way, at more than a crawl: the event starts.
        const sp = Math.abs(v.speed || 0);
        if (sp >= GATE_MIN_SPEED) {
          for (let i = 0; i < list.length; i++) {
            const ev = list[i];
            const dx = p.x - ev.x, dz = p.z - ev.z;
            if (dx > 40 || dx < -40 || dz > 40 || dz < -40) continue;
            const a1 = dx * ev.dx + dz * ev.dz;
            const a0 = (px - ev.x) * ev.dx + (pz - ev.z) * ev.dz;
            const across = Math.abs(-dx * ev.dz + dz * ev.dx) <= ev.w + 1.2;
            if (a0 < 0 && a1 >= 0 && a1 - a0 < 6 && across) {
              if (only && ev !== only && ev !== chosen && Object.hasOwn(loop().events, ev.id)) {
                if (wrongT <= 0) { wrongT = 6; toast(HELD_LINE, 3, 'info'); }
                break;
              }
              // A gate the player chose is on the GPS (not the intro's own lead): another one on the
              // way stays shut, unless it is driven through a second time.
              if (tracked && tracked !== only && tracked.tpl && ev !== tracked && ev !== chosen && !(heldEv === ev && heldT < HELD_AGAIN_S)) {
                heldEv = ev; heldT = 0;
                toast(TRACK_HELD_LINE, 3, 'info');
                break;
              }
              begin(ev);
              break;
            }
            // Through it the wrong way: say so, once in a while.
            if (a0 > 0 && a1 <= 0 && a0 - a1 < 6 && across && wrongT <= 0) {
              wrongT = 6;
              toast(WRONG_WAY_LINE, 3, 'info');
            }
          }
        }
      }
      px = p.x;
      pz = p.z;
    },
    render() {
      if (gates && game.camera) gates.near(game.camera.position, drawnQuality(game) < 1 ? GATE_FAR_LOW : GATE_FAR);
      if (gates) gates.veil.opacity = CURTAIN_OPACITY + 0.08 * Math.sin((game.time || 0) * 3);
      const hud = game.hud;
      if (!hud || !hud.setEvent) return;
      if (!run.on) {
        // After a missed medal the strip says what fell short while RETRY is on offer.
        const showRetry = retryT > 0 && !!last && !!lastResult && !!lastResult.shortText;
        if (showRetry && !retryShown) { retryShown = true; shownLine = cap(lastResult.shortText); hud.setEvent(shownLine); }
        else if (!showRetry && (retryShown || shownLine !== null)) { retryShown = false; shownLine = null; hud.setEvent(null); }
        return;
      }
      retryShown = false;
      const d = targetDist(run.ev, game.player);
      const k = statusKey(run, d);
      if (k !== lineKey) {
        lineKey = k;
        shownLine = run.ev.tpl === 'miss' || run.ev.tpl === 'wreck' ? countLine(run) : statusLine(run, d);
        hud.setEvent(shownLine);
      }
    },
  };
  return sys;
}
