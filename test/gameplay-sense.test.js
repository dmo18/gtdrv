// Rules a player would call nonsense (the 0.58.74 play audit): each test is one of them, kept fixed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { planFronts } from '../src/world/sbfronts.js';
import { attachExplore } from '../src/world/adventures.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';
import { createRng } from '../src/core/rng.js';
import { createHeat, resetHeat } from '../src/core/heat.js';
import { createVehicle, VEHICLE_SPECS } from '../src/entities/vehicle.js';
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
import { createDaily } from '../src/systems/daily.js';
import { createStreetEvents } from '../src/systems/events.js';
import { createWallet } from '../src/systems/wallet.js';
import { savable } from '../src/core/garage.js';
import { defaultTune, statView, usefulMax, MAX_LEVEL } from '../src/core/tuning.js';
import { panelView } from '../src/core/shopstock.js';
import { defaultExplore, deriveExplore } from '../src/core/explore.js';

const DT = 1 / 60;
const city = regionCity('south-beach');
if (!city.fronts) city.fronts = planFronts(city);
if (!city.garages) attachExplore(city);

function fakeGame() {
  const events = createEvents(), sp = city.spawn, toasts = [];
  const g = {
    city, events, time: 0, rng: createRng(5), progress: defaultProgress(), vehicles: [], actors: [], toasts,
    hud: { toast(t) { toasts.push(t); }, setEvent() {}, eventPop() {} }, traffic: { clearNear() {} },
    map: { markers: [], addLayer: () => ({ remove() {} }), addMarker() {}, removeMarker() {}, setWaypoint() {}, clearWaypoint() {} },
    police: { heat: createHeat(), cars: [], get stars() { return g.police.heat.level; } },
    flow: { passes: 0, smashes: 0, rams: 0, wrecks: 0, setEvent() {}, bank() {}, feed() {} }, stunts: { spots: [] },
    addVehicle(v) { g.vehicles.push(v); return v; },
    removeVehicle(v) { v.removed = true; g.vehicles = g.vehicles.filter((x) => x !== v); },
    enterVehicle(v) { if (v.wrecked) return false; v.driver = 'player'; g.player.vehicle = v; g.player.mode = v.kind; events.emit('enter', v); return true; },
    setPlayerMode(m) { g.player.mode = m; },
  };
  const car = createVehicle('sedan', sp.x, sp.z, sp.heading);
  car.driver = 'player';
  g.vehicles.push(car);
  g.player = { mode: 'car', vehicle: car, walker: { x: sp.x, z: sp.z, heading: 0, speed: 0, life: 'ok', arms: { weapon: 'wrench' } }, x: sp.x, z: sp.z, heading: sp.heading, wanted: 0 };
  for (const id of MISSION_IDS) g.progress.story.done[id] = 'bronze';
  g.score = { add: (p) => p, bankFlow() {} };
  g.wallet = createWallet(g, null);
  g.story = createStorySystem(g, null);
  for (const make of [createStorySlice, createStoryPinks, createStoryChainC, createStoryChainD, createStoryChainE, createStoryChainF, createStoryFinale]) make(g);
  return g;
}

test('Tuning never sells a level that changes nothing on the car', () => {
  // The Merlin sits at the cap: no engine level changes it, so none is for sale.
  const bike = VEHICLE_SPECS.sportbike;
  assert.equal(usefulMax(bike, defaultTune().lv, 'engine'), 0);
  const dead = statView(bike, defaultTune(), 'engine', MAX_LEVEL, 1e9);
  assert.equal(dead.action.enabled, false);
  assert.equal(dead.action.label, 'No gain');
  // The Kestrel gains up to a level below the top: that one is sold, the next is not.
  const k = VEHICLE_SPECS.sports, top = usefulMax(k, defaultTune().lv, 'engine');
  assert.ok(top >= 1 && top < MAX_LEVEL, 'useful engine levels on the Kestrel: ' + top);
  assert.equal(statView(k, defaultTune(), 'engine', top, 1e9).action.enabled, true);
  const over = statView(k, defaultTune(), 'engine', top + 1, 1e9);
  assert.equal(over.action.enabled, false);
  assert.match(over.message, new RegExp('Level ' + top + ' is the most'));
  // An ordinary car still buys every level.
  assert.equal(statView(VEHICLE_SPECS.sedan, defaultTune(), 'engine', 1, 1e9).action.enabled, true);
});

test('An earned car in the showroom points at the garages instead of a dead "Bring to the door"', () => {
  const g = { progress: defaultProgress(), explore: { state: defaultExplore() } };
  const ex = g.explore.state;
  ex.adventures.seen.push('a-sb-sunchaser');
  ex.adventures.done.push('a-sb-sunchaser');
  deriveExplore(ex);
  const wallet = createWallet(g, null);
  const v = panelView('showroom', g.progress.wallet, 0, 'sunchaser', 0, 0, wallet.offer, ex);
  assert.equal(v.action.label, 'In your garage');
  assert.equal(v.action.enabled, false);
  assert.match(v.message, /Take it out at any garage/);
});

