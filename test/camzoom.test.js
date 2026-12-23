// The chase camera's pull-in is eased (core/camfollow.js zoomStep, fanLimit):
// the owner's 0.19.0 flight recorder showed camera jumps of 1.9 to 2.5 ft at
// 2 to 3 mph on the hotel plaza at map 4857, 339 (South Beach). The limit
// everywhere here is 0.3 m (1 ft) a frame at 60 frames a second.
import test from 'node:test';
import assert from 'node:assert/strict';
import { zoomStep, zoomRoom, fanLimit, fanReach, leadLimit, swingStep, SWING, ZOOM, LEAD } from '../src/core/camfollow.js';
import { CAM_JUMP_M } from '../src/core/flightrec.js';
import { createCollisionWorld, fillPropCollision, fillEdgeCollision, CAFE_CANOPY } from '../src/world/collision.js';
import { createMiamiCity } from '../src/world/miami.js';
import { attachExplore } from '../src/world/adventures.js';
import { planFronts } from '../src/world/sbfronts.js';
import { createChaseCamera } from '../src/render/chasecam.js';
import { createRng } from '../src/core/rng.js';
import { buildWorld } from '../scripts/collision-sweep.mjs';
import { readFileSync } from 'node:fs';

const DT = 1 / 60;
const FOOT = 0.3;

function fakeCamera() {
  const position = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
  const noop = () => {};
  return { fov: 62, near: 0.5, aspect: 2.2, position, lookAt: noop, rotateX: noop, rotateY: noop, rotateZ: noop, updateProjectionMatrix: noop };
}
function carCam() {
  const cam = fakeCamera();
  const chase = createChaseCamera(cam);
  chase.setMode('car');
  chase.setShake(0);
  return { cam, chase };
}
const gapOf = (cam, t) => Math.hypot(cam.position.x - t.x, cam.position.z - t.z);

test('zoomStep: in at most inMax m/s and under 1 ft a frame, there in a finite time, never past the wanted distance', () => {
  assert.ok(ZOOM.inMax * DT < FOOT && ZOOM.outMax * DT < FOOT, 'both caps under 1 ft a frame at 60 a second');
  let d = 6.9, frames = 0, worst = 0;
  while (d > 1.2 && frames < 600) {
    const n = zoomStep(d, 1.2, DT, 0);
    assert.ok(n < d && n >= 1.2, 'closer every frame, never past');
    worst = Math.max(worst, d - n);
    d = n; frames++;
  }
  assert.equal(d, 1.2, 'arrives exactly (no endless tail)');
  assert.ok(worst <= ZOOM.inMax * DT + 1e-12 && worst > 0.1, `largest step ${worst.toFixed(3)} m`);
  assert.ok(frames / 60 < 0.9 && frames / 60 > 0.3, `5.7 m in ${(frames / 60).toFixed(2)} s: eased, not a snap`);
  // The first frame of a 5.7 m pull is a capped step, not the whole way (it was 5.7 m at once).
  assert.ok(6.9 - zoomStep(6.9, 1.2, DT, 0) <= ZOOM.inMax * DT + 1e-12);
  // A long frame moves in proportion, no more.
  assert.ok(6.9 - zoomStep(6.9, 1.2, 0.042, 0) <= ZOOM.inMax * 0.042 + 1e-12);
  // And never more than stepMax in one frame, under what the flight recorder calls a camera jump.
  assert.ok(ZOOM.stepMax < CAM_JUMP_M);
  for (const dt of [0.042, 0.1, 0.25]) assert.ok(6.9 - zoomStep(6.9, 1.2, dt, 0) <= ZOOM.stepMax + 1e-12 && zoomStep(1.2, 6.9, dt, 9) - 1.2 <= ZOOM.stepMax + 1e-12, `${dt} s frame`);
  // Below the caps the ease is exact: two half frames give the place of one.
  const one = zoomStep(3, 2.5, DT, 0), two = zoomStep(zoomStep(3, 2.5, DT / 2, 0), 2.5, DT / 2, 0);
  assert.ok(Math.abs(one - two) < 1e-12);
  // Nothing moves without time, and nothing to do is nothing done.
  assert.equal(zoomStep(5, 2, 0, 0), 5);
  assert.equal(zoomStep(5, 5, DT, 9), 5);
});

