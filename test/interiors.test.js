// D2 walk-in places: where the doors are, the rooms as closed pocket worlds,
// and the system's rules (enter, counter, buy, leave) without a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { planFronts } from '../src/world/sbfronts.js';
import { planPlaces, walkReach, PLACE_MAX_M } from '../src/world/sbplaces.js';
import {
  ROOMS, roomLayout, fillPocket, toWorld, toLocal, headingIn, inRoom, leaving, clampInside, DOOR_HALF, WALL_T, ARRIVE_V, LEAVE_V,
} from '../src/world/interiors.js';
import { createCollisionWorld, fillCollision, attachLotCollision } from '../src/world/collision.js';
import { createRng } from '../src/core/rng.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress, sanitizeProgress } from '../src/core/save.js';
import { createWalker, stepWalker } from '../src/entities/onfoot.js';
import { createInteriors } from '../src/systems/interiors.js';
import { SHOPS, SHOP_IDS, CAR_PAINTS } from '../src/core/shopstock.js';
import { PRICES, balance, owns } from '../src/core/wallet.js';
import { buildSession, garageAdd, GARAGE_MAX } from '../src/core/garage.js';
import { createFakeAds } from '../src/core/rewarded.js';
import { createWallet } from '../src/systems/wallet.js';
const FUND = 1000000; // points a player has earned (a new wallet holds none since the launch plan)

const city = regionCity('south-beach');
city.fronts = planFronts(city);
const places = planPlaces(city);
const FRAME = { ox: 100, oz: -40, tx: 0.19, tz: -0.98, nx: 0.98, nz: 0.19 };
const fl = Math.hypot(FRAME.tx, FRAME.tz);
FRAME.tx /= fl; FRAME.tz /= fl; FRAME.nx = -FRAME.tz; FRAME.nz = FRAME.tx;

test('places: three doors on Ocean Drive near the start, on real fronts with invented names', () => {
  assert.deepEqual(places.map((p) => p.id), SHOP_IDS);
  assert.equal(new Set(places.map((p) => p.front)).size, 3);
  for (const p of places) {
    const f = city.fronts[p.front];
    assert.equal(f.real, false, p.id + ' took a real venue');
    assert.ok(Math.hypot(p.door.x - city.spawn.x, p.door.z - city.spawn.z) <= PLACE_MAX_M);
    // the door spot is on the street side, outside every building; the room is behind the face
    assert.equal(city.inBuilding(p.door.x, p.door.z), false, p.id + ' door is inside a building');
    const l = toLocal(p.frame, p.door.x, p.door.z);
    assert.ok(Math.abs(l.u) < 1e-6 && l.v < -0.5);
    assert.ok(Number.isFinite(p.car.heading));
    // the car spot is in front of the door, past the curb
    assert.ok(toLocal(p.frame, p.car.x, p.car.z).v < -f.gap);
  }
  // the widest of the three fronts is the showroom
  const ws = places.map((p) => city.fronts[p.front].w);
  assert.equal(ws[0], Math.max(...ws));
  assert.deepEqual(planPlaces(regionCity('south-beach')).map((p) => p.front), places.map((p) => p.front));
  assert.deepEqual(planPlaces(null), []);
  assert.deepEqual(planPlaces({ spawn: { x: 0, z: 0 }, fronts: [] }), []);
});

test('places: with the street collision every door is one a walker reaches from the sidewalk', () => {
  const col = createCollisionWorld();
  fillCollision(city, col);
  attachLotCollision(city, col);
  const reach = walkReach(col);
  const open = planPlaces(city, reach);
  assert.deepEqual(open.map((p) => p.id), SHOP_IDS);
  for (const p of open) {
    const f = city.fronts[p.front];
    assert.equal(f.real, false);
    assert.ok(reach(p.frame.ox + f.nx * (f.gap - 0.9), p.frame.oz + f.nz * (f.gap - 0.9), p.door.x, p.door.z), p.id + ': the door cannot be walked to');
  }
  // a front that cannot be walked to (a hedge in the way) is passed over
  const shut = places[0].door;
  const round = planPlaces(city, (x0, z0, x1, z1) => Math.hypot(x1 - shut.x, z1 - shut.z) > 1 && reach(x0, z0, x1, z1));
  assert.equal(round.length, 3);
  assert.ok(!round.some((p) => p.front === places[0].front));
  // a street where nothing can be walked to has no places
  assert.deepEqual(planPlaces(city, () => false), []);
});

