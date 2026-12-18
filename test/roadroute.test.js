// On-road GPS guidance (src/core/roadroute.js, src/systems/roadroute.js):
// the dots and arrows lie on the route line ahead of the car, stay anchored
// to the road as the car drives, turn with the route, follow a re-route,
// cost nothing between layouts and switch off with the setting.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { regionCity } from './regionfixture.js';
import { createRoute, createRouter, createTracker } from '../src/core/route.js';
import {
  createRoadRouteLayout, layoutRoadRoute, STEP, AHEAD, START, CHEVRON_EVERY, LIFT, MAX_MARKS, KIND_ARROW, KIND_DOT,
  TURN_BACK, TURN_CLEAR_BACK, TURN_CLEAR_AHEAD, TURN_SHAPES, turnShape,
} from '../src/core/roadroute.js';
import { turnArrowTris } from '../src/render/routearrows.js';
import { createRoadRoute, roadArrowsOn } from '../src/systems/roadroute.js';
import { defaultProgress, sanitizeProgress } from '../src/core/save.js';

// An L: 200 m east along z = 0, then 200 m south (a right turn: +z).
function lRoute() {
  const r = createRoute(64, 4);
  const pts = [[0, 0], [100, 0], [200, 0], [200, 100], [200, 200]];
  r.n = pts.length;
  for (let i = 0; i < r.n; i++) {
    r.x[i] = pts[i][0]; r.z[i] = pts[i][1];
    r.cum[i] = i === 0 ? 0 : r.cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  }
  r.length = r.cum[r.n - 1];
  r.ok = true; r.rev = 1;
  // its turn list (core/route.js): the right turn at the corner, then the arrival
  Object.assign(r.turns[0], { kind: 'right', angle: Math.PI / 2, at: 200 });
  Object.assign(r.turns[1], { kind: 'arrive', angle: 0, at: 400 });
  r.turnCount = 2;
  return r;
}
const angDiff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

test('marks lie on the line every STEP m from START to AHEAD ahead, arrows every CHEVRON_EVERY', () => {
  const r = lRoute(), L = createRoadRouteLayout();
  assert.equal(layoutRoadRoute(r, 10, 0, L, null), true);
  assert.ok(L.count > 0 && L.count <= MAX_MARKS);
  assert.equal(L.count, Math.floor((10 + AHEAD) / STEP) - Math.ceil((10 + START) / STEP) + 1);
  for (let i = 0; i < L.count; i++) {
    const onFirst = Math.abs(L.z[i]) < 1e-4 && L.x[i] >= 0 && L.x[i] <= 200;
    const onSecond = Math.abs(L.x[i] - 200) < 1e-4 && L.z[i] >= 0;
    assert.ok(onFirst || onSecond, 'mark ' + i + ' off the line');
    assert.ok(Math.abs(L.y[i] - LIFT) < 1e-6, 'flat ground: just the lift');
    const s = L.x[i] + L.z[i]; // along the L
    assert.ok(s >= 10 + START - 1e-3 && s <= 10 + AHEAD + 1e-3);
    assert.ok(Math.abs(s / STEP - Math.round(s / STEP)) < 1e-3, 'anchored to the route, every STEP m');
    assert.equal(L.kind[i], Math.round(s / STEP) % CHEVRON_EVERY === 0 ? KIND_ARROW : KIND_DOT);
    if (i > 0) assert.ok(Math.abs(Math.hypot(L.x[i] - L.x[i - 1], L.z[i] - L.z[i - 1]) - STEP) < 0.01 || s > 198, 'even spacing');
  }
  assert.ok(L.kind.slice(0, L.count).includes(KIND_ARROW));
});

