// Cloud saves (docs/CLOUD_SAVES.md): lineage, whole snapshots, restore and
// backup, and two phones against a fake Play Games that can hold conflicts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SAVE_KEY, SAVE_VERSION, defaultProgress, loadProgress, saveProgress } from '../src/core/save.js';
import { EXPLORE_KEY } from '../src/core/explore.js';
import { TEST_FLAG, TEST_PREFIX, profileStorage } from '../src/core/testmode.js';
import { wipeGameData } from '../src/core/reset.js';
import { balance, buy, applyRefunds } from '../src/core/wallet.js';
import { createEvents } from '../src/core/events.js';
import {
  CLOUD_KEY, PENDING_KEY, BACKUP_KEY, collect, encodeSnapshot, decodeSnapshot, decide, defaultRecord, readRecord,
  stageRestore, applyPending, readBackup, hashText,
} from '../src/core/cloudsave.js';
import { createCloudSave, nativeCloud } from '../src/systems/cloudsave.js';
import { statusLine, saveLine } from '../src/ui/cloudsync.js';

function memory(entries = {}) {
  const m = new Map(Object.entries(entries));
  return {
    m, full: false,
    get length() { return m.size; }, key: (i) => [...m.keys()][i],
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem(k, v) { if (this.full && this.full(k)) throw new Error('quota'); m.set(k, String(v)); },
    removeItem: (k) => m.delete(k),
  };
}

// One player account in the cloud. `versions` holds two entries during a conflict.
function cloud() {
  const c = { versions: [], online: true, loseAnswer: false, commits: 0, tag: 0 };
  c.put = (text, device) => { c.versions = [{ text, tag: 't' + ++c.tag, device }]; };
  return c;
}
let ids = 0;
function phone(c, name, opt = {}) {
  const storage = opt.storage || memory();
  const ph = { storage, title: true, reloads: 0, player: 'ana', forgotten: 0, signedIn: true };
  ph.provider = {
    enabled: false,
    async connect() { return !ph.signedIn ? { ok: false, why: 'signedout' } : { ok: true, player: ph.player }; },
    async load() { return c.online ? { ok: true, versions: c.versions.map((v) => ({ ...v })) } : { ok: false, why: 'offline' }; },
    async commit(text, tags) {
      if (ph.before) { const f = ph.before; ph.before = null; await f(); }
      if (c.versions.some((v) => !tags.includes(v.tag))) return { ok: false, why: 'changed' };
      c.commits++;
      c.put(text, name);
      return c.loseAnswer ? new Promise(() => {}) : { ok: true };
    },
    async erase() { c.versions = []; return { ok: true }; },
    async forget() { ph.forgotten++; },
  };
  ph.boot = () => {
    ph.applied = applyPending(storage);
    ph.game = { events: createEvents(), time: 0, progress: loadProgress(storage) };
    ph.title = true;
    ph.cloud = createCloudSave(ph.game, {
      provider: ph.provider, storage, atTitle: () => ph.title, now: () => 1000 + ++ids, newId: () => 'id' + String(++ids).padStart(10, '0'),
      reload: () => { ph.reloads++; ph.reloading = true; }, save: () => saveProgress(storage, ph.game.progress),
    });
  };
  ph.settle = () => { while (ph.reloading) { ph.reloading = false; ph.boot(); } };
  ph.start = async () => { ph.boot(); await ph.cloud.start(); if (ph.reloading) { ph.settle(); await ph.cloud.start(); } ph.title = false; };
  ph.on = async () => { await ph.cloud.turnOn(); if (ph.reloading) { ph.settle(); await ph.cloud.start(); } ph.title = false; };
  ph.earn = (n) => { ph.game.progress.score.total += n; saveProgress(storage, ph.game.progress); };
  ph.pause = async () => { ph.game.time += 100; ph.game.events.emit('pause', true); await ph.cloud.syncNow(); };
  ph.total = () => loadProgress(storage).score.total;
  ph.boot();
  return ph;
}

test('a snapshot carries progress, explore and spots whole, and reads back the same', () => {
  const st = memory();
  const p = defaultProgress();
  p.wallet.grant = 0; // these numbers are of earned points only: no welcome balance
  p.score.total = 50000;
  buy(p.wallet, p.score.total, 'car-compact');
  p.ads.claimed.push('job-1');
  p.ads.unlock['car-keyrunner'] = 3;
  saveProgress(st, p);
  const d = collect(st);
  const back = decodeSnapshot(encodeSnapshot(d, { id: 'abcdefgh01', from: ['abcdefgh00'], savedAt: 5 }));
  assert.equal(back.state, 'ok');
  assert.deepEqual(back.data, d);
  assert.deepEqual(back.from, ['abcdefgh00']);
  assert.equal(balance(back.data.save.wallet, back.data.save.score.total), 50000 - p.wallet.spent);
  assert.deepEqual(back.data.save.ads.claimed, ['job-1']);
});

