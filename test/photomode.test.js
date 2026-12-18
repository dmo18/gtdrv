// Photo mode (core/photomode.js, systems/photomode.js): the orbit and its
// limits, the four looks, the hour nudge, the thumbnail inside the phone
// gallery's limits (core/photo.js), and the system in node: it holds the
// world without opening the pause menu, puts the clock back, owns the camera.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ORBIT, FILTERS, createOrbit, dragOrbit, pinchOrbit, setHeight, setFov, fovMinFor, orbitPose, filterById, matrixText, applyMatrix,
  nudgeHour, thumbSize, THUMB_W, THUMB_MAX_CHARS, pngName,
} from '../src/core/photomode.js';
import { createGallery, PHOTO_CAP, PHOTO_MAX_CHARS, PHOTO_BUDGET_CHARS, photoChars } from '../src/core/photo.js';
import { createPhotoMode } from '../src/systems/photomode.js';

const pose = () => ({ x: 0, y: 0, z: 0, lx: 0, ly: 0, lz: 0, fov: 0 });

test('photo mode: the orbit starts behind the player and keeps its limits', () => {
  const o = createOrbit(0); // facing +x
  const p = orbitPose(o, 10, 0, 20, pose());
  assert.ok(p.x < 10 && Math.abs(p.z - 20) < 1e-9, 'behind: ' + p.x);
  assert.equal(p.lx, 10);
  assert.equal(p.ly, ORBIT.height);
  assert.ok(Math.abs(Math.hypot(p.x - p.lx, p.y - p.ly, p.z - p.lz) - o.dist) < 1e-9, 'at its distance');
  dragOrbit(o, 0, 1e6);
  assert.equal(o.pitch, ORBIT.pitchMax);
  dragOrbit(o, 0, -1e6);
  assert.equal(o.pitch, ORBIT.pitchMin);
  const yaw = o.yaw;
  dragOrbit(o, 100, 0);
  assert.ok(Math.abs(o.yaw - yaw - 100 * ORBIT.drag) < 1e-9, 'a sideways drag turns round');
  pinchOrbit(o, 100);
  assert.equal(o.dist, ORBIT.distMin);
  pinchOrbit(o, 0.001);
  assert.equal(o.dist, ORBIT.distMax);
  pinchOrbit(o, NaN);
  assert.equal(o.dist, ORBIT.distMax);
  setHeight(o, 99);
  assert.equal(o.height, ORBIT.heightMax);
  setHeight(o, -5);
  assert.equal(o.height, ORBIT.heightMin);
  setFov(o, 5);
  assert.equal(o.fov, ORBIT.fovMin);
  setFov(o, 170);
  assert.equal(o.fov, ORBIT.fovMax);
  // Looking up from low down: the camera stays over the street.
  o.pitch = ORBIT.pitchMin;
  o.dist = ORBIT.distMax;
  assert.ok(orbitPose(o, 0, 0, 0, pose()).y >= ORBIT.minY);
});

test('photo mode: four looks, the same numbers for the live view and the saved picture', () => {
  assert.deepEqual(FILTERS.map((f) => f.name), ['None', 'Warm sunset', 'Neon night', 'Mono']);
  for (const f of FILTERS) {
    assert.equal(f.matrix.length, 20);
    assert.equal(matrixText(f.matrix).split(' ').length, 20);
    assert.ok(f.matrix.every(Number.isFinite));
  }
  assert.equal(filterById('nope').id, 'none');
  const px = (r, g, b) => new Uint8ClampedArray([r, g, b, 255]);
  const gray = px(128, 128, 128);
  applyMatrix(gray, filterById('none').matrix);
  assert.deepEqual([...gray], [128, 128, 128, 255]);
  const warm = applyMatrix(px(128, 128, 128), filterById('sunset').matrix);
  assert.ok(warm[0] > 128 && warm[2] < 115, 'warmer: ' + [...warm]);
  const m = applyMatrix(px(200, 40, 90), filterById('mono').matrix);
  assert.ok(m[0] === m[1] && m[1] === m[2], 'gray: ' + [...m]);
  const plain = [200, 120, 90], n = applyMatrix(px(...plain), filterById('neon').matrix);
  const spread = (a) => Math.max(a[0], a[1], a[2]) - Math.min(a[0], a[1], a[2]);
  assert.ok(spread(n) > spread(plain), 'richer color: ' + [...n]);
  assert.ok(n[2] > n[1] * 0.6, 'blue pushed over green');
  assert.equal(n[3], 255, 'alpha kept');
});

test('photo mode: the hour nudge wraps, the thumbnail fits the gallery', () => {
  assert.equal(nudgeHour(23.5, 1), 0.5);
  assert.equal(nudgeHour(0.25, -1), 23.25);
  assert.equal(nudgeHour(NaN, 1), 10);
  const s = thumbSize(2400, 1080);
  assert.equal(s.w, THUMB_W);
  assert.equal(s.h, Math.round(THUMB_W * 1080 / 2400));
  assert.deepEqual(thumbSize(100, 50), { w: 100, h: 50 });
  assert.ok(THUMB_MAX_CHARS <= PHOTO_MAX_CHARS);
  assert.ok(THUMB_MAX_CHARS * PHOTO_CAP <= PHOTO_BUDGET_CHARS, 'a full roll of thumbnails is inside the budget');
  assert.equal(pngName(3), 'palmjacked-photo-3.png');
  // Twenty of the largest thumbnails: the roll keeps 12 at most, inside its budget.
  const mem = new Map();
  const storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
  const g = createGallery(storage);
  const data = 'data:image/jpeg;base64,' + 'A'.repeat(THUMB_MAX_CHARS - 23);
  for (let i = 0; i < 20; i++) assert.ok(g.add({ data, w: 320, h: 144, label: 'Photo mode, 5:30 PM' }));
  assert.equal(g.count, PHOTO_CAP);
  assert.ok(photoChars(g.list()) <= PHOTO_BUDGET_CHARS);
});

