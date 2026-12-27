// The starter car's paint (0.58.51, owner 2026-12-20: "the first car ... is
// still purple") and a save that kept the old factory paint.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OLD_STARTER_SPEC as STARTER_SPEC, OLD_STARTER_RGB, starterPaint } from '../src/core/wallet.js';
import { LAB_FLEET } from '../src/entities/labfleet.js';
import { paintCode, codeRgb, codeFinish } from '../src/core/custom.js';

const hue = (rgb) => {
  const r = (rgb >> 16) / 255, g = ((rgb >> 8) & 255) / 255, b = (rgb & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (!d) return 0;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
};

test('the Baywood Grand is factory painted a clear blue, not violet', () => {
  const c = LAB_FLEET[STARTER_SPEC].color;
  assert.notEqual(c, OLD_STARTER_RGB);
  const h = hue(c);
  assert.ok(h >= 200 && h <= 230, `hue ${h.toFixed(0)} is blue`);
});

test('a saved Baywood Grand in the old factory paint comes back in the new one', () => {
  const now = LAB_FLEET[STARTER_SPEC].color;
  assert.equal(starterPaint(STARTER_SPEC, OLD_STARTER_RGB), now);
  const code = paintCode(OLD_STARTER_RGB, 4, 0);
  assert.equal(codeRgb(starterPaint(STARTER_SPEC, code)), now);
  assert.equal(codeFinish(starterPaint(STARTER_SPEC, code)), 4);
});

test('other colors and other cars keep their paint', () => {
  assert.equal(starterPaint(STARTER_SPEC, 0xff0000), 0xff0000);
  assert.equal(starterPaint('causeway-xl', OLD_STARTER_RGB), OLD_STARTER_RGB);
  assert.equal(starterPaint(STARTER_SPEC, undefined), undefined);
});
