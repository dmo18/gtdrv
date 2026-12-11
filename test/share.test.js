// Sharing photos and replay clips (core/share.js, the panels' wiring).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  pickVideoType, VIDEO_TYPES, extFor, clipName, canShareFile, hasShareSheet, shareOrSave, clipSize, markLayout,
  SHARE_TEXT, CLIP_MAX_W,
} from '../src/core/share.js';

test('video kind: MP4 first, WebM next, none without a recorder', () => {
  assert.equal(pickVideoType(null), '');
  assert.equal(pickVideoType({}), '');
  assert.equal(pickVideoType({ isTypeSupported: () => true }), VIDEO_TYPES[0]);
  assert.equal(pickVideoType({ isTypeSupported: (t) => t.startsWith('video/webm') }), 'video/webm;codecs=vp9');
  assert.equal(pickVideoType({ isTypeSupported: (t) => { if (t.includes('mp4')) throw new Error('x'); return t === 'video/webm'; } }), 'video/webm');
  assert.equal(pickVideoType({ isTypeSupported: () => false }), '');
});

test('file names carry the brand and the right ending', () => {
  assert.equal(extFor('video/mp4;codecs=avc1'), 'mp4');
  assert.equal(extFor('video/webm'), 'webm');
  assert.equal(extFor('image/png'), 'png');
  assert.equal(clipName(3, 'video/mp4'), 'palmjacked-clip-3.mp4');
  assert.equal(clipName(0, 'video/webm'), 'palmjacked-clip-1.webm');
});

