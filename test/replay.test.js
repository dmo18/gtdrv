// Replay clips (core/replay.js, systems/replay.js): the ring buffer of the
// last 20 s, nearest traffic, playback clock, cinematic camera, and the
// system in node: it records in the fixed steps, plays back while paused,
// moves only meshes of crafts that still exist and never their state.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createReplayBuffer, createRecorder, createReplayPlayer, pickNearest, replayCamera, panAnchorTime, makePose,
  REPLAY_S, REPLAY_HZ, REPLAY_MAX, REPLAY_RADIUS, SHOTS, MIN_CAM_Y, LOW, TOP,
} from '../src/core/replay.js';
import { createReplaySystem } from '../src/systems/replay.js';

const DT = 1 / 60;
const mesh = () => ({
  position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
  rotation: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
  matrixAutoUpdate: false, updates: 0, updateMatrix() { this.updates++; },
});
const car = (x, z, heading = 0, extra = {}) => ({ kind: 'car', x, z, y: 0, heading, speed: 10, gPitch: 0.01, gRoll: -0.02, pitch: 0.3, roll: 0.3, mesh: mesh(), ...extra });

test('replay: the buffer holds 20 s at 30 frames a second in under 2 MB', () => {
  const b = createReplayBuffer();
  assert.equal(b.frames, REPLAY_S * REPLAY_HZ);
  assert.equal(b.every, 2, 'every second step of 60');
  assert.equal(b.maxEnt, REPLAY_MAX);
  assert.ok(b.bytes() < 2 * 1024 * 1024, b.bytes() + ' bytes');
  assert.ok(b.bytes() > 300000, 'the numbers are really kept: ' + b.bytes());
});

test('replay: a ring of the newest 20 s, oldest frame first', () => {
  const b = createReplayBuffer();
  const rec = createRecorder(b);
  const me = car(0, 0);
  let t = 0;
  for (let i = 0; i < 60 * 30; i++) { // 30 s of steps
    t += DT;
    me.x += 0.2;
    rec.step(t, me, []);
  }
  assert.equal(b.filled, b.frames);
  assert.ok(Math.abs(b.duration - (b.frames - 1) / REPLAY_HZ) < 1e-9);
  // Oldest frame is about 20 s before the newest; times rise.
  const t0 = b.timeAt(0), t1 = b.timeAt(b.filled - 1);
  assert.ok(Math.abs(t1 - t0 - (b.frames - 1) / REPLAY_HZ) < 1e-6, t1 - t0);
  for (let k = 1; k < b.filled; k++) assert.ok(b.timeAt(k) > b.timeAt(k - 1));
  // The newest frame holds where the car was at the last recorded step (every second step), the player first.
  assert.equal(b.refAt(b.filled - 1, 0), me);
  assert.ok(Math.abs(b.valueAt(b.filled - 1, 0, 0) - (me.x - 0.2)) < 0.01);
  b.clear();
  assert.equal(b.filled, 0);
  assert.equal(b.duration, 0);
});

test('replay: the nearest traffic, the player first, far, removed and full ones left out', () => {
  const me = car(0, 0);
  const list = [me];
  for (let i = 0; i < 40; i++) list.push(car(5 + i * 4, 0)); // 5 .. 161 m east
  list.push(car(3, 0, 0, { removed: true }));
  const b = createReplayBuffer({ maxEnt: 8 });
  const rec = createRecorder(b);
  rec.step(0, me, list);
  assert.equal(b.countAt(0), 8);
  assert.equal(b.refAt(0, 0), me);
  for (let j = 1; j < 8; j++) {
    assert.equal(b.refAt(0, j), list[j], 'nearest first, slot ' + j);
    assert.notEqual(b.refAt(0, j).removed, true);
  }
  // Within the radius only.
  const refs = new Array(64).fill(null), d2 = new Float64Array(64);
  const n = pickNearest(list, 0, 0, REPLAY_RADIUS, 64, me, refs, d2, (v) => !v.removed);
  assert.equal(n, list.filter((v) => v !== me && !v.removed && v.x <= REPLAY_RADIUS).length);
  for (let i = 1; i < n; i++) assert.ok(d2[i] >= d2[i - 1]);
  // A car uses its ground pitch and roll (the pose its mesh is drawn with).
  assert.ok(Math.abs(b.valueAt(0, 0, 4) - me.gPitch) < 1e-6 && Math.abs(b.valueAt(0, 0, 5) - me.gRoll) < 1e-6);
});

