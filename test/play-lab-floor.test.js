// The Play Lab's slow-instance floor (scripts/play-lab/suites.mjs): only the
// two tile drives, only when they failed, and never a pass.
import test from 'node:test';
import assert from 'node:assert/strict';
import { slowInstanceNote, TILE_DRIVES, SLOW_INSTANCE_TITLE_MS, SUITES } from '../scripts/play-lab/suites.mjs';

test('a failed tile drive on an instance over the floor is named infrastructure and stays failed', () => {
  assert.equal(SLOW_INSTANCE_TITLE_MS, 90000);
  const all = Object.values(SUITES).flat();
  for (const name of TILE_DRIVES) assert.ok(all.includes(name), `a real check: ${name}`);
  for (const name of TILE_DRIVES) {
    assert.match(slowInstanceNote(name, false, 98500), /^infrastructure: instance too slow \(title after 99 s, floor 90 s\); failed, one re-run$/);
    assert.equal(slowInstanceNote(name, false, 81000), '', 'under the floor a gap is a game defect');
    assert.equal(slowInstanceNote(name, false, 90000), '', 'the floor itself is not over it');
    assert.equal(slowInstanceNote(name, true, 126000), '', 'a pass needs no note');
    assert.equal(slowInstanceNote(name, false, 0), '', 'unknown title time: no note');
  }
  assert.equal(slowInstanceNote('cold start reaches first drive', false, 126000), '', 'no other check has a floor');
});
