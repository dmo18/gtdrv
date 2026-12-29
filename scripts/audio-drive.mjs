// Audio lab, real gameplay part: plays the real game (South Beach start,
// keyboard inputs, no fake game object) in headless Chromium, records what
// reaches the speakers and measures each moment of a short drive: idle,
// launch, shifts, braking, a handbrake slide, a wall hit, walking.
// It answers "what does a player on a phone hear at this moment": every
// window is measured twice, whole and through a phone-speaker curve
// (analyze.js `phoneBand`), next to the game state that caused it.
// Usage: node scripts/audio-drive.mjs [--out dir] [--no-build]
// Writes drive.wav, drive.json and drive.md into dir (default
// dist/audio-lab). Exit code 1 when a check fails.
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildGame, serve } from './build.mjs';
import { wav } from './audio-lab-wav.mjs';
import { phoneBand, rmsDb, peakDb } from '../src/audio/analyze.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..');
const arg = (k, d) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? process.argv[i + 1] : d;
};
const out = path.resolve(arg('--out', path.join(repo, 'dist', 'audio-lab')));

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}

if (!process.argv.includes('--no-build')) await buildGame();
const server = await serve(0);
const port = server.address().port;
await mkdir(out, { recursive: true });

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
});
// A small window: the picture is not the subject, the frame rate is.
const page = await browser.newPage({ viewport: { width: 400, height: 180 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

let failed = false;
const lines = [];
const check = (ok, label) => {
  const l = `${ok ? 'ok  ' : 'FAIL'} ${label}`;
  console.log(l);
  lines.push(l);
  if (!ok) failed = true;
};

await page.goto(`http://127.0.0.1:${port}/?autostart`);
await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 120000 });
// ?autostart skips the Play tap that unlocks sound. The final draw is
// switched off: software GL drew 8 pictures a second, which the loop turns
// into a game at 0.4 speed; everything else in a frame still runs.
await page.evaluate(() => {
  window.__rw.audio.unlock();
  window.__rw.renderFrame = () => {};
});
await page.waitForFunction(() => window.__rw.audio && window.__rw.audio.debug.ready, null, { timeout: 60000 });
await page.waitForTimeout(2500);

// Tap the last node before the speakers and log the game state beside it.
await page.evaluate(() => {
  const g = window.__rw;
  const node = g.audio.output;
  const ctx = node.context;
  const sp = ctx.createScriptProcessor(4096, 1, 1);
  const mute = ctx.createGain();
  mute.gain.value = 0;
  const rec = (window.__rec = { sr: ctx.sampleRate, chunks: [], t0: ctx.currentTime, log: [], events: [], marks: [] });
  sp.onaudioprocess = (e) => rec.chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
  node.connect(sp);
  sp.connect(mute);
  mute.connect(ctx.destination);
  const t = () => ctx.currentTime - rec.t0;
  // every bus on its own, whole and through a phone-speaker high-pass:
  // mean squares per block, so the report can say what made each moment
  const d0 = g.audio.debug;
  const taps = { ...d0.buses, music: d0.musicBus };
  const names = (rec.buses = Object.keys(taps).filter((k) => taps[k]));
  const merge = ctx.createChannelMerger(names.length * 2);
  names.forEach((k, i) => {
    taps[k].connect(merge, 0, i * 2);
    const h1 = ctx.createBiquadFilter(), h2 = ctx.createBiquadFilter();
    h1.type = h2.type = 'highpass';
    h1.frequency.value = h2.frequency.value = 250;
    h1.Q.value = 0.5412;
    h2.Q.value = 1.3066;
    taps[k].connect(h1);
    h1.connect(h2);
    h2.connect(merge, 0, i * 2 + 1);
  });
  const sp2 = ctx.createScriptProcessor(1024, names.length * 2, 1);
  rec.busLog = [];
  sp2.onaudioprocess = (e) => {
    const row = [t()];
    for (let c = 0; c < names.length * 2; c++) {
      const a = e.inputBuffer.getChannelData(c);
      let q = 0;
      for (let i = 0; i < a.length; i++) q += a[i] * a[i];
      row.push(q / a.length);
    }
    rec.busLog.push(row);
  };
  merge.connect(sp2);
  sp2.connect(mute);
  let frames = 0;
  const count = () => { frames++; requestAnimationFrame(count); };
  requestAnimationFrame(count);
  rec.frames = () => frames;
  for (const name of ['vehicleImpact', 'vehicleCrash', 'propBreak', 'enter', 'exit']) {
    // own: the player's car is in it (traffic also crashes into traffic, far away)
    g.events.on(name, (a, b, c) => rec.events.push({ t: t(), name, own: g.player.mode !== 'foot' && (a === g.player.vehicle || b === g.player.vehicle), s: typeof c === 'number' ? c : typeof b === 'number' ? b : a && typeof a.speed === 'number' ? a.speed : 0 }));
  }
  window.__mark = (name) => rec.marks.push({ t: t(), name });
  setInterval(() => {
    const p = g.player;
    const c = p.vehicle;
    const d = g.audio.debug;
    rec.log.push({ t: t(), mode: p.mode, speed: c ? c.speed : 0, th: c ? c.throttle : 0, slip: c ? c.slip || 0 : 0, rpm: d.rpm, gear: d.gear, lim: d.limiting ? 1 : 0 });
  }, 50);
});

const mark = (name) => page.evaluate((n) => window.__mark(n), name);
const hold = async (name, keys, ms) => {
  await mark(name);
  for (const k of keys) await page.keyboard.down(k);
  await page.waitForTimeout(ms);
  for (const k of keys) await page.keyboard.up(k);
};
const info = await page.evaluate(() => ({ mode: window.__rw.player.mode, car: window.__rw.player.vehicle && window.__rw.player.vehicle.spec.id, x: window.__rw.player.x, z: window.__rw.player.z }));
console.log('start', JSON.stringify(info));

// --cpu N slows the page's processor N times (a slow test machine)
const cpuAt = process.argv.indexOf('--cpu');
if (cpuAt > 0) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: +process.argv[cpuAt + 1] || 2 });

