// Person animation clips (docs/DESIGN_SB.md B2), built in code. Pure: no
// three.js, no DOM, no allocation after makePose / makeAnim. A clip is a
// function of a phase or a time that writes joint angles (radians) and
// offsets (meters) into a pose object; the drawing code (render/personmesh.js
// for the skinned body, render/crowd.js for the far crowd) reads it.
//
// Angles: the figure faces +x. A positive leg or arm angle swings the limb
// forward; a negative knee folds the shin back; a positive elbow lifts the
// forearm forward; a negative lean tips the chest forward.

const TAU = Math.PI * 2;

export const CLIPS = Object.freeze(['idle', 'walk', 'run', 'sit', 'chat', 'wait', 'getin']);

const KEYS = ['legL', 'legR', 'kneeL', 'kneeR', 'armL', 'armR', 'elbowL', 'elbowR', 'armOut', 'lean', 'twist', 'roll', 'head', 'headYaw', 'bob', 'shift'];
export const POSE_KEYS = Object.freeze(KEYS.slice());

export function makePose() {
  return { legL: 0, legR: 0, kneeL: 0, kneeR: 0, armL: 0, armR: 0, elbowL: 0, elbowR: 0, armOut: 0.08, lean: 0, twist: 0, roll: 0, head: 0, headYaw: 0, bob: 0, shift: 0 };
}

const sstep = (a, b, x) => {
  const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a);
  return t * t * (3 - 2 * t);
};

/** Walk cycle at `phase` (one cycle is two steps, 1.5 m). */
export function walkClip(phase, o) {
  const s = Math.sin(phase), c = Math.cos(phase);
  const A = 0.43; // 0.75 m a step on a 0.9 m leg
  o.legL = s * A + 0.03;
  o.legR = -s * A + 0.03;
  // The knee folds while its leg comes forward, and gives a little at the heel strike.
  const fl = c > 0 ? c : 0, fr = c < 0 ? -c : 0;
  o.kneeL = -(fl * fl * (3 - 2 * fl) * 0.95 + 0.07 + (s > 0 ? s * 0.06 : 0));
  o.kneeR = -(fr * fr * (3 - 2 * fr) * 0.95 + 0.07 + (s < 0 ? -s * 0.06 : 0));
  o.armL = -s * 0.36;
  o.armR = s * 0.36;
  o.elbowL = 0.16 + (s < 0 ? -s * 0.3 : 0);
  o.elbowR = 0.16 + (s > 0 ? s * 0.3 : 0);
  o.armOut = 0.09;
  o.lean = -0.035;
  o.twist = s * 0.07;
  o.roll = s * 0.022;
  o.head = 0.03;
  o.headYaw = -s * 0.03;
  o.bob = 0.014 + 0.014 * Math.cos(phase * 2);
  o.shift = 0;
  return o;
}

/** Run cycle at `phase` (one cycle is two steps, about 3 m). */
export function runClip(phase, o) {
  const s = Math.sin(phase), c = Math.cos(phase);
  o.legL = s * 0.78 + 0.16;
  o.legR = -s * 0.78 + 0.16;
  const fl = c > 0 ? c : 0, fr = c < 0 ? -c : 0;
  o.kneeL = -(fl * fl * (3 - 2 * fl) * 1.75 + 0.28);
  o.kneeR = -(fr * fr * (3 - 2 * fr) * 1.75 + 0.28);
  o.armL = -s * 0.85 - 0.1;
  o.armR = s * 0.85 - 0.1;
  o.elbowL = 1.45 + (s < 0 ? -s * 0.25 : 0);
  o.elbowR = 1.45 + (s > 0 ? s * 0.25 : 0);
  o.armOut = 0.14;
  o.lean = -0.2;
  o.twist = s * 0.17;
  o.roll = s * 0.03;
  o.head = 0.13;
  o.headYaw = -s * 0.08;
  o.bob = 0.02 + 0.045 * (0.5 - 0.5 * Math.cos(phase * 2));
  o.shift = 0;
  return o;
}

