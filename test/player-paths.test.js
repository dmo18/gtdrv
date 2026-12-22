// Ways a player leaves the straight path (gameplay QA, 2026-12-22): a police
// stop before a mission, a mission car wrecked before anyone gets in, a job or
// a daily started in the middle of a mission, a second Night Shift, stars paid
// off in a heat gate, and what happens to a Coral Motors car once it is driven,
// stored, repainted or given another finish. Real systems, a fake game.
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { planFronts } from '../src/world/sbfronts.js';
import { attachExplore } from '../src/world/adventures.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';
import { createRng } from '../src/core/rng.js';
import { createHeat, resetHeat } from '../src/core/heat.js';
import { codeFinish, paintCode } from '../src/core/custom.js';
import { CAR_PAINTS, CAR_FINISHES } from '../src/core/shopstock.js';
import { sanitizeGarage } from '../src/core/garage.js';
import { shiftPay } from '../src/core/sidejobs.js';
import { createVehicle, VEHICLE_SPECS } from '../src/entities/vehicle.js';
import { createWalker } from '../src/entities/onfoot.js';
import { createCollisionWorld } from '../src/world/collision.js';
import { MISSION_IDS } from '../src/world/sbstory.js';
import { createStorySystem } from '../src/systems/story.js';
import { createStorySlice } from '../src/systems/storyslice.js';
import { createStoryPinks } from '../src/systems/storypinks.js';
import { createStoryChainC } from '../src/systems/storychainc.js';
import { createStoryChainD } from '../src/systems/storychaind.js';
import { createStoryChainE } from '../src/systems/storychaine.js';
import { createStoryChainF } from '../src/systems/storychainf.js';
import { createStoryFinale } from '../src/systems/storyfinale.js';
import { createJobs } from '../src/systems/jobs.js';
import { createSideJobs } from '../src/systems/sidejobs.js';
import { createDaily } from '../src/systems/daily.js';
import { createStreetEvents } from '../src/systems/events.js';
import { createWallet } from '../src/systems/wallet.js';
import { createSession } from '../src/systems/session.js';
import { createCustom } from '../src/systems/custom.js';
import { createInteriors } from '../src/systems/interiors.js';
import { createTuning } from '../src/systems/tuning.js';
import { createAdventures } from '../src/systems/adventures.js';
import { createGarages } from '../src/systems/garages.js';

const DT = 1 / 60;
const city = regionCity('south-beach');
if (!city.fronts) city.fronts = planFronts(city);
if (!city.garages) attachExplore(city);

// ---- the whole story, every earlier mission done ----
function storyGame() {
  const events = createEvents(), sp = city.spawn, log = [];
  const g = {
    city, events, time: 0, rng: createRng(5), progress: defaultProgress(), vehicles: [], actors: [],
    hud: { toast() {}, setEvent() {}, eventPop() {} }, traffic: { clearNear() {} },
    map: { markers: [], addLayer: () => ({ remove() {} }), addMarker(m) { g.map.markers.push(m); }, removeMarker(m) { g.map.markers = g.map.markers.filter((x) => x !== m); }, setWaypoint() {}, clearWaypoint() {} },
    police: { heat: createHeat(), cars: [], get stars() { return g.police.heat.level; } },
    flow: { passes: 0, smashes: 0, rams: 0, wrecks: 0, setEvent() {}, bank() {}, feed() {} }, stunts: { spots: [] },
    addVehicle(v) { g.vehicles.push(v); return v; },
    removeVehicle(v) { v.removed = true; g.vehicles = g.vehicles.filter((x) => x !== v); },
    enterVehicle(v) { if (v.wrecked) return false; v.driver = 'player'; g.player.vehicle = v; g.player.mode = v.kind; return true; },
    setPlayerMode(m) { g.player.mode = m; },
  };
  const car = createVehicle('sedan', sp.x, sp.z, sp.heading);
  car.driver = 'player';
  g.vehicles.push(car);
  g.player = { mode: 'car', vehicle: car, walker: { x: sp.x, z: sp.z, heading: 0, speed: 0, life: 'ok', arms: { weapon: 'wrench' } }, x: sp.x, z: sp.z, heading: sp.heading, wanted: 0 };
  for (const id of MISSION_IDS) g.progress.story.done[id] = 'bronze';
  const story = createStorySystem(g, null);
  const sys = [story];
  for (const make of [createStorySlice, createStoryPinks, createStoryChainC, createStoryChainD, createStoryChainE, createStoryChainF, createStoryFinale]) sys.push(make(g));
  for (const n of ['storyMiss', 'storyRetry']) events.on(n, (e) => log.push([n, e.reason || '']));
  const step = (n = 1) => { for (let i = 0; i < n; i++) { g.time += DT; for (const s of sys) if (s && s.fixedUpdate) s.fixedUpdate(DT); } };
  return { g, story, log, step };
}