if (process.argv.includes('--fast')) {
  // Flat out, heard without the street ending: the sound system is given
  // the car's state at top speed in top gear with the gas down for 8 s (the
  // street from the start is too short to reach it; the car itself stays put).
  await page.evaluate(() => {
    const g = window.__rw, a = g.audio, render = a.render;
    window.__flat = false;
    a.render = (alpha, dt) => {
      const c = g.player.vehicle;
      if (!window.__flat || !c) return render(alpha, dt);
      const keep = { speed: c.speed, rpm: c.rpm, gear: c.gear, throttle: c.throttle, shiftT: c.shiftT };
      c.speed = c.spec.maxSpeed; c.rpm = 1; c.gear = c.spec.gears || 5; c.throttle = 1; c.shiftT = 0;
      render(alpha, dt);
      Object.assign(c, keep);
    };
  });
  await hold('idle', [], 1500);
  // Through the gears on an empty street: the real car and gearbox, the gas
  // held 2.65 s (first to fourth, the gas down half a second past the last
  // change). The other cars near are set aside first: in the plain drive the
  // car ahead is reached before fourth gear, so only this run hears 3 to 4.
  await page.evaluate(() => {
    const g = window.__rw, own = g.player.vehicle;
    for (const v of g.vehicles) if (v && v !== own && Math.hypot(v.x - own.x, v.z - own.z) < 400) { v.x += 5000; if ('px' in v) v.px = v.x; }
  });
  // Five launches from the same spot. One reading of a gear change swings
  // by up to 6 dB on identical code: the two rpm loops that blend at that
  // moment play the same note and add up by their chance phase (0.58.108:
  // 0 to -10 dB for the change into second, every control value the same).
  // So each gear is judged by its middle reading of the five.
  const pose = await page.evaluate(() => { const v = window.__rw.player.vehicle; return { x: v.x, z: v.z, heading: v.heading }; });
  for (let k = 0; k < 5; k++) {
    // The gas stays down until the game is in fourth gear and 0.6 s of
    // sound more, not for a fixed time on the clock: on a test machine
    // that ran the game at 52 frames a second the car was slower, fourth
    // came later and the lift fell inside the measured 0.35 s (release
    // 0.58.109 held: -14.9 dB read on unchanged game code).
    await mark(k ? 'gears' + (k + 1) : 'gears');
    await page.keyboard.down('ArrowUp');
    await page.waitForFunction(() => window.__rw.audio.debug.gear >= 4, null, { timeout: 9000 }).catch(() => {});
    const t4 = await page.evaluate(() => window.__rw.audio.output.context.currentTime);
    await page.waitForFunction((t) => window.__rw.audio.output.context.currentTime >= t + 0.6, t4, { timeout: 9000 }).catch(() => {});
    await page.keyboard.up('ArrowUp');
    await mark('brake');
    await page.keyboard.down('ArrowDown');
    await page.waitForFunction(() => Math.abs(window.__rw.player.vehicle.speed) < 0.5, null, { timeout: 9000 }).catch(() => {});
    await page.keyboard.up('ArrowDown');
    await page.evaluate((q) => {
      const v = window.__rw.player.vehicle;
      v.x = q.x; v.z = q.z; v.heading = q.heading;
      if ('px' in v) { v.px = q.x; v.pz = q.z; }
      if ('pHeading' in v) v.pHeading = q.heading;
    }, pose);
    await hold('rest', [], 800);
  }
  await page.evaluate(() => { window.__flat = true; });
  await hold('settle', [], 1500);
  await hold('flatout', [], 8000);
  await page.evaluate(() => { window.__flat = false; });
  await hold('coast', [], 1500);
} else {
  await hold('idle', [], 2500);
  // Short launches that stop behind the traffic ahead (0.58.107: the
  // Keyrunner start reaches the car in front 3.3 s into a held launch, at
  // 85 mph, and every gear change after that fell in a crash). Two launches
  // of two gear changes each; the gas stays down 0.45 s past the second, so
  // the lift is not read as a hole. A third launch from here meets traffic.
  await hold('launch', ['ArrowUp'], 1950);
  await hold('coast', [], 300);
  await hold('brake', ['ArrowDown'], 2400);
  await hold('launch2', ['ArrowUp'], 1950);
  await hold('slide', ['ArrowUp', 'ArrowLeft', 'Space'], 2200);
  await hold('recover', ['ArrowUp'], 1500);
  await hold('ram', ['ArrowUp', 'ArrowRight'], 7000);
  await hold('reverse', ['ArrowDown'], 2500);
  await hold('stop', [], 1500);
  await mark('exit');
  await page.keyboard.press('KeyF');
  await page.waitForTimeout(1500);
  await hold('walk', ['ArrowUp'], 3000);
  await hold('stand', [], 3000);
}
await mark('end');

