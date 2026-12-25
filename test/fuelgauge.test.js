import test from 'node:test';
import assert from 'node:assert/strict';
import { fuelLevel, fuelText, createFuelGauge, FUEL_OK, FUEL_LOW, FUEL_CRITICAL, FUEL_EMPTY } from '../src/ui/fuelgauge.js';

test('fuel gauge: levels follow the fuel view (low 25, critical 10, empty)', () => {
  assert.equal(fuelLevel({ percent: 62 }), FUEL_OK);
  assert.equal(fuelLevel({ percent: 25 }), FUEL_LOW);
  assert.equal(fuelLevel({ percent: 40, low: true }), FUEL_LOW);
  assert.equal(fuelLevel({ percent: 10 }), FUEL_CRITICAL);
  assert.equal(fuelLevel({ percent: 3, empty: true }), FUEL_EMPTY);
  assert.equal(fuelLevel({ percent: 0 }), FUEL_EMPTY);
  assert.equal(fuelLevel(null), FUEL_OK);
  assert.deepEqual([fuelText({ percent: 61.6 }), fuelText({ percent: 0 }), fuelText({ percent: 140 })], ['62%', 'EMPTY', '100%']);
});

test('fuel gauge: without a DOM or a fuel system it is a quiet no-op system', () => {
  const sys = createFuelGauge({}, null);
  assert.equal(sys.name, 'fuelgauge');
  assert.equal(sys.render, undefined);
});

// Integration (v0.58 candidate): the gauge against the real fuel system, not a stand-in view.
test('fuel gauge reads the real fuel system: ok, low, critical, empty at its own thresholds', async () => {
  const { createFuel } = await import('../src/systems/fuel.js');
  const { createWallet } = await import('../src/systems/wallet.js');
  const { createScore } = await import('../src/systems/score.js');
  const { createEvents } = await import('../src/core/events.js');
  const { defaultProgress } = await import('../src/core/save.js');
  const { LOW_AT, FUEL_MAX } = await import('../src/core/fuel.js');
  const game = { events: createEvents(), progress: defaultProgress(), hudState: { score: 0, pending: 0, combo: 1 }, hud: { toast() {} }, player: { x: 0, z: 0, y: 0, vehicle: null, mode: 'foot' }, vehicles: [] };
  game.score = createScore(game);
  createWallet(game, null);
  createFuel(game);
  assert.equal(typeof game.fuel.view, 'function', 'the gauge has a view to read');
  const at = (level) => { game.progress.fuel.level = level; return fuelLevel(game.fuel.view()); };
  assert.equal(at(FUEL_MAX), FUEL_OK);
  assert.equal(at(LOW_AT[0] + 1), FUEL_OK);
  assert.equal(at(LOW_AT[0]), FUEL_LOW);
  assert.equal(at(LOW_AT[1] + 1), FUEL_LOW);
  assert.equal(at(LOW_AT[1]), FUEL_CRITICAL);
  assert.equal(at(0), FUEL_EMPTY);
  assert.equal(game.fuel.view(), game.fuel.view(), 'one view object, filled in place (no allocation per frame)');
  assert.ok(fuelText(game.fuel.view()).length > 0);
  // Without a page the gauge is a working system that draws nothing.
  const sys = createFuelGauge(game, null);
  assert.doesNotThrow(() => { if (sys.render) sys.render(0); if (sys.fixedUpdate) sys.fixedUpdate(1 / 60); });
});

test('fuel gauge: the REFUEL button shows from 25 percent down and says so plainly when empty', async () => {
  const { refuelText } = await import('../src/ui/fuelgauge.js');
  assert.equal(refuelText({ percent: 60 }), '', 'hidden while the reserve is fine');
  assert.equal(refuelText({ percent: 25 }), 'REFUEL');
  assert.equal(refuelText({ percent: 4 }), 'REFUEL');
  assert.match(refuelText({ percent: 0, empty: true }), /OUT OF FUEL\nTAP TO REFUEL/);
  assert.ok(!/\d/.test(refuelText({ percent: 8 }) + refuelText({ percent: 0 })), 'no digits: the row above carries the percent');
});
