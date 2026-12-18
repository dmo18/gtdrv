// Craft Lab V6 (scripts/craft-lab-v6): every design builds, fills its donor
// craft's box (so the game's fit barely scales it), is symmetric, has clean
// numbers and stays within the phone budgets.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildCraft, allDesigns } from '../scripts/craft-lab-v6/build.mjs';

const BUDGET = { boat: 9000, bike: 10000, heli: 8000, plane: 12000 };

test('every V6 craft design passes QA and its budget', async () => {
  const ids = allDesigns();
  assert.ok(ids.length >= 5);
  for (const id of ids) {
    const r = await buildCraft(id, join(tmpdir(), 'craft-v6-test'));
    assert.deepEqual(r.fail, [], id);
    assert.ok(r.triangles <= BUDGET[r.kind], `${id}: ${r.triangles} triangles`);
    assert.ok(r.gzip < 80000, `${id}: ${r.gzip} bytes gzip`);
    assert.ok(r.wheelTriangles <= 2000, `${id}: wheel ${r.wheelTriangles} triangles`);
  }
});

test('V6 craft builds are deterministic', async () => {
  const a = await buildCraft('jetski-wakedart', join(tmpdir(), 'craft-v6-a'));
  const b = await buildCraft('jetski-wakedart', join(tmpdir(), 'craft-v6-b'));
  assert.equal(a.triangles, b.triangles);
  assert.equal(a.gzip, b.gzip);
});
