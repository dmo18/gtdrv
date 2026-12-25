import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createChaseCamera } from '../src/render/chasecam.js';

const target = { x: 100, z: 50, y: 0, heading: 0, pitch: 0, roll: 0, speed: 12, height: 1.2 };
const settle = (cam, chase, n = 120) => {
  for (let i = 0; i < n; i++) chase.update(target, 1 / 60, null, null);
  return cam.position.clone();
};

test('VIEW cycles through distinct camera views for every kind', () => {
  for (const kind of ['car', 'foot', 'boat', 'plane', 'heli']) {
    const cam = new THREE.PerspectiveCamera(62, 2, 0.5, 1800);
    const chase = createChaseCamera(cam);
    chase.setMode(kind);
    chase.snap(target);
    const names = new Set([chase.getView()]);
    const dists = [];
    for (let i = 0; i < 4; i++) {
      const pos = settle(cam, chase);
      dists.push(Math.hypot(pos.x - target.x, pos.z - target.z));
      assert.ok(Number.isFinite(pos.x) && Number.isFinite(pos.y) && Number.isFinite(pos.z), `${kind} finite`);
      names.add(chase.cycleView());
    }
    assert.ok(names.size >= 2, `${kind} has more than one view`);
    assert.ok(Math.max(...dists) - Math.min(...dists) > 1, `${kind} views sit at different distances`);
  }
});

test('car views: Chase, Far chase, Cinematic, Overhead, Bumper, Hood, Cockpit; FOV and near plane per view (PLAN_V3 2.8)', async () => {
  const { LOOK } = await import('../src/render/chasecam.js');
  const cam = new THREE.PerspectiveCamera(62, 915 / 412, 0.5, 1800);
  const chase = createChaseCamera(cam);
  chase.setMode('car');
  chase.snap(target);
  assert.equal(chase.isFirstPerson(), false);
  assert.equal(chase.cycleView(), 'Far chase');
  assert.equal(chase.cycleView(), 'Cinematic');
  assert.equal(chase.cycleView(), 'Overhead');
  assert.equal(chase.cycleView(), 'Bumper');
  assert.equal(chase.cycleView(), 'Hood');
  let pos = settle(cam, chase, 30);
  assert.ok(chase.isFirstPerson());
  assert.ok(pos.x > target.x, 'hood camera ahead of the car center (heading 0 faces +x)');
  assert.ok(Math.abs(pos.z - target.z) < 1e-6, 'on the center line');
  const hfov = (2 * Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect) * 180) / Math.PI;
  assert.ok(Math.abs(hfov - 80) < 0.1, `hood FOV 80 horizontal (${hfov.toFixed(1)})`);
  assert.equal(cam.near, 0.12);
  assert.equal(chase.cycleView(), 'Cockpit');
  pos = settle(cam, chase, 30);
  const hfovC = (2 * Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect) * 180) / Math.PI;
  assert.ok(Math.abs(hfovC - 100) < 0.1, `cockpit FOV 100 horizontal (${hfovC.toFixed(1)}; the 78 degree vertical one was a fish-eye)`);
  assert.equal(cam.near, 0.12);
  assert.ok(pos.z < target.z - 0.25, 'driver on the left (heading 0: left is -z)');
  assert.ok(pos.y > 0.9 && pos.y < 1.6, `eye height ${pos.y.toFixed(2)}`);
  assert.equal(chase.cycleView(), 'Chase', 'wraps around');
  settle(cam, chase, 2);
  assert.equal(cam.near, 0.5, 'near plane back for the chase views');
  assert.equal(chase.isFirstPerson(), false);
  for (const k of ['plane', 'heli']) {
    chase.setMode(k);
    const names = [chase.getView(), chase.cycleView(), chase.cycleView()];
    assert.deepEqual(names, ['Chase', 'Far chase', 'Cockpit'], `${k} keeps its views`);
    chase.cycleView();
  }
  chase.setMode('boat');
  assert.deepEqual([chase.getView(), chase.cycleView(), chase.cycleView()], ['Chase', 'Far chase', 'Bow']);
  chase.setMode('tank');
  assert.equal(chase.isFirstPerson(), false);
  assert.ok(LOOK.yawMax > 1.9 && LOOK.pitchMax > 0.43);
});

