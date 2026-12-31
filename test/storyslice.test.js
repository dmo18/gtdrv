// Work package 4 of docs/DESIGN_PLAY.md: the cold open A1 Check-In, A2 Room
// Service, A3 Valet Roulette and Safehouse 1 (src/world/sbslice.js,
// src/systems/storyslice.js), on the real South Beach map with a fake game:
// no document, no scene. Also the story's place names (world/storyplaces.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { planFronts } from '../src/world/sbfronts.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';
import { createRng } from '../src/core/rng.js';
import { createRouter, createRoute } from '../src/core/route.js';
import { createHeat } from '../src/core/heat.js';
import { MAX_TEXT } from '../src/core/mission.js';
import { MISSIONS } from '../src/world/sbstory.js';
import { resolvePlace, frontDoor, STORY_PLACES, storyAlias } from '../src/world/storyplaces.js';
import { FIRST_KEYS, FIRST_KEYS_SPEC } from '../src/core/story.js';
import { sliceLines, homePlace, rampPlace, lapPlace, inZones, LAP_R, A2_DROPS, CAKE_HITS, ODA, COP_BEHIND_M, COP_BEHIND_S, COP_SEND_S } from '../src/world/sbslice.js';
import { createStorySystem } from '../src/systems/story.js';
import { createStorySlice } from '../src/systems/storyslice.js';
import { createJobs } from '../src/systems/jobs.js';
import { STARTER_SPEC } from '../src/core/wallet.js';
import { regionFor } from '../src/world/regions.js';

const DT = 1 / 60;
const city = regionCity('south-beach');
if (!city.fronts) city.fronts = planFronts(city);
const crop = regionFor('south-beach').crop;
const DASH = /[–—]/;
const inCrop = (p) => p.x > crop.x0 && p.x < crop.x1 && p.z > crop.z0 && p.z < crop.z1;

test('story place names: each stands for a real named front or a junction on the road', () => {
  const names = new Set(city.fronts.map((f) => f.name));
  for (const [name, place] of Object.entries(STORY_PLACES)) {
    assert.ok(place.front || place.cross, name);
    if (place.front) assert.ok(names.has(place.front), name + ' -> ' + place.front + ' is a front on the map');
    const p = resolvePlace(city, { street: place.street, front: name });
    assert.ok(p, name + ' resolves');
    assert.equal(p.how, place.front ? 'front' : 'cross', name);
    assert.ok(inCrop(p) && city.onRoad(p.x, p.z) && !city.inBuilding(p.x, p.z), name + ' on the road');
    assert.equal(storyAlias(name.toUpperCase()), place);
  }
  // The table's starts that used to fall back to a street's middle now find their place.
  for (const m of MISSIONS) {
    if (!m.start || !m.start.front || !storyAlias(m.start.front)) continue;
    assert.notEqual(resolvePlace(city, m.start).how, 'street', m.id);
  }
  const door = frontDoor(city, 'Tangerine Court');
  assert.ok(door && !city.onRoad(door.x, door.z), 'the hotel door is on the sidewalk');
  const home = homePlace(city);
  assert.ok(Math.hypot(home.bay.x - door.x, home.bay.z - door.z) < 20, 'the bay is at the door');
  const ramp = rampPlace(city);
  assert.ok(ramp && city.onRoad(ramp.x, ramp.z), 'the ramp truck stands on Ocean Drive');
  for (const d of A2_DROPS) {
    const p = resolvePlace(city, d.at);
    assert.ok(p && p.how !== 'street' && city.onRoad(p.x, p.z), d.key);
  }
});

test('lines: every slice line is at most 30 characters and has no dash', () => {
  for (const l of sliceLines()) {
    assert.ok(typeof l === 'string' && l.length > 0 && l.length <= MAX_TEXT, l + ' (' + l.length + ')');
    assert.ok(!DASH.test(l), l);
  }
  assert.ok(Object.keys(ODA).length >= 15);
});

// ---- the systems with a fake game ----