test('rooms: frame round trip, small build, counter reachable from the door', () => {
  const w = toWorld(FRAME, 2.5, 4);
  const l = toLocal(FRAME, w.x, w.z);
  assert.ok(Math.abs(l.u - 2.5) < 1e-9 && Math.abs(l.v - 4) < 1e-9);
  for (const id of Object.keys(ROOMS)) {
    const L = roomLayout(id);
    assert.ok(L.boxes.length <= 80, id + ' has ' + L.boxes.length + ' boxes');
    assert.ok(new Set(L.boxes.map((b) => b.color)).size <= 24, id + ' colors'); // one draw per color
    const col = fillPocket(createCollisionWorld(), L, FRAME);
    const a = toWorld(FRAME, 0, ARRIVE_V), c = toWorld(FRAME, L.customer.u, L.customer.v);
    assert.equal(col.resolveCircle(a.x, a.z, 0.35).hit, false, id + ' arrival spot is in a solid');
    assert.equal(col.resolveCircle(c.x, c.z, 0.35).hit, false, id + ' customer spot is in a solid');
    assert.ok(col.lineClear(a.x, a.z, c.x, c.z), id + ' counter is not in a straight walk from the door');
    assert.ok(inRoom(L, L.customer.u, L.customer.v, 0.35) && inRoom(L, L.clerk.u, L.clerk.v, 0.3));
    assert.ok(L.clerk.v > L.counter.v && L.customer.v < L.counter.v);
    for (const b of L.boxes) for (const k of ['u', 'v', 'y', 'su', 'sv', 'sy']) assert.ok(Number.isFinite(b[k]), id);
  }
  assert.equal(roomLayout('nowhere'), null);
  assert.ok(roomLayout('showroom').display);
  assert.equal(roomLayout('clothing').figures.length, 3);
});

test('rooms: closed. 500 random pushes never leave through a wall', () => {
  for (const id of Object.keys(ROOMS)) {
    const L = roomLayout(id);
    const world = { collision: fillPocket(createCollisionWorld(), L, FRAME), city: null, crafts: [] };
    const rng = createRng(77);
    const s = toWorld(FRAME, 0, ARRIVE_V);
    const w = createWalker(s.x, s.z, headingIn(FRAME));
    const input = { moveX: 0, moveY: 1, sprint: true, held: () => false, consume: () => false, axis: () => 0 };
    let minV = 9, left = 0;
    for (let push = 0; push < 500; push++) {
      w.heading = rng.next() * Math.PI * 2;
      for (let k = 0; k < 40; k++) stepWalker(w, input, 1 / 60, world, w.heading);
      const l = toLocal(FRAME, w.x, w.z);
      minV = Math.min(minV, l.v);
      if (leaving(L, l.u, l.v)) {
        // the doorway: the game takes the player out here; in this test they step back in
        left++;
        assert.ok(Math.abs(l.u) <= DOOR_HALF + 0.2);
        w.x = s.x; w.z = s.z;
        continue;
      }
      // inside the walls, or standing in the door opening
      assert.ok(inRoom(L, l.u, l.v, 0.3) || (Math.abs(l.u) <= DOOR_HALF + 0.2 && l.v >= LEAVE_V), `${id} push ${push}: out at u ${l.u.toFixed(2)} v ${l.v.toFixed(2)}`);
    }
    assert.ok(left > 0, id + ': the door was never reached');
    assert.ok(minV > -1, id + ': walked out past the doorway');
  }
  const c = clampInside(roomLayout('gear'), { u: 99, v: -5, y: 40 });
  assert.ok(c.u < 4 && c.v > WALL_T && c.y < 3.2 && LEAVE_V < ARRIVE_V);
});