test('damaged, foreign and newer snapshots are told apart and never load', () => {
  const d = collect(memory());
  const good = encodeSnapshot(d, { id: 'abcdefgh01' });
  assert.equal(decodeSnapshot('').state, 'empty');
  for (const t of ['{', '[]', 'null', '7', good.slice(0, -20), good.replace('total', 'tomal'), 'x'.repeat(500000), good.replace('palmjacked', 'other')]) {
    assert.equal(decodeSnapshot(t).state, 'damaged', t.slice(0, 30));
  }
  assert.equal(decodeSnapshot(JSON.stringify({ ...JSON.parse(good), saveVersion: SAVE_VERSION + 1 })).state, 'newer');
  assert.equal(decodeSnapshot(JSON.stringify({ ...JSON.parse(good), format: 2 })).state, 'newer');
});

test('an edited snapshot is still rebuilt from safe fields', () => {
  const body = JSON.stringify({ save: { version: 4, score: { total: 1e99 }, wallet: { owned: ['car-night-heron', 'car-nope'] }, evil: 1 } });
  const s = decodeSnapshot(JSON.stringify({ app: 'palmjacked', format: 1, saveVersion: 4, id: 'abcdefgh01', from: ['__proto__', 4], sum: hashText(body), body }));
  assert.equal(s.state, 'ok');
  assert.deepEqual(s.data.save.wallet.owned, []);
  assert.equal(s.data.save.evil, undefined);
  assert.deepEqual(s.from, []);
});

test('the testing profile, purchases and other keys never reach a snapshot', () => {
  const st = memory({ 'ent.v1': 'PURCHASE', 'rustwater.devTools': '1', 'rustwater.photos.v1': 'PHOTO', [TEST_PREFIX + SAVE_KEY]: '{"version":4,"score":{"total":999999}}' });
  const text = encodeSnapshot(collect(st), { id: 'abcdefgh01' });
  assert.ok(!/PURCHASE|PHOTO|999999|devTools/.test(text));
  assert.equal(collect(profileStorage(st)), null);
  st.setItem(TEST_FLAG, '1');
  assert.equal(collect(st), null);
  assert.equal(createCloudSave({ testMode: true }, { provider: {}, storage: st }).available, false);
});

test('a save from a newer build is not sent', () => {
  assert.equal(collect(memory({ [SAVE_KEY]: JSON.stringify({ version: SAVE_VERSION + 1 }) })), null);
  assert.equal(collect(memory({ [EXPLORE_KEY]: JSON.stringify({ version: 99 }) })), null);
});

test('off by default: nothing is sent until the player turns it on', async () => {
  const c = cloud(), a = phone(c, 'A');
  await a.start();
  a.earn(9000);
  a.game.time = 500;
  a.game.events.emit('pause', true);
  await new Promise((r) => setTimeout(r));
  assert.equal(c.commits, 0);
  assert.equal(a.cloud.on, false);
});

test('reinstall: a new phone gets everything back', async () => {
  const c = cloud(), a = phone(c, 'A');
  await a.start();
  a.earn(40000);
  assert.equal(buy(a.game.progress.wallet, 40000, 'car-compact'), 'ok');
  saveProgress(a.storage, a.game.progress);
  await a.on();
  assert.equal(a.cloud.status, 'synced');
  const b = phone(c, 'B');
  await b.on();
  assert.equal(b.reloads, 1);
  assert.equal(b.applied, 'restored');
  assert.deepEqual(loadProgress(b.storage).wallet, loadProgress(a.storage).wallet);
  assert.equal(b.cloud.status, 'synced');
  assert.equal(c.commits, 1, 'loading writes nothing back');
});

test('taking turns: each phone picks up the other, with no question and no loop', async () => {
  const c = cloud(), a = phone(c, 'A'), b = phone(c, 'B');
  a.earn(1000);
  await a.on();
  await b.on();
  for (let i = 0; i < 4; i++) {
    for (const [x, y] of [[b, a], [a, b]]) {
      x.earn(700);
      await x.pause();
      assert.equal(x.cloud.status, 'synced');
      await y.start();
      assert.equal(y.total(), x.total());
      assert.equal(y.cloud.choices, null);
    }
  }
  assert.equal(a.total(), 1000 + 8 * 700);
});

