// Owner, phone play (2026-12-08): "The steering ratio is still totally
// messed up. You could turn all you want, but the vehicle keeps going
// forward." Measured in node: with full input every car class already turns
// hard at city speed (sedan 3.7 m radius at 20 mph, 16 m at 45), so the loss
// was before the car: the touch wheel. Turning the drawn wheel with the thumb
// in its lower half (clockwise there the thumb moves left) gave -0.16 for a
// quarter turn from 6 to 9 o'clock and -0.56 for 6 to 8 (the wrong way),
// and circling near the hub gave 0.28. These tests pin that every steering
// path reaches full lock, that a turn of the wheel anywhere on it is read
// as a turn, that straight slides are read as before, and that full lock
// takes a city corner and a U-turn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDragSteer } from '../src/ui/wheel.js';
import { wheelCurve, sliderRaw, tiltToSteer, createInput, steerTravel } from '../src/core/input.js';
import * as V from '../src/entities/vehicle.js';
import { createRng } from '../src/core/rng.js';

const DEG = Math.PI / 180;
// A stroke of the thumb (3 px moves, seeded jitter of `noise` px) on a wheel centered at (100, 100).
function stroke(pts, noise = 0, seed = 1) {
  const rng = createRng(seed);
  const t = createDragSteer();
  t.down(pts[0][0], pts[0][1], 100, 100);
  let lo = 0, hi = 0;
  for (let i = 1; i < pts.length; i++) {
    const r = t.move(pts[i][0] + (noise ? rng.range(-noise, noise) : 0), pts[i][1] + (noise ? rng.range(-noise, noise) : 0));
    if (r < lo) lo = r;
    if (r > hi) hi = r;
  }
  return { end: t.raw, lo, hi };
}
const arc = (r, a0, a1) => {
  const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) * DEG * r / 3));
  return Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * DEG; return [100 + r * Math.cos(a), 100 + r * Math.sin(a)]; });
};
const line = (x0, y0, x1, y1) => {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 3);
  return Array.from({ length: n + 1 }, (_, i) => [x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n]);
};

test('a quarter turn of the wheel is full lock wherever the thumb is on it (rim and inner ring, both ways)', () => {
  // Screen angles: 0 is 3 o'clock, 90 is 6 o'clock; clockwise (a right turn) increases.
  for (const noise of [0, 0.5, 1]) {
    for (const r of [45, 60, 75]) {
      for (let a0 = 0; a0 < 360; a0 += 15) {
        for (const dir of [1, -1]) {
          const s = stroke(arc(r, a0, a0 + dir * 90), noise, a0 + r);
          assert.ok(s.end * dir >= 0.9, `r ${r} from ${a0} deg ${dir > 0 ? 'clockwise' : 'counterclockwise'} noise ${noise}: ${s.end.toFixed(2)}`);
          const wrong = dir > 0 ? -s.lo : s.hi;
          assert.ok(wrong <= 0.7, `r ${r} from ${a0} dir ${dir} noise ${noise}: ${wrong.toFixed(2)} the wrong way on the way`);
        }
      }
    }
  }
  // The owner's case: the thumb low on the wheel, turned clockwise (was -0.16 and -0.56).
  assert.ok(stroke(arc(55, 90, 180)).end >= 0.99);
  assert.ok(stroke(arc(55, 90, 150)).end >= 0.9);
  // A wider circle near the hub, inside the 40 px core (was 0.28 for a quarter turn).
  assert.ok(stroke(arc(36, 180, 300)).end >= 0.99);
});

