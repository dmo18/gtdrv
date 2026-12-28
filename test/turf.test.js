// Turf on the map and in the street (docs/DESIGN_PLAY.md 3.2 and 4,
// package 5): the tint blend and the lines (core/story.js), the district
// grid and the Anchors' props on the real South Beach map
// (world/turfmap.js), and game.turf run with a fake game (no document, no
// scene): banked flow, gate medals, caps, toasts, props leaving at 50 and
// 100, crew placement.
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';
import { createRng } from '../src/core/rng.js';
import { loopOf } from '../src/core/records.js';
import { MAX_TEXT } from '../src/core/mission.js';
import { TURF_DISTRICTS } from '../src/world/sbstory.js';
import { turfDistrictFn } from '../src/world/storyplaces.js';
import { buildTurfGrid, gridDistrict, placeAnchorProps, PROP_COUNT, PROP_SPACING, TURF_CELL } from '../src/world/turfmap.js';
import {
  ANCHOR_VIOLET, TURF_PASTEL, TURF_SHORT, TURF_CAP, TURF_MARKS, PROP_LEAVE, CREW_HOLD,
  turfTint, turfLabel, turfLine, turfToast, propStands, defaultStory, createStory,
} from '../src/core/story.js';
import { createTurfSystem, KNOCK_FLOW } from '../src/systems/turf.js';

const DT = 1 / 60;
const DASH = /[–—]/;
const city = regionCity('south-beach');
const districtOf = turfDistrictFn(city);
const grid = buildTurfGrid(city, districtOf);
const ch = (c, s) => (c >> s) & 255;

test('tint: violet at 0, the pastel at 100, a straight blend between, clamped', () => {
  for (const d of TURF_DISTRICTS) {
    assert.equal(turfTint(d, 0), ANCHOR_VIOLET, d);
    assert.equal(turfTint(d, 100), TURF_PASTEL[d], d);
    assert.equal(turfTint(d, -40), ANCHOR_VIOLET);
    assert.equal(turfTint(d, 250), TURF_PASTEL[d]);
    assert.equal(turfTint(d, NaN), ANCHOR_VIOLET);
    for (const s of [16, 8, 0]) {
      const a = ch(ANCHOR_VIOLET, s), b = ch(TURF_PASTEL[d], s);
      assert.ok(Math.abs(ch(turfTint(d, 50), s) - (a + b) / 2) <= 0.5, d + ' channel ' + s);
      let prev = a;
      for (let v = 1; v <= 100; v++) {
        const c = ch(turfTint(d, v), s);
        assert.ok(b >= a ? c >= prev : c <= prev, d + ' monotone at ' + v);
        prev = c;
      }
    }
  }
  assert.equal(turfTint('nowhere', 50), -1);
  // Every pastel differs from the violet and from the others.
  assert.equal(new Set(Object.values(TURF_PASTEL)).size, TURF_DISTRICTS.length);
});

test('lines: numbers, the percent line and the four toasts, short and dash free', () => {
  assert.equal(turfLabel('oceandrive', 64), 'Ocean Drive 64');
  assert.equal(turfLabel('oceandrive', 140), 'Ocean Drive 100');
  assert.equal(turfLabel('nowhere', 3), '');
  const st = defaultStory();
  st.turf.oceandrive = 100; st.turf.washington = 46;
  assert.equal(turfLine(st), 'South Beach 24 percent yours');
  for (const d of TURF_DISTRICTS) {
    assert.ok(TURF_SHORT[d].length <= 12, d);
    for (const m of TURF_MARKS) {
      const t = turfToast(d, m);
      assert.ok(t.length > 0 && t.length <= MAX_TEXT, t);
      assert.ok(!DASH.test(t), t);
    }
    assert.equal(turfToast(d, 30), '');
  }
  assert.equal(turfToast('oceandrive', 100), 'Ocean Drive is all yours');
  assert.deepEqual(PROP_LEAVE, [50, 100]);
  assert.equal(propStands(0, 49), true); assert.equal(propStands(0, 50), false);
  assert.equal(propStands(1, 99), true); assert.equal(propStands(1, 100), false);
});

