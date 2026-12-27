import test from 'node:test';
import assert from 'node:assert/strict';
import { createEvents } from '../src/core/events.js';
import { createInput } from '../src/core/input.js';
import {
  keepsRunning, clock12, createPhoneState, isOpen, openPhone, closePhone, openGallery, openViewer, back, titleOf, jobList, jobTypeWord, metersText,
} from '../src/core/phone.js';
import { PHOTO_CAP, PHOTO_KEY, PHOTO_MAX_CHARS, validPhotoData, sanitizePhotos, nextZoom, zoomRect, photoSize, createGallery } from '../src/core/photo.js';
import { createPhone } from '../src/systems/phone.js';

const pic = (n = 0) => ({ data: 'data:image/jpeg;base64,' + 'AAAA'.repeat(10) + String(n).padStart(4, 'A'), w: 960, h: 443, label: 'Ocean Drive, 1:00 PM' });
const memory = (limit = Infinity) => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem(k, v) { if (String(v).length > limit) throw Object.assign(new Error('quota'), { name: 'QuotaExceededError', code: 22 }); m.set(k, String(v)); } };
};

test('phone: the game runs behind the phone only on foot or stopped', () => {
  assert.equal(keepsRunning('foot', 3), true);
  assert.equal(keepsRunning('car', 0), true);
  assert.equal(keepsRunning('car', 0.4), true);
  assert.equal(keepsRunning('car', 12), false);
  assert.equal(keepsRunning('boat', 5), false);
  assert.equal(keepsRunning('tank', 0), true);
  assert.equal(keepsRunning('plane', 0), false);
  assert.equal(keepsRunning('heli', 0), false);
});

test('phone: the clock shows game time in 12 hour form', () => {
  assert.equal(clock12(0), '12:00 AM');
  assert.equal(clock12(13), '1:00 PM');
  assert.equal(clock12(12.5), '12:30 PM');
  assert.equal(clock12(9.1), '9:06 AM');
  assert.equal(clock12(23.999), '11:59 PM');
  assert.equal(clock12(24), '12:00 AM');
  assert.equal(clock12(NaN), '12:00 AM');
});

test('jobs panel: screens open, step back and close in order (the phone is gone)', () => {
  const s = createPhoneState();
  assert.equal(isOpen(s), false);
  assert.equal(openViewer(s, 0, 1), false, 'no viewer from a closed panel');
  assert.equal(openPhone(s), true);
  assert.equal(openPhone(s), false);
  assert.equal(s.screen, 'home');
  assert.equal(titleOf(s.screen), 'Jobs');
  assert.equal(openViewer(s, 0, 0), false, 'no photo to view');
  // PHOTOS on the jobs list: back returns to the list, then closes
  assert.equal(openGallery(s), true);
  assert.equal(titleOf(s.screen), 'Photos');
  assert.equal(openViewer(s, 2, 3), true);
  assert.equal(s.index, 2);
  assert.equal(back(s), 'gallery');
  assert.equal(back(s), 'home');
  assert.equal(back(s), 'off');
  assert.equal(closePhone(s), false);
  // photo mode's PHOTOS: straight to the gallery from a closed panel; back closes it
  assert.equal(openGallery(s), true);
  assert.equal(openViewer(s, 0, 1), true);
  assert.equal(back(s), 'gallery');
  assert.equal(back(s), 'off');
});

test('phone: the jobs list is the open activities, nearest first', () => {
  const courses = [
    { id: 'far', name: 'Far Loop', type: 'street', start: { x: 900, z: 0 } },
    { id: 'near', name: 'Near Run', type: 'delivery', start: { x: 30, z: 40 } },
    { id: 'locked', name: 'Hidden', type: 'sky', start: { x: 1, z: 1 }, locked: 'adv' },
    { id: 'broken', name: 'No start' },
  ];
  const list = jobList(courses, 0, 0, (c) => !c.locked);
  assert.deepEqual(list.map((j) => j.id), ['near', 'far']);
  assert.equal(list[0].meters, 50);
  assert.equal(jobTypeWord('delivery'), 'Delivery');
  assert.equal(jobTypeWord('nope'), 'Activity');
  assert.equal(metersText(120), '394 ft');
  assert.equal(metersText(1300), '0.8 mi');
  assert.deepEqual(jobList(null, 0, 0), []);
});

