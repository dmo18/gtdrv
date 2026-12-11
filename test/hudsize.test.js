import test from 'node:test';
import assert from 'node:assert/strict';
import { HUD_SIZES, DEFAULT_HUD_SIZE, hudSizeName, hudScale } from '../src/core/hudsize.js';
import { defaultProgress, sanitizeProgress } from '../src/core/save.js';

test('HUD size: Small is the default, Large is the old layout', () => {
  assert.equal(DEFAULT_HUD_SIZE, 'small');
  assert.deepEqual(hudScale('large'), { k: 1, t: 1, w: 1 });
  assert.equal(hudSizeName('huge'), 'small');
  assert.equal(hudSizeName(undefined), 'small');
});

test('HUD size: controls shrink 25 to 35 percent at Small, more than the HUD text, and grow with each step', () => {
  const s = hudScale('small');
  assert.ok(s.k >= 0.65 && s.k <= 0.75, `small k ${s.k}`);
  assert.ok(s.t > s.k && s.t < 1);
  let prev = 0;
  for (const n of HUD_SIZES) {
    const v = hudScale(n);
    assert.ok(v.k > prev);
    prev = v.k;
  }
});

test('HUD size: saved setting is kept, an unknown or missing one loads as Small', () => {
  assert.equal(defaultProgress().settings.hudSize, 'small');
  const p = defaultProgress();
  p.settings.hudSize = 'large';
  assert.equal(sanitizeProgress(JSON.parse(JSON.stringify(p))).settings.hudSize, 'large');
  p.settings.hudSize = '<b>';
  assert.equal(sanitizeProgress(JSON.parse(JSON.stringify(p))).settings.hudSize, 'small');
  delete p.settings.hudSize;
  assert.equal(sanitizeProgress(JSON.parse(JSON.stringify(p))).settings.hudSize, 'small');
});

test('a message row that repeats the prompt strip is hidden', async () => {
  const { repeatsStrip } = await import('../src/ui/hud.js');
  assert.equal(repeatsStrip('Gold pin: park in the bay', 'Gold pin: park in the bay'), true);
  assert.equal(repeatsStrip('Gold pin. Park in my bay.', 'Gold pin: park in the bay'), true);
  assert.equal(repeatsStrip('Gold pin: park in the bay', 'Gold pin: park in the bay · 0:31'), true);
  assert.equal(repeatsStrip('You have arrived', 'Gold pin: park in the bay'), false);
  assert.equal(repeatsStrip('Floor it. The season is open.', 'Floor it to the pier'), false);
  assert.equal(repeatsStrip('Anything', ''), false);
});
