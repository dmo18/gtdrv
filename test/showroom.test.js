// Coral Motors after the 2026-12-21 revamp (D: "you see a different kind of
// car"): the car in the picture, on the turntable, at the door and in Tuning
// is one car, and the room modeled in Blender keeps the room's budget.
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { planFronts } from '../src/world/sbfronts.js';
import { roomLayout, toWorld, WALL_T } from '../src/world/interiors.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';
import { createWalker } from '../src/entities/onfoot.js';
import { createVehicle, VEHICLE_SPECS } from '../src/entities/vehicle.js';
import { createInteriors } from '../src/systems/interiors.js';
import { createCustom } from '../src/systems/custom.js';
import { createTuning } from '../src/systems/tuning.js';
import { CAR_IDS, CAR_PAINTS } from '../src/core/shopstock.js';
import { paintCode, codeRgb } from '../src/core/custom.js';
import { buildRoomGeometry, loadRoomModel, ROOM_TRIANGLES_MAX } from '../src/render/interiormesh.js';

const city = regionCity('south-beach');
city.fronts = planFronts(city);

/** A player inside Coral Motors, with a room and a panel that write down what they are asked to show. */
function shop(owned = []) {
  const events = createEvents(), progress = defaultProgress();
  progress.wallet.grant = 1e6;
  const game = {
    city, events, progress, scene: { add() {}, remove() {} }, paused: false,
    hud: { toast() {} },
    player: { x: 0, z: 0, y: 0, heading: 0, vehicle: null, mode: 'foot', wanted: 0, walker: createWalker(city.spawn.x, city.spawn.z, 0) },
    vehicles: [], garage: [],
    addVehicle(v) { game.vehicles.push(v); return v; },
    removeVehicle(v) { v.removed = true; game.vehicles.splice(game.vehicles.indexOf(v), 1); },
  };
  game.custom = createCustom(game);
  game.tuning = createTuning(game);
  const seen = { car: null, view: null, info: null, handlers: null };
  createInteriors(game, null, {
    dress() {},
    createPanel(root, h) { seen.handlers = h; return { show(v, s, info) { seen.view = v; seen.info = info; }, hide() {} }; },
    createMesh: () => ({
      group: {}, stats: { triangles: 0, draws: 0 }, counterPoint: { x: 0, y: 1, z: 0 },
      setCar(id, color, dress, key) { seen.car = { id, color, key: key || '' }; return true; }, update() {}, dispose() {},
    }),
  });
  for (const id of owned) game.interiors.buyCar(id, 0);
  game.interiors.enter('showroom');
  return { game, it: game.interiors, seen };
}

test('an owned car is shown as the player has it, a car on sale in the picked paint', () => {
  const { it, seen, game } = shop(['compact', 'sedan']);
  assert.ok(it.openPanel());
  const own = game.garage.find((e) => e.spec === 'sedan');
  own.color = 0x123456;
  if (own.vehicle) own.vehicle.color = 0x123456;
  it.pick('sports');
  it.pickPaint(6);
  assert.equal(codeRgb(seen.car.color), CAR_PAINTS[6][1]);
  it.pick('sedan');
  assert.deepEqual([seen.car.id, seen.car.color], ['sedan', 0x123456], 'its own color, not the paint picked for another car');
});

test('paint on an owned car goes on that car, and the marked paint is the one it wears', () => {
  const { it, seen, game } = shop(['compact', 'sedan']);
  it.openPanel();
  it.pick('sedan');
  it.pickPaint(8);
  assert.equal(game.custom.lookFor('sedan').paint, 8);
  assert.equal(game.custom.lookFor('compact').paint, -1, 'the other car keeps its own');
  assert.notEqual(seen.car.key, '', 'the turntable car is dressed in it');
  const key = seen.car.key;
  it.pick('compact');
  assert.notEqual(seen.car.key, key);
  it.pick('sedan');
  assert.equal(seen.car.key, key, 'and it is still on after a look at another car');
});

test('a car bought in a paint arrives in it even when its class wore another look', () => {
  const { it, game } = shop();
  game.custom.set('compact', 'paint', 2);
  const r = it.buyCar('compact', 5);
  assert.equal(r.result, 'ok');
  assert.equal(codeRgb(r.vehicle.color), CAR_PAINTS[5][1]);
  assert.equal(game.custom.lookFor('compact').paint, 5, 'getting in does not paint it back');
  // brought to the door again later: still the look it wears
  game.custom.set('compact', 'paint', 9);
  assert.equal(it.buyCar('compact', 5).vehicle.color, paintCode(CAR_PAINTS[9][1], game.custom.lookFor('compact').finish, game.custom.lookFor('compact').decal));
});

