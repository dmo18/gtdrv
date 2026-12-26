import test from 'node:test';
import assert from 'node:assert/strict';
import { realLookWanted, wetWanted, groundLod } from '../src/render/reallook.js';

test('the real look is off unless the address asks for it', () => {
  assert.equal(realLookWanted(''), false);
  assert.equal(realLookWanted('?autostart'), false);
  assert.equal(realLookWanted('?look=other'), false);
  assert.equal(realLookWanted('?look=real'), true);
});

test('wetness comes from the address, clamped, else the weather decides', () => {
  assert.equal(wetWanted('?look=real'), -1);
  assert.equal(wetWanted('?wet=nope'), -1);
  assert.equal(wetWanted('?wet=0.4'), 0.4);
  assert.equal(wetWanted('?wet=7'), 1);
  assert.equal(wetWanted('?wet=-2'), 0);
});

test('the ground picture gets coarser with distance and at grazing angles', () => {
  const pix = 0.0016;
  assert.ok(groundLod(5, 0.5, pix) < groundLod(60, 0.5, pix));
  assert.ok(groundLod(30, 0.8, pix) < groundLod(30, 0.1, pix));
  assert.ok(groundLod(0.5, 1, pix) >= 0);
});