test('caps: banked flow, gates, encounters and props stop at their caps; a district never passes 100', () => {
  const st = defaultStory();
  const s = createStory(st);
  assert.equal(s.addTurf('oceandrive', 'flow', 10000), 2);
  assert.equal(s.addTurf('oceandrive', 'flow', 4999), 0, 'under 5,000 more pays nothing yet');
  assert.equal(s.turf('oceandrive'), 2);
  s.addTurf('oceandrive', 'flow', 1e9);
  s.addTurf('oceandrive', 'gate', 99);
  s.addTurf('oceandrive', 'enc', 99);
  s.addTurf('oceandrive', 'prop', 99);
  assert.equal(s.turf('oceandrive'), TURF_CAP.flow + TURF_CAP.gate + TURF_CAP.enc + TURF_CAP.prop);
  for (const id of ['A1', 'A2', 'A3', 'A4', 'A5']) st.done[id] = 'gold';
  assert.equal(s.addTurf('oceandrive', 'gate', 1), 100 - 40);
  assert.equal(s.turf('oceandrive'), 100);
  assert.equal(s.addTurf('nowhere', 'flow', 5000), 0);
  assert.equal(s.addTurf('oceandrive', 'nothing', 5000), 0);
  assert.equal(s.addTurf('washington', 'flow', -5000), 0);
  assert.equal(s.addTurf('washington', 'flow', NaN), 0);
});

test('grid: 200 seeded points read the district of their cell; the six are found; off the grid is none', () => {
  assert.ok(grid.cols > 0 && grid.rows > 0);
  assert.equal(grid.cell, TURF_CELL);
  for (let k = 0; k < TURF_DISTRICTS.length; k++) {
    assert.ok(grid.count[k] > 0, TURF_DISTRICTS[k]);
    const L = grid.label[k];
    assert.equal(gridDistrict(grid, L.x, L.z), TURF_DISTRICTS[k], 'label point inside ' + TURF_DISTRICTS[k]);
  }
  const rng = createRng(2026);
  const seen = new Set();
  let land = 0;
  for (let i = 0; i < 200; i++) {
    const x = grid.x0 + rng.next() * (grid.x1 - grid.x0), z = grid.z0 + rng.next() * (grid.z1 - grid.z0);
    const d = gridDistrict(grid, x, z);
    assert.ok(d === '' || TURF_DISTRICTS.includes(d), d);
    const cx = grid.x0 + (Math.floor((x - grid.x0) / grid.cell) + 0.5) * grid.cell;
    const cz = grid.z0 + (Math.floor((z - grid.z0) / grid.cell) + 0.5) * grid.cell;
    if (city.isLand(cx, cz)) { land++; assert.equal(d, districtOf(cx, cz), `${x.toFixed(1)}, ${z.toFixed(1)}`); }
    else if (d) assert.equal(d, 'pier', 'only the pier deck is off the land');
    if (d) seen.add(d);
  }
  assert.ok(land >= 40, 'land points ' + land);
  assert.ok(seen.size >= 3, [...seen].join(','));
  assert.equal(gridDistrict(grid, grid.x0 - 10, grid.z0), '');
  assert.equal(gridDistrict(grid, grid.x1 + 10, grid.z1 + 10), '');
});

test('props: something new on one prop\'s spot moves props of its own district only', () => {
  const at = (p) => [p.kind, p.x, p.z, p.heading].join();
  const before = placeAnchorProps(city, grid), first = before[0];
  const after = placeAnchorProps({ ...city, props: [...city.props, { type: 'lamp', x: first.x, z: first.z }] }, grid);
  const places = new Set(after.map(at));
  assert.ok(!places.has(at(first)), 'the taken spot is left');
  const moved = before.filter((p) => !places.has(at(p)));
  assert.ok(moved.every((p) => p.district === first.district) && moved.length <= 3, moved.length + ' moved');
});

test('props: flags and cabanas in every district, in it, off roads and buildings, spaced, two tiers, seeded', () => {
  const props = placeAnchorProps(city, grid);
  assert.deepEqual(placeAnchorProps(city, grid), props, 'same seed, same props');
  for (const d of TURF_DISTRICTS) {
    const flags = props.filter((p) => p.district === d && p.kind === 'flag');
    const cabanas = props.filter((p) => p.district === d && p.kind === 'cabana');
    assert.ok(flags.length >= 4 && flags.length <= PROP_COUNT.flag, d + ' flags ' + flags.length);
    assert.ok(cabanas.length >= 1 && cabanas.length <= PROP_COUNT.cabana, d + ' cabanas ' + cabanas.length);
    assert.ok(flags.some((p) => p.tier === 0) && flags.some((p) => p.tier === 1), d + ' both tiers');
  }
  const start = city.start || city.spawn;
  for (const p of props) {
    assert.equal(gridDistrict(grid, p.x, p.z), p.district);
    assert.ok(Math.hypot(p.x - start.x, p.z - start.z) >= 120, 'in the opening view');
    assert.ok(!city.onRoad(p.x, p.z), 'on a road at ' + p.x + ', ' + p.z);
    assert.ok(!city.inBuilding(p.x, p.z, 1), 'in a building at ' + p.x + ', ' + p.z);
    assert.ok(Number.isFinite(p.heading));
    for (const q of props) if (q !== p) assert.ok(Math.hypot(q.x - p.x, q.z - p.z) >= PROP_SPACING - 0.2);
  }
});