test('a police stop before a mission is not a miss of that mission', () => {
  const t = storyGame();
  t.g.events.emit('busted', 'warning');
  t.step(60);
  assert.equal(t.story.start('B1'), true);
  t.step(5);
  assert.deepEqual(t.log, []);
  assert.equal(t.story.run.totalMisses, 0);
  t.g.events.emit('busted', 'arrest'); // one during it still is
  t.step(1);
  assert.deepEqual(t.log, [['storyMiss', 'Busted']]);
});

test('a mission craft wrecked or taken away before the player boards it: one miss, then a new one to board', () => {
  let tried = 0;
  for (const id of MISSION_IDS) {
    for (const how of ['wrecked', 'removed']) {
      const t = storyGame();
      if (!t.story.start(id)) continue;
      t.step(3);
      const s = t.story.stage, ride = t.story.content.ride ? t.story.content.ride(s) : null;
      if (!ride) { assert.ok(s.host !== 'board' || ['B2', 'B3', 'B4'].includes(id), id + ': a boarding stage with its own craft names it'); continue; }
      tried++;
      if (how === 'wrecked') { ride.health = 0; ride.wrecked = true; } else t.g.removeVehicle(ride);
      t.step(150);
      assert.deepEqual(t.log, [['storyMiss', 'Your ride is gone'], ['storyRetry', '']], id + ' ' + how);
      const next = t.story.content.ride(t.story.stage);
      assert.ok(next && next !== ride && !next.wrecked && !next.removed && t.g.vehicles.includes(next), id + ' ' + how + ': a new craft');
      assert.ok(!t.g.vehicles.includes(ride), id + ' ' + how + ': the wreck is gone');
      assert.ok(!t.story.stage.failText, id + ': the line is for that miss only');
      t.g.enterVehicle(next);
      t.step(2);
      assert.equal(t.story.run.stage, 1, id + ' ' + how + ': boarding the new one goes on');
    }
  }
  assert.ok(tried >= 24, 'tried ' + tried);
});

test('Hard: one knock-out on foot is one miss', () => {
  const t = storyGame(), g = t.g, w = g.player.walker;
  g.progress.settings.mortal = true;
  g.player.vehicle.driver = null; g.player.vehicle = null; g.player.mode = 'foot';
  let revived = 0;
  g.combat = { reviveAt(x, z) { revived++; w.life = 'ok'; w.x = x; w.z = z; } };
  assert.equal(t.story.start('D1'), true);
  t.step(30);
  w.life = 'down';
  t.step(240);
  assert.equal(revived, 1);
  assert.equal(t.story.run.totalMisses, 1);
  assert.equal(t.story.run.canSkip, false);
});

test('during a mission a job and a daily say so and leave the player where they are', () => {
  const t = storyGame(), g = t.g;
  g.score = { add: (p) => p };
  g.wallet = createWallet(g, null);
  g.jobs = createJobs(g, null);
  g.streetEvents = createStreetEvents(g);
  g.daily = createDaily(g, { now: () => new Date(2026, 11, 22) });
  assert.equal(t.story.start('A2'), true);
  t.step(5);
  const r = g.jobs.start('delivery');
  assert.equal(r.ok, false);
  assert.match(r.msg, /mission/);
  assert.equal(!!g.jobs.active, false);
  const { x, z, vehicle } = g.player;
  for (const p of g.daily.picks) assert.match(g.daily.go(p.slot), /mission/);
  assert.equal(g.streetEvents.stage(g.streetEvents.list[0]), false);
  assert.deepEqual([g.player.x, g.player.z, g.player.vehicle], [x, z, vehicle]);
  t.story.quit();
  t.step(2);
  assert.equal(g.daily.go(g.daily.picks[0].slot), '', 'free again after it');
});

