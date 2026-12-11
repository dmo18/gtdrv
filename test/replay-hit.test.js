// The fire truck that ran a walker over, and the replay that showed an
// empty street (0.48.3, D's recording): the walker's knock-down is kept in
// the record, the clip plays round it, the camera frames the walker (never
// at eye level, never inside the body) and the striker, and first person
// gives way to the Chase view while the replay plays.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createReplayBuffer, createRecorder, createReplayPlayer, findAction, clipWindow, shotCamera, smoothHeading, clearShot,
  FLAG_DOWN, LEAD_S, AFTER_S, LOW_FOOT, MIN_CLIP_S,
} from '../src/core/replay.js';
import { replayRatio, CLIP_MAX_W, REPLAY_RATIO_MAX } from '../src/core/share.js';
import { createReplaySystem } from '../src/systems/replay.js';

const DT = 1 / 60;
const mesh = () => ({
  visible: false,
  position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
  rotation: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
  matrixAutoUpdate: false, updates: 0, updateMatrix() { this.updates++; },
});

// 14 s on foot walking east at 1.5 m/s; a truck comes up behind and hits at 10 s; down after.
function walkAndHit() {
  const b = createReplayBuffer();
  const rec = createRecorder(b);
  const walker = { x: 0, z: 0, y: 0, heading: 0, life: 'ok' };
  const truck = { kind: 'car', x: -200, z: 0, y: 0, heading: 0, spec: { length: 9.5 } };
  const parked = { kind: 'car', x: 5, z: 6, y: 0, heading: Math.PI / 2 };
  const down = { x: 0, y: 0.15, z: 0, heading: 0, pitch: Math.PI / 2, roll: 0, flags: FLAG_DOWN };
  for (let i = 0; i < 60 * 14; i++) {
    const t = i * DT;
    if (t < 10) walker.x += 1.5 * DT;
    truck.x = walker.x - 18 * (10 - t) * (t < 10 ? 1 : 0) + (t >= 10 ? (t - 10) * 2 : 0);
    if (t >= 10) {
      down.x = walker.x + (t - 10) * 1.2;
      down.z = walker.z;
    }
    rec.step(t, walker, [truck, parked], t >= 10 ? down : null);
  }
  return { b, walker, truck, parked };
}

test('replay hit: the knock-down is the action, the truck the striker, the clip plays round it', () => {
  const { b, truck } = walkAndHit();
  const a = findAction(b, { t: 0, kind: '', ref: null, heading: 0 });
  assert.equal(a.kind, 'down');
  const hitT = 10 - b.timeAt(0);
  assert.ok(Math.abs(a.t - hitT) < 0.05, a.t + ' vs ' + hitT);
  assert.equal(a.ref, truck, 'the truck that hit');
  const w = clipWindow(b.duration, a.t, {});
  assert.ok(Math.abs(w.start - (a.t - LEAD_S)) < 1e-9 && Math.abs(w.end - Math.min(b.duration, a.t + AFTER_S)) < 1e-9, JSON.stringify(w));
  assert.ok(w.b1 > 0 && w.b1 < a.t - w.start && w.b2 > a.t - w.start, 'the side pan holds the hit: ' + JSON.stringify(w));
  // A player with that plan: chase, then the pan over the hit, then the orbit.
  const clip = { duration: w.end - w.start };
  const p = createReplayPlayer(clip);
  p.setPlan(w.b1, w.b2);
  assert.ok(p.start());
  assert.equal(p.shot, 0);
  p.t = a.t - w.start;
  assert.equal(p.shot, 1);
  assert.ok(p.local > 0 && p.local < 1);
  p.t = clip.duration - 0.01;
  assert.equal(p.shot, 2);
  // No action: the whole clip in thirds.
  const n = clipWindow(12, -1, {});
  assert.deepEqual([n.start, n.end, n.b1, n.b2], [0, 12, -1, -1]);
  // An action at the very start still plays at least three seconds.
  const e = clipWindow(12, 0.2, {});
  assert.ok(e.end - e.start >= MIN_CLIP_S * 3 - 1e-9);
});