test('zoomStep: out only after the line was clear for the hold time, then eased, capped, never past', () => {
  assert.equal(zoomStep(2, 6.4, DT, 0), 2, 'just cleared: stays');
  assert.equal(zoomStep(2, 6.4, DT, ZOOM.hold - 0.01), 2, 'still inside the hold');
  assert.equal(zoomStep(2, 6.4, DT, NaN), 2);
  let d = 2, worst = 0, t = 0;
  while (d < 6.39 && t < 20) {
    const n = zoomStep(d, 6.4, DT, ZOOM.hold + t);
    assert.ok(n > d && n <= 6.4);
    worst = Math.max(worst, n - d);
    d = n; t += DT;
  }
  assert.ok(worst <= ZOOM.outMax * DT + 1e-12 && worst < FOOT, `largest step out ${worst.toFixed(3)} m`);
  assert.ok(t > 1 && t < 4, `back out in ${t.toFixed(1)} s (slower than in)`);
  // An edge that leaves the line and comes back inside the hold time never pumps the camera.
  d = 6.4;
  let ups = 0, clear = 0;
  for (let i = 0; i < 600; i++) {
    const want = Math.floor(i / 8) % 2 ? 6.4 : 3; // in and out of the line every 0.13 s
    clear = zoomRoom(clear, d, want, DT);
    const n = zoomStep(d, want, DT, clear);
    if (n > d) ups++;
    d = n;
  }
  assert.equal(ups, 0, 'no step out while the edge keeps coming back');
  assert.equal(d, 3);
});

test('fanLimit: full limit on the nearest fan line, fanK m more for each further rad, the same on both sides', () => {
  assert.equal(fanLimit(3, 0), 3);
  assert.equal(fanLimit(3, ZOOM.fanStep), 3, 'a blocker on the first line may be anywhere up to the view line');
  assert.equal(fanLimit(3, -ZOOM.fanStep), 3);
  assert.ok(Math.abs(fanLimit(3, 2 * ZOOM.fanStep) - (3 + ZOOM.fanK * ZOOM.fanStep)) < 1e-12);
  assert.equal(fanLimit(3, -0.4), fanLimit(3, 0.4));
  // The fan reaches far enough to start the longest pull-in (the car chase's 6.4 m down to 1.2 m) in time,
  // and a corner swinging toward the line at up to 0.8 rad/s asks for no more than the ease can give.
  assert.ok(ZOOM.fanK * (ZOOM.fanN - 1) * ZOOM.fanStep >= 6.4 - 1.2 - 0.6);
  assert.ok(ZOOM.inMax / ZOOM.fanK >= 0.8);
});

test('heightAt(x, z, thin): round posts under the radius are left out, walls and thick things never', () => {
  const col = createCollisionWorld();
  col.addCircle(10, 0, 0.18, 7, 'lamp');
  col.addCircle(20, 0, 0.65, 0.9, 'planter');
  col.addBox(30, -1, 31, 1, 12, 'building');
  col.addSegment(40, -1, 40, 1, 0.1, 3, 'rail');
  assert.equal(col.heightAt(10, 0), 7, 'as before without the argument');
  assert.equal(col.heightAt(10, 0, ZOOM.thin), 0);
  assert.equal(col.heightAt(20, 0, ZOOM.thin), 0.9);
  assert.equal(col.heightAt(30.5, 0, ZOOM.thin), 12);
  assert.equal(col.heightAt(40, 0, ZOOM.thin), 3);
});

// A car at the origin facing +x turns on the spot (the camera swings round
// it) with a tower's corner behind it. Returns the largest step of the
// camera's distance a frame (scaled to 1/60 s), the nearest it came, and
// the frames it was inside the tower.
function swing(col, rate, dts = null, secs = 2 * Math.PI * 1.2 / rate) {
  const { cam, chase } = carCam();
  const t = { x: 0, z: 0, y: 0, heading: 0, pitch: 0, roll: 0, speed: 3, height: 1.2 };
  chase.update(t, DT, null, col);
  chase.snap(t);
  for (let i = 0; i < 30; i++) chase.update(t, DT, null, col);
  let g0 = gapOf(cam, t), worst = 0, near = g0, inside = 0, time = 0, i = 0;
  while (time < secs) {
    const dt = dts ? dts[i++ % dts.length] : DT;
    time += dt;
    t.heading = -Math.sin(time * rate / 1.2) * 1.2; // swings 1.2 rad each way, `rate` rad/s at most
    chase.update(t, dt, null, col);
    const g = gapOf(cam, t);
    worst = Math.max(worst, Math.abs(g - g0) * (DT / dt));
    near = Math.min(near, g);
    if (col.heightAt(cam.position.x, cam.position.z) > cam.position.y) inside++;
    g0 = g;
  }
  return { worst, near, inside, chase, cam, t };
}

