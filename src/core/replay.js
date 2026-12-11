// Replay clips (owner, feel interview: "photo mode and replay clips"). A
// rolling record of the last 20 s of the player's craft (or the walker) and
// the nearest traffic, and the cinematic camera that plays it back.
//
// Pure logic: no three.js, no DOM, no wall clock. Every array is made once
// when the buffer is made (typed arrays for the numbers, one plain array for
// the craft references); recording and playback allocate nothing.
//
// What a frame holds: up to `maxEnt` entities, the player's own first (slot
// 0), each as a reference to the live object and seven numbers (x, y, z,
// heading, pitch, roll, flags; FLAG_DOWN marks a walker knocked down). Playback never writes into those objects: the
// replay system only moves their meshes, and only for objects that still
// exist (`alive`).
import { angleDiff } from './rng.js';

export const REPLAY_S = 20; // s kept
export const REPLAY_HZ = 30; // frames a second (every second step of 60)
export const REPLAY_MAX = 24; // entities a frame: the player's own, then the nearest traffic
export const REPLAY_RADIUS = 120; // m: traffic farther than this is not kept
export const FIELDS = 7; // x, y, z, heading, pitch, roll, flags
export const FLAG_DOWN = 1; // the walker is knocked down (its pitch and roll are the drawn body's tilt)
export const MIN_CLIP_S = 1; // a shorter record is no clip yet
export const SPEEDS = [1, 0.25]; // normal and slow motion
// The three shots of the cinematic path, in order, each a third of the clip.
export const SHOTS = ['low chase', 'side pan', 'top orbit'];

/**
 * The ring buffer. opts: { seconds, hz, stepHz, maxEnt }. Frames are
 * counted from the oldest kept (0) to the newest (filled - 1).
 */
export function createReplayBuffer(opts = {}) {
  const seconds = opts.seconds > 0 ? opts.seconds : REPLAY_S;
  const hz = opts.hz > 0 ? opts.hz : REPLAY_HZ;
  const stepHz = opts.stepHz > 0 ? opts.stepHz : 60;
  const maxEnt = opts.maxEnt > 0 ? Math.min(255, opts.maxEnt | 0) : REPLAY_MAX;
  const frames = Math.max(2, Math.round(seconds * hz));
  const every = Math.max(1, Math.round(stepHz / hz));
  const pose = new Float32Array(frames * maxEnt * FIELDS);
  const count = new Uint8Array(frames);
  const times = new Float64Array(frames);
  const refs = new Array(frames * maxEnt).fill(null);
  let head = 0; // the slot the next frame goes into
  let filled = 0;
  let tick = 0;
  let open = -1, n = 0;
  const slot = (k) => (head - filled + k + frames * 2) % frames;
  const buf = {
    frames, every, maxEnt, hz,
    get filled() { return filled; },
    /** Seconds from the oldest kept frame to the newest. */
    get duration() { return filled > 1 ? (filled - 1) / hz : 0; },
    /** Bytes the buffer holds (8 per reference). */
    bytes() { return pose.byteLength + count.byteLength + times.byteLength + refs.length * 8; },
    /** Called once a fixed step: true on the steps that record a frame. */
    due() {
      const d = tick % every === 0;
      tick = (tick + 1) % 1e9;
      return d;
    },
    begin(time) {
      open = head;
      n = 0;
      times[open] = time;
    },
    /** Adds one entity to the open frame. False when full or no frame is open. */
    push(ref, x, y, z, h, p, r, f = 0) {
      if (open < 0 || n >= maxEnt) return false;
      const i = open * maxEnt + n;
      const o = i * FIELDS;
      pose[o] = x; pose[o + 1] = y; pose[o + 2] = z; pose[o + 3] = h; pose[o + 4] = p; pose[o + 5] = r; pose[o + 6] = f;
      refs[i] = ref;
      n++;
      return true;
    },
    commit() {
      if (open < 0) return;
      // The slot being reused drops its old references.
      for (let j = n; j < maxEnt; j++) refs[open * maxEnt + j] = null;
      count[open] = n;
      head = (head + 1) % frames;
      if (filled < frames) filled++;
      open = -1;
    },
    clear() {
      head = 0; filled = 0; tick = 0; open = -1; n = 0;
      refs.fill(null);
    },
    /** Entities in frame k (0 = oldest). */
    countAt(k) { return k >= 0 && k < filled ? count[slot(k)] : 0; },
    refAt(k, j) { return k >= 0 && k < filled && j < count[slot(k)] ? refs[slot(k) * maxEnt + j] : null; },
    timeAt(k) { return k >= 0 && k < filled ? times[slot(k)] : 0; },
    /** Field f (0..6) of entity j in frame k. */
    valueAt(k, j, f) { return pose[(slot(k) * maxEnt + j) * FIELDS + f]; },
    /** Index of `ref` in frame k, or -1. */
    find(k, ref) {
      if (k < 0 || k >= filled || !ref) return -1;
      const s = slot(k), c = count[s], base = s * maxEnt;
      for (let j = 0; j < c; j++) if (refs[base + j] === ref) return j;
      return -1;
    },
    /**
     * Entity j of the frame under clip time t (s from the oldest frame),
     * eased toward the next frame when it holds the same object. Writes
     * out.ref and out.x .. out.roll; returns out, or null past the end.
     */
    entityAt(t, j, out) {
      if (filled < 1) return null;
      const f = Math.max(0, Math.min(filled - 1, t * hz));
      const k0 = Math.floor(f);
      const c = buf.countAt(k0);
      if (j >= c) return null;
      const s0 = slot(k0), o0 = (s0 * maxEnt + j) * FIELDS;
      const ref = refs[s0 * maxEnt + j];
      out.ref = ref;
      let a = f - k0;
      let o1 = o0;
      if (a > 0 && k0 + 1 < filled) {
        const j1 = buf.find(k0 + 1, ref);
        if (j1 >= 0) o1 = (slot(k0 + 1) * maxEnt + j1) * FIELDS;
        else a = 0;
      } else a = 0;
      out.x = pose[o0] + (pose[o1] - pose[o0]) * a;
      out.y = pose[o0 + 1] + (pose[o1 + 1] - pose[o0 + 1]) * a;
      out.z = pose[o0 + 2] + (pose[o1 + 2] - pose[o0 + 2]) * a;
      out.heading = pose[o0 + 3] + angleDiff(pose[o1 + 3], pose[o0 + 3]) * a;
      out.pitch = pose[o0 + 4] + (pose[o1 + 4] - pose[o0 + 4]) * a;
      out.roll = pose[o0 + 5] + (pose[o1 + 5] - pose[o0 + 5]) * a;
      out.flags = pose[o0 + 6];
      return out;
    },
  };
  return buf;
}