test('replay hit: a crash is the action when nobody was knocked down', () => {
  const b = createReplayBuffer();
  const rec = createRecorder(b);
  const me = { kind: 'car', x: 0, z: 0, y: 0, heading: 0 };
  for (let i = 0; i < 600; i++) {
    if (i < 400) me.x += 20 * DT; // 20 m/s into a wall at 6.7 s
    rec.step(i * DT, me, []);
  }
  const a = findAction(b, {});
  assert.equal(a.kind, 'crash');
  assert.ok(Math.abs(a.t - 400 * DT) < 0.3, String(a.t));
  // Steady driving has no action.
  b.clear();
  for (let i = 0; i < 600; i++) { me.x += 10 * DT; rec.step(i * DT, me, []); }
  assert.equal(findAction(b, {}).t, -1);
});

test('replay hit: the walker framing is over the shoulder at head height, not at eye level or inside the body', () => {
  const p = { x: 50, y: 0, z: 20, heading: 0 };
  const c = {};
  shotCamera(0, 0.5, p, p, c, { foot: true, heading: 0 });
  const back = Math.hypot(c.x - p.x, c.z - p.z);
  assert.ok(back > 2.2 && back < 4, 'a few meters behind: ' + back);
  assert.ok(c.x < p.x, 'behind');
  assert.ok(c.y > 1.2 && c.y < 2.4, 'head height: ' + c.y);
  assert.ok(c.ly > 0.8 && c.ly < 1.6, 'looks at the body, not the street: ' + c.ly);
  assert.ok(LOW_FOOT.back > 2);
  // The car framing for the same pose is lower and farther (the old walker framing).
  const car = {};
  shotCamera(0, 0.5, p, p, car, null);
  assert.ok(car.y < c.y && Math.hypot(car.x - p.x, car.z - p.z) > back);
  // A bigger craft pulls the camera out.
  const big = {};
  shotCamera(0, 0.5, p, p, big, { size: 12 });
  assert.ok(Math.hypot(big.x - p.x, big.z - p.z) > Math.hypot(car.x - p.x, car.z - p.z) * 1.8);
  // The strike shot stands square across the striker's path, set back toward where it came from.
  const st = { x: 44, y: 0, z: 20, heading: 0 };
  const s = {};
  shotCamera(1, 0.5, p, p, s, { foot: true, striker: st, panHeading: 0 });
  assert.ok(Math.abs(s.z - p.z) > 8, 'beside the path: ' + s.z);
  assert.ok(s.x < p.x, 'toward where the truck came from');
  assert.ok(s.lx < p.x && s.lx > st.x, 'the look drawn a little toward the truck');
});

test('replay hit: the camera heading is smoothed, and kept out of buildings', () => {
  const b = createReplayBuffer();
  const rec = createRecorder(b);
  const w = { x: 0, z: 0, y: 0, heading: 0 };
  for (let i = 0; i < 300; i++) {
    w.heading = i % 30 < 15 ? 0.4 : -0.4; // a walker looking left and right
    w.x += 0.02;
    rec.step(i * DT, w, []);
  }
  const h = smoothHeading(b, 2, 0.6);
  assert.ok(Math.abs(h) < 0.2, 'about the mean: ' + h);
  const c = { x: 0, y: 2, z: 0, lx: 10, ly: 1, lz: 0 };
  const wall = (x) => (x < 4 ? 20 : 0); // a building west of x = 4
  assert.ok(clearShot(c, wall));
  assert.ok(c.x >= 4 && c.x < 10, 'pulled in front of the wall: ' + c.x);
  const open = { x: 0, y: 2, z: 0, lx: 10, ly: 1, lz: 0 };
  assert.equal(clearShot(open, () => 0), false);
  assert.equal(open.x, 0);
});

