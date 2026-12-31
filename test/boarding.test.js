import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOARD, BOARD_NONE, BOARD_IN, BOARD_OUT, createBoarding, makeBoardPose, planEnter, planExit,
  moveOutside, stepBoarding, stopBoarding, boardingPose,
} from '../src/core/boarding.js';
import { doorSkin } from '../src/render/cardoor.js';

const STEP = 1 / 60;
const SEAT = { x: -0.2, y: 0.05, z: -0.38 };
const HALF_W = 0.9, HALF_L = 2.3;
const enter = (ox, oz, door = true, sit = 1) => {
  const B = createBoarding();
  planEnter(B, {}, ox, oz, 0, SEAT.x, SEAT.y, SEAT.z, HALF_W, door, sit);
  return B;
};
// Walk the whole move in drawn frames; returns the poses.
const play = (B) => {
  const out = [];
  for (let i = 0; i < 200 && B.mode !== BOARD_NONE; i++) {
    out.push({ ...boardingPose(B, B.t, makeBoardPose()) });
    stepBoarding(B, STEP);
  }
  return out;
};

test('getting in is short: under a second from the furthest reach, about half a second from the door', () => {
  const near = enter(SEAT.x, -(HALF_W + 0.8));
  assert.ok(near.dur > 0.3 && near.dur < 0.6, `at the door ${near.dur}`);
  const far = enter(-3.4, -2.6);
  assert.ok(far.dur < 0.9, `from the far reach ${far.dur}`);
  const cross = enter(SEAT.x, HALF_W + 0.8);
  assert.ok(cross.cross && cross.dur > near.dur && cross.dur < 0.75, 'through the far door and across');
});

test('the figure starts where the player stood, ends in the seat, and never jumps', () => {
  for (const [ox, oz, door] of [[0.3, -1.7, true], [-3, -0.2, true], [0.4, 1.8, true], [-0.6, -1.4, false], [1.5, 1.2, false]]) {
    const B = enter(ox, oz, door);
    const P = play(B);
    assert.ok(Math.hypot(P[0].x - ox, P[0].z - oz) < 1e-9 && P[0].y === 0 && P[0].sit === 0, 'first frame: on the street, standing');
    const end = boardingPose(Object.assign(B, { mode: BOARD_IN }), B.dur, makeBoardPose());
    assert.ok(Math.hypot(end.x - SEAT.x, end.z - SEAT.z) < 1e-9 && Math.abs(end.y - SEAT.y) < 1e-9, 'last frame: the seat');
    assert.equal(end.sit, 1);
    assert.equal(end.hands, 1);
    assert.equal(end.door, 0);
    for (let i = 1; i < P.length; i++) {
      const d = Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y, P[i].z - P[i - 1].z);
      assert.ok(d < 0.2, `no jump between frames (${d.toFixed(3)} m at frame ${i})`);
      assert.ok(Math.abs(P[i].sit - P[i - 1].sit) < 0.2 && Math.abs(P[i].crouch - P[i - 1].crouch) < 0.2, 'the pose eases');
      assert.ok(P[i].w >= P[i - 1].w, 'always toward the seat');
    }
  }
});

test('the door is the one on the player\'s side, opens before the body passes and is shut at the end', () => {
  const L = enter(0, -1.8), R = enter(0, 1.8), back = enter(-3.2, 0.1);
  assert.equal(L.side, -1);
  assert.equal(R.side, 1);
  assert.equal(back.side, -1, 'from behind the car: the driver\'s own door');
  const P = play(L);
  const through = P.find((p) => Math.abs(p.z) < HALF_W); // the first frame inside the body side
  assert.ok(through && through.door > 0.9, 'open as the body passes the side');
  assert.ok(P.some((p) => p.door === 1));
  assert.ok(P[P.length - 1].door < 0.35, 'closing on the last frames');
  // No door on a bike, a boat or an aircraft.
  assert.ok(play(enter(0, -1.5, false)).every((p) => p.door === 0));
});

test('getting out plays backwards to wherever the player has run to', () => {
  const B = createBoarding();
  assert.equal(planExit(B, {}, SEAT.x, -(HALF_W + 0.8), SEAT.x, SEAT.y, SEAT.z, HALF_W, HALF_L, true), true);
  assert.equal(B.mode, BOARD_OUT);
  assert.ok(B.door && B.side === -1 && B.dur < 0.6);
  const a = { ...boardingPose(B, 0, makeBoardPose()) };
  assert.ok(Math.hypot(a.x - SEAT.x, a.z - SEAT.z) < 1e-9 && a.sit === 1, 'first frame: seated');
  // The player runs off at once: the body ends on the player, not on the first exit spot.
  let ox = SEAT.x, n = 0;
  const p = makeBoardPose();
  while (B.mode !== BOARD_NONE && n++ < 100) {
    ox += 6 * STEP;
    moveOutside(B, ox, -(HALF_W + 0.8));
    boardingPose(B, B.t, p);
    stepBoarding(B, STEP);
  }
  assert.ok(Math.hypot(p.x - ox, p.z + HALF_W + 0.8) < 0.45, 'within a stride of the running player on the last frame');
  assert.equal(p.sit, 0);
  // The right side (a blocked driver's door): across the cabin, a little longer.
  const R = createBoarding();
  planExit(R, {}, SEAT.x, HALF_W + 0.8, SEAT.x, SEAT.y, SEAT.z, HALF_W, HALF_L, true);
  assert.ok(R.cross && R.side === 1 && R.dur > B.dur);
  // Both sides blocked: out over the trunk, a climb and no door.
  const T = createBoarding();
  planExit(T, {}, -(HALF_L + 0.8), 0, SEAT.x, SEAT.y, SEAT.z, HALF_W, HALF_L, true);
  assert.ok(!T.door && T.arc === BOARD.CLIMB);
  assert.ok(boardingPose(T, T.dur / 2, makeBoardPose()).y > 0.4);
});

