// Work package 11 of docs/DESIGN_PLAY.md: Chain D, Front Page (Nia
// Castellane): the pure rules of src/world/sbchaind.js (the tail distance
// rule, the beside rule, the photo rule for a person), Gullspeak's headline
// lines (src/core/radio.js), and src/systems/storychaind.js on the real
// South Beach map with a fake game (no document, no scene, no crew: the
// people are plain points).
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { planFronts } from '../src/world/sbfronts.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';
import { createRng } from '../src/core/rng.js';
import { createHeat } from '../src/core/heat.js';
import { MAX_TEXT } from '../src/core/mission.js';
import { regionFor } from '../src/world/regions.js';
import { MISSION_BY_ID } from '../src/world/sbstory.js';
import {
  chainDPlaces, chainDLines, tailStep, tailLine, createTail, besideOf, subjectMiss, lineLength,
  TAIL_NEAR, TAIL_FAR, TAIL_NEAR_S, TAIL_FAR_S, TAIL_OK, TAIL_SPOTTED, TAIL_LOST, TAIL_FAIL, D1_FAIL, D3_FAIL, D4_STOP_LINE,
  BESIDE_MAX, BESIDE_MIN, BESIDE_ALONG, LOST_S, SCOOTER_DIST, NIA,
} from '../src/world/sbchaind.js';
import {
  HEADLINES, CHAIN_HEADLINES, HEADLINE_PREFIX, CAPTION_MAX, DJ_LINES, AD_LINES, headlinesFor, setNews, nextNews, newsCount,
} from '../src/core/radio.js';
import { createTalkComposer } from '../src/audio/radio.js';
import { createStorySystem } from '../src/systems/story.js';
import { createStoryChainD } from '../src/systems/storychaind.js';

const DT = 1 / 60;
const city = regionCity('south-beach');
if (!city.fronts) city.fronts = planFronts(city);
const crop = regionFor('south-beach').crop;
const DASH = /[–—]/;
const P = chainDPlaces(city);

// ---- pure rules ----

test('tail distance rule: 25 to 70 m back; too close 4 s is spotted, too far 8 s is lost, and back in the band forgives', () => {
  assert.equal(TAIL_NEAR, 25);
  assert.equal(TAIL_FAR, 70);
  assert.equal(TAIL_NEAR_S, 4);
  assert.equal(TAIL_FAR_S, 8);
  const steps = (s) => Math.round(s / DT);
  // In the band for ten minutes: never a miss.
  let t = createTail();
  for (let i = 0; i < steps(600); i++) assert.equal(tailStep(t, 25 + (i % 450) / 10, DT), TAIL_OK);
  assert.equal(t.band, 0);
  // 24.9 m: spotted on the step 4 s is reached, not before.
  t = createTail();
  for (let i = 0; i < steps(4) - 1; i++) assert.equal(tailStep(t, 24.9, DT), TAIL_OK);
  assert.equal(t.band, -1);
  assert.equal(tailStep(t, 24.9, DT), TAIL_SPOTTED);
  // 70.1 m: lost after 8 s.
  t = createTail();
  for (let i = 0; i < steps(8) - 1; i++) assert.equal(tailStep(t, 70.1, DT), TAIL_OK);
  assert.equal(tailStep(t, 70.1, DT), TAIL_LOST);
  // 3.9 s close, one step in the band, 3.9 s close again: no miss (the counter starts again).
  t = createTail();
  for (let k = 0; k < 5; k++) {
    for (let i = 0; i < steps(3.9); i++) assert.equal(tailStep(t, 10, DT), TAIL_OK);
    assert.equal(tailStep(t, 40, DT), TAIL_OK);
  }
  // Too close then too far: each counter only while out on its side.
  t = createTail();
  for (let i = 0; i < steps(3); i++) tailStep(t, 5, DT);
  for (let i = 0; i < steps(7); i++) assert.equal(tailStep(t, 90, DT), TAIL_OK);
  assert.equal(t.nearT, 0);
  // Mercy: 10 percent easier a tier (23 m is fine at tier 1, 76 m at tier 1, not at tier 0).
  t = createTail();
  for (let i = 0; i < steps(10); i++) assert.equal(tailStep(t, 23, DT, 1), TAIL_OK);
  for (let i = 0; i < steps(10); i++) assert.equal(tailStep(t, 76, DT, 1), TAIL_OK);
  t = createTail();
  let r = TAIL_OK;
  for (let i = 0; i < steps(10) && r === TAIL_OK; i++) r = tailStep(t, 76, DT, 0);
  assert.equal(r, TAIL_LOST);
  // The meter line: short, says which side.
  assert.equal(tailLine(48, 0), 'Tail, 160 ft. Good');
  assert.ok(tailLine(18, -1).startsWith('Too close'));
  assert.ok(tailLine(95, 1).startsWith('Losing him'));
});

