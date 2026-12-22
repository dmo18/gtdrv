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
import { balance, spend, buy, priceOf, BUY_OK } from '../src/core/wallet.js';
import { createVehicle, VEHICLE_SPECS } from '../src/entities/vehicle.js';
import { createVehicleMesh, updateVehicleMesh } from '../src/render/vehiclemesh.js';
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
  assert.deepEqual(view.parts.map((p) => p.id), ['engine', 'brakes', 'tires', 'susp', 'weight', 'turbo', 'spoiler', 'bumper', 'paint', 'finish', 'wheels', 'tint', 'decal', 'code']);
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


test('tuning system: window tint and stripes are in the screen; a locked finish or wheel is shown, then bought with points', () => {
  const { game, car, enter } = world();
  // The wallet as the game has it: a look key bought with points (core/custom.js LOOK_BUY).
  game.wallet.priceOf = priceOf;
  game.wallet.buy = (key) => buy(game.progress.wallet, 0, key);
  const v = car('sedan');
  enter(v);
  game.tuning.open('garage');
  // Free looks the pause menu's Customize page has: the same list, the same save.
  game.tuning.pick('tint');
  game.tuning.setDraft(2);
  assert.equal(game.custom.lookFor('sedan').tint, 2);
  assert.equal(game.tuning.view().detail.state, 'Fitted: Dark');
  game.tuning.pick('decal');
  game.tuning.setDraft(1);
  assert.equal(game.custom.lookFor('sedan').decal, 1);
  assert.equal(game.tuning.view().parts.find((p) => p.id === 'decal').value, 'Twin white');
  // Pearl needs 5 medals; points open it too.
  game.tuning.pick('finish');
  let d = game.tuning.view().detail;
  assert.equal(d.action, null);
  assert.ok(!d.options[4].locked && / pts$/.test(d.options[4].sub), d.options[4].sub);
  assert.ok(d.options[6].locked, 'Candy stays a gold medal prize');
  const before = game.wallet.balance;
  game.tuning.setDraft(4);
  d = game.tuning.view().detail;
  assert.equal(game.custom.lookFor('sedan').finish, 0, 'looked at, not fitted');
  assert.ok(d.options[4].picked && d.action.enabled && /^Buy /.test(d.action.label));
  assert.equal(game.wallet.balance, before);
  // Another part, and the draft is gone.
  game.tuning.pick('wheels');
  game.tuning.pick('finish');
  assert.equal(game.tuning.view().detail.action, null);
  game.tuning.setDraft(4);
  const r = game.tuning.fit();
  assert.ok(r.ok && r.charged === priceOf('look-finish-4'));
  assert.equal(game.wallet.balance, before - priceOf('look-finish-4'));
  assert.equal(game.custom.lookFor('sedan').finish, 4);
  assert.ok(game.custom.open('finish', 4), 'open for every car from now on');
  d = game.tuning.view().detail;
  assert.equal(d.options[4].sub, 'Fitted');
  // Bought once: picking it again costs nothing.
  game.tuning.setDraft(0);
  game.tuning.setDraft(4);
  assert.equal(game.wallet.balance, before - priceOf('look-finish-4'));
  assert.equal(game.custom.lookFor('sedan').finish, 4);
  // Short of points: the button says so and nothing is taken.
  game.progress.wallet.spent = game.progress.wallet.grant - 100;
  game.tuning.pick('wheels');
  game.tuning.setDraft(5);
  d = game.tuning.view().detail;
  assert.ok(!d.action.enabled && /Not enough points/.test(d.message));
  assert.ok(!game.tuning.fit().ok);
  assert.equal(game.custom.lookFor('sedan').wheels, 0);
  assert.equal(BUY_OK, 'ok');
  game.tuning.close();
});
