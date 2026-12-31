// The fixes of the first playtest (docs/PLAYTEST.md): what a new player is
// told, where the arrow points, what a medal asks and when a hint may
// speak. A fake game on the real South Beach map, no document, no scene.
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { planFronts } from '../src/world/sbfronts.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';
import { createRng } from '../src/core/rng.js';
import { createHeat } from '../src/core/heat.js';
import { ODA, a1Stages, A1_PAR, A2_PAR, BAY_R, BOARD_R, ESCAPE_FAR_M, ESCAPE_MET_M, ESCAPE_GIVE_S, sliceLines, lapPlace } from '../src/world/sbslice.js';
import { createStorySystem } from '../src/systems/story.js';
import { createStorySlice } from '../src/systems/storyslice.js';
import { storyTalking } from '../src/systems/tutorial.js';
import { createObjective } from '../src/systems/objective.js';
import { createTopStack } from '../src/ui/hud.js';
import { copBlips, COP_RED, COP_BLUE, COP_BLIPS_MAX } from '../src/systems/mapui.js';
import { generateCity } from '../src/world/citygen.js';
import { createCollisionWorld } from '../src/world/collision.js';
import { createVehicle } from '../src/entities/vehicle.js';
import { createPolice, CONTACT_LINE, HAIL_LINE } from '../src/systems/police.js';

const DT = 1 / 60;
const city = regionCity('south-beach');
if (!city.fronts) city.fronts = planFronts(city);

function fakeGame() {
  const events = createEvents();
  const sp = city.spawn;
  const toasts = [], marks = [];
  const game = {
    city, events, time: 0, rng: createRng(5), progress: defaultProgress(),
    vehicles: [],
    hud: { toast: (t) => toasts.push(t), setEvent() {} },
    traffic: { clearNear() {} },
    map: { markers: [], addLayer: () => ({ remove() {} }) },
    police: { heat: createHeat(), cars: [], get stars() { return game.police.heat.level; } },
    flow: { passes: 0 },
    stunts: { spots: [] },
    addVehicle(v) { game.vehicles.push(v); return v; },
    removeVehicle(v) { v.removed = true; const i = game.vehicles.indexOf(v); if (i >= 0) game.vehicles.splice(i, 1); },
    enterVehicle(v) { v.driver = 'player'; game.player.vehicle = v; game.player.mode = v.kind; return true; },
    setPlayerMode(m) { game.player.mode = m; },
  };
  const car = { kind: 'car', spec: { id: 'sedan', health: 1000 }, x: sp.x, z: sp.z, heading: sp.heading, speed: 0, health: 1000, starter: true, driver: 'player' };
  game.vehicles.push(car);
  game.player = { mode: 'car', vehicle: car, walker: { x: sp.x, z: sp.z, heading: 0, speed: 0, life: 'ok', arms: { weapon: 'wrench' } }, x: sp.x, z: sp.z, heading: sp.heading, wanted: 0 };
  const story = createStorySystem(game, null);
  // The goal ring needs a scene; here the calls are kept instead.
  story.mark = (x, z, r) => marks.push({ x, z, r });
  const slice = createStorySlice(game);
  return { game, story, slice, toasts, marks };
}
function step(f, n = 1) {
  for (let i = 0; i < n; i++) {
    f.game.time += DT;
    f.story.fixedUpdate(DT);
    f.slice.fixedUpdate(DT);
  }
}
function place(g, x, z, speed = 0) {
  const p = g.player, v = p.vehicle;
  if (v) { v.x = x; v.z = z; v.speed = speed; }
  if (p.walker) { p.walker.x = x; p.walker.z = z; p.walker.speed = v ? 0 : speed; }
  p.x = x; p.z = z;
}
function exitCar(g) {
  const p = g.player, v = p.vehicle;
  if (v) { v.driver = null; p.vehicle = null; p.mode = 'foot'; }
}
function startAt(f, id) {
  const st = f.story.placeOf(id);
  place(f.game, st.x, st.z, 0);
  step(f, 2);
  assert.equal(f.story.offered, id);
  step(f, Math.ceil(4.1 / DT));
  assert.equal(f.story.active, id);
}
// A1 driven up to the star stage (floor it, skim, the ramp with a landed jump when `jump`).
function toStar(f, jump) {
  const g = f.game;
  assert.ok(g.coldOpen.begin());
  const v = g.player.vehicle;
  place(g, v.x, v.z, 15); step(f, 40);
  g.flow.passes += 2; step(f, 2);
  v.air = { on: true, spot: f.slice.rampSpot }; step(f, 2);
  v.air.on = false;
  if (jump) g.events.emit('stunt', { ok: true, points: 649 });
  step(f, 2);
  assert.equal(f.story.stage.key, 'lap1', 'the star comes with the getaway lap');
  // The lap: both gates driven through, the ramp a second time.
  const lap = lapPlace(g.city);
  place(g, lap.a.x, lap.a.z, 20); step(f, 2);
  assert.equal(f.story.stage.key, 'drift', 'the handbrake lesson at the next turn');
  place(g, lap.b.x, lap.b.z, 20); step(f, 4); // given at the Collins gate, then the gate itself
  assert.equal(f.story.stage.key, 'lap3');
  place(g, lap.c.x, lap.c.z, 20); step(f, 2);
  assert.equal(f.story.stage.key, 'again');
  v.air = { on: true, spot: f.slice.rampSpot }; step(f, 2);
  v.air.on = false; step(f, 2);
  assert.equal(f.story.stage.key, 'star');
}
function finishA1From(f) {
  const g = f.game, home = f.slice.home;
  g.police.heat.level = 1; step(f, 2);
  place(g, home.bay.x, home.bay.z, 0); step(f, 6);
  assert.equal(f.story.stage.key, 'map');
  step(f, Math.ceil(8.1 / DT));
  exitCar(g);
  place(g, home.door.x, home.door.z, 0); step(f, 3);
  assert.equal(f.story.active, null);
}