test('beside rule and the photo rule for a person', () => {
  const h = 0.3, fx = Math.cos(h), fz = Math.sin(h), rx = -fz, rz = fx;
  assert.ok(besideOf(10 + rx * 4, 5 + rz * 4, 10, 5, h), 'four meters to the side');
  assert.ok(besideOf(10 - rx * 4 + fx * 5, 5 - rz * 4 + fz * 5, 10, 5, h), 'other side, a little ahead');
  assert.ok(!besideOf(10 - fx * 8, 5 - fz * 8, 10, 5, h), 'right behind him is not beside');
  assert.ok(!besideOf(10 + rx * (BESIDE_MIN - 0.5), 5 + rz * (BESIDE_MIN - 0.5), 10, 5, h), 'inside him is not beside');
  assert.ok(!besideOf(10 + rx * (BESIDE_MAX + 1), 5 + rz * (BESIDE_MAX + 1), 10, 5, h), 'a lane over too far');
  assert.ok(!besideOf(10 + rx * 4 + fx * (BESIDE_ALONG + 1), 5 + rz * 4 + fz * (BESIDE_ALONG + 1), 10, 5, h));
  assert.ok(besideOf(10 + rx * 4 + fx * (BESIDE_ALONG + 1), 5 + rz * 4 + fz * (BESIDE_ALONG + 1), 10, 5, h, 0.8), 'mercy widens it');
  const mark = {};
  const cam = { x: 0, z: 0, fx: 1, fz: 0, half: 0.5 };
  assert.equal(subjectMiss(cam, 20, 1, 45, null, mark), '');
  assert.equal(subjectMiss(cam, 50, 0, 45, null, mark), 'far');
  assert.equal(subjectMiss(cam, -20, 0, 45, null, mark), 'side', 'behind the lens');
  assert.equal(subjectMiss(cam, 20, 0, 45, (x) => x > 9 && x < 13, mark), 'hidden');
  assert.equal(subjectMiss(cam, 25, 0, SCOOTER_DIST, null, mark), '');
  assert.equal(subjectMiss(cam, 35, 0, SCOOTER_DIST, null, mark), 'far');
});

test('lines: Nia and every chain D line at most 30 characters, no dash', () => {
  for (const l of chainDLines()) {
    assert.ok(typeof l === 'string' && l.length > 0 && l.length <= MAX_TEXT, l + ' (' + l.length + ')');
    assert.ok(!DASH.test(l), l);
  }
  assert.ok(Object.keys(NIA).length >= 15);
  for (const id of ['D1', 'D2', 'D3', 'D4']) {
    const m = MISSION_BY_ID[id];
    assert.equal(m.stub, undefined, id);
    for (const l of [m.title, ...m.brief]) { assert.ok(l.length <= 48, l); /* the card's two lines, as A3's longest */ assert.ok(!DASH.test(l), l); }
  }
});

