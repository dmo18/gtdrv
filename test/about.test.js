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

// ---- legal notices (docs/LEGAL.md) ----
test('About carries the copyright line, the disclaimers and links to the terms and credits pages', () => {
  const root = fakeDoc().createElement('div');
  fillAbout(fakeDoc(), root, { version: '1' });
  const text = root.children.map((c) => c.textContent).join('\n');
  assert.match(text, /\u00a9 2026-2027 Solutions Squad, Inc\. All rights reserved/);
  assert.match(text, /work of fiction/);
  assert.match(text, /vehicle maker/);
  assert.match(text, /Do not copy/);
  assert.match(text, /seizure/);
  assert.match(text, /13 and over/);
  assert.match(text, /no cash value/);
  assert.doesNotMatch(text, /\u00ae|registered trademark/i, 'no registration is claimed');
  assert.doesNotMatch(text, /@/, 'no email address in About (scripts/menu-test.mjs)');
  const hrefs = root.children.filter((c) => c.tag === 'a').map((c) => c.href);
  assert.deepEqual(hrefs, ['privacy.html', 'terms.html', 'credits.html']);
});

test('terms and credits pages exist, agree with the privacy page and claim nothing unconfirmed', () => {
  const read = (f) => readFileSync(new URL('../public/' + f, import.meta.url), 'utf8');
  const terms = read('terms.html'), credits = read('credits.html'), privacy = read('privacy.html');
  for (const page of [terms, credits]) {
    assert.match(page, /Solutions Squad, Inc\./);
    assert.ok(!/<script/.test(page), 'no scripts');
    assert.doesNotMatch(page, /\u00ae|&reg;|registered trademark/i);
    assert.ok(page.includes('play.google.com@solutionssquad.com'), 'same contact as the privacy page');
  }
  for (const word of ['AS IS', 'fiction', 'no cash value', '13 and over', 'seizures', 'Do not imitate', 'not affiliated']) assert.ok(terms.includes(word), word);
  assert.ok(privacy.includes('13 and over'));
  for (const word of ['OpenStreetMap contributors', 'Open Database License', 'three.js authors', 'SIL Open Font License', 'ambientCG', 'Miami-Dade County', 'Overture Maps Foundation', 'Drifty Co.']) assert.ok(credits.includes(word), word);
  const license = readFileSync(new URL('../LICENSE', import.meta.url), 'utf8');
  assert.match(license, /All rights reserved/);
  assert.match(license, /THIRD-PARTY-NOTICES\.md/);
});

// ---- the hidden full reset ----
import { isGameKey, wipeGameData, requestFullReset, applyPendingReset, RESET_FLAG } from '../src/core/reset.js';
import { DEV_KEY } from '../src/core/devtools.js';
import { CODE_TAPS } from '../src/ui/title.js';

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

test('five taps on the version line show the code box; the reset stays hidden until the developer code, and asks before erasing', () => {
  const doc = domDoc();
  let root = doc.createElement('div');
  let resets = 0;
  const mem = new Map();
  const storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  fillAbout(doc, root, { version: '1.0.0', storage, onReset: () => resets++ });
  assert.equal(byRole(root, 'about-reset'), null);
  const ver = byRole(root, 'about-version');
  for (let i = 1; i < CODE_TAPS; i++) ver.click();
  assert.equal(byRole(root, 'about-code-h'), null);
  ver.click();
  assert.ok(byRole(root, 'about-code-h'), 'the fifth tap shows the code box');
  for (let i = 0; i < 12; i++) ver.click();
  assert.equal(root.children.filter((c) => c.dataset.role === 'about-code-row').length, 1, 'more taps add no second box');
  assert.equal(byRole(root, 'about-reset'), null);
  assert.equal(storage.getItem(DEV_KEY), null, 'the taps alone never open the developer tools');
  // On the title (no game) a promo code is sent to the pause menu and a wrong code opens nothing.
  const row = byRole(root, 'about-code-row');
  const box = row.children.find((c) => c.dataset.role === 'about-code-in');
  const redeem = row.children.find((c) => c.dataset.role === 'about-code-redeem');
  box.value = 'SOMEPROMO';
  redeem.click();
  assert.match(byRole(root, 'about-code-msg').textContent, /^Start playing first/);
  assert.equal(byRole(root, 'about-reset'), null);
  // With a game, the box hands the text to game.codes; the developer code shows the developer section at once.
  root = doc.createElement('div');
  const seen = [];
  const codes = { enter(text) { seen.push(text); if (text === 'DEV') { storage.setItem(DEV_KEY, '1'); return { ok: true, kind: 'dev', message: 'on' }; } return { ok: true, kind: 'promo', message: 'Gift: +5 points.' }; } };
  const codeState = { open: false, last: null };
  const done = [];
  fillAbout(doc, root, { version: '1.0.0', storage, codes, codeState, onCode: (r) => done.push(r.kind), onReset: () => resets++ });
  assert.equal(byRole(root, 'about-code-h'), null, 'hidden again on a new visit until the taps');
  for (let i = 0; i < CODE_TAPS; i++) byRole(root, 'about-version').click();
  const row2 = byRole(root, 'about-code-row');
  const box2 = row2.children.find((c) => c.dataset.role === 'about-code-in');
  const redeem2 = row2.children.find((c) => c.dataset.role === 'about-code-redeem');
  box2.value = 'GIFT';
  redeem2.click();
  assert.equal(byRole(root, 'about-code-msg').textContent, 'Gift: +5 points.');
  assert.equal(box2.value, '');
  assert.equal(byRole(root, 'about-reset'), null);
  box2.value = 'DEV';
  redeem2.click();
  assert.deepEqual(seen, ['GIFT', 'DEV']);
  assert.deepEqual(done, ['promo', 'dev']);
  assert.ok(byRole(root, 'about-dev-h'));
  // A redraw of the same About keeps the box open with its last answer.
  const again = doc.createElement('div');
  fillAbout(doc, again, { version: '1.0.0', storage, codes, codeState });
  assert.equal(byRole(again, 'about-code-msg').textContent, 'on');
  byRole(root, 'about-reset').click();
  assert.equal(resets, 0);
  byRole(root, 'about-reset-cancel').click();
  assert.equal(byRole(root, 'about-reset-confirm'), null);
  byRole(root, 'about-reset').click();
  byRole(root, 'about-reset-confirm').click();
  assert.equal(resets, 1);
  assert.equal(root.children.filter((c) => c.dataset.role === 'about-reset-row').length, 1);
});
