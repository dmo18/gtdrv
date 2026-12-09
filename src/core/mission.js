// Mission runner (docs/DESIGN_PLAY.md, work package 2): a pure stage machine
// for story missions. A mission is a list of stages; a run walks through
// them, judging each step from a small plain-object world snapshot that the
// host (package 3) fills and passes in. Nothing here draws, spawns or reads
// the clock: time is counted in fixed steps. No three.js, no DOM: runs in
// node tests. The six old jobs (core/jobs.js) are untouched.
//
// Rules from the design (2.4, "common rules"):
// - A miss shows one short line (run.msg) and the run restarts at its last
//   checkpoint after RETRY_TIME (1 s of sim time, under the 2 s limit).
// - Mercy: after 2 misses at one checkpoint the target is 10 percent easier
//   (longer clock, wider ring, fewer to do, slower rival), after 4 misses 20
//   percent. Misses start again from zero at a new checkpoint.
// - After 3 misses at one checkpoint SKIP is offered (run.canSkip); a skipped
//   part caps the medal at bronze.
// - No fail from damage: the player cannot be downed unless run.hard.
// - Medal: bronze finished, silver one par target met (time or style), gold
//   both; a missing target counts as not met.
//
// Per-frame code never allocates: stepMission returns small integer codes
// and every field of a run is made once in createMissionRun.
import { createRng } from './rng.js';

export const STEP = 1 / 60;
export const KINDS = ['goto', 'deliver', 'chase', 'escape', 'destroy', 'photograph', 'race', 'timer', 'wait'];
export const MAX_TEXT = 30; // an objective line, in characters
export const RETRY_TIME = 1; // s from a miss to the checkpoint again (design: under 2 s)
export const MERCY_AT = [2, 4]; // misses at one checkpoint that make the target easier
export const MERCY_STEP = 0.1; // each time
export const SKIP_AT = 3; // misses at one checkpoint that offer SKIP
export const OUT_OF_CRAFT_TIME = 20; // s out of the needed craft: a miss
export const LOSE_TIME = 8; // s over `lose` m from a chase target: a miss
export const NEAR_TIME = 4; // s inside `near` m of a tail target: a miss
export const STOP_SPEED = 1.2; // m/s: slower than this is "stopped" for a stage with `stop`

// What stepMission returns (a small number each time, never an object).
export const EV_NONE = 0, EV_STAGE = 1, EV_DONE = 2, EV_MISS = 3, EV_RETRY = 4, EV_NUDGE = 5;
export const EV_NAMES = ['none', 'stage', 'done', 'miss', 'retry', 'nudge'];

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const DASH = /[\u2013\u2014]/;

/**
 * A well formed mission? Returns '' or what is wrong (for data tests).
 * def: { id, stages: [{ kind, text, checkpoint?, limit?, failText?, ... }],
 * par?: { time, style } }. Stage params by kind:
 *   goto { x, z, r, stop?, mode? }, deliver { x, z, r, stop?, maxDamage?, mode? },
 *   chase { mode: 'catch'|'wreck'|'beside', dist, hold?, lose?, near? },
 *   escape { hold? (heat 0 for s) | dist (m from the pursuers) }, destroy { need },
 *   photograph { need }, race { countdown? }, timer { hold, reset? },
 *   wait { wait, jitter?, beat? }.
 * Every stage may add craft: true (out of the craft 20 s is a miss) and
 * nudge: seconds of no progress between EV_NUDGE (the host repeats the line).
 */