function fakeGame() {
  const events = { list: [], emit(...a) { this.list.push(a); }, on() {} };
  const camera = {
    fov: 62, proj: 0,
    position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    look: null, lookAt(x, y, z) { this.look = [x, y, z]; }, updateProjectionMatrix() { this.proj++; },
  };
  const pressed = new Set();
  const car = { kind: 'car', x: 40, y: 0, z: -12, heading: Math.PI / 2 };
  const hours = [];
  const game = {
    paused: false, events, camera, clock: 17.5, time: 3,
    player: { vehicle: car, walker: {}, x: 40, z: -12, heading: Math.PI / 2 },
    daynight: { setHour(h) { hours.push(h); game.clock = h; } },
    input: { consume: (n) => pressed.delete(n), press: (n) => pressed.add(n) },
    touch: { visible: true, setVisible(v) { this.visible = v; } },
  };
  return { game, car, hours };
}

test('photo mode system: holds the world without the pause menu, owns the camera, puts the clock back', () => {
  const { game, car, hours } = fakeGame();
  const pm = createPhotoMode(game, null);
  assert.equal(game.photoMode, pm);
  game.input.press('photo'); // the HUD's PHOTO button
  pm.always(1 / 60);
  assert.equal(pm.active, true);
  assert.equal(game.paused, true);
  assert.equal(game.touch.visible, false);
  assert.ok(!game.events.list.some((e) => e[0] === 'pause'), 'the pause menu is not asked to open');
  assert.equal(pm.orbit.fov, 62, 'starts at the view it had');
  pm.render();
  assert.deepEqual(game.camera.look, [car.x, ORBIT.height, car.z], 'circles the car');
  const p = game.camera.position;
  assert.ok(p.z < car.z, 'from behind (the car faces +z)');
  dragOrbit(pm.orbit, 200, 0);
  setFov(pm.orbit, 30);
  pm.render();
  assert.equal(game.camera.fov, 30);
  assert.ok(game.camera.proj > 0);
  // The hour: nudged while open, back on the way out.
  assert.equal(pm.nudge(1), 18.5);
  assert.equal(pm.nudge(-3), 15.5);
  assert.equal(pm.setFilter('mono'), 'mono');
  assert.equal(pm.snap(), null, 'no canvas in node: nothing to save');
  assert.equal(game.time, 3, 'the world never stepped');
  game.input.press('photo');
  pm.always(1 / 60);
  assert.equal(pm.active, false);
  assert.equal(game.paused, false);
  assert.equal(game.clock, 17.5);
  assert.equal(hours[hours.length - 1], 17.5);
  assert.equal(pm.filter, 'none');
  assert.equal(game.touch.visible, true);
  assert.equal(car.x, 40);
  assert.equal(car.heading, Math.PI / 2);
});

test('photo mode system: the pause key leaves it, a paused game stays paused, not over a replay', () => {
  const { game } = fakeGame();
  const pm = createPhotoMode(game, null);
  game.paused = true;
  assert.ok(pm.open());
  assert.equal(pm.open(), false, 'once');
  assert.ok(pm.pauseKey());
  assert.equal(pm.active, false);
  assert.equal(game.paused, true);
  assert.equal(pm.pauseKey(), false);
  game.paused = false;
  let menuOpen = true;
  game.menu = { isOpen: () => menuOpen, close() { menuOpen = false; game.paused = false; } };
  assert.ok(pm.open(), 'from the pause menu: the menu goes, photo mode holds the world');
  assert.equal(menuOpen, false);
  assert.equal(game.paused, true);
  menuOpen = true;
  pm.always(1 / 60);
  assert.equal(pm.active, false, 'the menu coming up ends it');
  game.replay = { active: true };
  assert.equal(pm.open(), false);
});

// Owner 2026-12-18: the phone is gone. Photo mode took its camera: the zoom
// reward, the photo hunt's hint and PHOTOS (the saved pictures).
test('photo mode: the zoom reward narrows the field of view like the old 5x phone zoom', () => {
  assert.equal(fovMinFor(3), ORBIT.fovMin);
  assert.equal(fovMinFor(undefined), ORBIT.fovMin);
  assert.equal(fovMinFor(5), 12);
  const o = createOrbit(0);
  setFov(o, 5);
  assert.equal(o.fov, ORBIT.fovMin, 'without the reward: 20 degrees at the narrowest');
  setFov(o, 5, fovMinFor(5));
  assert.equal(o.fov, 12);
  setFov(o, 5, 40);
  assert.equal(o.fov, ORBIT.fovMin, 'a minimum never above the normal one');
});

test('photo mode system: a photo hunt hint while open, PHOTOS leaves for the saved pictures', () => {
  const { game } = fakeGame();
  let hintCalls = 0, opened = 0;
  game.jobs = { viewHint: () => { hintCalls++; return 'Turn toward the Seashell'; }, onPhoto: () => '' };
  game.phone = { gallery: createGallery(null), openPhotos: () => { opened++; return true; } };
  const pm = createPhotoMode(game, null);
  assert.equal(pm.photos(), false, 'only while open');
  assert.ok(pm.open());
  for (let i = 0; i < 30; i++) pm.always(1 / 60);
  assert.equal(hintCalls, 0, 'no panel in node: nothing to say, no reading');
  assert.equal(pm.photos(), true);
  assert.equal(pm.active, false);
  assert.equal(game.paused, false);
  assert.equal(opened, 1);
});