test('replay: playback eases between frames of the same craft, the heading the short way round', () => {
  const b = createReplayBuffer({ hz: 30 });
  const a = car(0, 0, Math.PI - 0.05);
  const other = car(10, 0);
  b.begin(0); b.push(a, 0, 0, 0, Math.PI - 0.05, 0, 0); b.push(other, 10, 0, 0, 0, 0, 0); b.commit();
  b.begin(1 / 30); b.push(a, 3, 1, 0, -Math.PI + 0.05, 0, 0); b.commit(); // `other` is gone from this frame
  const out = makePose();
  b.entityAt(0.5 / 30, 0, out);
  assert.equal(out.ref, a);
  assert.ok(Math.abs(out.x - 1.5) < 1e-5 && Math.abs(out.y - 0.5) < 1e-5);
  assert.ok(Math.abs(Math.abs(out.heading) - Math.PI) < 1e-4, 'through pi, not through 0: ' + out.heading);
  b.entityAt(0.5 / 30, 1, out);
  assert.equal(out.ref, other);
  assert.equal(out.x, 10, 'no next frame for it: held');
  assert.equal(b.entityAt(0.5 / 30, 2, out), null);
});

test('replay: the clock runs in fixed steps, loops, pauses and plays at a quarter speed', () => {
  const b = createReplayBuffer();
  const p = createReplayPlayer(b);
  const rec = createRecorder(b);
  const me = car(0, 0);
  for (let i = 0; i < 30; i++) rec.step(i * DT, me, []); // half a second
  assert.equal(p.start(), false, 'under a second is no clip');
  for (let i = 30; i < 60 * 5; i++) rec.step(i * DT, me, []);
  assert.ok(p.start());
  for (let i = 0; i < 60; i++) p.step(DT);
  assert.ok(Math.abs(p.t - 1) < 1e-9);
  p.toggleSlow();
  for (let i = 0; i < 60; i++) p.step(DT);
  assert.ok(Math.abs(p.t - 1.25) < 1e-9, 'a quarter speed: ' + p.t);
  p.togglePause();
  p.step(DT);
  assert.ok(Math.abs(p.t - 1.25) < 1e-9, 'paused');
  p.togglePause();
  p.toggleSlow();
  for (let i = 0; i < 60 * 5; i++) p.step(DT);
  assert.ok(p.loops >= 1 && p.t < b.duration, 'loops back');
  assert.equal(p.shot, Math.min(2, Math.floor((p.t / b.duration) * 3)));
});

test('replay: the cinematic path is a low chase, a side pan and a top orbit', () => {
  assert.deepEqual(SHOTS, ['low chase', 'side pan', 'top orbit']);
  const p = { x: 100, y: 0, z: 50, heading: 0 }; // facing +x
  const anchor = { x: 120, y: 0, z: 50, heading: 0 };
  const c = { x: 0, y: 0, z: 0, lx: 0, ly: 0, lz: 0, fov: 0 };
  replayCamera(0.1, p, anchor, c);
  assert.ok(c.x < p.x && Math.abs(c.z - p.z) < 1e-9, 'behind');
  assert.ok(c.y <= LOW.up + 0.01 && c.y >= MIN_CAM_Y, 'low: ' + c.y);
  assert.ok(c.lx > p.x, 'looks ahead');
  replayCamera(0.4, p, anchor, c);
  const side1 = { ...c };
  replayCamera(0.6, { x: 140, y: 0, z: 50, heading: 0 }, anchor, c);
  assert.ok(side1.x === c.x && side1.z === c.z, 'the pan camera stands still');
  assert.ok(anchor.z - c.z > 5, 'beside the path, on its left (north of a car facing east)');
  assert.equal(c.lx, 140, 'and turns to follow');
  replayCamera(0.7, p, anchor, c);
  const o1 = { ...c };
  replayCamera(0.95, p, anchor, c);
  assert.ok(c.y >= TOP.up - 0.01 && Math.abs(Math.hypot(c.x - p.x, c.z - p.z) - TOP.r) < 1e-6, 'high, on its circle');
  assert.ok(Math.hypot(c.x - o1.x, c.z - o1.z) > 1, 'circling');
  // Never under the street, even for a craft under the sea line.
  replayCamera(0.1, { x: 0, y: -3, z: 0, heading: 1 }, null, c);
  assert.ok(c.y >= MIN_CAM_Y);
  assert.ok(Math.abs(panAnchorTime(20) - 10) < 1e-9);
});