test('front views (car cockpit, boat bow, aircraft cockpits) are no fish-eye: 90 to 105 degrees across a 748x360 phone at rest', () => {
  const cam = new THREE.PerspectiveCamera(62, 748 / 360, 0.5, 1800);
  const chase = createChaseCamera(cam);
  const still = { x: 0, z: 0, y: 30, heading: 0, pitch: 0, roll: 0, speed: 0, height: 1.2 };
  for (const [k, view] of [['car', 'Cockpit'], ['boat', 'Bow'], ['plane', 'Cockpit'], ['heli', 'Cockpit']]) {
    chase.setMode(k);
    assert.ok(chase.setView(view), `${k} ${view}`);
    chase.snap(still);
    for (let i = 0; i < 120; i++) chase.update(still, 1 / 60, null, null);
    const h = (2 * Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect) * 180) / Math.PI;
    assert.ok(h >= 90 && h <= 105, `${k} ${view}: ${h.toFixed(1)} degrees across`);
  }
});

test('first person: rigid on the car, no sideways shift in turns, level horizon, drag look springs back, head lean <= 3 cm', async () => {
  const { LOOK, FIRST } = await import('../src/render/chasecam.js');
  const cam = new THREE.PerspectiveCamera(62, 915 / 412, 0.5, 1800);
  const chase = createChaseCamera(cam);
  chase.setMode('car');
  chase.setView('Cockpit');
  const t = { x: 0, z: 0, y: 0, heading: 0, pitch: 0, roll: 0, speed: 13.4, height: 1.2 };
  chase.snap(t);
  const eye = chase.getFirst().eye;
  const up = new THREE.Vector3();
  // A hard right turn: the camera stays at the eye point of the car (no
  // lag, no turn look) and its horizon stays level.
  for (let i = 0; i < 240; i++) {
    t.heading += (0.7 * 13.4 / 9) / 60;
    t.x += Math.cos(t.heading) * 13.4 / 60;
    t.z += Math.sin(t.heading) * 13.4 / 60;
    chase.update(t, 1 / 60, null, null);
    const c = Math.cos(t.heading), s = Math.sin(t.heading);
    const lx = (cam.position.x - t.x) * c + (cam.position.z - t.z) * s;
    const lz = -(cam.position.x - t.x) * s + (cam.position.z - t.z) * c;
    assert.ok(Math.abs(lz - eye.z) < 1e-6, `no sideways shift (${(lz - eye.z).toFixed(4)})`);
    assert.ok(Math.abs(lx - eye.x) < FIRST.lean + 1e-6, 'at most the lean ahead');
    up.set(0, 1, 0).applyQuaternion(cam.quaternion);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    assert.ok(Math.abs(right.y) < 1e-6, `level horizon (${right.y})`);
    assert.ok(Math.abs(chase.viewYaw() - t.heading) < 1e-6 || Math.abs(Math.abs(chase.viewYaw() - t.heading) - 2 * Math.PI) < 1e-6, 'looks along the car');
  }
  // Drag left far: reaches 110 degrees and holds while the finger is down.
  const input = { lookX: -2000, lookY: 0, lookHeld: true };
  chase.update(t, 1 / 60, input, null);
  assert.equal(input.lookX, 0, 'drag consumed');
  assert.ok(Math.abs(chase.getFirst().yawDeg + 110) < 1e-6, `yaw ${chase.getFirst().yawDeg}`);
  for (let i = 0; i < 30; i++) chase.update(t, 1 / 60, input, null);
  assert.ok(Math.abs(chase.getFirst().yawDeg + 110) < 1e-6, 'held');
  input.lookY = 900;
  chase.update(t, 1 / 60, input, null);
  assert.ok(Math.abs(chase.getFirst().pitchDeg + 25) < 1e-6, 'pitch limit 25 down');
  // Released: back within a degree in 0.4 s.
  input.lookHeld = false;
  for (let i = 0; i < 24; i++) chase.update(t, 1 / 60, input, null);
  assert.ok(Math.abs(chase.getFirst().yawDeg) < 1 && Math.abs(chase.getFirst().pitchDeg) < 1, `back in 0.4 s (${chase.getFirst().yawDeg.toFixed(2)})`);
  // Without a lookHeld flag (keyboard, mouse) the head springs back as soon as the drag stops.
  chase.update(t, 1 / 60, { lookX: 300, lookY: 0 }, null);
  assert.ok(chase.getFirst().yawDeg > 100);
  for (let i = 0; i < Math.ceil((LOOK.hold + 0.4) * 60); i++) chase.update(t, 1 / 60, null, null);
  assert.ok(Math.abs(chase.getFirst().yawDeg) < 1);
  // Braking: the head leans forward up to 3 cm; a bump moves it up or down at most 3 cm.
  let maxX = 0, maxY = 0;
  for (let i = 0; i < 120; i++) {
    t.speed = Math.max(0, t.speed - 9 / 60);
    t.y = i === 60 ? 0.12 : i > 60 && i < 64 ? 0.06 : 0;
    chase.update(t, 1 / 60, null, null);
    maxX = Math.max(maxX, chase.getFirst().head.x);
    maxY = Math.max(maxY, Math.abs(chase.getFirst().head.y));
  }
  assert.ok(maxX > 0.02 && maxX <= 0.03 + 1e-9, `lean ${maxX.toFixed(3)}`);
  assert.ok(maxY > 0.005 && maxY <= 0.03 + 1e-9, `bump ${maxY.toFixed(3)}`);
  for (const v of [cam.position.x, cam.position.y, cam.position.z, cam.quaternion.w]) assert.ok(Number.isFinite(v));
});