/** A pose record for entityAt (made once by the caller). */
export const makePose = () => ({ ref: null, x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0, flags: 0 });

/**
 * The k nearest of `list` (objects with x, z) within `radius` of (px, pz),
 * nearest first, skipping `skip` and anything `accept` turns down. Writes
 * outRefs[0..n) and outD2 (squared distances); returns n. No allocation.
 */
export function pickNearest(list, px, pz, radius, k, skip, outRefs, outD2, accept = null) {
  let n = 0;
  const r2 = radius * radius;
  for (let i = 0; i < list.length; i++) {
    const v = list[i];
    if (!v || v === skip || (accept && !accept(v))) continue;
    const dx = v.x - px, dz = v.z - pz;
    const d2 = dx * dx + dz * dz;
    if (!(d2 <= r2)) continue;
    if (n === k && d2 >= outD2[n - 1]) continue;
    let p = n < k ? n++ : n - 1;
    while (p > 0 && outD2[p - 1] > d2) {
      outD2[p] = outD2[p - 1];
      outRefs[p] = outRefs[p - 1];
      p--;
    }
    outD2[p] = d2;
    outRefs[p] = v;
  }
  for (let i = n; i < outRefs.length; i++) outRefs[i] = null;
  return n;
}

// Ground pitch and roll for a car (the pose its mesh is drawn with), the
// craft's own for the rest; a walker stands level.
const pitchOf = (e) => (e.kind === 'car' ? (Number.isFinite(e.gPitch) ? e.gPitch : 0) : Number.isFinite(e.pitch) ? e.pitch : 0);
const rollOf = (e) => (e.kind === 'car' ? (Number.isFinite(e.gRoll) ? e.gRoll : 0) : Number.isFinite(e.roll) ? e.roll : 0);
const yOf = (e) => (e.kind ? (Number.isFinite(e.y) ? e.y : 0) : e.up && Number.isFinite(e.y) ? e.y : 0);

