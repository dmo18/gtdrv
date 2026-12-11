import test from 'node:test';
import assert from 'node:assert/strict';
import { HUD_SIZES, DEFAULT_HUD_SIZE, hudSizeName, hudScale, MIN_TARGET_PX, MIN_LABEL_PX, MIN_TEXT_PX } from '../src/core/hudsize.js';
import { defaultProgress, sanitizeProgress } from '../src/core/save.js';

test('HUD size: Medium is the default (0.49.2), Large is the old layout', () => {
  assert.equal(DEFAULT_HUD_SIZE, 'medium');
  assert.deepEqual(hudScale('large'), { k: 1, t: 1, w: 1 });
  assert.equal(hudSizeName('huge'), 'medium');
  assert.equal(hudSizeName(undefined), 'medium');
});

test('HUD size: the smallest controls keep a 48 px target at every size, and sizes grow in order', () => {
  // The smallest cells are 48 px at Large (fan, MORE, BOOST, pause); styles.js adds a hit margin of
  // 4 px (Medium) or 5 px (Small) before the zoom. Faces stay 40 px or more.
  const margin = { small: 5, medium: 4, large: 0 };
  let prev = 0;
  for (const n of HUD_SIZES) {
    const v = hudScale(n);
    assert.ok(48 * v.k >= 40, `${n} face ${48 * v.k}`);
    assert.ok((48 + 2 * margin[n]) * v.k >= MIN_TARGET_PX, `${n} target ${(48 + 2 * margin[n]) * v.k}`);
    assert.ok(v.k > prev && v.t >= v.k && v.t <= 1 && v.w <= 1);
    prev = v.k;
  }
  assert.equal(MIN_TARGET_PX, 48);
  assert.ok(MIN_LABEL_PX >= 10 && MIN_TEXT_PX >= 11);
});

test('HUD size: saved setting is kept, an unknown or missing one loads as the default', () => {
  assert.equal(defaultProgress().settings.hudSize, 'medium');
  const p = defaultProgress();
  p.settings.hudSize = 'large';
  assert.equal(sanitizeProgress(JSON.parse(JSON.stringify(p))).settings.hudSize, 'large');
  p.settings.hudSize = 'small';
  assert.equal(sanitizeProgress(JSON.parse(JSON.stringify(p))).settings.hudSize, 'small');
  p.settings.hudSize = '<b>';
  assert.equal(sanitizeProgress(JSON.parse(JSON.stringify(p))).settings.hudSize, 'medium');
  delete p.settings.hudSize;
  assert.equal(sanitizeProgress(JSON.parse(JSON.stringify(p))).settings.hudSize, 'medium');
});

test('HUD size: a 0.49.0 save on the old default Small moves to Medium once, a chosen size stays', () => {
  const old = defaultProgress();
  delete old.settings.hudSizeV;
  old.settings.hudSize = 'small';
  const a = sanitizeProgress(JSON.parse(JSON.stringify(old)));
  assert.equal(a.settings.hudSize, 'medium');
  assert.equal(a.settings.hudSizeV, 2);
  old.settings.hudSize = 'large';
  assert.equal(sanitizeProgress(JSON.parse(JSON.stringify(old))).settings.hudSize, 'large');
  // picked Small after 0.49.2: kept across reloads
  a.settings.hudSize = 'small';
  const b = sanitizeProgress(JSON.parse(JSON.stringify(a)));
  assert.equal(sanitizeProgress(JSON.parse(JSON.stringify(b))).settings.hudSize, 'small');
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
