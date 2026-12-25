// The About page states the store facts and the map attribution; the
// privacy contact stays the placeholder literal until the owner replaces it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fillAbout, MAP_CREDIT } from '../src/ui/title.js';

function fakeDoc() {
  return { createElement: (tag) => ({ tag, dataset: {}, children: [], appendChild(c) { this.children.push(c); }, textContent: '' }) };
}

test('About says original, offline, no ads in this version, no real-money sales, and credits OpenStreetMap (ODbL)', () => {
  const root = fakeDoc().createElement('div');
  fillAbout(fakeDoc(), root, { version: '1.2.3' });
  const text = root.children.map((c) => c.textContent).join('\n');
  assert.match(text, /original game/);
  assert.match(text, /offline/);
  assert.match(text, /no ads/);
  assert.match(text, /sells nothing for real money/);
  assert.match(text, /points you earn by playing/);
  assert.doesNotMatch(text, /no purchases/, 'the shops sell for points, so "no purchases" was untrue');
  assert.match(text, /OpenStreetMap/);
  assert.match(text, /ODbL|Open Database License/);
  assert.match(MAP_CREDIT, /OpenStreetMap contributors, ODbL/);
  assert.match(text, /Version 1.2.3/);
});

test('privacy page shows the public contact email', () => {
  const html = readFileSync(new URL('../public/privacy.html', import.meta.url), 'utf8');
  assert.ok(html.includes('play.google.com@solutionssquad.com'));
});

// ---- the hidden full reset ----
import { isGameKey, wipeGameData, requestFullReset, applyPendingReset, RESET_FLAG } from '../src/core/reset.js';
import { DEV_KEY } from '../src/core/devtools.js';

function memStore(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    keys: () => [...m.keys()].sort(),
  };
}

test('full reset erases every game key and keeps purchases and other sites data', () => {
  assert.equal(isGameKey('rustwater.save.v1'), true);
  assert.equal(isGameKey('palmjacked.x'), true);
  assert.equal(isGameKey('ent.v1'), false);
  assert.equal(isGameKey('other'), false);
  const local = memStore({ 'rustwater.save.v1': '{}', 'rustwater.map': 'x', 'rustwater.photos.v1': '[]', 'ent.v1': 'signed', other: '1' });
  const session = memStore({ 'rustwater.travel': 'n' });
  requestFullReset(local, session);
  assert.deepEqual(local.keys(), ['ent.v1', 'other']);
  assert.deepEqual(session.keys(), [RESET_FLAG]);
  // the page-hide save writes the old game back; the next boot erases it again
  local.setItem('rustwater.save.v1', '{"old":1}');
  assert.equal(applyPendingReset(local, session), true);
  assert.deepEqual(local.keys(), ['ent.v1', 'other']);
  assert.deepEqual(session.keys(), []);
  assert.equal(applyPendingReset(local, session), false);
  assert.equal(wipeGameData(null), 0);
});

function domDoc() {
  const el = (tag) => {
    const e = {
      tag, dataset: {}, children: [], listeners: {}, _text: '', disabled: false,
      appendChild(c) { this.children.push(c); return c; },
      addEventListener(t, f) { (this.listeners[t] ||= []).push(f); },
      click() { for (const f of this.listeners.click || []) f(); },
      get textContent() { return this._text; },
      set textContent(v) { this._text = v; this.children = []; },
    };
    return e;
  };
  return { createElement: el };
}
const byRole = (root, role) => {
  for (const c of root.children) {
    if (c.dataset.role === role) return c;
    const f = byRole(c, role);
    if (f) return f;
  }
  return null;
};

test('the reset is hidden until the developer tools are on, taps on the version line do nothing, and it asks before erasing', () => {
  const doc = domDoc();
  let root = doc.createElement('div');
  let resets = 0;
  const mem = new Map();
  const storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  fillAbout(doc, root, { version: '1.0.0', storage, onReset: () => resets++ });
  assert.equal(byRole(root, 'about-reset'), null);
  const ver = byRole(root, 'about-version');
  for (let i = 0; i < 12; i++) ver.click();
  assert.equal(byRole(root, 'about-reset'), null);
  assert.equal(storage.getItem(DEV_KEY), null, 'tapping the version line no longer opens the developer tools');
  // The developer code (systems/codes.js) sets the flag; About then shows the section.
  storage.setItem(DEV_KEY, '1');
  root = doc.createElement('div');
  fillAbout(doc, root, { version: '1.0.0', storage, onReset: () => resets++ });
  byRole(root, 'about-reset').click();
  assert.equal(resets, 0);
  byRole(root, 'about-reset-cancel').click();
  assert.equal(byRole(root, 'about-reset-confirm'), null);
  byRole(root, 'about-reset').click();
  byRole(root, 'about-reset-confirm').click();
  assert.equal(resets, 1);
  assert.equal(root.children.filter((c) => c.dataset.role === 'about-reset-row').length, 1);
});