export function checkMission(def) {
  if (!def || !def.id) return 'no id';
  if (!Array.isArray(def.stages) || !def.stages.length) return 'no stages';
  for (let i = 0; i < def.stages.length; i++) {
    const s = def.stages[i];
    if (!s || KINDS.indexOf(s.kind) < 0) return 'stage ' + i + ': unknown kind';
    if (typeof s.text !== 'string' || !s.text) return 'stage ' + i + ': no text';
    if (s.text.length > MAX_TEXT) return 'stage ' + i + ': text over ' + MAX_TEXT;
    if (DASH.test(s.text)) return 'stage ' + i + ': dash in text';
    if (s.failText !== undefined && (typeof s.failText !== 'string' || s.failText.length > MAX_TEXT || DASH.test(s.failText))) return 'stage ' + i + ': bad failText';
    if (s.limit !== undefined && !(s.limit > 0)) return 'stage ' + i + ': bad limit';
    const k = s.kind;
    if ((k === 'goto' || k === 'deliver') && !(isNum(s.x) && isNum(s.z) && s.r > 0)) return 'stage ' + i + ': no place';
    if (k === 'chase') {
      if (['catch', 'wreck', 'beside'].indexOf(s.mode) < 0) return 'stage ' + i + ': bad chase mode';
      if (s.mode !== 'wreck' && !(s.dist > 0)) return 'stage ' + i + ': no dist';
    }
    if (k === 'escape' && !(s.dist > 0) && s.hold !== undefined && !(s.hold > 0)) return 'stage ' + i + ': bad hold';
    if ((k === 'destroy' || k === 'photograph') && !(s.need >= 1)) return 'stage ' + i + ': no need';
    if (k === 'timer' && !(s.hold > 0)) return 'stage ' + i + ': no hold';
    if (k === 'wait' && !(s.wait >= 0) && !s.beat) return 'stage ' + i + ': no wait';
  }
  if (def.par && def.par.time !== undefined && !(def.par.time > 0)) return 'bad par time';
  return '';
}

/**
 * A run of `def`. opts: { seed (for createRng), hard (a downed player is a
 * miss) }. Every field a step touches is made here.
 */
export function createMissionRun(def, opts = {}) {
  const run = {
    def, hard: !!opts.hard, rng: createRng(opts.seed === undefined ? 1 : opts.seed),
    phase: 'run', // 'run' | 'retry' | 'done'
    stage: 0, cp: 0, // current stage; the checkpoint stage a retry returns to
    misses: 0, totalMisses: 0, // at the current checkpoint; in all
    tier: 0, ease: 1, // mercy: 0, 1, 2; ease 1, 0.9, 0.8 (scale a rival's pace by it)
    canSkip: false, skipped: false,
    ss: 0, cpSteps: 0, bankedSteps: 0, elapsed: 0, // steps in this stage; since the checkpoint; before it; seconds counted
    retryT: 0, held: 0, lost: 0, near: 0, out: 0,
    msg: '', style: 0, medal: '', time: 0,
    // the stage's numbers with mercy applied
    eff: { limit: 0, r: 0, dist: 0, lose: 0, need: 0, hold: 0, rival: 1, wait: 0, countdown: 0 },
  };
  enterStage(run, 0, false);
  return run;
}

// Sets the stage's eased numbers (mercy) and zeroes its counters. `again`:
// a retry of the checkpoint stage (misses and mercy stay).
function enterStage(run, index, again) {
  const s = run.def.stages[index];
  run.stage = index;
  if (!again && (index === 0 || s.checkpoint)) {
    run.misses = 0; run.tier = 0; run.ease = 1; run.canSkip = false;
    run.bankedSteps += run.cpSteps;
    run.cpSteps = 0;
    run.cp = index;
  }
  const m = 1 + MERCY_STEP * run.tier, e = run.ease, x = run.eff;
  x.limit = s.limit > 0 ? s.limit * m : 0;
  x.r = (s.r || 0) * m;
  x.dist = (s.dist || 0) * m;
  x.lose = (s.lose || 0) * m;
  x.need = s.need >= 1 ? Math.max(1, Math.ceil(s.need * e - 1e-9)) : 0;
  x.hold = (s.hold >= 0 ? s.hold : s.kind === 'escape' ? 3 : 1) * e;
  x.rival = e;
  x.wait = s.kind === 'wait' ? (s.wait || 0) + (s.jitter > 0 ? run.rng.next() * s.jitter : 0) : 0;
  x.countdown = s.countdown > 0 ? s.countdown : 0;
  run.ss = 0; run.held = 0; run.lost = 0; run.near = 0; run.out = 0;
  run.elapsed = (run.bankedSteps + run.cpSteps) * STEP;
}