test('photo: only bounded picture data is accepted', () => {
  assert.equal(validPhotoData(pic().data), true);
  assert.equal(validPhotoData('data:image/png;base64,' + 'A'.repeat(40)), true);
  assert.equal(validPhotoData('https://example.com/a.jpg'), false);
  assert.equal(validPhotoData('data:text/html;base64,' + 'A'.repeat(40)), false);
  assert.equal(validPhotoData('data:image/jpeg;base64,' + 'A'.repeat(PHOTO_MAX_CHARS)), false);
  assert.equal(validPhotoData(null), false);
  const clean = sanitizePhotos([pic(1), { data: 'javascript:alert(1)' }, { ...pic(2), label: '<b>x</b>', w: -4 }]);
  assert.equal(clean.length, 2);
  assert.equal(clean[1].label, 'bx/b');
  assert.equal(clean[1].w, 0);
});

test('photo: zoom steps 1, 2, 3 and crops the middle; pictures are at most 960 wide', () => {
  assert.equal(nextZoom(1), 2);
  assert.equal(nextZoom(3), 1);
  assert.equal(nextZoom(7), 1);
  assert.deepEqual(zoomRect(1200, 600, 2), { w: 600, h: 300, x: 300, y: 150 });
  assert.deepEqual(zoomRect(1200, 600, 9), { w: 1200, h: 600, x: 0, y: 0 });
  assert.deepEqual(photoSize(2340, 1080), { w: 960, h: 443 });
  assert.deepEqual(photoSize(780, 360), { w: 780, h: 360 });
});

test('photo: the gallery keeps the newest 12, newest first, and survives a reload', () => {
  const store = memory();
  const g = createGallery(store);
  for (let i = 0; i < 15; i++) assert.equal(g.add(pic(i)), true);
  assert.equal(g.count, PHOTO_CAP);
  assert.equal(g.at(0).data, pic(14).data);
  assert.equal(g.at(11).data, pic(3).data);
  assert.equal(g.saved, true);
  assert.equal(g.add({ data: 'nope' }), false);
  const again = createGallery(store);
  assert.equal(again.count, PHOTO_CAP);
  assert.equal(again.at(0).data, pic(14).data);
  assert.equal(again.remove(0), true);
  assert.equal(again.remove(99), false);
  assert.equal(createGallery(store).count, PHOTO_CAP - 1);
  assert.equal(createGallery(store).at(0).data, pic(13).data);
});

test('photo: a full storage drops the oldest; no storage keeps photos for the session; bad saved text is ignored', () => {
  const one = JSON.stringify({ v: 1, photos: [sanitizePhotos([pic(0)])[0]] }).length;
  const tight = memory(one * 3);
  const g = createGallery(tight);
  for (let i = 0; i < 6; i++) g.add(pic(i));
  assert.ok(g.count >= 2 && g.count < 6, 'kept what fits: ' + g.count);
  assert.equal(g.at(0).data, pic(5).data);
  assert.equal(createGallery(tight).count, g.count);
  const none = createGallery(null);
  assert.equal(none.add(pic(1)), true);
  assert.equal(none.count, 1);
  assert.equal(none.saved, false);
  const bad = memory();
  bad.setItem(PHOTO_KEY, '{not json');
  assert.equal(createGallery(bad).count, 0);
  bad.setItem(PHOTO_KEY, JSON.stringify({ photos: 'x' }));
  assert.equal(createGallery(bad).count, 0);
});

