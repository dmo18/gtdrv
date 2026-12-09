// The guided start (owner, feel interview: "a guided intro that is also a
// first-minute highlight reel, skippable, quiet start"). After Play, about 20
// s of short cinematic shots over South Beach (Ocean Drive, the beach, the
// strip's skyline) cut with three one-line prompts (drive, find a store with
// the pin, open the map), then the camera settles behind the car and the
// player is in control. A visible SKIP ends it at once (a short blend).
//
// Pure timeline: no three.js, no DOM, no wall clock, no allocation per step.
// Shots are written relative to where the player starts (f: along the start
// heading, r: to its right, h: height in m), so any street works; only the
// maps listed in REEL_MAPS have shots (the Ocean Drive start of the Beach and
// South Beach). The only randomness is a small hand-held sway, seeded.
import { createRng } from './rng.js';

export const REEL_MAPS = ['south-beach', 'miami-beach'];
export const SHOT_S = 5.5; // s of one shot
export const BLEND_S = 3.5; // s from the last shot to the chase camera (the HUD is back, the player may drive)
export const SKIP_BLEND_S = 1; // s of the blend after SKIP
// The quick start (0.26.0, owner rule "driving almost immediately"): one short
// swoop down to the car with the HUD and controls already up; GAS or a steer
// ends it at once. Used for every new game.
export const QUICK_SHOT_S = 2.5;
export const QUICK_BLEND_S = 1.2;
export const QUICK_SKIP_BLEND_S = 0.6;
// From the title (0.33: no cut at Play): the quick start leaves from the
// title camera's last pose and blends straight down to the car, longer the
// farther the title camera was (the dusk tour flies up to ~270 m out).
export const FROM_BLEND_MIN_S = 1.1;
export const FROM_BLEND_MAX_S = 1.9;
export const FROM_BLEND_FAR_M = 260; // at this distance or more: the longest blend
export const fromBlendS = (dist) => FROM_BLEND_MIN_S + (FROM_BLEND_MAX_S - FROM_BLEND_MIN_S) * Math.max(0, Math.min(1, dist / FROM_BLEND_FAR_M));
export const FROM_ARC_MAX_M = 9; // the blend from the title rises over the park palms, never through them
export const DRIVE_SKIP_THROTTLE = 0.2; // input that ends a quick start
export const DRIVE_SKIP_STEER = 0.35;
export const MIN_H = 1.6; // m: the camera never goes lower
export const PROMPT_MAX_CHARS = 30; // fits the narrowest hint row, as the tutorial's lines

// Facing south on Ocean Drive: right is west (the bay and downtown), left the
// beach and the sea; north is -f. c0 to c1: the camera, l0 to l1: where it
// looks, each [f, r, h].
export const SHOTS = [
  { name: 'Ocean Drive', c0: [-16, 2.5, 1.7], c1: [-5, 2.5, 2.0], l0: [30, -2, 6], l1: [34, -3, 5], fov0: 64, fov1: 56 },
  { name: 'the beach', c0: [-4, -9, 2.4], c1: [14, -9, 2.8], l0: [20, -70, 1.5], l1: [34, -70, 3], fov0: 58, fov1: 62 },
  { name: 'the skyline', c0: [-6, 5, 4], c1: [-6, 5, 30], l0: [-120, 20, 14], l1: [-220, 30, 40], fov0: 60, fov1: 68 },
];
export const REEL_S = SHOT_S * SHOTS.length + BLEND_S; // 20 s all told
// One line each, shown inside its window (s from the start of the reel).
export const PROMPTS = [
  { t0: 0.8, t1: 5.0, text: 'Hold GAS to drive.' },
  { t0: 6.3, t1: 10.5, text: 'Follow the pin to a store.' },
  { t0: 11.8, t1: 16.0, text: 'Open the map, top left.' },
];

export const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
export const hasReel = (mapId) => REEL_MAPS.indexOf(mapId) >= 0;

// Pose of `shot` at k (0..1) for a start at (x, z) heading `hd`, into `out`
// ({ x, y, z, lx, ly, lz, fov }). Returns out.
export function shotPose(shot, x, z, hd, k, out) {
  const fx = Math.cos(hd), fz = Math.sin(hd);
  const rx = -fz, rz = fx; // right of the heading
  const s = smooth(k);
  const a = shot.c0, b = shot.c1, la = shot.l0, lb = shot.l1;
  const cf = a[0] + (b[0] - a[0]) * s, cr = a[1] + (b[1] - a[1]) * s;
  const lf = la[0] + (lb[0] - la[0]) * s, lr = la[1] + (lb[1] - la[1]) * s;
  out.x = x + fx * cf + rx * cr;
  out.z = z + fz * cf + rz * cr;
  out.y = Math.max(MIN_H, a[2] + (b[2] - a[2]) * s);
  out.lx = x + fx * lf + rx * lr;
  out.lz = z + fz * lf + rz * lr;
  out.ly = la[2] + (lb[2] - la[2]) * s;
  out.fov = shot.fov0 + (shot.fov1 - shot.fov0) * s;
  return out;
}