function fake() {
  const events = createEvents();
  const sp = places[0].door;
  const game = {
    city, events,
    progress: (() => { const p = defaultProgress(); p.wallet.grant = FUND; return p; })(),
    hud: { toasts: [], toast(t) { this.toasts.push(t); } },
    player: { x: sp.x, z: sp.z, y: 0, heading: 0, vehicle: null, mode: 'foot', wanted: 0, walker: createWalker(sp.x + 30, sp.z, 0) },
    vehicles: [], garage: [],
    addVehicle(v) { game.vehicles.push(v); return v; },
    removeVehicle(v) { v.removed = true; game.vehicles.splice(game.vehicles.indexOf(v), 1); },
  };
  game.dressed = [];
  createInteriors(game, null, { dress: (look) => game.dressed.push(look) });
  return game;
}
const put = (g, x, z) => { const w = g.player.walker; w.x = w.px = x; w.z = w.pz = z; };

test('system: door prompt, enter, counter prompt, buy a car, walk out', () => {
  const g = fake(), it = g.interiors, w = g.player.walker;
  let saves = 0, bought = [];
  g.events.on('progress', () => { saves++; });
  g.events.on('bought', (k, price) => bought.push([k, price]));
  it.fixedUpdate();
  assert.equal(it.prompt, null);
  assert.equal(it.use(), false); // nothing in reach: ENTER is left to the cars
  const pl = it.places[0];
  put(g, pl.door.x + 0.5, pl.door.z);
  it.fixedUpdate();
  assert.equal(it.prompt, 'Tap ENTER: ' + SHOPS.showroom.name);
  // a wanted level keeps the door shut
  g.player.wanted = 2;
  assert.equal(it.use(), true);
  assert.equal(it.inside, '');
  assert.match(g.hud.toasts.at(-1), /Lose the police/);
  g.player.wanted = 0;
  assert.equal(it.use(), true);
  assert.equal(it.inside, 'showroom');
  assert.equal(g.hud.toasts.at(-1), SHOPS.showroom.greeting);
  assert.ok(it.world && it.world.collision && it.world.city === null);
  let l = it.local();
  assert.ok(Math.abs(l.u) < 1e-6 && Math.abs(l.v - ARRIVE_V) < 1e-6);
  // a save made inside stores the street door
  const s = buildSession(it.streetPlace(g.player), null, [], 'south-beach');
  assert.equal(s.mode, 'foot');
  assert.ok(Math.hypot(s.x - pl.door.x, s.z - pl.door.z) < 0.02);
  it.fixedUpdate();
  assert.equal(it.prompt, null);
  assert.equal(it.use(), false);
  const c = toWorld(pl.frame, it.layout.customer.u, it.layout.customer.v);
  put(g, c.x, c.z);
  it.fixedUpdate();
  assert.equal(it.prompt, SHOPS.showroom.counter);
  // buy the cheapest car in a paint: exact price, a car at the curb, in the garage list
  const r = it.buyCar('compact', 5);
  assert.equal(r.result, 'ok');
  assert.equal(balance(g.progress.wallet, 0), FUND - PRICES['car-compact']);
  assert.deepEqual(bought, [['car-compact', PRICES['car-compact']]]);
  assert.ok(saves >= 1);
  assert.equal(g.vehicles.length, 1);
  const v = g.vehicles[0];
  assert.equal(v.spec.id, 'compact');
  assert.equal(v.color, CAR_PAINTS[5][1]);
  assert.ok(Math.hypot(v.x - pl.car.x, v.z - pl.car.z) < 25);
  assert.equal(g.garage.length, 1);
  assert.deepEqual([g.garage[0].spec, g.garage[0].color, g.garage[0].vehicle], ['compact', CAR_PAINTS[5][1], v]);
  // again in another color: no charge, the untouched first car makes room
  const again = it.buyCar('compact', 1);
  assert.equal(again.charged, 0);
  assert.equal(g.vehicles.length, 1);
  assert.equal(g.vehicles[0].color, CAR_PAINTS[1][1]);
  assert.equal(g.garage.length, 1);
  assert.equal(balance(g.progress.wallet, 0), FUND - PRICES['car-compact']);
  // the save keeps the purchase
  const back = sanitizeProgress(JSON.parse(JSON.stringify(g.progress)));
  assert.ok(owns(back.wallet, 'car-compact'));
  // walk out through the door: back on the street at the door, the room gone
  const d = toWorld(pl.frame, 0, 0.3);
  put(g, d.x, d.z);
  it.fixedUpdate();
  assert.equal(it.inside, '');
  assert.equal(it.world, null);
  assert.ok(Math.hypot(w.x - pl.door.x, w.z - pl.door.z) < 1e-6);
  it.fixedUpdate();
  assert.equal(it.prompt, 'Tap ENTER: ' + SHOPS.showroom.name);
});