test('Gullspeak headlines: one per mission and chain, each under the caption limit with its prefix, original and dash free', () => {
  assert.equal(CAPTION_MAX, 100);
  for (const l of [...DJ_LINES, ...AD_LINES]) assert.ok(l.length <= CAPTION_MAX, 'the old lines keep the limit: ' + l);
  const all = [...Object.values(HEADLINES), ...Object.values(CHAIN_HEADLINES)];
  assert.equal(Object.keys(HEADLINES).length, 24);
  assert.deepEqual(Object.keys(CHAIN_HEADLINES), ['A', 'B', 'C', 'D', 'E', 'F']);
  assert.equal(new Set(all).size, all.length);
  for (const l of all) {
    assert.ok(l.length > 20 && HEADLINE_PREFIX.length + l.length <= CAPTION_MAX, l + ' (' + (HEADLINE_PREFIX.length + l.length) + ')');
    assert.ok(!DASH.test(l), l);
    assert.ok(/[.!?]$/.test(l), 'a sentence: ' + l);
  }
  for (const id of Object.keys(HEADLINES)) assert.ok(MISSION_BY_ID[id], id);
  assert.equal(CHAIN_HEADLINES.D, 'Violet flags come down on Lincoln Road. Nobody is sad.', 'the design\'s own example');
  const out = headlinesFor({ A1: 'gold', D1: 'bronze', D2: 'silver' }, ['D']);
  assert.deepEqual(out, [CHAIN_HEADLINES.D, HEADLINES.A1, HEADLINES.D1, HEADLINES.D2]);
  assert.deepEqual(headlinesFor(null, []), []);
  // The desk: every other DJ slot, then every slot; empty gives nothing.
  setNews([]);
  assert.equal(nextNews(), '');
  setNews(out, 2);
  const got = [];
  for (let i = 0; i < 8; i++) got.push(nextNews());
  assert.deepEqual(got.filter(Boolean), [out[0], out[1], out[2], out[3]]);
  assert.equal(got.filter((x) => x === '').length, 4);
  setNews(out, 1);
  for (let i = 0; i < 4; i++) assert.ok(nextNews());
  // The talk station reads them as captions.
  setNews([HEADLINES.D2], 1);
  const talk = createTalkComposer(createRng(9));
  const caps = [];
  for (let b = 0; b < 400; b++) for (const n of talk.bar(b)) if (n.inst === 'cap') caps.push(n.text);
  assert.ok(caps.includes(HEADLINE_PREFIX + HEADLINES.D2), 'the headline is on the air');
  assert.ok(caps.every((c) => c.length <= CAPTION_MAX + 'Ad: '.length));
  setNews([]);
  assert.equal(newsCount(), 0);
});

test('places: Nia\'s stand, the hotels, the scooter, the courier, the publicist and the rings are on the map', () => {
  assert.ok(P, 'chain D places resolve on South Beach');
  const inCrop = (p) => p.x > crop.x0 && p.x < crop.x1 && p.z > crop.z0 && p.z < crop.z1;
  assert.ok(inCrop(P.stand) && city.onRoad(P.stand.x, P.stand.z), 'the stand is in the lane');
  for (const h of P.hotels) {
    assert.ok(!city.inBuilding(h.at.x, h.at.z), h.name + ': the Anchor stands outside');
    assert.ok(Math.hypot(h.at.x - h.lane.x, h.at.z - h.lane.z) < 25, h.name + ': near the lane');
  }
  for (const [name, pts] of [['scooter', P.scooter], ['courier', P.courier.line], ['publicist', P.publicist.line]]) {
    let off = 0;
    for (const p of pts) if (!city.onRoad(p.x, p.z)) off++;
    assert.equal(off, 0, name + ' line on the road');
  }
  assert.ok(lineLength(P.scooter) > 400);
  assert.ok(lineLength(P.courier.line) > 800 && P.courier.legs[2] <= lineLength(P.courier.line) + 1);
  assert.ok(lineLength(P.publicist.line) > 2500);
  assert.ok(!city.inBuilding(P.courier.handoff.x, P.courier.handoff.z), 'the handoff is in the open');
  assert.equal(P.rings.length, 5);
  for (const r of P.rings) assert.ok(city.onRoad(r.x, r.z));
});

// ---- the system with a fake game ----