test('replay hit: the clip is drawn sharper, within the device cap', () => {
  assert.ok(Math.abs(replayRatio(848, 2.25, 1) - CLIP_MAX_W / 848) < 1e-9, 'fills a 1280 wide clip');
  assert.equal(replayRatio(848, 1.2, 1), 1.2, 'within the cap');
  assert.equal(replayRatio(400, 3, 1), REPLAY_RATIO_MAX, 'and the replay ceiling');
  assert.equal(replayRatio(1600, 2, 1.5), 1.5, 'never lower than now');
});

// The system with a walker at eye level: a fake chase and person mesh.
function footGame() {
  const events = { emit() {}, on() {} };
  const camera = {
    fov: 62,
    position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    look: null, lookAt(x, y, z) { this.look = [x, y, z]; }, updateProjectionMatrix() {},
  };
  const walker = { x: 0, z: 0, y: 0, px: 0, pz: 0, heading: 0, pheading: 0, life: 'ok' };
  const truck = { kind: 'car', x: -100, z: 0, y: 0, heading: 0, spec: { length: 9.5 }, mesh: mesh() };
  let first = true, held = 0;
  const chase = {
    isFirstPerson: () => first,
    holdChase(on) {
      if (on && first) { first = false; held++; return true; }
      if (!on && held) { first = true; held--; return true; }
      return false;
    },
  };
  const posed = [];
  const game = {
    time: 0, paused: false, events, camera, chase, vehicles: [truck],
    player: { vehicle: null, walker, x: 0, z: 0 },
    personMesh: mesh(),
    posePerson(w) { posed.push(w.speed); game.personMesh.position.set(w.x, w.y, w.z); game.personMesh.rotation.y = -w.heading; },
    hud: { toast() {} },
  };
  return { game, walker, truck, chase, posed };
}

test('replay hit system: first person gives way to Chase, the walker is shown and walks, the hit is framed', () => {
  const { game, walker, truck, chase, posed } = footGame();
  const sys = createReplaySystem(game, null);
  for (let i = 0; i < 60 * 10; i++) {
    game.time += DT;
    const t = game.time;
    if (t < 8) { walker.x += 1.4 * DT; truck.x = walker.x - 15 * (8 - t); }
    if (t >= 8 && walker.life === 'ok') walker.life = 'down';
    if (t >= 8) {
      // combat's layDown: the body tipped over
      game.personMesh.position.set(walker.x, 0.15, walker.z);
      game.personMesh.rotation.set(0, 0, Math.PI / 2);
    }
    sys.fixedUpdate(DT);
  }
  assert.equal(chase.isFirstPerson(), true);
  assert.ok(sys.open());
  assert.equal(chase.isFirstPerson(), false, 'Chase while it plays');
  let sawSide = false, minBack = Infinity, sawDown = false;
  for (let i = 0; i < 60 * 9; i++) {
    sys.always(DT);
    sys.render(1, DT);
    assert.equal(game.personMesh.visible, true, 'the walker is shown');
    const c = game.camera.position, m = game.personMesh.position;
    const d = Math.hypot(c.x - m.x, c.z - m.z);
    if (d < minBack) minBack = d;
    const look = game.camera.look;
    // The camera looks at the walker (within a few meters), never off down the street.
    assert.ok(Math.hypot(look[0] - m.x, look[2] - m.z) < 6, 'looks at the walker at ' + i);
    if (sys.player.shot === 1) sawSide = true;
    if (game.personMesh.rotation.z > 1) sawDown = true;
  }
  assert.ok(minBack > 1.5, 'never inside the body: ' + minBack);
  assert.ok(sawSide && sawDown, 'the side pan and the fall are in the clip');
  assert.ok(posed.some((s) => s > 1), 'the walk is animated from the record');
  assert.ok(sys.player.plan, 'the clip is planned round the hit');
  assert.ok(sys.close());
  assert.equal(chase.isFirstPerson(), true, 'first person back after');
});