test('system: clothes are tried on, bought, kept; a respawn elsewhere closes the room', () => {
  const g = fake(), it = g.interiors;
  it.fixedUpdate();
  assert.equal(it.outfit, 'street');
  assert.equal(it.enter('clothing'), true);
  it.pick('night'); // tried on
  assert.equal(g.dressed.at(-1).shirt, 0x16181d);
  const r = it.buyOutfit('night');
  assert.deepEqual([r.result, r.charged], ['ok', PRICES['outfit-night']]);
  assert.equal(it.outfit, 'night');
  it.pick('gala'); // tried on, not bought
  // taken away by a respawn: the room closes and the player is not moved again
  put(g, city.spawn.x, city.spawn.z);
  it.fixedUpdate();
  assert.equal(it.inside, '');
  assert.ok(Math.hypot(g.player.walker.x - city.spawn.x, g.player.walker.z - city.spawn.z) < 1e-6);
  assert.equal(g.dressed.at(-1).shirt, 0x16181d); // back in what is owned
  const back = sanitizeProgress(JSON.parse(JSON.stringify(g.progress)));
  assert.equal(back.wallet.outfit, 'night');
  // the gear shop has no panel of its own: the wallet's Shop is the one buy flow
  let opened = 0;
  g.wallet = { openShop() { opened++; return true; } };
  it.enter('gear');
  assert.equal(it.openPanel(), true);
  assert.equal(opened, 1);
  assert.equal(it.armorSold, false);
});

// ---- review of 0.16.0, findings 4 to 6 ----
function inShowroom() {
  const g = fake(), it = g.interiors;
  const pl = it.places.find((x) => x.id === 'showroom');
  put(g, pl.door.x + 0.5, pl.door.z);
  it.fixedUpdate();
  assert.equal(it.use(), true);
  return { g, it, pl };
}

test('system: DELIVER of an owned car moves its one garage record, however often and wherever the car went', () => {
  const { g, it } = inShowroom();
  // Other cars in the garage list, far away: none may be pushed out.
  for (let i = 0; i < GARAGE_MAX - 1; i++) garageAdd(g.garage, { spec: 'sedan', color: 0x101010 + i, health: 1, x: 5000 + i * 20, z: 5000, heading: 0 });
  const others = g.garage.slice();
  assert.equal(it.buyCar('compact', 2).result, 'ok');
  assert.equal(g.garage.length, GARAGE_MAX);
  let car = it.lastCar;
  for (let k = 0; k < 6; k++) {
    // The car was driven off and left somewhere else.
    car.x += 300 + k; car.shopFresh = false;
    g.garage[0].x = car.x;
    const r = it.buyCar('compact', k % 3);
    assert.equal(r.charged, 0);
    assert.ok(r.vehicle && r.vehicle !== car);
    assert.ok(car.removed, 'the old one is taken away');
    car = r.vehicle;
    assert.equal(g.garage.filter((e) => e.spec === 'compact').length, 1, 'one record');
    assert.equal(g.garage[0].vehicle, car);
    assert.equal(g.vehicles.filter((v) => v.spec.id === 'compact').length, 1);
    for (const o of others) assert.ok(g.garage.includes(o), 'no other car fell out of the list');
  }
});

