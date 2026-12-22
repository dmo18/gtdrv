// Look codes (src/core/lookcode.js and the Tuning screen's Look code part):
// a code brings back the same look, a mistyped one is noticed, and loading
// one never opens a paint, a finish, a wheel, a kit part or a vehicle.
import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeLook, decodeLook, lookToShare, planLook, carNumber, lookMessage } from '../src/core/lookcode.js';
import { LOOK_SIZE, PAINTS, FINISHES, WHEELS, paintCode, defaultLook } from '../src/core/custom.js';
import { KIT, defaultTune, tunable } from '../src/core/tuning.js';
import { VEHICLE_SPECS, createVehicle } from '../src/entities/vehicle.js';
import { createVehicleMesh } from '../src/render/vehiclemesh.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';
import { createCustom } from '../src/systems/custom.js';
import { createTuning } from '../src/systems/tuning.js';
import { REWARD_CAR_KEYS } from '../src/core/rewardcars.js';

const FULL = { paint: 9, finish: 5, wheels: 5, tint: 2, decal: 1, spoiler: 2, bumper: 1 };
const STOCK = { ...defaultLook(), spoiler: 0, bumper: 0 };

test('look codes: every option of every table comes back, for every car', () => {
  const sizes = { ...LOOK_SIZE, spoiler: KIT.spoiler.length, bumper: KIT.bumper.length };
  for (const k in sizes) {
    for (let i = k === 'paint' ? -1 : 0; i < sizes[k]; i++) {
      const look = { ...STOCK, [k]: i };
      const d = decodeLook(encodeLook('sports', look));
      assert.ok(d.ok, k + ' ' + i);
      assert.deepEqual(d.look, look);
    }
  }
  for (const id in VEHICLE_SPECS) if (tunable(id)) assert.equal(decodeLook(encodeLook(id, FULL)).specId, id);
  const ids = Object.keys(VEHICLE_SPECS).filter((id) => tunable(id));
  assert.equal(new Set(ids.map(carNumber)).size, ids.length, 'two cars share a number: change the hash of the new one');
});

test('look codes: a code made by version 1 reads the same for good', () => {
  assert.equal(encodeLook('sports', { paint: 3, finish: 2, wheels: 1, tint: 0, decal: 0, spoiler: 2, bumper: 1 }), 'PJ-6SX22-20497');
});

test('look codes: read from a message, in small letters, without dashes, with O for 0', () => {
  const code = encodeLook('sports', FULL), bare = code.slice(3).replace('-', '');
  for (const t of [code, code.toLowerCase(), bare, 'pj' + bare, ' ' + code + '. ', lookMessage('Kestrel', code), lookMessage('Kestrel', code) + '\nhttps://example.com/abc', code.replace(/-/g, ' '), code.replace(/0/g, 'O').replace(/1/g, 'l')]) {
    const d = decodeLook(t);
    assert.ok(d.ok, t);
    assert.deepEqual(d.look, FULL);
  }
  assert.equal(decodeLook('').reason, 'empty');
  for (let n = 1; n < code.length; n++) assert.ok(['short', 'empty'].includes(decodeLook(code.slice(0, n)).reason), 'still typing: ' + code.slice(0, n));
});

test('look codes: one wrong character or two swapped ones are always noticed', () => {
  const abc = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  const bare = encodeLook('muscle', FULL).slice(3).replace('-', '');
  for (let i = 0; i < bare.length; i++) {
    for (const c of abc) if (c !== bare[i]) assert.equal(decodeLook(bare.slice(0, i) + c + bare.slice(i + 1)).ok, false);
    if (i && bare[i] !== bare[i - 1]) assert.equal(decodeLook(bare.slice(0, i - 1) + bare[i] + bare[i - 1] + bare.slice(i + 1)).ok, false);
  }
  for (const t of ['hello', 'x'.repeat(100000), 'PJ-UUUUU-UUUUU', '🙂', null, undefined, {}]) assert.equal(decodeLook(t).ok, false);
});

test('look codes: an option this version does not have is kept off, by name', () => {
  const d = decodeLook(encodeLook('sedan', { ...STOCK, paint: 60, wheels: 1 }));
  assert.ok(d.ok);
  assert.equal(d.look.paint, undefined);
  const p = planLook(VEHICLE_SPECS.sedan, STOCK, d.look, defaultTune(), () => true);
  assert.deepEqual(p.set.map((s) => s.key), ['wheels']);
  assert.equal(p.kept[0].why, 'update the game');
});

test('look codes: a showroom color is shared by its paint', () => {
  const l = lookToShare(defaultLook(), defaultTune(), paintCode(PAINTS[5][1], 1));
  assert.equal(l.paint, 5);
  assert.equal(l.finish, 1);
  assert.equal(lookToShare(defaultLook(), defaultTune(), 0x123456).paint, -1);
  assert.equal(lookToShare({ ...defaultLook(), paint: 2 }, defaultTune(), PAINTS[5][1]).paint, 2, 'the saved paint wins');
});