function restart(run) {
  run.cpSteps = 0;
  run.phase = 'run';
  run.msg = '';
  enterStage(run, run.cp, true);
}

function miss(run, why) {
  const s = run.def.stages[run.stage];
  run.msg = s.failText || why;
  run.misses++;
  run.totalMisses++;
  run.tier = run.misses >= MERCY_AT[1] ? 2 : run.misses >= MERCY_AT[0] ? 1 : 0;
  run.ease = 1 - MERCY_STEP * run.tier;
  run.canSkip = run.misses >= SKIP_AT;
  run.phase = 'retry';
  run.retryT = RETRY_TIME;
  return EV_MISS;
}

function finish(run) {
  const par = run.def.par;
  run.phase = 'done';
  run.elapsed = (run.bankedSteps + run.cpSteps) * STEP;
  run.time = Math.round(run.elapsed * 100) / 100;
  let met = 0;
  if (par && par.time > 0 && run.time <= par.time) met++;
  if (par && par.style > 0 && run.style >= par.style) met++;
  run.medal = run.skipped ? 'bronze' : met >= 2 ? 'gold' : met === 1 ? 'silver' : 'bronze';
  return EV_DONE;
}

function advance(run) {
  if (run.stage + 1 >= run.def.stages.length) return finish(run);
  enterStage(run, run.stage + 1, false);
  return EV_STAGE;
}

const near2 = (w, x, z, r) => { const dx = w.x - x, dz = w.z - z; return dx * dx + dz * dz <= r * r; };

/**
 * One fixed step (dt is normally STEP). w is the world snapshot, a plain
 * object the host reuses. Fields (all optional, read as false or 0 when
 * missing):
 *   x, z, speed, mode ('foot'|'car'|'boat'|'air'), inCraft (in the craft the
 *   stage needs), down, busted, heat, style (running style score),
 *   cargo (deliver: the cargo is still with the player), damage (0..1),
 *   tx, tz (chase target), tAlive (live targets), tGone (target lost for good),
 *   wrecked, shots (counts since the stage began), pursuerDist,
 *   finished (race: player crossed the line), rivalDone (the rival did first),
 *   holdOk (timer: the condition holds now), beat (wait: the flow source fired).
 * Returns EV_NONE, EV_STAGE, EV_DONE, EV_MISS, EV_RETRY (the run is back at
 * its checkpoint: the host puts the player and the spawns there) or EV_NUDGE.
 * Counters the host keeps (shots, wrecked) start again on EV_RETRY and EV_STAGE.
 */
