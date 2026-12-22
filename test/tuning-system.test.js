// The Tuning screen's system (src/systems/tuning.js) in node: the tune goes
// on the car the player gets into (physics and mesh), the screen buys and
// fits parts through the wallet, previews a kit without fitting it, keeps
// the pause, and the save keeps it.
import test from 'node:test';
import { PAINTS, STORY_PAINTS, BRAND_PAINTS, BRAND_BASE, paintName } from '../src/core/custom.js';
import assert from 'node:assert/strict';
import { createTuning } from '../src/systems/tuning.js';
import { createCustom } from '../src/systems/custom.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress, sanitizeProgress } from '../src/core/save.js';
import { balance, spend } from '../src/core/wallet.js';
import { createVehicle, VEHICLE_SPECS } from '../src/entities/vehicle.js';
import { createVehicleMesh, updateVehicleMesh } from '../src/render/vehiclemesh.js';
import { kitBoxes } from '../src/render/tunekit.js';
import { LEVEL_PRICES, SPOILERS, MAX_LEVEL } from '../src/core/tuning.js';
import { createTuningPanel } from '../src/ui/tuning.js';
const FUND = 1000000; // points a player has earned (a new wallet holds none since the launch plan)

function world() {
  const events = createEvents();
  const progress = defaultProgress();
  progress.wallet.grant = FUND;
  const game = { events, progress, player: { vehicle: null }, paused: false };
  game.wallet = {
    get balance() { return balance(progress.wallet, 0); },
    spendPoints(p) { const ok = spend(progress.wallet, 0, p); if (ok) events.emit('progress'); return ok; },
  };
  game.custom = createCustom(game);
  game.tuning = createTuning(game);
  const car = (id) => {
    const v = createVehicle(id, 0, 0, 0);
    v.mesh = createVehicleMesh(v.spec, v.color);
    return v;
  };
  const enter = (v) => { v.driver = 'player'; game.player.vehicle = v; events.emit('enter', v); };
  return { game, car, enter };
}

test('tuning system: no car, no screen; in a car it opens, pauses and closes again', () => {
  const { game, car, enter } = world();
  assert.equal(createTuningPanel(null, {}), null, 'no panel without a DOM');
  assert.equal(game.tuning.open('garage'), false);
  assert.equal(game.paused, false);
  const v = car('sedan');
  enter(v);
  assert.equal(v.spec, VEHICLE_SPECS.sedan, 'a stock tune keeps the stock spec');
  assert.ok(game.tuning.open('garage'));
  assert.ok(game.paused && game.tuning.isOpen);
  const view = game.tuning.view();
  assert.equal(view.car, VEHICLE_SPECS.sedan.label);
  assert.deepEqual(view.parts.map((p) => p.id), ['engine', 'brakes', 'tires', 'susp', 'weight', 'turbo', 'spoiler', 'bumper', 'paint', 'finish', 'wheels', 'code']);
  assert.equal(view.detail.kind, 'level');
  assert.equal(view.detail.action.label, 'Stock', 'nothing is fitted yet');
  assert.ok(game.tuning.pauseKey(), 'the pause key closes it');
  assert.ok(!game.paused && !game.tuning.isOpen);
  // Service vehicles are not tuned.
  const amb = car('ambulance');
  enter(amb);
  assert.equal(game.tuning.open(), false);
});

