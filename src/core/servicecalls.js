// Service calls (fine-tuning plan items 3.2 to 3.4; owner, 2026-12-13: "you
// need to be able to use tow trucks and actually tow things. You have
// garbage trucks that do nothing. You have fire trucks that don't really do
// much"). Sit in a tow truck, a garbage truck or a fire truck for a few
// seconds and dispatch gives a call:
//
//   Tow call    a stalled car at a curb 180 to 450 m away: back up to it,
//               HOOK it, bring it to the tow lot.
//   Trash run   empty BINS curb bins (the GPS points at the nearest full
//               one), then the works yard.
//   Fire call   a car on fire 250 to 600 m away: it smolders until the
//               truck is close, then burns; hose it down with WATER before
//               it goes up.
//
// Pure rules: no three.js, no DOM, no clock, no randomness (the system
// passes in what its own createRng stream picked). Nothing allocates per step.

export const CALL_SEED = 61313; // the calls' own createRng stream
export const CALL_FOR = { towtruck: 'tow', garbage: 'trash', firetruck: 'fire' };
export const CALL_NAMES = { tow: 'Tow call', trash: 'Trash run', fire: 'Fire call' };
export const CALL_WAIT = 3; // s in the truck with no call before dispatch gives one
export const CALL_COOL = 6; // s after a call ends before the next
export const OUT_LIMIT = 10; // s out of the truck before the call is dropped
export const TOW_MIN_M = 180, TOW_MAX_M = 450;
export const FIRE_MIN_M = 250, FIRE_MAX_M = 600;
export const FIRE_HOLD_M = 45; // m: the fire waits (smolders) until the truck is this close
export const BINS = 4; // bins a trash run asks for
export const BIN_LOOK_M = 400; // m: how far the GPS looks for the next full bin
export const LIMITS = { tow: 210, trash: 240, fire: 150 }; // s for the whole call
export const PAY = { tow: 700, trash: 600, fire: 800 }; // points, plus the time bonus
export const TIME_BONUS = 4; // points per second left

export const DISPATCH = {
  tow: 'Dispatch: a car stalled nearby. Tow it in.',
  trash: 'Dispatch: four bins are full. Go.',
  fire: 'Dispatch: car fire! Lights on, go.',
};
export const STAGE_LINES = {
  tow: ['Hook the stalled car', 'Tow it to the tow lot'],
  trash: ['Empty the full bins', 'Dump it at the works yard'],
  fire: ['Put out the car fire'],
};
export const DONE_LINE = { tow: 'Towed in. Nice work.', trash: 'Route done. Smells great.', fire: 'Fire out. Hero stuff.' };
export const FAIL_LINE = { time: 'Too slow. Call closed.', left: 'You left the truck. Call dropped.', boom: 'It went up! Faster next time.', lost: 'The car is gone. Call closed.' };

/** A call's state (one, reused by the system). */
export function createCall() {
  return { on: false, kind: '', stage: 0, t: 0, limit: 0, bins: 0, outT: 0, result: '', pay: 0 };
}
export function startCall(run, kind) {
  run.on = true;
  run.kind = kind;
  run.stage = 0;
  run.t = 0;
  run.limit = LIMITS[kind] || 180;
  run.bins = 0;
  run.outT = 0;
  run.result = '';
  run.pay = 0;
  return run;
}

/** The facts a call step reads (one, reused). */
export function createCallFacts() {
  return {
    inTruck: true, // the player sits in the right kind of truck
    hooked: false, // tow: the stalled car is on the hook
    handedIn: false, // tow: the car was handed in at the lot; trash: the load was dumped
    binsDone: 0, // trash: bins emptied since the call started
    doused: false, // fire: the car was put out
    gone: false, // the call's car is gone (wrecked, removed) without being done
  };
}

/** Pay for a call finished with `left` s on its clock. */
export const callPay = (kind, left) => (PAY[kind] || 0) + Math.max(0, Math.floor(left || 0)) * TIME_BONUS;

/**
 * One fixed step of the running call. Returns '' (running), 'done' (run.pay
 * holds the points) or 'failed' (run.result says why: a FAIL_LINE key).
 */
export function stepCall(run, f, dt) {
  if (!run.on) return '';
  run.t += dt;
  run.outT = f.inTruck ? 0 : run.outT + dt;
  const k = run.kind;
  let done = false;
  if (k === 'tow') {
    if (run.stage === 0 && f.hooked) run.stage = 1;
    else if (run.stage === 1 && !f.hooked && !f.handedIn) run.stage = 0; // dropped on the way
    done = f.handedIn;
    if (!done && f.gone) return fail(run, 'lost');
  } else if (k === 'trash') {
    run.bins = Math.min(BINS, f.binsDone);
    if (run.stage === 0 && run.bins >= BINS) run.stage = 1;
    done = run.stage === 1 && f.handedIn;
  } else if (k === 'fire') {
    done = f.doused;
    if (!done && f.gone) return fail(run, 'boom');
  }
  if (done) {
    run.on = false;
    run.result = 'done';
    run.pay = callPay(k, run.limit - run.t);
    return 'done';
  }
  if (run.outT >= OUT_LIMIT) return fail(run, 'left');
  if (run.t >= run.limit) return fail(run, 'time');
  return '';
}
function fail(run, why) {
  run.on = false;
  run.result = why;
  run.pay = 0;
  return 'failed';
}

/** The strip line: "Tow call: Hook the stalled car · 2:41". */
export function callLine(run) {
  if (!run.on) return '';
  const lines = STAGE_LINES[run.kind] || [''];
  let text = lines[Math.min(run.stage, lines.length - 1)];
  if (run.kind === 'trash' && run.stage === 0) text += ' ' + run.bins + '/' + BINS;
  const left = Math.max(0, Math.ceil(run.limit - run.t));
  const m = Math.floor(left / 60), s = left % 60;
  return text + ' · ' + m + ':' + (s < 10 ? '0' : '') + s;
}
