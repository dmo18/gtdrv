import test from 'node:test';
import assert from 'node:assert/strict';
import { carriedTap } from '../src/core/tapguard.js';

test('tap guard: a click whose press began before the screen opened is ignored', () => {
  assert.equal(carriedTap(1, false), true, 'the lift of the finger that pressed PAUSE');
  assert.equal(carriedTap(1, true), false, 'a press that went down on the screen');
  assert.equal(carriedTap(0, false), false, 'a key press or a scripted click');
  assert.equal(carriedTap(2, true), false);
});

test('guardCarriedTaps: swallows the opening tap\'s click, lets later presses and key clicks through', async () => {
  const { guardCarriedTaps } = await import('../src/core/tapguard.js');
  const on = {};
  const el = { addEventListener: (t, f) => { on[t] = f; } };
  const fresh = guardCarriedTaps(el);
  const click = (detail) => { const e = { detail, stopped: false, stopPropagation() { this.stopped = true; }, preventDefault() {} }; on.click(e); return e.stopped; };
  fresh();
  assert.equal(click(1), true); // carried over from the button that opened the screen
  assert.equal(click(0), false); // a key press or a scripted click
  on.pointerdown();
  assert.equal(click(1), false); // a press that began on the screen
  fresh();
  assert.equal(click(1), true); // opened again: the rule starts over
  assert.equal(typeof guardCarriedTaps(null), 'function'); // no DOM: nothing to guard, nothing breaks
});