test('chase camera: a wall corner that swings into the line pulls it in under 1 ft a frame, never a teleport, never inside', () => {
  const col = createCollisionWorld();
  // The end of a 1 m thick, 22 m high wall behind and to the side: as the car turns, its end at
  // z 1.5 comes into the view line 4.7 m out, 2.2 m short of the camera (the old code moved it there at once).
  col.addBox(-4.5, 1.5, -3.5, 30, 22, 'building');
  for (const rate of [0.3, 0.6, 0.8]) {
    const r = swing(col, rate);
    assert.ok(r.near < 4.6, `${rate} rad/s: pulled in to ${r.near.toFixed(2)} m (the wall is in the way)`);
    assert.ok(r.worst <= FOOT, `${rate} rad/s: largest camera step ${r.worst.toFixed(3)} m a frame (it was over 1 m)`);
    assert.equal(r.inside, 0, `${rate} rad/s: never inside the tower`);
  }
  // The same on a phone that misses frames (42 and 33 ms ones between the 16.7 ms ones).
  const r = swing(col, 0.6, [DT, DT, DT, 0.042, DT, DT, 0.033]);
  assert.ok(r.worst <= FOOT && r.inside === 0, `long frames: ${r.worst.toFixed(3)} m a 60th, inside ${r.inside}`);
  // Clear again: back out to the full distance, eased.
  const { chase, cam, t } = r;
  t.x = 300; t.heading = 0;
  chase.snap(t);
  for (let i = 0; i < 60; i++) chase.update(t, DT, null, col);
  assert.ok(Math.abs(gapOf(cam, t) - 6.4) < 0.4, `full distance in the open (${gapOf(cam, t).toFixed(2)} m)`);
});

test('chase camera: a lamp post or a palm trunk in the line does not move it at all', () => {
  const col = createCollisionWorld();
  col.addCircle(-3, 1.5, 0.18, 7, 'lamp');
  col.addCircle(-4, -1.2, 0.3, 8, 'palm');
  const r = swing(col, 0.6);
  assert.ok(r.near > 6, `stays out (${r.near.toFixed(2)} m)`);
  assert.ok(r.worst < 0.05, `no step (${r.worst.toFixed(3)} m)`);
});

test('chase camera: a wall edge going in and out of the line does not make it flicker', () => {
  const col = createCollisionWorld();
  col.addBox(-30, 2, -3, 30, 22, 'building');
  const { cam, chase } = carCam();
  const t = { x: 0, z: 0, y: 0, heading: 0, pitch: 0, roll: 0, speed: 3, height: 1.2 };
  chase.snap(t);
  // The camera line grazes the corner (0.59 rad) and wobbles 0.1 rad about it, 3 times a second.
  let ups = 0, last = 0, low = 99;
  for (let i = 0; i < 360; i++) {
    t.heading = -0.59 + Math.sin(i / 60 * 2 * Math.PI * 3) * 0.1;
    chase.update(t, DT, null, col);
    const d = chase.getSpeedSense().dist;
    if (i > 90) { if (d > last + 1e-9) ups++; low = Math.min(low, d); }
    last = d;
  }
  assert.ok(low < 5, `pulled in (${low.toFixed(2)} m)`);
  assert.equal(ups, 0, 'the distance never goes back out while the edge keeps coming back');
  assert.equal(col.heightAt(cam.position.x, cam.position.z) > cam.position.y, false);
});

