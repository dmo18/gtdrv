// SHARE and SAVE without waiting (owner 2026-12-11): the file routes of
// src/ui/fileout.js and the replay's clip flow in systems/replay.js, with
// fakes for the recorder, the share sheet and the Android app's bridge.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFileOut, nativeBridge, toBase64, resultText } from '../src/ui/fileout.js';

const file = (name = 'palmjacked-clip-1.mp4', bytes = 10, type = 'video/mp4') => new File([new Uint8Array(bytes).fill(65)], name, { type });

test('base64 in pieces matches the whole', () => {
  const b = new Uint8Array(100000);
  for (let i = 0; i < b.length; i++) b[i] = (i * 7) & 255;
  assert.equal(toBase64(b), Buffer.from(b).toString('base64'));
  assert.equal(toBase64(new Uint8Array(0)), '');
});

test('bridge: only inside the native app', () => {
  assert.equal(nativeBridge(null), null);
  assert.equal(nativeBridge({ Capacitor: { nativePromise() {}, isNativePlatform: () => false } }), null);
  assert.ok(nativeBridge({ Capacitor: { nativePromise() {}, isNativePlatform: () => true } }));
});

test('app: the file is copied once in pieces, then shared and saved natively', async () => {
  const calls = [];
  const cap = {
    isNativePlatform: () => true,
    nativePromise: async (p, m, o) => { calls.push([p, m, o]); return m === 'save' ? { where: 'gallery' } : undefined; },
  };
  const out = createFileOut({ Capacitor: cap });
  assert.equal(out.isApp, true);
  assert.equal(out.canShare, true, 'the app shares even with no Web Share');
  const f = file('palmjacked-clip-2.mp4', 2 * 1024 * 1024); // two pieces
  out.prepare(f);
  assert.equal(await out.share(f), 'opened');
  assert.equal(await out.save(f), 'gallery');
  const writes = calls.filter((c) => c[1] === 'write');
  assert.equal(writes.length, 2, 'copied once, in two pieces');
  assert.equal(writes[0][2].append, false);
  assert.equal(writes[1][2].append, true);
  const total = writes.reduce((n, c) => n + Buffer.from(c[2].data, 'base64').length, 0);
  assert.equal(total, f.size);
  assert.deepEqual(calls.filter((c) => c[1] !== 'write').map((c) => c[1]), ['share', 'save']);
  assert.ok(calls.every((c) => c[0] === 'ClipFiles'));
});

test('app without the plugin (older build): falls back to the browser routes', async () => {
  let n = 0;
  const cap = { isNativePlatform: () => true, nativePromise: async () => { n++; throw { message: 'unable to find plugin : ClipFiles' }; } };
  const out = createFileOut({ Capacitor: cap, navigator: {} });
  assert.equal(await out.share(file()), 'failed', 'no Web Share in a WebView');
  assert.equal(out.isApp, false);
  assert.equal(n, 1, 'never asks the missing plugin again');
  // The WebView ignores download links: SAVE there must not claim a download.
  const clicked = [];
  const doc = { body: null, createElement: () => ({ style: {}, click() { clicked.push(1); } }) };
  const out2 = createFileOut({ Capacitor: cap, navigator: {}, document: doc });
  assert.equal(await out2.save(file()), 'failed');
  assert.equal(await out2.save(file()), 'failed', 'and not on the second tap either');
  assert.equal(clicked.length, 0);
});

test('report ZIP: the app writes Downloads through the plugin, and the line says only what happened', async () => {
  const { saveLine, shareLine } = await import('../src/ui/feedback.js');
  const seen = [];
  const cap = { isNativePlatform: () => true, nativePromise: async (p, m, a) => { seen.push([m, a.name, a.mime || '']); return m === 'save' ? { where: 'downloads' } : undefined; } };
  const out = createFileOut({ Capacitor: cap });
  const zip = file('Palmjacked-0.58.123-1.zip', 20, 'application/zip');
  const r = await out.save(zip);
  assert.equal(r, 'downloads');
  assert.deepEqual(seen.map((x) => x[0]), ['write', 'save']);
  assert.deepEqual(seen[1], ['save', 'Palmjacked-0.58.123-1.zip', 'application/zip']);
  assert.deepEqual(saveLine(r, true, zip.name), ['Saved to Downloads/Palmjacked: Palmjacked-0.58.123-1.zip', false]);
  // A browser only starts a download: never "saved".
  assert.doesNotMatch(saveLine('downloads', false, zip.name)[0], /saved/i);
  // A failure is said as one, and points at what still works.
  assert.deepEqual(saveLine('failed', true, zip.name, true), ['Could not save the ZIP. Use Share ZIP or Copy text.', true]);
  assert.equal(saveLine('failed', false, zip.name)[1], true);
  // An open share sheet is not a share.
  assert.doesNotMatch(shareLine('opened')[0], /shared/i);
  assert.equal(shareLine('failed')[1], true);
  assert.equal(shareLine('closed')[0], '');
});

