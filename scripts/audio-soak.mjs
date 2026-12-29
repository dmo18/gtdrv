// Audio lab, browser part (headless Chromium, real Web Audio). Drives
// createAudio with a fake game, like scripts/audio-test.mjs, but for the
// long-running risks:
//   - repeated vehicle switching (no source or node leak, engine stops),
//   - collision sound proportional to impact strength,
//   - background and resume cycles (suspend when hidden, resume, sound back),
//   - extended seeded gameplay (voice cap, no clipping at the output, live
//     sources and JS heap stay flat, render cost),
//   - offline renders of radio stations (short WAV samples).
// Usage: node scripts/audio-soak.mjs [--out dir] [--seconds 60]
// Writes soak.json and soak.md (and samples/radio-*.wav) into dir
// (default dist/audio-lab). Exit code 1 when a check fails.
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { wav } from './audio-lab-wav.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const arg = (k, d) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? process.argv[i + 1] : d;
};
const out = path.resolve(arg('--out', path.join(repo, 'dist', 'audio-lab')));
const soakS = Number(arg('--seconds', process.env.SOAK_S || 60));
const radioOnly = process.argv.includes('--radio-only'); // quick station level check
const tmp = path.join(repo, 'dist', 'audio-soak');

async function loadChromium() {
  try {
    return (await import('playwright')).chromium;
  } catch {
    const require = createRequire(import.meta.url);
    return require('/opt/node-tools/node_modules/playwright').chromium;
  }
}

await mkdir(tmp, { recursive: true });
await mkdir(path.join(out, 'samples'), { recursive: true });
await build({
  stdin: {
    resolveDir: repo,
    sourcefile: 'soak-entry.js',
    contents: `
      // count every started source and every node made, before the system exists
      const tally = { started: 0, ended: 0, nodes: 0, live: new Set() };
      // (AudioBufferSourceNode has its own start: patch both)
      for (const P of [AudioScheduledSourceNode.prototype, AudioBufferSourceNode.prototype]) {
        if (!Object.prototype.hasOwnProperty.call(P, 'start')) continue;
        const start = P.start;
        P.start = function (...a) {
          // (offline renders, like the bank's, never report an end: skip them)
          if (!this.__counted && !(this.context instanceof OfflineAudioContext)) {
            this.__counted = true;
            tally.started++;
            tally.live.add(this);
            this.addEventListener('ended', () => { tally.ended++; tally.live.delete(this); }, { once: true });
          }
          return start.apply(this, a);
        };
      }
      for (const k of Object.getOwnPropertyNames(BaseAudioContext.prototype)) {
        if (!k.startsWith('create') || k === 'createPeriodicWave' || k === 'createBuffer') continue;
        const f = BaseAudioContext.prototype[k];
        BaseAudioContext.prototype[k] = function (...a) {
          if (!(this instanceof OfflineAudioContext)) tally.nodes++;
          return f.apply(this, a);
        };
      }
      let hiddenFlag = false;
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hiddenFlag });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hiddenFlag ? 'hidden' : 'visible') });
      const setHidden = (v) => { hiddenFlag = v; document.dispatchEvent(new Event('visibilitychange')); };
      import { createAudio } from './src/systems/audio.js';
      import { createEvents } from './src/core/events.js';
      import { createRng } from './src/core/rng.js';
      import { renderStation, STATION_TRIM } from './src/audio/radioplayer.js';
      window.h = { createAudio, createEvents, createRng, renderStation, STATION_TRIM, tally, setHidden };
    `,
  },
  bundle: true, platform: 'browser', format: 'esm', outfile: path.join(tmp, 'harness.js'),
});

