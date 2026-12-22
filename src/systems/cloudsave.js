// Cloud saves at run time (docs/CLOUD_SAVES.md): talks to a provider and
// follows the rules of core/cloudsave.js. Off until the player turns it on.
//
// Provider (the Android app's PlayGamesSaves plugin, or a fake in tests); every
// call resolves, none throws:
//   connect(ask)     { ok, player } or { ok: false, why }; ask: may show Google's sign-in
//   load()           { ok, versions: [{ text, tag, device }] }: none, one, or both sides of a conflict
//   commit(text, tags, info)   writes only while the cloud holds exactly `tags`,
//                    else { ok: false, why: 'changed' }
//   erase()          deletes the cloud save
//   forget()         stops signing in at the next start
// why: 'signedout', 'offline', 'changed', 'failed'.
//
// Work happens behind the title, on pause and when the app goes to the
// background: never a step or a frame of driving. The game never waits for it.
import { nativeBridge } from '../ui/fileout.js';
import {
  readRecord, writeRecord, defaultRecord, collect, encodeSnapshot, decodeSnapshot, decide, adoptInflight,
  chainOver, stageRestore, readBackup, summarize, hashText,
} from '../core/cloudsave.js';

const PLUGIN = 'PlayGamesSaves';
const PAUSE_EVERY = 60; // seconds of play between two sends from the pause menu
const TRIES = 3; // another phone wrote in between: read again, decide again

/** The Android app's provider, or null (a browser, an older app, no Play Games id built in). */
export async function nativeCloud(win) {
  const cap = nativeBridge(win);
  if (!cap) return null;
  const call = async (method, args) => {
    try {
      return { ok: true, ...(await cap.nativePromise(PLUGIN, method, args || {})) };
    } catch (e) {
      const why = e && typeof e.code === 'string' ? e.code.toLowerCase() : '';
      return { ok: false, why: ['signedout', 'offline', 'changed'].includes(why) ? why : 'failed' };
    }
  };
  const st = await call('state');
  if (!st.ok || st.configured !== true) return null;
  return {
    enabled: st.enabled === true,
    connect: (ask) => call('connect', { ask: !!ask }),
    load: () => call('load'),
    commit: (text, tags, info) => call('commit', { text, tags, ...info }),
    erase: () => call('erase'),
    forget: () => call('forget'),
  };
}

function randomId() {
  const b = new Uint8Array(10);
  crypto.getRandomValues(b);
  return Array.from(b, (v) => v.toString(16).padStart(2, '0')).join('');
}

/**
 * opts: provider, storage (the raw one, never the testing profile's view),
 *   reload(), atTitle() (a restore may reload at once), now() (ms, shown to the
 *   player only), newId(), save() (writes the live progress to storage).
 */
