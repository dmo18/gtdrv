// Person animation clips (docs/DESIGN_SB.md B2), built in code. Pure: no
// three.js, no DOM, no allocation after makePose / makeAnim. A clip is a
// function of a phase or a time that writes joint angles (radians) and
// offsets (meters) into a pose object; the drawing code (render/personmesh.js
// for the skinned body, render/crowd.js for the far crowd) reads it.
//
// Angles: the figure faces +x. A positive leg or arm angle swings the limb
// forward; a negative knee folds the shin back; a positive elbow lifts the
// forearm forward; a negative lean tips the chest forward.

import { createRng } from './rng.js';
import { peopleV2 } from './peoplestyle.js';

const TAU = Math.PI * 2;

export const CLIPS = Object.freeze(['idle', 'walk', 'run', 'sit', 'chat', 'wait', 'getin']);

// hipYaw (pelvis turn), bank (whole body tipped into a turn) and breath
// (shoulders rising) are only moved by the hero layer and the social clips;
// they stay 0 for everybody else. reachR rolls the right arm in toward the
// body's center line (a handshake) or out (a wave); the far crowd ignores it.
const KEYS = ['legL', 'legR', 'kneeL', 'kneeR', 'armL', 'armR', 'elbowL', 'elbowR', 'armOut', 'lean', 'twist', 'roll', 'head', 'headYaw', 'bob', 'shift', 'hipYaw', 'bank', 'breath', 'reachR'];
export const POSE_KEYS = Object.freeze(KEYS.slice());

export function makePose() {
  return { legL: 0, legR: 0, kneeL: 0, kneeR: 0, armL: 0, armR: 0, elbowL: 0, elbowR: 0, armOut: 0.08, lean: 0, twist: 0, roll: 0, head: 0, headYaw: 0, bob: 0, shift: 0, hipYaw: 0, bank: 0, breath: 0, reachR: 0 };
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
  o.hipYaw = o.bank = o.breath = o.reachR = 0;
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
  o.hipYaw = o.bank = o.breath = o.reachR = 0;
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
  o.hipYaw = o.bank = o.breath = o.reachR = 0;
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
  o.hipYaw = o.bank = o.breath = o.reachR = 0;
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
  o.hipYaw = o.bank = o.breath = o.reachR = 0;
  return o;
}

// ---- the hero (the player on foot) --------------------------------------------
// The same clip shapes with more life: the pelvis turns with the forward leg
// and the shoulders counter it, the arms follow through a beat behind the
// legs, the head stays on the horizon, and a relaxed idle that breathes,
// shifts its weight and now and then looks around.

/** Hero walk at `phase` (the walk clip's cycle: two steps, 1.5 m). */
export function heroWalkClip(phase, o) {
  const s = Math.sin(phase), c = Math.cos(phase);
  const sa = Math.sin(phase - 0.22); // the arms follow a beat behind
  const A = 0.44;
  o.legL = s * A + 0.03;
  o.legR = -s * A + 0.03;
  const fl = c > 0 ? c : 0, fr = c < 0 ? -c : 0;
  // Swing tuck while the leg comes forward, a give at the heel strike.
  o.kneeL = -(fl * fl * (3 - 2 * fl) * 1.0 + 0.06 + (s > 0 && c < 0 ? -c * s * 0.16 : 0));
  o.kneeR = -(fr * fr * (3 - 2 * fr) * 1.0 + 0.06 + (s < 0 && c > 0 ? c * -s * 0.16 : 0));
  o.armL = -sa * 0.42;
  o.armR = sa * 0.42;
  o.elbowL = 0.2 + (sa < 0 ? -sa * 0.38 : 0);
  o.elbowR = 0.2 + (sa > 0 ? sa * 0.38 : 0);
  o.armOut = 0.1;
  o.lean = -0.05;
  o.hipYaw = -s * 0.085;
  o.twist = s * 0.17; // the shoulders against the pelvis
  o.roll = s * 0.026;
  o.head = 0.045 - 0.02 * Math.cos(phase * 2);
  o.headYaw = -(o.hipYaw + o.twist) * 0.9;
  o.bob = 0.015 + 0.015 * Math.cos(phase * 2);
  o.shift = 0;
  o.bank = 0;
  o.breath = o.reachR = 0;
  return o;
}