test('app on Android 9: SAVE hands the file to the share sheet', async () => {
  const seen = [];
  const cap = { isNativePlatform: () => true, nativePromise: async (p, m) => { seen.push(m); if (m === 'save') throw { message: 'old android' }; } };
  const out = createFileOut({ Capacitor: cap });
  assert.equal(await out.save(file()), 'opened');
  assert.deepEqual(seen, ['write', 'save', 'share']);
});

test('browser: share sheet when the tap is fresh, needtap when it is stale or refused, never a surprise download', async () => {
  let shared = 0;
  const ua = { isActive: true };
  const nav = { userActivation: ua, canShare: () => true, share: async () => { shared++; } };
  const out = createFileOut({ navigator: nav });
  assert.equal(out.isApp, false);
  assert.equal(out.canShare, true);
  assert.equal(await out.share(file()), 'shared');
  ua.isActive = false;
  assert.equal(await out.share(file()), 'needtap');
  assert.equal(shared, 1, 'a stale tap never calls the share sheet');
  ua.isActive = true;
  nav.share = async () => { const e = new Error('x'); e.name = 'NotAllowedError'; throw e; };
  assert.equal(await out.share(file()), 'needtap');
  nav.share = async () => { const e = new Error('x'); e.name = 'AbortError'; throw e; };
  assert.equal(await out.share(file()), 'closed');
  assert.equal(createFileOut({ navigator: {} }).canShare, false);
});

test('browser SAVE: a download link for the file, clicked once', async () => {
  const clicked = [];
  const body = { children: [], appendChild(e) { this.children.push(e); e.parentNode = this; }, removeChild(e) { this.children = this.children.filter((x) => x !== e); } };
  const doc = { body, createElement: () => ({ style: {}, click() { clicked.push({ href: this.href, download: this.download }); } }) };
  const out = createFileOut({ document: doc, navigator: {} });
  assert.equal(await out.save(file('palmjacked-photo-1.png', 5, 'image/png')), 'downloads');
  assert.equal(clicked.length, 1);
  assert.equal(clicked[0].download, 'palmjacked-photo-1.png');
  assert.match(clicked[0].href, /^blob:/);
  assert.equal(body.children.length, 0, 'the link does not stay in the page');
  assert.equal(await createFileOut(null).save(file()), 'failed');
});

test('result lines: plain, no dashes', () => {
  for (const k of ['clip', 'photo']) for (const r of ['gallery', 'downloads', 'failed']) {
    const t = resultText(k, r);
    assert.ok(t.length > 0 && !/[–—]/.test(t), t);
  }
  assert.equal(resultText('clip', 'shared'), '');
});

// A fake browser for the replay: recorder, canvas and window, all in node.
function fakeReplayGame(win) {
  const recs = [];
  class Rec {
    static isTypeSupported(t) { return t === 'video/mp4'; }
    constructor() { recs.push(this); this.state = 'inactive'; }
    start() { this.state = 'recording'; }
    stop() { this.state = 'inactive'; if (this.ondataavailable) this.ondataavailable({ data: new Blob(['v'], { type: 'video/mp4' }) }); setTimeout(() => this.onstop && this.onstop(), 0); }
  }
  const ctx = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (o[k] = () => ({ width: 10, addColorStop() {} }))), set: (o, k, v) => { o[k] = v; return true; } });
  const canvas = () => ({ width: 0, height: 0, getContext: () => ctx, captureStream: () => ({ getTracks: () => [] }) });
  const doc = { createElement: canvas };
  globalThis.window = { MediaRecorder: Rec, ...win };
  const toasts = [], emitted = [];
  const game = {
    vehicles: [], time: 0, paused: false, renderer: { domElement: { width: 640, height: 320 } },
    events: { emit: (...a) => emitted.push(a), on() {} }, hud: { toast: (t) => toasts.push(t) },
    player: { vehicle: { kind: 'car', x: 0, y: 0, z: 0, heading: 0, mesh: null }, walker: null },
    fileOut: createFileOut(win),
  };
  return { game, doc, recs, toasts, emitted };
}

const tick = () => new Promise((r) => setTimeout(r, 5));
function playOut(sys, game) {
  for (let i = 0; i < 60 * 30 && sys.clipState === 'rec'; i++) { sys.always(1 / 60); game.onDrawn(); }
}