export function createCloudSave(game, opts) {
  const { provider, storage } = opts;
  const now = opts.now || (() => Date.now()), newId = opts.newId || randomId;
  const atTitle = opts.atTitle || (() => false);
  const blocked = !provider || !storage || !!storage.testProfile || !!game.testMode;
  let rec = blocked ? defaultRecord() : readRecord(storage);
  let status = 'idle'; // idle, busy, synced, offline, signedout, failed, ask, ready, newer, damaged, deleted, other, off
  let heads = [], tags = []; // the last versions read, for a choice
  let choice = null; // decide's 'ask' or 'pull' answer waiting for the player
  let running = null, again = false;
  let lastSend = -Infinity;
  let left = false; // the page is about to reload: nothing more is sent

  const set = (s) => { status = s; if (game.events) game.events.emit('cloud', s); };
  const keep = () => writeRecord(storage, rec);
  const toast = (t) => { if (game.hud && game.hud.toast) game.hud.toast(t, 5); };
  const off = (note) => { rec = { ...defaultRecord(), note }; keep(); choice = null; };

  function restore(data, chain, extra) {
    // A video is open: its reward still goes to the running game. The choice stays for afterwards.
    if (game.adLedger && game.adLedger.pending) { toast('Close the video first'); return false; }
    if (opts.save) opts.save(); // the backup must hold the last meters too
    if (!stageRestore(storage, data, { token: newId(), chain, ...extra })) { set('failed'); return false; }
    left = true;
    opts.reload();
    return true;
  }
  const pull = (head) => restore(head.data, [head.id, ...head.from, ...chainOver(rec, heads)], { savedAt: head.savedAt });

  async function push(local, over) {
    const id = newId(), from = over || rec.chain, at = now();
    const text = encodeSnapshot(local, { id, from, savedAt: at });
    rec.inflight = { id, from, hash: local.hash };
    if (!keep()) return { ok: false, why: 'failed' }; // without the record a lost answer would look like another phone
    const s = summarize(local);
    const r = await provider.commit(text, tags, { score: s.score, title: s.score.toLocaleString('en-US') + ' lifetime points' });
    if (!r.ok) return r;
    rec.chain = [id, ...from];
    rec.hash = local.hash;
    rec.inflight = null;
    rec.savedAt = at;
    rec.note = '';
    keep();
    return r;
  }

  // Reads the cloud. False when it could not (status says why).
  async function read() {
    const r = await provider.load();
    if (!r.ok) { set(r.why); return false; }
    const v = Array.isArray(r.versions) ? r.versions : [];
    tags = v.map((x) => x.tag);
    heads = v.map((x) => ({ ...decodeSnapshot(x.text), device: typeof x.device === 'string' ? x.device.slice(0, 40) : '' }));
    adoptInflight(rec, heads);
    return true;
  }

  async function sync(ask) {
    set('busy');
    const c = await provider.connect(ask);
    if (!c.ok) return set(c.why);
    const who = c.player ? hashText(String(c.player)) : '';
    if (rec.player && who !== rec.player) {
      // Another Google account: its saves are someone else's until the player says so.
      off('other');
      await provider.forget();
      return set('other');
    }
    rec.player = who;
    for (let i = 0; i < TRIES; i++) {
      if (!(await read())) return undefined;
      if (opts.save && !atTitle()) opts.save();
      const local = collect(storage);
      if (!local) return set('off');
      const d = decide(rec, local, heads);
      choice = null;
      if (d.act === 'same') {
        rec.chain = [d.head.id, ...d.head.from];
        rec.hash = local.hash;
        rec.savedAt = d.head.savedAt;
      }
      keep();
      if (d.act === 'none' || d.act === 'same') return set('synced');
      if (d.act === 'pull') {
        if (atTitle()) { pull(d.head); return undefined; } // when it fails, status says why
        // Never reload a game being played: the player loads it from the menu.
        choice = { act: 'pull', choices: [d.head], local: true };
        toast('A newer cloud save is ready: Pause, Settings, Cloud save');
        return set('ready');
      }
      if (d.act === 'push') {
        const r = await push(local);
        if (r.ok) return set('synced');
        if (r.why !== 'changed') return set(r.why);
        continue; // another phone saved in between
      }
      if (d.act === 'deleted') { off('deleted'); await provider.forget(); return set('deleted'); }
      if (d.act === 'ask') { choice = d; toast('Two saves to choose from: Pause, Settings, Cloud save'); }
      return set(d.act);
    }
    return set('failed');
  }

  // One job at a time; asks made meanwhile become one more run.
  function run(job) {
    if (blocked || left) return Promise.resolve();
    if (running) { again = true; return running; }
    running = (async () => {
      try {
        await job();
        while (again && !left && rec.on && !choice) { again = false; await sync(false); }
      } catch {
        set('failed');
      }
      again = false;
      running = null;
    })();
    return running;
  }

  const api = {
    get available() { return !blocked; },
    get on() { return rec.on; },
    get status() { return status; },
    get note() { return rec.note; },
    get savedAt() { return rec.savedAt; },
    /** What the player picks from: [{ id: 'local' or an index, device, savedAt, sum }], or null. */
    get choices() {
      if (!choice) return null;
      const out = [];
      if (choice.local) { const l = collect(storage); if (l) out.push({ id: 'local', device: '', savedAt: 0, sum: summarize(l) }); }
      choice.choices.forEach((h, i) => out.push({ id: i, device: h.device, savedAt: h.savedAt, sum: summarize(h.data) }));
      return out;
    },
    get backup() { const b = blocked ? null : readBackup(storage); return b ? summarize(b) : null; },
    /** Behind the title: pick up where the last start left. */
    start() {
      if (blocked) return Promise.resolve();
      if (!rec.on) return provider.enabled ? provider.forget() : Promise.resolve(); // after a full reset
      return run(() => sync(false));
    },
    /** The player's tap: may show Google's sign-in. */
    turnOn() {
      return run(async () => {
        rec.on = true;
        rec.note = '';
        await sync(true);
        // Not signed in: nothing was turned on, so nothing is tried at the next start.
        if (rec.on && status === 'signedout') { rec.on = false; await provider.forget(); }
        if (!left) keep();
      });
    },
    syncNow: () => (choice ? Promise.resolve() : run(() => sync(true))),
    /** The cloud save stays; this phone stops using it. */
    turnOff() {
      return run(async () => { off(''); await provider.forget(); set('idle'); });
    },
    erase() {
      return run(async () => {
        set('busy');
        const r = await provider.erase();
        if (!r.ok) return set(r.why);
        off('erased');
        await provider.forget();
        return set('idle');
      });
    },
    /** 'local' keeps this phone's save, an index loads that cloud save. The other one stays: the cloud's until this is sent, this phone's as the backup. */
    choose(id) {
      if (!choice) return Promise.resolve();
      if (id !== 'local') {
        const h = choice.choices[id];
        if (h) pull(h);
        return Promise.resolve();
      }
      return run(async () => {
        set('busy');
        if (opts.save && !atTitle()) opts.save();
        const local = collect(storage);
        if (!local) return set('off');
        choice = null;
        const r = await push(local, chainOver(rec, heads));
        if (r.ok) return set('synced');
        return r.why === 'changed' ? sync(false) : set(r.why);
      });
    },
    /** The cloud save cannot be read: the player puts this phone's save over it. */
    replaceDamaged() {
      if (status !== 'damaged') return Promise.resolve();
      return run(async () => {
        const local = collect(storage);
        if (!local) return set('off');
        const r = await push(local, rec.chain);
        return r.ok ? set('synced') : set(r.why);
      });
    },
    /** The save the last restore replaced comes back (and the present one becomes the backup). */
    useBackup() {
      const b = blocked ? null : readBackup(storage);
      return b ? restore(b, rec.chain, { dirty: true }) : false;
    },
    /** Erase all progress (the menu): the cloud save is left alone, so it must not follow. */
    onProgressErased() {
      if (blocked || !rec.on) return;
      off('reset');
      provider.forget();
      set('idle');
    },
  };
  if (!blocked && game.events) {
    const auto = (always) => {
      if (!rec.on || choice || left || running || atTitle()) return;
      if (!always && (game.time || 0) - lastSend < PAUSE_EVERY) return;
      const local = collect(storage);
      if (!local || local.hash === rec.hash) return;
      lastSend = game.time || 0;
      run(() => sync(false));
    };
    game.events.on('pause', (p) => { if (p) auto(false); });
    game.events.on('progressReset', () => api.onProgressErased());
    if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('pagehide', () => { if (opts.save && rec.on && !left && !atTitle()) opts.save(); auto(true); });
  }
  return api;
}