test('an old phone never overwrites newer progress', async () => {
  const c = cloud(), a = phone(c, 'A'), b = phone(c, 'B');
  a.earn(1000);
  await a.on();
  await b.on();
  a.earn(50000);
  await a.pause();
  // b was in a drawer, then started
  await b.start();
  assert.equal(b.total(), 51000);
});

test('both played apart: the player chooses, nothing is added up, the other save is kept', async () => {
  const c = cloud(), a = phone(c, 'A'), b = phone(c, 'B');
  a.earn(1000);
  await a.on();
  await b.on();
  c.online = false;
  b.earn(300);
  await b.pause();
  assert.equal(b.cloud.status, 'offline');
  c.online = true;
  a.earn(5000);
  await a.pause();
  await b.start();
  assert.equal(b.cloud.status, 'ask');
  assert.deepEqual(b.cloud.choices.map((x) => [x.id, x.sum.score]), [['local', 1300], [0, 6000]]);
  const sent = c.commits;
  b.earn(1);
  b.game.time += 1000;
  b.game.events.emit('pause', true);
  await new Promise((r) => setTimeout(r));
  assert.equal(c.commits, sent, 'nothing is sent while the choice is open');
  await b.cloud.choose(0);
  b.settle();
  assert.equal(b.total(), 6000);
  assert.equal(b.cloud.backup.score, 1301);
  // and back again: the backup is a full save, sent as the newest
  b.cloud.useBackup();
  b.settle();
  assert.equal(b.total(), 1301);
  assert.equal(b.cloud.backup.score, 6000);
  await b.cloud.start();
  assert.equal(b.cloud.status, 'synced');
  await a.start();
  assert.equal(a.total(), 1301);
});

test('keeping this phone wins over the cloud and the other phone follows', async () => {
  const c = cloud(), a = phone(c, 'A'), b = phone(c, 'B');
  a.earn(1000);
  await a.on();
  b.earn(2000);
  await b.cloud.turnOn();
  assert.equal(b.cloud.status, 'ask');
  await b.cloud.choose('local');
  assert.equal(b.cloud.status, 'synced');
  await a.start();
  assert.equal(a.total(), 2000);
});

test('a Play Games conflict with a clear descendant heals by itself; a real one asks', async () => {
  const c = cloud(), a = phone(c, 'A');
  a.earn(1000);
  await a.on();
  const old = { ...c.versions[0] };
  a.earn(1000);
  await a.pause();
  c.versions.push({ ...old, tag: 'dup' });
  await a.start();
  assert.equal(a.cloud.status, 'synced');
  assert.equal(c.versions.length, 1);
  const p = memory();
  saveProgress(p, { ...defaultProgress(), score: { ...defaultProgress().score, total: 7777 } });
  c.versions.push({ text: encodeSnapshot(collect(p), { id: 'foreign0001' }), tag: 'x', device: 'C' });
  await a.start();
  assert.equal(a.cloud.status, 'ask');
  await a.cloud.choose('local');
  assert.equal(c.versions.length, 1);
  assert.equal(a.cloud.status, 'synced');
});

test('app closed before the answer: the sent save is recognized, no false question', async () => {
  const c = cloud(), a = phone(c, 'A');
  a.earn(1000);
  await a.on();
  a.earn(1000);
  c.loseAnswer = true;
  a.cloud.syncNow();
  await new Promise((r) => setTimeout(r));
  assert.ok(readRecord(a.storage).inflight);
  c.loseAnswer = false;
  a.earn(50); // the last meters, saved after the send
  await a.start();
  assert.equal(a.cloud.status, 'synced');
  assert.equal(a.total(), 2050);
  assert.equal(decodeSnapshot(c.versions[0].text).data.save.score.total, 2050);
});

test('another phone writes in the middle of a send: read again, never blind', async () => {
  const c = cloud(), a = phone(c, 'A'), b = phone(c, 'B');
  a.earn(1000);
  await a.on();
  await b.on();
  b.earn(10);
  a.earn(900);
  b.before = () => a.pause();
  await b.pause();
  assert.equal(b.cloud.status, 'ask');
  assert.equal(decodeSnapshot(c.versions[0].text).data.save.score.total, 1900);
});