/**
 * The recorder: once a fixed step, `step(time, own, list, ownPose)` records
 * a frame on the due steps: `own` (the player's craft or walker) first, then
 * the nearest of `list` (the vehicles). `ownPose` ({ x, y, z, heading,
 * pitch, roll, flags }, optional) is what is kept for `own` instead of its
 * own fields: the walker's drawn body while it is knocked down. Returns
 * true when a frame went in.
 */
export function createRecorder(buffer = createReplayBuffer(), opts = {}) {
  const radius = opts.radius > 0 ? opts.radius : REPLAY_RADIUS;
  const k = buffer.maxEnt - 1;
  const near = new Array(k).fill(null);
  const d2 = new Float64Array(k);
  const usable = (v) => !v.removed && Number.isFinite(v.x) && Number.isFinite(v.z);
  function add(e) {
    buffer.push(e, e.x, yOf(e), e.z, Number.isFinite(e.heading) ? e.heading : 0, pitchOf(e), rollOf(e));
  }
  return {
    buffer,
    step(time, own, list, ownPose = null) {
      if (!buffer.due()) return false;
      buffer.begin(time);
      let cx = 0, cz = 0;
      if (own && Number.isFinite(own.x) && Number.isFinite(own.z)) {
        if (ownPose) buffer.push(own, ownPose.x, ownPose.y, ownPose.z, ownPose.heading, ownPose.pitch, ownPose.roll, ownPose.flags || 0);
        else add(own);
        cx = own.x;
        cz = own.z;
      }
      const n = own ? pickNearest(list || [], cx, cz, radius, k, own, near, d2, usable) : 0;
      for (let i = 0; i < n; i++) add(near[i]);
      buffer.commit();
      return true;
    },
  };
}

/**
 * The playback clock: runs in the fixed steps (never the wall clock), loops
 * the clip, pauses and plays at normal or slow motion. `clip` is anything
 * with a `duration` (the buffer, or the system's window on it).
 *
 * The shots: by default each a third of the clip; `setPlan(b1, b2)` sets
 * where the side pan starts and ends (s into the clip), so the pan can sit
 * on the clip's action (a knock-down, a crash) instead of its middle.
 */
export function createReplayPlayer(clip) {
  let b1 = -1, b2 = -1; // the plan (s); -1: thirds
  const st = {
    active: false,
    paused: false,
    speed: 1,
    t: 0,
    loops: 0,
    /** Starts at the oldest frame. False when the record is under MIN_CLIP_S. */
    start() {
      if (!(clip.duration >= MIN_CLIP_S)) return false;
      st.active = true;
      st.paused = false;
      st.speed = 1;
      st.t = 0;
      st.loops = 0;
      return true;
    },
    stop() { st.active = false; st.paused = false; },
    togglePause() { if (st.active) st.paused = !st.paused; return st.paused; },
    /** Normal and slow motion in turn; returns the speed now. */
    toggleSlow() { st.speed = st.speed === 1 ? SPEEDS[1] : 1; return st.speed; },
    step(dt) {
      if (!st.active || st.paused || !(dt > 0)) return;
      const d = clip.duration;
      st.t += dt * st.speed;
      if (st.t >= d) {
        st.t = d > 0 ? st.t % d : 0;
        st.loops++;
      }
    },
    /** Where the side pan starts and ends (s); negative values go back to thirds. */
    setPlan(a, b) {
      if (a >= 0 && b > a) { b1 = a; b2 = b; } else { b1 = -1; b2 = -1; }
    },
    get plan() { return b1 >= 0 ? { b1, b2 } : null; },
    /** 0..1 through the clip. */
    get k() { return clip.duration > 0 ? Math.min(1, st.t / clip.duration) : 0; },
    /** Which of SHOTS shows now (0, 1, 2). */
    get shot() { return b1 >= 0 ? (st.t < b1 ? 0 : st.t < b2 ? 1 : 2) : shotIndex(st.k); },
    /** 0..1 through the shot showing now. */
    get local() {
      const d = clip.duration;
      if (b1 < 0) return d > 0 ? Math.max(0, Math.min(1, st.k * SHOTS.length - shotIndex(st.k))) : 0;
      const a = st.t < b1 ? 0 : st.t < b2 ? b1 : b2;
      const b = st.t < b1 ? b1 : st.t < b2 ? b2 : d;
      return b > a ? Math.max(0, Math.min(1, (st.t - a) / (b - a))) : 0;
    },
  };
  return st;
}