/** Standing still: breathing, a slow shift of weight, a glance around. */
export function idleClip(t, seed, o) {
  const k = seed * TAU;
  const breath = Math.sin(t * 1.7 + k);
  const shiftW = Math.sin(t * 0.43 + k * 3);
  o.legL = 0.02 + shiftW * 0.02;
  o.legR = 0.02 - shiftW * 0.02;
  o.kneeL = -0.05 - (shiftW > 0 ? shiftW * 0.1 : 0);
  o.kneeR = -0.05 - (shiftW < 0 ? -shiftW * 0.1 : 0);
  o.armL = 0.02 + Math.sin(t * 0.8 + k) * 0.035;
  o.armR = 0.02 + Math.sin(t * 0.7 + k * 2) * 0.035;
  o.elbowL = 0.14 + breath * 0.02;
  o.elbowR = 0.14 - breath * 0.02;
  o.armOut = 0.08 + breath * 0.012;
  o.lean = 0.01 + breath * 0.012;
  o.twist = Math.sin(t * 0.29 + k * 5) * 0.05;
  o.roll = shiftW * 0.035;
  o.head = Math.sin(t * 0.37 + k * 2) * 0.05;
  o.headYaw = Math.sin(t * 0.31 + k * 7) * Math.sin(t * 0.13 + k) * 0.4;
  o.bob = breath * 0.004 - Math.abs(shiftW) * 0.006;
  o.shift = 0;
  return o;
}

/** Waiting at a curb: idle, looking up and down the street. */
export function waitClip(t, seed, o) {
  idleClip(t, seed, o);
  o.headYaw = Math.sin(t * 0.9 + seed * TAU) * 0.7;
  o.twist += o.headYaw * 0.15;
  return o;
}

/** Talking: idle with a hand that comes up and moves, and a nod. */
export function chatClip(t, seed, o) {
  idleClip(t, seed, o);
  const k = seed * TAU;
  const talk = sstep(-0.2, 0.5, Math.sin(t * 0.45 + k * 4)); // takes turns
  o.armR = o.armR * (1 - talk) + (0.45 + Math.sin(t * 2.3 + k) * 0.2) * talk;
  o.elbowR = o.elbowR * (1 - talk) + (1.35 + Math.sin(t * 3.1 + k * 2) * 0.3) * talk;
  o.head += Math.sin(t * 2.7 + k) * 0.05 * (1 - talk * 0.5);
  o.headYaw *= 0.3;
  return o;
}

/** Seated on a bench: thighs level, shins down, hands on the thighs. */
export function sitClip(t, seed, o) {
  const k = seed * TAU;
  const breath = Math.sin(t * 1.5 + k);
  const cross = seed > 0.6 ? 0.12 : 0; // some sit with a foot forward
  o.legL = 1.38;
  o.legR = 1.38 - cross * 0.3;
  o.kneeL = -1.38 + cross * 2.2;
  o.kneeR = -1.42;
  o.armL = 0.42 + breath * 0.01;
  o.armR = 0.45 - breath * 0.01;
  o.elbowL = 0.85;
  o.elbowR = 0.8 + Math.sin(t * 0.5 + k * 3) * 0.05;
  o.armOut = 0.05;
  o.lean = 0.1 + breath * 0.012;
  o.twist = Math.sin(t * 0.23 + k * 5) * 0.06;
  o.roll = 0;
  o.head = -0.04 + Math.sin(t * 0.33 + k) * 0.05;
  o.headYaw = Math.sin(t * 0.27 + k * 7) * Math.sin(t * 0.11 + k) * 0.6;
  o.bob = -0.35 + breath * 0.003; // hips 0.55 m up: thighs rest on a 0.47 m seat
  o.shift = -0.14;
  return o;
}

/** Ducking into a car seat: a crouch on the way to the sit pose. */
export function getinClip(t, seed, o) {
  o.legL = 1.05;
  o.legR = 0.55;
  o.kneeL = -1.25;
  o.kneeR = -1.0;
  o.armL = 0.3;
  o.armR = 0.95;
  o.elbowL = 0.6;
  o.elbowR = 0.5;
  o.armOut = 0.12;
  o.lean = -0.32;
  o.twist = 0;
  o.roll = 0;
  o.head = -0.1;
  o.headYaw = 0;
  o.bob = -0.24;
  o.shift = 0;
  return o;
}