test('a turn arrow lies in the lane TURN_BACK m before the corner, facing the way in, with the dots clear of it', () => {
  const r = lRoute(), L = createRoadRouteLayout();
  layoutRoadRoute(r, 120, 0, L, null, 0);
  assert.equal(L.turnCount, 1, 'the right turn (the arrival gets none)');
  assert.ok(Math.abs(L.tx[0] - (200 - TURN_BACK)) < 1e-3 && Math.abs(L.tz[0]) < 1e-3);
  assert.ok(angDiff(L.tyaw[0], 0) < 1e-3, 'heading east, the way the car comes in');
  assert.equal(TURN_SHAPES[L.tshape[0]], 'right');
  assert.equal(L.tscale[0], 1);
  const s0 = 200 - TURN_BACK;
  for (let i = 0; i < L.count; i++) {
    const s = L.x[i] + L.z[i];
    assert.ok(s < s0 - TURN_CLEAR_BACK - 1e-3 || s > s0 + TURN_CLEAR_AHEAD + 1e-3, 'a dot at ' + s + ' under the turn arrow');
  }
  // shown from far off (grown in), kept until the car is over it, gone once passed
  layoutRoadRoute(r, s0 - AHEAD + 5, 0, L, null, 0);
  assert.equal(L.turnCount, 1);
  assert.ok(L.tscale[0] < 0.3);
  layoutRoadRoute(r, s0 - 3, 0, L, null, 0);
  assert.equal(L.turnCount, 1, 'still there 3 m ahead (under the hood is fine)');
  layoutRoadRoute(r, s0 + 2, 0, L, null, 1);
  assert.equal(L.turnCount, 0);
});

test('turn shapes: each kind has one, left mirrors right, every triangle faces up', () => {
  assert.equal(TURN_SHAPES[turnShape('left', -1.5)], 'left');
  assert.equal(TURN_SHAPES[turnShape('sharp-right', 2.3)], 'sharp-right');
  assert.equal(TURN_SHAPES[turnShape('uturn', -3.1)], 'uturn-left');
  assert.equal(TURN_SHAPES[turnShape('exit', 0.3)], 'slight-right');
  assert.equal(TURN_SHAPES[turnShape('merge', -0.3)], 'slight-left');
  assert.equal(turnShape('arrive', 0), -1);
  assert.equal(turnShape('depart', 0), -1);
  for (const name of TURN_SHAPES) {
    const t = turnArrowTris(name);
    assert.ok(t.length >= 27 && t.length % 9 === 0, name);
    let minZ = Infinity, maxZ = -Infinity;
    for (let k = 0; k < t.length; k += 9) {
      const ny = (t[k + 5] - t[k + 2]) * (t[k + 6] - t[k]) - (t[k + 3] - t[k]) * (t[k + 8] - t[k + 2]);
      assert.ok(ny > 0, name + ' triangle ' + k / 9 + ' faces down');
      for (const j of [2, 5, 8]) { minZ = Math.min(minZ, t[k + j]); maxZ = Math.max(maxZ, t[k + j]); }
    }
    const right = name.endsWith('right');
    // the arm reaches out the turn's way (+z right), the stem stays narrow the other way
    if (right) assert.ok(maxZ > 1.5 && minZ > -0.6, name + ' ' + minZ + ' ' + maxZ);
    else assert.ok(minZ < -1.5 && maxZ < 0.6, name + ' ' + minZ + ' ' + maxZ);
    if (!name.startsWith('uturn')) assert.ok(Math.max(Math.abs(minZ), Math.abs(maxZ)) < 2.4, name + ' stays near its lane');
  }
});

test('arrows point along the route and turn with it (heading 0 is +x, the right turn is +z)', () => {
  const r = lRoute(), L = createRoadRouteLayout();
  layoutRoadRoute(r, 150, 0, L, null);
  let sawEast = false, sawSouth = false;
  for (let i = 0; i < L.count; i++) {
    if (L.z[i] === 0 && L.x[i] < 198) { assert.ok(angDiff(L.yaw[i], 0) < 1e-3); sawEast = true; }
    if (L.z[i] > 2) { assert.ok(angDiff(L.yaw[i], Math.PI / 2) < 1e-3); sawSouth = true; }
  }
  assert.ok(sawEast && sawSouth, 'the window spans the corner');
});

test('marks stay put on the road while the car drives and are laid out only every STEP m', () => {
  const r = lRoute(), L = createRoadRouteLayout();
  layoutRoadRoute(r, 19, 0, L, null);
  const firstX = L.x[1], laid = L.layouts;
  // half a meter on: same first mark, nothing laid out again
  assert.equal(layoutRoadRoute(r, 19.5, 0, L, null), false);
  assert.equal(L.layouts, laid);
  // a full step on: the old second mark is now first, at the same place
  assert.equal(layoutRoadRoute(r, 19 + STEP, 0, L, null), true);
  assert.equal(L.x[0], firstX);
});