export const shotIndex = (k) => Math.min(SHOTS.length - 1, Math.max(0, Math.floor(k * SHOTS.length)));
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// ---------------------------------------------------------------------
// The action: where in the clip the thing worth sharing happens.
// A walker's knock-down (the first frame flagged FLAG_DOWN after one that
// was not, the last such in the clip), else the hardest stop of the
// player's craft (a crash: at least CRASH_DROP m/s lost in 0.2 s). The
// striker is the nearest other craft moving at STRIKER_SPEED or more in
// the action's frame, within STRIKER_R.
export const CRASH_DROP = 6; // m/s
export const STRIKER_SPEED = 2; // m/s
export const STRIKER_R = 14; // m
// The clip window round an action: this much before and after it.
export const LEAD_S = 6, AFTER_S = 3.5;
// The side pan round the action: starts this long before it, ends after.
export const PAN_BEFORE = 2.4, PAN_AFTER = 1.6;

const own0 = (buf, k, f) => buf.valueAt(k, 0, f);
function ownSpeed(buf, k) {
  if (k < 1 || buf.refAt(k, 0) !== buf.refAt(k - 1, 0)) return 0;
  const dx = own0(buf, k, 0) - own0(buf, k - 1, 0), dz = own0(buf, k, 2) - own0(buf, k - 1, 2);
  return Math.sqrt(dx * dx + dz * dz) * buf.hz;
}
function entSpeed(buf, k, j) {
  if (k < 1) return 0;
  const j0 = buf.find(k - 1, buf.refAt(k, j));
  if (j0 < 0) return 0;
  const dx = buf.valueAt(k, j, 0) - buf.valueAt(k - 1, j0, 0), dz = buf.valueAt(k, j, 2) - buf.valueAt(k - 1, j0, 2);
  return Math.sqrt(dx * dx + dz * dz) * buf.hz;
}

/**
 * Finds the clip's action. Writes out.t (s from the oldest frame, -1 when
 * none), out.kind ('down', 'crash' or ''), out.ref (the striker or null)
 * and out.heading (the striker's heading, else the player's, at the action).
 */
export function findAction(buf, out) {
  out.t = -1; out.kind = ''; out.ref = null; out.heading = 0;
  const n = buf.filled;
  if (n < 2) return out;
  let at = -1;
  for (let k = n - 1; k >= 1; k--) {
    if (buf.countAt(k) < 1 || buf.countAt(k - 1) < 1) continue;
    if ((own0(buf, k, 6) & FLAG_DOWN) && !(own0(buf, k - 1, 6) & FLAG_DOWN) && buf.refAt(k, 0) === buf.refAt(k - 1, 0)) { at = k; out.kind = 'down'; break; }
  }
  if (at < 0) {
    const span = Math.max(1, Math.round(buf.hz * 0.2));
    let best = CRASH_DROP;
    for (let k = span + 1; k < n; k++) {
      const drop = ownSpeed(buf, k - span) - ownSpeed(buf, k);
      if (drop >= best) { best = drop; at = k - span; out.kind = 'crash'; }
    }
  }
  if (at < 0) return out;
  out.t = at / buf.hz;
  out.heading = own0(buf, at, 3);
  // The striker: look a few frames back too (it may have stopped dead on the hit).
  const x = own0(buf, at, 0), z = own0(buf, at, 2);
  let bestD = STRIKER_R * STRIKER_R;
  for (let k = at; k >= Math.max(1, at - 6) && !out.ref; k--) {
    const c = buf.countAt(k);
    for (let j = 1; j < c; j++) {
      const dx = buf.valueAt(k, j, 0) - x, dz = buf.valueAt(k, j, 2) - z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD && entSpeed(buf, k, j) >= STRIKER_SPEED) { bestD = d2; out.ref = buf.refAt(k, j); out.heading = buf.valueAt(k, j, 3); }
    }
  }
  return out;
}

/**
 * The part of a `duration` s clip to play for an action at `t` (s, -1 for
 * none): LEAD_S before to AFTER_S after, at least MIN_CLIP_S * 3 long where
 * the clip has it. Writes out.start, out.end (s from the oldest frame) and
 * out.b1, out.b2 (the side pan, s from out.start; -1 for thirds).
 */
