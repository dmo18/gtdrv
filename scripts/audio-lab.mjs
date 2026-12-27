// Audio lab, node part (no browser, deterministic). Builds the whole
// generated sound bank with the JS filter path, then:
//   1. checks every buffer for silence, clipping, DC and loop seams;
//   2. checks every sound name the audio system asks for exists;
//   3. renders an engine sweep per engine character the way the game
//      plays it (equal-power crossfade of the rpm loops, rate = rpm /
//      point, on and off load), and measures the pitch climbing with rpm;
//   4. writes short 16-bit mono WAV samples (engines, ambience day and
//      night, an event sheet) and a compact Markdown and JSON report.
// Usage: node scripts/audio-lab.mjs [--out dir]   (default dist/audio-lab)
// Exit code 1 when a check fails. Nothing here is played.
import { mkdir, writeFile, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildAll } from './audio-analyze.mjs';
import { ENGINES, pointsFor } from '../src/audio/engines.js';
import { measure, peakOf, rmsOf, db } from '../src/audio/analyze.js';
import { createWander } from '../src/audio/wander.js';
import { createRng } from '../src/core/rng.js';
import { wav } from './audio-lab-wav.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const oi = process.argv.indexOf('--out');
const out = path.resolve(oi > 0 ? process.argv[oi + 1] : path.join(repo, 'dist', 'audio-lab'));
const SR = 22050; // sample files: small, still clear on a phone speaker

const checks = [];
const check = (name, ok, detail = '') => checks.push({ name, ok: !!ok, detail: String(detail) });

// A looping reader with a moving playback rate (linear interpolation),
// like an AudioBufferSourceNode with loop = true.
function reader(buf) {
  const d = buf.getChannelData(0);
  const step = buf.sampleRate / SR;
  let pos = 0;
  return (rate) => {
    const i = Math.floor(pos);
    const f = pos - i;
    const a = d[i % d.length];
    const v = a + (d[(i + 1) % d.length] - a) * f;
    pos += rate * step;
    if (pos >= d.length) pos -= d.length;
    return v;
  };
}

// ---- engine sweep: idle 1 s, full throttle up to redline 3 s, lift and
// coast down 2 s (load 0: the overrun loops) ----
function engineSweep(bank, ch) {
  const pts = pointsFor(ch);
  const on = pts.map((_, j) => bank.buffers[`eng:${ch}:${j}:on`]);
  const off = pts.map((_, j) => bank.buffers[`eng:${ch}:${j}:off`]);
  if (on.some((b) => !b)) return null;
  const rOn = on.map(reader);
  const rOff = off.map((b) => (b ? reader(b) : null));
  const idle = pts[0];
  const n = Math.round(6 * SR);
  const o = new Float32Array(n);
  const rpmAt = new Float32Array(n);
  const w = createWander(createRng(0x5eed58));
  let wd = 0;
  for (let k = 0; k < n; k++) {
    const t = k / SR;
    let rpm;
    let load;
    if (t < 1) { rpm = idle; load = 0.2; } else if (t < 4) { rpm = idle + (0.95 - idle) * ((t - 1) / 3); load = 1; } else { rpm = 0.95 - (0.95 - idle) * Math.min(1, (t - 4) / 1.8); load = 0; }
    if (k % 735 === 0) wd = w.step(1 / 30); // the game updates at 30 Hz
    rpmAt[k] = rpm;
    let i = 0;
    while (i < pts.length - 2 && rpm > pts[i + 1]) i++;
    const x = Math.max(0, Math.min(1, (rpm - pts[i]) / (pts[i + 1] - pts[i])));
    const lOn = Math.sqrt(load);
    const lOff = rOff[0] ? Math.sqrt(1 - load) : 0;
    let v = 0;
    for (let j = 0; j < pts.length; j++) {
      const wt = j === i ? Math.cos((x * Math.PI) / 2) : j === i + 1 ? Math.sin((x * Math.PI) / 2) : 0;
      const rate = Math.max(0.2, Math.min(3.2, (Math.max(0.02, rpm) / pts[j]) * (1 + 0.005 * wd)));
      const a = rOn[j](rate);
      const b = rOff[j] ? rOff[j](rate) : 0;
      v += wt * (a * lOn + b * lOff);
    }
    const level = 0.75 * (0.5 + 0.5 * rpm) * (0.72 + 0.28 * load) * (1 + 0.045 * wd);
    o[k] = v * level;
  }
  return { data: o, rpmAt, idle };
}

