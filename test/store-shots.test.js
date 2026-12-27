import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SCENES, pickScenes } from '../scripts/store-scenes.mjs';
import { VEHICLE_SPECS } from '../src/entities/vehicle.js';
import { BOAT_SPECS } from '../src/entities/boat.js';
import { AIRCRAFT_SPECS } from '../src/entities/aircraft.js';

test('store shots: eight scenes (Play takes at most 8), each with its own id and a short caption', () => {
  assert.equal(SCENES.length, 8);
  assert.equal(new Set(SCENES.map((s) => s.id)).size, 8);
  for (const s of SCENES) {
    assert.ok(s.caption.length > 0 && s.caption.length <= 28, s.caption);
    assert.doesNotMatch(s.caption, /[\u2013\u2014]|free|best|#1/i, s.caption);
    assert.equal(typeof s.run, 'function');
  }
});

test('store shots: every car named by a scene exists', () => {
  for (const s of SCENES) for (const c of s.cars) assert.ok(VEHICLE_SPECS[c] || BOAT_SPECS[c] || AIRCRAFT_SPECS[c], `${s.id}: ${c}`);
});

test('store shots: a rebuilt car retakes only its own pictures', () => {
  assert.equal(pickScenes().length, 8);
  assert.deepEqual(pickScenes({ cars: ['baywood-grand'] }).map((s) => s.id), ['ocean-drive', 'tuning']);
  assert.deepEqual(pickScenes({ only: ['1', 'tuning'] }).map((s) => s.id), ['police-chase', 'tuning']);
  assert.deepEqual(pickScenes({ cars: ['cartway'] }), []);
  assert.throws(() => pickScenes({ only: ['downtown'] }), /unknown scene/);
});

test('store shots: the game is opened on South Beach only', () => {
  const src = readFileSync(new URL('../scripts/store-shots.mjs', import.meta.url), 'utf8') + readFileSync(new URL('../scripts/store-scenes.mjs', import.meta.url), 'utf8');
  assert.deepEqual([...src.matchAll(/map=([\w-]+)/g)].map((m) => m[1]), ['south-beach']);
  assert.doesNotMatch(src, /miami-(downtown|north|west|south|beach)/);
});