function aim(cam, x, z, tx, tz) {
  const e = cam.matrixWorld.elements, d = Math.hypot(tx - x, tz - z) || 1;
  e[12] = x; e[14] = z; e[8] = -(tx - x) / d; e[10] = -(tz - z) / d;
}
function fakeGame() {
  const events = createEvents();
  const toasts = [];
  const lines = [];
  const progress = defaultProgress();
  progress.story.done = { A1: 'bronze', A2: 'bronze', A3: 'bronze' };
  const game = {
    city, events, time: 0, rng: createRng(5), progress,
    vehicles: [],
    hud: { toast: (t) => toasts.push(t), setEvent: (t) => lines.push(t) },
    traffic: { clearNear() {} },
    map: { markers: [], addLayer: () => ({ remove() {} }) },
    police: { heat: createHeat(), cars: [], get stars() { return game.police.heat.level; } },
    flow: { passes: 0 },
    phone: { zoom: 1 },
    camera: { fov: 60, aspect: 2, matrixWorld: { elements: new Array(16).fill(0) } },
    addVehicle(v) { game.vehicles.push(v); return v; },
    removeVehicle(v) { v.removed = true; const i = game.vehicles.indexOf(v); if (i >= 0) game.vehicles.splice(i, 1); },
    enterVehicle(v) { v.driver = 'player'; game.player.vehicle = v; game.player.mode = v.kind; return true; },
    setPlayerMode(m) { game.player.mode = m; },
  };
  const sp = P.stand;
  const car = { kind: 'car', spec: { id: 'sedan', health: 1000 }, x: sp.x, z: sp.z, heading: sp.heading, speed: 0, health: 1000, driver: 'player' };
  game.vehicles.push(car);
  game.player = { mode: 'car', vehicle: car, walker: { x: sp.x, z: sp.z, heading: 0, speed: 0, life: 'ok' }, x: sp.x, z: sp.z, heading: sp.heading, wanted: 0 };
  const story = createStorySystem(game, null);
  const d = createStoryChainD(game);
  const got = {};
  for (const n of ['storyMiss', 'storyRetry', 'storyDone', 'storyStage']) events.on(n, (e) => { (got[n] || (got[n] = [])).push(e); });
  return { game, story, d, toasts, lines, got };
}
function step(f, n = 1, each = null) {
  for (let i = 0; i < n; i++) {
    if (each) each();
    f.game.time += DT;
    f.story.fixedUpdate(DT);
    f.d.fixedUpdate(DT);
  }
}
function place(g, x, z, speed = 0, heading = null) {
  const p = g.player, v = p.vehicle;
  if (v) { v.x = x; v.z = z; v.speed = speed; if (heading !== null) v.heading = heading; }
  if (p.walker) { p.walker.x = x; p.walker.z = z; p.walker.speed = v ? 0 : speed; }
  p.x = x; p.z = z;
}
function exitCar(g) {
  const p = g.player, v = p.vehicle;
  if (!v) return;
  v.driver = null; p.vehicle = null; p.mode = 'foot';
}
const doneD = (prog, ids) => { for (const id of ids) prog.story.done[id] = 'bronze'; };

test('chain D registers four playable missions; the gold pin goes to D1 after A3; the start ring is Nia\'s stand', () => {
  const f = fakeGame();
  assert.deepEqual(f.d.why, { D1: '', D2: '', D3: '', D4: '' });
  for (const id of ['D1', 'D2', 'D3', 'D4']) assert.ok(f.story.ready(id), id);
  const pl = f.story.placeOf('D1');
  assert.ok(Math.hypot(pl.x - P.stand.x, pl.z - P.stand.z) < 0.5);
  assert.ok(f.story.isOpen('D1') && !f.story.isOpen('D2'));
});