// ---- the system with a fake game ----

function fakeGame(opts = {}) {
  const events = createEvents();
  const sp = city.spawn;
  const car = { kind: 'car', spec: { id: 'sedan' }, x: sp.x, z: sp.z, heading: sp.heading, speed: 0 };
  const toasts = [];
  const fed = [];
  const game = {
    city: opts.city || city, events, time: 0, progress: defaultProgress(),
    player: { mode: 'car', vehicle: car, x: sp.x, z: sp.z, heading: sp.heading },
    hud: { toast: (t) => toasts.push(t) },
    flow: { feed: (k, n) => fed.push(n) },
    crew: { placeOk: null },
  };
  return { game, car, toasts, fed, events };
}
function put(g, x, z) {
  const p = g.player;
  if (p.vehicle) { p.vehicle.x = x; p.vehicle.z = z; }
  p.x = x; p.z = z;
}
function steps(sys, n) { for (let i = 0; i < n; i++) sys.fixedUpdate(DT); }

test('system: a banked 10,000 run on Ocean Drive moves its meter by 2; a gate medal pays per medal won', () => {
  const { game, events } = fakeGame();
  const sys = createTurfSystem(game);
  assert.equal(sys.on, true);
  const od = grid.label[TURF_DISTRICTS.indexOf('oceandrive')];
  put(game, od.x, od.z);
  assert.equal(sys.districtOf(od.x, od.z), 'oceandrive');
  assert.equal(sys.turf('oceandrive'), 0);
  events.emit('flowBanked', 10000, 'cool', false);
  assert.equal(sys.turf('oceandrive'), 2);
  assert.equal(game.progress.story.turf.oceandrive, 2, 'the saved state');
  events.emit('flowBanked', 1e9, 'stop', true);
  assert.equal(sys.turf('oceandrive'), TURF_CAP.flow);
  // A gate on Washington Avenue: bronze pays 1, then gold 2 more, then gold again nothing.
  const wa = grid.label[TURF_DISTRICTS.indexOf('washington')];
  const ev = { id: 'ev_test_gate', x: wa.x, z: wa.z };
  const loop = loopOf(game.progress);
  const run = (medal) => {
    events.emit('streetEventStart', ev);
    loop.events[ev.id] = { m: medal, b: 1, n: 1 };
    events.emit('streetEventEnd', { id: ev.id, result: 'done', medal });
  };
  run('bronze');
  assert.equal(sys.turf('washington'), 1);
  run('gold');
  assert.equal(sys.turf('washington'), 3);
  run('gold');
  assert.equal(sys.turf('washington'), 3);
  events.emit('streetEventStart', ev);
  events.emit('streetEventEnd', { id: ev.id, result: 'fail', medal: null });
  assert.equal(sys.turf('washington'), 3);
});