function fakeGame() {
  const events = createEvents();
  const sp = city.spawn;
  const toasts = [];
  const out = { kept: undefined };
  const game = {
    city, events, time: 0, rng: createRng(5), progress: defaultProgress(),
    vehicles: [],
    hud: { toast: (t) => toasts.push(t), setEvent() {} },
    traffic: { clearNear() {}, keepOff(fn) { out.kept = fn; } },
    map: { markers: [], addLayer: () => ({ remove() {} }) },
    police: { heat: createHeat(), cars: [], get stars() { return game.police.heat.level; } },
    flow: { passes: 0 },
    stunts: { spots: [] },
    addVehicle(v) { game.vehicles.push(v); return v; },
    removeVehicle(v) { v.removed = true; const i = game.vehicles.indexOf(v); if (i >= 0) game.vehicles.splice(i, 1); },
    enterVehicle(v) { v.driver = 'player'; game.player.vehicle = v; game.player.mode = v.kind; return true; },
    setPlayerMode(m) { game.player.mode = m; },
  };
  const car = { kind: 'car', spec: { id: STARTER_SPEC, health: 1000 }, x: sp.x, z: sp.z, heading: sp.heading, speed: 0, health: 1000, starter: true, driver: 'player' };
  game.vehicles.push(car);
  game.player = { mode: 'car', vehicle: car, walker: { x: sp.x, z: sp.z, heading: 0, speed: 0, life: 'ok', arms: { weapon: 'wrench' } }, x: sp.x, z: sp.z, heading: sp.heading, wanted: 0 };
  const story = createStorySystem(game, null);
  const slice = createStorySlice(game);
  const got = {};
  for (const n of ['storyMiss', 'storyRetry', 'storyDone', 'storyNudge']) events.on(n, (e) => { (got[n] || (got[n] = [])).push(e); });
  return Object.assign(out, { game, story, slice, toasts, got });
}
function step(f, n = 1) {
  for (let i = 0; i < n; i++) {
    f.game.time += DT;
    f.story.fixedUpdate(DT);
    f.slice.fixedUpdate(DT);
    if (f.slice.always) f.slice.always(DT);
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

test('slice: A1 to A3 register as playable content; A1 is the cold open, ready on a new game only', () => {
  const f = fakeGame();
  assert.deepEqual(f.slice.why, { A1: '', A2: '', A3: '' });
  for (const id of ['A1', 'A2', 'A3']) assert.ok(f.story.ready(id), id);
  assert.equal(f.story.pin.id, 'A1', 'the gold pin shows A1 at start');
  assert.ok(f.game.coldOpen.ready());
  f.game.coldOpen.prepare();
  assert.equal(f.game.player.vehicle.spec.id, STARTER_SPEC, 'the cold open keeps the player\'s own starter car (no borrowed convertible)');
  assert.ok(f.game.coldOpen.begin());
  assert.equal(f.story.active, 'A1');
  assert.ok(f.toasts.some((t) => t.startsWith('Next: Oda')), 'the Next line names Oda: ' + f.toasts.join(' | '));
  // The welcome gift's line waits for the car to move (not during the camera blend).
  step(f, 30);
  assert.ok(!f.toasts.includes(ODA.gift), 'no gift line while the car stands');
  f.game.player.vehicle.speed = 6;
  step(f, 1);
  assert.equal(f.toasts.filter((t) => t === ODA.gift).length, 1, 'the gift line once the car moves');
  step(f, 30);
  assert.equal(f.toasts.filter((t) => t === ODA.gift).length, 1, 'once');
  assert.ok(f.slice.rampSpot && f.game.stunts.spots.includes(f.slice.rampSpot), 'the ramp is in the stunt spots while A1 runs');
  // Under ?autostart A1 has no start ring: standing in it offers nothing.
  const g = fakeGame();
  g.game.autostart = true;
  const st = g.story.placeOf('A1');
  place(g.game, st.x, st.z);
  step(g, 400);
  assert.equal(g.story.offered, null);
  assert.equal(g.story.active, null);
});

// A1 cannot be missed: 10 seeds of a bot that does nothing and a bot that does anything.
for (const kind of ['idle', 'erratic']) {
  test('A1 cannot be missed: 10 seeds of an ' + kind + ' bot, 6 minutes each', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const f = fakeGame();
      const g = f.game, rng = createRng(seed * 7919);
      assert.ok(g.coldOpen.begin());
      const home = f.slice.home;
      g.events.on('storyStage', () => {});
      const before = f.toasts.length;
      for (let i = 0; i < 60 * 360; i++) {
        if (kind === 'erratic' && i % 30 === 0) {
          const r = rng.next();
          const v = g.player.vehicle;
          if (r < 0.15 && v) exitCar(g);
          else if (r < 0.2 && !g.player.vehicle) { const c = g.vehicles.find((x) => !x.removed && x.kind === 'car'); if (c) g.enterVehicle(c); }
          if (r > 0.5) place(g, crop.x0 + rng.next() * (crop.x1 - crop.x0), crop.z0 + rng.next() * (crop.z1 - crop.z0), rng.next() * 40, rng.next() * 6.28);
          else if (r > 0.4 && home) place(g, home.bay.x + rng.next() * 4, home.bay.z, rng.next() * 3);
          if (rng.next() < 0.3) g.flow.passes += 1;
          if (rng.next() < 0.1) g.police.heat.level = Math.floor(rng.next() * 5);
          if (rng.next() < 0.05) g.events.emit('busted');
          if (rng.next() < 0.05 && g.player.vehicle) g.player.vehicle.wrecked = true;
          if (rng.next() < 0.03 && g.player.walker) g.player.walker.life = rng.next() < 0.5 ? 'down' : 'ok';
          if (rng.next() < 0.02) g.progress.settings.mortal = true;
        }
        step(f);
      }
      assert.equal((f.got.storyMiss || []).length, 0, kind + ' seed ' + seed + ': no miss');
      if (kind === 'idle') {
        assert.equal(f.story.active, 'A1', 'an idle player is still in A1');
        assert.equal(f.story.run.stage, 0);
        const nudges = f.toasts.slice(before).filter((t) => t === 'Hold GAS. Floor it!').length;
        assert.ok(nudges >= 15, 'the line repeats every 20 s: ' + nudges);
      } else {
        // Still in A1, done, or stepped aside because the bot left every A1 place (never a miss).
        const deferred = !f.story.active && !g.progress.story.done.A1 && f.story.ready('A1') && f.toasts.includes(ODA.later);
        assert.ok(f.story.active === 'A1' || g.progress.story.done.A1 || deferred, 'still in A1, done, or stepped aside');
      }
    }
  });
}

