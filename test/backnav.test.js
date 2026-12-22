// Android Back (src/ui/backnav.js): what is on top closes first; only the
// top of the pause menu (or nothing to close while paused) leaves the app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backStep } from '../src/ui/backnav.js';

function fake() {
  const log = [];
  const g = {
    paused: false, log,
    events: { emit: (n, v) => { log.push(n + ':' + v); if (n === 'pause' && v) g.menu.opened = true; } },
    map: { fullMap: { open: false, isOpen() { return this.open; }, close() { this.open = false; log.push('map'); } } },
    tuning: { isOpen: false, pauseKey() { const o = this.isOpen; this.isOpen = false; if (o) log.push('tune'); return o; } },
    interiors: { panel: false, pauseKey() { const o = this.panel; this.panel = false; if (o) log.push('panel'); return o; } },
    wallet: { open: false, closeShop() { this.open = false; log.push('shop'); } },
    menu: {
      opened: false, active: 'resume', parent: null,
      isOpen() { return this.opened; },
      back() { if (!this.opened || this.active === 'resume') return false; this.active = this.parent || 'resume'; this.parent = null; return true; },
    },
  };
  return g;
}

test('in play Back pauses; at the pause hub it leaves', () => {
  const g = fake();
  assert.equal(backStep(g), 'paused');
  assert.equal(g.paused, true);
  assert.equal(backStep(g), 'leave');
});

test('the full map, Tuning and a store panel close before anything else', () => {
  const g = fake();
  g.paused = true; g.menu.opened = true;
  g.map.fullMap.open = true; g.tuning.isOpen = true; g.interiors.panel = true;
  assert.equal(backStep(g), 'paused');
  assert.equal(backStep(g), 'paused');
  assert.equal(backStep(g), 'paused');
  assert.deepEqual(g.log, ['map', 'tune', 'panel']);
  assert.equal(backStep(g), 'leave');
});

test('a pause sub-screen goes back to its parent, then the hub, then leaves', () => {
  const g = fake();
  g.paused = true; g.menu.opened = true; g.menu.active = 'customize'; g.menu.parent = 'garage';
  assert.equal(backStep(g), 'paused');
  assert.equal(g.menu.active, 'garage');
  assert.equal(backStep(g), 'paused');
  assert.equal(g.menu.active, 'resume');
  assert.equal(backStep(g), 'leave');
});

test('the Jobs panel: Back goes one level up, then closes, and never leaves the game', () => {
  const g = fake();
  g.paused = true; // moving or flying: the panel holds the pause itself, with no menu open
  g.phone = { depth: 2, isOpen() { return this.depth > 0; }, back() { this.depth--; if (!this.depth) g.paused = false; } };
  assert.equal(backStep(g), 'paused');
  assert.equal(g.phone.depth, 1);
  assert.equal(backStep(g), 'paused');
  assert.equal(g.phone.depth, 0);
  assert.equal(g.menu.opened, false);
});

test('the bust prompt keeps the game up and Back chooses nothing', () => {
  const g = fake();
  g.paused = true;
  g.police = { bustOpen: true };
  assert.equal(backStep(g), 'paused');
  assert.equal(g.police.bustOpen, true);
  assert.deepEqual(g.log, []);
});

test('the travel prompt takes Stay, the radio picker closes', () => {
  const g = fake();
  g.travelPrompt = { open: true, isOpen() { return this.open; }, stay() { this.open = false; g.log.push('stay'); } };
  g.radio = { pickerOpen: true, closePicker() { this.pickerOpen = false; g.log.push('radio'); } };
  assert.equal(backStep(g), 'paused');
  assert.equal(backStep(g), 'paused');
  assert.deepEqual(g.log, ['stay', 'radio']);
  assert.equal(g.paused, false);
});

test('no game: leave', () => assert.equal(backStep(null), 'leave'));