test('each kind remembers its own view', () => {
  const cam = new THREE.PerspectiveCamera(62, 2, 0.5, 1800);
  const chase = createChaseCamera(cam);
  chase.setMode('car');
  chase.cycleView();
  chase.setMode('boat');
  assert.equal(chase.getView(), 'Chase');
  chase.setMode('car');
  assert.equal(chase.getView(), 'Far chase');
});

test('aim view: over the right shoulder, FOV 55, eases in 0.2 s, drag turns it, no jump on leaving', () => {
  const cam = new THREE.PerspectiveCamera(60, 2, 0.3, 1800);
  const chase = createChaseCamera(cam);
  chase.setMode('foot');
  const t = { x: 0, z: 0, y: 0, heading: 0, pitch: 0, roll: 0, speed: 0, height: 1.5 };
  chase.snap(t);
  for (let i = 0; i < 60; i++) chase.update(t, 1 / 60, null, null);
  chase.setAim(true);
  assert.ok(Math.abs(chase.aim.yaw) < 0.05, 'starts where the camera already looked');
  for (let i = 0; i < 6; i++) chase.update(t, 1 / 60, null, null);
  assert.ok(chase.aim.k > 0.4 && chase.aim.k < 0.6, `half way at 0.1 s (${chase.aim.k})`);
  for (let i = 0; i < 6; i++) chase.update(t, 1 / 60, null, null);
  assert.equal(chase.aim.k, 1);
  assert.ok(Math.abs(cam.fov - 55) < 0.01, `fov ${cam.fov}`);
  // Heading 0 faces +x; right is +z. Camera behind (-x) and to the right.
  assert.ok(Math.abs(cam.position.x + 3.2) < 0.05, `x ${cam.position.x}`);
  assert.ok(Math.abs(cam.position.z - 0.6) < 0.05, `z ${cam.position.z}`);
  assert.ok(Math.abs(chase.ray.dx - 1) < 1e-3, 'looks along the aim');
  const input = { lookX: 100, lookY: 0 };
  chase.update(t, 1 / 60, input, null);
  assert.equal(input.lookX, 0, 'drag consumed');
  assert.ok(Math.abs(chase.aim.yaw - 0.42) < 0.01, `drag turned the aim (${chase.aim.yaw})`);
  chase.aim.dragScale = 0.6;
  chase.update(t, 1 / 60, { lookX: 100, lookY: 0 }, null);
  assert.ok(Math.abs(chase.aim.yaw - 0.672) < 0.01, 'slower over a target');
  // Leaving the aim view: the chase camera stays behind the aim direction.
  t.heading = chase.aim.yaw;
  chase.setAim(false);
  let maxStep = 0, last = chase.viewYaw();
  for (let i = 0; i < 40; i++) {
    chase.update(t, 1 / 60, null, null);
    const y = chase.viewYaw();
    maxStep = Math.max(maxStep, Math.abs(y - last));
    last = y;
  }
  assert.equal(chase.aim.k, 0);
  assert.ok(maxStep < 0.06, `no whip when leaving (${maxStep})`);
  assert.ok(Math.abs(last - t.heading) < 0.15, `ends behind the aim (${last})`);
  for (const v of [cam.position.x, cam.position.y, cam.position.z, cam.fov]) assert.ok(Number.isFinite(v));
  chase.setMode('car');
  chase.setAim(true);
  assert.equal(chase.aim.on, false, 'no aim view in craft');
});