test('stars paid off are not an escape: the heat gate gives no medal', () => {
  for (const paid of [true, false]) {
    const { g } = storyGame();
    g.wallet = createWallet(g, null);
    const se = g.streetEvents = createStreetEvents(g);
    se.begin(se.list.find((e) => e.tpl === 'heat'));
    g.police.heat.level = 3;
    for (let i = 0; i < 120; i++) { g.time += DT; se.fixedUpdate(DT); }
    resetHeat(g.police.heat, 6);
    if (paid) g.events.emit('policePaid', 150);
    g.time += DT;
    se.fixedUpdate(DT);
    assert.equal(!!se.lastResult.medal, !paid, paid ? 'paid' : 'escaped');
  }
});

test('Night Shift: every shift pays from the first car up', () => {
  const { g } = storyGame();
  g.wallet = createWallet(g, null);
  g.crew = { spawnGroup: (o) => ({ car: o.car, members: [] }), order() {}, despawn() {}, status: () => ({ alive: 1, out: 0 }) };
  const patrol = createVehicle(Object.keys(VEHICLE_SPECS).find((k) => VEHICLE_SPECS[k].police), g.player.x, g.player.z, g.player.heading);
  g.addVehicle(patrol);
  g.enterVehicle(patrol);
  const side = createSideJobs(g);
  const pays = [];
  g.hud.toast = (s) => { const m = /\+(-?\d+)/.exec(s); if (m && /topped/.test(s)) pays.push(+m[1]); };
  for (let shift = 0; shift < 2; shift++) {
    assert.ok(side.start('shift').ok);
    const want = pays.length + 2;
    for (let i = 0; i < 60 * 120 && pays.length < want; i++) {
      if (side.target) side.target.wrecked = true;
      g.time += DT;
      side.fixedUpdate(DT);
    }
    side.quit();
  }
  assert.deepEqual(pays, [shiftPay(0), shiftPay(1), shiftPay(0), shiftPay(1)]);
});

// ---- Coral Motors, the garages, Tuning ----
const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
function shopGame(store = memory(), progress = defaultProgress()) {
  const events = createEvents(), col = createCollisionWorld();
  const g = {
    city, collision: col, waterCollision: col, events, time: 0, rng: createRng(3), progress, vehicles: [], paused: false,
    hud: { toast() {}, setPrompt() {} },
    player: { mode: 'foot', vehicle: null, x: 0, z: 0, y: 0, heading: 0, wanted: 0, walker: createWalker(0, 0, 0) },
    addVehicle(v) { g.vehicles.push(v); return v; },
    removeVehicle(v) { const i = g.vehicles.indexOf(v); if (i >= 0) g.vehicles.splice(i, 1); v.removed = true; },
    setPlayerMode(m) { g.player.mode = m; },
    enterVehicle(v) { v.driver = 'player'; g.player.vehicle = v; g.player.mode = 'car'; events.emit('enter', v); },
    leaveVehicle() { const v = g.player.vehicle; v.driver = null; g.player.vehicle = null; g.player.mode = 'foot'; events.emit('exit', v); },
    findRescueSpot(x, z, o) { o.x = x; o.z = z; },
    map: { setWaypoint(p) { g.waypoint = p; }, clearWaypoint() { g.waypoint = null; } },
  };
  g.progress.wallet.grant = 1e6;
  g.wallet = createWallet(g, null);
  g.session = createSession(g, store);
  g.custom = createCustom(g);
  createInteriors(g, null, {});
  g.tuning = createTuning(g, null, {});
  g.adventures = createAdventures(g, store);
  g.garages = createGarages(g);
  return g;
}
const moveTo = (g, x, z) => { const w = g.player.walker, v = g.player.vehicle; w.x = w.px = g.player.x = x; w.z = w.pz = g.player.z = z; if (v) { v.x = x; v.z = z; } };
function atGarage(g) {
  const G = g.garages.list.find((q) => q.id === 'g-sb-deco');
  moveTo(g, G.bay.x, G.bay.z);
  assert.ok(g.garages.open(g.garages.list.indexOf(G)) !== false);
}