export function createIntroReel(opts = {}) {
  const rng = createRng(opts.seed || 1);
  const pose = { x: 0, y: 0, z: 0, lx: 0, ly: 0, lz: 0, fov: 60 };
  const last = { x: 0, y: 0, z: 0, lx: 0, ly: 0, lz: 0, fov: 60 }; // the pose the blend leaves from
  let END = SHOT_S * SHOTS.length;
  let shotS = SHOT_S, endBlend = BLEND_S, skipBlend = SKIP_BLEND_S, quick = false;
  let phase = 'off'; // 'off' | 'shots' | 'blend'
  let t = 0, blendT = 0, blendLen = BLEND_S, blendRate = 1, arcH = 0; // rate > 1: SKIP hurries a blend along (no jump)
  let px = 0, pz = 0, hd = 0;
  let sway = 0, swayV = 0; // hand-held: a slow wander of the camera height (m)
  let skipped = false, promptNo = -1, shotNo = -1;
  let onEnd = null, onBlend = null, onShot = null;

  function compute() {
    if (phase !== 'shots') return;
    let i = Math.floor(t / shotS);
    if (i > SHOTS.length - 1) i = SHOTS.length - 1;
    shotPose(SHOTS[i], px, pz, hd, (t - i * shotS) / shotS, pose);
    pose.y += sway;
    pose.ly += sway * 0.5;
  }
  function toBlend(len) {
    compute();
    Object.assign(last, pose);
    phase = 'blend';
    blendT = 0;
    blendLen = len;
    blendRate = 1;
    arcH = 0;
    promptNo = -1;
    if (onBlend) onBlend(skipped);
  }
  return {
    get active() { return phase !== 'off'; },
    get phase() { return phase; },
    get t() { return t; },
    get skipped() { return skipped; },
    get shot() { return phase === 'shots' ? Math.min(SHOTS.length - 1, Math.floor(t / shotS)) : -1; },
    /** True for the quick start (one short swoop, ended by driving). */
    get quick() { return quick; },
    /** Index of the prompt to show now, -1 for none. */
    get prompt() { return promptNo; },
    get blendK() { return phase === 'blend' ? smooth(blendT / blendLen) : 0; },
    /** The look point leads the position a little: the car is framed before the camera lands. */
    /** Height (m) added over the straight blend line: an arc, 0 at both ends. */
    get blendArc() { if (phase !== 'blend' || !(arcH > 0)) return 0; const k = smooth(blendT / blendLen); return arcH * 4 * k * (1 - k); },
    get blendLookK() { return phase === 'blend' ? smooth(blendT / (blendLen * 0.8)) : 0; },
    get from() { return last; },
    get pose() { return pose; },
    onEnd(fn) { onEnd = fn; },
    onBlend(fn) { onBlend = fn; },
    onShot(fn) { onShot = fn; },
    /**
     * Begin at the player's start pose; `shots`: only the first so many (the cold open plays the best one).
     * `isQuick`: the quick start (one shot of QUICK_SHOT_S, shorter blends, `drive()` ends it).
     * `from` (quick only): the title camera's pose ({ x, y, z, lx, ly, lz, fov }); the swoop is
     * skipped and the camera blends from there straight to the car (no cut at Play).
     */
    start(x, z, heading, shots = SHOTS.length, isQuick = false, from = null) {
      quick = !!isQuick;
      shotS = quick ? QUICK_SHOT_S : SHOT_S;
      endBlend = quick ? QUICK_BLEND_S : BLEND_S;
      skipBlend = quick ? QUICK_SKIP_BLEND_S : SKIP_BLEND_S;
      if (quick) shots = 1;
      END = shotS * Math.max(1, Math.min(SHOTS.length, Math.floor(shots) || SHOTS.length));
      px = x;
      pz = z;
      hd = heading;
      phase = 'shots';
      t = 0;
      blendT = 0;
      blendRate = 1;
      arcH = 0;
      sway = 0;
      swayV = 0;
      skipped = false;
      promptNo = -1;
      shotNo = -1;
      compute();
      if (quick && from) {
        Object.assign(last, from);
        const d = Math.hypot(from.x - x, from.y - 2.5, from.z - z);
        phase = 'blend';
        blendLen = fromBlendS(d);
        arcH = Math.min(FROM_ARC_MAX_M, d * 0.05);
        if (onBlend) onBlend(skipped);
      }
      return true;
    },
    /** SKIP: the shots end now and the camera blends back in SKIP_BLEND_S. */
    skip() {
      if (phase === 'off') return false;
      skipped = true;
      if (phase === 'shots') toBlend(skipBlend);
      else if (blendLen - blendT > skipBlend * blendRate) blendRate = (blendLen - blendT) / skipBlend;
      return true;
    },
    /** The player's drive input this step: in a quick start, GAS or a real steer ends the swoop. */
    drive(throttle, steer) {
      if (!quick || phase === 'off' || skipped) return false;
      if (throttle > DRIVE_SKIP_THROTTLE || steer > DRIVE_SKIP_STEER || steer < -DRIVE_SKIP_STEER) return this.skip();
      return false;
    },
    /** One fixed step (1/60 s). */
    step(dt) {
      if (phase === 'off') return;
      t += dt;
      if (phase === 'shots') {
        swayV += (rng.next() - 0.5) * 0.02 - sway * 0.01 - swayV * 0.02;
        sway += swayV * dt * 8;
        if (t >= END) {
          t = END;
          toBlend(endBlend);
          return;
        }
        const sh = Math.floor(t / shotS);
        if (sh !== shotNo) {
          shotNo = sh;
          if (onShot) onShot(sh);
        }
        let pn = -1;
        // The quick start shows no reel line: the HUD's own tutorial line is up.
        if (!quick) for (let i = 0; i < PROMPTS.length; i++) if (t >= PROMPTS[i].t0 && t < PROMPTS[i].t1 && PROMPTS[i].t1 <= END) pn = i;
        promptNo = pn;
        compute();
        return;
      }
      blendT += dt * blendRate;
      if (blendT >= blendLen) {
        phase = 'off';
        if (onEnd) onEnd(skipped);
      }
    },
  };
}