export function stepMission(run, dt, w) {
  const ph = run.phase;
  if (ph === 'done') return EV_NONE;
  if (ph === 'retry') {
    run.retryT -= dt;
    if (run.retryT > 1e-9) return EV_NONE;
    restart(run);
    return EV_RETRY;
  }
  const s = run.def.stages[run.stage], x = run.eff, k = s.kind;
  run.cpSteps++;
  run.ss++;
  run.elapsed = (run.bankedSteps + run.cpSteps) * STEP;
  if (w.style > run.style) run.style = w.style;
  const t = run.ss * dt;
  if (w.down && run.hard) return miss(run, 'Knocked out');
  if (w.busted) return miss(run, 'Busted');
  if (k === 'race' && t < x.countdown) return EV_NONE; // on the grid nothing counts yet
  if (s.craft && !w.inCraft) {
    run.out += dt;
    if (run.out + 1e-9 >= OUT_OF_CRAFT_TIME) return miss(run, 'You left the craft');
  } else run.out = 0;
  let pass = false;
  if (k === 'goto') {
    pass = near2(w, s.x, s.z, x.r) && (!s.stop || Math.abs(w.speed) < STOP_SPEED) && (!s.mode || w.mode === s.mode);
  } else if (k === 'deliver') {
    if (!w.cargo) return miss(run, 'Cargo lost');
    if (s.maxDamage >= 0 && w.damage > s.maxDamage) return miss(run, 'Too damaged');
    pass = near2(w, s.x, s.z, x.r) && (!s.stop || Math.abs(w.speed) < STOP_SPEED) && (!s.mode || w.mode === s.mode);
  } else if (k === 'chase') {
    if (w.tGone) return miss(run, 'Target lost');
    if (s.mode === 'wreck') pass = !(w.tAlive > 0);
    else {
      const dx = w.x - w.tx, dz = w.z - w.tz, d = Math.sqrt(dx * dx + dz * dz);
      if (x.lose > 0) {
        run.lost = d > x.lose ? run.lost + dt : 0;
        if (run.lost + 1e-9 >= LOSE_TIME) return miss(run, 'Target got away');
      }
      if (s.near > 0) {
        run.near = d < s.near ? run.near + dt : 0;
        if (run.near + 1e-9 >= NEAR_TIME) return miss(run, 'Too close');
      }
      const inBand = d <= x.dist && !(s.near > 0 && d < s.near);
      if (s.mode === 'catch') run.held = inBand ? run.held + dt : 0; // an unbroken hold
      else if (inBand) run.held += dt; // beside: a total
      pass = run.held + 1e-9 >= x.hold;
    }
  } else if (k === 'escape') {
    if (s.dist > 0) pass = w.pursuerDist >= x.dist;
    else {
      run.held = w.heat > 0 ? 0 : run.held + dt;
      pass = run.held + 1e-9 >= x.hold;
    }
  } else if (k === 'destroy') pass = w.wrecked >= x.need;
  else if (k === 'photograph') pass = w.shots >= x.need;
  else if (k === 'race') {
    if (w.finished) pass = true;
    else if (w.rivalDone) return miss(run, 'Rival won');
  } else if (k === 'timer') {
    if (w.holdOk) run.held += dt;
    else if (s.reset) run.held = 0;
    pass = run.held + 1e-9 >= x.hold;
  } else if (k === 'wait') pass = t + 1e-9 >= x.wait || (!!s.beat && !!w.beat);
  if (pass) return advance(run);
  if (x.limit > 0 && t + 1e-9 >= x.limit && k !== 'wait') return miss(run, 'Out of time');
  if (s.nudge > 0 && run.ss % Math.round(s.nudge / dt) === 0) return EV_NUDGE;
  return EV_NONE;
}

/** Retry now instead of after RETRY_TIME (the host may, when the player acts). True when it did. */
export function retryNow(run) {
  if (run.phase !== 'retry') return false;
  restart(run);
  return true;
}

/**
 * SKIP (offered while run.canSkip): jumps to the next checkpoint stage, or
 * ends the mission when there is none. The medal is capped at bronze.
 * Returns EV_STAGE, EV_DONE, or EV_NONE when it is not offered.
 * `to` (optional): the stage to go to instead (a later one; the host's
 * always-on SKIP of the cold open goes straight to its last leg), or the
 * stage count or more to end the mission now.
 */
export function skipMission(run, to = -1) {
  if (!run.canSkip || run.phase === 'done') return EV_NONE;
  run.skipped = true;
  run.phase = 'run';
  run.msg = '';
  const st = run.def.stages;
  let i = run.stage + 1;
  if (to >= st.length) i = st.length;
  else if (to > run.stage) i = to;
  else while (i < st.length && !st[i].checkpoint) i++;
  if (i >= st.length) return finish(run);
  enterStage(run, i, false);
  return EV_STAGE;
}

/** The one line that says what to do now: the stage's text, or the miss line during a retry. */
export function objectiveText(run) {
  if (run.phase === 'done') return 'Done';
  if (run.phase === 'retry') return run.msg;
  return run.def.stages[run.stage].text;
}
