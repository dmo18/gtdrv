// Highlights: the game keeps the replay of a big moment and offers it with a chip.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHighlights, stuntLabel, escapeLabel, HOLD_S, CHIP_S, GAP_S, MIN_CLIP_S } from '../src/core/highlights.js';
import { createHighlightSystem } from '../src/systems/highlights.js';

const DT = 1 / 60;
const steps = (h, s, keep) => { let shown = 0; for (let i = 0, n = Math.round(s * 60); i < n; i++) if (h.step(DT, keep)) shown++; return shown; };

test('what counts: clean big air, distance, tricks, escapes from 2 stars', () => {
  assert.equal(stuntLabel(null), '');
  assert.equal(stuntLabel({ ok: false, air: 3, dist: 90 }), '', 'a bad landing is no highlight');
  assert.equal(stuntLabel({ ok: true, air: 0.6, dist: 12 }), '', 'a hop');
  assert.equal(stuntLabel({ ok: true, air: 1.3, dist: 20 }), 'Big air');
  assert.equal(stuntLabel({ ok: true, air: 0.9, dist: 40 }), 'Big air');
  assert.equal(stuntLabel({ ok: true, air: 2, dist: 80 }), 'Huge jump');
  assert.equal(stuntLabel({ ok: true, air: 1, dist: 10, flips: 1 }), 'Flip');
  assert.equal(stuntLabel({ ok: true, air: 1, dist: 10, rolls: 1 }), 'Barrel roll');
  assert.equal(stuntLabel({ ok: true, air: 1, dist: 10, flips: 1, rolls: 1 }), 'Double trick');
  assert.equal(escapeLabel(1), '');
  assert.equal(escapeLabel(3), 'Escaped 3 stars');
});

test('the clip is kept after the hold, the chip shows, then goes by itself', () => {
  const h = createHighlights();
  const kept = [];
  const keep = (l) => { kept.push(l); return 12; };
  assert.ok(h.note('Big air'));
  assert.equal(h.note('Flip'), false, 'one waits already');
  assert.equal(steps(h, HOLD_S - 0.1, keep), 0);
  assert.equal(kept.length, 0, 'the landing is still to come in the clip');
  assert.equal(steps(h, 0.2, keep), 1);
  assert.deepEqual(kept, ['Big air']);
  assert.equal(h.chip, 'Big air');
  steps(h, CHIP_S, keep);
  assert.equal(h.chip, '');
  assert.equal(h.count, 1);
});

test('never a stream of chips: a gap after each, and none without enough record', () => {
  const h = createHighlights();
  const keep = () => 12;
  h.note('Big air');
  steps(h, HOLD_S + 0.1, keep);
  assert.equal(h.note('Flip'), false, 'too soon');
  steps(h, GAP_S, keep);
  assert.ok(h.note('Flip'));
  const short = createHighlights();
  short.note('Big air');
  assert.equal(steps(short, HOLD_S + 0.1, () => MIN_CLIP_S - 1), 0);
  assert.equal(short.chip, '');
  assert.ok(short.note('Flip'), 'no gap when nothing was shown');
});

test('system in node: only the player\'s jumps, escapes and Heat Waves; the tap plays the kept clip', () => {
  const on = {};
  let saved = '', opened = 0;
  const game = {
    events: { on: (n, f) => { on[n] = f; }, emit() {} },
    replay: { active: false, save: (l) => { saved = l; return 15; }, openSaved: () => { opened++; return true; } },
  };
  const sys = createHighlightSystem(game, null);
  on.stunt({ ok: true, air: 2, dist: 50, player: false });
  for (let i = 0; i < 120; i++) sys.fixedUpdate(DT);
  assert.equal(saved, '', 'traffic jumping is not the player');
  on.stunt({ ok: true, air: 2, dist: 50, player: true });
  for (let i = 0; i < 120; i++) sys.fixedUpdate(DT);
  assert.equal(saved, 'Big air');
  assert.equal(sys.chip, 'Big air');
  assert.ok(sys.watch());
  assert.equal(opened, 1);
  assert.equal(sys.chip, '');
  assert.equal(sys.watch(), false, 'once');
  // nothing is kept while a replay plays
  const g2 = { events: { on: (n, f) => { on[n] = f; } }, replay: { active: true, save: () => { throw new Error('no'); } } };
  const s2 = createHighlightSystem(g2, null);
  on.policeEscaped(3);
  for (let i = 0; i < 200; i++) s2.fixedUpdate(DT);
});

test('wiring: stunts mark the player, game adds the system after replay, no dashes', () => {
  const st = readFileSync(new URL('../src/systems/stunts.js', import.meta.url), 'utf8');
  assert.match(st, /EV\.player = player/);
  const g = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  assert.ok(g.indexOf('createHighlightSystem(game') > g.indexOf('createReplaySystem(game'));
  for (const f of ['../src/core/highlights.js', '../src/systems/highlights.js', '../src/ui/highlights.js']) {
    assert.ok(!/[–—]/.test(readFileSync(new URL(f, import.meta.url), 'utf8')), f);
  }
});

test('replay.save keeps only the last seconds when asked (a highlight keeps 10 s, not the whole record)', async () => {
  const { createReplaySystem } = await import('../src/systems/replay.js');
  const { CLIP_S } = await import('../src/core/highlights.js');
  const v = { kind: 'car', x: 0, z: 0, y: 0, heading: 0 };
  const game = { events: { emit() {} }, vehicles: [v], player: { vehicle: v }, time: 0, paused: false };
  const r = createReplaySystem(game, null);
  for (let i = 0; i < 60 * 18; i++) { game.time += DT; v.x += 0.5; r.fixedUpdate(); }
  assert.ok(r.seconds > 17);
  const s = r.save('Big air', CLIP_S);
  assert.ok(Math.abs(s - CLIP_S) < 0.1, 'kept ' + s);
  assert.ok(r.save('All') > 17, 'no limit: the whole record, as before');
});

test('a cop wiped out near the player is a highlight (its crash is the clip)', () => {
  const on = {};
  let saved = '';
  const game = {
    events: { on: (n, f) => { on[n] = f; }, emit() {} },
    replay: { active: false, save: (l) => { saved = l; return 12; }, openSaved: () => true },
  };
  const sys = createHighlightSystem(game, null);
  on.copWipe({ police: true });
  for (let i = 0; i < 120; i++) sys.fixedUpdate(DT);
  assert.equal(saved, 'Cop wiped out');
  assert.equal(sys.chip, 'Cop wiped out');
});
