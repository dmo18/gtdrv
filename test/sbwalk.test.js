// South Beach content walk (v0.58 campaign, Agent 2): one new player goes to
// every launch location on the South Beach map through the game's own
// systems and checks entry, activation, completion and the reward, once.
// The player is moved by position (the systems read only where the player
// is, in which mode and how fast); every find, unlock, payment and grant is
// made by the systems, never written into the save by the test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { planFronts } from '../src/world/sbfronts.js';
import { createEvents } from '../src/core/events.js';
import { createRng } from '../src/core/rng.js';
import { defaultProgress } from '../src/core/save.js';
import { createScore } from '../src/systems/score.js';
import { createAdventures } from '../src/systems/adventures.js';
import { createGarages } from '../src/systems/garages.js';
import { createSecrets } from '../src/systems/secrets.js';
import { createHiddenSpots } from '../src/systems/hiddenspots.js';
import { createActivities } from '../src/systems/activities.js';
import { createJobs } from '../src/systems/jobs.js';
import { SB_GARAGE_IDS, SB_ADVENTURE_IDS, SB_ROUTE_IDS } from '../src/world/sbcontent.js';
import { GARAGE_BONUS } from '../src/world/garages.js';
import { SECRET_BONUS } from '../src/world/secrets.js';
import { spotsIn, SPOT_BONUS } from '../src/world/hiddenspots.js';
import { JOB_IDS } from '../src/core/jobs.js';
import { placeEvents, regionSlug } from '../src/world/eventspots.js';
import { dailyThree } from '../src/core/daily.js';
import { regionFor } from '../src/world/regions.js';
import { createVehicle, VEHICLE_SPECS } from '../src/entities/vehicle.js';

const DT = 1 / 60;
const city = regionCity('south-beach');
if (!city.fronts) city.fronts = planFronts(city);
const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), map: m };
};

function newPlayer() {
  const events = createEvents();
  const toasts = [], fired = [], markers = [];
  for (const n of ['garageFound', 'adventureSeen', 'adventureStep', 'adventureDone', 'secretFound']) events.on(n, (e) => fired.push([n, e && e.id]));
  const game = {
    city, events, time: 0, rng: createRng(11), progress: defaultProgress(), vehicles: [], paused: false, courses: city.courses,
    hud: { toast: (t) => toasts.push(t), setPrompt: () => {}, setEvent() {} },
    map: { addMarker: (m) => markers.push(m), removeMarker: (m) => { const i = markers.indexOf(m); if (i >= 0) markers.splice(i, 1); } },
    police: { stars: 0 },
    loop: { stop() {}, start() {} },
    player: { mode: 'foot', vehicle: null, x: city.spawn.x, z: city.spawn.z, y: 0, heading: 0, wanted: 0, walker: { x: city.spawn.x, z: city.spawn.z, px: 0, pz: 0, heading: 0, life: 'ok' } },
    addVehicle(v) { game.vehicles.push(v); return v; },
    removeVehicle(v) { const i = game.vehicles.indexOf(v); if (i >= 0) game.vehicles.splice(i, 1); v.removed = true; },
    setPlayerMode(m) { game.player.mode = m; },
    enterVehicle(v) { v.driver = 'player'; game.player.vehicle = v; game.player.mode = v.kind; },
    menu: { opened: [], open(id) { game.menu.opened.push(id); } },
    toasts, fired, markers,
  };
  game.score = createScore(game);
  const st = memory();
  game.adventures = createAdventures(game, st);
  game.garages = createGarages(game);
  game.secrets = createSecrets(game);
  game.hidden = createHiddenSpots(game, memory());
  game.activities = createActivities(game);
  const systems = [game.adventures, game.garages, game.secrets, game.hidden, game.activities];
  return { game, st, systems };
}
// Stand (or drive, sail, fly) at x, z for a moment: every system steps.
function at(w, x, z, { y = 0, mode = 'foot', speed = 0, steps = 40 } = {}) {
  const g = w.game, p = g.player;
  p.x = x; p.z = z; p.y = y;
  if (mode === 'foot') {
    if (p.vehicle) { p.vehicle.driver = null; p.vehicle = null; }
    p.mode = 'foot';
  } else {
    const kind = mode === 'air' ? 'heli' : mode;
    if (!p.vehicle || p.vehicle.kind !== kind) {
      // A car is the game's own; a boat or helicopter here is only its kind and place (all these systems read).
      const v = kind === 'car' ? createVehicle('sedan', x, z, 0, g.rng) : { kind, x, z, y, heading: 0, speed: 0 };
      g.addVehicle(v);
      g.enterVehicle(v);
    }
    p.vehicle.x = x; p.vehicle.z = z; p.vehicle.y = y; p.vehicle.speed = speed;
  }
  p.walker.x = x; p.walker.z = z;
  for (let i = 0; i < steps; i++) {
    g.time += DT;
    for (const s of w.systems) s.fixedUpdate(DT);
  }
}
const fires = (g, name, id) => g.fired.filter(([n, e]) => n === name && e === id).length;
const sbAdv = () => city.adventures.filter((a) => SB_ADVENTURE_IDS.includes(a.id));

