// Story host (docs/DESIGN_PLAY.md 4, package 3): the pure host rules
// (core/storyhost.js), story places on the real South Beach map
// (world/storyplaces.js) and the game.story system run with a fake game:
// no document, no scene.
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { regionFor } from '../src/world/regions.js';
import { planFronts } from '../src/world/sbfronts.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';
import { createRng } from '../src/core/rng.js';
import { MAX_TEXT, checkMission, RETRY_TIME } from '../src/core/mission.js';
import { MISSIONS, CONTACT_IDS, TURF_DISTRICTS, REWARD_IDS } from '../src/world/sbstory.js';
import { resolvePlace, turfDistrictFn } from '../src/world/storyplaces.js';
import {
  START_R, BRIEF_S, RESULT_S, CLEAR_AHEAD, CONTACT_COLORS, unnamedRewards, rewardName, nextLine, resultLines,
  translateStage, buildRunDef, districtOpen, clockText,
} from '../src/core/storyhost.js';
import { defaultStory } from '../src/core/story.js';
import { createStorySystem } from '../src/systems/story.js';

const DT = 1 / 60;
const city = regionCity('south-beach');
if (!city.fronts) city.fronts = planFronts(city);
const crop = regionFor('south-beach').crop;
const DASH = /[–—]/;

test('host data: every reward named, every contact colored, lines short and dash free', () => {
  assert.deepEqual(unnamedRewards(), []);
  for (const id of REWARD_IDS) assert.ok(!DASH.test(rewardName(id)), id);
  for (const c of CONTACT_IDS) assert.match(CONTACT_COLORS[c], /^#[0-9a-f]{6}$/);
  for (const c of CONTACT_IDS) {
    for (const st of ['', 'Ocean Drive', 'Washington Avenue', 'West 45th Street', 'Collins Avenue']) {
      for (const d of [5, 120, 640, 2400, 12000]) {
        const line = nextLine(c, st, d);
        assert.ok(line.length <= MAX_TEXT, line);
        assert.ok(line.startsWith('Next: '), line);
        assert.ok(!DASH.test(line), line);
      }
    }
  }
  assert.equal(nextLine('oda', 'Ocean Drive', 640), 'Next: Oda, Ocean Dr, 0.4 mi');
  const r = resultLines({ medal: 'gold', upgraded: false }, 83.4, ['safehouse-1', 'weapon-rattler']);
  assert.deepEqual(r, ['Gold medal', 'Time 1:23.4', 'You got: Room 6, Pocket Rattler']);
  assert.equal(clockText(-3), '0:00.0');
});

test('stage translation: table kinds to runner kinds, places required, content kinds wait for their package', () => {
  const at = () => ({ x: 10, z: 20 });
  assert.deepEqual(translateStage({ kind: 'go', text: 'Go', limit: 0 }, at), null, 'a go with no place');
  const go = translateStage({ kind: 'park', text: 'Park', at: { street: 'Ocean Drive' }, limit: 0 }, at);
  assert.equal(go.kind, 'goto'); assert.equal(go.stop, true); assert.equal(go.x, 10); assert.equal(go.limit, undefined);
  assert.equal(translateStage({ kind: 'board', text: 'Get in' }).kind, 'wait');
  assert.equal(translateStage({ kind: 'beat', text: 'Floor it' }).host, 'flow');
  assert.equal(translateStage({ kind: 'hold', text: 'Jump', style: 3000 }).host, 'style');
  assert.equal(translateStage({ kind: 'hold', text: 'Hold' }), null, 'a hold without its condition');
  assert.equal(translateStage({ kind: 'race', text: 'Race' }), null, 'a race without its rival');
  assert.equal(translateStage({ kind: 'race', text: 'Race' }, at, true).kind, 'race');
  for (const k of ['defend', 'collect', 'rings', 'safe']) assert.equal(translateStage({ kind: k, text: 'x' }, at), null, k);
  assert.equal(translateStage({ kind: 'photo', text: 'Shoot' }).kind, 'photograph');
  assert.equal(translateStage({ kind: 'wreck', text: 'Wreck', need: 3 }).need, 3);
});

test('the table today: stubs and place-less rows are not playable yet and say why; content makes them playable', () => {
  const resolve = (p) => resolvePlace(city, p);
  for (const m of MISSIONS) {
    const r = buildRunDef(m, null, resolve);
    if (m.stub) assert.equal(r.why, 'stub', m.id);
    if (!r.def) assert.ok(r.why.length > 0, m.id);
    else assert.equal(checkMission(r.def), '', m.id);
  }
  const a1 = MISSIONS.find((m) => m.id === 'A1');
  const r = buildRunDef(a1, { stages: [{ kind: 'go', text: 'First ring', at: { street: 'Ocean Drive', cross: '8th Street' } }, { kind: 'park', text: 'Park here', x: 1, z: 2 }] }, resolve);
  assert.equal(r.why, '');
  assert.equal(r.def.stages.length, 2);
  assert.equal(r.def.stages[0].checkpoint, true);
});

test('places: every row start on the South Beach map is on the roadway inside the crop', () => {
  for (const m of MISSIONS) {
    if (!m.start) continue;
    const p = resolvePlace(city, m.start);
    assert.ok(p, m.id + ' start resolves');
    assert.ok(p.x > crop.x0 && p.x < crop.x1 && p.z > crop.z0 && p.z < crop.z1, m.id);
    assert.ok(city.onRoad(p.x, p.z), m.id + ' on the road');
    assert.ok(!city.inBuilding(p.x, p.z), m.id);
  }
  const a1 = resolvePlace(city, { street: 'Ocean Drive', cross: '5th Street' });
  assert.equal(a1.how, 'cross');
  assert.equal(resolvePlace(city, { street: 'No Such Street' }), null);
  assert.equal(resolvePlace(city, { x: 3, z: 4 }).how, 'point');
});

test('turf districts: 200 seeded points give known ids; the pier and Ocean Drive are found', () => {
  const at = turfDistrictFn(city);
  const rng = createRng(31);
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const d = at(crop.x0 + rng.next() * (crop.x1 - crop.x0), crop.z0 + rng.next() * (crop.z1 - crop.z0));
    assert.ok(d === '' || TURF_DISTRICTS.includes(d), d);
    seen.add(d);
  }
  assert.ok(seen.size >= 4, [...seen].join(','));
  const pier = city.piers[0];
  assert.equal(at((pier.x0 + pier.x1) / 2, (pier.z0 + pier.z1) / 2), 'pier');
  const od = resolvePlace(city, { street: 'Ocean Drive', cross: '8th Street' });
  assert.equal(at(od.x, od.z), 'oceandrive');
  assert.equal(turfDistrictFn(regionCity('miami-downtown'))(0, 0), '');
});