test('system: no room at the curb: nothing is spawned, the old car stays and the player is told', () => {
  const { g, it, pl } = inShowroom();
  assert.equal(it.buyCar('compact', 2).result, 'ok');
  const car = it.lastCar;
  car.x += 400; car.shopFresh = false;
  g.garage[0].x = car.x;
  // A wall of cars along the whole curb.
  for (let off = -40; off <= 40; off += 4) g.vehicles.push({ x: pl.car.x + pl.frame.tx * off, z: pl.car.z + pl.frame.tz * off, spec: { id: 'van' } });
  const n = g.vehicles.length, rec = g.garage[0];
  const r = it.buyCar('compact', 1);
  assert.equal(r.vehicle, null);
  assert.equal(g.vehicles.length, n);
  assert.ok(!car.removed && g.garage[0] === rec && g.garage.length === 1);
  assert.match(g.hud.toasts.at(-1), /No room outside, try again/);
  // A first purchase with no room: paid, owned, and DELIVER is offered again.
  const b = it.buyCar('midsize', 0);
  assert.equal(b.result, 'ok');
  assert.equal(b.vehicle, null);
  assert.match(g.hud.toasts.at(-1), /No room outside/);
  assert.ok(owns(g.progress.wallet, 'car-midsize'));
});

test('system: the pause key closes an open shop panel instead of running the game behind it', () => {
  const g = fake(), it = g.interiors;
  assert.equal(it.pauseKey(), false, 'no panel: the key is the game\'s');
  let closed = 0;
  g.wallet = { open: true, closeShop() { closed++; this.open = false; } };
  assert.equal(it.pauseKey(), true);
  assert.equal(closed, 1);
  assert.equal(it.pauseKey(), false);
});

test('system: the pause key with the showroom panel open: the panel closes and gives the pause back', () => {
  const g = fake();
  let shown = false;
  createInteriors(g, null, { dress() {}, createPanel: () => ({ show() { shown = true; }, hide() { shown = false; } }) });
  const it = g.interiors;
  const pl = it.places.find((x) => x.id === 'showroom');
  put(g, pl.door.x + 0.5, pl.door.z);
  it.fixedUpdate();
  it.use();
  g.paused = false;
  assert.equal(it.openPanel(), true);
  assert.ok(shown && it.panelOpen && g.paused === true);
  assert.equal(it.pauseKey(), true);
  assert.ok(!shown && !it.panelOpen);
  assert.equal(g.paused, false, 'the panel owned the pause; the key did not flip it under the panel');
});

test('system: the clean shop HUD is shown inside, told where the player stands, and its EXIT leaves', () => {
  const g = fake();
  const calls = [];
  let handlers = null;
  createInteriors(g, null, {
    dress() {},
    createHud(root, h) { handlers = h; return { show(s) { calls.push(['show', s.name, s.counter]); }, hide() { calls.push(['hide']); }, place() {} }; },
  });
  const it = g.interiors;
  assert.equal(it.hud, null, 'no HUD before the first door');
  assert.equal(it.enter('gear'), true);
  assert.deepEqual(calls.at(-1), ['show', SHOPS.gear.name, SHOPS.gear.counter]);
  assert.equal(typeof handlers.onLeave, 'function');
  const pl = it.places.find((x) => x.id === 'gear');
  handlers.onLeave();
  assert.equal(it.inside, '');
  assert.deepEqual(calls.at(-1), ['hide']);
  assert.ok(Math.hypot(g.player.walker.x - pl.door.x, g.player.walker.z - pl.door.z) < 1e-6, 'EXIT puts the player at the street door');
  // the HUD is made once and shown again at the next door
  it.enter('clothing');
  assert.deepEqual(calls.at(-1), ['show', SHOPS.clothing.name, SHOPS.clothing.counter]);
  assert.equal(calls.filter((c) => c[0] === 'show').length, 2);
});