test('the far marks grow in and the near ones shrink out; the route end stops the marks', () => {
  const r = lRoute(), L = createRoadRouteLayout();
  layoutRoadRoute(r, 0, 0, L, null);
  assert.ok(L.scale[L.count - 1] < 0.3, 'the farthest mark is small');
  const mid = L.count >> 1;
  assert.equal(L.scale[mid], 1);
  assert.ok(L.scale[0] < 1);
  layoutRoadRoute(r, 350, 3, L, null);
  for (let i = 0; i < L.count; i++) assert.ok(L.z[i] <= 199 + 1e-3, 'none past the end');
});

test('a re-route lays out again; no route clears it; the height comes from the ground', () => {
  const r = lRoute(), L = createRoadRouteLayout();
  layoutRoadRoute(r, 0, 0, L, (x) => (x > 50 ? 6 : 0)); // a bridge deck east of 50 m
  for (let i = 0; i < L.count; i++) assert.ok(Math.abs(L.y[i] - ((L.x[i] > 50 ? 6 : 0) + LIFT)) < 1e-5);
  r.rev++;
  assert.equal(layoutRoadRoute(r, 0, 0, L, null), true, 'same place, new route');
  r.ok = false;
  assert.equal(layoutRoadRoute(r, 0, 0, L, null), true);
  assert.equal(L.count, 0);
  assert.equal(layoutRoadRoute(r, 0, 0, L, null), false, 'already empty');
});

// Measured in a worker of its own: in this file the layout is also called with other routes and
// ground functions, and a "wrong map" deopt there could leave it unoptimized during the measure
// (boxed numbers), which the game, with one route and one ground, never sees.
const HEAP_WORKER = `
const { parentPort, workerData } = require('node:worker_threads');
const v8 = require('node:v8');
(async () => {
  const { createRoadRouteLayout, layoutRoadRoute } = await import(workerData.core);
  const { createRoute } = await import(workerData.route);
  const r = createRoute(64, 4);
  const pts = [[0, 0], [100, 0], [200, 0], [200, 100], [200, 200]];
  r.n = pts.length;
  for (let i = 0; i < r.n; i++) { r.x[i] = pts[i][0]; r.z[i] = pts[i][1]; r.cum[i] = i ? r.cum[i - 1] + 100 : 0; }
  r.ok = true; r.rev = 1;
  Object.assign(r.turns[0], { kind: 'right', angle: Math.PI / 2, at: 200 });
  Object.assign(r.turns[1], { kind: 'arrive', angle: 0, at: 400 });
  r.turnCount = 2;
  const L = createRoadRouteLayout();
  const ground = (x) => (x > 50 ? 0.15 : 0);
  const A = new Float64Array(200);
  for (let k = 0; k < 200; k++) A[k] = k * 1.7;
  const grew = (f) => {
    for (let k = 0; k < 30000; k++) f(A[k % 200]);
    global.gc();
    const before = v8.getHeapStatistics().used_heap_size;
    for (let k = 0; k < 100000; k++) f(A[k % 200]);
    return v8.getHeapStatistics().used_heap_size - before;
  };
  // The two loops differ by GC timing alone by up to a few hundred KB: the best of three trials.
  let base = 0, lay = 0, best = Infinity;
  for (let t = 0; t < 3 && best >= 1e6; t++) {
    base = grew((a) => a);
    lay = grew((a) => layoutRoadRoute(r, a, 0, L, ground, 0));
    best = Math.min(best, lay - base);
  }
  parentPort.postMessage({ base, lay, best });
})();
`;

test('laying out allocates nothing (phone garbage budget)', { skip: typeof global.gc !== 'function' && 'run node with --expose-gc for the heap check' }, async () => {
  const { Worker } = await import('node:worker_threads');
  const core = new URL('../src/core/roadroute.js', import.meta.url).href;
  const route = new URL('../src/core/route.js', import.meta.url).href;
  const res = await new Promise((resolve, reject) => {
    const w = new Worker(HEAP_WORKER, { eval: true, workerData: { core, route } });
    w.once('message', resolve);
    w.once('error', reject);
  });
  // 100,000 layouts of about 40 marks: one object kept per mark would be 64 MB, one per layout 1.6 MB:
  // under 1 MB (10 bytes a layout) is none, with room for GC timing on a loaded runner.
  assert.ok(res.best < 1e6, 'heap grew ' + res.lay + ' over 100,000 layouts, a no-op loop ' + res.base);
});