test('South Beach, the hotel plaza at 4857, 339: slow drives round the walls, camera steps under 1 ft, never inside', () => {
  const col = buildWorld('south-beach').collision;
  const X = 4857, Z = 339;
  const free = (x, z, r) => {
    for (let a = 0; a < 6.28; a += 0.785) if (col.heightAt(x + Math.cos(a) * r, z + Math.sin(a) * r) > 0.3) return false;
    return col.heightAt(x, z) <= 0.3;
  };
  let pulledAll = 0;
  for (const speed of [1.1, 4]) { // 2.5 and 9 mph
    let worst = 0, inside = 0, pulled = 0, frames = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const rng = createRng(seed);
      let x, z;
      do { x = X + (rng.next() - 0.5) * 50; z = Z + (rng.next() - 0.5) * 50; } while (!free(x, z, 1.6));
      const { cam, chase } = carCam();
      const t = { x, z, y: 0, heading: rng.next() * 6.28, pitch: 0, roll: 0, speed, height: 1.2 };
      chase.update(t, DT, null, col);
      chase.snap(t);
      let g0 = -1, steer = 0, rev = 0;
      for (let s = 0; s < 60 * 25; s++) {
        // Wander; turn away from what is 4 m ahead; back up when stopped. No tighter than a 5.5 m circle.
        let want = Math.sin(s / 60 * 0.7 + seed) * 0.5;
        if (!free(t.x + Math.cos(t.heading) * 4, t.z + Math.sin(t.heading) * 4, 1.3)) want = free(t.x + Math.cos(t.heading + 0.8) * 4, t.z + Math.sin(t.heading + 0.8) * 4, 1.3) ? 1.2 : -1.2;
        steer += (want - steer) * Math.min(1, 4 * DT);
        const w = steer / 1.2 * speed / 5.5;
        if (rev > 0) {
          rev--;
          const bx = t.x - Math.cos(t.heading) * speed * 0.6 * DT, bz = t.z - Math.sin(t.heading) * speed * 0.6 * DT;
          if (free(bx, bz, 1)) { t.x = bx; t.z = bz; t.speed = -speed * 0.6; t.heading -= w * 0.6 * DT; } else { t.speed = 0; rev = 0; }
        } else {
          t.heading += w * DT;
          const nx = t.x + Math.cos(t.heading) * speed * DT, nz = t.z + Math.sin(t.heading) * speed * DT;
          if (free(nx, nz, 1)) { t.x = nx; t.z = nz; t.speed = speed; } else { t.heading -= w * DT; t.speed = 0; rev = Math.round(3 / speed / DT); }
        }
        chase.update(t, DT, null, col);
        if (s < 30) continue;
        const g = gapOf(cam, t);
        if (g0 >= 0) worst = Math.max(worst, Math.abs(g - g0));
        g0 = g;
        frames++;
        if (g < 5.5) pulled++;
        if (col.heightAt(cam.position.x, cam.position.z, ZOOM.thin) > cam.position.y) inside++;
      }
    }
    console.log(`# plaza at ${speed} m/s: largest camera step ${worst.toFixed(3)} m a frame over ${frames} frames, pulled in for ${pulled}, inside ${inside} (before: steps of 1.0 to 1.1 m)`);
    pulledAll += pulled;
    assert.ok(worst <= FOOT, `${speed} m/s: largest camera step ${worst.toFixed(3)} m`);
    assert.equal(inside, 0);
  }
  assert.ok(pulledAll > 300, `the walls did pull the camera in (${pulledAll} frames)`);
});

test('fanReach and swingStep: the fan allows less for a fast swing, the catch-up turn is capped and slower while pulling in', () => {
  assert.equal(fanReach(0), ZOOM.fanK);
  assert.equal(fanReach(0.5), ZOOM.fanK);
  assert.equal(fanReach(-0.5), ZOOM.fanK);
  assert.ok(Math.abs(fanReach(4) - ZOOM.inMax * 0.8 / 4) < 1e-9);
  assert.equal(fanReach(-4), fanReach(4));
  for (let w = 0.1; w < 14; w += 0.1) assert.ok(fanReach(w) * w <= Math.max(ZOOM.fanK * w, ZOOM.inMax * 0.8) + 1e-9 && fanReach(w) <= ZOOM.fanK);
  assert.equal(fanLimit(3, 0.42, 4), 3 + 4 * (0.42 - ZOOM.fanStep));
  assert.equal(fanLimit(3, -0.42), fanLimit(3, 0.42, ZOOM.fanK));
  assert.equal(swingStep(0.001, DT), 0.001);
  assert.ok(Math.abs(swingStep(1, DT) - SWING.rate * DT) < 1e-12);
  assert.ok(Math.abs(swingStep(-1, DT) + SWING.rate * DT) < 1e-12);
  assert.ok(Math.abs(swingStep(1, DT, true) - SWING.slow * DT) < 1e-12);
  assert.equal(swingStep(1, 0), 0);
  assert.ok(SWING.slow < ZOOM.inMax / ZOOM.fanK && SWING.slow < SWING.rate);
});