const html = '<!doctype html><meta charset="utf-8"><title>soak</title><script type="module" src="/harness.js"></script>';
const js = await readFile(path.join(tmp, 'harness.js'));
const server = createServer((req, res) => {
  if (req.url === '/harness.js') res.writeHead(200, { 'content-type': 'text/javascript' }).end(js);
  else res.writeHead(200, { 'content-type': 'text/html' }).end(html);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;

const errors = [];
const chromium = await loadChromium();
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--js-flags=--expose-gc', '--enable-precise-memory-info'] });
let R;
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
  });
  await page.goto(url);
  await page.waitForFunction(() => window.h);
  R = await page.evaluate(async ({ soakS, radioOnly }) => {
    const res = [];
    const info = {};
    const check = (name, ok, detail = '') => res.push({ name, ok: !!ok, detail: String(detail) });
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const { createAudio, createEvents, createRng, renderStation, STATION_TRIM, tally, setHidden } = window.h;
    async function radioLevels() {
      const getBuf = (n) => audio.debug.buffers[n] || null;
      const out = [];
      for (const id of Object.keys(STATION_TRIM)) {
        let pow = 0;
        let n = 0;
        let p = 0;
        let pcm = null;
        let tempo = 0;
        let full = 0;
        for (const seed of [1, 2]) {
          const r = await renderStation(OfflineAudioContext, getBuf, id, seed, 40, 0, 22050);
          if (!r) continue;
          tempo = r.tempo;
          const L = r.buffer.getChannelData(0);
          const Rr = r.buffer.numberOfChannels > 1 ? r.buffer.getChannelData(1) : L;
          if (!pcm) pcm = new Array(Math.min(L.length, 12 * 22050));
          for (let i = 0; i < L.length; i++) {
            const v = 0.5 * (L[i] + Rr[i]);
            if (seed === 1 && i < pcm.length) {
              // a sample at or over full scale would be clamped in the WAV: count it
              if (Math.abs(v) >= 32767 / 32768) full++;
              pcm[i] = Math.round(Math.max(-1, Math.min(1, v)) * 32767);
            }
            p = Math.max(p, Math.abs(L[i]), Math.abs(Rr[i]));
            pow += v * v;
            n++;
          }
        }
        if (n) out.push({ id, tempo, peak: +p.toFixed(3), rmsDb: +(10 * Math.log10(pow / n + 1e-12)).toFixed(1), trim: STATION_TRIM[id], full, pcm });
      }
      return out;
    }
    // looping sources only: music notes come and go with the bar
    const live = () => {
      let n = 0;
      for (const s of tally.live) if (s.loop) n++;
      return n;
    };
    const rng = createRng(0x50a6);
    const events = createEvents();
    const held = new Set();
    const mk = (kind, id, maxSpeed, extra = {}) => ({
      kind, spec: { id, maxSpeed }, x: 0, y: 0, z: 0, speed: 0, throttle: 0, slip: 0, rotorSpeed: 0, heading: 0, ...extra,
    });
    const crafts = [
      mk('car', 'sedan', 45), mk('car', 'sports', 60), mk('car', 'muscle', 55), mk('car', 'truck', 35),
      mk('boat', 'runabout', 20), mk('heli', 'chopper', 60), mk('plane', 'propplane', 80), mk('plane', 'jet', 200),
    ];
    const npc = mk('car', 'sedan', 30, { x: 25, z: 6, speed: 12 });
    const game = {
      events, time: 0, paused: false, seed: 1,
      camera: { matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] } },
      city: { shoreDist: (x) => 120 - x },
      input: { held: (n) => held.has(n) },
      player: { mode: 'car', vehicle: crafts[0], x: 0, y: 0, z: 0, heading: 0 },
      vehicles: [crafts[0], npc],
    };
    const audio = createAudio(game);
    audio.unlock();
    const ctx = audio.output.context;
    const t0 = performance.now();
    while (!audio.debug.ready && performance.now() - t0 < 15000) await sleep(20);
    check('bank ready', audio.debug.ready);
    // let the background generation of the other engines finish
    await sleep(2500);

    const an = ctx.createAnalyser();
    an.fftSize = 2048;
    audio.output.connect(an);
    const ean = ctx.createAnalyser();
    ean.fftSize = 2048;
    audio.debug.buses.engine.connect(ean);
    const fxan = ctx.createAnalyser();
    fxan.fftSize = 2048;
    audio.debug.buses.effects.connect(fxan);
    const buf = new Float32Array(2048);
    let peak = 0;
    let clips = 0;
    let maxVoices = 0;
    let renderMs = 0;
    let renderN = 0;
    let renderOver4 = 0;
    const rmsOf = (a) => {
      a.getFloatTimeDomainData(buf);
      let s = 0;
      let p = 0;
      for (let i = 0; i < buf.length; i++) {
        s += buf[i] * buf[i];
        const v = Math.abs(buf[i]);
        if (v > p) p = v;
      }
      return [Math.sqrt(s / buf.length), p];
    };
    function sample() {
      an.getFloatTimeDomainData(buf);
      for (let i = 0; i < buf.length; i++) {
        const a = Math.abs(buf[i]);
        if (a > peak) peak = a;
        if (a >= 0.999) clips++;
      }
      if (audio.activeVoices > maxVoices) maxVoices = audio.activeVoices;
    }
    function frame() {
      game.time += 1 / 60;
      const a = performance.now();
      audio.render(1, 1 / 60);
      const d = performance.now() - a;
      renderMs += d;
      renderN++;
      if (d > 4) renderOver4++;
    }
    async function run(frames, fn) {
      for (let i = 0; i < frames; i++) {
        if (fn) fn(i / frames, i);
        frame();
        if (i % 2 === 0) sample();
        await sleep(8);
      }
    }
    function ride(c) {
      game.player.mode = c.kind === 'car' ? 'car' : c.kind;
      game.player.vehicle = c;
      game.vehicles[0] = c;
      game.player.y = c.kind === 'plane' || c.kind === 'heli' ? 40 : 0;
    }
    async function onFoot(ms) {
      // the craft left behind stands still (a moving one would be heard as traffic)
      if (game.player.vehicle) {
        game.player.vehicle.speed = 0;
        game.player.vehicle.throttle = 0;
        game.player.vehicle.rotorSpeed = 0;
      }
      game.player.mode = 'foot';
      game.player.vehicle = null;
      game.player.y = 0;
      const end = performance.now() + ms;
      while (performance.now() < end) {
        frame();
        await sleep(16);
      }
    }

    if (radioOnly) return { res, info, radio: await radioLevels() };
    // ---- 1. vehicle switching (the other car parked far away, so the
    // engine bus carries the player's craft only) ----
    npc.x = 5000;
    const liveAfter = [];
    const nodesAfter = [];
    let engineOnFoot = 0;
    let silentCrafts = new Set();
    for (let round = 0; round < 5; round++) {
      for (const c of crafts) {
        ride(c);
        let eMax = 0;
        await run(24, (t) => {
          c.speed = t * c.spec.maxSpeed * 0.6;
          c.throttle = 0.8;
          c.rotorSpeed = 1;
          eMax = Math.max(eMax, rmsOf(ean)[0]);
        });
        if (eMax < 0.002 && round > 0) silentCrafts.add(c.spec.id);
      }
      await onFoot(2200);
      engineOnFoot = Math.max(engineOnFoot, rmsOf(ean)[0]);
      liveAfter.push(live());
      nodesAfter.push(tally.nodes);
    }
    // which buffers the live sources play, on foot (names from the bank)
    const nameOf = new Map(Object.entries(audio.debug.buffers).map(([k, v]) => [v, k]));
    const byName = {};
    for (const n of tally.live) {
      const k = (n.buffer && nameOf.get(n.buffer)) || (n.buffer ? `other ${n.buffer.duration.toFixed(2)}s ${n.loop ? 'loop' : 'shot'}` : n.constructor.name);
      byName[k] = (byName[k] || 0) + 1;
    }
    info.switching = { liveAfter, nodesAfter, liveOnFoot: Object.entries(byName).sort((a, b) => b[1] - a[1]).slice(0, 12) };
    check('every craft has an engine sound after switching (40 switches)', silentCrafts.size === 0, [...silentCrafts].join(' ') || `${crafts.length} crafts x 5 rounds`);
    check('engine silent on foot after switching', engineOnFoot < 0.001, engineOnFoot.toExponential(1));
    check('no source leak from switching (live loops flat across rounds 2..5)', liveAfter[4] <= liveAfter[1] + 2, liveAfter.join(' '));
    const perRound = nodesAfter.slice(1).map((n, i) => n - nodesAfter[i]);
    check('nodes made per switching round stay flat', perRound[3] <= perRound[0] * 1.25 + 10, perRound.join(' '));

    npc.x = 25;
    // ---- 2. impact strength ----
    ride(crafts[0]);
    crafts[0].speed = 10;
    crafts[0].throttle = 0.3;
    await run(30);
    const hits = [];
    // Three hits of each strength, their mean: one hit's peak moves by a
    // few dB with the random thud variant, its pitch and where the
    // analyser's window falls on it.
    for (const s of [3, 10, 30]) {
      let sum = 0;
      for (let k = 0; k < 3; k++) {
        await run(50);
        events.emit('vehicleImpact', crafts[0], s);
        let p = 0;
        await run(20, () => { p = Math.max(p, rmsOf(fxan)[1]); });
        sum += p;
      }
      hits.push(sum / 3);
    }
    info.impacts = hits;
    check('collision loudness grows with impact strength', hits[0] < hits[1] && hits[1] < hits[2], hits.map((v) => v.toFixed(3)).join(' < '));

    // ---- 3. background and resume ----
    let suspendOk = 0;
    let resumeOk = 0;
    let soundBack = 0;
    let worstResumeMs = 0;
    const cycles = 10;
    for (let k = 0; k < cycles; k++) {
      crafts[0].throttle = 0.6;
      await run(20);
      setHidden(true);
      frame();
      await sleep(300);
      if (ctx.state === 'suspended') suspendOk++;
      // the game loop stops while hidden; a few stray frames must not wake it
      frame();
      await sleep(100);
      setHidden(false);
      const a = performance.now();
      let ok = false;
      for (let i = 0; i < 60 && !ok; i++) {
        frame();
        await sleep(16);
        ok = ctx.state === 'running';
      }
      worstResumeMs = Math.max(worstResumeMs, performance.now() - a);
      if (ok) resumeOk++;
      let e = 0;
      await run(20, () => { e = Math.max(e, rmsOf(ean)[0]); });
      if (e > 0.002) soundBack++;
    }
    check(`hidden page suspends audio (${cycles} cycles)`, suspendOk === cycles, `${suspendOk}/${cycles}`);
    check(`visible page resumes audio (${cycles} cycles)`, resumeOk === cycles, `${resumeOk}/${cycles}, worst ${worstResumeMs.toFixed(0)} ms`);
    check('engine sound back after each resume', soundBack === cycles, `${soundBack}/${cycles}`);

    // ---- 3b. silent loops park and wake (0.58.45, D: "sounds lock up and
    // chop": loops at zero gain kept the audio thread busy) ----
    const liveLoops = () => {
      const names = new Map(Object.entries(audio.debug.buffers).map(([k, v]) => [v, k]));
      const out = new Set();
      for (const n of tally.live) if (n.loop && n.buffer) out.add(names.get(n.buffer));
      return out;
    };
    ride(crafts[0]);
    crafts[0].speed = 15;
    crafts[0].throttle = 0.5;
    npc.siren = false;
    const loops0 = live();
    const tPark = ctx.currentTime;
    while (ctx.currentTime - tPark < 3.5) await run(10);
    const inCar = liveLoops();
    const loops1 = live();
    const boat = crafts.find((c) => c.kind === 'boat');
    ride(boat);
    boat.speed = 10;
    boat.throttle = 0.7;
    boat.wake = 0.8;
    await run(20);
    const woke = liveLoops().has('wash');
    let washRms = 0;
    await run(30, () => { washRms = Math.max(washRms, rmsOf(ean)[0]); });
    info.parking = { loopsBefore: loops0, loopsAfter: loops1, parkedInCar: ['wash', 'buffet', 'rain', 'sirenWail', 'sirenYelp', 'gravel'].filter((k) => !inCar.has(k)), health: audio.health && audio.health() };
    check('silent loops park in a car on a dry day (wash, buffet, rain, siren)', ['wash', 'buffet', 'rain', 'sirenWail'].every((k) => !inCar.has(k)), `${loops1} loops playing in the car (${loops0} 3.5 s before)`);
    check('a parked loop wakes when it is wanted (boat wash)', woke, woke ? 'wash playing' : 'wash still parked');
    ride(crafts[0]);
    await run(20);

    // ---- 4. extended seeded gameplay ----
    if (window.gc) window.gc();
    await sleep(200);
    const heap0 = performance.memory ? performance.memory.usedJSHeapSize : 0;
    peak = 0;
    clips = 0;
    maxVoices = 0;
    renderMs = 0;
    renderN = 0;
    renderOver4 = 0;
    const liveTrace = [];
    const nodeTrace = [];
    let craft = crafts[0];
    ride(craft);
    // the car radio on air at full music volume (its mix lift included,
    // levels.js RADIO_MIX), so the clipping check covers the loudest radio
    audio.setStation('steel');
    audio.setVolume({ musicOn: true, music: 1 });
    let radioLiveFrames = 0;
    let siren = false;
    const frames = Math.round(soakS * 60);
    const wall0 = performance.now();
    for (let i = 0; i < frames; i++) {
      // a new craft every ~12 s, a short walk in between now and then
      if (i % 720 === 719) {
        if (rng.next() < 0.3 && game.player.vehicle) {
          game.player.vehicle.speed = 0;
          game.player.mode = 'foot';
          game.player.vehicle = null;
        } else {
          craft = crafts[Math.floor(rng.next() * crafts.length)];
          ride(craft);
        }
      }
      const c = game.player.vehicle;
      if (c) {
        c.throttle = Math.max(0, Math.min(1, c.throttle + (rng.next() - 0.48) * 0.12));
        c.speed = Math.max(0, Math.min(c.spec.maxSpeed, c.speed + (c.throttle - 0.35) * 0.4));
        c.slip = rng.next() < 0.01 ? 0.7 : c.slip * 0.95;
        c.rotorSpeed = 1;
        c.gear = undefined;
      }
      const r = rng.next();
      if (r < 0.006 && c) events.emit('vehicleImpact', c, 2 + rng.next() * 25);
      else if (r < 0.009) events.emit('explosion', { x: 10 + rng.next() * 150, y: 0, z: rng.next() * 40 - 20, radius: 4 + rng.next() * 8, source: null, depth: 0 });
      else if (r < 0.012) events.emit(['reward', 'checkpoint', 'ui', 'fail'][Math.floor(rng.next() * 4)]);
      else if (r < 0.013 && c) events.emit('splash', c);
      if (rng.next() < 0.003) {
        siren = !siren;
        npc.siren = siren;
        events.emit('siren', siren);
      }
      if (rng.next() < 0.004) {
        if (held.has('horn')) held.delete('horn');
        else held.add('horn');
      }
      npc.x = 25 + 15 * Math.sin(i / 200);
      frame();
      if (audio.debug.radio && audio.debug.radio.live) radioLiveFrames++;
      if (i % 3 === 0) sample();
      if (i % 300 === 0) {
        liveTrace.push(live());
        nodeTrace.push(tally.nodes);
      }
      await sleep(i % 2 ? 8 : 9);
    }
    held.clear();
    const wallS = (performance.now() - wall0) / 1000;
    if (window.gc) window.gc();
    await sleep(300);
    const heap1 = performance.memory ? performance.memory.usedJSHeapSize : 0;
    const q = Math.max(1, Math.floor(liveTrace.length / 4));
    const mean = (a) => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);
    const liveEarly = mean(liveTrace.slice(q, 2 * q));
    const liveLate = mean(liveTrace.slice(-q));
    const caps = audio.debug.caps;
    info.soak = {
      seconds: soakS, wallS: +wallS.toFixed(1), peak: +peak.toFixed(3), clips, maxVoices, cap: caps.voices,
      renderAvgMs: +(renderMs / renderN).toFixed(3), renderOver4, renderN, liveTrace, heapMB: +((heap1 - heap0) / 1048576).toFixed(2),
      nodesPerSecond: +((nodeTrace[nodeTrace.length - 1] - nodeTrace[0]) / soakS).toFixed(1),
    };
    info.soak.radioLiveShare = +(radioLiveFrames / frames).toFixed(2);
    check(`soak ${soakS} s: the car radio was on air (with its mix lift) for part of it`, radioLiveFrames > frames * 0.2, `${(100 * radioLiveFrames / frames).toFixed(0)} % of frames`);
    check(`soak ${soakS} s: voices within the cap`, maxVoices <= caps.voices, `max ${maxVoices} of ${caps.voices}`);
    check(`soak ${soakS} s: no clipping at the output`, peak < 1 && clips === 0, `peak ${peak.toFixed(3)}, ${clips} samples at full scale`);
    check(`soak ${soakS} s: live loops do not grow`, liveLate <= liveEarly * 1.3 + 6, `${liveEarly.toFixed(0)} early, ${liveLate.toFixed(0)} late (${liveTrace.join(' ')})`);
    check(`soak ${soakS} s: JS heap growth < 8 MB`, !performance.memory || heap1 - heap0 < 8 * 1048576, `${info.soak.heapMB} MB`);
    check(`soak ${soakS} s: render cost (avg < 1 ms, < 2 % of frames over 4 ms)`, renderMs / renderN < 1 && renderOver4 < 0.02 * renderN,
      `avg ${(renderMs / renderN).toFixed(3)} ms, ${renderOver4} of ${renderN} over 4 ms (shared CI machine)`);

    // ---- 5. back on foot: everything drains ----
    await onFoot(500);
    let drained = false;
    for (let i = 0; i < 80 && !drained; i++) {
      frame();
      await sleep(100);
      drained = audio.activeVoices === 0;
    }
    check('voices drain to 0 after the soak', drained, `voices ${audio.activeVoices}`);

    // ---- 6. radio: long-term level of every station (offline renders with
    // the same samples, notes and trims as on air; 40 s each, two seeds)
    // and a 12 s sample of each ----
    const radio = await radioLevels();
    const rl = radio.map((r) => r.rmsDb);
    check('radio stations about equally loud (long-term RMS within 6 dB)', Math.max(...rl) - Math.min(...rl) <= 6, radio.map((r) => `${r.id} ${r.rmsDb}`).join(', '));
    // (0.58 Codex review: radio-talk.wav had 20 full-scale samples; every
    // station render must now stay under full scale with 1 dB to spare)
    check('radio stations never reach full scale (peak < 0.89, no full-scale sample in any sample WAV)',
      radio.length >= 3 && radio.every((r) => r.peak < 0.89 && r.full === 0), radio.map((r) => `${r.id} ${r.peak}/${r.full}`).join(', '));
    audio.dispose && audio.dispose();
    return { res, info, radio };
  }, { soakS, radioOnly });
} finally {
  await browser.close();
  server.close();
}