test('straight slides are read as before: the way the finger goes, full at 80 px, at every height across the wheel', () => {
  for (const noise of [0, 0.5, 1]) {
    for (let y = 20; y <= 180; y += 10) {
      for (const dir of [1, -1]) {
        const x0 = 100 - dir * 50;
        const s = stroke(line(x0, y, x0 + dir * 100, y), noise, y + dir);
        assert.ok(s.end * dir >= 0.999, `slide at y ${y} dir ${dir} noise ${noise}: ${s.end.toFixed(2)}`);
        assert.ok((dir > 0 ? -s.lo : s.hi) <= 1e-9, `slide at y ${y} dir ${dir} noise ${noise} went the wrong way`);
      }
    }
  }
  // A thumb's natural arc about its own base (a long radius) is a slide too.
  for (const dir of [1, -1]) {
    const bx = -150, by = 350, R = Math.hypot(250, 210), a0 = Math.atan2(-210, 250);
    const pts = Array.from({ length: 40 }, (_, i) => { const a = a0 + dir * (100 / R) * i / 39; return [bx + R * Math.cos(a), by + R * Math.sin(a)]; });
    const s = stroke(pts);
    assert.ok(s.end * dir >= 0.5 && (dir > 0 ? -s.lo : s.hi) <= 0.05, `thumb arc ${dir}: ${s.end.toFixed(2)}`);
  }
});

test('slider, tilt and keyboard reach full lock; the curve keeps full input full', () => {
  assert.equal(wheelCurve(1), 1);
  assert.equal(sliderRaw(steerTravel('slider'), 0), 1);
  assert.equal(sliderRaw(-steerTravel('slider'), 0), -1);
  assert.equal(tiltToSteer(1.5 + steerTravel('tilt')), 1);
  const input = createInput();
  const key = input.addSource({ steer: 0, steerKey: 1 });
  let n = 0;
  while (input.steer < 1 && n < 60) { input.poll(); n++; }
  assert.equal(input.steer, 1);
  assert.ok(n <= 19, `keyboard full after ${n} steps`);
  key.steerKey = 0; key.steer = 0;
});

const DT = 1 / 60, MPH = 2.23694;
function hold(v, c, u) {
  const e = u - v.speed;
  c.throttle = Math.max(0, Math.min(1, e * 0.8 + 0.15));
  c.brake = e < -0.5 ? Math.min(1, -e * 0.3) : 0;
}
// Full input held from straight at mph (pedals hold the speed, no braking for
// the corner): the travel along and across the old street until the heading is 90 degrees.
function corner(id, mph, deg = 90) {
  const v = V.createVehicle(id, 0, 0, 0), u = mph / MPH;
  v.vx = u; v.speed = u;
  const c = { steer: 0, throttle: 0, brake: 0, handbrake: false, steerShape: true };
  for (let i = 0; i < 30; i++) { hold(v, c, u); V.stepVehicle(v, c, DT, {}); }
  const x0 = v.x, z0 = v.z;
  let head = 0, last = v.heading, along = 0, across = 0;
  for (let i = 0; i < 600 && head < deg * DEG; i++) {
    c.steer = 1; hold(v, c, u); V.stepVehicle(v, c, DT, {});
    head += Math.atan2(Math.sin(v.heading - last), Math.cos(v.heading - last)); last = v.heading;
    along = Math.max(along, v.x - x0); across = Math.max(across, v.z - z0);
  }
  return { head: head / DEG, along, across };
}

test('full lock takes a 90 degree city corner (12 m junction) at 15 to 25 mph without braking, every class', () => {
  V.setHandlingMode('arcade');
  V.setHandlingPreset('standard');
  for (const id of ['compact', 'sedan', 'sports', 'suv', 'pickup', 'van', 'truck', 'streetbike']) {
    for (const mph of [15, 20, 25]) {
      const r = corner(id, mph);
      assert.ok(r.head >= 90, `${id} ${mph} mph: only ${r.head.toFixed(0)} deg`);
      assert.ok(r.along <= 12 && r.across <= 12, `${id} ${mph} mph: ${r.along.toFixed(1)} m along, ${r.across.toFixed(1)} m across`);
    }
  }
});

test('full lock U-turn at walking pace fits a two-way street (12 m curb to curb) for the cars', () => {
  V.setHandlingMode('arcade');
  V.setHandlingPreset('standard');
  for (const id of ['compact', 'sedan', 'sports', 'suv', 'pickup', 'van']) {
    const r = corner(id, 5, 180);
    const w = V.VEHICLE_SPECS[id].width;
    assert.ok(r.head >= 180 && r.across + w <= 12, `${id}: ${r.across.toFixed(1)} m across plus ${w} m body`);
  }
});