test('system: toasts at 25, 50, 75 and 100; flags leave at 50 and 100; crew stop gathering at 50', () => {
  const { game, toasts } = fakeGame();
  const sys = createTurfSystem(game);
  const od = grid.label[TURF_DISTRICTS.indexOf('oceandrive')];
  put(game, od.x, od.z);
  const flags0 = sys.props.filter((p) => p.district === 'oceandrive' && p.kind === 'flag').length;
  const standing = () => sys.props.reduce((n, p, i) => n + (p.district === 'oceandrive' && p.kind === 'flag' && sys.standsAt(i) ? 1 : 0), 0);
  assert.equal(standing(), flags0);
  assert.equal(sys.placeOk(od.x + 4, od.z), true, 'under 50: crew may gather');
  const wa = grid.label[TURF_DISTRICTS.indexOf('washington')];
  assert.equal(sys.placeOk(wa.x, wa.z), false, 'only in the district the player is in');
  const st = game.progress.story;
  // 36 from three missions, 14 from flow: 50.
  st.done.A1 = 'bronze'; st.done.A2 = 'bronze'; st.done.A3 = 'bronze';
  sys.add('oceandrive', 'flow', 14 * 5000);
  assert.equal(sys.turf('oceandrive'), 50);
  assert.deepEqual(toasts, ['Ocean Drive: Anchors pack up']);
  const half = standing();
  assert.ok(half > 0 && half < flags0, 'half left at 50: ' + half + ' of ' + flags0);
  assert.equal(sys.placeOk(od.x + 4, od.z), false, 'at 50 the crew stay away');
  st.done.A4 = 'gold'; st.done.A5 = 'gold'; st.done.A1 = 'gold'; st.done.A2 = 'gold'; st.done.A3 = 'gold';
  sys.refresh();
  assert.equal(sys.turf('oceandrive'), 84);
  assert.deepEqual(toasts.slice(1), ['Ocean Drive: 75 percent yours']);
  sys.add('oceandrive', 'flow', 5000);
  sys.add('oceandrive', 'gate', 10);
  sys.add('oceandrive', 'enc', 5);
  assert.equal(sys.turf('oceandrive'), 100);
  assert.equal(toasts[toasts.length - 1], 'Ocean Drive is all yours');
  assert.equal(standing(), 0, 'no flag at 100');
  assert.equal(sys.standing('cabana') < sys.props.filter((p) => p.kind === 'cabana').length, true);
  // A mission's turf (another core over the same state) is seen by the periodic look.
  game.progress.story.extra.lummus.flow = 25 * 5000; // over the stored cap: the sum still caps
  game.progress.story.done.C1 = 'bronze';
  sys.refresh();
  assert.equal(sys.turf('lummus'), 15 + 15);
  assert.ok(toasts.includes('Lummus Park: 25 percent yours'));
  assert.ok(sys.view.line.startsWith('South Beach '));
  assert.equal(sys.view.labels.length, TURF_DISTRICTS.length);
  assert.ok(sys.view.labels.some((L) => L.text === 'Ocean Drive 100'));
});

test('system: a car into a standing flag knocks it down (flow, one turf point, at most 5); a new story brings them back', () => {
  const { game, car, fed } = fakeGame();
  const sys = createTurfSystem(game);
  const i = sys.props.findIndex((p) => p.district === 'collins' && p.kind === 'flag');
  const f = sys.props[i];
  put(game, f.x + 0.5, f.z);
  car.speed = 1;
  steps(sys, 2);
  assert.ok(sys.standsAt(i), 'too slow to knock');
  car.speed = 12;
  steps(sys, 1);
  assert.ok(!sys.standsAt(i));
  assert.deepEqual(fed, [KNOCK_FLOW]);
  assert.equal(sys.turf('collins'), 1);
  // A reset (a new story object) puts it back up and the meter back to 0.
  car.speed = 0;
  game.progress.story = defaultStory();
  steps(sys, 1);
  assert.equal(sys.turf('collins'), 0);
  assert.ok(sys.standsAt(i));
  assert.equal(CREW_HOLD, 50);
});

test('system: inert on another map; the crew hook is set and cleared', () => {
  const other = fakeGame({ city: regionCity('miami-downtown') });
  const off = createTurfSystem(other.game);
  steps(off, 100);
  assert.equal(off.on, false);
  assert.equal(off.props.length, 0);
  assert.equal(off.placeOk(0, 0), true);
  assert.equal(off.add('oceandrive', 'flow', 10000), 0);
  assert.equal(other.game.crew.placeOk, null);
  const { game } = fakeGame();
  const sys = createTurfSystem(game);
  assert.equal(game.crew.placeOk, sys.placeOk);
  sys.dispose();
  assert.equal(game.crew.placeOk, null);
});

test('system: a step does not allocate (heap under 1.5 MB over 300,000 steps)', () => {
  const { game, car } = fakeGame();
  const sys = createTurfSystem(game);
  const f = sys.props[0];
  put(game, f.x + 60, f.z);
  car.speed = 10;
  for (let i = 0; i < 60000; i++) sys.fixedUpdate(DT);
  if (global.gc) global.gc();
  const before = process.memoryUsage().heapUsed;
  for (let i = 0; i < 300000; i++) sys.fixedUpdate(DT);
  const grew = process.memoryUsage().heapUsed - before;
  assert.ok(grew < 1.5e6, 'heap grew ' + grew);
});