// A small game for the system: vehicles, a player, events, a camera.
function fakeGame() {
  const events = { list: [], emit(...a) { this.list.push(a); }, on() {} };
  const me = car(0, 0);
  me.driver = 'player';
  const traffic = [car(10, 0), car(20, 5), car(500, 0)];
  const camera = {
    fov: 62, proj: 0,
    position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    look: null, lookAt(x, y, z) { this.look = [x, y, z]; }, updateProjectionMatrix() { this.proj++; },
  };
  const pressed = new Set();
  const game = {
    time: 0, paused: false, events, camera, seaY: 0,
    vehicles: [me, ...traffic],
    player: { vehicle: me, walker: { x: 0, z: 0, heading: 0 }, x: 0, z: 0 },
    input: { consume: (n) => pressed.delete(n), press: (n) => pressed.add(n) },
    hud: { toasts: [], toast(t) { this.toasts.push(t); } },
  };
  return { game, me, traffic };
}
const stateOf = (vs) => JSON.stringify(vs.map((v) => [v.x, v.y, v.z, v.heading, v.speed, v.pitch, v.roll, !!v.removed]));

test('replay system: records in the steps, plays back paused, moves meshes only, never game state', () => {
  const { game, me, traffic } = fakeGame();
  const sys = createReplaySystem(game, null);
  assert.equal(game.replay, sys);
  assert.equal(sys.open(), false, 'nothing recorded yet');
  assert.equal(game.paused, false);
  // 10 s of driving east; the traffic drives too.
  for (let i = 0; i < 600; i++) {
    game.time += DT;
    for (const v of game.vehicles) v.x += 0.2;
    sys.fixedUpdate(DT);
  }
  assert.ok(sys.seconds > 9.9 && sys.seconds < 10, sys.seconds);
  assert.ok(sys.buffer.countAt(0) === 3, 'the player and the two near cars, not the one 500 m out: ' + sys.buffer.countAt(0));
  // One craft is gone before the replay: it is never touched.
  const gone = traffic[1];
  game.vehicles.splice(game.vehicles.indexOf(gone), 1);
  gone.removed = true;
  const goneMesh = gone.mesh;
  gone.mesh = null;
  const before = stateOf([me, ...traffic]);
  const time0 = game.time;
  assert.ok(sys.open());
  assert.equal(game.paused, true);
  assert.ok(!game.events.list.some((e) => e[0] === 'pause'), 'the pause menu is not asked to open');
  for (let i = 0; i < 90; i++) {
    sys.always(DT);
    sys.render(1, DT);
  }
  assert.ok(Math.abs(sys.player.t - 1.5) < 1e-6);
  // The mesh shows the recorded place 1.5 s into the clip (about 8.5 s ago), not where the car is.
  assert.ok(me.mesh.position.x < me.x - 50, 'mesh ' + me.mesh.position.x + ' car ' + me.x);
  assert.ok(me.mesh.updates > 0);
  assert.equal(goneMesh.updates, 0, 'a removed craft is never placed');
  assert.ok(game.camera.look && Math.abs(game.camera.look[0] - me.mesh.position.x) < 4, 'the camera looks at the player');
  // The world never stepped and no craft changed.
  assert.equal(game.time, time0);
  assert.equal(stateOf([me, ...traffic]), before);
  const secs = sys.seconds;
  sys.fixedUpdate(DT); // a stray step while playing records nothing
  sys.fixedUpdate(DT);
  assert.equal(sys.seconds, secs);
  assert.ok(sys.close());
  assert.equal(game.paused, false);
  assert.ok(game.vehicles.every((v) => v.meshDirty === true), 'every mesh is drawn from its craft again');
  assert.equal(stateOf([me, ...traffic]), before);
});

test('replay system: the pause key, the menu and photo mode', () => {
  const { game } = fakeGame();
  const sys = createReplaySystem(game, null);
  for (let i = 0; i < 300; i++) { game.time += DT; sys.fixedUpdate(DT); }
  game.paused = true; // opened from a paused menu: it stays paused after
  assert.ok(sys.open());
  assert.ok(sys.pauseKey());
  assert.equal(sys.active, false);
  assert.equal(game.paused, true);
  game.paused = false;
  assert.ok(sys.open());
  let open = true;
  game.menu = { isOpen: () => open, close() { open = false; } };
  sys.always(DT);
  assert.equal(sys.active, false, 'the menu coming up ends it');
  open = false;
  game.photoMode = { active: true };
  assert.equal(sys.open(), false, 'not over photo mode');
});

test('replay: recording helpers are cheap (under 0.3 ms a step with 200 crafts)', () => {
  const b = createReplayBuffer();
  const rec = createRecorder(b);
  const list = [];
  for (let i = 0; i < 200; i++) list.push(car((i % 20) * 9 - 90, ((i / 20) | 0) * 9 - 45));
  const me = list[0];
  for (let i = 0; i < 600; i++) rec.step(i * DT, me, list); // warm
  const N = 3600;
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < N; i++) {
    me.x += 0.01;
    rec.step(i * DT, me, list);
  }
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / N;
  assert.ok(ms < 0.3, ms.toFixed(4) + ' ms a step');
});
