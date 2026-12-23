// A screen Android makes again mid-game comes back in place (owner decision 2026-12-23).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { writeResumeNote, takeResumeNote, askRemade, RESUME_NOTE_KEY, REMADE_WAIT_MS } from '../src/core/resumenote.js';
import { isGameKey } from '../src/core/reset.js';

function fakeStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
}

test('the note is read once, and only for the map it was left on', () => {
  const s = fakeStorage();
  assert.equal(takeResumeNote(s, 'southbeach'), false, 'no note: an ordinary start');
  assert.equal(writeResumeNote(s, 'southbeach'), true);
  assert.equal(takeResumeNote(s, 'southbeach'), true);
  assert.equal(takeResumeNote(s, 'southbeach'), false, 'cleared by the first read');
  writeResumeNote(s, 'southbeach');
  assert.equal(takeResumeNote(s, 'island'), false, 'another map');
  assert.equal(s.m.has(RESUME_NOTE_KEY), false, 'cleared even when it did not match');
});

test('a damaged note, or no storage, is an ordinary start', () => {
  const s = fakeStorage();
  for (const bad of ['', 'x', '[]', 'null', '{"map":3}', JSON.stringify({ map: 'a'.repeat(300) })]) {
    s.setItem(RESUME_NOTE_KEY, bad);
    assert.equal(takeResumeNote(s, 'southbeach'), false, bad.slice(0, 20));
    assert.equal(s.m.has(RESUME_NOTE_KEY), false);
  }
  assert.equal(takeResumeNote(null, 'southbeach'), false);
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() {} };
  assert.equal(takeResumeNote(blocked, 'southbeach'), false);
  assert.equal(writeResumeNote(blocked, 'southbeach'), false);
});

test('a full reset erases the note', () => {
  assert.equal(isGameKey(RESUME_NOTE_KEY), true);
});

test('only the app shell can say the screen was made again', async () => {
  const never = () => {};
  assert.equal(await askRemade(null, never), false, 'a browser');
  assert.equal(await askRemade({}, never), false);
  const calls = [];
  const bridge = (answer) => ({ nativePromise: (plugin, method) => { calls.push(plugin + '.' + method); return answer(); } });
  assert.equal(await askRemade(bridge(() => Promise.resolve({ remade: true })), never), true);
  assert.deepEqual(calls, ['AppLife.launch']);
  assert.equal(await askRemade(bridge(() => Promise.resolve({ remade: false })), never), false);
  assert.equal(await askRemade(bridge(() => Promise.resolve({ remade: 'yes' })), never), false, 'only a real true');
  assert.equal(await askRemade(bridge(() => Promise.resolve(null)), never), false);
  assert.equal(await askRemade(bridge(() => Promise.reject(new Error('no plugin'))), never), false, 'an app without the plugin');
  assert.equal(await askRemade(bridge(() => { throw new Error('bridge down'); }), never), false);
});

test('an answer that never comes does not hold the start', async () => {
  let fire = null, ms = 0;
  const p = askRemade({ nativePromise: () => new Promise(() => {}) }, (fn, t) => { fire = fn; ms = t; });
  assert.equal(ms, REMADE_WAIT_MS);
  fire();
  assert.equal(await p, false);
});

test('main.js resumes only with a note, a saved place and the shell\'s word, and never with ?autostart', () => {
  const src = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(src, /left && !autostart && game\.session\.canContinue\(\) && \(await remade\)/);
  assert.match(src, /playingMap = \(game\.city/, 'the note is written only once play began');
  assert.match(src, /if \(playingMap === null\) return;/);
  const shell = readFileSync(new URL('../android/native/app/src/main/java/com/ssi18/palmjacked/MainActivity.java', import.meta.url), 'utf8');
  assert.match(shell, /registerPlugin\(AppLifePlugin\.class\)/);
  assert.match(shell, /outState\.putBoolean\(STATE_SHOWN, shown\)/, 'a screen never shown (thrown away at launch) is not a resume');
});