for (const r of R.radio) {
  const d = Float32Array.from(r.pcm, (v) => v / 32767);
  await writeFile(path.join(out, 'samples', `radio-${r.id}.wav`), wav(d, 22050));
  delete r.pcm;
}
if (errors.length) R.res.push({ name: 'no page errors', ok: false, detail: errors.slice(0, 5).join(' | ') });
else R.res.push({ name: 'no page errors', ok: true, detail: '' });

const failed = R.res.filter((c) => !c.ok);
await writeFile(path.join(out, 'soak.json'), JSON.stringify({ checks: R.res, info: R.info, radio: R.radio, failed: failed.length }, null, 1));
const s = R.info.soak || {};
const md = [
  '## Browser soak (headless Chromium, real Web Audio)', '',
  `Checks: ${R.res.length - failed.length} of ${R.res.length} pass.`, '',
  ...(failed.length ? ['Failures:', '', ...failed.map((c) => `- ${c.name}: ${c.detail}`), ''] : []),
  `- Switching: live sources after each round ${R.info.switching ? R.info.switching.liveAfter.join(', ') : '-'}.`,
  `- Impacts 3 / 10 / 30: effect bus peaks ${R.info.impacts ? R.info.impacts.map((v) => v.toFixed(3)).join(' / ') : '-'}.`,
  `- Soak ${s.seconds} s of game time (${s.wallS} s of real audio): peak ${s.peak}, ${s.clips} full-scale samples, voices max ${s.maxVoices} of ${s.cap}, render avg ${s.renderAvgMs} ms (${s.renderOver4} of ${s.renderN} over 4 ms), heap ${s.heapMB} MB, ${s.nodesPerSecond} nodes made per second.`,
  `- Radio samples: ${R.radio.map((r) => `${r.id} (${r.tempo} BPM, peak ${r.peak}, ${r.full} full-scale, ${r.rmsDb} dB)`).join(', ')}.`,
  '',
];
await writeFile(path.join(out, 'soak.md'), md.join('\n'));
for (const c of R.res) console.log(`${c.ok ? 'ok  ' : 'FAIL'} ${c.name}${c.detail ? ` (${c.detail})` : ''}`);
console.log(`\n${R.res.length - failed.length}/${R.res.length} checks pass`);
process.exit(failed.length ? 1 : 0);