test('South Beach: a car that stops reversing beside a building: the camera swings back behind it without a jump (the burn-in: 1.1 to 1.4 m)', () => {
  const w = buildWorld('south-beach');
  fillPropCollision(w.city, w.collision);
  fillEdgeCollision(w.city, w.collision);
  const col = w.collision;
  // Where the burn-in saw it: story A2 on Collins Avenue (780x360 at night) and the turn leg in portrait.
  const spots = [[4803.7, 152.35, 3.06], [4908, -56, 1.6]];
  let worstAll = 0, slowest = 0;
  for (const [X, Z, HD] of spots) {
    for (const hz of [120, 60, 30]) {
      const dt = 1 / hz, lim = Math.max(0.3048, ZOOM.inMax * dt * 1.02);
      for (let k = 0; k < 24; k++) {
        const { cam, chase } = carCam();
        const t = { x: X, z: Z, y: 0, heading: -Math.PI + (k / 24) * 2 * Math.PI, pitch: 0, roll: 0, speed: -3.5, height: 1.2 };
        chase.snap(t);
        // Reversing over 2 m/s the camera holds its heading; the car turns; then it slows and the camera follows.
        for (let i = 0; i < hz; i++) chase.update(t, dt, null, col);
        t.heading = HD;
        for (let i = 0; i < hz / 2; i++) chase.update(t, dt, null, col);
        let prev = gapOf(cam, t), worst = 0, done = -1;
        for (let i = 0; i < hz * 6; i++) {
          t.speed = Math.min(0, -3.5 + (i / hz) * 6);
          chase.update(t, dt, null, col);
          const g = gapOf(cam, t);
          worst = Math.max(worst, Math.abs(g - prev));
          prev = g;
          let d = Math.atan2(t.z - cam.position.z, t.x - cam.position.x) - HD;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          if (done < 0 && Math.abs(d) < 0.15) done = i / hz;
        }
        assert.ok(worst <= lim, `${X}, ${Z} at ${hz} Hz from ${t.heading.toFixed(2)}: camera step ${worst.toFixed(2)} m (limit ${lim.toFixed(2)})`);
        assert.ok(done >= 0, `${X}, ${Z} at ${hz} Hz, turn ${k}: the camera got back behind the car`);
        worstAll = Math.max(worstAll, worst);
        slowest = Math.max(slowest, done);
      }
    }
  }
  console.log(`# swing back after reversing: largest camera step ${worstAll.toFixed(2)} m over 144 swings, back behind the car within ${slowest.toFixed(1)} s (before: 31 of 72 jumped, up to 1.38 m)`);
  assert.ok(slowest < 5, `back behind the car within ${slowest.toFixed(1)} s`);
});

// The 2 hour soak: backing up at 20 mph (8.9 m/s) toward a wall, the camera (it stays behind
// the car while it reverses) reached the wall first and was pulled in 1.13 m in one frame.
// The ease ran its rate behind a distance that shrank at the car's speed, so the eased
// point got into the wall and the last resort moved it. Now the ease keeps up (zoomStep lead).
test('chase camera: reversing fast toward a wall, the camera is pulled in at the car\'s speed, never in one move (it was 1.13 m)', () => {
  for (const hz of [120, 60, 30]) {
    for (const v of [4, 8.9, 11]) {
      const col = createCollisionWorld();
      col.addBox(-61, -40, -60, 40, 22, 'building');
      const { cam, chase } = carCam();
      const dt = 1 / hz;
      const t = { x: 0, z: 0, y: 0, heading: 0, pitch: 0, roll: 0, speed: -v, height: 1.2 };
      chase.snap(t);
      let prev = gapOf(cam, t), worst = 0, inside = 0, near = prev;
      // Until the car's tail is at the wall.
      while (t.x > -57) {
        t.x -= v * dt;
        chase.update(t, dt, null, col);
        const g = gapOf(cam, t);
        worst = Math.max(worst, Math.abs(g - prev));
        prev = g;
        near = Math.min(near, g);
        if (col.heightAt(cam.position.x, cam.position.z, ZOOM.thin) > cam.position.y) inside++;
      }
      const lim = Math.max(FOOT, ZOOM.inMax * dt * 1.02);
      assert.ok(near < 4, `${v} m/s at ${hz} Hz: the wall pulled the camera in (${near.toFixed(2)} m)`);
      assert.ok(worst <= lim, `${v} m/s at ${hz} Hz: largest camera step ${worst.toFixed(3)} m (limit ${lim.toFixed(2)})`);
      assert.equal(inside, 0, `${v} m/s at ${hz} Hz: never inside the wall`);
    }
  }
});