// ---- the system with a fake game ----

function fakeGame(opts = {}) {
  const events = createEvents();
  const sp = city.spawn;
  const car = { kind: 'car', spec: { id: 'sedan', health: 1000 }, x: sp.x, z: sp.z, heading: sp.heading, speed: 0, health: 1000, color: 0xff0000 };
  const cleared = [];
  const lines = [];
  const toasts = [];
  const markers = [];
  const layers = [];
  const game = {
    city: opts.city || city, events, time: 0, rng: createRng(5), progress: defaultProgress(),
    player: { mode: 'car', vehicle: car, walker: { x: sp.x, z: sp.z, heading: 0, speed: 0, life: 'ok' }, x: sp.x, z: sp.z, heading: sp.heading, wanted: 0 },
    vehicles: [car],
    hud: { toast: (t) => toasts.push(t), setEvent: (t) => lines.push(t) },
    traffic: { clearNear: (x, z, r) => cleared.push({ x, z, r }) },
    map: { markers, addLayer: (l) => { layers.push(l); return { remove() {} }; } },
    addVehicle(v) { game.vehicles.push(v); return v; },
    enterVehicle(v) { v.driver = 'player'; game.player.vehicle = v; game.player.mode = v.kind; return true; },
    setPlayerMode(m) { game.player.mode = m; },
  };
  return { game, car, cleared, lines, toasts, markers, layers };
}
function put(g, x, z, heading = null) {
  const p = g.player, v = p.vehicle;
  if (v) { v.x = x; v.z = z; v.speed = 0; if (heading !== null) v.heading = heading; }
  p.x = x; p.z = z;
}
function steps(g, sys, n) {
  for (let i = 0; i < n; i++) { g.time += DT; sys.fixedUpdate(DT); }
}

