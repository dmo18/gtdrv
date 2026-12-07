// Street encounters (docs/DESIGN_PLAY.md 3.5 and 4, package 6): the pure
// rules. A seeded director (its own createRng stream) offers one encounter
// every 60 to 90 s of free roam, never during a mission, a gate run, a job,
// a race or above 2 stars; the game system (src/systems/encounters.js)
// places it 120 to 200 m ahead on the street the player is on, shows one
// colored marker and one line in the prompt strip, and feeds the facts of
// each step to stepEncounter here. An encounter lasts 20 to 60 s; one that
// is ignored goes without a word; a win pays turf, flow and one line of
// praise.
//
// The first four kinds:
//   runaway  an Anchors car leaves a shop front fast: ram it to a stop in 45 s
//   convoy   an Anchors van with one escort, slow: ram the van down (or wreck it)
//   hotcar   a parked special car: take it and reach Varga's Lift in 60 s
//   sprint   a Dune Rat on a bike pulls up beside you: first to the next named cross street
//
// Pure: no three.js, no DOM. Fixed steps; the clock only runs while the
// director is not held off. Nothing here allocates per step.
import { createRng } from './rng.js';

export const ENC_KINDS = ['runaway', 'convoy', 'hotcar', 'sprint'];
export const ENC_SEED = 60606; // the director's own stream (createRng)
export const GAP_MIN = 60; // s of free roam from one offer to the next, at least
export const GAP_MAX = 90; // ... and at most
export const AHEAD_MIN = 120; // m ahead on the player's street
export const AHEAD_MAX = 200;
export const RETRY_T = 2; // s before another try when nothing could be placed
export const MAX_STARS = 2; // above this the director holds off
export const IGNORE_T = 20; // s without going for it: the encounter leaves without a word
export const GONE_DIST = 260; // m from the player: gone
export const STILL_SPEED = 1.5; // m/s: a rammed runaway slower than this counts as stopped
export const STILL_T = 1.5; // s stopped, with the player close
export const STILL_NEAR = 18; // m: close enough to count as the one who stopped it
export const RAMS_STOP = 2; // rams before a stop counts (one ram only makes it pause)
export const RAMS_WIN = 5; // rams that end it anyway
export const RAM_MIN = 3; // m/s of impact that counts as a ram
export const VAN_RAMS = 3; // convoy: rams on the van that break it (won), or wreck it any other way
export const VAN_LEFT = 0.15; // share of its health the van keeps after VAN_RAMS rams (battered, smoking, not a wreck)
export const DELIVER_R = 14; // m from Varga's Lift that counts as there
export const HOTCAR_REACH = 650; // m: a hot car is only offered this near Varga's Lift (60 s)
export const SPRINT_SLOW = 5; // m/s: a sprint is only offered to a player this slow (at a light)
export const SPRINT_MAX = 420; // m: the finish line at most this far ahead
export const SPRINT_PACE = 13.5; // m/s the Dune Rat averages over the run (about 30 mph from a standing start)
export const ENC_TURF = 1; // turf for a win (core/story.js caps 'enc' at 10 a district)

/** Seconds each kind lasts at most (all within 20 to 60). */
export const LIMIT = { runaway: 45, convoy: 50, hotcar: 60, sprint: 40 };
/** Meters from the target that count as going for it (the sprint: rolling off the line). */
export const ENGAGE_DIST = { runaway: 70, convoy: 70, hotcar: 30, sprint: 0 };
/** Flow points for a win. */
export const PAY = { runaway: 400, convoy: 500, hotcar: 350, sprint: 300 };
/** The marker's color over the target: Anchors violet, hot orange, Dune Rat sand. */
export const ENC_COLOR = { runaway: 0xa45cf0, convoy: 0x7d4bd0, hotcar: 0xff7a2a, sprint: 0xf2c14e };
/** The prompt strip's line (the clock is added after it). */
export const ENC_LINE = {
  runaway: 'Runaway: ram it to a stop',
  convoy: 'Convoy: ram the violet van',
  hotcar: 'Hot car: take it',
  hotcarGo: 'Hot car: to Varga\'s Lift',
  sprint: 'Sprint to ',
};
/** One line of praise for a win (picked in turn). */
export const PRAISE = {
  runaway: ['Bag recovered. Nice stop.', 'Stopped cold. Nice ram.', 'Runaway caught. Clean work.'],
  convoy: ['Van down. The Anchors felt it.', 'Convoy broken. Nice.', 'That van is scrap now.'],
  hotcar: ['Varga loves it. Hot car in.', 'Delivered. Not a scratch.', 'Hot car dropped. Smooth.'],
  sprint: ['You smoked the Dune Rat.', 'First to the line. Respect.', 'Dune Rat eats your dust.'],
};