test('zoomStep: a wanted distance that shrinks steadily is followed at its own speed (lead), within the same caps', () => {
  // Without a lead the ease trails a distance closing at 9 m/s by 9 / inRate = 0.75 m.
  let cur = 6.4, want = 6.4, lag = 0;
  for (let i = 0; i < 40; i++) { want -= 9 * DT; cur = zoomStep(cur, want, DT); lag = Math.max(lag, cur - want); }
  assert.ok(lag > 0.5, `trails by ${lag.toFixed(2)} m without it`);
  cur = 6.4; want = 6.4; lag = 0;
  for (let i = 0; i < 40; i++) { want -= 9 * DT; const c2 = zoomStep(cur, want, DT, Infinity, 9 * DT); assert.ok(cur - c2 <= ZOOM.inMax * DT + 1e-9 && cur - c2 <= ZOOM.stepMax + 1e-9); cur = c2; lag = Math.max(lag, cur - want); }
  assert.ok(lag < 0.01, `keeps up with it (${lag.toFixed(3)} m)`);
  // Never past the wanted distance, never over the caps, nothing for a lead when the distance is already there.
  assert.equal(zoomStep(5, 4.99, DT, Infinity, 3), 4.99);
  assert.ok(Math.abs(zoomStep(6, 1, DT, Infinity, 3) - (6 - ZOOM.inMax * DT)) < 1e-9);
  assert.equal(zoomStep(5, 5, DT, Infinity, 3), 5);
  assert.ok(Math.abs(zoomStep(6, 1, 0.25, Infinity, 3) - (6 - ZOOM.stepMax)) < 1e-9);
});

// The 2 hour soak: 0.59 m camera jump on foot a moment after leaving a shop (South Beach,
// map 4836, 471). The cut out of the room was placed with the walls of the room (the world
// of the last update), so the camera stood behind the shop front and the last resort pulled
// it in a few frames later. The cut now gets the world the camera is in.
test('chase camera: a cut between worlds (out of a shop) is placed with the new world\'s walls, no jump after it (it was up to 3.9 m)', () => {
  const w = buildWorld('south-beach');
  const col = w.collision;
  fillPropCollision(w.city, col);
  fillEdgeCollision(w.city, col);
  const room = createCollisionWorld();
  let cuts = 0;
  for (const [x0, z0, hd] of [[4826, 485, 5.89], [4824, 457, 0.79], [4828, 463, 1.18], [4830, 471, 5.89]]) {
    for (const given of [false, true]) {
      const cam = fakeCamera();
      const chase = createChaseCamera(cam);
      chase.setMode('foot');
      chase.setShake(0);
      const t = { x: x0, z: z0, y: 0, heading: hd, pitch: 0, roll: 0, speed: 6, height: 1.5, vehicle: null, boost: 0, dt: -1 };
      // Inside the room first: its (empty) world is the last one seen.
      chase.snap(t, room);
      chase.update(t, DT, null, room);
      if (given) chase.snap(t, col); else chase.snap(t);
      let prev = gapOf(cam, t), worst = 0;
      const c = Math.cos(hd), s = Math.sin(hd);
      for (let i = 0; i < 120; i++) {
        const r = col.resolveCircle(t.x + c * 6 * DT, t.z + s * 6 * DT, 0.4, 0);
        t.x = r.x; t.z = r.z;
        chase.update(t, DT, null, col);
        const g = gapOf(cam, t);
        worst = Math.max(worst, Math.abs(g - prev));
        prev = g;
      }
      if (given) assert.ok(worst <= FOOT, `at ${x0}, ${z0}: largest camera step after the cut ${worst.toFixed(2)} m`);
      else if (worst > FOOT) cuts++;
    }
  }
  assert.ok(cuts >= 3, 'without the world given these spots jump (the test would notice a change of the spots)');
  // The game hands the cut the world it hands the update.
  const src = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  assert.match(src, /chase\.snap\(camTarget, camCol\)/);
  assert.match(src, /chase\.update\(camTarget, dt, input, camCol\)/);
});