test('tuning system: buy a level, the physics and the save follow; the preview shows a kit before it is fitted', () => {
  const { game, car, enter } = world();
  const v = car('sedan');
  enter(v);
  game.tuning.open('garage');
  const before = game.wallet.balance;
  game.tuning.pick('engine');
  game.tuning.setDraft(3);
  let d = game.tuning.view().detail;
  assert.equal(d.draft, 3);
  assert.equal(d.action.label, 'Buy ' + (LEVEL_PRICES[1] + LEVEL_PRICES[2] + LEVEL_PRICES[3]).toLocaleString('en-US'));
  assert.ok(d.rows.length >= 2 && d.rows[0].before !== d.rows[0].after, 'before and after');
  assert.equal(v.spec, VEHICLE_SPECS.sedan, 'a preview changes nothing');
  assert.ok(game.tuning.fit().ok);
  assert.equal(game.wallet.balance, before - (LEVEL_PRICES[1] + LEVEL_PRICES[2] + LEVEL_PRICES[3]));
  assert.equal(v.spec.id, 'sedan');
  assert.ok(v.spec.power > VEHICLE_SPECS.sedan.power);
  assert.equal(game.progress.loop.tunes.sedan.lv.engine, 3);
  d = game.tuning.view().detail;
  assert.equal(d.action.label, 'Fitted');
  // The kit: a preview puts the wing on the mesh; closing without buying takes it off.
  game.tuning.pick('spoiler');
  game.tuning.setDraft(2);
  assert.ok(v.mesh.userData.kitMesh, 'the wing is shown');
  assert.equal(game.progress.loop.tunes.sedan.spoiler, 0);
  game.tuning.close();
  assert.equal(v.mesh.userData.kitMesh, null, 'not bought: taken off again');
  game.tuning.open('garage');
  game.tuning.pick('spoiler');
  game.tuning.setDraft(2);
  const b0 = game.wallet.balance;
  assert.ok(game.tuning.fit().ok);
  assert.equal(game.wallet.balance, b0 - SPOILERS[2][1]);
  game.tuning.close();
  assert.ok(v.mesh.userData.kitMesh && v.mesh.userData.kitMesh.parent === v.mesh.userData.rig, 'fitted: it stays');
  // Suspension lowers the body on the mesh.
  game.tuning.open('garage');
  game.tuning.pick('susp');
  game.tuning.setDraft(MAX_LEVEL);
  game.tuning.fit();
  game.tuning.close();
  updateVehicleMesh(v.mesh, v, 1, 0);
  assert.ok(v.mesh.userData.ride > 0.04 && v.mesh.userData.rig.position.y < -0.04);
  // Saved and loaded: the next car of the class gets the tune on entry.
  const loaded = sanitizeProgress(JSON.parse(JSON.stringify(game.progress)));
  assert.deepEqual(loaded.loop.tunes.sedan, game.progress.loop.tunes.sedan);
  const w2 = world();
  w2.game.progress.loop.tunes = loaded.loop.tunes;
  const v2 = w2.car('sedan');
  w2.enter(v2);
  assert.equal(v2.spec, v.spec, 'the same cached tuned spec');
  assert.ok(v2.mesh.userData.kitMesh);
  // Paint and wheels are the free looks of game.custom.
  game.tuning.open('garage');
  game.tuning.pick('paint');
  const b1 = game.wallet.balance;
  game.tuning.setDraft(3);
  assert.equal(game.custom.lookFor('sedan').paint, 2);
  assert.equal(game.wallet.balance, b1);
  // A brand paint is free and named; a story paint has a name too (the
  // screen read PAINTS[i] and broke on one).
  game.tuning.setDraft(BRAND_BASE + 1);
  assert.equal(game.custom.lookFor('sedan').paint, BRAND_BASE);
  assert.equal(game.tuning.view().detail.state, 'Fitted: ' + BRAND_PAINTS[0][0]);
  assert.ok(game.tuning.view().detail.options[PAINTS.length + 1].locked, 'a story paint not handed over is locked');
  assert.equal(paintName(PAINTS.length), STORY_PAINTS[0][0], 'a story paint has a name (the screen read PAINTS[16] and broke)');
  game.tuning.setDraft(3);
  game.tuning.pick('wheels');
  assert.ok(game.tuning.view().detail.options.some((o) => o.locked), 'the medal wheel stays locked');
});

test('tuning system: short of points nothing changes; a car with a tune keeps it across a fixed step; bikes get no kit', () => {
  const { game, car, enter } = world();
  game.progress.wallet.spent = game.progress.wallet.grant - 100;
  const v = car('pickup');
  enter(v);
  game.tuning.open('garage');
  game.tuning.pick('turbo');
  game.tuning.setDraft(5);
  assert.equal(game.tuning.view().detail.action.enabled, false);
  const r = game.tuning.fit();
  assert.ok(!r.ok && r.reason === 'poor');
  assert.equal(v.spec, VEHICLE_SPECS.pickup);
  game.tuning.close();
  const b = car('sportbike');
  enter(b);
  game.tuning.fixedUpdate();
  game.tuning.open();
  assert.ok(!game.tuning.view().parts.some((p) => p.id === 'spoiler' || p.id === 'susp'));
  game.tuning.close();
});

test('tunekit: the kit sits on the body (inside the car length plus a splitter, above the ground)', () => {
  const v = createVehicle('sedan', 0, 0, 0);
  const m = createVehicleMesh(v.spec, v.color);
  const pos = m.userData.body.geometry.attributes.position;
  let x0 = Infinity, x1 = -Infinity;
  for (let i = 0; i < pos.count; i++) { x0 = Math.min(x0, pos.getX(i)); x1 = Math.max(x1, pos.getX(i)); }
  const s = { x0, x1, hw: 0.9, deck: 1, rearLow: 0.25, frontLow: 0.22, sill: 0.25, ax: 1.4, wr: 0.33 };
  for (let sp = 0; sp < SPOILERS.length; sp++) {
    for (let bu = 0; bu < 3; bu++) {
      for (const [b] of kitBoxes(s, sp, bu)) {
        assert.ok(b[0] < b[1] && b[2] < b[3] && b[4] < b[5]);
        assert.ok(b[0] >= x0 - 0.1 && b[1] <= x1 + 0.12 && b[2] > 0.1, `box ${b}`);
      }
    }
  }
  assert.equal(kitBoxes(s, 0, 0).length, 0);
});
