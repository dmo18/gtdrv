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

test('no game: leave', () => assert.equal(backStep(null), 'leave'));