test('A1 played through: floor it, skim, ramp, star, bay, map, door; pistol in hand, Room 6 granted', () => {
  const f = fakeGame();
  const g = f.game;
  assert.ok(!g.progress.story.granted.includes('weapon-rattler'), 'no gun before the first drive');
  g.quietUntil = 60;
  assert.ok(g.coldOpen.begin());
  assert.ok(g.progress.story.granted.includes('weapon-rattler'), 'the welcome gun comes with the first drive (FIRE works in the first car)');
  const home = f.slice.home, ramp = f.slice.rampSpot;
  const v = g.player.vehicle;
  place(g, v.x, v.z, 15); step(f, 40);
  assert.equal(f.story.run.stage, 1);
  g.flow.passes += 2; step(f, 2);
  assert.equal(f.story.run.stage, 2);
  v.air = { on: true, spot: ramp }; step(f, 2);
  v.air.on = false; step(f, 2);
  assert.equal(f.story.stage.key, 'lap1', 'the jump starts the getaway lap');
  step(f, 2);
  assert.ok(g.police.heat.level === 0 && g.police.heat.points === 1, 'a star on its way');
  assert.ok(!(g.quietUntil > g.time), 'the quiet start is over: the streets wake up');
  g.police.heat.level = 1; step(f, 2);
  // The lap: Collins Avenue, back onto Ocean Drive, the ramp again. The star stays up.
  const lap = lapPlace(city);
  assert.equal(f.story.objective.through, true, 'a gate is driven through: the GPS says no "You have arrived"');
  place(g, lap.a.x, lap.a.z, 20); step(f, 2);
  assert.equal(f.story.stage.key, 'drift', 'the handbrake lesson at the turn onto Collins');
  assert.ok(f.toasts.includes(ODA.drift));
  assert.ok(Math.hypot(f.story.objective.x - lap.b.x, f.story.objective.z - lap.b.z) < 0.01, 'the arrow stays on the way');
  step(f, 30);
  assert.equal(f.story.stage.key, 'drift', 'it waits for the handbrake');
  v.controls = { handbrake: true }; step(f, 2);
  assert.equal(f.story.stage.key, 'lap2', 'a pull at speed does it');
  v.controls.handbrake = false;
  place(g, lap.b.x, lap.b.z, 20); step(f, 2);
  assert.equal(f.story.stage.key, 'lap3');
  place(g, lap.c.x, lap.c.z, 20); step(f, 2);
  assert.equal(f.story.stage.key, 'again');
  assert.ok(Math.hypot(f.story.objective.x - ramp.x, f.story.objective.z - ramp.z) < 0.01, 'the arrow is on the ramp again');
  v.air = { on: true, spot: ramp }; step(f, 2);
  v.air.on = false; step(f, 2);
  assert.equal(f.story.stage.key, 'star');
  assert.equal(g.police.heat.level, 1, 'the star is still up after the lap');
  place(g, home.bay.x, home.bay.z, 0); step(f, 3);
  assert.equal(g.police.heat.level, 0, 'the hideout takes the star');
  step(f, 3);
  assert.equal(f.story.stage.key, 'map', 'parked in the bay');
  assert.equal(f.story.objective ? f.story.objective.through : false, false);
  step(f, Math.ceil(8.1 / DT));
  assert.equal(f.story.stage.key, 'door', 'the map beat is given after 8 s');
  exitCar(g);
  place(g, home.door.x, home.door.z, 0); step(f, 3);
  assert.equal(f.story.active, null);
  assert.ok(g.progress.story.done.A1);
  assert.ok(g.progress.wallet.owned.includes('weapon-pistol'), 'the pistol is owned');
  assert.equal(g.player.walker.arms.weapon, 'pistol', 'and in hand');
  assert.ok(g.progress.story.granted.includes('safehouse-1'));
  // First Keys: the run played to its end pays a car, in the bay, and the last lesson is getting in.
  assert.ok(g.progress.story.granted.includes(FIRST_KEYS), 'the tutorial pays its car');
  assert.ok(g.progress.wallet.owned.includes('car-' + FIRST_KEYS_SPEC), 'owned in the wallet too');
  const prize = f.slice.keyCar;
  assert.ok(prize && prize.spec.id === FIRST_KEYS_SPEC && prize === f.slice.bayCar, 'it stands in the bay');
  assert.ok(Math.hypot(prize.x - home.bay.x, prize.z - home.bay.z) < 0.01);
  assert.ok(f.toasts.includes(ODA.keys));
  step(f, Math.ceil(4.2 / DT));
  assert.ok(f.toasts.includes(ODA.enter), 'how to get in');
  g.enterVehicle(prize); step(f, 2);
  assert.ok(f.toasts.includes(ODA.yours));
  assert.equal(f.slice.keyCar, null, 'the moment is over');
  assert.ok(!g.stunts.spots.includes(ramp), 'the ramp is gone');
  const out = {};
  assert.ok(g.homeSpot(out) && Math.hypot(out.x - home.door.x, out.z - home.door.z) < 0.01, 'respawn at Room 6');
  assert.equal(f.story.pin.id, 'A2');
});

