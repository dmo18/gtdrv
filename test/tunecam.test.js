// The Tuning screen's camera, hold to rev and the showroom's pick.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TUNE_CAM, createTuneCam, dragTuneCam, zoomTuneCam, stepTuneCam, facePart, clearReach, createRev, holdRev, stepRev, revPull, REV } from '../src/core/tunecam.js';
import { createTuning } from '../src/systems/tuning.js';
import { createCustom } from '../src/systems/custom.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';
import { createVehicle, VEHICLE_SPECS } from '../src/entities/vehicle.js';
import { tunedSpec, defaultTune } from '../src/core/tuning.js';

const DT = 1 / 60;

test('tune camera: a drag turns it all the way round, the tilt and the zoom keep their limits', () => {
  const c = createTuneCam();
  for (let i = 0; i < 200; i++) dragTuneCam(c, 10, 30);
  assert.ok(Math.abs(c.yaw) <= Math.PI + 1e-9);
  assert.equal(c.pitch, TUNE_CAM.pitchMax);
  for (let i = 0; i < 30; i++) zoomTuneCam(c, 1.25);
  assert.equal(c.toDist, TUNE_CAM.distMin);
  for (let i = 0; i < 30; i++) zoomTuneCam(c, 0.8);
  assert.equal(c.toDist, TUNE_CAM.distMax);
  zoomTuneCam(c, NaN); zoomTuneCam(c, 0); dragTuneCam(c, NaN, NaN);
  assert.ok(Number.isFinite(c.toDist) && Number.isFinite(c.yaw));
  for (let i = 0; i < 180; i++) stepTuneCam(c, DT);
  assert.ok(Math.abs(c.dist - TUNE_CAM.distMax) < 0.01);
});

test('tune camera: a bumper is seen from the front, a spoiler from behind, on the side with room', () => {
  const c = createTuneCam(), nose = (h) => Math.cos(c.yaw - h);
  for (const h of [0, 2, -3]) {
    facePart(c, 'bumper', h, null, true);
    assert.ok(nose(h) > 0.5);
    facePart(c, 'spoiler', h, null, true);
    assert.ok(nose(h) < -0.5);
  }
  facePart(c, 'bumper', 0, (yaw) => (yaw > 0 ? 3 : 8), true);
  assert.ok(c.yaw < 0, 'the wall is on the other side');
});

test('tune camera: walls and other cars pull it in, the car itself and removed cars do not', () => {
  const wall = (x) => (x > 5 ? 10 : 0);
  assert.ok(clearReach(0, 0, 0, 0, 0.2, 9.6, wall, null, null) < 5);
  assert.equal(clearReach(0, 0, 0, Math.PI, 0.2, 9.6, wall, null, null), 9.6);
  const other = { x: 6, z: 0, heading: 0, spec: VEHICLE_SPECS.sedan };
  assert.ok(clearReach(0, 0, 0, 0, 0.1, 9.6, null, [other], null) < 4);
  assert.equal(clearReach(0, 0, 0, 0, 0.1, 9.6, null, [other], other), 9.6);
  assert.equal(clearReach(0, 0, 0, 0, 1.1, 9.6, null, [other], null), 9.6, 'over the roof');
});

test('hold to rev: climbs to the limiter, falls to idle, then stops; more power climbs sooner', () => {
  const s = VEHICLE_SPECS.sedan;
  const lv = Object.assign({}, defaultTune().lv, { engine: 5, turbo: 5 });
  const time = (spec) => { const r = createRev(); holdRev(r, {}, revPull(spec)); let n = 0; while (r.rpm < 0.95 && n < 600) { stepRev(r, DT); n++; } return n; };
  assert.ok(time(tunedSpec(s, lv)) < time(s));
  const r = createRev(), car = {};
  holdRev(r, car, 1);
  let cut = false;
  for (let i = 0; i < 180; i++) { stepRev(r, DT); assert.ok(r.rpm <= REV.top); if (r.load === 0) cut = true; }
  assert.ok(cut && r.rpm > 0.9, 'on the limiter');
  r.held = false;
  let n = 0;
  while (r.active && n < 600) { stepRev(r, DT); n++; }
  assert.ok(!r.active && r.level === 0 && r.car === null && n > 60 && n < 240, 'it falls away by itself: ' + n);
});

function world() {
  const events = createEvents(), progress = defaultProgress();
  const game = { events, progress, player: { vehicle: null, x: 0, z: 0 }, paused: false };
  game.custom = createCustom(game);
  game.tuning = createTuning(game);
  return game;
}

test('tuning screen: closing it stops the engine; the revs run while the game is paused', () => {
  const g = world(), v = createVehicle('sedan', 0, 0, 0);
  g.player.vehicle = v;
  g.tuning.setRev(true);
  assert.equal(g.tuning.rev.active, false, 'closed: nothing');
  g.tuning.open('garage');
  g.tuning.setRev(true);
  g.tuning.always(0.2);
  assert.ok(g.paused && g.tuning.rev.rpm > REV.idle && g.tuning.rev.car === v);
  g.tuning.close();
  assert.ok(!g.tuning.rev.active && !g.paused);
});

test('tuning screen: the showroom opens the class picked there, not the last car driven', () => {
  const g = world(), v = createVehicle('sedan', 0, 0, 0);
  g.events.emit('enter', v);
  assert.ok(g.tuning.open('showroom', { specId: 'muscle', color: 0x123456 }));
  assert.equal(g.tuning.view().specId, 'muscle');
  g.tuning.pick('engine');
  g.tuning.setDraft(1);
  assert.ok(g.tuning.fit().ok);
  assert.equal(g.tuning.tuneFor('muscle').lv.engine, 1);
  assert.equal(g.tuning.tuneFor('sedan').lv.engine, 0);
  assert.equal(v.spec, VEHICLE_SPECS.sedan);
  g.tuning.setRev(true);
  assert.equal(g.tuning.rev.car.spec, tunedSpec(VEHICLE_SPECS.muscle, g.tuning.tuneFor('muscle').lv), 'its engine, as just tuned');
  g.tuning.close();
  assert.equal(g.tuning.open('showroom', { specId: 'ambulance' }), false);
  assert.equal(g.tuning.open('showroom', { specId: 'nope' }), false);
  assert.ok(g.tuning.open('garage'));
  assert.equal(g.tuning.view().specId, 'sedan');
});

test('tuning screen: a locked story paint says so and carries no color', () => {
  const g = world();
  g.player.vehicle = createVehicle('sedan', 0, 0, 0);
  g.tuning.open('garage');
  g.tuning.pick('paint');
  const d = g.tuning.view().detail, locked = d.options.filter((o) => o.locked);
  // Two story paints, then the six season paints (core/season.js), each saying what opens it.
  assert.deepEqual(locked.map((o) => o.sub), ['Story reward', 'Story reward', 'Season reward', 'Season reward', 'Season reward', 'Season reward', 'Season reward', 'Season reward']);
  assert.ok(locked.every((o) => o.color === null) && d.lockNote === 'Story reward');
});