// The 2 hour soaks, three times: backing up at 20 mph the camera (it stays where it was while
// the car reverses) was pulled in 1.1 to 1.4 m in one frame. South Beach, map 4822, 490: the
// car goes west, the camera north-east of it; its line is carried sideways onto a building's
// corner at the car's speed, so the free distance drops 3 m from one frame to the next. The
// line is now also looked at from where the car will be (core/camfollow.js LEAD).
test('chase camera: carried sideways onto a corner (backing up at 20 mph at map 4822, 490), it is pulled in ahead of time, never in one move (it was 1.44 m)', () => {
  const w = buildWorld('south-beach');
  const col = w.collision;
  fillPropCollision(w.city, col);
  fillEdgeCollision(w.city, col);
  for (const hz of [120, 60, 30]) {
    for (const v of [5, 8.98, 13]) {
      const { cam, chase } = carCam();
      const dt = 1 / hz;
      // One second of travel before the place of the soak's trail, the camera at the bearing it had there.
      const t = { x: 4823.58 + v, z: 490.26, y: 0, heading: 2.03, pitch: 0, roll: 0, speed: -v, height: 1.2 };
      chase.snap(t, col);
      let prev = gapOf(cam, t), worst = 0, near = prev;
      for (let i = 0; i < hz * 2.2; i++) {
        const sec = i * dt;
        t.x -= v * dt;
        // The car's nose comes round (the camera does not follow a car that reverses).
        t.heading = sec < 0.2 ? 2.03 + (-0.071 - 2.03) * (sec / 0.2) : sec < 1 ? -0.071 : -0.071 - Math.min(0.5, (sec - 1) * (sec - 1) * 14);
        chase.update(t, dt, null, col);
        const g = gapOf(cam, t);
        worst = Math.max(worst, Math.abs(g - prev));
        prev = g;
        near = Math.min(near, g);
      }
      const lim = Math.max(FOOT, ZOOM.inMax * dt * 1.02);
      assert.ok(near < 4.2, `${v} m/s at ${hz} Hz: the corner pulled the camera in (${near.toFixed(2)} m)`);
      assert.ok(worst <= lim, `${v} m/s at ${hz} Hz: largest camera step ${worst.toFixed(3)} m (limit ${lim.toFixed(2)})`);
    }
  }
});

test('leadLimit: the room a line that will be blocked leaves, by the time until then', () => {
  assert.equal(leadLimit(3, 0), 3, 'blocked now: what is free');
  assert.ok(Math.abs(leadLimit(3, 0.25) - (3 + ZOOM.inMax * 0.9 * 0.25)) < 1e-12, 'later: plus what the ease covers, with a tenth in hand');
  assert.ok(leadLimit(3, 0.25) - leadLimit(3, 0.25 - 1 / 60) < ZOOM.inMax / 60, 'it comes in slower than the ease can go');
  assert.equal(leadLimit(3, -1), 3);
  assert.ok(LEAD.t * ZOOM.inMax * 0.9 >= 5, 'far enough ahead for a full pull-in');
});

test('canopyAt: a cafe canopy and a walkable umbrella prop block their shade band only, the pole cells reach past their own cell', () => {
  const col = createCollisionWorld();
  col.addCanopy(10, 10, CAFE_CANOPY.r, CAFE_CANOPY.y0, CAFE_CANOPY.y1);
  assert.ok(col.canopyAt(10.8, 10.8, 2.4), 'in the shade');
  assert.equal(col.canopyAt(10.8, 10.8, 2.4), CAFE_CANOPY.y0, 'its bottom');
  assert.ok(!col.canopyAt(10.8, 10.8, 1.2), 'under it (where the walker stands)');
  assert.ok(col.canopyAt(10.8, 10.8, 1.9, 0.3), 'just under it, with the pad');
  assert.ok(!col.canopyAt(12, 12, 2.4), 'beside it');
  // A beach umbrella: its pole (walk: true, so a flat circle) in the cell west of x 32; its shade reaches over.
  const s = col.addCircle(31.5, 5, 0.35, 0.01, 'prop');
  s.ptype = 'umbrella';
  assert.ok(col.canopyAt(32.5, 5, 2.2), 'the shade in the next cell');
  assert.ok(!col.canopyAt(32.5, 5, 3.5), 'above it');
  s.off = true;
  assert.ok(!col.canopyAt(32.5, 5, 2.2), 'a smashed umbrella shades nothing');
  // heightAt and the cars never meet a canopy.
  assert.equal(col.heightAt(10.8, 10.8), 0);
});