test('A1 never holds the sandbox: driving off to explore steps it aside after 5 s, its ring keeps it for later', () => {
  const f = fakeGame();
  const g = f.game;
  assert.ok(g.coldOpen.begin());
  const st = f.story.placeOf('A1'), home = f.slice.home, ramp = f.slice.rampSpot;
  // Along Ocean Drive (the start, the ramp, the bay) A1 stays, however long.
  for (const q of [st, ramp, home.bay]) { place(g, q.x + 100, q.z, 10); step(f, 60 * 8); assert.equal(f.story.active, 'A1'); }
  // Far from every A1 place: 4.9 s is not enough, 5 s is.
  const far = { x: st.x - 600, z: st.z - 400 };
  assert.ok(city.nodes.some((n) => Math.hypot(n.x - far.x, n.z - far.z) < 300), 'a place on the map');
  place(g, far.x, far.z, 12);
  step(f, Math.round(4.9 / DT));
  assert.equal(f.story.active, 'A1', 'not before 5 s');
  step(f, Math.round(0.2 / DT));
  assert.equal(f.story.active, null, 'stepped aside');
  assert.ok(f.toasts.includes(ODA.later), 'with its line');
  assert.equal((f.got.storyMiss || []).length, 0, 'not a miss');
  assert.ok(!g.progress.story.done.A1, 'no result');
  assert.ok(!g.stunts.spots.includes(ramp), 'the ramp is put away');
  assert.equal(f.story.pin.id, 'A1', 'the gold pin still shows A1');
  // Back at its start ring it is offered and starts again.
  place(g, st.x, st.z, 0, st.heading); step(f, 2);
  assert.equal(f.story.offered, 'A1');
  step(f, Math.ceil(4.1 / DT));
  assert.equal(f.story.active, 'A1');
});

