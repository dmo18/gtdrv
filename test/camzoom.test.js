// The chase camera's pull-in is eased (core/camfollow.js zoomStep, fanLimit):
// the owner's 0.19.0 flight recorder showed camera jumps of 1.9 to 2.5 ft at
// 2 to 3 mph on the hotel plaza at map 4857, 339 (South Beach). The limit
// everywhere here is 0.3 m (1 ft) a frame at 60 frames a second.
import test from 'node:test';
import assert from 'node:assert/strict';
import { zoomStep, zoomRoom, fanLimit, ZOOM } from '../src/core/camfollow.js';
import { CAM_JUMP_M } from '../src/core/flightrec.js';
import { createCollisionWorld } from '../src/world/collision.js';
import { createChaseCamera } from '../src/render/chasecam.js';
import { createRng } from '../src/core/rng.js';
import { buildWorld } from '../scripts/collision-sweep.mjs';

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