test('walk: every garage door opens, the first visit pays once; Creekside waits for its adventure', () => {
  const w = newPlayer(), g = w.game;
  const list = city.garages.map((q, i) => ({ q, i })).filter(({ q }) => SB_GARAGE_IDS.includes(q.id));
  assert.equal(list.length, 3);
  for (const { q, i } of list) {
    const locked = q.id === 'g-sb-creek';
    at(w, q.door.x + 1, q.door.z, { mode: 'car', speed: 1 });
    if (locked) {
      assert.notEqual(g.garages.offer, i, 'Creekside is shut before its adventure');
      continue;
    }
    assert.equal(g.garages.offer, i, q.id + ' offered at the door');
    const before = g.score.total;
    assert.equal(g.garages.open(), true, q.id);
    assert.equal(g.score.total - before, GARAGE_BONUS, q.id + ' pays the first visit');
    g.garages.open();
    assert.equal(g.score.total - before, GARAGE_BONUS, q.id + ' pays once');
    assert.ok(g.explore.state.garages.found.includes(q.id));
  }
});

test('walk: all six adventures from their givers, steps in order and mode, each reward once, routes and the boathouse open', () => {
  const w = newPlayer(), g = w.game;
  const advs = sbAdv();
  assert.deepEqual(advs.map((a) => a.id).sort(), [...SB_ADVENTURE_IDS].sort());
  const routes = city.routes.filter((r) => SB_ROUTE_IDS.includes(r.id));
  assert.equal(routes.length, 2);
  for (const r of routes) {
    at(w, r.start.x + 400, r.start.z + 400, { mode: r.kind === 'boat' || r.type === 'boat' ? 'boat' : 'car' });
    at(w, r.start.x, r.start.z, { mode: r.kind === 'boat' || r.type === 'boat' ? 'boat' : 'car' });
    assert.notEqual(g.activities.offer, r.id, r.id + ' locked before its adventure');
  }
  for (const a of advs) {
    at(w, a.giver.x, a.giver.z);
    assert.ok(g.explore.state.adventures.seen.includes(a.id), a.id + ' heard at its giver');
    // The last step first: a clue trail ignores it (steps in order), a tour (order 'any') counts it.
    let done = 0;
    if (a.steps.length > 1) {
      const s = a.steps[a.steps.length - 1];
      at(w, s.x, s.z, { y: s.minY != null ? s.minY + 1 : 0, mode: s.mode === 'any' ? 'foot' : s.mode });
      done = a.order === 'any' ? 1 : 0;
      assert.equal(fires(g, 'adventureStep', a.id), done, a.id + (done ? ': a tour takes any order' : ': steps go in order'));
    }
    for (const [k, s] of a.steps.entries()) {
      if (a.order === 'any' && done && k === a.steps.length - 1) continue;
      at(w, s.x, s.z, { y: s.minY != null ? s.minY + 1 : 0, mode: s.mode === 'any' ? (k % 2 ? 'car' : 'foot') : s.mode, speed: 2 });
      assert.equal(fires(g, 'adventureStep', a.id), ++done, `${a.id} step ${k + 1}`);
    }
    assert.ok(g.explore.isDone(a.id), a.id + ' done');
    assert.equal(fires(g, 'adventureDone', a.id), 1);
  }
  // Each reward car once, in the collection.
  for (const spec of ['sunchaser', 'tidewinder', 'nightheron']) {
    assert.equal(g.explore.state.garages.cars.filter((c) => c.spec === spec && c.reward).length, 1, spec + ' granted once');
  }
  // Walking every step again grants nothing more.
  const score = g.score.total;
  for (const a of advs) for (const s of a.steps) at(w, s.x, s.z, { y: s.minY != null ? s.minY + 1 : 0, mode: s.mode === 'any' ? 'foot' : s.mode, steps: 10 });
  assert.equal(g.explore.state.garages.cars.filter((c) => c.reward).length, 3, 'no duplicate reward cars');
  assert.ok(g.score.total - score < 1000, 'no second adventure pay');
  // The two record routes are offered at their starts now.
  for (const r of routes) {
    const mode = r.kind === 'boat' || r.type === 'boat' ? 'boat' : 'car';
    at(w, r.start.x + 400, r.start.z + 400, { mode });
    at(w, r.start.x, r.start.z, { mode });
    assert.equal(g.activities.offer, r.id, r.id + ' offered after its adventure');
  }
  // The boathouse opens.
  const i = city.garages.findIndex((q) => q.id === 'g-sb-creek');
  const q = city.garages[i];
  at(w, q.door.x + 1, q.door.z, { mode: 'car', speed: 1 });
  assert.equal(g.garages.offer, i, 'Creekside Boathouse open');
  assert.equal(g.garages.open(), true);
});