test('cold open: Oda says hello before the first order, and nothing in the slice says the map is one tap away', () => {
  const f = fakeGame();
  assert.ok(f.game.coldOpen.begin());
  const hello = f.toasts.indexOf(ODA.hello), floor = f.toasts.indexOf(ODA.floor);
  assert.ok(hello >= 0 && floor > hello, 'hello first: ' + f.toasts.join(' | '));
  const map = a1Stages({ x: 0, z: 0 }, { x: 0, z: 0 }).find((s) => s.key === 'map');
  assert.match(map.text, /twice/);
  assert.match(ODA.map, /twice/);
  for (const l of sliceLines()) assert.ok(!/Open the map, top left|Shake the star/.test(l), l);
});

test('A1 star: the arrow and the ring are on the hotel bay, where the star is taken', () => {
  const f = fakeGame();
  const g = f.game, home = f.slice.home;
  toStar(f, false);
  const o = f.story.objective;
  assert.ok(o, 'the star stage has a goal');
  assert.ok(Math.hypot(o.x - home.bay.x, o.z - home.bay.z) < 0.01, 'it is the bay');
  assert.match(o.label, /Hide at the hotel/);
  const m = f.marks[f.marks.length - 1];
  assert.ok(m && m.r === BAY_R && Math.hypot(m.x - home.bay.x, m.z - home.bay.z) < 0.01, 'a ring on the bay');
  // Going there does what the line says.
  g.police.heat.level = 1; step(f, 2);
  place(g, home.bay.x, home.bay.z, 0); step(f, 3);
  assert.equal(g.police.heat.level, 0);
});

