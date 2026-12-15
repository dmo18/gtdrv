// Fixed-step game loop: the simulation always advances in equal slices
// (60 per second) regardless of how fast the screen draws.
import { createErrorLog, consoleLog } from './errorlog.js';

export const STEP = 1 / 60;

// `getScale` (optional) returns the game's time scale: real time is scaled
// before it is added to the accumulator, so each step is still STEP long.
// hold(frames): a kill freeze (REVAMP 6.7). For that many drawn frames the
// loop runs no simulation steps and adds no time; the world simply stops,
// then carries on from the same step (no wall clock reaches the logic).
export const HOLD_MAX = 4;
// MAX_STEPS: the most simulation a single drawn frame may show (0.17.1
// glitch hunt). A frame that took longer than MAX_STEPS steps (50 ms: a
// collection, a busy step) runs MAX_STEPS steps and the rest of its time
// is dropped: the game runs slow for that one frame instead of the whole
// street jumping by the full length of the hitch on the next picture (at
// 40 mph a hitch of 83 ms or more moved everything 4.9 ft at once with the
// old limit of 5 steps; it is 2.9 to 3.9 ft now). A phone that draws 20
// pictures a second or more loses no time at all.
export const MAX_STEPS = 3;
// STEP_BUDGET: the time the steps of one frame may take (s) before the
// next would be left for later (0.54.3, the owner's High tier report: 13
// ms steps and a 25 ms draw made 65 ms frames, each asking for three steps
// again, 15 fps that never recovered). A step that would take the frame's
// steps past it (by the last step's own time) waits, and its time is
// dropped like the cap's. At least one step a frame always runs; ordinary
// steps (1 to 4 ms) never meet it.
export const STEP_BUDGET = 0.03;
const KEEP = 0.999999; // of a step, kept when the cap cuts a frame
// errors (optional): a createErrorLog to report to. A step or a draw that
// throws is caught here, reported once per distinct message, and the loop
// keeps going: the step still counts (the clock never stalls or repeats),
// and the next frame is requested before any work, so one bad frame never
// stops the game.
// getPace: the shortest time between two drawn frames (s), or 0 to draw on
// every refresh. On a 120 Hz screen a 1/60 pace draws every other refresh
// (60 pictures a second, about half the GPU work and heat; the simulation
// runs at 60 steps a second anyway). A refresh is skipped only while the
// time since the last drawn frame is short of the pace by more than 0.6
// of a refresh, so 60 and 90 Hz screens still draw every refresh and
// 144 Hz draws 72.
export function createLoop({ fixedUpdate, render, maxSteps = MAX_STEPS, getScale = null, errors = null, getPace = null, stepBudget = STEP_BUDGET, clock = null }) {
  const nowS = clock || (() => performance.now() / 1000);
  const errs = errors || createErrorLog({ log: consoleLog });
  const safeStep = () => {
    try {
      fixedUpdate(STEP);
    } catch (e) {
      errs.report('step', e);
    }
  };
  const safeRender = (alpha, dt) => {
    try {
      render(alpha, dt);
    } catch (e) {
      errs.report('draw', e);
    }
  };
  let acc = 0;
  let held = 0;
  let last = 0;
  let running = false;
  let raf = 0;
  // (The refresh interval, smoothed from the callbacks' own times.)
  let lastCall = 0, vsync = 0;
  function frame(nowMs) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const now = nowMs / 1000;
    // A frame stamped before the last one (a WebView whose first frame time
    // is behind performance.now() at start(), by up to 49 s on the Android
    // emulator, Play Lab round 2) starts the count again from it: before,
    // its negative dt went into the accumulator and no step ran until slow
    // frames had paid it back, 0.25 s each (simulation time stuck at 0 for
    // 150 frames while the game drew). No time is invented.
    if (now < last) last = now;
    const pace = getPace ? getPace() : 0;
    if (pace > 0) {
      const iv = now - lastCall;
      lastCall = now;
      if (iv > 0.002 && iv < 0.05) vsync = vsync > 0 ? vsync + (iv - vsync) * 0.1 : iv;
      if (vsync > 0 && now - last < pace - vsync * 0.6) return;
    }
    let dt = now - last;
    last = now;
    if (dt > 0.25) dt = 0.25;
    if (held > 0) {
      held--;
      safeRender(acc / STEP, dt);
      return;
    }
    let scale = getScale ? getScale() : 1;
    if (!(scale > 0)) scale = 1;
    acc += dt * scale;
    let steps = 0;
    const t0 = stepBudget > 0 ? nowS() : 0;
    let tPrev = t0;
    while (acc >= STEP && steps < maxSteps) {
      if (steps > 0 && stepBudget > 0) {
        const t = nowS();
        if (t - t0 + (t - tPrev) > stepBudget) break;
        tPrev = t;
      }
      safeStep();
      acc -= STEP;
      steps++;
    }
    // Only the time over the cap is dropped: just under one step stays, so
    // frames of exactly maxSteps steps (a steady 20 pictures a second,
    // whose remainder wanders round a whole step) lose nothing.
    if (acc >= STEP) acc = STEP * KEEP;
    safeRender(acc / STEP, dt);
  }
  return {
    start() {
      if (running) return;
      running = true;
      last = lastCall = performance.now() / 1000;
      raf = requestAnimationFrame(frame);
    },
    stop() {
      running = false;
      cancelAnimationFrame(raf);
    },
    get running() {
      return running;
    },
    // Freeze the simulation for n drawn frames (never stacked past HOLD_MAX).
    hold(n) {
      const k = Math.max(0, Math.min(HOLD_MAX, n | 0));
      if (k > held) held = k;
      return held;
    },
    get held() {
      return held;
    },
    errors: errs,
  };
}