test('RESPAWN does not win a "Lose the police" gate', () => {
  const g = fakeGame();
  const se = g.streetEvents = createStreetEvents(g);
  g.events.on('respawn', () => { resetHeat(g.police.heat, 3); g.player.wanted = 0; }); // what game.js does on RESPAWN
  const ev = se.list.find((e) => e.tpl === 'heat');
  assert.ok(ev, 'South Beach has a heat gate');
  let banked = 0;
  g.score.bankFlow = (p) => { banked += p; };
  se.begin(ev);
  g.police.heat.level = ev.level;
  for (let i = 0; i < 120; i++) { g.time += DT; se.fixedUpdate(DT); }
  g.events.emit('respawn');
  g.time += DT;
  se.fixedUpdate(DT);
  assert.equal(se.active, null);
  assert.ok(!se.lastResult.medal, 'no medal: ' + se.lastResult.medal);
  assert.equal(banked, 0);
});

test('A Daily GO does not pull the player out of a running job', () => {
  const g = fakeGame();
  g.jobs = createJobs(g, null);
  g.streetEvents = createStreetEvents(g);
  g.daily = createDaily(g, { now: () => new Date(2026, 11, 23) });
  assert.equal(g.jobs.start('delivery').ok, true);
  for (let i = 0; i < 30; i++) { g.time += DT; g.jobs.fixedUpdate(DT); }
  const x = g.player.x, z = g.player.z;
  assert.equal(g.daily.go(g.daily.picks[0].slot), 'Finish or quit the job first');
  assert.equal(g.player.x, x);
  assert.equal(g.player.z, z);
  assert.ok(g.jobs.active);
});

test("A mission's craft is the mission's until the mission is finished", () => {
  const g = fakeGame();
  const v = createVehicle('sports', 10, 10, 0);
  assert.equal(savable(v), true);
  v.storyCraft = true; // what the story sets on a craft it makes
  assert.equal(savable(v), false); // not saved, not stored in a garage: QUIT keeps no reward craft
  g.vehicles.push(v);
  g.events.emit('storyDone', { id: 'A3', medal: 'gold' });
  assert.equal(savable(v), true); // finished: it is a car like any taken on the street
});

test('RESPAWN while wanted costs what paying the police off costs; too poor keeps the stars', async () => {
  const { respawnToll, BAIL_POINTS } = await import('../src/core/heat.js');
  let pts = BAIL_POINTS + 10;
  const wallet = { spendPoints: (n) => (n <= pts ? ((pts -= n), true) : false) };
  assert.equal(respawnToll(0, wallet), 'free');
  assert.equal(pts, BAIL_POINTS + 10);
  assert.equal(respawnToll(3, wallet, true), 'free'); // the testing profile
  assert.equal(respawnToll(3, wallet), 'paid');
  assert.equal(pts, 10);
  assert.equal(respawnToll(1, wallet), 'keep');
  assert.equal(pts, 10);
});

test('A car the story gives says so in the showroom and after its loan', async () => {
  const { storyGift } = await import('../src/core/story.js');
  assert.equal(storyGift('car-sports'), 'Valet Roulette');
  assert.equal(storyGift('car-compact'), '');
  assert.equal(storyGift('car-sunchaser'), ''); // an earned car is no wallet key: never "free"
  const g = { progress: defaultProgress(), explore: { state: defaultExplore() } };
  const wallet = createWallet(g, null);
  const v = panelView('showroom', g.progress.wallet, 0, 'sports', 0, 0, wallet.offer, g.explore.state);
  assert.equal(v.card.gift, 'Valet Roulette');
  assert.match(v.message, /Free as the reward of Valet Roulette/);
});

test('A finished mission below gold can be asked for again: its start ring is back', () => {
  const g = fakeGame(); // every mission done with bronze
  const st = g.story;
  const list = st.replayable();
  assert.ok(list.length > 5 && list.every((m) => m.medal === 'bronze' && m.id !== 'A1'));
  assert.equal(st.replay('A1'), false); // the opening is not replayed
  let way = null;
  g.map.setWaypoint = (w) => { way = w; };
  assert.equal(st.replay('A2'), true);
  assert.equal(st.replaying, 'A2');
  const pl = st.placeOf('A2');
  assert.ok(way && way.x === pl.x && way.z === pl.z, 'the GPS leads to its start');
  void st.pin; // reading the gold pin rebuilds stale pins
  assert.ok(st.pins.some((p) => p.id === 'A2'), 'its pin is on the map again');
  // Standing in the ring starts it like any mission; the better medal replaces the bronze, no reward twice.
  const car = g.player.vehicle;
  car.x = g.player.x = pl.x; car.z = g.player.z = pl.z; car.speed = 0;
  for (let i = 0; i < 60 * 6 && !st.active; i++) { g.time += DT; st.fixedUpdate(DT); }
  assert.ok(st.active, 'the mission started from its ring');
  assert.equal(st.replaying, null);
  g.progress.story.done.A2 = 'gold';
  assert.ok(!st.replayable().some((m) => m.id === 'A2'), 'gold: nothing left to replay');
});