test('A1 medal: gold can be earned (under par with a landed jump), silver without the jump', () => {
  assert.ok(A1_PAR.style > 0 && A1_PAR.time >= 120, 'a style target exists, the time is no tighter than it was');
  assert.ok(A2_PAR.time >= 150);
  const f = fakeGame();
  toStar(f, true);
  finishA1From(f);
  assert.equal(f.game.progress.story.done.A1, 'gold');
  const s = fakeGame();
  toStar(s, false);
  finishA1From(s);
  assert.equal(s.game.progress.story.done.A1, 'silver');
});

test('A2 and A3: "take the car" points at the car and rings it', () => {
  const f = fakeGame();
  const g = f.game;
  g.progress.story.done.A1 = 'silver';
  g.progress.story.granted.push('safehouse-1');
  g.events.emit('storyDone', {});
  step(f, 2);
  exitCar(g);
  startAt(f, 'A2');
  const van = f.slice.van;
  let o = f.story.objective;
  assert.ok(o && Math.hypot(o.x - van.x, o.z - van.z) < 0.01, 'the arrow is on the van');
  let m = f.marks[f.marks.length - 1];
  assert.ok(m && m.r === BOARD_R && Math.hypot(m.x - van.x, m.z - van.z) < 0.01, 'a ring round the van');
  g.enterVehicle(van); step(f, 2);
  assert.equal(f.story.run.stage, 1);
  o = f.story.objective;
  assert.ok(o && Math.hypot(o.x - f.story.stage.x, o.z - f.story.stage.z) < 0.01, 'then on the first door');

  const h = fakeGame();
  h.game.progress.story.done.A1 = 'silver';
  h.game.progress.story.done.A2 = 'silver';
  h.game.events.emit('storyDone', {});
  step(h, 2);
  exitCar(h.game);
  startAt(h, 'A3');
  const car = h.slice.sports;
  o = h.story.objective;
  assert.ok(o && Math.hypot(o.x - car.x, o.z - car.z) < 0.01, 'the arrow is on the sports car');
  m = h.marks[h.marks.length - 1];
  assert.ok(m && m.r === BOARD_R && Math.hypot(m.x - car.x, m.z - car.z) < 0.01);
});

test('hints wait for the story: no hint over a briefing, a result card or a contact\'s line', () => {
  const stack = createTopStack();
  const story = { active: null, offered: null, resultOn: false };
  const game = { story, hud: { stack } };
  assert.equal(storyTalking(game), false);
  assert.equal(storyTalking({}), false);
  story.offered = 'A2';
  assert.equal(storyTalking(game), true, 'the briefing card');
  story.offered = null; story.resultOn = true;
  assert.equal(storyTalking(game), true, 'the result card');
  story.resultOn = false; story.active = 'A2';
  assert.equal(storyTalking(game), false, 'a mission with nothing said');
  stack.add('info', ODA.van, 3);
  assert.equal(storyTalking(game), true, 'Oda is talking');
  for (let i = 0; i < 60 * 3 + 2; i++) stack.tick(DT);
  assert.equal(storyTalking(game), false, 'the line is over: the hint may come');
  // Outside a mission a plain toast does not hold a hint back.
  story.active = null;
  stack.add('info', 'Saved', 3);
  assert.equal(storyTalking(game), false);
});