test('Tune names a car and opens that one, never another', () => {
  const { it, seen, game } = shop(['compact', 'sedan']);
  const asked = [];
  game.tuning.open = (from, pick) => { asked.push([from, pick && pick.specId]); return true; };
  it.openPanel();
  it.pick('sedan');
  assert.equal(seen.info.tune, VEHICLE_SPECS.sedan.label);
  seen.handlers.onTune();
  assert.deepEqual(asked, [['showroom', 'sedan']]);
  // a car not owned yet has no Tune button to press
  it.openPanel();
  it.pick('sports');
  assert.equal(seen.info.tune, '');
  seen.handlers.onTune();
  assert.equal(asked.length, 1);
  // on the grid it is the car the player came in
  const v = createVehicle('compact', 0, 0, 0);
  game.player.vehicle = v; game.events.emit('enter', v); game.player.vehicle = null;
  it.back();
  assert.equal(seen.info.tune, VEHICLE_SPECS.compact.label);
});

test('ENTER beside the turntable opens the car that stands on it', () => {
  const { it, seen, game } = shop();
  const L = it.layout, p = toWorld(it.places.find((x) => x.id === 'showroom').frame, L.display.u, L.display.v - 3.2), w = game.player.walker;
  w.x = w.px = p.x; w.z = w.pz = p.z;
  it.fixedUpdate();
  assert.equal(it.prompt, 'Tap ENTER: ' + VEHICLE_SPECS[seen.car.id].label);
  assert.equal(it.use(), true);
  assert.equal(seen.view.card.id, seen.car.id);
});

test('the modeled room: in budget by day and night, inside its walls, every front face lit', async () => {
  assert.equal(await loadRoomModel('showroom'), true);
  assert.equal(await loadRoomModel('gear'), false, 'the other shops are drawn by the game');
  const L = roomLayout('showroom');
  const sum = [0, 0];
  for (const night of [0, 1]) {
    const g = buildRoomGeometry(L, night);
    assert.equal(g.modeled, true);
    const tris = g.litTriangles + g.glowTriangles;
    assert.ok(tris > 6000 && tris <= ROOM_TRIANGLES_MAX, tris + ' triangles');
    const p = g.lit.attributes.position.array, c = g.lit.attributes.color.array;
    for (let i = 0; i < p.length; i += 3) {
      assert.ok(Math.abs(p[i]) <= L.w / 2 + 0.25 && p[i + 1] >= -L.well.depth - 1e-6 && p[i + 1] <= L.h + 0.11 && -p[i + 2] >= -WALL_T && -p[i + 2] <= L.d + 0.25, 'a corner outside the room');
    }
    for (let i = 0; i < c.length; i++) { assert.ok(c[i] >= 0 && c[i] <= 1.6); sum[night] += c[i]; }
  }
  assert.ok(sum[1] < sum[0], 'the night room is the darker one');
});

test('every car the shop sells can be shown', () => {
  const { it, seen } = shop();
  it.openPanel();
  for (const id of CAR_IDS) { it.pick(id); assert.equal(seen.car.id, id); }
});

test('in Tuning the room car is turned by hand, all the way round, and stands still otherwise', () => {
  const { it, seen, game } = shop(['compact']);
  const turned = [], fed = [];
  let aimed = 0;
  Object.assign(it.mesh, { carMesh: {}, turn(a) { turned.push(a); }, aim() { aimed++; }, update(dt) { fed.push(dt); } });
  it.openPanel();
  it.pick('compact');
  game.camera = null;
  it.render(1, 0.016);
  seen.handlers.onTune();
  assert.equal(game.tuning.isOpen, true);
  assert.equal(aimed, 1);
  for (let i = 0; i < 10; i++) it.turnCar(100);
  assert.equal(turned.length, 10);
  assert.ok(Math.abs(turned.reduce((a, b) => a + b, 0)) > Math.PI * 2, 'no stop on the way round');
  it.render(1, 0.016);
  assert.deepEqual(fed, [0.016, 0]);
  game.tuning.close();
  assert.equal(it.panelOpen, true, 'Back returns to the panel');
  assert.equal(seen.view.card.id, 'compact', 'at the same car');
});
