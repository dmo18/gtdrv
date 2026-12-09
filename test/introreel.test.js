// The guided start (core/introreel.js, systems/introreel.js, ui/introreel.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  createIntroReel, SHOTS, PROMPTS, REEL_S, SHOT_S, BLEND_S, SKIP_BLEND_S, MIN_H, PROMPT_MAX_CHARS, hasReel, shotPose,
} from '../src/core/introreel.js';
import { createIntroReelSystem } from '../src/systems/introreel.js';
import { createReelUi, SKIP_MIN_PX } from '../src/ui/introreel.js';
import { DEFAULT_REGION } from '../src/world/regions.js';
import { quietLeft, QUIET_S, QUIET_HOLD_S } from '../src/core/quietstart.js';

const DT = 1 / 60;
const run = (r, s, cb) => {
  for (let i = 0, n = Math.round(s * 60); i < n && r.active; i++) {
    r.step(DT);
    if (cb) cb(r);
  }
};

test('the reel is 15 to 25 s, three shots, three prompts', () => {
  assert.ok(REEL_S >= 15 && REEL_S <= 25, `reel ${REEL_S} s`);
  assert.equal(SHOTS.length, 3);
  assert.equal(PROMPTS.length, 3);
  const r = createIntroReel({ seed: 1 });
  r.start(4958, -124, 1.766);
  let steps = 0;
  while (r.active && steps < 60 * 40) { r.step(DT); steps++; }
  assert.ok(!r.active);
  assert.ok(Math.abs(steps * DT - REEL_S) < 0.1, `ran ${steps * DT} s`);
});

test('prompts: drive, store pin, map; one line each, in order, never overlapping', () => {
  assert.match(PROMPTS[0].text, /GAS|drive/i);
  assert.match(PROMPTS[1].text, /pin/i);
  assert.match(PROMPTS[1].text, /store/i);
  assert.match(PROMPTS[2].text, /map/i);
  for (let i = 0; i < PROMPTS.length; i++) {
    const p = PROMPTS[i];
    assert.ok(p.text.length <= PROMPT_MAX_CHARS, p.text);
    assert.ok(p.text.split(/\s+/).length <= 9, p.text);
    assert.ok(!/[–—]/.test(p.text));
    assert.ok(p.t1 > p.t0 && p.t1 - p.t0 >= 3 && p.t1 - p.t0 <= 6, 'readable but short');
    if (i > 0) assert.ok(p.t0 >= PROMPTS[i - 1].t1, 'one line at a time');
    assert.ok(p.t1 <= SHOT_S * SHOTS.length);
    // each prompt sits inside one shot (a cut does not slice a line)
    assert.equal(Math.floor(p.t0 / SHOT_S), Math.floor((p.t1 - 1e-6) / SHOT_S), `prompt ${i} crosses a cut`);
  }
  const r = createIntroReel({ seed: 1 });
  r.start(0, 0, 0);
  const seen = [];
  run(r, REEL_S, (x) => { if (x.prompt >= 0 && seen[seen.length - 1] !== x.prompt) seen.push(x.prompt); });
  assert.deepEqual(seen, [0, 1, 2]);
});

test('cuts: three shots in a row, the camera stays above the ground and moves', () => {
  const r = createIntroReel({ seed: 3 });
  r.start(4958, -124, 1.766);
  const shots = [];
  r.onShot((i) => shots.push(i));
  let minY = Infinity;
  run(r, SHOT_S * 3, (x) => {
    if (x.phase === 'shots') minY = Math.min(minY, x.pose.y);
  });
  assert.deepEqual(shots, [0, 1, 2]);
  assert.ok(minY >= MIN_H - 0.5, `camera low point ${minY}`);
  for (const s of SHOTS) {
    const a = shotPose(s, 0, 0, 0, 0, {}), b = shotPose(s, 0, 0, 0, 1, {});
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > 5, `${s.name} moves`);
    assert.ok(a.y >= MIN_H && b.y >= MIN_H);
  }
});

test('shots follow the start heading (relative, not fixed to one street)', () => {
  const a = shotPose(SHOTS[0], 100, 100, 0, 0, {}), b = shotPose(SHOTS[0], 100, 100, Math.PI / 2, 0, {});
  // heading 0 (east): camera behind is to the west; heading 90 deg (south): to the north
  assert.ok(a.x < 100 && Math.abs(a.z - 100) < 3);
  assert.ok(b.z < 100 && Math.abs(b.x - 100) < 3);
});