test('A1 never holds the jobs: their offers show while it runs, START steps it aside and the job runs', () => {
  const f = fakeGame();
  const g = f.game;
  g.map.addMarker = () => {};
  g.map.removeMarker = () => {};
  const jobs = createJobs(g);
  assert.ok(g.coldOpen.begin());
  assert.equal(g.coldOpen.running, true);
  const d = jobs.defs.find((q) => q.id === 'taxi');
  place(g, d.start.x, d.start.z, 0, d.start.heading);
  for (let i = 0; i < 30; i++) { step(f); jobs.fixedUpdate(DT); }
  assert.equal(f.story.active, 'A1', 'standing in a job start does not end A1 by itself');
  assert.equal(jobs.offer, 'taxi', 'the job is offered during the cold open');
  assert.equal(jobs.acceptOffer(), true);
  assert.equal(f.story.active, null, 'START stepped A1 aside');
  assert.equal(g.coldOpen.running, false);
  assert.ok(jobs.active, 'the taxi job runs');
  assert.ok(!g.progress.story.done.A1 && f.story.ready('A1'), 'A1 kept for later');
  assert.equal(g.coldOpen.yieldTo(), false, 'nothing to step aside now');
});

test('A1 lap: the first police car is sent up the player\'s own street from behind, and from a block over only when no spot there is free', () => {
  // (2026-12-31: sent to Collins it drove north round the one-way block while the player went
  // south on Ocean Drive, never nearer than 280 ft: a slow player was told "Cops!" and saw none.)
  const run = (behindFree) => {
    const f = fakeGame();
    const g = f.game;
    const asked = [];
    let sent = 0;
    g.police.sendUnit = (x, z) => {
      const v = g.player.vehicle;
      const back = (v.x - x) * Math.cos(v.heading) + (v.z - z) * Math.sin(v.heading), side = -(v.x - x) * Math.sin(v.heading) + (v.z - z) * Math.cos(v.heading);
      const behind = Math.abs(back - COP_BEHIND_M) < 1 && Math.abs(side) < 1;
      asked.push({ behind, t: g.time });
      if (behind && !behindFree) return null;
      sent++;
      return {};
    };
    assert.ok(g.coldOpen.begin());
    const v = g.player.vehicle;
    place(g, v.x, v.z, 15); step(f, 40);
    g.flow.passes += 2; step(f, 2);
    v.air = { on: true, spot: f.slice.rampSpot }; step(f, 2);
    v.air.on = false; step(f, 4);
    assert.equal(f.story.stage.key, 'lap1');
    g.police.heat.level = 1;
    const t0 = g.time;
    step(f, Math.round(6 / DT));
    return { asked, sent, t0 };
  };
  const a = run(true);
  assert.equal(a.sent, 1, 'one car, once');
  assert.equal(a.asked.length, 1);
  assert.equal(a.asked[0].behind, true, `${COP_BEHIND_M} m behind the player, on the player's line`);
  const b = run(false);
  assert.equal(b.sent, 1, 'no spot behind: the car comes from a block over');
  const far = b.asked.filter((q) => !q.behind);
  assert.equal(far.length, 1);
  assert.ok(far[0].t - b.t0 >= COP_BEHIND_S - 0.1, 'only after the spot behind was tried for a while');
  assert.ok(b.asked.every((q) => q.t - b.t0 <= COP_SEND_S + 0.1), 'and never late into the lap');
});

