// This run's local counts (core/playlog.js): first drive, play time, events
// and share requests, in memory only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPlayLog, formatPlayLog } from '../src/core/playlog.js';
import { createEvents } from '../src/core/events.js';

function world() {
  const game = { events: createEvents(), player: { mode: 'car', vehicle: { speed: 0 } }, input: { throttle: 0, brake: 0, steer: 0 } };
  const pl = createPlayLog(game);
  const run = (s) => { for (let i = 0; i < Math.round(s * 60); i++) pl.fixedUpdate(1 / 60); };
  return { game, pl, run };
}

test('first input and first drive are the player\'s own, in game time', () => {
  const { game, pl, run } = world();
  run(2);
  game.player.vehicle.speed = 9; // pushed or rolling with no input: not a drive
  run(1);
  assert.equal(pl.log.firstDriveS, -1);
  assert.equal(pl.log.firstInputS, -1);
  game.player.vehicle.speed = 0;
  game.input.throttle = 1;
  run(0.5);
  assert.ok(Math.abs(pl.log.firstInputS - 3) < 0.05, String(pl.log.firstInputS));
  assert.equal(pl.log.firstDriveS, -1, 'GAS held but not moving yet');
  game.player.vehicle.speed = 5;
  run(2);
  assert.ok(Math.abs(pl.log.firstDriveS - 3.5) < 0.05, String(pl.log.firstDriveS));
  game.player.mode = 'foot';
  game.player.vehicle = null;
  run(4);
  assert.equal(Math.round(pl.log.seconds), 10);
  assert.equal(Math.round(pl.log.driveSeconds), 3);
  assert.equal(Math.round(pl.log.footSeconds), 4);
});

test('events and share requests are counted; a request is never called a post', () => {
  const { game, pl } = world();
  game.events.emit('pause');
  game.events.emit('pause');
  game.events.emit('fail', 'job-race', 'out of time');
  game.events.emit('share', 'clip', 'share');
  game.events.emit('share', 'clip', 'share');
  game.events.emit('share', 'photo', 'save');
  game.events.emit('somethingElse');
  assert.equal(pl.log.counts.pause, 2);
  assert.equal(pl.log.counts.fail, 1);
  assert.deepEqual(pl.log.shares, { 'clip share': 2, 'photo save': 1 });
  const t = pl.text();
  assert.match(t, /events: pause 2, fail 1/);
  assert.match(t, /a request is not a post\): clip share 2, photo save 1/);
  assert.match(t, /first drive not yet/);
  assert.equal(t, formatPlayLog(pl.log));
});

test('works with no events, no input and no player', () => {
  const pl = createPlayLog({});
  pl.fixedUpdate(1 / 60);
  assert.match(pl.text(), /events: none/);
});