test('deterministic: same seed same poses, no wall clock', () => {
  const sample = (seed) => {
    const r = createIntroReel({ seed });
    r.start(10, 20, 1.2);
    const out = [];
    run(r, REEL_S, (x) => { if (x.phase === 'shots') out.push(x.pose.y, x.pose.x); });
    return out;
  };
  assert.deepEqual(sample(5), sample(5));
  assert.notDeepEqual(sample(5), sample(6));
  const src = readFileSync(new URL('../src/core/introreel.js', import.meta.url), 'utf8');
  assert.ok(!/Date\.now|performance\.now|Math\.random|document|window/.test(src.replace(/\/\/.*$/gm, '')));
});

test('SKIP ends it in at most one second, once', () => {
  const r = createIntroReel({ seed: 1 });
  let ends = 0, blends = 0;
  r.onEnd((skipped) => { ends++; assert.equal(skipped, true); });
  r.onBlend(() => blends++);
  r.start(0, 0, 0);
  run(r, 2.2);
  assert.equal(r.phase, 'shots');
  assert.ok(r.skip());
  assert.equal(r.phase, 'blend');
  run(r, SKIP_BLEND_S + 0.1);
  assert.ok(!r.active);
  assert.equal(ends, 1);
  assert.equal(blends, 1);
  assert.equal(r.skip(), false, 'nothing to skip after the end');
  // skip during the final blend shortens it too
  const q = createIntroReel({ seed: 1 });
  q.start(0, 0, 0);
  run(q, SHOT_S * 3 + 0.5);
  assert.equal(q.phase, 'blend');
  q.skip();
  run(q, SKIP_BLEND_S + 0.1);
  assert.ok(!q.active);
});

test('ordinary end: the blend lasts BLEND_S, the camera ends on the chase pose (k from 0 to 1)', () => {
  const r = createIntroReel({ seed: 1 });
  r.start(0, 0, 0);
  run(r, SHOT_S * 3 + DT * 2);
  assert.equal(r.phase, 'blend');
  assert.ok(r.blendK < 0.01);
  run(r, BLEND_S / 2);
  assert.ok(r.blendK > 0.3 && r.blendK < 0.7);
  run(r, BLEND_S);
  assert.equal(r.phase, 'off');
});

test('no allocation per step: the poses are the same two objects', () => {
  const r = createIntroReel({ seed: 1 });
  r.start(0, 0, 0);
  const p = r.pose, f = r.from;
  run(r, REEL_S);
  assert.equal(r.pose, p);
  assert.equal(r.from, f);
});

test('the shots are for the Ocean Drive start only', () => {
  assert.ok(hasReel(DEFAULT_REGION));
  assert.ok(hasReel('miami-beach'));
  assert.ok(!hasReel('miami-downtown'));
  assert.ok(!hasReel(undefined));
});

function fakeGame(mapId) {
  const emitted = [];
  const g = {
    city: { mapId },
    player: { x: 4958, z: -124, heading: 1.766 },
    events: { emit: (n) => emitted.push(n) },
    time: 0,
    rearmed: 0,
    session: null,
    emitted,
  };
  g.session = { rearmQuiet() { g.rearmed++; g.quietUntil = g.time + QUIET_S; } };
  return g;
}

test('system: refuses a map without shots, runs once, rearms the quiet start and hands the HUD back', () => {
  const none = fakeGame('miami-downtown');
  const s0 = createIntroReelSystem(none, null);
  assert.equal(s0.begin(), false);
  assert.ok(!s0.active);

  const g = fakeGame(DEFAULT_REGION);
  const sys = createIntroReelSystem(g, null); // no document: no panel, same logic
  assert.equal(sys.ui, null);
  let hud = 0, done = 0;
  assert.ok(sys.begin(() => hud++, () => done++));
  assert.ok(sys.active);
  assert.equal(sys.begin(), false, 'not twice');
  for (let i = 0; i < 60 * 40 && sys.active; i++) {
    g.time += DT;
    sys.fixedUpdate(DT);
    if (hud === 0) assert.equal(g.rearmed, 0);
  }
  assert.ok(!sys.active);
  assert.equal(hud, 1);
  assert.equal(done, 1);
  assert.equal(g.rearmed, 1);
  assert.ok(g.emitted.includes('introReelEnd'));
  // in control, in the quiet start: the whole hold of 50 s is still ahead
  assert.ok(quietLeft(g) >= QUIET_S - 0.1);
  assert.ok(QUIET_S - quietLeft(g) < QUIET_HOLD_S);
  sys.fixedUpdate(DT); // idle once over: nothing happens
});

