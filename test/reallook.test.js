import test from 'node:test';
import assert from 'node:assert/strict';
import { realLookWanted, wetWanted, groundLod, nextLevel, levelWanted, cappedRatio, REAL_RATIO, LEVELS } from '../src/render/reallook.js';
import { sharpWanted, sharpCode } from '../src/render/citypatch.js';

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

test('slow seconds step the real look down, and it does not climb back into the slow level', () => {
  const st = { level: 1, slow: 0, fast: 0, floor: 0 };
  assert.equal(nextLevel(st, 30), 1); // one slow second is not enough
  assert.equal(nextLevel(st, 30), 2);
  for (let i = 0; i < 20; i++) nextLevel(st, 60);
  assert.equal(st.level, 2);
  for (let i = 0; i < 20; i++) nextLevel(st, 20);
  assert.equal(st.level, LEVELS.length - 1);
});

test('spare frame rate steps the real look up', () => {
  const st = { level: 1, slow: 0, fast: 0, floor: 0 };
  for (let i = 0; i < 6; i++) nextLevel(st, 60);
  assert.equal(st.level, 0);
});

test('the address can hold one level', () => {
  assert.equal(levelWanted('?look=real'), -1);
  assert.equal(levelWanted('?level=1'), 0);
  assert.equal(levelWanted('?level=9'), -1);
});

test('the screen is drawn no sharper than the cap while the look is on', () => {
  assert.equal(cappedRatio(2.45, true), REAL_RATIO);
  assert.equal(cappedRatio(1, true), 1);
  assert.equal(cappedRatio(2.45, false), 2.45);
});

test('a level that was too slow is tried again only after a long fast run', () => {
  const st = { level: 2, slow: 0, fast: 0, floor: 2 };
  for (let i = 0; i < 29; i++) nextLevel(st, 60);
  assert.equal(st.level, 2);
  nextLevel(st, 60);
  assert.equal(st.level, 1);
});

test('the sharp look is only on when the page asks for it', () => {
  assert.equal(sharpWanted('?look=sharp'), true);
  assert.equal(sharpWanted('?autostart&look=sharp&wet=1'), true);
  assert.equal(sharpWanted('?look=real'), false);
  assert.equal(sharpWanted(''), false);
});

test('lawns and windowed walls keep the normal shader under the sharp look', () => {
  assert.equal(sharpCode('rw-city|cover', true), false);
  assert.equal(sharpCode('rw-city', true), true);
  assert.equal(sharpCode('rw-city|win', true), false);
  assert.equal(sharpCode('rw-city', false), false);
});