// QA driver, content seed 201: RESPAWN inside the clothing shop left the player in the room.
// A spot search from inside a room can land within the room's reach (it does from the
// showroom counter here), so the room stays. game.respawnPlayer now leaves the room first.
test('system: a respawn from inside a shop ends outside it, with the room closed', async () => {
  const { findRespawnSpot } = await import('../src/core/respawn.js');
  const col = createCollisionWorld();
  fillCollision(city, col);
  const spot = { x: 0, z: 0, ok: false }, trapped = [];
  for (const id of SHOP_IDS) {
    const g = fake(), it = g.interiors, pl = it.places.find((x) => x.id === id);
    put(g, pl.door.x + 0.5, pl.door.z);
    it.fixedUpdate();
    assert.equal(it.use(), true);
    assert.equal(it.inside, id);
    // What the game used to do: search from where the player stands in the room (at the counter).
    const w = g.player.walker, c = roomLayout(id).customer, at = toWorld(pl.frame, c.u, c.v);
    put(g, at.x, at.z);
    findRespawnSpot(city, col, w.x, w.z, 'foot', spot);
    const naive = { ...spot };
    // What it does now: out of the door, then search from the street.
    assert.equal(it.leave(true), true);
    findRespawnSpot(city, col, g.player.x, g.player.z, 'foot', spot);
    assert.ok(spot.ok, id + ': no spot from the door');
    put(g, spot.x, spot.z);
    it.fixedUpdate();
    assert.equal(it.inside, '', id + ': the room stayed after the respawn');
    assert.equal(it.world, null);
    if (naive.ok) {
      const l = toLocal(pl.frame, naive.x, naive.z);
      trapped.push(id + ':' + inRoom(roomLayout(id), l.u, l.v, -2.5));
    }
  }
  // The old order (search from inside the room) lands within a room's reach for some shop.
  assert.ok(trapped.some((t) => t.endsWith(':true')), trapped.join(' '));
});