const rec = await page.evaluate(() => {
  const r = window.__rec;
  let n = 0;
  for (const c of r.chunks) n += c.length;
  const all = new Float32Array(n);
  let o = 0;
  for (const c of r.chunks) { all.set(c, o); o += c.length; }
  // base64 of the float samples (a JSON array of this size is slow)
  const u8 = new Uint8Array(all.buffer);
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return { sr: r.sr, pcm: btoa(s), buses: r.buses, busLog: r.busLog, frames: r.frames(), log: r.log, events: r.events, marks: r.marks, health: window.__rw.audio.health ? window.__rw.audio.health() : null };
});
await browser.close();
server.close();

const bytes = Buffer.from(rec.pcm, 'base64');
const pcm = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length >> 2);
const sr = rec.sr;
const phone = phoneBand(pcm, sr);
const slice = (a, t0, t1) => a.subarray(Math.max(0, Math.round(t0 * sr)), Math.min(a.length, Math.round(t1 * sr)));
const f1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : '-');

// One row per scenario phase.
const rows = [];
for (let i = 0; i < rec.marks.length - 1; i++) {
  const m = rec.marks[i];
  const t1 = rec.marks[i + 1].t;
  const st = rec.log.filter((l) => l.t >= m.t && l.t < t1);
  const full = slice(pcm, m.t, t1);
  const ph = slice(phone, m.t, t1);
  rows.push({
    name: m.name, t0: m.t, t1,
    rms: rmsDb(full), peak: peakDb(full), phoneRms: rmsDb(ph),
    speedMax: Math.max(0, ...st.map((l) => Math.abs(l.speed))),
    rpmMin: Math.min(...st.map((l) => l.rpm)), rpmMax: Math.max(...st.map((l) => l.rpm)),
    slipMax: Math.max(0, ...st.map((l) => l.slip)),
    events: rec.events.filter((e) => e.t >= m.t && e.t < t1).length,
  });
}
// What each bus put into each moment (dB, whole / phone band).
const busRows = rows.map((r) => {
  const bl = rec.busLog.filter((b) => b[0] >= r.t0 && b[0] < r.t1);
  const o = { name: r.name };
  rec.buses.forEach((k, i) => {
    let a = 0, p = 0;
    for (const b of bl) { a += b[1 + i * 2]; p += b[2 + i * 2]; }
    o[k] = [10 * Math.log10(a / Math.max(1, bl.length) + 1e-12), 10 * Math.log10(p / Math.max(1, bl.length) + 1e-12)];
  });
  return o;
});
// Each impact: how far the effects bus stands over the player's engine in
// the 0.3 s after it, in the phone band (what a crash has to beat).
const bi = (k) => rec.buses.indexOf(k);
const hits = rec.events.filter((e) => e.name !== 'enter' && e.name !== 'exit').map((e) => {
  const bl = rec.busLog.filter((b) => b[0] >= e.t && b[0] < e.t + 0.3);
  let fxMax = 0, eng = 0;
  for (const b of bl) {
    fxMax = Math.max(fxMax, b[2 + bi('effects') * 2]);
    eng += b[2 + bi('engine') * 2];
  }
  const fx = 10 * Math.log10(fxMax + 1e-12);
  const en = 10 * Math.log10(eng / Math.max(1, bl.length) + 1e-12);
  return { t: e.t, name: e.name, own: !!e.own, s: e.s, fx, engine: en, over: fx - en };
});

