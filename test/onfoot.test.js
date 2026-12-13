import test from 'node:test';
import assert from 'node:assert/strict';
// A1 re-pin (deliberate, docs/DESIGN_SB.md 2.5): the player walks 1.6 m/s and
// runs 5.0 (were 2.4 and 6); the checks scale with the two constants.
import { PLAYER_WALK as W, PLAYER_RUN as R } from '../src/core/realfeel.js';
import { createWalker, stepWalker, findEnterable, exitPosition, AFLOAT_REACH } from '../src/entities/onfoot.js';
import { makeSpot, RAMP_LAND } from '../src/world/stunts.js';
import { createCollisionWorld } from '../src/world/collision.js';
import { createRng } from '../src/core/rng.js';

const DT = 1 / 60;
const emptyWorld = () => ({ collision: createCollisionWorld() });
const run = (w, controls, steps, world, cam = 0) => {
  for (let i = 0; i < steps; i++) stepWalker(w, controls, DT, world, cam);
};

test('forward stick moves along the camera heading', () => {
  const cam = Math.PI / 2; // looking toward +z
  const w = createWalker(0, 0, 0);
  run(w, { moveX: 0, moveY: 1, sprint: false }, 120, emptyWorld(), cam);
  assert.ok(w.z > W * 1.46, `z ${w.z}`); // (was 3.5 at 2.4 m/s)
  assert.ok(Math.abs(w.x) < 0.01);
  assert.ok(Math.abs(w.speed - W) < 0.05);
  assert.ok(w.moving);
  assert.ok(Math.abs(w.heading - cam) < 0.05, 'body faces travel direction');
  assert.ok(w.stride > 0, 'walk cycle advances');
});

test('right stick moves to the camera right', () => {
  const w = createWalker(0, 0, 0);
  run(w, { moveX: 1, moveY: 0, sprint: false }, 60, emptyWorld(), 0);
  // right of heading 0 is +z
  assert.ok(w.z > W * 0.625, `z ${w.z}`);
  assert.ok(Math.abs(w.x) < 0.01);
});

test('no controls: stands still', () => {
  const w = createWalker(0, 0, 0);
  run(w, { moveX: 0, moveY: 1 }, 30, emptyWorld());
  run(w, null, 120, emptyWorld());
  assert.ok(w.speed < 0.01);
  assert.equal(w.moving, false);
});

test('sprint is faster, drains stamina, then drops to walk', () => {
  const world = emptyWorld();
  const w = createWalker(0, 0, 0);
  run(w, { moveX: 0, moveY: 1, sprint: true }, 60, world);
  assert.ok(w.sprinting);
  assert.ok(w.speed > R * 0.9, `speed ${w.speed}`);
  assert.ok(w.stamina < 1 && w.stamina > 0.8);
  run(w, { moveX: 0, moveY: 1, sprint: true }, 60 * 20, world); // 20 s of run (owner 2026-12-09, deliberate: was 8)
  assert.equal(w.sprinting, false);
  assert.ok(w.stamina < 0.25);
  assert.ok(Math.abs(w.speed - W) < 0.1, `speed ${w.speed}`);
  const s = w.stamina;
  run(w, { moveX: 0, moveY: 1, sprint: false }, 60, world);
  assert.ok(w.stamina > s, 'regenerates');
});

test('wall blocks and the walker slides along it', () => {
  const world = emptyWorld();
  world.collision.addBox(2, -50, 6, 50, 10);
  const w = createWalker(0, 0, 0);
  // diagonal into the wall: forward (+x) and right (+z)
  run(w, { moveX: 1, moveY: 1, sprint: false }, 240, world);
  assert.ok(w.x <= 2 - 0.34, `x ${w.x}`);
  assert.ok(w.z > 4, `slid z ${w.z}`);
});

test('non-ground region blocks and slides', () => {
  const world = emptyWorld();
  world.city = { isGround: (x) => x < 3 };
  const w = createWalker(0, 0, 0);
  run(w, { moveX: 1, moveY: 1, sprint: false }, 240, world);
  assert.ok(w.x < 3, `x ${w.x}`);
  assert.ok(w.z > 4, `slid z ${w.z}`);
});

test('crafts near the ground push the walker out, airborne ones do not', () => {
  const world = emptyWorld();
  world.crafts = [{ x: 4, z: 0, y: 0, radius: 3 }];
  const w = createWalker(0, 0, 0);
  run(w, { moveX: 0, moveY: 1 }, 180, world);
  assert.ok(w.x <= 4 - 1.8 - 0.35 + 1e-6, `x ${w.x}`);
  world.crafts[0].y = 10;
  run(w, { moveX: 0, moveY: 1 }, 180, world);
  assert.ok(w.x > 4);
});

