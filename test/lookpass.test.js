// Look pass (graphics batch 1, owner 2026-12-18): golden hour about a third
// longer with the day's length unchanged, and the sun-side haze glow.
import test from 'node:test';
import assert from 'node:assert/strict';
import { clockRate, nightAt, GOLDEN_WINDOWS } from '../src/systems/daynight.js';
import { setHazeGlow, HAZE_COL, HAZE_DIR } from '../src/render/hazeglow.js';

function lengths() {
  const N = 4800, dh = 24 / N;
  let oldDay = 0, newDay = 0, oldGold = 0, newGold = 0;
  for (let i = 0; i < N; i++) {
    const h = (i + 0.5) * dh;
    const a = dh / (1 + nightAt(h)), b = dh / clockRate(h);
    oldDay += a; newDay += b;
    if (GOLDEN_WINDOWS.some(([s, e]) => h >= s && h < e)) { oldGold += a; newGold += b; }
  }
  return { oldDay, newDay, oldGold, newGold };
}

test('a whole day lasts as long as before', () => {
  const L = lengths();
  assert.ok(Math.abs(L.newDay / L.oldDay - 1) < 0.002, `${L.newDay} vs ${L.oldDay}`);
});

test('golden hours last about a third longer', () => {
  const L = lengths();
  const k = L.newGold / L.oldGold;
  assert.ok(k > 1.25 && k < 1.4, String(k));
});

test('the clock never stops or runs backward', () => {
  for (let h = 0; h < 24; h += 0.01) assert.ok(clockRate(h) > 0.5 && clockRate(h) < 4, String(h));
});

test('haze glow: strongest with a low sun, none at night or under cloud', () => {
  setHazeGlow(-0.9, 0.12, 0.3, 1, 0.6, 0.3, 0, 1);
  const low = HAZE_COL.x;
  assert.ok(Math.abs(Math.hypot(HAZE_DIR.x, HAZE_DIR.y, HAZE_DIR.z) - 1) < 1e-9);
  setHazeGlow(0, 1, 0.2, 1, 0.6, 0.3, 0, 1);
  const noon = HAZE_COL.x;
  assert.ok(low > noon * 3 && noon > 0, `${low} ${noon}`);
  setHazeGlow(-0.9, 0.12, 0.3, 1, 0.6, 0.3, 1, 1);
  assert.equal(HAZE_COL.x, 0);
  setHazeGlow(-0.9, 0.12, 0.3, 1, 0.6, 0.3, 0, 0);
  assert.equal(HAZE_COL.x, 0);
});