function periodHz(d, fLo, fHi) {
  const lagMin = Math.max(2, Math.floor(SR / fHi));
  const lagMax = Math.min(d.length >> 1, Math.ceil(SR / fLo));
  let best = -2;
  let bestLag = 0;
  const n = d.length - lagMax;
  for (let L = lagMin; L <= lagMax; L++) {
    let s = 0;
    let e0 = 0;
    let e1 = 0;
    for (let i = 0; i < n; i++) {
      s += d[i] * d[i + L];
      e0 += d[i] * d[i];
      e1 += d[i + L] * d[i + L];
    }
    const r = s / Math.sqrt(e0 * e1 + 1e-12);
    if (r > best) {
      best = r;
      bestLag = L;
    }
  }
  return bestLag ? SR / bestLag : 0;
}

function engineReport(name, sw) {
  const e = ENGINES[name];
  // pitch in 0.25 s windows across the climb (1.1..3.9 s): the period by
  // normalized autocorrelation, searched within 0.6x..1.6x of the firing
  // frequency the rpm implies (rpm / 60 * cylinders / 2), so a buffer that
  // did not follow the rpm (a flat pitch) still fails the ratio check
  const f = [];
  for (let t = 1.1; t < 3.9; t += 0.25) {
    const a = Math.round(t * SR);
    const win = sw.data.subarray(a, a + 4096);
    const rpm = sw.rpmAt[a + 2048];
    // (a propeller: once per revolution, where its blade passes and its
    // firing pulses line up; alone, either can win and the reading jumps)
    const fire = ((rpm * e.red) / 60) * (e.blades ? 1 : e.cyl / 2);
    f.push({ t, rpm, hz: periodHz(win, fire * 0.6, fire * 1.6) });
  }
  if (process.env.LAB_DEBUG === name) console.log(f.map((p) => `${p.rpm.toFixed(2)}:${p.hz.toFixed(0)}`).join(" "));
  const lo = f[0];
  const hi = f[f.length - 1];
  const ratio = hi.hz / lo.hz;
  const want = hi.rpm / lo.rpm;
  let drops = 0;
  for (let i = 1; i < f.length; i++) if (f[i].hz < f[i - 1].hz * 0.93) drops++;
  const idleWin = sw.data.subarray(Math.round(0.2 * SR), Math.round(0.95 * SR));
  const topWin = sw.data.subarray(Math.round(3.5 * SR), Math.round(3.95 * SR));
  const coastWin = sw.data.subarray(Math.round(4.1 * SR), Math.round(4.5 * SR));
  return {
    name, cyl: e.cyl, idleRpm: e.idle, redRpm: e.red,
    pitchLowHz: Math.round(lo.hz), pitchHighHz: Math.round(hi.hz), pitchRatio: +ratio.toFixed(2), rpmRatio: +want.toFixed(2), drops,
    peakDb: +db(peakOf(sw.data)).toFixed(1),
    idleRmsDb: +db(rmsOf(idleWin)).toFixed(1), topRmsDb: +db(rmsOf(topWin)).toFixed(1), coastRmsDb: +db(rmsOf(coastWin)).toFixed(1),
  };
}

// ---- simple scene mixes from the loops (the gains are the bed levels
// used in systems/audio.js at a typical spot, rounded) ----
function mix(bank, layers, seconds) {
  const n = Math.round(seconds * SR);
  const o = new Float32Array(n);
  for (const L of layers) {
    const b = bank.buffers[L.name];
    if (!b) continue;
    const r = reader(b);
    const at = Math.round((L.at || 0) * SR);
    const len = L.loop === false ? Math.min(n - at, Math.floor((b.length / b.sampleRate) * SR / (L.rate || 1))) : n - at;
    for (let k = 0; k < len; k++) {
      // short fades so a sheet never clicks
      const fade = L.loop === false ? 1 : Math.min(1, k / (0.3 * SR), (len - k) / (0.3 * SR));
      o[at + k] += r(L.rate || 1) * L.g * fade;
    }
  }
  return o;
}