test('a newer cloud save found during play waits for the player', async () => {
  const c = cloud(), a = phone(c, 'A'), b = phone(c, 'B');
  a.earn(1000);
  await a.on();
  await b.on();
  a.earn(1000);
  await a.pause();
  b.title = false;
  await b.cloud.syncNow();
  assert.equal(b.cloud.status, 'ready');
  assert.equal(b.reloads, 1);
  await b.cloud.choose(0);
  b.settle();
  assert.equal(b.total(), 2000);
});

test('a restore waits while a rewarded video is open', async () => {
  const c = cloud(), a = phone(c, 'A'), b = phone(c, 'B');
  a.earn(1000);
  await a.on();
  b.title = false;
  await b.cloud.turnOn();
  assert.equal(b.cloud.status, 'ready');
  b.game.adLedger = { pending: {} };
  await b.cloud.choose(0);
  assert.equal(b.reloads, 0);
  assert.ok(b.cloud.choices, 'still offered');
  b.game.adLedger.pending = null;
  await b.cloud.choose(0);
  assert.equal(b.reloads, 1);
});

test('erasing progress or a full reset never erases or replaces the cloud save', async () => {
  const c = cloud(), a = phone(c, 'A');
  a.earn(8000);
  await a.on();
  Object.assign(a.game.progress, defaultProgress());
  saveProgress(a.storage, a.game.progress);
  a.game.events.emit('progressReset');
  assert.equal(a.cloud.on, false);
  await a.start();
  assert.equal(decodeSnapshot(c.versions[0].text).data.save.score.total, 8000);
  await a.cloud.turnOn();
  assert.equal(a.total(), 0);
  await a.cloud.choose(0); // turned on again during play: the player loads it
  a.settle();
  assert.equal(a.total(), 8000);
  wipeGameData(a.storage);
  assert.equal(readRecord(a.storage).on, false);
  assert.equal(a.storage.getItem(BACKUP_KEY), null);
});

test('deleting the cloud save: both phones keep their progress and stop syncing', async () => {
  const c = cloud(), a = phone(c, 'A'), b = phone(c, 'B');
  a.earn(1000);
  await a.on();
  await b.on();
  await a.cloud.erase();
  assert.equal(a.cloud.on, false);
  await b.start();
  assert.equal(b.cloud.status, 'deleted');
  assert.equal(b.cloud.on, false);
  assert.equal(b.total(), 1000);
  assert.equal(c.versions.length, 0, 'not uploaded again');
});

test('another Google account: sync stops until the player turns it on for that account', async () => {
  const c = cloud(), a = phone(c, 'A');
  a.earn(1000);
  await a.on();
  a.player = 'ben';
  a.earn(1000);
  await a.start();
  assert.equal(a.cloud.status, 'other');
  assert.equal(a.cloud.on, false);
  assert.equal(c.commits, 1);
  assert.ok(!a.storage.getItem(CLOUD_KEY).includes('ben'));
});

test('sign-in refused: stays off, play goes on', async () => {
  const c = cloud(), a = phone(c, 'A');
  a.signedIn = false;
  await a.cloud.turnOn();
  assert.equal(a.cloud.on, false);
  assert.equal(readRecord(a.storage).on, false);
  assert.match(statusLine(a.cloud), /safe on this phone/);
});

test('newer and damaged cloud saves are never replaced on their own', async () => {
  const c = cloud(), a = phone(c, 'A');
  a.earn(1000);
  c.put('garbage', 'B');
  await a.on();
  assert.equal(a.cloud.status, 'damaged');
  assert.equal(c.versions[0].text, 'garbage');
  await a.cloud.replaceDamaged();
  assert.equal(a.cloud.status, 'synced');
  c.put(JSON.stringify({ app: 'palmjacked', format: 9 }), 'B');
  a.earn(1);
  await a.pause();
  assert.equal(a.cloud.status, 'newer');
  assert.equal(JSON.parse(c.versions[0].text).format, 9);
});

test('restore is all or nothing when storage is full, and does not loop', async () => {
  const c = cloud(), a = phone(c, 'A'), b = phone(c, 'B');
  a.earn(60000);
  await a.on();
  b.earn(700);
  await b.cloud.turnOn();
  await b.cloud.choose(0);
  let n = 0;
  b.storage.full = (k) => k === EXPLORE_KEY && n++ === 0;
  b.settle();
  assert.equal(b.applied, 'failed');
  assert.equal(b.total(), 700);
  assert.equal(b.storage.getItem(PENDING_KEY), null);
  assert.equal(b.cloud.on, false);
  assert.match(statusLine(b.cloud), /storage is full/);
});