test('system: a two-stage test mission starts at its pin, is missed, is back at the checkpoint in under 2 s, finishes, and the gold pin moves', () => {
  const { game, cleared, lines, markers } = fakeGame();
  // A gate pin on Ocean Drive (dimmed until A1 is done) and one off the story's districts.
  const od = resolvePlace(city, { street: 'Ocean Drive', cross: '8th Street' });
  const gateOd = { x: od.x, z: od.z, type: 'street' };
  markers.push(gateOd, { x: od.x, z: od.z, type: 'shop' });
  const got = {};
  for (const n of ['storyStart', 'storyStage', 'storyMiss', 'storyRetry', 'storyDone', 'granted', 'turf', 'progress']) game.events.on(n, (e) => { (got[n] || (got[n] = [])).push(e); });
  const sys = createStorySystem(game, null);
  assert.equal(game.story, sys);
  const s0 = resolvePlace(city, { street: 'Ocean Drive', cross: '8th Street' });
  const g1 = resolvePlace(city, { street: 'Ocean Drive', cross: '12th Street' });
  const g2 = resolvePlace(city, { street: 'Ocean Drive', cross: '14th Street' });
  assert.equal(sys.register('A1', {
    start: { x: s0.x, z: s0.z, heading: s0.heading, street: 'Ocean Drive' },
    stages: [
      { kind: 'go', text: 'Drive to the first ring', x: g1.x, z: g1.z, limit: 20 },
      { kind: 'park', text: 'Stop in the last ring', x: g2.x, z: g2.z, checkpoint: true, limit: 60 },
    ],
    par: { time: 120 },
  }), '');
  steps(game, sys, 2);
  assert.equal(sys.pin.id, 'A1');
  assert.equal(sys.pin.x, s0.x);
  assert.equal(gateOd.dim, true, 'Ocean Drive gate dimmed before A1');
  assert.equal(markers[1].dim, undefined, 'a shop pin is never dimmed');
  // The Next line on resume.
  steps(game, sys, 100);
  // Stop in the ring: the card offers it; after BRIEF_S it starts.
  put(game, s0.x + 2, s0.z, s0.heading);
  steps(game, sys, 2);
  assert.equal(sys.offered, 'A1');
  steps(game, sys, Math.ceil(BRIEF_S / DT));
  assert.equal(sys.active, 'A1');
  assert.deepEqual(got.storyStart, [{ id: 'A1' }]);
  assert.equal(game.missions, undefined);
  assert.equal(sys.objective.x, g1.x);
  // Sit still: the 20 s clock runs out, the run misses.
  const startX = game.player.x, startZ = game.player.z, startH = game.player.vehicle.heading;
  put(game, s0.x + 60, s0.z + 5, 0); // drifted off somewhere
  game.player.vehicle.wrecked = true; // and wrecked: a fresh car comes back
  steps(game, sys, Math.ceil(20 / DT) + 2);
  assert.equal(got.storyMiss.length, 1);
  assert.equal(got.storyMiss[0].reason, 'Out of time');
  assert.ok(lines.includes('Out of time'));
  steps(game, sys, Math.ceil(2 / DT));
  assert.equal(got.storyRetry.length, 1);
  assert.ok(got.storyRetry[0].seconds < 2 && got.storyRetry[0].seconds >= RETRY_TIME - 0.05, String(got.storyRetry[0].seconds));
  const v = game.player.vehicle;
  assert.ok(!v.wrecked, 'a fresh car');
  assert.equal(v.spec.id, 'sedan');
  assert.equal(v.color, 0xff0000);
  assert.ok(Math.hypot(v.x - startX, v.z - startZ) < 0.01 && Math.abs(v.heading - startH) < 1e-9, 'back at the checkpoint, pointed its way');
  const ahead = cleared.find((c) => Math.hypot(c.x - (startX + Math.cos(startH) * CLEAR_AHEAD / 2), c.z - (startZ + Math.sin(startH) * CLEAR_AHEAD / 2)) < 0.01);
  assert.ok(ahead && ahead.r >= CLEAR_AHEAD / 2, 'traffic cleared 80 m ahead');
  // Drive the stages.
  put(game, g1.x, g1.z);
  steps(game, sys, 2);
  assert.equal(sys.run.stage, 1);
  put(game, g2.x, g2.z);
  steps(game, sys, 2);
  assert.equal(sys.active, null);
  assert.equal(got.storyDone.length, 1);
  assert.equal(got.storyDone[0].id, 'A1');
  assert.ok(got.storyDone[0].first);
  assert.equal(game.progress.story.done.A1, got.storyDone[0].medal);
  assert.deepEqual(sys.lastResult.rewards, ['safehouse-1', 'weapon-rattler', 'outfit-bowling', 'car-firstkeys']);
  assert.equal(got.granted.length, 4);
  assert.ok(got.progress && got.progress.length >= 1, 'saved at the result card');
  assert.ok(sys.resultOn);
  steps(game, sys, Math.ceil(RESULT_S / DT) + 1);
  assert.ok(!sys.resultOn, 'the result card closes by itself');
  assert.equal(sys.pin.id, 'A2', 'the gold pin moved on');
  assert.ok(Math.hypot(sys.pin.x - s0.x, sys.pin.z - s0.z) > 5);
  steps(game, sys, 61);
  assert.equal(gateOd.dim, false, 'Ocean Drive gate lit after A1');
  assert.ok(districtOpen(game.progress.story, 'oceandrive'));
});