export function clipWindow(duration, t, out) {
  const d = duration > 0 ? duration : 0;
  if (!(t >= 0) || t > d) {
    out.start = 0; out.end = d; out.b1 = -1; out.b2 = -1;
    return out;
  }
  let s = Math.max(0, t - LEAD_S), e = Math.min(d, t + AFTER_S);
  const minLen = Math.min(d, MIN_CLIP_S * 3);
  if (e - s < minLen) { s = Math.max(0, e - minLen); e = Math.min(d, s + minLen); }
  out.start = s;
  out.end = e;
  const a = t - s, len = e - s;
  let b1 = Math.max(0, a - PAN_BEFORE), b2 = Math.min(len, a + PAN_AFTER);
  if (b1 < 0.8) b1 = 0; // too short a chase: start on the pan
  if (len - b2 < 0.8) b2 = len; // too short an orbit: hold the pan
  out.b1 = b1;
  out.b2 = b2 > b1 ? b2 : -1;
  if (out.b2 < 0) out.b1 = -1;
  return out;
}

// Heading smoothed over the clip: the mean direction of the player's
// heading over +-half s (knocked-down frames left out), so a walker's quick
// turns and a tumbling body never swing the camera. Pure; no allocation.
const SM = makePose();
export function smoothHeading(buf, t, half = 0.5, samples = 9) {
  let sx = 0, sz = 0;
  for (let i = 0; i < samples; i++) {
    const tt = t - half + (2 * half * i) / (samples - 1);
    if (!buf.entityAt(tt, 0, SM) || (SM.flags & FLAG_DOWN)) continue;
    sx += Math.cos(SM.heading);
    sz += Math.sin(SM.heading);
  }
  if (sx * sx + sz * sz < 1e-6) return buf.entityAt(t, 0, SM) ? SM.heading : 0;
  return Math.atan2(sz, sx);
}

// ---------------------------------------------------------------------
// The camera.
export const LOW = { back: 5.2, up: 1.05, ahead: 3, lookUp: 0.7, fov: 58 };
export const SIDE = { off: 9, up: 2.2, lead: 6, fov: 50 };
export const TOP = { r: 11, up: 15, turn: 1.3, fov: 54 };
// On foot (0.48.3): over the shoulder at head height, a close side shot and
// a low orbit. The car's framing (1 m up, 5 m back) left a walker as a small
// figure at the bottom of the picture, and hid it at eye level.
export const LOW_FOOT = { back: 3.3, up: 1.75, ahead: 2.5, lookUp: 1.2, fov: 56 };
export const SIDE_FOOT = { off: 5.5, up: 1.6, lead: 1, fov: 50 };
export const TOP_FOOT = { r: 6.5, up: 6, turn: 1.3, fov: 54 };
// The side shot of a strike: far enough out to hold the striker and the
// walker both, a little toward where the striker came from.
export const STRIKE = { off: 9, back: 4, up: 3.4, fov: 56 }; // up: over the parked cars of the curb lane
export const MIN_CAM_Y = 0.5; // m: never under the street
// A craft longer than a car pulls the framing out with it (a bus, a plane).
export const sizeScale = (len) => (len > 4.6 ? Math.min(3.5, len / 4.6) : 1);

/**
 * The cinematic camera at clip progress k (0..1) for the player's pose
 * `p` ({ x, y, z, heading }) and `anchor`, the player's pose at the middle
 * of the side pan (the pan's camera stands still beside the path and turns
 * to follow). Writes out { x, y, z, lx, ly, lz, fov }; returns out.
 * (The clip in thirds; shotCamera takes the shot and its progress.)
 */
export function replayCamera(k, p, anchor, out, opts = null) {
  const i = shotIndex(k);
  return shotCamera(i, Math.max(0, Math.min(1, k * SHOTS.length - i)), p, anchor, out, opts);
}

/**
 * The camera of shot `i` (0 low chase, 1 side pan, 2 top orbit) at `local`
 * (0..1 through it). opts (optional): { foot: a walker, size: the craft's
 * length (m), heading: the smoothed heading to follow (the low chase),
 * striker: the striker's pose now (or null), panHeading: the direction the
 * side pan stands across (the striker's at the action) }.
 */