test('A1 stepping aside in the star stage takes back the star it raised', () => {
  const f = fakeGame();
  const g = f.game;
  assert.ok(g.coldOpen.begin());
  const v = g.player.vehicle; // the player's own starter car
  place(g, v.x, v.z, 15); step(f, 40);
  g.flow.passes += 2; step(f, 2);
  v.air = { on: true, spot: f.slice.rampSpot }; step(f, 2);
  v.air.on = false; step(f, 4);
  assert.equal(f.story.stage.key, 'lap1', 'the star comes with the lap');
  g.police.heat.level = 1;
  const st = f.story.placeOf('A1');
  place(g, st.x - 600, st.z - 400, 12);
  step(f, Math.round(5.2 / DT));
  assert.equal(f.story.active, null);
  assert.equal(g.police.heat.level, 0, 'no star left behind');
});

test('A1 SKIP is always on: to the bay, then the end (bronze)', () => {
  const f = fakeGame();
  assert.ok(f.game.coldOpen.begin());
  step(f, 2);
  assert.ok(f.story.skip());
  assert.equal(f.story.stage.key, 'park');
  assert.ok(f.story.skip());
  assert.equal(f.game.progress.story.done.A1, 'bronze');
  // A skipped run pays no car, says how to win it, and a later full run can still pay it.
  assert.ok(!f.game.progress.story.granted.includes(FIRST_KEYS), 'no car for a skipped tutorial');
  assert.ok(f.game.progress.story.granted.includes('safehouse-1'), 'everything else comes as before');
  assert.ok(f.toasts.includes(ODA.replay));
  assert.equal(f.slice.keyCar, null);
});

function finishA1(f) {
  f.game.progress.story.done.A1 = 'silver';
  f.game.progress.story.granted.push('safehouse-1');
  f.game.events.emit('storyDone', {}); // the pins are built again
  step(f, 2);
}
function startAt(f, id) {
  const st = f.story.placeOf(id);
  place(f.game, st.x, st.z, 0, st.heading);
  step(f, 2);
  assert.equal(f.story.offered, id);
  step(f, Math.ceil(4.1 / DT));
  assert.equal(f.story.active, id);
  return st;
}