test('tank: chase behind the aim, far and gunner views, drag turns the aim (task 32)', () => {
  const cam = new THREE.PerspectiveCamera(62, 2, 0.5, 1800);
  const chase = createChaseCamera(cam);
  chase.setMode('tank');
  const ta = chase.tankAim;
  ta.yaw = Math.PI / 2; // aim south while the hull faces east
  ta.pitch = 0.1;
  const tk = { x: 0, z: 0, y: 0, heading: ta.yaw, pitch: ta.pitch, roll: 0, speed: 0, height: 0 };
  chase.snap(tk);
  const step = (n, input = null) => {
    for (let i = 0; i < n; i++) {
      tk.heading = ta.yaw;
      tk.pitch = ta.pitch;
      chase.update(tk, 1 / 60, input, null);
    }
    return cam.position.clone();
  };
  let pos = step(60);
  assert.equal(chase.getView(), 'Chase');
  assert.ok(pos.z < -9 && Math.abs(pos.x) < 1, `behind the aim (south), not the hull: ${pos.x.toFixed(1)}, ${pos.z.toFixed(1)}`);
  assert.ok(Math.abs(cam.fov - 62) < 1.5, 'FOV 62');
  // Drag right turns the aim right (toward -x when facing +z), up raises it.
  const input = { lookX: 0, lookY: 0 };
  for (let i = 0; i < 20; i++) {
    input.lookX = 10;
    input.lookY = -5;
    step(1, input);
  }
  assert.ok(ta.yaw > Math.PI / 2 + 0.5, `yaw turned (${ta.yaw.toFixed(2)})`);
  assert.ok(ta.pitch > 0.1 && ta.pitch <= 0.42 + 1e-9, 'pitch rose within limits');
  // A lock holds the drag.
  ta.holdDrag = true;
  const y0 = ta.yaw;
  input.lookX = 50;
  step(1, input);
  assert.equal(ta.yaw, y0);
  ta.holdDrag = false;
  assert.equal(chase.cycleView(), 'Far chase');
  pos = step(90);
  const d = Math.hypot(pos.x, pos.z);
  assert.ok(d > 13, `far view further back (${d.toFixed(1)})`);
  assert.equal(chase.cycleView(), 'Gunner');
  pos = step(90);
  assert.ok(Math.hypot(pos.x, pos.z) < 2.5 && pos.y > 2.5, 'gunner sits on the turret');
  assert.ok(Math.abs(cam.fov - 50) < 1.5, 'gunner FOV 50');
  // Reversing fast still follows the aim.
  chase.cycleView();
  tk.speed = -5;
  ta.yaw = 0;
  pos = step(120);
  assert.ok(pos.x < -8, 'follows the aim while reversing');
});