export function shotCamera(i, local, p, anchor, out, opts = null) {
  const foot = !!(opts && opts.foot);
  const s = foot ? 1 : sizeScale(opts && opts.size);
  const su = Math.sqrt(s);
  const hd = opts && Number.isFinite(opts.heading) ? opts.heading : p.heading;
  const fx = Math.cos(hd), fz = Math.sin(hd);
  const y = Number.isFinite(p.y) ? p.y : 0;
  const st = opts && opts.striker;
  if (i === 0) {
    // Low behind the subject, a little closer as the shot goes on.
    const L = foot ? LOW_FOOT : LOW;
    const back = (L.back - (foot ? 0.6 : 1.2) * smooth(local)) * s;
    out.x = p.x - fx * back;
    out.z = p.z - fz * back;
    out.y = y + L.up * su;
    out.lx = p.x + fx * L.ahead * s;
    out.lz = p.z + fz * L.ahead * s;
    out.ly = y + L.lookUp * su;
    out.fov = L.fov;
  } else if (i === 1) {
    const a = anchor || p;
    const ay = Number.isFinite(a.y) ? a.y : 0;
    const ph = opts && Number.isFinite(opts.panHeading) ? opts.panHeading : a.heading;
    const ax = Math.cos(ph), az = Math.sin(ph);
    if (st) {
      // A strike: square across the striker's path at the impact, set back
      // toward where it came from, so it drives into the picture.
      out.x = a.x + az * STRIKE.off - ax * STRIKE.back;
      out.z = a.z - ax * STRIKE.off - az * STRIKE.back;
      out.y = ay + STRIKE.up;
      // Mostly on the player, drawn a little toward the striker while it is close.
      const dx = st.x - p.x, dz = st.z - p.z;
      const w = Math.max(0, 0.35 - Math.sqrt(dx * dx + dz * dz) / 60);
      out.lx = p.x + dx * w;
      out.lz = p.z + dz * w;
      out.ly = y + 1;
      out.fov = STRIKE.fov;
    } else {
      // Beside the path on its left (the middle of the street, away from the
      // parked cars of the curb lane), fixed, panning to keep the subject in view.
      const S = foot ? SIDE_FOOT : SIDE;
      out.x = a.x + az * S.off * s + ax * S.lead * s;
      out.z = a.z - ax * S.off * s + az * S.lead * s;
      out.y = ay + S.up * su;
      out.lx = p.x;
      out.lz = p.z;
      out.ly = y + (foot ? 1 : 0.8);
      out.fov = S.fov;
    }
  } else {
    // High above, circling slowly.
    const T = foot ? TOP_FOOT : TOP;
    const ang = hd + Math.PI + (local - 0.5) * T.turn;
    out.x = p.x + Math.cos(ang) * T.r * s;
    out.z = p.z + Math.sin(ang) * T.r * s;
    out.y = y + T.up * s;
    out.lx = p.x;
    out.lz = p.z;
    out.ly = y + (foot ? 0.9 : 0.5);
    out.fov = T.fov;
  }
  if (out.y < MIN_CAM_Y) out.y = MIN_CAM_Y;
  return out;
}

/**
 * Keeps the camera out of buildings: walks from the look point toward the
 * camera and stops short of the first solid (heightAt(x, z) above the line
 * of sight). Returns true when it moved the camera. `heightAt` may be null.
 */
export function clearShot(out, heightAt, steps = 12) {
  if (typeof heightAt !== 'function') return false;
  const dx = out.x - out.lx, dy = out.y - out.ly, dz = out.z - out.lz;
  let keep = 1;
  for (let i = 1; i <= steps; i++) {
    const f = i / steps;
    if (heightAt(out.lx + dx * f, out.lz + dz * f) > out.ly + dy * f - 0.3) {
      keep = (i - 1) / steps;
      break;
    }
  }
  if (keep >= 1) return false;
  const len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
  const k = Math.max(keep, Math.min(1, 1.6 / len)); // never closer than 1.6 m
  out.x = out.lx + dx * k;
  out.y = out.ly + dy * k + (1 - k) * 1.5; // and a little higher where it was pulled in
  out.z = out.lz + dz * k;
  return true;
}

/** Clip time (s) of the side pan's middle, where its camera stands. */
export const panAnchorTime = (duration) => duration * (1.5 / SHOTS.length);