test('Bring to the door brings the car itself, however often it was driven off, and forgets no other car', () => {
  const g = shopGame(), it = g.interiors;
  const van = createVehicle('van', 4900, -300, 0, null);
  g.addVehicle(van); g.enterVehicle(van); g.leaveVehicle();
  for (let i = 0; i < 9; i++) {
    it.enter('showroom');
    const r = it.buyCar('muscle', 0);
    it.leave();
    assert.ok(r.vehicle);
    g.enterVehicle(r.vehicle);
    moveTo(g, r.vehicle.x + 120 + i * 20, r.vehicle.z);
    g.leaveVehicle();
    assert.equal(g.garage.filter((e) => e.spec === 'muscle').length, 1, 'records after round ' + i);
    assert.equal(g.vehicles.filter((v) => v.spec.id === 'muscle').length, 1, 'cars after round ' + i);
  }
  assert.ok(g.garage.some((e) => e.spec === 'van'), 'the van is still remembered');
  // Another car of the model, taken on the street, is not the one that is moved.
  const other = createVehicle('muscle', 4950, -300, 0, null);
  g.addVehicle(other); g.enterVehicle(other); g.leaveVehicle();
  it.enter('showroom');
  it.buyCar('muscle', 0);
  assert.equal(other.removed, undefined);
  assert.equal(g.garage.filter((e) => e.spec === 'muscle' && e.bought).length, 1);
  // The mark is in the save: after a reload it is still that car.
  const kept = sanitizeGarage(JSON.parse(JSON.stringify(g.garage.map(({ vehicle, ...e }) => (void vehicle, e)))));
  assert.deepEqual(kept.filter((e) => e.bought).map((e) => e.spec), ['muscle']);
});

test('a car keeps every Coral Motors paint and finish through a garage; a bad code still falls back', () => {
  for (const [, rgb] of CAR_PAINTS) {
    for (const [, fin] of CAR_FINISHES) {
      const g = shopGame(), code = paintCode(rgb, fin);
      const v = createVehicle('muscle', 0, 0, 0, null);
      v.color = code;
      g.addVehicle(v); g.enterVehicle(v);
      atGarage(g);
      assert.ok(g.garages.store().ok);
      assert.equal(g.explore.state.garages.cars[0].color, code);
      assert.equal(g.garages.takeOut(0).vehicle.color, code);
    }
  }
  const g = shopGame(), v = createVehicle('muscle', 0, 0, 0, null);
  v.color = 0x123456;
  g.addVehicle(v); g.enterVehicle(v);
  atGarage(g);
  g.garages.store();
  assert.equal(g.explore.state.garages.cars[0].color, VEHICLE_SPECS.muscle.colors[0]);
});

test('a garage repaint wins over the paint of the saved look, driven in or stored; the rest of the look stays', () => {
  for (const stored of [false, true]) {
    const g = shopGame(), v = createVehicle('muscle', 0, 0, 0, null);
    g.addVehicle(v); g.enterVehicle(v);
    g.custom.set('muscle', 'paint', 7);
    g.custom.set('muscle', 'wheels', 1);
    atGarage(g);
    if (stored) g.garages.store();
    const yellow = 0xf2d21b;
    assert.ok(g.garages.repaint(stored ? 0 : 'arrived', yellow).ok);
    assert.equal(g.custom.lookFor('muscle').paint, -1);
    assert.equal(g.custom.lookFor('muscle').wheels, 1);
    assert.equal(stored ? g.explore.state.garages.cars[0].color : v.color, yellow);
  }
});

test('a car bought Metallic is marked Metallic, Gloss makes it gloss, and new wheels do not', () => {
  const g = shopGame(), it = g.interiors;
  it.enter('showroom');
  it.pick('muscle');
  it.pickPaint(0);
  it.pickFinish(1);
  const bought = it.buyCar('muscle', 0);
  assert.equal(codeFinish(bought.vehicle.color), CAR_FINISHES[1][1]);
  g.custom.set('muscle', 'wheels', 1);
  assert.equal(codeFinish(it.buyCar('muscle', 0).vehicle.color), CAR_FINISHES[1][1], 'wheels leave the finish');
  it.pickFinish(0);
  const again = it.buyCar('muscle', 0).vehicle;
  assert.equal(codeFinish(again.color), 0);
  assert.equal(again.color, CAR_PAINTS[0][1]);
});

test('New game starts without the last game\'s GPS pin', () => {
  const g = shopGame();
  g.waypoint = { x: 100, z: 100 };
  g.session.newGame();
  assert.equal(g.waypoint, null);
});