test('system: SKIP at the first moment also ends in control with the quiet start armed', () => {
  const g = fakeGame(DEFAULT_REGION);
  const sys = createIntroReelSystem(g, null);
  let done = 0;
  sys.begin(null, () => done++);
  sys.fixedUpdate(DT);
  assert.ok(sys.skip());
  for (let i = 0; i < 90; i++) {
    g.time += DT;
    sys.fixedUpdate(DT);
  }
  assert.ok(!sys.active);
  assert.equal(done, 1);
  assert.equal(g.rearmed, 1);
});

// A very small DOM stand-in: enough for the panel's own calls.
function fakeDoc() {
  const mk = (tag) => {
    const classes = new Set();
    const el = {
      tag, children: [], dataset: {}, style: {}, attrs: {}, listeners: {}, textContent: '', className: '',
      classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), contains: (c) => classes.has(c) },
      append(...k) { this.children.push(...k); },
      appendChild(k) { this.children.push(k); return k; },
      setAttribute(k, v) { this.attrs[k] = v; },
      addEventListener(n, f) { this.listeners[n] = f; },
      remove() { this.removed = true; },
    };
    return el;
  };
  const ids = {};
  return {
    body: mk('body'),
    head: { appendChild(el) { ids[el.id] = el; this.last = el; } },
    getElementById: (id) => ids[id] || null,
    createElement: mk,
  };
}

test('panel: SKIP is at least 56 px, one prompt line, tap runs the skip, text only changes when it differs', () => {
  assert.equal(createReelUi(null, () => {}), null);
  assert.ok(SKIP_MIN_PX >= 56);
  const doc = fakeDoc();
  let taps = 0;
  const ui = createReelUi(doc, () => taps++);
  const css = doc.head.last.textContent;
  assert.match(css, /min-height: 56px/);
  assert.match(css, /min-width: 56px/);
  assert.equal(ui.skip.textContent, 'SKIP');
  ui.skip.listeners.click();
  assert.equal(taps, 1);
  ui.show(true);
  assert.ok(ui.root.classList.contains('rw-reel-on'));
  ui.setLine('Hold GAS to drive.');
  const line = ui.root.children[0];
  assert.equal(line.textContent, 'Hold GAS to drive.');
  assert.ok(line.classList.contains('rw-reel-line-on'));
  ui.setLine('');
  assert.ok(!line.classList.contains('rw-reel-line-on'));
  ui.hideSkip(true);
  assert.equal(ui.skip.style.display, 'none');
  ui.show(false);
  assert.ok(!ui.root.classList.contains('rw-reel-on'));
});

test('wiring: the tutorial waits while the reel runs, Play starts it, Continue and autostart do not', () => {
  const tut = readFileSync(new URL('../src/systems/tutorial.js', import.meta.url), 'utf8');
  assert.match(tut, /game\.introReel && game\.introReel\.active\) return/);
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /blend && !auto && game\.introReel && game\.introReel\.begin/);
  const dash = /[–—]/;
  for (const f of ['../src/core/introreel.js', '../src/systems/introreel.js', '../src/ui/introreel.js']) {
    assert.ok(!dash.test(readFileSync(new URL(f, import.meta.url), 'utf8')), f);
  }
});

// ---- the quick start (0.26.0: driving almost immediately) ----
import { QUICK_SHOT_S, QUICK_BLEND_S, QUICK_SKIP_BLEND_S } from '../src/core/introreel.js';

test('quick start: one short shot, the camera is back within 4 s, no reel line', () => {
  assert.ok(QUICK_SHOT_S + QUICK_BLEND_S <= 4, 'swoop plus blend under 4 s');
  const r = createIntroReel({ seed: 1 });
  r.start(4958, -124, 1.766, 3, true);
  assert.ok(r.quick);
  let steps = 0, lines = 0;
  while (r.active && steps < 60 * 10) { r.step(DT); steps++; if (r.prompt >= 0) lines++; }
  assert.ok(Math.abs(steps * DT - (QUICK_SHOT_S + QUICK_BLEND_S)) < 0.05, `ran ${steps * DT} s`);
  assert.equal(lines, 0);
  // an ordinary start after a quick one is the full reel again
  r.start(4958, -124, 1.766);
  assert.ok(!r.quick);
  steps = 0;
  while (r.active && steps < 60 * 40) { r.step(DT); steps++; }
  assert.ok(Math.abs(steps * DT - REEL_S) < 0.1);
});