function world(id = 'sedan') {
  const progress = defaultProgress();
  const game = { events: createEvents(), progress, player: { vehicle: null }, paused: false };
  let spent = 0;
  game.wallet = { balance: 1e6, spendPoints(p) { spent += p; return true; } };
  game.custom = createCustom(game);
  game.tuning = createTuning(game);
  const v = createVehicle(id, 0, 0, 0);
  v.mesh = createVehicleMesh(v.spec, v.color);
  v.driver = 'player';
  game.player.vehicle = v;
  game.events.emit('enter', v);
  game.tuning.open('garage');
  game.tuning.pick('code');
  return { game, v, spent: () => spent };
}

test('look codes: loading takes what is open and leaves the rest, for no points and no vehicle', () => {
  const { game, v, spent } = world();
  const wallet = JSON.stringify(game.progress.wallet), story = JSON.stringify(game.progress.story);
  const stock = v.mesh.userData.color;
  for (const from of ['sports', ...REWARD_CAR_KEYS.map((k) => k.slice(4))]) {
    // 16 and 17 are the story paints; finish 5 and wheels 5 need medals; the kit is bought.
    game.tuning.setCode(encodeLook(from, { ...FULL, paint: PAINTS.length + 1 }));
    const d = game.tuning.view().detail;
    assert.ok(d.message.includes(VEHICLE_SPECS[from].label), 'says what it was made on');
    for (const w of [FINISHES[5][0], WHEELS[5][0], 'Tide gold', 'Wing', 'Sport bumpers']) assert.ok(d.message.includes(w), w + ': ' + d.message);
  }
  assert.ok(game.tuning.fit().ok);
  assert.deepEqual(game.custom.lookFor('sedan'), { paint: -1, finish: 0, wheels: 0, tint: 2, decal: 1 });
  assert.deepEqual(game.tuning.tuneFor('sedan'), defaultTune(), 'no kit part came with it');
  assert.equal(JSON.stringify(game.progress.wallet), wallet, 'nothing bought, no vehicle owned');
  assert.equal(JSON.stringify(game.progress.story), story);
  assert.equal(spent(), 0);
  assert.equal(v.spec, VEHICLE_SPECS.sedan);
  assert.notEqual(v.mesh.userData.color, stock, 'the decal is on the car');
});

test('look codes: a code is shown before it is loaded, and closing puts the own look back', () => {
  const { game, v } = world();
  const before = v.mesh.userData.color;
  game.tuning.setCode(encodeLook('sports', { ...STOCK, paint: 3 }));
  assert.notEqual(v.mesh.userData.color, before, 'shown');
  assert.equal(game.custom.lookFor('sedan').paint, -1, 'not saved');
  game.tuning.setCode('PJ-');
  assert.equal(v.mesh.userData.color, before, 'gone with the code');
  game.tuning.setCode(encodeLook('sports', { ...STOCK, paint: 3 }));
  game.tuning.pick('engine');
  assert.equal(v.mesh.userData.color, before, 'gone with another part');
  game.tuning.pick('code');
  game.tuning.setCode(encodeLook('sports', { ...STOCK, paint: 3 }));
  game.tuning.close();
  assert.equal(v.mesh.userData.color, before, 'gone when the screen closes');
  assert.equal(game.tuning.fit().ok, false, 'and the code is forgotten');
  assert.equal(game.custom.lookFor('sedan').paint, -1);
});

test('look codes: a bought wing is fitted for nothing, and the shared code loads the same look', () => {
  const { game, v, spent } = world();
  game.progress.loop.tunes.sedan = { ...defaultTune(), kitOwn: 1 << 2 };
  const code = encodeLook('sports', { ...STOCK, paint: 7, wheels: 2, spoiler: 2 });
  game.tuning.setCode(code);
  assert.ok(game.tuning.fit().ok);
  assert.equal(game.tuning.tuneFor('sedan').spoiler, 2);
  assert.ok(v.mesh.userData.kitMesh);
  assert.equal(spent(), 0);
  assert.deepEqual(decodeLook(game.tuning.view().detail.code).look, decodeLook(code).look);
  game.tuning.setCode(code);
  assert.equal(game.tuning.view().detail.action.enabled, false, 'on the car already');
});

test('look codes: a bike takes the paint and has no kit to miss', () => {
  const { game } = world('sportbike');
  game.tuning.setCode(encodeLook('sports', { ...STOCK, paint: 4, spoiler: 3, bumper: 2 }));
  assert.ok(!/Not yours/.test(game.tuning.view().detail.message));
  assert.ok(game.tuning.fit().ok);
  assert.equal(game.custom.lookFor('sportbike').paint, 4);
});