// Owner request 2026-12-22: change and skin the character. The clothing shop opens the wardrobe screen.
test('system: the wardrobe screen tries on, buys with points or an optional video, and changes hair and build for free', async () => {
  const g = fake();
  const dressed = [];
  let view = null, shown = false;
  createInteriors(g, null, {
    dress: (look) => dressed.push(look),
    createWardrobe: () => ({ show(v) { view = v; shown = true; }, hide() { shown = false; } }),
  });
  const it = g.interiors;
  let saves = 0;
  g.events.on('progress', () => saves++);
  it.fixedUpdate();
  it.enter('clothing');
  const hd = g.player.walker.heading;
  assert.equal(it.openPanel(), true);
  assert.ok(shown && it.looksOpen && it.panelOpen && g.paused === true);
  assert.equal(view.tab, 'outfits');
  assert.equal(view.video, null, 'no video where none can play');
  // An outfit to buy is tried on, not worn; closing puts the owned clothes back.
  it.looks.onPick('outfit', 'tiedye');
  assert.equal(dressed.at(-1).shirt, 0x19c3c0);
  assert.equal(it.outfit, 'street');
  assert.equal(view.action.show, true);
  assert.equal(it.pauseKey(), true);
  assert.ok(!shown && !it.looksOpen && g.paused === false);
  assert.equal(dressed.at(-1).shirt, 0xff5e5b);
  assert.equal(g.player.walker.heading, hd, 'the player faces the counter again');
  // Hair and build: free, on at once, saved, and kept under every outfit.
  it.openPanel();
  it.looks.onTab('hair');
  assert.deepEqual(view.groups.map((x) => x.id), ['style', 'hair']);
  it.looks.onPick('style', 'afro');
  it.looks.onPick('hair', 'blonde');
  it.looks.onTab('body');
  it.looks.onPick('build', 'athletic');
  assert.deepEqual(g.progress.wallet.body, { skin: 'tone4', hair: 'blonde', style: 'afro', build: 'athletic' });
  assert.deepEqual([dressed.at(-1).hairStyle, dressed.at(-1).hair, dressed.at(-1).build], ['afro', 0xd8b56a, 0.9]);
  assert.equal(saves, 3);
  assert.equal(g.progress.wallet.spent, 0, 'the body is never charged');
  // A dyed color: tried on, bought with points, worn.
  it.looks.onTab('hair');
  it.looks.onPick('hair', 'teal');
  assert.equal(dressed.at(-1).hair, 0x19c3c0);
  assert.equal(g.progress.wallet.body.hair, 'blonde');
  it.looks.onAction();
  assert.equal(g.progress.wallet.body.hair, 'teal');
  assert.equal(g.progress.wallet.spent, PRICES['hair-teal']);
  assert.equal(view.action.show, false);
  // An optional video (a test provider): one of two counts, the second opens the outfit and it goes on.
  g.ads = createFakeAds();
  g.adDay = () => 100;
  createWallet(g);
  it.looks.onTab('outfits');
  it.looks.onPick('outfit', 'varsity');
  assert.deepEqual(view.video, { have: 0, need: 2 });
  const spent = g.progress.wallet.spent;
  it.looks.onVideo();
  await new Promise((ok) => setTimeout(ok, 0));
  assert.deepEqual(view.video, { have: 1, need: 2 });
  assert.equal(it.outfit, 'street');
  it.looks.onVideo();
  await new Promise((ok) => setTimeout(ok, 0));
  assert.equal(it.outfit, 'varsity');
  assert.equal(dressed.at(-1).shirt, 0x2b1550);
  assert.equal(dressed.at(-1).hair, 0x19c3c0, 'the hair color stays under the new clothes');
  assert.equal(dressed.at(-1).gear, 'varsity');
  assert.equal(g.progress.wallet.spent, spent, 'a video charges no points');
  assert.equal(g.ads.shown.length, 2);
  // A video closed early counts nothing; the testing profile is never shown one.
  g.ads = createFakeAds(['canceled']);
  it.looks.onPick('outfit', 'rodeo');
  it.looks.onVideo();
  await new Promise((ok) => setTimeout(ok, 0));
  assert.equal(g.progress.ads.unlock['outfit-rodeo'], undefined);
  assert.equal(it.outfit, 'varsity');
  g.testMode = true;
  it.looks.onPick('outfit', 'rodeo');
  assert.equal(view.video, null);
  g.testMode = false;
  // Everything survives a save and a load.
  it.pauseKey();
  const back = sanitizeProgress(JSON.parse(JSON.stringify(g.progress)));
  assert.equal(back.wallet.outfit, 'varsity');
  assert.deepEqual(back.wallet.body, { skin: 'tone4', hair: 'teal', style: 'afro', build: 'athletic' });
  assert.equal(back.ads.unlock['outfit-varsity'], 2);
});

test('system: the room light holds steady when the Low setting folds sky light into it every frame (the fitting room went white)', () => {
  const g = fake(), it = g.interiors;
  const col = () => ({ r: 0, g: 0, b: 0, setRGB(r, gg, b) { this.r = r; this.g = gg; this.b = b; } });
  const hemi = { intensity: 0.35, color: col(), groundColor: col() };
  g.lights = { hemi };
  const pl = it.places.find((x) => x.id === 'clothing');
  put(g, pl.door.x + 0.5, pl.door.z);
  it.fixedUpdate();
  it.use();
  assert.equal(it.inside, 'clothing');
  // render/graphics.js lowEnvFrame: own strength + the map's light, taken afresh whenever the light was touched
  let seen = [];
  for (let f = 0; f < 300; f++) {
    hemi.intensity += 0.75;
    hemi.color.setRGB(0.7, 0.8, 0.9);
    it.render(0, 1 / 60);
    seen.push(hemi.intensity);
  }
  assert.ok(Math.max(...seen) < 3, 'strength stayed bounded, got up to ' + Math.max(...seen));
  assert.equal(seen[299], seen[0], 'the same light on frame 300 as on frame 1');
});