async function main() {
  await mkdir(path.join(out, 'samples'), { recursive: true });
  const t0 = performance.now();
  const bank = buildAll(48000);
  const buildMs = performance.now() - t0;
  const loops = new Set(bank.loops);
  const names = Object.keys(bank.buffers);

  // 1. every buffer
  const quietOk = new Set(['birds', 'crickets', 'lap', 'ir']);
  const silent = [];
  const clipped = [];
  const dcBad = [];
  const seams = [];
  const rows = [];
  for (const name of names.sort()) {
    const b = bank.buffers[name];
    for (let c = 0; c < b.numberOfChannels; c++) {
      const d = b.getChannelData(c);
      const pk = peakOf(d);
      const rms = rmsOf(d);
      if (!(rms > 1e-3) && !quietOk.has(name)) silent.push(name);
      if (pk >= 0.999 || !Number.isFinite(pk)) clipped.push(`${name} ${pk.toFixed(3)}`);
      if (loops.has(name)) {
        let s = 0;
        for (let i = 0; i < d.length; i++) s += d[i];
        if (Math.abs(s / d.length) > 0.02) dcBad.push(name);
        const n = d.length;
        let local = 0;
        for (let k = 1; k <= 3; k++) local = Math.max(local, Math.abs(d[k] - d[k - 1]), Math.abs(d[n - k] - d[n - k - 1]));
        if (Math.abs(d[n - 1] - d[0]) > 0.01 + 2.5 * local) seams.push(name);
      }
    }
    const m = measure(b.getChannelData(0), b.sampleRate, loops.has(name));
    rows.push({ name, loop: loops.has(name), dur: +m.dur.toFixed(2), peakDb: +m.peakDb.toFixed(1), rmsDb: +m.rmsDb.toFixed(1), centroid: Math.round(m.centroid) });
  }
  check('no silent buffers', silent.length === 0, silent.join(' ') || `${names.length} buffers`);
  check('no clipped buffers (peak < 0.999)', clipped.length === 0, clipped.join(' '));
  check('loops have no DC offset', dcBad.length === 0, dcBad.join(' '));
  check('loops seamless', seams.length === 0, seams.join(' ') || `${bank.loops.length} loops`);
  check('bank memory < 12.5 MB', bank.bytes < 12.5 * 1048576, `${(bank.bytes / 1048576).toFixed(2)} MB`);

  // 2. names asked for by the code exist in the bank
  const srcFiles = [path.join(repo, 'src/systems/audio.js')];
  for (const f of await readdir(path.join(repo, 'src/audio'))) if (f.endsWith('.js')) srcFiles.push(path.join(repo, 'src/audio', f));
  const asked = new Set();
  for (const f of srcFiles) {
    const s = await readFile(f, 'utf8');
    for (const m of s.matchAll(/(?:\bbed|\bloopSrc|voices\.raw|\bspot)\(\s*'([A-Za-z0-9:]+)'/g)) asked.add(m[1]);
  }
  const missing = [...asked].filter((n) => !bank.buffers[n]);
  check('every sound the code names exists', missing.length === 0 && asked.size > 10, missing.join(' ') || `${asked.size} names`);

  // 3. engines
  const engines = [];
  for (const ch of Object.keys(ENGINES)) {
    const sw = engineSweep(bank, ch);
    if (!sw) {
      check(`engine ${ch} loops exist`, false);
      continue;
    }
    const r = engineReport(ch, sw);
    engines.push(r);
    await writeFile(path.join(out, 'samples', `engine-${ch}-sweep.wav`), wav(sw.data));
    check(`engine ${ch}: pitch follows rpm (within 25 %)`, r.pitchRatio > r.rpmRatio * 0.75 && r.pitchRatio < r.rpmRatio * 1.25,
      `${r.pitchLowHz} -> ${r.pitchHighHz} Hz, ratio ${r.pitchRatio} for rpm ratio ${r.rpmRatio}`);
    check(`engine ${ch}: pitch climbs without dips`, r.drops === 0, `${r.drops} dips`);
    check(`engine ${ch}: full load louder than idle, coast quieter than full load`, r.topRmsDb > r.idleRmsDb && r.coastRmsDb < r.topRmsDb,
      `idle ${r.idleRmsDb}, full ${r.topRmsDb}, coast ${r.coastRmsDb} dBFS`);
    check(`engine ${ch}: no clipping in the sweep`, r.peakDb < -0.1, `${r.peakDb} dBFS`);
  }
  // character spread: engines must not all sound the same at idle
  const idleHz = engines.map((e) => e.pitchLowHz);
  check('engine characters differ (idle pitch spread >= 1.6x)', Math.max(...idleHz) / Math.max(1, Math.min(...idleHz)) >= 1.6, idleHz.join(' '));

  // 4. scenes and the event sheet
  const scenes = {
    'ambience-beach-day': [{ name: 'surf', g: 0.1 } /* the far sea only: the waves are in sea.wav (audio-life.mjs) */, { name: 'crowd', g: 0.25 }, { name: 'wind', g: 0.12 }, { name: 'city', g: 0.12 }, { name: 'birds', g: 0.5 }, { name: 'gull0', g: 0.35, at: 1.2, loop: false }, { name: 'gull2', g: 0.3, at: 4.1, loop: false }],
    'ambience-street-night': [{ name: 'city', g: 0.4, rate: 0.85 }, { name: 'crickets', g: 0.5 }, { name: 'hornA', g: 0.12, at: 2.5, loop: false }, { name: 'whoosh1', g: 0.3, at: 4.2, loop: false }],
  };
  const sheet = [];
  let at = 0.2;
  for (const n of ['doorOpen', 'doorClose', 'crank', 'shift', 'blowoff', 'stepHard0', 'stepHard1', 'stepSoft0', 'stepSoft1', 'thud0', 'crunch0', 'glass0', 'splash', 'checkpoint', 'chime', 'chimeTier', 'fail', 'click']) {
    const b = bank.buffers[n];
    if (!b) continue;
    sheet.push({ name: n, g: 0.8, at, loop: false });
    at += Math.min(1.6, b.duration) + 0.35;
  }
  scenes['events-sheet'] = sheet;
  const sceneRows = [];
  for (const [name, layers] of Object.entries(scenes)) {
    const secs = name === 'events-sheet' ? at + 0.3 : 6;
    const d = mix(bank, layers, secs);
    const pk = peakOf(d);
    await writeFile(path.join(out, 'samples', `${name}.wav`), wav(d));
    sceneRows.push({ name, seconds: +secs.toFixed(1), peakDb: +db(pk).toFixed(1), rmsDb: +db(rmsOf(d)).toFixed(1) });
    check(`${name}: audible, no clipping`, pk < 0.999 && rmsOf(d) > 0.003, `peak ${db(pk).toFixed(1)} dBFS`);
  }

  const failed = checks.filter((c) => !c.ok);
  const result = { buildMs: Math.round(buildMs), buffers: names.length, loops: bank.loops.length, megabytes: +(bank.bytes / 1048576).toFixed(2), engines, scenes: sceneRows, checks, failed: failed.length };
  await writeFile(path.join(out, 'node-lab.json'), JSON.stringify({ ...result, buffers: rows }, null, 1));
  const md = [];
  md.push('## Node lab (bank and engine renders)', '');
  md.push(`${names.length} buffers (${bank.loops.length} loops), ${result.megabytes} MB, built in ${result.buildMs} ms. Checks: ${checks.length - failed.length} of ${checks.length} pass.`, '');
  if (failed.length) md.push('Failures:', '', ...failed.map((c) => `- ${c.name}: ${c.detail}`), '');
  md.push('| engine | cyl | idle Hz | redline Hz | pitch ratio (rpm ratio) | idle / full / coast dBFS | peak dBFS |', '|---|---|---|---|---|---|---|');
  for (const e of engines) md.push(`| ${e.name} | ${e.cyl} | ${e.pitchLowHz} | ${e.pitchHighHz} | ${e.pitchRatio} (${e.rpmRatio}) | ${e.idleRmsDb} / ${e.topRmsDb} / ${e.coastRmsDb} | ${e.peakDb} |`);
  md.push('', '| sample | seconds | peak dBFS | RMS dBFS |', '|---|---|---|---|');
  for (const s of sceneRows) md.push(`| ${s.name}.wav | ${s.seconds} | ${s.peakDb} | ${s.rmsDb} |`);
  await writeFile(path.join(out, 'node-lab.md'), md.join('\n') + '\n');
  for (const c of checks) console.log(`${c.ok ? 'ok  ' : 'FAIL'} ${c.name}${c.detail ? ` (${c.detail})` : ''}`);
  console.log(`\n${checks.length - failed.length}/${checks.length} checks pass; report in ${out}`);
  process.exitCode = failed.length ? 1 : 0;
}

await main();