// How steady a held note is: the engine bus block by block (46 ms), its
// quietest against its median. A chopped or dropped sound shows as dips.
const flat = rows.find((r) => r.name === 'flatout');
let flatDip = NaN;
if (flat) {
  const e = rec.busLog.filter((b) => b[0] >= flat.t0 && b[0] < flat.t1).map((b) => b[1 + bi('engine') * 2]).sort((x, y) => x - y);
  if (e.length > 10) flatDip = 10 * Math.log10((e[0] + 1e-12) / (e[e.length >> 1] + 1e-12));
}
// A gear change under power must not be a hole in the sound (0.58.86, D:
// "choppy sound": the load layer was cut at every shift, 13 to 15 dB out
// of a phone speaker for 0.16 s). The engine bus in the phone band, its
// quietest block in the 0.35 s after each upshift with the gas down
// against its median in the half second before.
const ups = [];
let upsLift = 0; // upshifts left out: the gas was lifted inside the measured stretch
let upsHit = 0; // upshifts left out: a hit to the player's car in the same moment
for (let i = 1; i < rec.log.length; i++) {
  const a = rec.log[i - 1], b = rec.log[i];
  if (!(b.gear > a.gear && a.gear >= 1 && b.th > 0.5 && a.th > 0.5)) continue;
  const col = 2 + bi('engine') * 2;
  const pre = rec.busLog.filter((r) => r[0] >= a.t - 0.6 && r[0] < a.t - 0.1).map((r) => r[col]).sort((x, y) => x - y);
  const post = rec.busLog.filter((r) => r[0] >= a.t - 0.05 && r[0] < b.t + 0.35).map((r) => r[col]);
  if (pre.length < 5 || post.length < 5) continue;
  // A crash in the same moment is left out: the engine ducks on purpose so
  // the hit is heard (HIT_DIP, up to 60 % for 0.2 s), and that is no gear
  // change. (0.58.107: the Keyrunner start launches harder and met a wall at
  // two of its upshifts, 5.80 and 8.50 s; this read -15 dB with no hole.)
  if (rec.events.some((e) => e.own && (e.name === 'vehicleImpact' || e.name === 'vehicleCrash') && e.t > a.t - 0.6 && e.t < b.t + 0.35)) { upsHit++; continue; }
  // the gas must stay down through the whole measured stretch: a lift is
  // no gear change either
  if (rec.log.some((l) => l.t >= a.t && l.t <= b.t + 0.35 && !(l.th > 0.5))) { upsLift++; continue; }
  ups.push({ t: b.t, gear: b.gear, dip: 10 * Math.log10((Math.min(...post) + 1e-12) / (pre[pre.length >> 1] + 1e-12)) });
}
// Gear by gear, the middle reading of its changes (see the five launches
// above): a hole made by the game is there at every change, the chance
// phase of two loops is not.
const gearDips = new Map();
for (const u of ups) gearDips.set(u.gear, [...(gearDips.get(u.gear) || []), u.dip]);
const middle = (a) => { const b = [...a].sort((x, y) => x - y), h = b.length >> 1; return b.length % 2 ? b[h] : (b[h - 1] + b[h]) / 2; };
const gearMid = [...gearDips].sort((x, y) => x[0] - y[0]).map(([gear, dips]) => ({ gear, n: dips.length, dip: middle(dips) }));
// A gear with fewer than three readings is reported, not judged: two
// readings cannot tell a hole from chance (the plain drive read -9.3 and
// -7.7 dB for one change on unchanged code). The fast drive is the judge.
const judged = gearMid.filter((g) => g.n >= 3);
const shiftDip = judged.length ? Math.min(...judged.map((g) => g.dip)) : NaN;
const shiftWorst = ups.length ? Math.min(...ups.map((u) => u.dip)) : NaN;
const md = [];
md.push('## Drive recording (real game, South Beach start)', '');
md.push(`Start: ${info.mode}, ${info.car || 'no car'}. ${(pcm.length / sr).toFixed(1)} s at ${sr} Hz.`, '');
md.push('| moment | s | level dB | phone dB | peak dB | top speed m/s | rpm | slip | impacts |', '|---|---|---|---|---|---|---|---|---|');
for (const r of rows) md.push(`| ${r.name} | ${r.t0.toFixed(1)} to ${r.t1.toFixed(1)} | ${f1(r.rms)} | ${f1(r.phoneRms)} | ${f1(r.peak)} | ${f1(r.speedMax)} | ${r.rpmMin.toFixed(2)} to ${r.rpmMax.toFixed(2)} | ${r.slipMax.toFixed(2)} | ${r.events} |`);
md.push('', `Per bus, dB before the master chain (whole / phone band). ${(rec.frames / (pcm.length / sr)).toFixed(0)} frames a second.`, '', `| moment | ${rec.buses.join(' | ')} |`, `|---|${rec.buses.map(() => '---').join('|')}|`);
for (const b of busRows) md.push(`| ${b.name} | ${rec.buses.map((k) => `${b[k][0].toFixed(0)} / ${b[k][1].toFixed(0)}`).join(' | ')} |`);
md.push('', 'Impacts, phone band: the effects bus at its loudest in the 0.3 s after the hit against the engine bus.', '', '| impact | own car | at s | strength | effects dB | engine dB | over the engine dB |', '|---|---|---|---|---|---|---|');
for (const h of hits.slice(0, 40)) md.push(`| ${h.name} | ${h.own ? 'yes' : 'no'} | ${h.t.toFixed(2)} | ${f1(h.s)} | ${f1(h.fx)} | ${f1(h.engine)} | ${f1(h.over)} |`);
// Only hits to the player's own car count, and their median: the first run
// on GitHub averaged in traffic hitting traffic out of earshot (-21.6 dB).
const hard = hits.filter((h) => h.own && h.name !== 'propBreak' && h.s >= 4).sort((x, y) => x.over - y.over);
const hardOver = hard.length ? hard[hard.length >> 1].over : NaN;
console.log(md.join('\n'));