test('quick start: GAS or a real steer ends the swoop; light input and the full reel ignore it', () => {
  const r = createIntroReel({ seed: 1 });
  r.start(0, 0, 0, 1, true);
  r.step(DT);
  assert.equal(r.drive(0.1, 0.2), false, 'a resting thumb does not end it');
  assert.equal(r.drive(1, 0), true);
  assert.equal(r.phase, 'blend');
  assert.equal(r.drive(1, 0), false, 'once');
  let steps = 0;
  while (r.active) { r.step(DT); steps++; }
  assert.ok(steps * DT <= QUICK_SKIP_BLEND_S + 0.02);
  r.start(0, 0, 0, 1, true);
  assert.equal(r.drive(0, -0.8), true, 'a steer ends it too');
  const full = createIntroReel({ seed: 1 });
  full.start(0, 0, 0);
  assert.equal(full.drive(1, 1), false, 'the full reel only ends on SKIP');
});

test('quick start system: HUD up at once, GAS ends it, the cold open mission starts on the blend', () => {
  const g = fakeGame(DEFAULT_REGION);
  g.input = { throttle: 0, steer: 0 };
  const sys = createIntroReelSystem(g, null);
  let hud = 0, done = 0, mission = 0;
  assert.ok(sys.begin(() => hud++, () => done++, { quick: true, onBlend: () => mission++ }));
  assert.equal(hud, 1, 'HUD and controls before the first step');
  for (let i = 0; i < 30; i++) sys.fixedUpdate(DT);
  assert.equal(mission, 0);
  g.input.throttle = 1;
  sys.fixedUpdate(DT);
  assert.equal(mission, 1);
  for (let i = 0; i < 60 && sys.active; i++) sys.fixedUpdate(DT);
  assert.ok(!sys.active);
  assert.equal(done, 1);
  assert.equal(hud, 1, 'not shown twice');
  assert.equal(g.rearmed, 1);
});

test('wiring: a new game starts quick and asks nothing before the first drive', () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.ok(!/maybeAskSteering\(\)/.test(main), 'no steering question in the start flow');
  assert.equal((main.match(/quick: true/g) || []).length, 2, 'cold open and other maps both quick');
});

// ---- Play from the title (0.33: no cut, the camera blends from the title pose) ----
import { fromBlendS, FROM_BLEND_MAX_S, FROM_ARC_MAX_M } from '../src/core/introreel.js';

test('quick start from the title pose: blends at once, no swoop, faster than the old swoop', () => {
  const from = { x: 4800, y: 26, z: -300, lx: 4900, ly: 2, lz: -100, fov: 56 };
  const r = createIntroReel({ seed: 1 });
  let blends = 0;
  r.onBlend(() => blends++);
  r.start(4958, -124, 1.766, 1, true, from);
  assert.equal(r.phase, 'blend');
  assert.equal(blends, 1, 'the cold open mission starts at Play');
  assert.deepEqual({ ...r.from }, from, 'leaves from the title pose');
  assert.equal(r.blendArc, 0);
  let steps = 0, arcMax = 0;
  while (r.active && steps < 600) { r.step(DT); steps++; arcMax = Math.max(arcMax, r.blendArc); }
  assert.ok(steps * DT <= FROM_BLEND_MAX_S + 0.02 && steps * DT < QUICK_SHOT_S + QUICK_BLEND_S, `settled in ${steps * DT} s`);
  assert.ok(arcMax > 1 && arcMax <= FROM_ARC_MAX_M, 'rises over the park');
  assert.ok(fromBlendS(0) < fromBlendS(100) && fromBlendS(100) < fromBlendS(1000));
  // Without a title pose the quick start is the old swoop.
  r.start(4958, -124, 1.766, 1, true, null);
  assert.equal(r.phase, 'shots');
});

test('GAS during a blend hurries it along without a jump', () => {
  const from = { x: 4800, y: 26, z: -300, lx: 4900, ly: 2, lz: -100, fov: 56 };
  const r = createIntroReel({ seed: 1 });
  r.start(4958, -124, 1.766, 1, true, from);
  for (let i = 0; i < 20; i++) r.step(DT);
  const k0 = r.blendK;
  assert.equal(r.drive(1, 0), true);
  assert.ok(Math.abs(r.blendK - k0) < 1e-12, 'no jump at the press');
  r.step(DT);
  assert.ok(r.blendK - k0 < 0.08, 'a step, not a cut');
  let steps = 1;
  while (r.active) { r.step(DT); steps++; }
  assert.ok(steps * DT <= QUICK_SKIP_BLEND_S + 0.03, `${steps * DT} s after GAS`);
});