test('A2: board the van, five hard hits lose the cake, retry at the last door in under 2 s, three drops', () => {
  const f = fakeGame();
  const g = f.game;
  finishA1(f);
  exitCar(g);
  startAt(f, 'A2');
  const van = f.slice.van;
  assert.ok(van && van.spec.id === 'van');
  g.enterVehicle(van); step(f, 2);
  assert.equal(f.story.run.stage, 1);
  const d1 = f.story.stage;
  place(g, d1.x, d1.z, 0); step(f, 2);
  assert.equal(f.story.run.stage, 2, 'first slice');
  const door1 = { x: van.x, z: van.z };
  for (let k = 0; k < CAKE_HITS; k++) { g.events.emit('vehicleImpact', van, 8); step(f, 70); }
  assert.equal(f.got.storyMiss.length, 1);
  assert.equal(f.got.storyMiss[0].reason, A2_DROPS[1].lost);
  step(f, 70);
  assert.equal(f.got.storyRetry.length, 1);
  assert.ok(f.got.storyRetry[0].seconds < 2);
  const v = g.player.vehicle;
  assert.ok(Math.hypot(v.x - door1.x, v.z - door1.z) < 0.5, 'back at the last door');
  assert.equal(f.slice.hits, 0);
  for (const i of [2, 3]) { const s = f.story.stage; place(g, s.x, s.z, 0); step(f, 2); if (i === 2) assert.equal(f.story.run.stage, 3); }
  assert.equal(f.story.active, null);
  assert.ok(g.progress.story.done.A2);
  assert.ok(g.progress.story.granted.includes('car-van'));
});

test('A3: take the sports car, two stars, get away, park at the lift; the sports car is in the bay', () => {
  const f = fakeGame();
  const g = f.game;
  finishA1(f);
  g.progress.story.done.A2 = 'gold';
  g.events.emit('storyDone', {});
  exitCar(g);
  const club = startAt(f, 'A3');
  const car = f.slice.sports;
  assert.ok(car && car.spec.id === 'sports');
  g.enterVehicle(car); step(f, 2);
  assert.equal(f.story.run.stage, 1);
  step(f, 2);
  assert.equal(g.police.heat.points, 1);
  g.police.heat.level = 2; step(f, 60);
  // Wrecked: a miss, back at the wheel outside the club.
  car.wrecked = true; step(f, 2);
  assert.equal(f.got.storyMiss[0].reason, 'Car wrecked. Back at the club');
  step(f, 70);
  const v = g.player.vehicle;
  assert.ok(v !== car && v.spec.id === 'sports' && !v.wrecked, 'a fresh sports car');
  assert.ok(Math.hypot(v.x - club.x, v.z - club.z) < 30, 'at the club');
  g.police.heat.level = 2; step(f, 60);
  place(g, club.x + 400, club.z, 30); step(f, 200);
  assert.equal(f.story.run.stage, 2, 'got away');
  assert.equal(g.police.heat.level, 0);
  const s = f.story.stage;
  place(g, s.x, s.z, 0); step(f, 2);
  assert.ok(g.progress.story.done.A3);
  step(f, 40);
  const bay = f.slice.bayCar, home = f.slice.home;
  assert.ok(bay && bay.spec.id === 'sports' && Math.hypot(bay.x - home.bay.x, bay.z - home.bay.z) < 0.5, 'the sports car in the bay');
});

// The burn-in (docs/BURNIN.md): A3's sports car was made when the mission
// began, 23 m in front of the player, in plain view, in every story run.
test('A3: the sports car stands at the club before the mission, put there while the player is far off', () => {
  const f = fakeGame();
  const g = f.game;
  finishA1(f);
  const st = f.story.placeOf('A3');
  const count = () => g.vehicles.filter((v) => v.spec.id === 'sports').length;
  // Not before A2 is done.
  place(g, st.x + 300, st.z, 0); step(f, 90);
  assert.equal(count(), 0);
  g.progress.story.done.A2 = 'gold';
  g.events.emit('storyDone', {});
  // Near the club nothing appears.
  place(g, st.x + 40, st.z, 0); step(f, 90);
  assert.equal(count(), 0, 'no car appears with the player 40 m away');
  // Far off it is put there, asleep, and only once.
  place(g, st.x + 300, st.z, 0); step(f, 90);
  assert.equal(count(), 1);
  const car = f.slice.sports;
  assert.ok(car && car.asleep && Math.hypot(car.x - st.x, car.z - st.z) < 20, 'at the club');
  step(f, 300);
  assert.equal(count(), 1);
  // The mission takes that car: none is made at the start.
  exitCar(g);
  startAt(f, 'A3');
  assert.equal(f.slice.sports, car);
  assert.equal(count(), 1);
  g.enterVehicle(car); step(f, 2);
  assert.equal(f.story.run.stage, 1);
});
test('A3: a car that was moved from the club before the mission is put back at the start', () => {
  const f = fakeGame();
  const g = f.game;
  finishA1(f);
  g.progress.story.done.A2 = 'gold';
  g.events.emit('storyDone', {});
  const st = f.story.placeOf('A3');
  place(g, st.x + 300, st.z, 0); step(f, 90);
  const car = f.slice.sports;
  assert.ok(car);
  car.x += 80; // pushed down the street
  exitCar(g);
  startAt(f, 'A3');
  const now = f.slice.sports;
  assert.ok(now && now !== car && Math.hypot(now.x - st.x, now.z - st.z) < 20, 'a car at the club');
  assert.ok(car.removed, 'the strayed one is gone');
});

