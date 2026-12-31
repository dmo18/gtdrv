// The occupant audit's verdict (scripts/occupant-audit.mjs judge): what counts
// as a driver through the car. The measuring itself runs in the browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { judge, LIMITS, KNOWN } from '../scripts/occupant-audit.mjs';
import { VEHICLE_SPECS } from '../src/entities/vehicle.js';

const fine = { visible: true, stale: 0, exposedShare: 0, exposedTop: false, over: 0, outX: 0, outZ: 0 };
const closed = { id: 'sports', bike: false, open: false }, open = { id: 'convertible', bike: false, open: true }, bike = { id: 'streetbike', bike: true, open: false };

test('a seated driver under the roof passes; the 0.58.117 fault fails', () => {
  assert.deepEqual(judge(fine, closed), []);
  // As measured on 0.58.117 in the Kestrel: bones 0.47 m from the pose, a third of the figure over the roof.
  const seen = { ...fine, stale: 0.47, exposedShare: 0.35, exposedTop: true, over: 0.36 };
  assert.equal(judge(seen, closed).length, 2);
  assert.equal(judge({ ...fine, stale: 0.47 }, open).length, 1, 'a stale figure fails in an open car too');
  assert.equal(judge({ ...fine, stale: 0.47 }, bike).length, 1);
});

test('each fault is caught alone, and a missing driver is a fault', () => {
  assert.equal(judge({ ...fine, exposedTop: true }, closed).length, 1);
  assert.equal(judge({ ...fine, exposedShare: LIMITS.exposedShare + 0.01 }, closed).length, 1);
  assert.equal(judge({ ...fine, outX: LIMITS.out + 0.01 }, closed).length, 1);
  assert.equal(judge({ ...fine, outZ: LIMITS.out + 0.01 }, open).length, 1);
  assert.deepEqual(judge({ ...fine, exposedShare: 0.8, exposedTop: true, over: 0.3 }, open), [], 'an open car has no roof over the driver');
  assert.equal(judge({ ...fine, over: LIMITS.openOver + 0.01 }, open).length, 1);
  assert.deepEqual(judge({ visible: false }, closed), ['no driver drawn']);
});

test('the known list names real cars only', () => {
  for (const id of Object.keys(KNOWN)) assert.ok(VEHICLE_SPECS[id], id);
});