test('what next: with no mission running the arrow points at the gold pin, quietly, and anything else wins', () => {
  const f = fakeGame();
  const g = f.game;
  // Under ?autostart the cold open has no ring to walk into: no arrow at a start that offers nothing.
  g.autostart = true;
  assert.equal(f.story.nextPin, null);
  g.autostart = false;
  const pin = f.story.nextPin;
  assert.ok(pin && pin.id === 'A1' && pin === f.story.pin);
  const toasts = [];
  let shown = null;
  const game = {
    player: { x: pin.x + 300, z: pin.z + 400 }, camHeading: 0, paused: false, waypoint: null, story: f.story,
    hud: { toast: (t) => toasts.push(t), setObjective: (on, a, d) => { shown = on ? d : null; } },
  };
  const o = createObjective(game);
  o.render(0, DT);
  assert.equal(o.visible, true);
  assert.ok(Math.abs(o.distance - 500) < 1e-6, 'straight to the pin: ' + o.distance);
  assert.equal(o.routing, false, 'the arrow only, no GPS line');
  assert.ok(shown, 'the distance shows');
  assert.deepEqual(toasts, [], 'no toast: the story says its own Next line');
  game.waypoint = { x: 0, z: 0 };
  o.render(0, DT);
  assert.equal(o.goalLabel(), 'Waypoint', 'a destination set on the map wins');
  game.waypoint = null;
  // A running mission: its own goal (or none), never the pin.
  assert.ok(g.coldOpen.begin());
  assert.equal(f.story.nextPin, null);
  o.render(0, DT);
  assert.equal(o.visible, false);
});

test('chase on the minimap: chasing police cars are flashing red and blue blips, steady under Reduce motion', () => {
  const blips = [];
  for (let i = 0; i < 12; i++) blips.push({ x: 0, z: 0, type: 'dot', color: '#fff', h: 0, label: 'old', r: 3, text: 'x', dim: true });
  const cars = [
    { x: 10, z: 20, role: 'chase' }, { x: 30, z: 40, role: 'patrol' }, { x: 50, z: 60, role: 'block' },
    { x: 70, z: 80, role: 'chase', wrecked: true }, { x: 90, z: 100, role: 'out' }, { x: 1, z: 2, role: 'leave' }, null,
  ];
  const n = copBlips(cars, blips, 0, 0, false);
  assert.equal(n, 3, 'the units on the chase only (not the patrol, the wreck or the one leaving)');
  assert.deepEqual(blips.slice(0, 3).map((b) => [b.x, b.z, b.type]), [[10, 20, 'police'], [50, 60, 'police'], [90, 100, 'police']]);
  assert.ok(blips.slice(0, 3).every((b) => b.label === '' && b.dim === false && b.r === 0), 'a reused blip is cleaned');
  const c0 = blips.slice(0, 3).map((b) => b.color);
  assert.ok(c0.includes(COP_RED) && c0.includes(COP_BLUE), 'red and blue side by side');
  copBlips(cars, blips, 0, 0.34, false);
  const c1 = blips.slice(0, 3).map((b) => b.color);
  assert.ok(c1.every((c, i) => c !== c0[i]), 'a third of a second later each has changed color');
  copBlips(cars, blips, 0, 0.34, true);
  assert.ok(blips.slice(0, 3).every((b) => b.color === COP_RED), 'Reduce motion: steady red');
  const many = [];
  for (let i = 0; i < 20; i++) many.push({ x: i, z: i, role: 'chase' });
  assert.equal(copBlips(many, blips, 2, 0, false), 2 + COP_BLIPS_MAX, 'capped, after the blips already there');
  assert.equal(copBlips(null, blips, 4, 0, false), 4);
});

