// SB:B4 light and night: the pure rules (lamp switch hours, shadow settings
// per tier, neon halo placement, the brightness floor) and the time-of-day
// curves of the sun they lean on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LAMP_ON_HOUR, LAMP_OFF_HOUR, LAMP_RAMP_H, lampsOn, lampLevel, shadowSettings, shadowLength, NIGHT_FLOOR, NIGHT_CEIL, luma, litFronts, frontHalos, neonHalos, HALOS_PER_FRONT, HALO_DIM } from '../src/core/nightlook.js';
import { TIERS, TIER_NAMES } from '../src/core/tiers.js';
import { skyAt, nightAt } from '../src/systems/daynight.js';
import { MIN_LY } from '../src/render/shadowframe.js';

test('lamps switch on before sunset and off after sunrise, as a short ramp', () => {
  assert.equal(lampsOn(12), false);
  assert.equal(lampsOn(LAMP_ON_HOUR - 0.01), false);
  assert.equal(lampsOn(LAMP_ON_HOUR), true);
  assert.equal(lampsOn(23.9), true);
  assert.equal(lampsOn(0), true);
  assert.equal(lampsOn(LAMP_OFF_HOUR - 0.01), true);
  assert.equal(lampsOn(LAMP_OFF_HOUR), false);
  assert.equal(lampsOn(24 + 13), false, 'hours wrap');
  assert.equal(lampsOn(NaN), true, 'a bad hour reads as midnight');
  assert.equal(lampLevel(12), 0);
  assert.equal(lampLevel(LAMP_ON_HOUR), 0);
  assert.ok(Math.abs(lampLevel(LAMP_ON_HOUR + LAMP_RAMP_H / 2) - 0.5) < 1e-9);
  assert.equal(lampLevel(LAMP_ON_HOUR + LAMP_RAMP_H), 1);
  assert.equal(lampLevel(2), 1);
  assert.ok(Math.abs(lampLevel(LAMP_OFF_HOUR - LAMP_RAMP_H / 2) - 0.5) < 1e-9);
  // Never a step: no jump over 0.1 across a minute of game time.
  let prev = lampLevel(0);
  for (let h = 1 / 60; h < 24; h += 1 / 60) {
    const v = lampLevel(h);
    assert.ok(Math.abs(v - prev) <= 0.1, `jump at ${h.toFixed(2)}`);
    assert.ok(v >= 0 && v <= 1);
    prev = v;
  }
});

test('the lamps are on while the sun is still up, and through every dark hour', () => {
  const S = {};
  skyAt(LAMP_ON_HOUR, S);
  assert.ok(S.sunY > 0.1, 'sun above the horizon at the switch');
  assert.ok(nightAt(LAMP_ON_HOUR) < 0.1, 'the sky is still a day sky');
  for (let h = 0; h < 24; h += 0.1) if (nightAt(h) > 0.3) assert.ok(lampLevel(h) > 0.9, `dark and unlit at ${h.toFixed(1)}`);
});

test('sun curve: up at noon, low and warm at sunset, moonlight from above at night', () => {
  const noon = skyAt(12.9, {}), eve = skyAt(18.8, {}), dawn = skyAt(6.9, {}), night = skyAt(23, {});
  assert.ok(noon.sunY > 0.9);
  const deg = (y) => (Math.asin(y) * 180) / Math.PI;
  assert.ok(deg(eve.sunY) > 4 && deg(eve.sunY) < 14, `sunset sun at ${deg(eve.sunY).toFixed(1)} degrees`);
  assert.ok(deg(dawn.sunY) > 2 && deg(dawn.sunY) < 14);
  assert.ok(eve.sunX < -0.5 && dawn.sunX > 0.5, 'sets west, rises east');
  // Warm: red well over blue in the light color at sunset, near white at noon.
  const rb = (hex) => ((hex >> 16) & 255) / Math.max(1, hex & 255);
  assert.ok(rb(eve.sunColor) > 1.6 && rb(noon.sunColor) < 1.2);
  assert.ok(night.sunY < 0 && night.sunDirY >= 0.2, 'the light never comes from below');
  // Long shadows at sunset: over three times the caster's height; short at noon.
  assert.ok(shadowLength(eve.sunDirY) > 3, `sunset shadow ${shadowLength(eve.sunDirY).toFixed(1)}`);
  assert.ok(shadowLength(noon.sunDirY) < 0.5);
  assert.ok(Math.abs(shadowLength(0.01) - shadowLength(MIN_LY)) < 1e-9, 'capped at the shadow frame\'s lowest sun');
  // Colors move without jumps through the whole day (no banding in time).
  let p = skyAt(0, {});
  for (let h = 0.02; h <= 24; h += 0.02) {
    const q = skyAt(h, {});
    for (const k of ['sky', 'horizon', 'fog']) for (const sh of [16, 8, 0]) assert.ok(Math.abs(((q[k] >> sh) & 255) - ((p[k] >> sh) & 255)) <= 8, `${k} jumps at ${h.toFixed(2)}`);
    p = q;
  }
});