test('car weight: yaw lag (0.12 s since DRIVE, was 0.18), roll into turns up to 2 degrees, pitch under braking up to 1.5', async () => {
  const { LEAN } = await import('../src/render/chasecam.js');
  const { CAMERA } = await import('../src/entities/handlingbands.js');
  assert.equal(LEAN.yawLag, CAMERA.yawLag);
  assert.equal(LEAN.rollMaxDeg, CAMERA.rollMaxDeg);
  assert.equal(LEAN.pitchMaxDeg, CAMERA.pitchMaxDeg);
  const cam = new THREE.PerspectiveCamera(62, 2, 0.5, 1800);
  const chase = createChaseCamera(cam);
  chase.setMode('car');
  const t = { x: 0, z: 0, y: 0, heading: 0, pitch: 0, roll: 0, speed: 20, height: 1.2 };
  chase.snap(t);
  // Heading step: 63 % of it after one time constant.
  t.heading = 0.5;
  chase.update(t, LEAN.yawLag, null, null);
  assert.ok(Math.abs(chase.getLean().heading / 0.5 - (1 - Math.exp(-1))) < 1e-6, `lag ${chase.getLean().heading}`);
  // A hard right turn (1.5 g): roll into it, capped.
  chase.snap(t);
  let maxRoll = 0;
  for (let i = 0; i < 180; i++) {
    t.heading += (1.5 * 9.81 / 20) / 60;
    t.x += Math.cos(t.heading) * 20 / 60;
    t.z += Math.sin(t.heading) * 20 / 60;
    chase.update(t, 1 / 60, null, null);
    maxRoll = Math.max(maxRoll, chase.getLean().rollDeg);
    assert.ok(Number.isFinite(cam.position.x) && Number.isFinite(cam.quaternion.w));
  }
  assert.ok(maxRoll > 1.9 && maxRoll <= LEAN.rollMaxDeg + 1e-9, `roll ${maxRoll}`);
  // A left turn rolls the other way.
  for (let i = 0; i < 120; i++) {
    t.heading -= (0.5 * 9.81 / 20) / 60;
    chase.update(t, 1 / 60, null, null);
  }
  assert.ok(chase.getLean().rollDeg < -0.5);
  // Hard braking: pitch down, capped; no pitch while accelerating.
  chase.snap(t);
  let maxPitch = 0;
  for (let i = 0; i < 120; i++) {
    t.speed = Math.max(0, t.speed - 9.5 / 60);
    chase.update(t, 1 / 60, null, null);
    maxPitch = Math.max(maxPitch, chase.getLean().pitchDeg);
  }
  assert.ok(maxPitch > 1.2 && maxPitch <= LEAN.pitchMaxDeg + 1e-9, `pitch ${maxPitch}`);
  for (let i = 0; i < 120; i++) {
    t.speed += 3 / 60;
    chase.update(t, 1 / 60, null, null);
  }
  assert.ok(chase.getLean().pitchDeg < 0.05);
  // Switched off (or reduced motion): no roll, no pitch.
  chase.setLean(false);
  for (let i = 0; i < 60; i++) {
    t.heading += 0.02;
    chase.update(t, 1 / 60, null, null);
  }
  assert.equal(chase.getLean().rollDeg, 0);
  assert.equal(chase.getLean().on, false);
});

test('reduced motion starts the car lean off; on foot never leans', () => {
  const saved = globalThis.matchMedia;
  globalThis.matchMedia = (q) => ({ matches: q.includes('reduce') });
  try {
    const chase = createChaseCamera(new THREE.PerspectiveCamera(62, 2, 0.5, 1800));
    assert.equal(chase.getLean().on, false);
  } finally {
    globalThis.matchMedia = saved;
  }
  const chase = createChaseCamera(new THREE.PerspectiveCamera(62, 2, 0.5, 1800));
  chase.setMode('foot');
  const t = { x: 0, z: 0, y: 0, heading: 0, pitch: 0, roll: 0, speed: 6, height: 1.5 };
  chase.snap(t);
  for (let i = 0; i < 60; i++) {
    t.heading += 0.05;
    chase.update(t, 1 / 60, null, null);
  }
  assert.equal(chase.getLean().rollDeg, 0);
});

