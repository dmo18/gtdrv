import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { SKY_PHOTOS, SKY_WEATHER, skyPhotoMix, skyPhotoTurn } from '../src/core/skyphotos.js';
import { skyAt } from '../src/systems/daynight.js';

const manifest = JSON.parse(readFileSync(new URL('../public/sky/manifest.json', import.meta.url), 'utf8'));
const bySlot = new Map(manifest.skies.map((s) => [s.slot, s]));

test('every sky picture in the table ships, is CC0 and matches its measured sun and horizon', () => {
  const names = [...SKY_PHOTOS.map((p) => p.name), SKY_WEATHER.overcast.name, SKY_WEATHER.rain.name];
  let bytes = 0;
  for (const name of names) {
    const m = bySlot.get(name);
    assert.ok(m, `${name} is in the manifest`);
    assert.equal(m.license, 'CC0 1.0 Universal');
    assert.equal(m.attributionRequired, false);
    assert.equal(m.horizonClutterDeg, 0, `${name}: nothing stands on the horizon`);
    assert.equal(statSync(new URL(`../public/sky/${m.file}`, import.meta.url)).size, m.bytes);
    bytes += m.bytes;
  }
  assert.equal(manifest.skies.length, names.length, 'no picture ships unused');
  assert.ok(bytes < 1024 * 1024, `the set stays under 1 MB (${bytes})`);
  for (const p of SKY_PHOTOS) {
    const m = bySlot.get(p.name);
    if (p.sunTurn !== null) assert.equal(p.sunTurn, m.sunTurn, `${p.name} sun`);
    assert.deepEqual(p.horizon, m.horizon, `${p.name} horizon`);
  }
  assert.deepEqual(SKY_WEATHER.overcast.horizon, bySlot.get('overcast').horizon);
  assert.deepEqual(SKY_WEATHER.rain.horizon, bySlot.get('storm').horizon);
});

test('one picture or a blend of two neighbors at every hour, with no jump', () => {
  const o = { a: 0, b: 0, t: 0 };
  let prev = null;
  for (let h = 0; h < 24; h += 0.01) {
    skyPhotoMix(h, o);
    assert.ok(o.t >= 0 && o.t <= 1, `share at ${h}`);
    assert.equal(o.b, (o.a + 1) % SKY_PHOTOS.length);
    // The share of each picture moves smoothly from one hour to the next.
    const w = new Array(SKY_PHOTOS.length).fill(0);
    w[o.a] += 1 - o.t; w[o.b] += o.t;
    if (prev) for (let i = 0; i < w.length; i++) assert.ok(Math.abs(w[i] - prev[i]) < 0.08, `picture ${i} at ${h.toFixed(2)}`);
    prev = w;
  }
  assert.equal(SKY_PHOTOS[skyPhotoMix(12).a].name, 'noon');
  assert.equal(SKY_PHOTOS[skyPhotoMix(2).a].name, 'night');
  assert.equal(SKY_PHOTOS[skyPhotoMix(23.5).a].name, 'night');
  assert.equal(SKY_PHOTOS[skyPhotoMix(18.6).a].name, 'sunset');
});

test('a picture is turned so its sun stands at the game sun, exactly at its own hour', () => {
  for (let i = 0; i < SKY_PHOTOS.length; i++) {
    const p = SKY_PHOTOS[i];
    if (p.sunTurn === null) continue;
    const s = skyAt(p.hour);
    const az = Math.atan2(s.sunZ, s.sunX);
    // Across coordinate of the game sun's direction in the turned picture.
    const u = az / (Math.PI * 2) + skyPhotoTurn(i, p.hour, az);
    assert.ok(Math.abs(u - p.sunTurn) < 1e-9, p.name);
    // An hour later it has drifted by a few degrees only.
    const s2 = skyAt(p.hour + 1), az2 = Math.atan2(s2.sunZ, s2.sunX);
    const off = Math.abs(az2 / (Math.PI * 2) + skyPhotoTurn(i, p.hour + 1, az2) - p.sunTurn) * 360;
    assert.ok(off > 1 && off < 12, `${p.name} drift ${off}`);
  }
});
