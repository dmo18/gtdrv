// Car bodies built in the worker (vehiclemesh.js entryPack / adoptEntry,
// carworker.js) are the same geometry the main thread builds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VEHICLE_SPECS } from '../src/entities/vehicle.js';

const A = await import('../src/render/carentry.js?worker-side');
const B = await import('../src/render/carentry.js?main-side');

const plain = (pack) => JSON.stringify(pack, (k, v) => (ArrayBuffer.isView(v) ? [v.constructor.name, ...v] : v));

test('a car entry adopted from the worker arrays equals the one built in place', () => {
  const ids = Object.keys(VEHICLE_SPECS).filter((id) => VEHICLE_SPECS[id].body !== 'bike');
  assert.ok(ids.length > 10);
  for (const id of ids) {
    const spec = VEHICLE_SPECS[id];
    const { pack, buffers } = A.entryPack(spec);
    assert.ok(buffers.length > 0, id);
    const sent = structuredClone(pack);
    B.adoptEntry(spec, sent);
    // Packing the adopted entry again gives the same arrays.
    assert.equal(plain(B.entryPack(spec).pack), plain(pack), id);
    const w = (e) => [e.wheel, e.wheelMid].map((g) => [g.index.count, g.attributes.position.count]);
    assert.deepEqual(w(B.specEntry(spec)), w(A.specEntry(spec)), id);
    if (B.specEntry(spec).fleet) assert.equal(B.fleetShell(spec), B.specEntry(spec).far, id); // the parked lots share it
  }
});