test('DRIVE: the chase view follows the car within 0.15 s, looks a few degrees into the turn by the steering, no sway', async () => {
  const { LEAN } = await import('../src/render/chasecam.js');
  const { CAMERA } = await import('../src/entities/handlingbands.js');
  assert.ok(LEAN.yawLag <= 0.15, `yaw lag ${LEAN.yawLag} s`);
  assert.equal(LEAN.lookDeg, CAMERA.lookDeg);
  const cam = new THREE.PerspectiveCamera(62, 2, 0.5, 1800);
  const chase = createChaseCamera(cam);
  chase.setMode('car');
  const car = { steer: 0 };
  const t = { x: 0, z: 0, y: 0, heading: 0, pitch: 0, roll: 0, speed: 20, height: 1.2, vehicle: car };
  chase.snap(t);
  // A heading step: the follow heading rises without overshoot and is
  // within 10 % of it 0.3 s later.
  t.heading = 0.3;
  let last = 0, t90 = -1;
  for (let i = 1; i <= 60; i++) {
    chase.update(t, 1 / 60, null, null);
    const h = chase.getLean().heading;
    assert.ok(h >= last - 1e-12 && h <= 0.3 + 1e-9, `monotonic, no overshoot (${h})`);
    last = h;
    if (t90 < 0 && h >= 0.27) t90 = i / 60;
  }
  assert.ok(t90 > 0 && t90 <= 0.3, `90 % in ${t90.toFixed(3)} s`);
  // Full right steering: the view turns up to lookDeg into the turn (the
  // look point moves to the right of the car), quickly; centered, it comes back.
  chase.snap(t);
  car.steer = 1;
  for (let i = 0; i < 30; i++) chase.update(t, 1 / 60, null, null);
  const look = chase.getLean().lookDeg;
  assert.ok(look > 0.9 * LEAN.lookDeg && look <= LEAN.lookDeg + 1e-9, `look ${look.toFixed(2)} deg`);
  const dir = new THREE.Vector3();
  cam.getWorldDirection(dir);
  // Heading t.heading: right of the car is (-sin h, cos h).
  const right = -Math.sin(t.heading) * dir.x + Math.cos(t.heading) * dir.z;
  assert.ok(right > 0, 'looks to the right in a right turn');
  car.steer = 0;
  for (let i = 0; i < 30; i++) chase.update(t, 1 / 60, null, null);
  assert.ok(Math.abs(chase.getLean().lookDeg) < 0.2, 'back to center');
  // No sway: a car on a steady 0.5 g curve (steady steering) keeps the
  // camera's view yaw steady after it settles (spread under 0.3 degrees).
  chase.snap(t);
  car.steer = 0.4;
  const yaws = [];
  for (let i = 0; i < 240; i++) {
    t.heading += (0.5 * 9.81 / 20) / 60;
    t.x += Math.cos(t.heading) * 20 / 60;
    t.z += Math.sin(t.heading) * 20 / 60;
    chase.update(t, 1 / 60, null, null);
    if (i >= 120) yaws.push(chase.viewYaw() - t.heading);
  }
  const spread = (Math.max(...yaws) - Math.min(...yaws)) * 180 / Math.PI;
  assert.ok(spread < 0.3, `view yaw relative to the car wanders ${spread.toFixed(3)} deg`);
  // The hood and cockpit views are untouched: rigid on the car, no turn look.
  chase.setView('Hood');
  t.heading = 0.4;
  car.steer = 1;
  for (let i = 0; i < 10; i++) chase.update(t, 1 / 60, null, null);
  assert.ok(Math.abs(chase.viewYaw() - 0.4) < 1e-6, `hood looks straight ahead (${chase.viewYaw()})`);
});