test('D1: three photos with the shutter; each runs at the flash; a runner lost 8 s restarts at his hotel; the scooter only from the moving car', () => {
  const f = fakeGame(), g = f.game, cam = g.camera;
  assert.ok(f.story.start('D1'));
  const h = P.hotels;
  // 1: from the lane, aimed at him: it counts.
  place(g, h[0].lane.x, h[0].lane.z, 0);
  step(f, 2);
  aim(cam, h[0].lane.x, h[0].lane.z, h[0].at.x, h[0].at.z);
  f.story.onPhoto();
  step(f, 2);
  assert.equal(f.story.run.stage, 1, 'the first photo counts');
  assert.equal(f.d.photos, 1);
  // 2: a shot aimed away from 30 m: he runs; then far away for 8 s: lost, back at the Bluebird.
  place(g, h[1].lane.x + 25, h[1].lane.z, 0);
  step(f, 2);
  aim(cam, g.player.x, g.player.z, g.player.x + 10, g.player.z + 30);
  f.story.onPhoto();
  assert.equal(f.d.people[1].state, 'run', 'the flash sends him running');
  assert.ok(f.d.lastPhoto, 'that photo missed him');
  place(g, h[1].lane.x + 400, h[1].lane.z, 0);
  step(f, Math.ceil(LOST_S / DT) + 5);
  const miss = (f.got.storyMiss || []).pop();
  assert.ok(miss && miss.reason === D1_FAIL[1], 'lost: ' + JSON.stringify(miss));
  step(f, 70);
  assert.equal(f.story.run.stage, 1);
  const p1 = f.d.people[1];
  assert.ok(p1.state === 'work' && Math.hypot(p1.x - h[1].at.x, p1.z - h[1].at.z) < 0.1, 'back at his hotel');
  place(g, h[1].lane.x, h[1].lane.z, 0);
  step(f, 2);
  aim(cam, h[1].lane.x, h[1].lane.z, h[1].at.x, h[1].at.z);
  f.story.onPhoto();
  step(f, 2);
  assert.equal(f.story.run.stage, 2);
  // 3: the flash sends him off on the scooter; a shot while standing does not count; from the moving car within 30 m it does.
  place(g, h[2].lane.x, h[2].lane.z - 40, 0);
  step(f, 2);
  aim(cam, g.player.x, g.player.z, h[2].at.x, h[2].at.z);
  f.story.onPhoto();
  assert.equal(f.d.scooter.state, 'run', 'he rides off');
  step(f, 120);
  const b = f.d.scooter.v;
  const bh = b.heading;
  place(g, b.x - Math.cos(bh) * 15, b.z - Math.sin(bh) * 15, 0, bh);
  aim(cam, g.player.x, g.player.z, b.x, b.z);
  f.story.onPhoto();
  assert.equal(f.d.lastPhoto, 'still', 'from a car standing still it does not count');
  place(g, b.x - Math.cos(bh) * 15, b.z - Math.sin(bh) * 15, 10, bh);
  aim(cam, g.player.x, g.player.z, b.x, b.z);
  f.story.onPhoto();
  step(f, 3);
  assert.equal(f.story.active, null, 'D1 done');
  assert.ok(g.progress.story.done.D1);
  assert.ok(g.progress.story.granted.includes('camera-zoom') && g.progress.story.granted.includes('outfit-press'));
  assert.equal(f.d.photos, 3);
});

test('D2: tailed 45 m back to the stash and on foot to the handoff without a spot; too close 4 s is a miss back at the leg', () => {
  const f = fakeGame(), g = f.game, cam = g.camera;
  doneD(g.progress, ['D1']);
  assert.ok(f.story.start('D2'));
  const c = f.d.courier.v;
  // In the car, 45 m behind him along his heading.
  const follow = () => {
    if (f.story.run.stage > 2) return;
    place(g, c.x - Math.cos(c.heading) * 45, c.z - Math.sin(c.heading) * 45, 10, c.heading);
  };
  let n = 0;
  while (f.story.active === 'D2' && f.story.run.stage <= 2 && n < 60 * 200) { step(f, 1, follow); n++; }
  assert.equal(f.story.run.stage, 3, 'three legs tailed (' + n + ' steps)');
  assert.equal((f.got.storyMiss || []).length, 0, 'never spotted or lost');
  assert.ok(f.lines.some((l) => /^Tail, \d+ ft\. Good$/.test(l)), 'the meter shows: ' + f.lines.slice(-3).join(' | '));
  // On foot, 20 m behind him along Espanola Way.
  exitCar(g);
  const cr = f.d.people[0], w = P.courier.walk;
  const ux = (w[1].x - w[0].x) / Math.hypot(w[1].x - w[0].x, w[1].z - w[0].z), uz = (w[1].z - w[0].z) / Math.hypot(w[1].x - w[0].x, w[1].z - w[0].z);
  n = 0;
  while (f.story.run.stage === 3 && n < 60 * 90) { step(f, 1, () => place(g, cr.x - ux * 20, cr.z - uz * 20, 1.5)); n++; }
  assert.equal(f.story.run.stage, 4, 'he reached the handoff');
  aim(cam, g.player.x, g.player.z, cr.x, cr.z);
  f.story.onPhoto();
  step(f, 3);
  assert.equal(f.story.active, null, 'D2 done');
  assert.equal((f.got.storyMiss || []).length, 0);
  assert.ok(newsCount() > 0, 'Gullspeak reads headlines now');
  // Too close: spotted after 4 s, back at the start of the leg.
  const f2 = fakeGame(), g2 = f2.game;
  doneD(g2.progress, ['D1']);
  assert.ok(f2.story.start('D2'));
  const c2 = f2.d.courier.v;
  step(f2, Math.ceil(4 / DT) + 2, () => place(g2, c2.x - Math.cos(c2.heading) * 10, c2.z - Math.sin(c2.heading) * 10, 10, c2.heading));
  const m = (f2.got.storyMiss || [])[0];
  assert.ok(m && m.reason === TAIL_FAIL[0], 'spotted: ' + JSON.stringify(m));
  setNews([]);
});