test('walk: six secrets found where they stand, each once, Ghostwake after the sixth', () => {
  const w = newPlayer(), g = w.game;
  const spots = g.secrets.spots;
  assert.equal(spots.length, 6);
  for (const [k, s] of spots.entries()) {
    assert.equal(g.secrets.unlocked(), false);
    const before = g.score.total;
    at(w, s.x, s.z, { y: s.minY == null ? 0 : s.roofY });
    assert.equal(g.secrets.count(), k + 1, s.id + ' found');
    assert.ok(g.score.total - before >= SECRET_BONUS, s.id + ' pays');
    at(w, s.x, s.z, { y: s.minY == null ? 0 : s.roofY });
    assert.equal(g.secrets.count(), k + 1, s.id + ' once');
  }
  assert.equal(g.secrets.unlocked(), true, 'Ghostwake opens');
});

test('walk: three hidden spot doors, ENTER at each, the bonus once', () => {
  const w = newPlayer(), g = w.game;
  const doors = spotsIn(city);
  assert.equal(doors.length, 3);
  let paid = 0;
  for (const d of doors) {
    const def = d.def;
    const before = g.score.total;
    at(w, d.x + 0.5, d.z, { steps: 8 });
    assert.ok(g.hidden.prompt, def.id + ' prompts at its door');
    assert.equal(g.hidden.use(), true, def.id + ' enters');
    if (g.hidden.isOpen()) g.hidden.close();
    assert.equal(g.score.total - before, SPOT_BONUS, def.id + ' pays');
    g.hidden.use();
    if (g.hidden.isOpen()) g.hidden.close();
    assert.equal(g.score.total - before, SPOT_BONUS, def.id + ' pays once');
    paid++;
  }
  assert.equal(g.hidden.names().length, 3);
  assert.equal(paid, 3);
});

test('walk: every job has its start marker and offers itself in its start zone', () => {
  const w = newPlayer(), g = w.game;
  g.jobs = createJobs(g);
  assert.deepEqual(g.jobs.defs.map((d) => d.id), JOB_IDS);
  for (const d of g.jobs.defs) {
    at(w, d.start.x + 300, d.start.z + 300, { mode: d.needs === 'car' ? 'car' : 'foot', steps: 4 });
    for (let i = 0; i < 4; i++) g.jobs.fixedUpdate(DT);
    at(w, d.start.x, d.start.z, { mode: d.needs === 'car' ? 'car' : 'foot', steps: 4 });
    for (let i = 0; i < 30; i++) { g.time += DT; g.jobs.fixedUpdate(DT); }
    assert.equal(g.jobs.offer, d.id, d.id + ' offered at its start');
  }
});

test('Daily Three on South Beach: three picks every day of a year, each a gate here on the road, each twist one the game can stage', () => {
  const list = placeEvents(city), slug = regionSlug(city);
  const crop = regionFor('south-beach').crop;
  const seen = new Set();
  const day0 = Date.UTC(2027, 0, 1);
  for (let d = 0; d < 366; d++) {
    const t = new Date(day0 + d * 86400000);
    const key = t.getUTCFullYear() * 10000 + (t.getUTCMonth() + 1) * 100 + t.getUTCDate();
    const picks = dailyThree(list, key, slug);
    assert.equal(picks.length, 3, key + ': three picks');
    assert.deepEqual(picks.map((p) => p.slot), [0, 1, 2]);
    assert.equal(new Set(picks.map((p) => p.twist.kind)).size, 3, key + ': three different twists');
    for (const p of picks) {
      const ev = p.ev;
      assert.ok(list.includes(ev) && !ev.intro, key + ': a South Beach gate');
      assert.ok(ev.x > crop.x0 && ev.x < crop.x1 && ev.z > crop.z0 && ev.z < crop.z1, key + ' ' + ev.id + ' inside the map');
      assert.ok(city.onRoad(ev.x, ev.z) || city.edgesNear(ev.x, ev.z, 12, []).length, key + ' ' + ev.id + ' on a street');
      if (p.twist.kind === 'class') assert.ok(VEHICLE_SPECS[p.twist.value], key + ': the class car exists (' + p.twist.value + ')');
      if (p.twist.kind === 'weather') assert.ok(['rain', 'fog', 'overcast'].includes(p.twist.value));
      if (p.twist.kind === 'time') assert.ok(p.twist.value >= 0 && p.twist.value < 24);
      seen.add(ev.tpl);
    }
  }
  assert.equal(seen.size, 6, 'all six templates come up in a year');
});
