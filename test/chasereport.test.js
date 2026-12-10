// The chase report (core/chasereport.js, systems/chasereport.js): how each
// police chase went, shown when it ends, and the chase records.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createChaseLog, stepChase, noteWipe, endChase, reportLine, noteChaseRecords, REPORT_MIN_S } from '../src/core/chasereport.js';
import { createChaseReport, REPORT_DELAY } from '../src/systems/chasereport.js';
import { defaultLoop } from '../src/core/records.js';
import { sanitizeLoop } from '../src/core/save.js';
import { createEvents } from '../src/core/events.js';

const DT = 1 / 60;

test('the log keeps time, most stars, top speed and cops wiped out; a short chase has no report', () => {
  const log = createChaseLog();
  stepChase(log, DT, 0, 30);
  assert.equal(log.on, false);
  for (let i = 0; i < 60 * 102; i++) stepChase(log, DT, i < 3000 ? 1 : 3, i === 500 ? 40 : 20);
  noteWipe(log);
  noteWipe(log);
  const sum = endChase(log, 'escaped');
  assert.equal(sum.seconds, 102);
  assert.equal(sum.top, 3);
  assert.equal(sum.mph, 89);
  assert.equal(sum.wipes, 2);
  assert.equal(reportLine(sum), 'Getaway 1:42  ★★★  ·  top 89 mph  ·  2 cops wiped out');
  assert.equal(endChase(log, 'escaped'), null, 'ended once');
  for (let i = 0; i < 60 * (REPORT_MIN_S - 1); i++) stepChase(log, DT, 1, 10);
  assert.equal(reportLine(endChase(log, 'busted')), '');
});

test('records: the longest getaway (escapes only) and the most cops wiped out in one chase', () => {
  const loop = defaultLoop();
  const first = noteChaseRecords(loop, { how: 'escaped', seconds: 40, top: 2, mph: 70, wipes: 1 });
  assert.equal(first, '', 'the first getaway sets the record quietly');
  assert.equal(loop.getaway, 40);
  assert.equal(loop.chaseWipes, 1);
  assert.equal(noteChaseRecords(loop, { how: 'busted', seconds: 90, top: 3, mph: 80, wipes: 0 }), '', 'a bust is no getaway');
  assert.equal(loop.getaway, 40);
  assert.equal(noteChaseRecords(loop, { how: 'escaped', seconds: 75, top: 3, mph: 90, wipes: 3 }), 'New record: longest getaway, most cops wiped out!');
  assert.equal(loop.getaway, 75);
  assert.equal(loop.chaseWipes, 3);
  // Saved and read back; an old save without them reads 0.
  const back = sanitizeLoop(JSON.parse(JSON.stringify(loop)));
  assert.equal(back.getaway, 75);
  assert.equal(back.chaseWipes, 3);
  const old = sanitizeLoop({});
  assert.equal(old.getaway, 0);
  assert.equal(old.chaseWipes, 0);
  assert.equal(sanitizeLoop({ getaway: -5, chaseWipes: 'x' }).getaway, 0);
});

test('the system: a chase ending in an escape shows its report after the police line, then the record', () => {
  const events = createEvents();
  const toasts = [];
  const game = {
    events, police: { stars: 0 }, progress: { loop: defaultLoop() },
    player: { vehicle: { speed: 25 } },
    hud: { toast: (text) => toasts.push(text) },
  };
  game.progress.loop.getaway = 30;
  const sys = createChaseReport(game);
  game.police.stars = 2;
  for (let i = 0; i < 60 * 45; i++) sys.fixedUpdate(DT);
  events.emit('copWipe', {});
  events.emit('policeEscaped', 2);
  game.police.stars = 0;
  assert.equal(toasts.length, 0, 'not over the police line');
  for (let i = 0; i < 60 * (REPORT_DELAY + 0.2); i++) sys.fixedUpdate(DT);
  assert.deepEqual(toasts, ['Getaway 0:45  ★★  ·  top 56 mph  ·  1 cop wiped out']);
  for (let i = 0; i < 60 * 4; i++) sys.fixedUpdate(DT);
  assert.equal(toasts[1], 'New record: longest getaway!');
  assert.equal(game.progress.loop.getaway, 45);
  // Stars gone with nothing said (police switched off): no report.
  game.police.stars = 1;
  for (let i = 0; i < 60 * 20; i++) sys.fixedUpdate(DT);
  game.police.stars = 0;
  for (let i = 0; i < 60 * 8; i++) sys.fixedUpdate(DT);
  assert.equal(toasts.length, 2);
  assert.equal(sys.log.on, false);
});