/** Hero run at `phase`: knees high, arms pumping, chest forward, eyes up. */
export function heroRunClip(phase, o) {
  const s = Math.sin(phase), c = Math.cos(phase);
  const sa = Math.sin(phase - 0.18);
  o.legL = s * 0.84 + 0.17;
  o.legR = -s * 0.84 + 0.17;
  const fl = c > 0 ? c : 0, fr = c < 0 ? -c : 0;
  o.kneeL = -(fl * fl * (3 - 2 * fl) * 1.9 + 0.26 + (s > 0 && c < 0 ? -c * 0.2 : 0));
  o.kneeR = -(fr * fr * (3 - 2 * fr) * 1.9 + 0.26 + (s < 0 && c > 0 ? c * 0.2 : 0));
  o.armL = -sa * 0.95 - 0.12;
  o.armR = sa * 0.95 - 0.12;
  o.elbowL = 1.5 + (sa < 0 ? -sa * 0.32 : 0);
  o.elbowR = 1.5 + (sa > 0 ? sa * 0.32 : 0);
  o.armOut = 0.15;
  o.lean = -0.24;
  o.hipYaw = -s * 0.12;
  o.twist = s * 0.27;
  o.roll = s * 0.03;
  o.head = 0.17 - 0.03 * Math.cos(phase * 2);
  o.headYaw = -(o.hipYaw + o.twist) * 0.85;
  o.bob = 0.022 + 0.05 * (0.5 - 0.5 * Math.cos(phase * 2));
  o.shift = 0;
  o.bank = 0;
  o.breath = o.reachR = 0;
  return o;
}

/** Hero idle: weight on one leg, slow breathing, the hands loose. */
export function heroIdleClip(t, seed, o) {
  const k = seed * TAU;
  const breath = Math.sin(t * 1.55 + k);
  const w = sstep(-0.6, 0.6, Math.sin(t * 0.21 + k)) * 2 - 1; // which leg carries the weight, a slow swap
  o.legL = 0.03 - w * 0.035;
  o.legR = 0.03 + w * 0.035;
  o.kneeL = -0.04 - (w < 0 ? -w * 0.16 : 0);
  o.kneeR = -0.04 - (w > 0 ? w * 0.16 : 0);
  o.armL = 0.03 + Math.sin(t * 0.8 + k) * 0.03;
  o.armR = 0.04 + Math.sin(t * 0.7 + k * 2) * 0.03;
  o.elbowL = 0.2 + breath * 0.025;
  o.elbowR = 0.24 - breath * 0.025;
  o.armOut = 0.1 + breath * 0.012;
  o.lean = 0.015 + breath * 0.015;
  o.hipYaw = w * 0.06;
  o.twist = -w * 0.05 + Math.sin(t * 0.29 + k * 5) * 0.03;
  o.roll = w * 0.045; // the hip drops on the free side
  o.head = 0.01 + Math.sin(t * 0.37 + k * 2) * 0.03 - w * 0.0;
  o.headYaw = -o.hipYaw - o.twist + Math.sin(t * 0.31 + k * 7) * 0.08;
  o.bob = breath * 0.003 - Math.abs(w) * 0.008;
  o.shift = 0;
  o.bank = -w * 0.012;
  o.breath = breath;
  o.reachR = 0;
  return o;
}