test('a sliding car: the chase camera looks half way between the nose and the travel (0.25.x power slide)', async () => {
  const { SLIDE_CAM } = await import('../src/render/chasecam.js');
  assert.equal(SLIDE_CAM, 0.5);
  const cam = new THREE.PerspectiveCamera(62, 2, 0.5, 1800);
  const chase = createChaseCamera(cam);
  chase.setMode('car');
  const vehicle = { slide: 0 };
  const t = { x: 0, z: 0, y: 0, heading: 0.3, pitch: 0, roll: 0, speed: 35, height: 1.2, vehicle };
  chase.snap(t);
  vehicle.slide = 0.26; // the nose 15 degrees into the turn past the travel
  for (let i = 0; i < 120; i++) chase.update(t, 1 / 60, null, null);
  const h = chase.getLean().heading;
  assert.ok(Math.abs(h - (0.3 - 0.13)) < 0.01, `camera heading ${h.toFixed(3)}`);
  vehicle.slide = 0;
  for (let i = 0; i < 120; i++) chase.update(t, 1 / 60, null, null);
  assert.ok(Math.abs(chase.getLean().heading - 0.3) < 0.01, 'back on the nose once lined up');
});

test('Real handling: a real slide (nose off the travel) turns the chase camera half way toward the travel', () => {
  const cam = new THREE.PerspectiveCamera(62, 2, 0.5, 1800);
  const chase = createChaseCamera(cam);
  chase.setMode('car');
  // Heading 0.3, travelling along 0.1: a slide of 0.2 rad (aR marks the Real model).
  const vehicle = { slide: 0, aR: 0.05, vx: 20 * Math.cos(0.1), vz: 20 * Math.sin(0.1) };
  const t = { x: 0, z: 0, y: 0, heading: 0.3, pitch: 0, roll: 0, speed: 20, height: 1.2, vehicle };
  chase.snap(t);
  for (let i = 0; i < 120; i++) chase.update(t, 1 / 60, null, null);
  const h = chase.getLean().heading;
  assert.ok(Math.abs(h - 0.2) < 0.01, `camera heading ${h.toFixed(3)}`);
});

test('weight: the chase view hangs back under acceleration and closes in under braking (capped; off with Reduce motion)', async () => {
  const { ACCEL_PULL } = await import('../src/render/chasecam.js');
  // The same speed trace with the lean on and off: the difference is the weight's part.
  const run = (dv, lean) => {
    const cam = new THREE.PerspectiveCamera(62, 2, 0.5, 1800);
    const chase = createChaseCamera(cam);
    chase.setMode('car');
    chase.setLean(lean);
    const t = { x: 0, z: 0, y: 0, heading: 0, pitch: 0, roll: 0, speed: 20, height: 1.2 };
    chase.snap(t);
    for (let i = 0; i < 60; i++) chase.update(t, 1 / 60, null, null);
    for (let i = 0; i < 60; i++) { t.speed = Math.max(0.5, t.speed + dv / 60); chase.update(t, 1 / 60, null, null); }
    return chase.getSpeedSense().pull;
  };
  const go = run(4, true) - run(4, false), stop = run(-9, true) - run(-9, false);
  assert.ok(go > 0.05 && go <= ACCEL_PULL.max + 1e-9, `pull back ${go.toFixed(3)} m`);
  assert.ok(stop < -0.05 && stop >= -ACCEL_PULL.max - 1e-9, `close in ${stop.toFixed(3)} m`);
});