function world(mode = 'car', speed = 0) {
  const started = [], marks = [];
  const game = {
    events: createEvents(), input: createInput(), paused: false, clock: 13, progress: { settings: { quality: 1 } },
    player: { mode, x: 0, z: 0, vehicle: mode === 'foot' ? null : { vx: speed, vz: 0, kind: 'car' } },
    activities: { courses: [{ id: 'a', name: 'A Run', type: 'street', start: { x: 100, z: 0 } }], start: (id) => { started.push(id); return game.player.mode !== 'foot'; }, active: null },
    map: { fullMap: { isOpen: () => false }, setWaypoint: (p) => marks.push(p) },
    touch: { visible: true, setVisible(v) { this.visible = v; } },
    radio: { station: 'off', stations: [{ id: 'off', name: 'Radio off', tag: 'Off' }], setStation(id) { this.station = id; } },
  };
  game.phone = createPhone(game, null, memory());
  return { game, started, marks };
}
const tap = (game, name) => { game.input.press(name); game.input.release(name); game.phone.always(); game.input.endStep(); };

test('phone system: stopped car keeps running, a moving car waits, putting it away resumes', () => {
  const { game } = world('car', 0);
  tap(game, 'phone');
  assert.equal(game.phone.isOpen(), true);
  assert.equal(game.paused, false);
  assert.equal(game.touch.visible, false);
  game.player.vehicle.vx = 9; // rolls away with the phone out
  game.phone.always();
  assert.equal(game.paused, true);
  tap(game, 'phone');
  assert.equal(game.phone.isOpen(), false);
  assert.equal(game.paused, false);
  assert.equal(game.touch.visible, true);

  const moving = world('car', 20).game;
  assert.equal(moving.phone.open(), true);
  assert.equal(moving.paused, true);
  assert.equal(moving.phone.pausing, true);
  moving.phone.close();
  assert.equal(moving.paused, false);

  const foot = world('foot').game;
  foot.phone.open();
  assert.equal(foot.paused, false);
  foot.paused = true; // somebody else paused
  foot.phone.close();
  assert.equal(foot.paused, true, 'the phone only lifts its own pause');
  assert.equal(foot.phone.open(), false, 'no phone over a paused game');
});

test('jobs panel: the pause key closes it over a moving car and the game runs again', () => {
  const g = world('car', 14).game;
  assert.equal(g.phone.pauseKey(), false, 'a closed panel leaves the key to the game');
  g.phone.open();
  assert.equal(g.paused, true);
  assert.equal(g.phone.pauseKey(), true);
  assert.equal(g.phone.isOpen(), false);
  assert.equal(g.paused, false);
});

test('jobs panel system: jobs and photos without a document', () => {
  const { game, started, marks } = world('car', 0);
  const ph = game.phone;
  assert.equal(ph.app, undefined, 'no apps: the camera is photo mode now');
  assert.equal(ph.shoot, undefined);
  ph.open();
  assert.equal(ph.screen, 'home', 'the panel opens on the jobs list');
  assert.equal(ph.jobs()[0].id, 'a');
  assert.equal(ph.startJob('a'), true);
  assert.deepEqual(started, ['a']);
  assert.equal(ph.isOpen(), false);
  game.player.mode = 'foot';
  ph.open();
  assert.equal(ph.startJob('a'), false, 'on foot the start is marked instead');
  assert.equal(marks.length, 1);
  assert.equal(marks[0].x, 100);
  // Photo mode's PHOTOS opens the saved photos straight away; back closes the panel.
  ph.gallery.add(pic(1));
  assert.equal(ph.openPhotos(), true);
  assert.equal(ph.screen, 'gallery');
  assert.equal(game.touch.visible, false);
  ph.back();
  assert.equal(ph.isOpen(), false);
  assert.equal(game.touch.visible, true);
  // From the jobs list, back from the photos returns to the list.
  ph.open();
  ph.close();
});
