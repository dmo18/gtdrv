// Every success the HUD celebrates gets the chime (systems/audio.js), and
// every event the chime listens for is still emitted by its system, so a
// rename cannot silently mute one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const SUCCESS = { jobDone: 'jobs.js', storyResult: 'story.js', secret: 'secrets.js', hiddenSpot: 'hiddenspots.js', garageFound: 'garages.js', adventureDone: 'adventures.js', turfMark: 'turf.js' };
const dir = new URL('../src/systems/', import.meta.url);
const audio = readFileSync(new URL('audio.js', dir), 'utf8');

test('the audio system chimes on every success event', () => {
  for (const name of ['reward', ...Object.keys(SUCCESS)]) {
    assert.match(audio, new RegExp(`ev\\.on\\('${name}', guard\\(\\(\\) => uiShot\\('chime'`), name);
  }
});

test('each success event is emitted by its system', () => {
  const files = new Set(readdirSync(dir));
  for (const [name, file] of Object.entries(SUCCESS)) {
    assert.ok(files.has(file), file);
    assert.match(readFileSync(new URL(file, dir), 'utf8'), new RegExp(`emit\\((ok \\? )?'${name}'`), `${file} emits ${name}`);
  }
});