test('replay: recording starts when it opens; a SAVE tapped while it records goes out by itself once made', async () => {
  const { createReplaySystem } = await import('../src/systems/replay.js');
  const sent = [];
  const cap = { isNativePlatform: () => true, nativePromise: async (p, m) => { if (m !== 'write') sent.push(m); return m === 'save' ? { where: 'gallery' } : undefined; } };
  const { game, doc, recs, toasts } = fakeReplayGame({ Capacitor: cap });
  try {
    const sys = createReplaySystem(game, doc);
    for (let i = 0; i < 600; i++) { game.time += 1 / 60; sys.fixedUpdate(); }
    assert.ok(sys.seconds > 4);
    assert.equal(sys.open(), true);
    assert.equal(sys.clipState, 'rec', 'the clip records from the first frame');
    assert.equal(recs.length, 1);
    assert.equal(sys.saveClip(), true, 'SAVE works at once');
    assert.equal(sys.clipPending, 'save');
    playOut(sys, game);
    for (let i = 0; i < 20 && !sent.length; i++) await tick();
    assert.equal(sys.clipState, 'ready');
    assert.deepEqual(sent, ['save'], 'saved without a second tap');
    assert.ok(toasts.some((t) => /gallery/.test(t)), toasts.join(' | '));
    assert.equal(sys.player.paused, false, 'the replay plays on after the end card');
    // Later taps send the same file at once, no new recording.
    assert.equal(sys.shareClip(), true);
    for (let i = 0; i < 20 && sent.length < 2; i++) await tick();
    assert.deepEqual(sent, ['save', 'share']);
    assert.equal(recs.length, 1);
    sys.close();
    assert.equal(sys.clipState, 'idle');
  } finally {
    delete globalThis.window;
  }
});

test('replay in a browser: a stale tap leaves SHARE ready (no surprise download); a new open records again', async () => {
  const { createReplaySystem } = await import('../src/systems/replay.js');
  let shared = 0;
  const ua = { isActive: true };
  const nav = { userActivation: ua, canShare: () => true, share: async () => { shared++; } };
  const { game, doc, recs, toasts } = fakeReplayGame({ navigator: nav });
  try {
    const sys = createReplaySystem(game, doc);
    for (let i = 0; i < 600; i++) { game.time += 1 / 60; sys.fixedUpdate(); }
    sys.open();
    assert.equal(sys.shareClip(), true);
    ua.isActive = false; // the browser stops counting the tap while the clip records
    playOut(sys, game);
    for (let i = 0; i < 20 && sys.clipState === 'rec'; i++) await tick();
    assert.equal(sys.clipState, 'ready');
    assert.equal(shared, 0);
    assert.ok(toasts.some((t) => /tap SHARE/.test(t)));
    ua.isActive = true; // the next tap
    sys.shareClip();
    for (let i = 0; i < 20 && !shared; i++) await tick();
    assert.equal(shared, 1);
    sys.close();
    // Opened again: a fresh recording for the new view.
    sys.open();
    assert.equal(sys.clipState, 'rec');
    assert.equal(recs.length, 2);
  } finally {
    delete globalThis.window;
  }
});

// Director brief, first assignment 4: a cached file Android removed made every
// later SHARE fail. The copy is redone once, only on the plugin's "missing".
function appWith(onCall) {
  const calls = [];
  const cap = { isNativePlatform: () => true, nativePromise: async (p, m, o) => { calls.push(m); return onCall(m, o, calls); } };
  return { out: createFileOut({ Capacitor: cap }), calls };
}

test('app: a cached file that went missing is copied again once, then shared', async () => {
  let gone = false;
  const { out, calls } = appWith((m) => {
    if (m === 'write') { gone = false; return undefined; }
    if (gone) throw new Error('missing');
    return m === 'save' ? { where: 'gallery' } : undefined;
  });
  const f = file();
  assert.equal(await out.share(f), 'opened');
  gone = true; // Android cleared the app's cache
  assert.equal(await out.share(f), 'opened');
  assert.deepEqual(calls, ['write', 'share', 'share', 'write', 'share'], 'one new copy, one new ask');
  gone = true;
  assert.equal(await out.save(f), 'gallery');
  assert.equal(await out.share(f), 'opened', 'and it stays copied: no further write');
  assert.equal(calls.filter((m) => m === 'write').length, 3);
});

test('app: still missing after the new copy fails once, with no loop and no share sheet', async () => {
  const { out, calls } = appWith((m) => { if (m !== 'write') throw new Error('missing'); });
  const f = file();
  assert.equal(await out.share(f), 'failed');
  assert.deepEqual(calls, ['write', 'share', 'write', 'share']);
  calls.length = 0;
  assert.equal(await out.save(f), 'failed');
  assert.deepEqual(calls, ['save', 'write', 'save'], 'the save does not fall back to a share sheet without a file');
});

test('app: a failed or closed share is never asked twice', async () => {
  for (const msg of ['share failed', 'canceled', 'bad file']) {
    const { out, calls } = appWith((m) => { if (m === 'share') throw new Error(msg); });
    assert.equal(await out.share(file()), 'failed');
    assert.deepEqual(calls, ['write', 'share'], msg + ': one chooser at most');
  }
});

test('app: the share sheet opening is not called a share, and a second tap opens no second sheet', async () => {
  let release;
  const gate = new Promise((r) => { release = r; });
  const { out, calls } = appWith(async (m) => { if (m === 'share') await gate; });
  const f = file();
  const first = out.share(f);
  assert.equal(await out.share(f), 'busy');
  assert.equal(await out.share(f), 'busy');
  release();
  assert.equal(await first, 'opened');
  assert.equal(calls.filter((m) => m === 'share').length, 1, 'one sheet');
  assert.equal(await out.share(f), 'opened', 'free again afterwards');
  assert.equal(resultText('clip', 'opened'), '');
  assert.equal(resultText('clip', 'busy'), '');
});