test('on foot a canopy between the camera and the walker is looked under, not over; a car keeps its height', () => {
  for (const kind of ['foot', 'car']) {
    const y = [];
    for (const shade of [false, true]) {
      const col = createCollisionWorld();
      if (shade) col.addCanopy(-2.6, 0, CAFE_CANOPY.r, CAFE_CANOPY.y0, CAFE_CANOPY.y1);
      const cam = fakeCamera(), chase = createChaseCamera(cam);
      chase.setMode(kind);
      chase.setShake(0);
      // The walker's target is 1.5 m up, as game.js passes it (the foot view's heights are above that).
      const t = { x: 0, z: 0, y: 0, heading: 0, pitch: 0, roll: 0, speed: 0, height: kind === 'foot' ? 1.5 : 0 };
      for (let i = 0; i < 120; i++) chase.update(t, DT, null, col);
      y.push(cam.position.y);
    }
    if (kind === 'foot') assert.ok(y[0] > CAFE_CANOPY.y0 && y[1] < CAFE_CANOPY.y0, `over ${y[0]}, under ${y[1]}`);
    else assert.equal(y[0], y[1]);
  }
});

test('South Beach, the Caribe Arms cafe tables at 4893, 158 (phone flag 13): the on-foot camera never sits in an umbrella, steps under 1 ft', () => {
  const city = createMiamiCity(JSON.parse(readFileSync(new URL('../src/world/data/south-beach.json', import.meta.url), 'utf8')), { region: 'south-beach' });
  attachExplore(city);
  city.fronts = planFronts(city);
  const col = buildWorld('south-beach', city).collision;
  const tables = [];
  for (const f of city.fronts) for (const t of f.tables) if (Math.hypot(t.x - 4893, t.z - 158) < 14) tables.push(t);
  assert.ok(tables.length >= 2, `the cafe tables are there (${tables.length})`);
  let inside = 0, frames = 0, worst = 0, dipped = 0, rise = 0;
  for (const t0 of tables) {
    for (let k = 0; k < 8; k++) {
      // Walk past the table at 1.4 m/s, turning slowly, the camera behind.
      const cam = fakeCamera();
      const chase = createChaseCamera(cam);
      chase.setMode('foot');
      chase.setShake(0);
      const hd = k * Math.PI / 4;
      const t = { x: t0.x - Math.cos(hd) * 3 + Math.sin(hd) * 2, z: t0.z - Math.sin(hd) * 3 - Math.cos(hd) * 2, y: 0, heading: hd, pitch: 0, roll: 0, speed: 1.4, height: 0 };
      chase.update(t, DT, null, col);
      chase.snap(t);
      let g0 = -1, y0 = -1;
      for (let s = 0; s < 60 * 6; s++) {
        t.heading += 0.25 * DT;
        t.x += Math.cos(t.heading) * 1.4 * DT; t.z += Math.sin(t.heading) * 1.4 * DT;
        chase.update(t, DT, null, col);
        const g = gapOf(cam, t);
        if (g0 >= 0) worst = Math.max(worst, Math.abs(g - g0));
        g0 = g;
        if (y0 >= 0) rise = Math.max(rise, Math.abs(cam.position.y - y0));
        y0 = cam.position.y;
        frames++;
        if (cam.position.y < 2.3) dipped++;
        if (col.canopyAt(cam.position.x, cam.position.z, cam.position.y)) { inside++; }
      }
    }
  }
  console.log(`# cafe tables: ${frames} frames, camera in a canopy ${inside}, under one ${dipped}, largest step ${worst.toFixed(3)} m, largest rise or dip ${rise.toFixed(3)} m`);
  assert.equal(inside, 0, 'never in the shade');
  assert.ok(dipped > 0, 'the camera did dip under the canopies');
  assert.ok(worst <= FOOT && rise <= FOOT, `largest camera step ${worst.toFixed(3)} m, rise or dip ${rise.toFixed(3)} m a frame`);
});
