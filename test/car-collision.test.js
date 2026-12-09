// Cars against buildings and each other (owner report 0.22.0: "cars can
// still go through buildings and other cars"): a car shoved by another
// stays out of the walls, two fast cars meet instead of passing through
// each other in one step, and a long body has no gap between its circles.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createVehicle, stepVehicle, collideVehicles, sweepVehicles, bodyCircles, VEHICLE_SPECS } from '../src/entities/vehicle.js';
import { keepShown } from '../src/core/camfollow.js';
import { createCollisionWorld } from '../src/world/collision.js';

const DT = 1 / 60;

// A thin wall (0.4 m) along x, its near face at z = 3.
function wallWorld() {
  const col = createCollisionWorld();
  col.addBox(-60, 3, 60, 3.4, 10);
  return { collision: col, city: null, time: 0 };
}
const sideIn = (v) => v.z + v.spec.width / 2 - 3; // m of v's side past the wall's face

for (const [victim, rammer] of [['sedan', 'police'], ['compact', 'truck'], ['sedan', 'firetruck'], ['streetbike', 'citybus']]) {
  test(`${rammer} ramming a ${victim} against a wall never pushes it through`, () => {
    for (const speed of [15, 40, 70]) {
      const world = wallWorld();
      const a = createVehicle(victim, 0, 3 - VEHICLE_SPECS[victim].width / 2 - 0.2, 0);
      const b = createVehicle(rammer, 0, -12, Math.PI / 2);
      b.vz = speed;
      let worst = 0;
      for (let t = 0; t < 180; t++) {
        keepShown(a); keepShown(b);
        stepVehicle(a, null, DT, world);
        stepVehicle(b, { throttle: 1, brake: 0, steer: 0 }, DT, world);
        sweepVehicles(a, b, DT, world.collision);
        collideVehicles(a, b, world.collision);
        worst = Math.max(worst, sideIn(a), sideIn(b));
      }
      assert.ok(worst < 0.3, `${victim} at ${speed} m/s: ${worst.toFixed(2)} m into the wall`);
      assert.ok(a.z < 3 && b.z < 3, `${victim} at ${speed} m/s ended past the wall`);
    }
  });
}

// Two cars moving at constant velocity across each other's path: they
// must touch, and neither center may ever sit inside the other's body.
function inside(p, q) {
  const dx = p.x - q.x, dz = p.z - q.z, c = Math.cos(q.heading), s = Math.sin(q.heading);
  return Math.abs(dx * c + dz * s) < q.spec.length / 2 && Math.abs(-dx * s + dz * c) < q.spec.width / 2;
}
test('fast cars meet instead of passing through each other in one step', () => {
  const pairs = [['streetbike', 'sportbike'], ['streetbike', 'citybus'], ['sportbike', 'compact'], ['sedan', 'citybus'], ['compact', 'sports']];
  for (const [ia, ib] of pairs) for (const s of [40, 70, 90]) for (const ang of [0, 0.6, 1.57]) {
    const a = createVehicle(ia, -s * 0.75, 0, 0);
    const hb = Math.PI + ang;
    const b = createVehicle(ib, Math.cos(ang) * s * 0.75, Math.sin(ang) * s * 0.75, hb);
    let touched = false;
    for (let t = 0; t < 70 && !touched; t++) {
      keepShown(a); keepShown(b);
      a.x += s * DT;
      b.x += Math.cos(hb) * s * DT; b.z += Math.sin(hb) * s * DT;
      a.vx = s; b.vx = Math.cos(hb) * s; b.vz = Math.sin(hb) * s;
      sweepVehicles(a, b, DT);
      touched = collideVehicles(a, b);
      assert.ok(!inside(a, b) && !inside(b, a), `${ia} and ${ib} at ${s} m/s, ${ang}: one inside the other`);
    }
    assert.ok(touched, `${ia} and ${ib} at ${s} m/s, angle ${ang}: passed through without touching`);
  }
});

test('a sleeping car is swept against too, and a teleported one is not', () => {
  const a = createVehicle('streetbike', -1.5, 0, 0);
  const b = createVehicle('streetbike', 1.5, 0, Math.PI);
  b.asleep = true;
  keepShown(a);
  a.x += 4; a.vx = 240; // 4 m this step: from 1.5 m short of b to 1 m past it
  assert.equal(sweepVehicles(a, b, DT), true);
  assert.ok(a.x < b.x, 'put back on the near side');
  const c = createVehicle('sedan', -100, 0, 0);
  keepShown(c);
  c.x = 0; c.vx = 0; // a respawn: 100 m with no speed
  const d = createVehicle('sedan', -50, 0, 0);
  assert.equal(sweepVehicles(c, d, DT), false);
  assert.equal(c.x, 0);
});

test('a bus has no gap between its body circles: a post cannot pass through its side', () => {
  for (const id of ['citybus', 'schoolbus', 'firetruck', 'garbage', 'truck', 'sedan', 'streetbike']) {
    const s = VEHICLE_SPECS[id];
    const r = s.width / 2, half = Math.max(0, s.length / 2 - r), n = bodyCircles(s);
    assert.ok(2 * half / (n - 1) <= 1.8 * r + 1e-9, `${id}: circles too far apart`);
  }
  assert.equal(bodyCircles(VEHICLE_SPECS.sedan), 3, 'an ordinary car keeps three circles (same cost)');
  // A bus driving sideways at a post: the post meets the side, not the gap.
  const col = createCollisionWorld();
  col.addCircle(0, 3, 0.15, 3);
  const world = { collision: col, city: null, time: 0 };
  const bus = createVehicle('citybus', 0, 0, 0);
  for (let t = 0; t < 120; t++) {
    bus.vz = 8; bus.vx = 0; bus.yawRate = 0; bus.heading = 0;
    stepVehicle(bus, null, DT, world);
  }
  assert.ok(bus.z + bus.spec.width / 2 < 3 - 0.15 + 0.3, `bus side reached z ${(bus.z + bus.spec.width / 2).toFixed(2)}`);
});
