import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flagSnapshot } from '../src/core/runreport.js';
import { createFlightRecorder } from '../src/core/flightrec.js';

// Phone flag 2 (0.58.32): a dark car-sized blob a few meters behind the car.
// The flag now records where the car's mesh and its ground blob were drawn,
// relative to the simulated body, so the next report shows any lag.
test('a flag records the drawn mesh and ground blob offsets of the player car', () => {
  const v = { id: 1, kind: 'car', spec: { id: 'baywood-grand' }, x: 100, z: 50, heading: 0, speed: 37, health: 900, mesh: { position: { x: 100.6, y: 0, z: 50 }, visible: true, userData: {} } };
  const game = { player: { vehicle: v, mode: 'car' }, vehicles: [v], effects: { playerBlob: () => [97.7, 50] } };
  const f = flagSnapshot(game, createFlightRecorder(), 2);
  assert.deepEqual(f.drawn, { mesh: [0.6, 0], blob: [-2.3, 0] });
  // No effects system (tools, tests): no blob, the rest still there.
  const g = flagSnapshot({ player: { vehicle: v, mode: 'car' }, vehicles: [v] }, createFlightRecorder(), 3);
  assert.deepEqual(g.drawn, { mesh: [0.6, 0], blob: null });
  // On foot: nothing.
  assert.equal(flagSnapshot({ player: { mode: 'foot', x: 0, z: 0 }, vehicles: [] }, createFlightRecorder(), 4).drawn, undefined);
});