test('the new car views: Cinematic low behind, Overhead high above, Bumper ahead of the nose; the pick is remembered', () => {
  const cam = new THREE.PerspectiveCamera(62, 915 / 412, 0.5, 1800);
  const chase = createChaseCamera(cam);
  chase.setMode('car');
  chase.snap(target);
  const base = (target.y || 0) + target.height;
  chase.setView('Cinematic');
  let pos = settle(cam, chase);
  assert.ok(pos.x < target.x - 4, 'cinematic sits behind');
  assert.ok(pos.y < base + 1.2, `cinematic is low (${pos.y.toFixed(2)})`);
  assert.equal(chase.isFirstPerson(), false);
  chase.setView('Overhead');
  pos = settle(cam, chase);
  assert.ok(pos.y > base + 25, `overhead is high (${pos.y.toFixed(1)})`);
  assert.ok(Math.hypot(pos.x - target.x, pos.z - target.z) < 8, 'overhead is nearly above the car');
  const dir = new THREE.Vector3();
  cam.getWorldDirection(dir);
  assert.ok(dir.y < -0.85, `overhead looks down (${dir.y.toFixed(2)})`);
  assert.equal(chase.isFirstPerson(), false);
  chase.setView('Bumper');
  pos = settle(cam, chase, 30);
  assert.ok(chase.isFirstPerson(), 'bumper is rigid on the car like Hood');
  assert.ok(pos.x > target.x + 2, `bumper ahead of the car's center (${(pos.x - target.x).toFixed(2)})`);
  assert.ok(pos.y > 0.3 && pos.y < 1, `bumper height ${pos.y.toFixed(2)}`);
  assert.equal(cam.near, 0.1);
  // The replay holds Chase in the rigid views and gives the pick back.
  assert.equal(chase.holdChase(true), true);
  assert.equal(chase.getView(), 'Chase');
  chase.holdChase(false);
  assert.equal(chase.getView(), 'Bumper');
  // The pick survives getting out and back in, and a reload (setCarView).
  chase.setView('Hood');
  chase.cycleView();
  assert.equal(chase.getCarView(), 'Cockpit');
  chase.setView('Chase');
  chase.cycleView();
  chase.cycleView();
  chase.cycleView();
  assert.equal(chase.getCarView(), 'Overhead');
  chase.setMode('foot');
  chase.setMode('car');
  assert.equal(chase.getView(), 'Overhead');
  const again = createChaseCamera(new THREE.PerspectiveCamera(62, 2, 0.5, 1800));
  again.setCarView('Bumper');
  again.setMode('car');
  assert.equal(again.getView(), 'Bumper');
  again.setCarView('Nonsense');
  again.setMode('car');
  assert.ok(again.viewNames().length >= 7, 'seven car views');
});

test('chase views shed half the heading lag at speed: whole up to 45 mph, half from 85 mph; the Cinematic view keeps it (owner 2026-12-25)', async () => {
  const { LEAN } = await import('../src/render/chasecam.js');
  const { camLagShare, CAM_LAG } = await import('../src/core/speedsense.js');
  const MPH = 2.23694;
  assert.equal(camLagShare(0), 1);
  assert.equal(camLagShare(45 / MPH), 1);
  assert.ok(Math.abs(camLagShare(65 / MPH) - 0.75) < 1e-9);
  assert.ok(Math.abs(camLagShare(85 / MPH) - CAM_LAG.share) < 1e-9 && camLagShare(150 / MPH) === CAM_LAG.share && camLagShare(-150 / MPH) === CAM_LAG.share);
  assert.equal(CAM_LAG.share, 0.5);
  for (let m = 0, last = 1; m <= 120; m += 5) { const k = camLagShare(m / MPH); assert.ok(k <= last + 1e-12, `never longer with speed (${m} mph)`); last = k; }
  // The camera itself: a heading step at 90 mph is 63 % followed after half the lag, an SUV's (camLag 1.2) after 1.2 times that.
  const after = (speed, dt, feel, view = '') => {
    const cam = new THREE.PerspectiveCamera(62, 2, 0.5, 1800);
    const chase = createChaseCamera(cam);
    chase.setMode('car');
    if (view) assert.ok(chase.setView(view), view);
    const t = { x: 0, z: 0, y: 0, heading: 0, pitch: 0, roll: 0, speed, height: 1.2, vehicle: feel ? { feel, steer: 0 } : null };
    chase.snap(t);
    t.heading = 0.2;
    chase.update(t, dt, null, null);
    return chase.getLean().heading / 0.2;
  };
  const one = 1 - Math.exp(-1);
  assert.ok(Math.abs(after(90 / MPH, LEAN.yawLag * 0.5) - one) < 1e-6);
  assert.ok(Math.abs(after(30 / MPH, LEAN.yawLag) - one) < 1e-6, 'town speeds: the lag as it was');
  assert.ok(Math.abs(after(90 / MPH, LEAN.yawLag * 0.5 * 1.2, { camLag: 1.2 }) - one) < 1e-6, 'the class share still counts');
  assert.ok(after(90 / MPH, LEAN.yawLag * 0.5, null, 'Cinematic') < 0.25, 'the calm view keeps its slow swing');
});
