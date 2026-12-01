import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkResult, summarize, parseArgs } from '../scripts/seen.mjs';
import { checkRelease, MAX_DIST_BYTES } from '../scripts/release-check.mjs';

test('seen result checker accepts a good result', () => {
  assert.deepEqual(checkResult({ numbers: { calls: 118, ms: 0.7 }, pass: true }), []);
  assert.deepEqual(checkResult({ numbers: {}, pass: false }), []);
});

test('seen result checker rejects bad results', () => {
  assert.ok(checkResult(null).length);
  assert.ok(checkResult({ numbers: {}, pass: 'yes' }).length);
  assert.ok(checkResult({ numbers: null, pass: true }).length);
  assert.ok(checkResult({ numbers: [1], pass: true }).length);
  assert.ok(checkResult({ numbers: { a: NaN }, pass: true }).length);
  assert.ok(checkResult({ numbers: { a: '3' }, pass: true }).length);
});

test('summarize gives median and worst', () => {
  assert.deepEqual(summarize([]), { median: 0, worst: 0 });
  assert.deepEqual(summarize([5, 1, 3]), { median: 3, worst: 5 });
  assert.deepEqual(summarize([1, 2, 3, 10]), { median: 2.5, worst: 10 });
});

test('seen args', () => {
  assert.deepEqual(parseArgs(['_example', '--quick', '--size=780x360']), { item: '_example', flags: { quick: true, size: '780x360' } });
});

test('release check fails when dist is over 40 MB', () => {
  const base = { version: '1.0.0', androidVersion: '1.0.0', props: { VERSION_NAME: '1.0.0', VERSION_CODE: '5' }, last: { code: 4, version: '0.9.0' }, html: 'v1.0.0' };
  assert.deepEqual(checkRelease({ ...base, distBytes: 1000 }), []);
  assert.deepEqual(checkRelease({ ...base, distBytes: MAX_DIST_BYTES }), []);
  assert.equal(checkRelease({ ...base, distBytes: MAX_DIST_BYTES + 1 }).length, 1);
});