test('closed halfway through a restore: the next start finishes it and the backup is still the old save', () => {
  const st = memory();
  saveProgress(st, { ...defaultProgress(), score: { ...defaultProgress().score, total: 900 } });
  const other = memory();
  saveProgress(other, { ...defaultProgress(), score: { ...defaultProgress().score, total: 5000 } });
  stageRestore(st, collect(other), { token: 'one', chain: ['abcdefgh01'] });
  const staged = st.getItem(PENDING_KEY);
  assert.equal(applyPending(st), 'restored');
  st.setItem(PENDING_KEY, staged); // as if it stopped before the last line
  assert.equal(applyPending(st), 'restored');
  assert.equal(readBackup(st).save.score.total, 900);
  assert.equal(applyPending(st), 'none');
});

test('picture quality stays with the phone, the other settings travel', () => {
  const st = memory(), other = memory();
  const mine = defaultProgress(), theirs = defaultProgress();
  mine.settings.quality = 0.75; mine.settings.qualityBenchmarked = true;
  theirs.settings.quality = 1.25; theirs.settings.leftHanded = true;
  saveProgress(st, mine);
  saveProgress(other, theirs);
  stageRestore(st, collect(other), { token: 'one', chain: [] });
  applyPending(st);
  const s = loadProgress(st).settings;
  assert.equal(s.quality, 0.75);
  assert.equal(s.qualityBenchmarked, true);
  assert.equal(s.leftHanded, true);
});

test('a refund paid in one snapshot is never paid again after a restore', () => {
  const p = defaultProgress();
  p.wallet.grant = 0; // these numbers are of earned points only: no welcome balance
  p.score.total = 20000;
  p.wallet.owned.push('car-baywood-grand');
  p.wallet.spent = 8800;
  applyRefunds(p.wallet);
  const st = memory(), to = memory();
  saveProgress(st, p);
  stageRestore(to, collect(st), { token: 'one', chain: [] });
  applyPending(to);
  const q = loadProgress(to);
  assert.deepEqual(applyRefunds(q.wallet), []);
  assert.equal(balance(q.wallet, q.score.total), 20000);
});

test('decide: settings or standing somewhere else is not new progress', () => {
  const st = memory();
  const p = defaultProgress();
  p.score.total = 5000;
  saveProgress(st, p);
  const rec = { ...defaultRecord(), chain: ['abcdefgh01'], hash: collect(st).hash };
  p.settings.leftHanded = true;
  saveProgress(st, p);
  const head = { state: 'ok', id: 'abcdefgh01', from: [], data: collect(st) };
  assert.equal(decide(rec, collect(st), [head]).act, 'none');
});

test('nativeCloud: only in an app that has a Play Games id, and errors become codes', async () => {
  const win = (configured, commit) => ({ Capacitor: { isNativePlatform: () => true, nativePromise: async (p, m) => {
    assert.equal(p, 'PlayGamesSaves');
    if (m === 'state') return { configured, enabled: false };
    return commit();
  } } });
  assert.equal(await nativeCloud({}), null);
  assert.equal(await nativeCloud(win(false)), null);
  assert.equal(await nativeCloud({ Capacitor: { nativePromise: async () => { throw { code: 'UNIMPLEMENTED' }; } } }), null);
  const c = await nativeCloud(win(true, () => { throw { code: 'CHANGED' }; }));
  assert.deepEqual(await c.commit('x', [], {}), { ok: false, why: 'changed' });
});

test('the words for a save', () => {
  assert.equal(saveLine({ points: 1200, score: 34000, cars: 1, medals: 2, miles: 5 }), '1,200 points to spend, 34,000 lifetime, 1 car bought, 2 medals, 5 miles driven');
});

test('a build with a Play Games id must say so where players and Google read it', () => {
  const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  const id = /^PROJECT_ID=(.*)$/m.exec(read('android/native/playgames.properties'))[1].trim();
  if (!id) return; // cloud saves are not in the build: today's texts are right
  assert.match(id, /^\d{6,}$/);
  for (const f of ['public/privacy.html', 'src/ui/title.js']) assert.match(read(f), /Google Play Games/, f + ': see docs/CLOUD_SAVES.md, Turning it on');
  assert.doesNotMatch(read('docs/STORE.md'), /collect or share any of the required user data types\? \| \*\*No\*\*/, 'Data safety: see docs/CLOUD_SAVES.md');
});
