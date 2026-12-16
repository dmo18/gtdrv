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