test('getaway lap: three gates on the road, right turns only, about 1.8 km, and its one-lane streets are kept free of traffic', () => {
  const lap = lapPlace(city), ramp = rampPlace(city), home = homePlace(city);
  assert.ok(lap && lap.zones.length === 3);
  for (const q of [lap.a, lap.b, lap.c]) assert.ok(inCrop(q) && city.onRoad(q.x, q.z) && !city.inBuilding(q.x, q.z), 'a gate on the road');
  assert.ok(LAP_R >= 12, 'a gate is wide enough to drive through at speed');
  // The GPS's own way round: from the landing to gate a, to gate b, to the ramp, to the bay.
  const router = createRouter(city);
  const legs = [];
  let from = { x: ramp.x + Math.cos(ramp.heading) * 30, z: ramp.z + Math.sin(ramp.heading) * 30 }, heading = ramp.heading, total = 0;
  for (const to of [lap.a, lap.b, lap.c, ramp, home.bay]) {
    const r = createRoute();
    router.search(from.x, from.z, heading, to.x, to.z, r);
    assert.ok(r.ok && !r.partial, 'a way to every gate');
    for (let i = 0; i < r.turnCount; i++) { const k = r.turns[i].kind; if (k !== 'depart' && k !== 'arrive') legs.push(k); }
    heading = Math.atan2(r.z[r.n - 1] - r.z[r.n - 2], r.x[r.n - 1] - r.x[r.n - 2]);
    total += r.length;
    from = to;
  }
  assert.deepEqual(legs, ['right', 'right', 'right', 'right'], 'four right turns, nothing else: ' + legs.join(' '));
  assert.ok(total > 1500 && total < 2200, 'about 1.8 km: ' + Math.round(total));
  // Kept free: the ramp's lane, the bay's lane, the start; not Collins Avenue (the traffic to weave through).
  const st = city.spawn;
  assert.ok(inZones(ramp.x, ramp.z, lap.zones) && inZones(home.bay.x, home.bay.z, lap.zones) && inZones(st.x, st.z, lap.zones));
  assert.ok(inZones(lap.a.x, lap.a.z, lap.zones) && inZones(lap.c.x, lap.c.z, lap.zones) && !inZones(lap.b.x, lap.b.z, lap.zones), 'Collins keeps its traffic');
});

test('traffic keepOff: no car is put down in a kept-off place, one that drives in goes while unseen, and the rule lifts', () => {
  const f = fakeGame();
  const g = f.game;
  assert.ok(g.coldOpen.begin());
  assert.equal(typeof f.kept, 'function', 'A1 sets the rule as it starts');
  const ramp = rampPlace(city);
  assert.ok(f.kept(ramp.x, ramp.z) && !f.kept(ramp.x - 400, ramp.z));
  assert.ok(f.story.skip() && f.story.skip());
  assert.equal(f.kept, null, 'and lifts it at the end');
});
