import test from 'node:test';
import assert from 'node:assert/strict';
import { pressKind, pressBuzz, installPress, PRESS_AREAS } from '../src/ui/press.js';

test('press feedback: a disabled control gives nothing, a main action the fuller tick', () => {
  assert.equal(pressKind('rw-ui-btn', true), -1);
  assert.equal(pressKind('rw-ui-btn rw-ui-primary', true), -1);
  assert.equal(pressKind('rw-ui-btn', false), 0);
  assert.equal(pressKind('', false), 0);
  assert.equal(pressKind(undefined, false), 0);
  for (const c of ['rw-ui-btn rw-ui-primary', 'rw-menu-btn rw-menu-primary', 'rw-tune-act', 'rw-store-btn rw-store-buy rw-ui-btn', 'rw-ph-btn rw-ph-start', 'rw-tp-yes', 'rw-bp-pay']) assert.equal(pressKind(c, false), 1, c);
  assert.equal(pressKind('rw-ui-primaryish', false), 0, 'whole class names only');
});

test('press feedback: short buzzes, none for a disabled control', () => {
  assert.equal(pressBuzz(-1), 0);
  assert.ok(pressBuzz(0) > 0 && pressBuzz(0) <= 10);
  assert.ok(pressBuzz(1) > pressBuzz(0) && pressBuzz(1) <= 20);
});

test('press feedback: safe without a DOM, and the driving controls are not an area', () => {
  const stop = installPress({}, null);
  assert.equal(typeof stop, 'function');
  stop();
  assert.ok(!PRESS_AREAS.includes('.rw-touch'));
});

test('press feedback: a tap in a menu buzzes and ticks once; outside a menu it does nothing', () => {
  let handler = null;
  const doc = { addEventListener: (t, fn) => { if (t === 'click') handler = fn; }, removeEventListener: () => {} };
  const taps = [];
  const game = { audio: { uiTap: (k) => taps.push(k) } };
  installPress(game, doc);
  const btn = (cls, inMenu, disabled = false) => {
    const b = { className: cls, disabled, getAttribute: () => null, closest: (sel) => (sel.startsWith('button') ? b : inMenu ? {} : null) };
    return b;
  };
  handler({ target: btn('rw-ui-btn', true) });
  handler({ target: btn('rw-ui-btn rw-ui-primary', true) });
  handler({ target: btn('rw-btn', false) });
  handler({ target: btn('rw-ui-btn', true, true) });
  handler({ target: null });
  assert.deepEqual(taps, [0, 1]);
});