test('a rescue to the shore is not a step out: nothing plays', () => {
  const B = createBoarding();
  assert.equal(planExit(B, {}, 40, 12, 0, 0.5, 0, 1, 3, false), false);
  assert.equal(B.mode, BOARD_NONE);
  assert.equal(planEnter(B, {}, NaN, 0, 0, 0, 0, 0, 1, true), false);
  assert.equal(B.mode, BOARD_NONE);
});

test('a standing helm stays on its feet; a dock above the waterline is where the feet start', () => {
  const B = enter(-1, -2, false, 0);
  B.oy = 0.9;
  const P = play(B);
  assert.ok(P.every((p) => p.sit === 0));
  assert.equal(P[0].y, 0.9);
});

test('stopping and stepping: one end, no state left behind', () => {
  const B = enter(0, -1.8);
  let ends = 0;
  for (let i = 0; i < 120; i++) if (stepBoarding(B, STEP)) ends++;
  assert.equal(ends, 1);
  assert.equal(B.car, null);
  const C = enter(0, -1.8);
  stopBoarding(C);
  assert.equal(C.mode, BOARD_NONE);
  assert.equal(stepBoarding(C, STEP), false);
});

test('the door skin: outward painted triangles of one side, cut straight at the shut lines', () => {
  // A flat side panel at z = -0.9 from x -2 to 2, y 0 to 1.2 (two triangles), the same on the right,
  // and a tire (rubber class) in the same place.
  const P = [], N = [], K = [], I = [];
  const quad = (z, cls) => {
    const b = P.length / 3;
    for (const [x, y] of [[-2, 0], [2, 0], [2, 1.2], [-2, 1.2]]) { P.push(x, y, z); N.push(0, 0, Math.sign(z)); K.push(cls); }
    I.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  quad(-0.9, 0); quad(0.9, 0); quad(-0.95, 5);
  const attrs = [{ name: 'position', array: P, itemSize: 3 }, { name: 'normal', array: N, itemSize: 3 }, { name: 'aCls', array: K, itemSize: 1 }];
  const s = doorSkin(attrs, I, -1, -0.5, 0.7, 0.8, 0.5);
  assert.ok(s.count >= 6 && s.count % 3 === 0);
  let x0 = 9, x1 = -9, y1 = -9;
  for (let i = 0; i < s.count; i++) {
    const x = s.data[i * s.stride], y = s.data[i * s.stride + 1], z = s.data[i * s.stride + 2];
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    assert.equal(z, Math.fround(-0.9), 'the left side only, never the tire');
    assert.equal(s.data[i * s.stride + 6], 0, 'paint class kept');
  }
  assert.ok(Math.abs(x0 + 0.5) < 1e-6 && Math.abs(x1 - 0.7) < 1e-6 && Math.abs(y1 - 0.8) < 1e-6, 'cut at the three lines');
  assert.ok(Math.abs(s.hx - 0.7) < 1e-6 && Math.abs(s.hz - 0.9) < 1e-6, 'hinge at the front edge, on the skin');
  assert.equal(doorSkin(attrs, I, -1, 3, 4, 0.8, 0.5).count, 0, 'nothing there: no door');
});

// D 2026-12-31: "he is going through the door?" The open door is a solid leaf from its hinge.
test('boarding: the way to and from the seat never passes through the open door', () => {
  const halfW = 0.97, sx = -0.2, sy = 0.4, sz = -0.36;
  const hx = sx + BOARD.LEAF_AHEAD, c = Math.cos(BOARD.DOOR_OPEN), s = Math.sin(BOARD.DOOR_OPEN);
  const pose = makeBoardPose();
  // Distance from a point to the fully open leaf on the driver's side (z < 0).
  const toLeaf = (x, z) => {
    const ax = hx, az = -halfW, bx = hx - BOARD.LEAF_LEN * c, bz = -(halfW + BOARD.LEAF_LEN * s);
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (BOARD.LEAF_LEN * BOARD.LEAF_LEN)));
    return Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az));
  };
  for (const [ox, oz] of [[2.2, -1.6], [1.6, -2.4], [1.2, -1.3], [0.9, -3], [-1.5, -1.6], [-0.3, -2.5], [2.5, -1.1]]) {
    for (const plan of ['in', 'out']) {
      const B = createBoarding();
      const ok = plan === 'in' ? planEnter(B, {}, ox, oz, 0, sx, sy, sz, halfW, true) : planExit(B, {}, ox, oz, sx, sy, sz, halfW, 2.2, true);
      assert.ok(ok);
      let min = Infinity;
      for (let t = 0; t <= B.fd; t += 1 / 240) {
        boardingPose(B, t, pose);
        // Outside the car only: inside the opening the figure is past the door.
        if (pose.z < -halfW - 0.05 && pose.door > 0.5) min = Math.min(min, toLeaf(pose.x, pose.z));
      }
      assert.ok(min > 0.2, `${plan} from ${ox}, ${oz}: ${min.toFixed(2)} m from the open door`);
    }
  }
});