const row = (n) => rows.find((r) => r.name === n);
check(errors.length === 0, `no page errors (${errors.slice(0, 2).join(' | ') || 'none'})`);
check(info.mode !== 'foot', `the game starts in a vehicle (${info.mode})`);
check(peakDb(pcm) < -0.2, `no full-scale sample in the drive (peak ${f1(peakDb(pcm))} dBFS)`);
if (row('idle') && row('launch')) {
  check(row('idle').phoneRms > -45, `idle engine is audible on a phone speaker (${f1(row('idle').phoneRms)} dB)`);
  check(row('launch').phoneRms > row('idle').phoneRms + 3, `full throttle is louder than idle on a phone (${f1(row('launch').phoneRms)} vs ${f1(row('idle').phoneRms)} dB)`);
}

if (hard.length >= 2) check(hardOver > 3, `a hard hit (strength 4 or more) is heard over the engine on a phone (median ${f1(hardOver)} dB against it, ${hard.length} hits to the player's car)`);
else console.log('note: no hard hit in this drive');

if (judged.length) check(shiftDip > -9, `a gear change under power is no hole in the engine on a phone (middle reading by gear: ${gearMid.map((g) => `into ${g.gear} ${f1(g.dip)} dB of ${g.n}`).join(', ')}; deepest single one ${f1(shiftWorst)} dB; left out: ${upsHit} for a crash in the same moment, ${upsLift} for a lift of the gas)`);
else if (ups.length) console.log(`note: gear changes heard, too few of each to judge (${gearMid.map((g) => `into ${g.gear} ${f1(g.dip)} dB of ${g.n}`).join(', ')}); the fast drive judges them`);
else if (!flat) console.log('note: no upshift under power in this drive');
if (flat) check([2, 3, 4].every((g) => (gearDips.get(g) || []).length >= 3), `the changes into second, third and fourth gear were each measured at least three times on the empty street (gears ${ups.map((u) => u.gear).join(' ')})`);
check(ups.length >= 2, `at least two gear changes under power with no crash in them were measured (${ups.length})`);

if (flat) {
  const lim = rec.log.filter((l) => l.t >= flat.t0 && l.t < flat.t1 && l.lim).length;
  check(lim === 0, `flat out in top gear the limiter never cuts (${lim} readings)`);
  check(flatDip > -3, `flat out the engine note holds (quietest block ${f1(flatDip)} dB against the median)`);
}

md.push('', '```', ...lines, '```');
await writeFile(path.join(out, 'drive.wav'), wav(pcm, sr));
await writeFile(path.join(out, 'drive.json'), JSON.stringify({ info, sr, rows, busRows, hits, ups, gearMid, events: rec.events, marks: rec.marks, log: rec.log, health: rec.health, enginePhone: rec.busLog.map((r) => [+r[0].toFixed(4), +(10 * Math.log10(r[2 + bi('engine') * 2] + 1e-12)).toFixed(1)]) }, null, 1));
await writeFile(path.join(out, 'drive.md'), md.join('\n') + '\n');
process.exit(failed ? 1 : 0);