test('share text: the tagline and the hashtag, no dashes, no link', () => {
  assert.match(SHARE_TEXT, /#Palmjacked/);
  assert.ok(!/[–—]/.test(SHARE_TEXT));
  assert.ok(!/https?:/.test(SHARE_TEXT), 'no domain until it is reserved');
});

test('share sheet: used when it takes files, cancel is not a failure, else the file is saved', async () => {
  const file = { name: 'a.png' };
  assert.equal(canShareFile(null, file), false);
  assert.equal(hasShareSheet({ share() {} }), false);
  let shared = null, saved = 0;
  const nav = { canShare: () => true, share: async (d) => { shared = d; } };
  assert.equal(await shareOrSave(nav, file, () => { saved++; }), 'shared');
  assert.deepEqual(shared.files, [file]);
  assert.equal(shared.text, SHARE_TEXT);
  assert.equal(saved, 0);
  const abort = { canShare: () => true, share: async () => { const e = new Error('x'); e.name = 'AbortError'; throw e; } };
  assert.equal(await shareOrSave(abort, file, () => { saved++; }), 'closed');
  assert.equal(saved, 0);
  const denied = { canShare: () => true, share: async () => { const e = new Error('x'); e.name = 'NotAllowedError'; throw e; } };
  assert.equal(await shareOrSave(denied, file, () => { saved++; }), 'saved');
  const noFiles = { canShare: () => false, share: async () => { throw new Error('never'); } };
  assert.equal(await shareOrSave(noFiles, file, () => { saved++; }), 'saved');
  assert.equal(saved, 2);
  assert.equal(await shareOrSave(null, file, () => false), 'failed');
  assert.equal(await shareOrSave(null, file, () => { throw new Error('x'); }), 'failed');
});

test('clip size: at most 1280 wide, even numbers, the shape kept', () => {
  const o = clipSize(2340, 1080);
  assert.equal(o.w, CLIP_MAX_W);
  assert.equal(o.h % 2, 0);
  assert.ok(Math.abs(o.w / o.h - 2340 / 1080) < 0.01);
  assert.deepEqual(clipSize(915, 411), { w: 916, h: 412 });
});

test('mark: bottom right, readable on a phone, small against the picture', () => {
  for (const [w, h] of [[915, 412], [2340, 1080], [320, 180]]) {
    const m = markLayout(w, h);
    assert.ok(m.size >= 14);
    assert.ok(m.size <= h * 0.08);
    assert.ok(m.x < w && m.x > w * 0.9);
    assert.ok(m.y < h && m.y > h * 0.9);
  }
});

test('replay in node: the clip button is refused without a recorder, state stays idle', async () => {
  const { createReplaySystem } = await import('../src/systems/replay.js');
  const toasts = [];
  const game = { vehicles: [], time: 0, events: { emit() {} }, hud: { toast: (t) => toasts.push(t) }, player: { vehicle: null, walker: null } };
  const sys = createReplaySystem(game, null);
  assert.equal(sys.clip(), false, 'not open');
  assert.equal(sys.clipState, 'idle');
  assert.equal(typeof game.onDrawn, 'function');
  game.onDrawn();
});

test('wiring: photo SHARE and replay SHARE (SAVE without a share sheet) buttons, game calls onDrawn after the draw', () => {
  const pm = readFileSync(new URL('../src/ui/photomode.js', import.meta.url), 'utf8');
  assert.match(pm, /'Share the photo'/);
  const rp = readFileSync(new URL('../src/ui/replay.js', import.meta.url), 'utf8');
  assert.match(rp, /outBtn\('SHARE'/);
  assert.match(rp, /outBtn\('SAVE'/, 'SAVE sits beside SHARE (owner 2026-12-11: share and download)');
  assert.ok(!/'CLIP'/.test(rp), 'the replay button never reads CLIP (owner 2026-12-10: no share button found)');
  const ch = readFileSync(new URL('../src/ui/highlights.js', import.meta.url), 'utf8');
  assert.match(ch, /SHARE \+ 'SHARE'/);
  assert.match(ch, /SAVE \+ 'SAVE'/);
  assert.match(pm, /'SAVE'/);
  const g = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  assert.ok(g.indexOf('game.onDrawn()') > g.indexOf('renderer.render(scene, camera)'));
  for (const f of ['../src/core/share.js', '../src/ui/sharemark.js', '../src/ui/cliprec.js', '../src/ui/fileout.js']) {
    const t = readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.ok(!/[–—]/.test(t), f);
    assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon/.test(t), f + ': no network');
  }
});

test('clip end card: fades in fast, holds, 1 to 2 s long, tagline without dashes', async () => {
  const { outroAlpha, OUTRO_S, OUTRO_FADE_S, TAG_LINE } = await import('../src/core/share.js');
  assert.equal(outroAlpha(0), 0);
  assert.equal(outroAlpha(-1), 0);
  assert.ok(outroAlpha(OUTRO_FADE_S / 2) > 0 && outroAlpha(OUTRO_FADE_S / 2) < 1);
  assert.equal(outroAlpha(OUTRO_FADE_S), 1);
  assert.equal(outroAlpha(OUTRO_S), 1);
  assert.ok(OUTRO_S >= 1 && OUTRO_S <= 2);
  assert.ok(!/[–—]/.test(TAG_LINE));
});

test('highlight chip SHARE and SAVE: open the kept clip and send its video once made', async () => {
  const { createHighlightSystem } = await import('../src/systems/highlights.js');
  const calls = [];
  const game = {
    events: { on() {}, emit() {} },
    replay: {
      active: false, save: () => 12, openSaved: () => { calls.push('open'); return true; },
      shareClip: () => { calls.push('share'); return true; }, saveClip: () => { calls.push('save'); return true; },
    },
  };
  const sys = createHighlightSystem(game, null);
  assert.equal(sys.share(), false, 'no chip showing: nothing to share');
  sys.core.note('Big air');
  for (let i = 0; i < 120; i++) sys.fixedUpdate(1 / 60);
  assert.equal(sys.chip, 'Big air');
  assert.equal(sys.share(), true);
  assert.deepEqual(calls, ['open', 'share']);
  assert.equal(sys.chip, '', 'the chip goes away');
  const sys2 = createHighlightSystem(game, null);
  sys2.core.note('Escape');
  for (let i = 0; i < 120; i++) sys2.fixedUpdate(1 / 60);
  assert.equal(sys2.save(), true);
  assert.deepEqual(calls, ['open', 'share', 'open', 'save']);
});