test('the setting: on unless switched off, kept through a save only as a real boolean', () => {
  assert.equal(roadArrowsOn(undefined), true);
  assert.equal(roadArrowsOn({}), true);
  assert.equal(roadArrowsOn({ roadArrows: false }), false);
  const p = defaultProgress();
  p.settings.roadArrows = false;
  assert.equal(sanitizeProgress(JSON.parse(JSON.stringify(p))).settings.roadArrows, false);
  p.settings.roadArrows = 'off';
  assert.equal(sanitizeProgress(JSON.parse(JSON.stringify(p))).settings.roadArrows, undefined);
});

test('on a real South Beach route: shown only in a car with a route and the setting on, drawn as instances', () => {
  const city = regionCity('miami-beach');
  const tracker = createTracker(createRouter(city));
  const e = city.edges.find((x) => x.length > 150 && !x.bridge && !x.oneway);
  const a = city.nodes[e.a];
  const h = Math.atan2(e.uz, e.ux);
  const scene = new THREE.Scene();
  const player = { x: a.x + e.ux * 10, z: a.z + e.uz * 10, mode: 'car', vehicle: { heading: h, speed: 10 } };
  const game = {
    city, scene, player, progress: { settings: {} },
    objective: { tracker, get routing() { return tracker.active && tracker.route.ok && !tracker.arrived; } },
  };
  const sys = createRoadRoute(game);
  // a goal 600 m off; the tracker searches and settles on the line
  tracker.setGoal(a.x + 400, a.z + 450);
  tracker.update(player.x, player.z, h, 10, 1 / 60);
  assert.ok(tracker.route.ok, 'route found');
  for (let i = 0; i < 3; i++) sys.render();
  assert.equal(sys.shown, true);
  assert.ok(sys.view.dots.count > 10 && sys.view.arrows.count > 2, sys.view.dots.count + ' dots, ' + sys.view.arrows.count + ' arrows');
  assert.equal(sys.view.dots.visible, true);
  // every mark within a lane's width of the route line, at road height
  const R = tracker.route, Lr = sys.layout;
  for (let i = 0; i < Lr.count; i++) {
    let best = Infinity;
    for (let j = 0; j + 1 < R.n; j++) {
      const dx = R.x[j + 1] - R.x[j], dz = R.z[j + 1] - R.z[j];
      const l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((Lr.x[i] - R.x[j]) * dx + (Lr.z[i] - R.z[j]) * dz) / l2));
      best = Math.min(best, Math.hypot(R.x[j] + dx * t - Lr.x[i], R.z[j] + dz * t - Lr.z[i]));
    }
    assert.ok(best < 0.05, 'mark ' + i + ' is ' + best + ' m off the route');
    assert.ok(Lr.y[i] > -0.5 && Lr.y[i] < 20);
  }
  // driving along the route: a turn arrow shows ahead of each turn, at the route's turn kinds
  let sawTurn = 0;
  for (let along = 0; along < R.cum[R.n - 1] - 30; along += 2) {
    tracker.along = along;
    while (tracker.turn < R.turnCount - 1 && R.turns[tracker.turn].at < along - 5) tracker.turn++;
    sys.render();
    if (sys.view.stats.turns > 0) sawTurn++;
    assert.equal(sys.view.turns.visible, sys.view.stats.turns > 0);
  }
  const turnsOnRoute = R.turns.slice(0, R.turnCount).filter((t) => turnShape(t.kind, t.angle) >= 0).length;
  assert.ok(turnsOnRoute === 0 || sawTurn > 0, turnsOnRoute + ' turns, arrows in ' + sawTurn + ' layouts');
  // on foot: hidden
  player.mode = 'foot';
  sys.render();
  assert.equal(sys.shown, false);
  assert.equal(sys.view.dots.visible, false);
  // back in the car with the setting off: hidden
  player.mode = 'car';
  game.progress.settings.roadArrows = false;
  sys.render();
  assert.equal(sys.shown, false);
  game.progress.settings.roadArrows = true;
  sys.render();
  assert.equal(sys.shown, true);
  // goal cleared: hidden
  tracker.clear();
  sys.render();
  assert.equal(sys.shown, false);
  sys.view.dispose();
});

test('without a scene (node, no WebGL) the system lays out and draws nothing', () => {
  const r = lRoute();
  const tracker = { route: r, along: 0, seg: 0 };
  const game = { player: { mode: 'car', vehicle: {} }, objective: { routing: true, tracker } };
  const sys = createRoadRoute(game);
  assert.equal(sys.view, null);
  sys.render();
  assert.equal(sys.shown, true);
  assert.ok(sys.layout.count > 0);
});