/** out = a + (b - a) * k for every pose key. `out` may be `a`. */
// (Written out key by key, in KEYS order: a store through a variable key boxes
// every number it writes, 19 a blend and several blends a pose a person.)
export function blendPose(out, a, b, k) {
  out.legL = a.legL + (b.legL - a.legL) * k;
  out.legR = a.legR + (b.legR - a.legR) * k;
  out.kneeL = a.kneeL + (b.kneeL - a.kneeL) * k;
  out.kneeR = a.kneeR + (b.kneeR - a.kneeR) * k;
  out.armL = a.armL + (b.armL - a.armL) * k;
  out.armR = a.armR + (b.armR - a.armR) * k;
  out.elbowL = a.elbowL + (b.elbowL - a.elbowL) * k;
  out.elbowR = a.elbowR + (b.elbowR - a.elbowR) * k;
  out.armOut = a.armOut + (b.armOut - a.armOut) * k;
  out.lean = a.lean + (b.lean - a.lean) * k;
  out.twist = a.twist + (b.twist - a.twist) * k;
  out.roll = a.roll + (b.roll - a.roll) * k;
  out.head = a.head + (b.head - a.head) * k;
  out.headYaw = a.headYaw + (b.headYaw - a.headYaw) * k;
  out.bob = a.bob + (b.bob - a.bob) * k;
  out.shift = a.shift + (b.shift - a.shift) * k;
  out.hipYaw = a.hipYaw + (b.hipYaw - a.hipYaw) * k;
  out.bank = a.bank + (b.bank - a.bank) * k;
  out.breath = a.breath + (b.breath - a.breath) * k;
  out.reachR = a.reachR + (b.reachR - a.reachR) * k;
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

/**
 * A person's own way of walking, from their seed (the same person always
 * walks the same way): arm swing, hip sway, bounce, posture, elbow bend
 * and a slight head tilt. Laid over the shared walk cycle (gaitLayer), so
 * a crowd no longer marches in step-alike copies. No effect on the hero.
 */
export function gaitOf(seed) {
  const r = createRng(Math.floor(seed * 4294967296) ^ 0x5bd1e995);
  return {
    swing: r.range(0.72, 1.32),
    sway: r.next() < 0.3 ? r.range(1.6, 2.6) : r.range(0.6, 1.3),
    bounce: r.range(0.6, 1.6),
    slouch: r.range(-0.06, 0.035),
    elbow: r.range(0, 0.28),
    tilt: r.range(-0.05, 0.05),
    out: r.range(0, 0.06),
  };
}

// The gait over a walk pose `o` at `phase`.
export function gaitLayer(g, phase, o) {
  o.armL *= g.swing;
  o.armR *= g.swing;
  o.elbowL += g.elbow;
  o.elbowR += g.elbow;
  o.armOut += g.out;
  o.roll *= g.sway;
  o.shift += Math.sin(phase) * 0.012 * (g.sway - 1);
  o.bob *= g.bounce;
  o.lean += g.slouch;
  o.head -= g.slouch * 0.6 - g.tilt;
  return o;
}

/** Per-person animation state. `seed` in [0, 1) spreads the idle motion. */
export function makeAnim(seed = 0) {
  return {
    seed, gait: gaitOf(seed), t: seed * 40, phase: seed * TAU, last: -1, move: 0, run: 0, sit: 0, chat: 0, wait: 0, getin: 0,
    // The hero layer (set hero true): eased turn and speeds, a landing, idle time.
    hero: false, turn: 0, fast: 0, slow: 0, landT: 9, landA: 0, lastY: 0, hasY: false, idleT: 0,
    // Social clips (people v2): the pair's chat clock, copied each step.
    social: false, chat0: 0, chatE: -1, chatRem: 0, chatRole: 0, chatMate: false,
    // The player's own body seen from its eyes (render/personmesh.js eyeBody): eyeLayer.
    eye: false,
    // Street life (vibeLayer): a phone in the hand (the look's), set by render/personmesh.js.
    phone: false,
  };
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
  S.social = !S.hero && peopleV2() && w.chat0 > 0;
  if (S.social) {
    if (clip === 'chat') {
      S.chat0 = w.chat0;
      S.chatE = w.chat0 - (w.timer || 0);
      S.chatRem = w.timer || 0;
      S.chatRole = w.chatRole || 0;
      S.chatMate = !!w.chatMate;
    } else if (S.chat < 0.02) S.chatE = -1;
  }
  if (S.hero) stepHero(S, w, dt, moving);
  return S;
}

/** A landing of `amount` 0..1 (a drop, a hop out of a craft): the hero dips and recovers. */
export function heroLand(S, amount) {
  if (S.landT < 0.12 && S.landA >= amount) return;
  S.landA = Math.min(1, amount);
  S.landT = 0;
}

function stepHero(S, w, dt, moving) {
  const sp = w.speed || 0;
  // Turn rate from the last logic step (fixed 1/60 s), times speed: the lean a turn needs.
  let dh = (w.heading || 0) - (w.pheading ?? w.heading ?? 0);
  if (dh > Math.PI) dh -= TAU;
  else if (dh < -Math.PI) dh += TAU;
  const lat = moving ? Math.max(-14, Math.min(14, dh * 60 * sp)) : 0;
  S.turn = ease(S.turn, lat, Math.min(1, dt * 6));
  S.fast = ease(S.fast, sp, Math.min(1, dt * 10));
  S.slow = ease(S.slow, sp, Math.min(1, dt * 2.5));
  const y = w.y || 0;
  if (S.hasY && S.lastY - y > 0.12 && !(w.life && w.life !== 'ok')) heroLand(S, Math.min(1, (S.lastY - y) * 1.6));
  S.lastY = y;
  S.hasY = true;
  S.landT += dt;
  S.idleT = moving || S.move > 0.3 ? 0 : S.idleT + dt;
}

// Lay the hero's turn lean, push-off lean, landing dip and idle glances over `o`.
function heroLayer(S, o) {
  o.bank += Math.max(-0.2, Math.min(0.2, S.turn * 0.017)) * S.move;
  const acc = S.fast - S.slow; // m/s: positive speeding up, negative slowing down
  const push = Math.max(-0.12, Math.min(0.16, acc * 0.055));
  o.lean -= push;
  o.head += push * 0.6; // eyes stay up
  o.armOut += Math.abs(push) * 0.2;
  // Landing: a quick dip and a slower rise, knees and hips folding.
  const lt = S.landT;
  if (lt < 0.6 && S.landA > 0) {
    const d = S.landA * sstep(0, 0.07, lt) * (1 - sstep(0.1, 0.55, lt));
    o.bob -= d * 0.11;
    o.legL += d * 0.32;
    o.legR += d * 0.32;
    o.kneeL -= d * 0.62;
    o.kneeR -= d * 0.62;
    o.lean -= d * 0.22;
    o.head += d * 0.14;
    o.armOut += d * 0.22;
    o.elbowL += d * 0.25;
    o.elbowR += d * 0.25;
    o.armL += d * 0.12;
    o.armR += d * 0.12;
  }
  // Now and then while standing: a look over one shoulder, then back.
  const it = S.idleT - 3.5;
  if (it > 0) {
    const n = Math.floor(it / 7.5), lc = it - n * 7.5;
    const env = sstep(0, 0.7, lc) * (1 - sstep(2.3, 3.1, lc));
    const dir = ((n + Math.floor(S.seed * 4)) & 1) ? 1 : -1;
    const k = env * (1 - S.move);
    o.headYaw += dir * 0.85 * k;
    o.twist += dir * 0.16 * k;
    o.hipYaw += dir * 0.04 * k;
    o.head -= 0.04 * k;
  }
}

// ---- social clips of a chatting pair (people v2) ---------------------------
// Both partners read the same clock: the chat's start (w.chat0, the chat
// time it began with) and the time left (w.timer), both stepped by the
// fixed-step logic, so a handshake meets in the middle. w.chatRole is 0 or
// 1; w.chatMate false (a lone talker) keeps to gestures that need nobody.
// Greeting (first 2.6 s): a handshake, a hug or a wave, picked by the pair.
// Middle: 6 s turns; the talker gestures (a point, a shrug, the old talking
// hand), the listener nods or laughs. Parting (last 2.4 s): a wave.
export const GREET_S = 2.6, PART_S = 2.4, TURN_S = 6;
const hash01 = (a, b) => {
  const v = Math.sin(a * 91.17 + b * 47.53) * 43758.5453;
  return v - Math.floor(v);
};
// An envelope 0..1..0 over [0, len]: up in `rise` s, down over the last `rise` s.
const env = (x, len, rise) => sstep(0, rise, x) * (1 - sstep(len - rise, len, x));

/** Which greeting a pair makes: 'shake', 'hug' or 'wave' (pure, the pair's own chat start). */
export function greetingOf(chat0) {
  const h = hash01(chat0, 3.7);
  return h < 0.45 ? 'shake' : h < 0.72 ? 'hug' : 'wave';
}

/** The gesture at chat time `e` (s since the start) for role `role`, 'talk', 'point', 'shrug', 'nod' or 'laugh'. */
export function turnGesture(chat0, e, role) {
  const turn = Math.floor(e / TURN_S);
  const talker = ((turn + role) & 1) === 0;
  const h = hash01(chat0 + turn * 1.3, role + 0.5);
  if (talker) return h < 0.45 ? 'talk' : h < 0.72 ? 'point' : 'shrug';
  return h < 0.6 ? 'nod' : 'laugh';
}

function shakePose(o, k, t) {
  // The right hand forward and in to the middle, pumping twice; a small step in.
  o.armR += (0.3 - o.armR) * k;
  o.elbowR += (0.85 - o.elbowR) * k;
  o.reachR += (0.48 - o.reachR) * k;
  o.shift += 0.06 * k;
  o.lean += -0.05 * k;
  o.elbowR += Math.sin(t * 11) * 0.12 * k * sstep(0.4, 0.9, k);
  o.head += 0.06 * k;
}
function hugPose(o, k, t) {
  // Step in, both arms forward and round the other's back, the head to one side.
  o.shift += 0.29 * k;
  o.armL += (1.1 - o.armL) * k;
  o.armR += (1.1 - o.armR) * k;
  o.armOut += (1.45 - o.armOut) * k;
  o.elbowL += (1.55 - o.elbowL) * k;
  o.elbowR += (1.55 - o.elbowR) * k;
  o.headYaw += (0.55 - o.headYaw) * k;
  o.head += 0.08 * k;
  o.lean += -0.06 * k;
  o.twist += Math.sin(t * 3.2) * 0.04 * k;
}
function wavePose(o, k, t) {
  // The right hand up beside the head, the forearm swinging side to side.
  o.armR += (2.2 - o.armR) * k;
  o.elbowR += (1.0 - o.elbowR) * k;
  o.reachR += (-0.55 + Math.sin(t * 9) * 0.4 - o.reachR) * k;
  o.head += -0.05 * k;
}
function pointPose(o, k) {
  // The right arm out toward something down the street, the head turned to it.
  // (An arm held level along the view cannot roll aside, so it points a
  // little down and rolls out: forward, out to the right, slightly down.)
  o.armR += (1.0 - o.armR) * k;
  o.elbowR += (0.1 - o.elbowR) * k;
  o.reachR += (-1.0 - o.reachR) * k;
  o.headYaw += (-0.55 - o.headYaw) * k;
  o.twist += -0.12 * k;
}
function shrugPose(o, k) {
  // Elbows in, forearms up and out, palms up; the shoulders rise.
  o.armL += (0.12 - o.armL) * k;
  o.armR += (0.12 - o.armR) * k;
  o.elbowL += (1.35 - o.elbowL) * k;
  o.elbowR += (1.35 - o.elbowR) * k;
  o.armOut += (0.32 - o.armOut) * k;
  o.reachR += -0.2 * k;
  o.breath += 3.5 * k;
  o.head += 0.06 * k;
  o.roll += 0.05 * k;
}
function laughPose(o, k, t) {
  // Lean back, the head up, a hand to the belly; the shoulders shake.
  o.lean += 0.12 * k;
  o.head += -0.22 * k;
  o.armL += (0.45 - o.armL) * k;
  o.elbowL += (1.5 - o.elbowL) * k;
  o.bob += Math.abs(Math.sin(t * 14)) * 0.012 * k;
  o.breath += Math.sin(t * 14) * 1.5 * k;
}
function nodPose(o, k, t) {
  o.head += (0.08 + Math.max(0, Math.sin(t * 4.2)) * 0.14) * k;
}

/** Layer the pair's social gesture over a chat pose `o` (weight `w8`, the chat blend). */
export function socialLayer(S, o, w8) {
  const e = S.chatE, rem = S.chatRem;
  if (!(e >= 0) || w8 <= 0) return o;
  const t = S.t;
  if (e < GREET_S) {
    const k = env(e, GREET_S, 0.55) * w8;
    const g = S.chatMate ? greetingOf(S.chat0) : 'wave';
    if (g === 'shake') shakePose(o, k, t);
    else if (g === 'hug') hugPose(o, k, t);
    else wavePose(o, k, t);
    return o;
  }
  if (rem < PART_S) {
    wavePose(o, env(PART_S - rem, PART_S, 0.5) * w8, t);
    return o;
  }
  const into = (e - GREET_S) % TURN_S;
  const k = env(into, TURN_S, 0.7) * w8;
  const g = turnGesture(S.chat0, e - GREET_S, S.chatRole);
  if (g === 'point') pointPose(o, k);
  else if (g === 'shrug') shrugPose(o, env(into, 2.2, 0.5) * w8);
  else if (g === 'laugh') laughPose(o, env(into, 2.6, 0.5) * w8, t);
  else if (g === 'nod') nodPose(o, k, t);
  return o; // 'talk': the chat clip's own hand
}

const TMP = makePose();

/** The blended pose of state `S`, written into `out`. */
export function poseOf(S, out) {
  if (S.hero) return heroPoseOf(S, out);
  if (S.chat > 0.5) chatClip(S.t, S.seed, out);
  else if (S.wait > 0.5) waitClip(S.t, S.seed, out);
  else idleClip(S.t, S.seed, out);
  if (S.chat > 0.01 && S.chat <= 0.5) blendPose(out, out, chatClip(S.t, S.seed, TMP), S.chat);
  else if (S.chat > 0.5 && S.chat < 0.99) blendPose(out, idleClip(S.t, S.seed, TMP), out, S.chat);
  if (S.social && S.chat > 0.01) socialLayer(S, out, S.chat);
  if (S.wait > 0.01 && S.wait <= 0.5 && S.chat <= 0.5) blendPose(out, out, waitClip(S.t, S.seed, TMP), S.wait);
  if (S.move > 0.01) {
    walkClip(S.phase, TMP);
    if (S.gait) gaitLayer(S.gait, S.phase, TMP);
    if (S.run > 0.01) {
      // Blend walk into run inside TMP without a third pose: run is written
      // into `RUN` and mixed key by key.
      runClip(S.phase, RUN);
      blendPose(TMP, TMP, RUN, S.run);
    }
    blendPose(out, out, TMP, S.move);
  }
  if (peopleV2()) vibeLayer(S, out);
  if (S.sit > 0.01) blendPose(out, out, sitClip(S.t, S.seed, TMP), S.sit);
  if (S.getin > 0.01) blendPose(out, out, getinClip(S.t, S.seed, TMP), S.getin);
  return out;
}
const RUN = makePose();

// ---- street life: phones, selfies, a dance at the curb -----------------------------
// Pure pose layers over the clips, chosen by the person's seed and the
// phone in their hand: no rule of the sidewalk changes.
const mixKey = (o, key, v, k) => { o[key] += (v - o[key]) * k; };

/** Scrolling: the phone held up in front of the chest, the head down to it. */
export function scrollLayer(o, k, t, seed) {
  const thumb = Math.sin(t * 5.1 + seed * TAU) > 0.6 ? 0.03 : 0;
  mixKey(o, 'armR', 0.42, k);
  mixKey(o, 'elbowR', 1.6 + thumb, k);
  mixKey(o, 'reachR', 0.5, k);
  mixKey(o, 'head', -0.34, k);
  mixKey(o, 'headYaw', 0.05, k);
  return o;
}

/** A selfie: the phone at arm's length and high, the head tipped, the other hand up by the shoulder. */
export function selfieLayer(o, k, t, seed) {
  const sway = Math.sin(t * 1.3 + seed * TAU);
  mixKey(o, 'armR', 1.25 + sway * 0.05, k);
  mixKey(o, 'elbowR', 0.35, k);
  mixKey(o, 'reachR', 0.18, k);
  mixKey(o, 'armL', 0.35, k);
  mixKey(o, 'elbowL', 2.2, k);
  mixKey(o, 'armOut', 0.2, k);
  mixKey(o, 'head', 0.1, k);
  mixKey(o, 'roll', 0.07 + sway * 0.03, k);
  mixKey(o, 'headYaw', 0.12, k);
  mixKey(o, 'lean', -0.05, k);
  return o;
}

/** A short dance on the spot: a bounce on the beat, hips and shoulders against each other, arms pumping in turn. */
export function danceLayer(o, k, t, seed) {
  const b = t * 6.4 + seed * TAU; // two beats a second
  const beat = Math.abs(Math.sin(b * 0.5)), side = Math.sin(b * 0.25);
  const move = Math.sin(t * 0.37 + seed * 9) > 0 ? 1 : 0; // two moves, swapped every few seconds
  mixKey(o, 'bob', -0.035 * beat, k);
  mixKey(o, 'kneeL', -0.12 - 0.3 * beat * (side > 0 ? 1 : 0.5), k);
  mixKey(o, 'kneeR', -0.12 - 0.3 * beat * (side > 0 ? 0.5 : 1), k);
  mixKey(o, 'legL', 0.1 * beat, k);
  mixKey(o, 'legR', 0.1 * beat, k);
  mixKey(o, 'hipYaw', side * 0.3, k);
  mixKey(o, 'twist', -side * 0.25, k);
  mixKey(o, 'roll', side * 0.07, k);
  mixKey(o, 'shift', side * 0.03, k);
  if (move) {
    // Arms pumping in turn, elbows bent.
    mixKey(o, 'armL', 0.5 + 0.45 * Math.sin(b * 0.5), k);
    mixKey(o, 'armR', 0.5 - 0.45 * Math.sin(b * 0.5), k);
    mixKey(o, 'elbowL', 1.5, k);
    mixKey(o, 'elbowR', 1.5, k);
    mixKey(o, 'armOut', 0.22, k);
  } else {
    // Both hands up, waving side to side.
    mixKey(o, 'armL', 2.3 + side * 0.25, k);
    mixKey(o, 'armR', 2.3 - side * 0.25, k);
    mixKey(o, 'elbowL', 0.5 + 0.3 * beat, k);
    mixKey(o, 'elbowR', 0.5 + 0.3 * beat, k);
    mixKey(o, 'armOut', 0.3 + side * 0.1, k);
  }
  mixKey(o, 'head', 0.06 * beat, k);
  return o;
}

/** What a seed does while waiting, without a phone: one person in three dances. */
export const dancer = (seed) => (seed * 7.31) % 1 < 0.34;

export function vibeLayer(S, o) {
  if (S.hero || S.sit > 0.3 || S.getin > 0.01) return o;
  const calm = 1 - S.run;
  if (S.phone) {
    // Walking with the phone up; at the curb a selfie every dozen seconds.
    const cyc = (S.t + S.seed * 12) % 12;
    const selfie = S.wait * (1 - S.move) * sstep(0, 0.6, cyc - 6) * (1 - sstep(0, 0.6, cyc - 10.5));
    const scroll = Math.max(S.move * calm * (S.seed > 0.35 ? 1 : 0), S.wait) * (1 - selfie) * (1 - S.chat);
    if (scroll > 0.01) scrollLayer(o, scroll, S.t, S.seed);
    if (selfie > 0.01) selfieLayer(o, selfie, S.t, S.seed);
  } else if (dancer(S.seed)) {
    const k = S.wait * (1 - S.move);
    if (k > 0.01) danceLayer(o, k, S.t, S.seed);
  }
  return o;
}

function heroPoseOf(S, out) {
  heroIdleClip(S.t, S.seed, out);
  if (S.move > 0.01) {
    heroWalkClip(S.phase, TMP);
    if (S.run > 0.01) {
      heroRunClip(S.phase, RUN);
      blendPose(TMP, TMP, RUN, S.run);
    }
    // Eased in: the stride grows from the stance instead of snapping to it.
    const m = S.move * S.move * (3 - 2 * S.move);
    blendPose(out, out, TMP, m);
  }
  if (S.sit > 0.01) blendPose(out, out, sitClip(S.t, S.seed, TMP), S.sit);
  if (S.getin > 0.01) blendPose(out, out, getinClip(S.t, S.seed, TMP), S.getin);
  heroLayer(S, out);
  if (S.eye) eyeLayer(S, out);
  return out;
}

/**
 * The hero's pose as its own eyes see it: the view is level and about 50
 * degrees tall, so hands that swing at the hips never enter it. Moving, the
 * forearms carry higher and further forward (a jog's guard), more at a run,
 * so the hands pump at the bottom of the view; the chest stays upright (the
 * eye does not lean) and the head's own turns are dropped (the look is the
 * player's).
 */
export function eyeLayer(S, o) {
  const m = S.move * (0.55 + 0.45 * S.run);
  o.armL += 0.16 * m;
  o.armR += 0.16 * m;
  o.elbowL += (1.6 - o.elbowL) * 0.6 * m;
  o.elbowR += (1.6 - o.elbowR) * 0.6 * m;
  o.armOut += 0.05 * m;
  o.lean *= 0.35;
  o.twist *= 0.5;
  o.bank *= 0.4;
  o.head = 0;
  o.headYaw = 0;
  return o;
}