test('chase call-out: the first police car to get eyes on a wanted player says so, once', () => {
  const isle = generateCity();
  const collision = createCollisionWorld();
  for (const b of isle.buildings) collision.addBox(b.x0, b.z0, b.x1, b.z1, b.h, b.kind);
  const vehicles = [], toasts = [], calls = [];
  const game = {
    city: isle, collision, rng: createRng(3), events: createEvents(), vehicles, time: 0,
    progress: { money: 100, settings: { police: true } },
    hud: { toast: (t, s, k) => toasts.push([t, k || '']) },
    addVehicle(v) { vehicles.push(v); return v; },
    removeVehicle(v) { const i = vehicles.indexOf(v); if (i >= 0) vehicles.splice(i, 1); v.removed = true; },
  };
  const car = createVehicle('sedan', isle.spawn.x, isle.spawn.z, 0);
  car.driver = 'player';
  vehicles.push(car);
  game.player = { x: car.x, z: car.z, y: 0, heading: 0, mode: 'car', vehicle: car, walker: null, wanted: 0 };
  game.events.on('policeContact', (lv) => calls.push(lv));
  const sys = createPolice(game);
  const run = (n) => { for (let k = 0; k < n; k++) { game.time += DT; sys.fixedUpdate(DT); } };
  run(60);
  assert.equal(toasts.length, 0, 'nothing is said to a player nobody wants');
  // A ram nobody in a patrol car saw: a star, then the units come.
  const other = createVehicle('sedan', car.x + 4, car.z, 0);
  other.traffic = true; other.px = other.x; other.pz = other.z;
  car.px = car.x - 0.25; car.pz = car.z;
  game.events.emit('vehicleCrash', car, other, 12);
  run(240);
  const cop = vehicles.find((v) => v.police);
  assert.ok(cop, 'a unit was sent');
  assert.ok(!toasts.some((t) => t[0] === CONTACT_LINE || t[0] === HAIL_LINE), 'it is still out of sight: nothing yet');
  // It comes round the corner (this small game moves no cars by itself).
  cop.x = cop.px = car.x + 15; cop.z = cop.pz = car.z;
  run(120);
  const said = toasts.map((t) => t[0]);
  const star = said.indexOf('The police want a word!'), eyes = said.indexOf(HAIL_LINE); // at one star the call-out is the pull-over call (core/heat.js "The stop")
  assert.ok(star >= 0, said.join(' | '));
  assert.ok(eyes > star, 'the call-out follows the star: ' + said.join(' | '));
  assert.equal(said.filter((t) => t === CONTACT_LINE || t === HAIL_LINE).length, 1, 'once a chase');
  assert.equal(toasts[eyes][1], 'police', 'on the police row');
  assert.deepEqual(calls, [1]);
  assert.ok(CONTACT_LINE.length <= 30 && /^The police/.test(CONTACT_LINE), 'short, and read as a police line by older callers');
  assert.ok(HAIL_LINE.length <= 30, 'short');
});

test('A3: with a police car on the way the two stars are not shaken until it has found you, or 30 s have gone', () => {
  const setup = () => {
    const f = fakeGame();
    const g = f.game;
    g.progress.story.done.A1 = 'silver';
    g.progress.story.done.A2 = 'silver';
    g.events.emit('storyDone', {});
    step(f, 2);
    exitCar(g);
    startAt(f, 'A3');
    const club = f.story.placeOf('A3');
    g.enterVehicle(f.slice.sports); step(f, 4);
    assert.equal(f.story.run.stage, 1);
    g.police.heat.level = 2; step(f, 30);
    return { f, g, club };
  };
  // A unit is on its way: far from the club is not enough yet.
  let { f, g, club } = setup();
  const cop = { x: club.x - 900, z: club.z, role: 'chase' };
  g.police.cars.push(cop);
  place(g, club.x + ESCAPE_FAR_M + 50, club.z, 30); step(f, 300);
  assert.equal(f.story.run.stage, 1, 'no chase yet, no escape');
  // It finds the player ...
  cop.x = g.player.x - (ESCAPE_MET_M - 10); step(f, 2);
  assert.equal(f.story.run.stage, 1, 'a police car this near: still wanted');
  // ... and is left behind.
  cop.x = g.player.x - 400; step(f, 70);
  assert.equal(f.story.run.stage, 2, 'lost it');
  // A unit that never arrives is given up on after ESCAPE_GIVE_S.
  ({ f, g, club } = setup());
  g.police.cars.push({ x: club.x - 5000, z: club.z, role: 'chase' });
  place(g, club.x + ESCAPE_FAR_M + 50, club.z, 30);
  step(f, Math.ceil((ESCAPE_GIVE_S - 2) / DT));
  assert.equal(f.story.run.stage, 1);
  step(f, Math.ceil(4 / DT));
  assert.equal(f.story.run.stage, 2);
});
