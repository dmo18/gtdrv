// Finish list C7: in the store build the developer code, the developer tools
// and the testing profile cannot be turned on, and flags left in storage by an
// earlier test build are ignored.
import test from 'node:test';
import assert from 'node:assert/strict';
import { storeBuild } from '../src/core/storebuild.js';
import { devUnlocked, setDevUnlocked, DEV_KEY } from '../src/core/devtools.js';
import { testModeOn, setTestMode, TEST_FLAG } from '../src/core/testmode.js';
import { isDevCode, DEV_CODES } from '../src/core/promo.js';

function storage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
}

test('store build: no developer tools, no testing profile, no developer code', () => {
  assert.equal(storeBuild(), false);
  const s = storage();
  setDevUnlocked(s, true);
  setTestMode(s, true);
  assert.equal(devUnlocked(s), true, 'the test site keeps its developer tools');
  assert.equal(testModeOn(s), true, 'the test site keeps its testing profile');
  assert.equal(isDevCode('x', ['x']), false);
  globalThis.__STORE__ = true;
  try {
    assert.equal(storeBuild(), true);
    // Flags left by an earlier test build are ignored.
    assert.equal(devUnlocked(s), false);
    assert.equal(testModeOn(s), false);
    // Nothing turns them on.
    const t = storage();
    setDevUnlocked(t, true);
    setTestMode(t, true);
    assert.equal(t.m.has(DEV_KEY), false);
    assert.equal(t.m.has(TEST_FLAG), false);
    // Turning off still works (a full reset must be able to clear them).
    setDevUnlocked(s, false);
    setTestMode(s, false);
    assert.equal(s.m.has(DEV_KEY), false);
    assert.equal(s.m.has(TEST_FLAG), false);
    // No list makes a developer code valid.
    assert.equal(isDevCode('anything', DEV_CODES), false);
    for (const id of DEV_CODES) assert.equal(isDevCode(id, DEV_CODES), false);
  } finally {
    delete globalThis.__STORE__;
  }
  assert.equal(storeBuild(), false);
});