const clockText = (s) => {
  const t = Math.max(0, Math.ceil(s));
  const m = Math.floor(t / 60), r = t % 60;
  return m + ':' + (r < 10 ? '0' : '') + r;
};

// ---------------------------------------------------------------------
// Hold-off rules
// ---------------------------------------------------------------------

/**
 * Why the director holds off now, or '' when it may run. f: { mission,
 * gate, job, race (booleans: one is running), stars (wanted level), busy
 * (an intro, a shop, a carjack or a pause) }.
 */
export function holdOff(f) {
  if (!f) return 'busy';
  if (f.mission) return 'mission';
  if (f.gate) return 'gate';
  if (f.job) return 'job';
  if (f.race) return 'race';
  if ((f.stars | 0) > MAX_STARS) return 'stars';
  if (f.busy) return 'busy';
  return '';
}

// ---------------------------------------------------------------------
// The director
// ---------------------------------------------------------------------

/** A director on its own seeded stream. The first offer comes 60 to 90 s into free roam. */
export function createDirector(seed = ENC_SEED) {
  const rng = createRng(seed >>> 0);
  const d = {
    rng, seed: seed >>> 0,
    wait: 0, // s of free roam until the next offer
    offers: 0, // offers made
    roam: 0, // s of free roam counted
    held: '', // why it is held off now ('' when not)
    bag: new Int8Array(ENC_KINDS.length), // the kinds in a seeded order, used front to back
    bagLeft: 0,
    praise: new Int8Array(ENC_KINDS.length),
  };
  d.wait = rng.range(GAP_MIN, GAP_MAX);
  refill(d);
  return d;
}

function refill(d) {
  const n = ENC_KINDS.length;
  for (let i = 0; i < n; i++) d.bag[i] = i;
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(d.rng.next() * (i + 1));
    const t = d.bag[i]; d.bag[i] = d.bag[j]; d.bag[j] = t;
  }
  d.bagLeft = n;
}

/**
 * One fixed step of the director. f: the hold-off facts (holdOff); busy:
 * an encounter is running now. Returns true when an offer is due: the
 * system then tries the kinds in offerOrder and calls offered() or missed().
 */
export function stepDirector(d, dt, f, busy = false) {
  d.held = holdOff(f);
  if (d.held) return false;
  d.roam += dt;
  if (d.wait > 0) d.wait -= dt;
  return !busy && d.wait <= 0;
}

/** The kinds to try, in order (kind indexes into out; returns the count): the bag's unused kinds first, then the rest. */
export function offerOrder(d, out) {
  let n = 0;
  const N = ENC_KINDS.length;
  for (let i = N - d.bagLeft; i < N; i++) out[n++] = d.bag[i];
  for (let i = 0; i < N - d.bagLeft; i++) out[n++] = d.bag[i];
  return n;
}

/** How far ahead the next try is placed (m, 120 to 200, from the director's stream). */
export function aheadDist(d) {
  return d.rng.range(AHEAD_MIN, AHEAD_MAX);
}

/** An encounter of kind index k was placed: the next offer is 60 to 90 s on. */
export function offered(d, k) {
  const N = ENC_KINDS.length;
  for (let i = N - d.bagLeft; i < N; i++) {
    if (d.bag[i] !== k) continue;
    const s = N - d.bagLeft;
    d.bag[i] = d.bag[s]; d.bag[s] = k;
    d.bagLeft--;
    break;
  }
  if (d.bagLeft <= 0) refill(d);
  d.offers++;
  d.wait = d.rng.range(GAP_MIN, GAP_MAX);
}

/** Nothing could be placed: try again in 2 s. */
export function missed(d) {
  d.wait = RETRY_T;
}

/** The next line of praise for kind index k. */
export function praiseLine(d, k) {
  const list = PRAISE[ENC_KINDS[k]];
  const i = d.praise[k] % list.length;
  d.praise[k]++;
  return list[i];
}

// ---------------------------------------------------------------------
// One encounter
// ---------------------------------------------------------------------

/** An encounter's state (one, reused). */
export function createEncounter() {
  return { kind: '', k: -1, t: 0, limit: 0, phase: '', engaged: false, stillT: 0, result: '', cross: '' };
}

