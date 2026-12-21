// Spec changes that ship with promoted cage models (scripts/blender-kit/spec-patches.json):
// every patch names a real spec, keeps the driver's eye inside the car (below the roof,
// at least 0.2 m of head room) and never changes the footprint the traffic and parking use.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VEHICLE_SPECS } from '../src/entities/vehicle.js';

const PATCHES = JSON.parse(readFileSync(new URL('../scripts/blender-kit/spec-patches.json', import.meta.url), 'utf8'));

test('spec patches stay inside the car and keep the footprint', () => {
  for (const [id, p] of Object.entries(PATCHES)) {
    if (id.startsWith('_')) continue;
    const S = VEHICLE_SPECS[id];
    assert.ok(S, `${id} is a spec`);
    const merged = { ...S, ...p };
    assert.ok(!('length' in p) && !('width' in p) && !('wheelBase' in p), `${id}: footprint unchanged`);
    if (merged.eye) assert.ok(merged.eye.y <= merged.height - 0.2, `${id}: eye ${merged.eye.y} under the roof ${merged.height}`);
    assert.ok(merged.height > 1 && merged.height < 4, `${id}: plausible height`);
  }
});