/** out = a + (b - a) * k for every pose key. `out` may be `a`. */
export function blendPose(out, a, b, k) {
  for (let i = 0; i < KEYS.length; i++) {
    const key = KEYS[i];
    out[key] = a[key] + (b[key] - a[key]) * k;
  }
  return out;
}

/** Which clip a walker or pedestrian is in (see core/pedpose.js for `act`). */
export function clipFor(w) {
  const act = w.act;
  if (act === 'sit') return 'sit';
  if (act === 'getin') return 'getin';
  if (w.moving && w.speed > 0.05) return w.speed > 3.2 || act === 'run' || act === 'flee' ? 'run' : 'walk';
  if (act === 'chat') return 'chat';
  if (act === 'wait') return 'wait';
  return 'idle';
}

/** Meters covered by one full cycle at a ground speed: 1.5 walking, 3.1 running. */
export function cycleLength(speed) {
  return 1.5 + 1.6 * sstep(2.2, 4.6, speed);
}

/** Per-person animation state. `seed` in [0, 1) spreads the idle motion. */
export function makeAnim(seed = 0) {
  return { seed, t: seed * 40, phase: seed * TAU, last: -1, move: 0, run: 0, sit: 0, chat: 0, wait: 0, getin: 0 };
}

const ease = (v, to, k) => v + (to - v) * k;

/**
 * Advance the state by `dt` seconds of drawn time for walker `w` (fields
 * moving, speed, stride, act). The stride of the logic is one cycle per
 * 1.5 m; the drawn cycle lengthens to a running stride, so the feet do not
 * spin at speed.
 */
export function stepAnim(S, w, dt) {
  const clip = clipFor(w);
  const k = Math.min(1, dt * 9); // about a third of a second to settle
  const moving = clip === 'walk' || clip === 'run';
  S.t += dt;
  const stride = w.stride || 0;
  if (S.last >= 0) {
    let d = stride - S.last;
    if (d < 0) d += TAU;
    if (d < Math.PI) S.phase = (S.phase + d * (1.5 / cycleLength(w.speed || 0))) % TAU;
  }
  S.last = stride;
  S.move = ease(S.move, moving ? 1 : 0, k);
  S.run = ease(S.run, moving ? sstep(2.2, 4.6, w.speed || 0) : S.run, k);
  S.sit = ease(S.sit, clip === 'sit' ? 1 : 0, k * 0.45);
  S.chat = ease(S.chat, clip === 'chat' ? 1 : 0, k * 0.5);
  S.wait = ease(S.wait, clip === 'wait' ? 1 : 0, k * 0.5);
  S.getin = ease(S.getin, clip === 'getin' ? 1 : 0, k);
  return S;
}

const TMP = makePose();

/** The blended pose of state `S`, written into `out`. */
export function poseOf(S, out) {
  if (S.chat > 0.5) chatClip(S.t, S.seed, out);
  else if (S.wait > 0.5) waitClip(S.t, S.seed, out);
  else idleClip(S.t, S.seed, out);
  if (S.chat > 0.01 && S.chat <= 0.5) blendPose(out, out, chatClip(S.t, S.seed, TMP), S.chat);
  else if (S.chat > 0.5 && S.chat < 0.99) blendPose(out, idleClip(S.t, S.seed, TMP), out, S.chat);
  if (S.wait > 0.01 && S.wait <= 0.5 && S.chat <= 0.5) blendPose(out, out, waitClip(S.t, S.seed, TMP), S.wait);
  if (S.move > 0.01) {
    walkClip(S.phase, TMP);
    if (S.run > 0.01) {
      // Blend walk into run inside TMP without a third pose: run is written
      // into `RUN` and mixed key by key.
      runClip(S.phase, RUN);
      blendPose(TMP, TMP, RUN, S.run);
    }
    blendPose(out, out, TMP, S.move);
  }
  if (S.sit > 0.01) blendPose(out, out, sitClip(S.t, S.seed, TMP), S.sit);
  if (S.getin > 0.01) blendPose(out, out, getinClip(S.t, S.seed, TMP), S.getin);
  return out;
}
const RUN = makePose();