const craft = (x, z, extra = {}) => ({
  x, z, y: 0, heading: 0, speed: 0, wrecked: false, radius: 2.5,
  spec: { width: 2, length: 4.5 }, ...extra,
});

test('findEnterable picks the nearest valid craft', () => {
  const w = createWalker(0, 0, 0);
  const near = craft(3, 0), far = craft(-4, 0);
  const fast = craft(1.5, 0, { speed: 10 });
  const wreck = craft(0, 1.5, { wrecked: true });
  const air = craft(0, -1.5, { y: 5 });
  assert.equal(findEnterable(w, [far, fast, near, wreck, air]), near);
  assert.equal(findEnterable(w, [far]), far);
  assert.equal(findEnterable(w, [fast, wreck, air]), null);
  assert.equal(findEnterable(w, [craft(20, 0)]), null);
  assert.equal(findEnterable(w, []), null);
});

test('exitPosition prefers the left side, falls back when blocked', () => {
  const world = emptyWorld();
  const c = craft(0, 0);
  const out = { x: 0, z: 0, ok: false };
  exitPosition(c, world, out);
  assert.ok(out.ok);
  // left of heading 0 is -z
  assert.ok(Math.abs(out.x) < 1e-9 && Math.abs(out.z + 1.8) < 1e-9, `${out.x},${out.z}`);
  world.collision.addBox(-1, -3, 1, -1.2, 5);
  exitPosition(c, world, out);
  assert.ok(out.ok);
  assert.ok(Math.abs(out.z - 1.8) < 1e-9, 'right side');
  world.city = { isGround: (x, z) => z < -5 || x < -2 }; // only behind is ground
  exitPosition(c, world, out);
  assert.ok(out.ok);
  assert.ok(Math.abs(out.x + 3.05) < 1e-9 && Math.abs(out.z) < 1e-9, 'rear');
  world.city = { isGround: () => false };
  exitPosition(c, world, out);
  assert.equal(out.ok, false);
});

test('a boat is reached from further than a car (D 2026-12-13)', () => {
  const w = createWalker(0, 0, 0);
  // 2.5 * 0.7 + 3.2 = 4.95 m for a car; a boat AFLOAT_REACH m more.
  const d = 4.95 + AFLOAT_REACH * 0.5;
  assert.equal(findEnterable(w, [craft(d, 0)]), null);
  const boat = craft(d, 0, { kind: 'boat' });
  assert.equal(findEnterable(w, [boat]), boat);
});

test('exitPosition reaches a dock a stride further out with extra', () => {
  const world = emptyWorld();
  const c = craft(0, 0);
  const out = { x: 0, z: 0, ok: false };
  world.city = { isGround: (x, z) => z < -3.5 }; // a dock edge 3.5 m to the left
  exitPosition(c, world, out);
  assert.equal(out.ok, false);
  exitPosition(c, world, out, 2.4);
  assert.ok(out.ok);
  assert.ok(Math.abs(out.z + 4.2) < 1e-9, `${out.z}`);
});

test('walker goes up and over a stunt ramp, not through it (D 2026-12-13)', () => {
  const world = emptyWorld();
  const ramp = makeSpot('r', 'R', 10, 0, 0, RAMP_LAND, false);
  world.city = { isGround: () => true, rampSpots: [ramp] };
  const w = createWalker(0, 0, 0);
  run(w, { moveX: 0, moveY: 1 }, 30, world);
  assert.equal(w.ramp, 0);
  let top = 0;
  for (let i = 0; i < 1800 && w.x < 20; i++) {
    stepWalker(w, { moveX: 0, moveY: 1 }, DT, world, 0);
    top = Math.max(top, w.y);
  }
  assert.ok(w.x > 18, `crossed the ramp, x ${w.x}`);
  assert.ok(Math.abs(top - RAMP_LAND.height) < 1e-9, `top ${top}`);
  assert.equal(w.ramp, 0, 'back down off the far end');
  assert.equal(w.y, 0);
});