test('system: SKIP after 3 misses at one checkpoint ends with bronze at best; quit leaves no result', () => {
  const { game } = fakeGame();
  const sys = createStorySystem(game, null);
  const s0 = resolvePlace(city, { street: 'Ocean Drive', cross: '8th Street' });
  sys.register('A1', { start: { x: s0.x, z: s0.z }, stages: [{ kind: 'go', text: 'Far away', x: s0.x + 900, z: s0.z, limit: 5 }], par: { time: 1 } });
  assert.ok(sys.start('A1'));
  for (let k = 0; k < 3; k++) { steps(game, sys, Math.ceil(5 * 1.25 / DT)); sys.retry(); } // mercy makes the clock longer after 2
  assert.ok(sys.run.canSkip);
  assert.ok(sys.skip());
  assert.equal(game.progress.story.done.A1, 'bronze');
  // quit
  const g2 = fakeGame().game;
  const s2 = createStorySystem(g2, null);
  s2.register('A1', { start: { x: s0.x, z: s0.z }, stages: [{ kind: 'go', text: 'Far away', x: s0.x + 900, z: s0.z }] });
  assert.ok(s2.start('A1'));
  assert.ok(s2.quit());
  assert.equal(s2.active, null);
  assert.deepEqual(g2.progress.story.done, {});
});

test('system: no start while wanted or while a job runs; inert on another map; rebinds after a load', () => {
  const { game, toasts } = fakeGame();
  const sys = createStorySystem(game, null);
  const s0 = resolvePlace(city, { street: 'Ocean Drive', cross: '8th Street' });
  sys.register('A1', { start: { x: s0.x, z: s0.z }, stages: [{ kind: 'go', text: 'Go', x: s0.x + 300, z: s0.z }] });
  game.police = { stars: 2, heat: { level: 2 }, cars: [] };
  put(game, s0.x, s0.z);
  steps(game, sys, Math.ceil((BRIEF_S + 1) / DT));
  assert.equal(sys.active, null);
  assert.ok(toasts.includes('Lose the police first'));
  game.police.stars = 0;
  game.jobs = { active: { id: 'taxi' } };
  put(game, s0.x + 40, s0.z); steps(game, sys, 2); put(game, s0.x, s0.z);
  steps(game, sys, Math.ceil((BRIEF_S + 1) / DT));
  assert.equal(sys.active, null);
  game.jobs = { active: null };
  put(game, s0.x + 40, s0.z); steps(game, sys, 2); put(game, s0.x, s0.z);
  steps(game, sys, Math.ceil((BRIEF_S + 1) / DT));
  assert.equal(sys.active, 'A1');
  // A load replaces progress.story: the running mission is dropped and the new state is read.
  game.progress.story = defaultStory();
  game.progress.story.done.A1 = 'gold';
  steps(game, sys, 1);
  assert.equal(sys.active, null);
  assert.equal(sys.medal('A1'), 'gold');

  const other = fakeGame({ city: regionCity('miami-downtown') });
  const off = createStorySystem(other.game, null);
  steps(other.game, off, 200);
  assert.equal(off.on, false);
  assert.equal(off.pin, null);
  assert.equal(off.start('A1'), false);
  assert.equal(other.layers.length, 0);
});

test('system: a running step does not allocate (heap under 1.5 MB over 300,000 steps)', () => {
  const { game } = fakeGame();
  const sys = createStorySystem(game, null);
  const s0 = resolvePlace(city, { street: 'Ocean Drive', cross: '8th Street' });
  sys.register('A1', { start: { x: s0.x, z: s0.z }, stages: [{ kind: 'go', text: 'Go', x: s0.x + 900, z: s0.z }] });
  assert.ok(sys.start('A1'));
  game.hud.setEvent = () => {};
  // (the loop does not touch game.time: a double written to a big plain object boxes in node)
  for (let i = 0; i < 60000; i++) sys.fixedUpdate(DT);
  if (global.gc) global.gc();
  const before = process.memoryUsage().heapUsed;
  for (let i = 0; i < 300000; i++) sys.fixedUpdate(DT);
  const grew = process.memoryUsage().heapUsed - before;
  assert.equal(sys.active, 'A1');
  assert.ok(grew < 1.5e6, 'heap grew ' + grew);
  assert.ok(START_R > 0);
});