test('D3: three holds beside him; 150 m ahead for 8 s is a miss, back 30 m behind him', () => {
  const f = fakeGame(), g = f.game;
  doneD(g.progress, ['D1', 'D2']);
  assert.ok(f.story.start('D3'));
  const c = f.d.publicist.v;
  // Lost first: the player stands still while he drives off.
  let n = 0;
  while (!(f.got.storyMiss || []).length && n < 60 * 60) { step(f, 1); n++; }
  const m = (f.got.storyMiss || [])[0];
  assert.ok(m && m.reason === D3_FAIL, 'he got away: ' + JSON.stringify(m));
  step(f, 70);
  const d0 = Math.hypot(c.x - g.player.x, c.z - g.player.z);
  assert.ok(Math.abs(d0 - 30) < 3, 'back 30 m behind him: ' + d0.toFixed(1));
  // Three holds beside him, 4 m to his left.
  const beside = () => place(g, c.x + Math.sin(c.heading) * 4, c.z - Math.cos(c.heading) * 4, c.speed, c.heading);
  n = 0;
  while (f.story.active === 'D3' && n < 60 * 120) { step(f, 1, beside); n++; }
  assert.equal(f.story.active, null, 'D3 done in ' + (n / 60).toFixed(1) + ' s');
  assert.equal((f.got.storyStage || []).length >= 3, true);
  assert.ok(g.progress.story.granted.includes('car-nightheron'));
});

test('D4: five rings rolling, no stops; a stop is a miss; then two stars lost; the late edition of the headlines', () => {
  const f = fakeGame(), g = f.game;
  doneD(g.progress, ['D1', 'D2', 'D3']);
  assert.ok(f.story.start('D4'));
  // A stop after rolling: a miss.
  place(g, P.stand.x, P.stand.z, 8); step(f, 10);
  place(g, P.stand.x, P.stand.z, 0); step(f, Math.ceil(2.5 / DT) + 2);
  const m = (f.got.storyMiss || [])[0];
  assert.ok(m && m.reason === D4_STOP_LINE, JSON.stringify(m));
  step(f, 70);
  for (let i = 0; i < 5; i++) {
    const r = P.rings[i];
    place(g, r.x, r.z, 8);
    step(f, 3);
    assert.equal(f.story.run.stage, i + 1, 'ring ' + (i + 1));
  }
  step(f, 2);
  assert.ok(g.police.heat.points === 1 && g.police.heat.ceiling === 2, 'two stars on the way');
  g.police.heat.level = 2; step(f, 10);
  assert.equal(f.story.active, 'D4');
  g.police.heat.level = 0; step(f, 70);
  assert.equal(f.story.active, null, 'D4 done');
  assert.ok(g.progress.story.granted.includes('radio-station'));
  assert.ok(f.toasts.includes(NIA.marla), 'Marla phones');
  assert.ok(newsCount() >= 5);
  const got = [];
  for (let i = 0; i < 4; i++) got.push(nextNews());
  assert.ok(got.every(Boolean), 'after D4 a headline in every DJ slot');
  setNews([]);
});