test('no NaN over 2000 random steps', () => {
  const rng = createRng(7);
  const world = emptyWorld();
  for (let i = 0; i < 30; i++) {
    const x = rng.range(-40, 40), z = rng.range(-40, 40);
    if (rng.chance(0.5)) world.collision.addBox(x, z, x + rng.range(1, 6), z + rng.range(1, 6), 8);
    else world.collision.addCircle(x, z, rng.range(0.2, 1.5), 4);
  }
  world.city = { isGround: (x, z) => x * x + z * z < 45 * 45 };
  world.crafts = [craft(5, 5), craft(-10, 3, { y: 1 })];
  const w = createWalker(0.5, 0.5, 0);
  const ctl = { moveX: 0, moveY: 0, sprint: false };
  for (let i = 0; i < 2000; i++) {
    if (i % 20 === 0) {
      ctl.moveX = rng.range(-1.2, 1.2);
      ctl.moveY = rng.range(-1.2, 1.2);
      ctl.sprint = rng.chance(0.4);
    }
    stepWalker(w, rng.chance(0.05) ? null : ctl, DT, world, rng.range(-7, 7));
    for (const k of ['x', 'z', 'heading', 'vx', 'vz', 'speed', 'stride', 'stamina']) {
      assert.ok(Number.isFinite(w[k]), `${k} at step ${i}`);
    }
    assert.ok(w.stamina >= 0 && w.stamina <= 1);
  }
});

// H4: the owner saw the walker run fast and then stall or crawl.
const bandCheck = (speeds, lo, hi, what) => {
  for (let i = 0; i < speeds.length; i++) assert.ok(speeds[i] >= lo && speeds[i] <= hi, `${what}: step ${i} speed ${speeds[i]}`);
};

test('H4: constant stick on open ground holds a tight speed band (walk, partial, sprint)', () => {
  for (const [mag, sprint, want] of [[1, false, W], [0.5, false, W * 0.5], [0.9, false, W * 0.9]]) {
    const w = createWalker(0, 0, 0);
    const world = emptyWorld();
    const sp = [];
    for (let i = 0; i < 600; i++) {
      stepWalker(w, { moveX: 0, moveY: mag, sprint }, DT, world, 0.7);
      if (i > 60) sp.push(w.speed);
    }
    bandCheck(sp, want * 0.97, want * 1.03, `stick ${mag}`);
  }
});

test('RUN with the stick half way out is the full run (owner 2026-12-09: "the run button doesn\'t make him run")', () => {
  const world = emptyWorld();
  const w = createWalker(0, 0, 0);
  run(w, { moveX: 0, moveY: 0.4, sprint: true }, 60, world);
  assert.ok(w.sprinting && Math.abs(w.speed - R) < R * 0.03, `speed ${w.speed}`);
});

test('H4: sprint eases in and out, never jumps by more than a step of the blend', () => {
  const w = createWalker(0, 0, 0);
  const world = emptyWorld();
  let prev = 0, maxJump = 0, minAfter = 99;
  for (let i = 0; i < 60 * 40; i++) {
    stepWalker(w, { moveX: 0, moveY: 1, sprint: true }, DT, world, 0);
    if (i > 30) maxJump = Math.max(maxJump, Math.abs(w.speed - prev));
    prev = w.speed;
    if (i > 60 * 15) minAfter = Math.min(minAfter, w.speed);
  }
  assert.ok(maxJump < 0.35, `speed changes by at most 0.35 m/s a step, got ${maxJump}`);
  assert.ok(minAfter > W * 0.95, `never stalls: ${minAfter}`);
});

test('H4: sliding along a wall at a shallow and a steep angle keeps moving', () => {
  for (const camAngle of [0.15, 0.6, 1.0]) {
    const world = emptyWorld();
    world.collision.addBox(5, -500, 9, 500, 10); // wall to the east, long
    const w = createWalker(0, 0, 0);
    const sp = [];
    // forward is cam heading: toward +x rotated by camAngle toward +z
    for (let i = 0; i < 500; i++) {
      stepWalker(w, { moveX: 0, moveY: 1, sprint: false }, DT, world, camAngle);
      if (i > 150) sp.push(w.speed);
    }
    assert.ok(w.x < 5 - 0.3, 'stays out of the wall');
    bandCheck(sp, W * 0.5, W * 1.03, `slide ${camAngle}`);
  }
});

test('H4: a push-out never shows as a sprint (speed capped)', () => {
  const world = emptyWorld();
  world.collision.addBox(-1, -1, 1, 1, 10);
  const w = createWalker(0.9, 0, 0);
  stepWalker(w, null, DT, world, 0);
  assert.ok(w.speed <= 7.3, `speed ${w.speed}`);
});