/** Starts an encounter of `kind` (the sprint: its finish street `cross`). */
export function startEncounter(e, kind, cross = '') {
  e.kind = kind;
  e.k = ENC_KINDS.indexOf(kind);
  e.t = 0;
  e.limit = LIMIT[kind] || 30;
  e.phase = kind === 'hotcar' ? 'take' : kind === 'sprint' ? 'grid' : 'run';
  e.engaged = false;
  e.stillT = 0;
  e.result = '';
  e.cross = cross;
  return e;
}

/** A facts object for stepEncounter (one, reused by the system). */
export function createFacts() {
  return {
    dist: 0, // m from the player to the target (the hot car: to the car until it is taken)
    lost: false, // the target is gone from the world
    targetSpeed: 0, wrecked: false, rams: 0, // runaway, convoy
    inTarget: false, destDist: Infinity, // hot car
    go: false, meDone: false, rivalDone: false, // sprint: the player rolled off; who crossed the line
  };
}

/**
 * One fixed step of an encounter. Returns '' while it runs, 'won', or
 * 'gone' (ignored, out of time, lost or got away: it leaves without a word).
 */
export function stepEncounter(e, dt, f) {
  if (e.result) return e.result;
  e.t += dt;
  const kind = e.kind;
  if (f.lost) return (e.result = 'gone');
  if (!e.engaged && (f.dist <= ENGAGE_DIST[kind] || (kind === 'hotcar' && f.inTarget) || (kind === 'sprint' && f.go))) e.engaged = true;
  if (kind === 'runaway') {
    if (f.wrecked || f.rams >= RAMS_WIN) return (e.result = 'won');
    if (f.rams >= RAMS_STOP && f.targetSpeed < STILL_SPEED && f.dist < STILL_NEAR) {
      e.stillT += dt;
      if (e.stillT >= STILL_T) return (e.result = 'won');
    } else e.stillT = 0;
  } else if (kind === 'convoy') {
    if (f.wrecked || f.rams >= VAN_RAMS) return (e.result = 'won');
  } else if (kind === 'hotcar') {
    if (e.phase === 'take' && f.inTarget) e.phase = 'deliver';
    if (e.phase === 'deliver' && f.inTarget && f.destDist <= DELIVER_R) return (e.result = 'won');
  } else if (kind === 'sprint') {
    if (e.phase === 'grid' && f.go) e.phase = 'race';
    if (e.phase === 'race') {
      if (f.meDone && !f.rivalDone) return (e.result = 'won');
      if (f.rivalDone) return (e.result = 'gone');
    }
  }
  if (!e.engaged && e.t >= IGNORE_T) return (e.result = 'gone');
  if (f.dist > GONE_DIST && !(kind === 'hotcar' && f.inTarget) && !(kind === 'sprint' && e.phase === 'race')) return (e.result = 'gone');
  if (e.t >= e.limit) return (e.result = 'gone');
  return '';
}

/** Whole seconds left (for the line: it changes once a second). */
export const secondsLeft = (e) => Math.max(0, Math.ceil(e.limit - e.t));

/** The prompt strip's line for an encounter, with its clock. */
export function encounterLine(e) {
  let t;
  if (e.kind === 'hotcar') t = e.phase === 'deliver' ? ENC_LINE.hotcarGo : ENC_LINE.hotcar;
  else if (e.kind === 'sprint') t = ENC_LINE.sprint + (e.cross || 'the corner');
  else t = ENC_LINE[e.kind] || '';
  return t + ' · ' + clockText(e.limit - e.t);
}

// ---------------------------------------------------------------------
// The sprint's finish: how far along a line a point is
// ---------------------------------------------------------------------

/**
 * Meters along `line` (core/jobs.js rivalLine: { x, z, s, n, total }) of
 * the point (x, z): the nearest segment's foot. Pure, no allocation.
 */
export function alongLine(line, x, z) {
  let best = Infinity, at = 0;
  for (let i = 1; i < line.n; i++) {
    const ax = line.x[i - 1], az = line.z[i - 1], bx = line.x[i], bz = line.z[i];
    const ux = bx - ax, uz = bz - az, l2 = ux * ux + uz * uz;
    if (!(l2 > 0)) continue;
    let k = ((x - ax) * ux + (z - az) * uz) / l2;
    const past = i === line.n - 1 ? Infinity : 1;
    if (k < 0) k = 0; else if (k > past) k = past;
    const px = ax + ux * k - x, pz = az + uz * k - z, d2 = px * px + pz * pz;
    if (d2 < best) { best = d2; at = line.s[i - 1] + k * Math.sqrt(l2); }
  }
  return at;
}