test('shadow settings follow the tier table', () => {
  assert.equal(shadowSettings('Low').map, 0, 'Low: no shadow map');
  assert.equal(TIERS.Low.shadows, 'blob');
  assert.equal(shadowSettings('Normal').map, 1024);
  assert.equal(shadowSettings('High').map, 2048);
  assert.ok(shadowSettings('Normal').soft && shadowSettings('High').soft);
  assert.ok(shadowSettings('Normal').radius >= 1.5 && shadowSettings('High').radius > shadowSettings('Normal').radius);
  for (const n of TIER_NAMES) assert.ok(TIERS[n].shadows.includes(String(shadowSettings(n).map || 'blob')), n);
  assert.equal(shadowSettings('nope'), shadowSettings('Normal'));
});

test('brightness floor and luma', () => {
  assert.ok(NIGHT_FLOOR >= 0.18 && NIGHT_CEIL <= 0.35 && NIGHT_FLOOR < NIGHT_CEIL);
  assert.equal(luma(0, 0, 0), 0);
  assert.ok(Math.abs(luma(255, 255, 255) - 1) < 1e-9);
  assert.ok(luma(0, 255, 0) > luma(255, 0, 0) && luma(255, 0, 0) > luma(0, 0, 255));
});

const front = (id, over = {}, rec = {}) => ({
  id, real: false, ox: 100, oz: 50 + id * 20, tx: 0, tz: 1, nx: 1, nz: 0, w: 14, h: 12,
  recipe: { gf: 4, parapet: 1.2, porch: false, porchD: 0, fin: false, blade: '', neon: 0xff3a8c, neon2: 0x2ee6ff, ...rec }, ...over,
});

test('neon halos sit on the lit signs, in front of the face, in the sign color', () => {
  const plain = frontHalos(front(0));
  assert.equal(plain.length, 2);
  for (const p of plain) {
    assert.ok(p.x > 100 && p.x < 101.5, 'just in front of the face');
    assert.ok(p.z > 50 && p.z < 64, 'within the width');
    assert.ok(p.y > 4 && p.y < 12, 'on the face');
    assert.ok(p.r > p.g && p.r > p.b && p.r <= HALO_DIM + 1e-9, 'dimmed sign color');
    assert.ok(p.size > 0);
  }
  const porch = frontHalos(front(1, {}, { porch: true, porchD: 2.5 }));
  assert.ok(porch.every((p) => Math.abs(p.x - 102.85) < 1e-9 && p.y < 5), 'on the porch edge');
  const fin = frontHalos(front(2, {}, { fin: true, blade: 'CONGRESS' }));
  assert.equal(fin.length, HALOS_PER_FRONT);
  assert.ok(fin.filter((p) => Math.abs(p.z - (50 + 40 + 7)) < 1e-9).length === 2, 'two up the blade');
  assert.ok(Math.max(...fin.map((p) => p.y)) < 12 + 2.6);
  assert.deepEqual(frontHalos({ ...front(3), recipe: null }), []);
});

test('the lit set repeats the front mesh: map names first, then by id, up to the cap', () => {
  const fs = [front(0), front(1, { real: true }), front(2), front(3, { real: true })];
  assert.deepEqual(litFronts(fs, 3).map((f) => f.id), [1, 3, 0]);
  assert.equal(neonHalos(fs, 0).length, 0, 'no halos on a tier without neon glow');
  assert.equal(neonHalos(null, 5).length, 0);
  assert.equal(neonHalos(fs, 2).length, 4);
  assert.ok(neonHalos(fs, 99).length <= fs.length * HALOS_PER_FRONT);
  assert.deepEqual(neonHalos(fs, 4), neonHalos(fs, 4), 'the same every time');
  assert.equal(TIERS.Low.neonGlow, false);
});

test('street lamps: a share of districts are cool LED, the same every time', async () => {
  const { lampIsLed, LED_SHARE } = await import('../src/core/nightlook.js');
  let led = 0, n = 0;
  for (let x = -6000; x < 6000; x += 240) for (let z = -6000; z < 6000; z += 240) { n++; if (lampIsLed(x + 5, z + 5)) led++; }
  assert.ok(Math.abs(led / n - LED_SHARE) < 0.08, `LED share ${led / n}`);
  assert.equal(lampIsLed(1234, -987), lampIsLed(1234, -987));
  // One cell is one tone.
  assert.equal(lampIsLed(250, 250), lampIsLed(470, 470));
});
