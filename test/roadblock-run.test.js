// Running a roadblock (fun loop, shareable moment): passing a roadblock at
// speed pays, keeps a replay highlight and counts in the chase report.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runChase } from './policechase.js';
import { createPolice, RUN_POINTS } from '../src/systems/police.js';
import { createChaseLog, stepChase, noteRun, endChase, reportLine } from '../src/core/chasereport.js';
import { createHighlightSystem } from '../src/systems/highlights.js';

test('a chase at 3 stars on Miami Beach: the bot runs a roadblock once, paid and told', () => {
  let sys, pts = 0, evs = 0;
  const make = (game, o) => {
    sys = createPolice(game, o);
    const add = game.score.add;
    game.score.add = (n, label, ...rest) => { if (label === 'Roadblock run') pts += n; return add(n, label, ...rest); };
    game.events.on('roadblockRun', () => evs++);
    return sys;
  };
  runChase({ region: 'miami-beach', level: 3, seed: 2, seconds: 150, make });
  assert.ok(sys.stats.roadblocks >= 2, `roadblocks ${sys.stats.roadblocks}`);
  assert.ok(sys.stats.blockRuns >= 1, 'no roadblock run');
  assert.equal(pts, RUN_POINTS * sys.stats.blockRuns);
  assert.equal(evs, sys.stats.blockRuns);
  assert.ok(sys.stats.blockRuns <= sys.stats.roadblocks, 'once a roadblock');
});

test('the chase report counts roadblock runs; a run is a highlight', () => {
  const log = createChaseLog();
  for (let i = 0; i < 60 * 30; i++) stepChase(log, 1 / 60, 2, 20);
  noteRun(log);
  assert.equal(reportLine(endChase(log, 'escaped')), 'Getaway 0:30  ★★  ·  top 45 mph  ·  1 roadblock run');
  const on = {};
  let saved = '';
  const game = { events: { on: (n, f) => { on[n] = f; }, emit() {} }, replay: { active: false, save: (l) => { saved = l; return 12; } } };
  const hs = createHighlightSystem(game, null);
  on.roadblockRun({});
  for (let i = 0; i < 120; i++) hs.fixedUpdate(1 / 60);
  assert.equal(saved, 'Roadblock run');
});
