// Replay clips (owner, feel interview: "photo mode and replay clips"). A
// rolling record of the last 20 s of the player's craft (or the walker) and
// the nearest traffic, and the cinematic camera that plays it back.
//
// Pure logic: no three.js, no DOM, no wall clock. Every array is made once
// when the buffer is made (typed arrays for the numbers, one plain array for
// the craft references); recording and playback allocate nothing.
//
// What a frame holds: up to `maxEnt` entities, the player's own first (slot
// 0), each as a reference to the live object and six numbers (x, y, z,
// heading, pitch, roll). Playback never writes into those objects: the
// replay system only moves their meshes, and only for objects that still
// exist (`alive`).
import { angleDiff } from './rng.js';

export const REPLAY_S = 20; // s kept
export const REPLAY_HZ = 30; // frames a second (every second step of 60)
export const REPLAY_MAX = 24; // entities a frame: the player's own, then the nearest traffic
export const REPLAY_RADIUS = 120; // m: traffic farther than this is not kept
export const FIELDS = 6; // x, y, z, heading, pitch, roll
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
    push(ref, x, y, z, h, p, r) {
      if (open < 0 || n >= maxEnt) return false;
      const i = open * maxEnt + n;
      const o = i * FIELDS;
      pose[o] = x; pose[o + 1] = y; pose[o + 2] = z; pose[o + 3] = h; pose[o + 4] = p; pose[o + 5] = r;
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
    /** Field f (0..5) of entity j in frame k. */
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
      return out;
    },
  };
  return buf;
}

/** A pose record for entityAt (made once by the caller). */
export const makePose = () => ({ ref: null, x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0 });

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
 * The recorder: once a fixed step, `step(time, own, list)` records a frame
 * on the due steps: `own` (the player's craft or walker) first, then the
 * nearest of `list` (the vehicles). Returns true when a frame went in.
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
    step(time, own, list) {
      if (!buffer.due()) return false;
      buffer.begin(time);
      let cx = 0, cz = 0;
      if (own && Number.isFinite(own.x) && Number.isFinite(own.z)) {
        add(own);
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
 * with a `duration` (the buffer).
 */
export function createReplayPlayer(clip) {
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
    /** 0..1 through the clip. */
    get k() { return clip.duration > 0 ? Math.min(1, st.t / clip.duration) : 0; },
    /** Which of SHOTS shows now (0, 1, 2). */
    get shot() { return shotIndex(st.k); },
  };
  return st;
}

export const shotIndex = (k) => Math.min(SHOTS.length - 1, Math.max(0, Math.floor(k * SHOTS.length)));
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export const LOW = { back: 5.2, up: 1.05, ahead: 3, lookUp: 0.7, fov: 58 };
export const SIDE = { off: 9, up: 2.2, lead: 6, fov: 50 };
export const TOP = { r: 11, up: 15, turn: 1.3, fov: 54 };
export const MIN_CAM_Y = 0.5; // m: never under the street

/**
 * The cinematic camera at clip progress k (0..1) for the player's pose
 * `p` ({ x, y, z, heading }) and `anchor`, the player's pose at the middle
 * of the side pan (the pan's camera stands still beside the path and turns
 * to follow). Writes out { x, y, z, lx, ly, lz, fov }; returns out.
 */
export function replayCamera(k, p, anchor, out) {
  const i = shotIndex(k);
  const local = Math.max(0, Math.min(1, k * SHOTS.length - i));
  const fx = Math.cos(p.heading), fz = Math.sin(p.heading);
  const y = Number.isFinite(p.y) ? p.y : 0;
  if (i === 0) {
    // Low behind the craft, a little closer as the shot goes on.
    const back = LOW.back - 1.2 * smooth(local);
    out.x = p.x - fx * back;
    out.z = p.z - fz * back;
    out.y = y + LOW.up;
    out.lx = p.x + fx * LOW.ahead;
    out.lz = p.z + fz * LOW.ahead;
    out.ly = y + LOW.lookUp;
    out.fov = LOW.fov;
  } else if (i === 1) {
    // Beside the path on its left (the middle of the street, away from the
    // parked cars of the curb lane), fixed, panning to keep the craft in view.
    const a = anchor || p;
    const ax = Math.cos(a.heading), az = Math.sin(a.heading);
    out.x = a.x + az * SIDE.off + ax * SIDE.lead;
    out.z = a.z - ax * SIDE.off + az * SIDE.lead;
    out.y = (Number.isFinite(a.y) ? a.y : 0) + SIDE.up;
    out.lx = p.x;
    out.lz = p.z;
    out.ly = y + 0.8;
    out.fov = SIDE.fov;
  } else {
    // High above, circling slowly.
    const ang = p.heading + Math.PI + (local - 0.5) * TOP.turn;
    out.x = p.x + Math.cos(ang) * TOP.r;
    out.z = p.z + Math.sin(ang) * TOP.r;
    out.y = y + TOP.up;
    out.lx = p.x;
    out.lz = p.z;
    out.ly = y + 0.5;
    out.fov = TOP.fov;
  }
  if (out.y < MIN_CAM_Y) out.y = MIN_CAM_Y;
  return out;
}

/** Clip time (s) of the side pan's middle, where its camera stands. */
export const panAnchorTime = (duration) => duration * (1.5 / SHOTS.length);
