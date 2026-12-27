// Audio lab, "does it repeat, is the street alive" part (node, no browser,
// deterministic). Renders the way the game plays them (systems/audio.js):
//   sea.wav         40 s of surf: each wave drawn by src/audio/surfwaves.js
//   cruise.wav      a car held flat out: 6 s the old way, then 6 s now
//   helicopter.wav  spool up, hover, climb, a banked descent
//   street.wav      people near, shouts, a dog, a horn, a bicycle bell
//   rewards.wav     the score note climbing a chain, a gold stunt, coins
// and measures whether the sea and the held engine come round again.
// Usage: node scripts/audio-life.mjs [--out dir]   (default dist/audio-lab)
// Exit code 1 when a check fails. Nothing here is played.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildAll } from './audio-analyze.mjs';
import { wav } from './audio-lab-wav.mjs';
import { pointsFor } from '../src/audio/engines.js';
import { peakOf, rmsOf, db } from '../src/audio/analyze.js';
import { createWander } from '../src/audio/wander.js';
import { createSurf } from '../src/audio/surfwaves.js';
import { comboSemis, semisRate } from '../src/audio/combo.js';
import { createRng } from '../src/core/rng.js';

const SR = 22050;

// A looping reader with a moving playback rate (an AudioBufferSourceNode).
function reader(buf, at = 0) {
  const d = buf.getChannelData(0);
  const step = buf.sampleRate / SR;
  let pos = at * d.length;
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
// One-pole pair low-pass with a moving cut-off (a Web Audio lowpass, near enough).
function lowpass() {
  let a = 0, b = 0;
  return (x, fc) => {
    const k = 1 - Math.exp((-2 * Math.PI * Math.min(fc, SR * 0.45)) / SR);
    a += (x - a) * k;
    b += (a - b) * k;
    return b;
  };
}
function highpass(fc) {
  const lp = lowpass();
  return (x) => x - lp(x, fc);
}
function shot(out, buf, at, g = 1, rate = 1) {
  if (!buf) return;
  const d = buf.getChannelData(0);
  const step = (buf.sampleRate / SR) * rate;
  const start = Math.round(at * SR);
  for (let k = 0, pos = 0; pos < d.length - 1 && start + k < out.length; k++, pos += step) {
    const i = Math.floor(pos);
    out[start + k] += (d[i] + (d[i + 1] - d[i]) * (pos - i)) * g;
  }
}

// ---- the sea ----
export function renderSea(bank, seconds = 40, rough = 0.2) {
  const n = Math.round(seconds * SR);
  const out = new Float32Array(n);
  const rng = createRng(0x5ea5a1);
  const surf = createSurf(rng);
  const bed = reader(bank.buffers.surf);
  const bedLp = lowpass();
  for (let k = 0; k < n; k++) out[k] = bedLp(bed(1), 700) * 0.1;
  const waves = [];
  let t = 0.3;
  while (t < seconds) {
    const w = surf.next(rough);
    waves.push({ at: t, size: w.size, rise: w.rise, fall: w.fall });
    const src = reader(bank.buffers.surf, rng.next());
    const foam = reader(bank.buffers.rain, rng.next());
    const lp = lowpass();
    const hp = highpass(2600);
    const tb = w.rise;
    const len = Math.min(n - Math.round(t * SR), Math.round((w.rise + w.fall * 4.5 + 1) * SR));
    const peak = 1.25 * w.size;
    for (let k = 0, i = Math.round(t * SR); k < len; k++, i++) {
      const u = k / SR;
      let g, fc;
      if (u < tb * 0.65) g = (peak * 0.3 * u) / (tb * 0.65);
      else if (u < tb) g = peak * (0.3 + (0.7 * (u - tb * 0.65)) / (tb * 0.35));
      else g = peak * Math.exp(-(u - tb) / w.fall);
      if (u < tb) fc = 240 * Math.pow(w.bright / 240, u / tb);
      else fc = 420 + (w.bright - 420) * Math.exp(-Math.max(0, u - tb - 0.15) / (w.fall * 0.9));
      let v = lp(src(w.rate), fc) * g;
      const t1 = tb * 0.85;
      if (u > t1) {
        const fg = 0.34 * w.size * w.foam * (u < t1 + 0.35 ? (u - t1) / 0.35 : Math.exp(-(u - t1 - 0.35) / (w.fall * 1.2)));
        v += hp(foam(0.75 + 0.35 * w.rate)) * fg;
      }
      out[i] += v * 0.6;
    }
    t += w.gap;
  }
  return { data: out, waves };
}

// How alike the loudness curve is to itself some seconds later (1 = the
// same again). The old surf loop scores 1.0 at 5.5 s.
export function envelopeRepeat(d, lo = 2, hi = 15) {
  const hop = Math.round(0.05 * SR);
  const m = Math.floor(d.length / hop);
  const e = new Float32Array(m);
  let mean = 0;
  for (let j = 0; j < m; j++) {
    let s = 0;
    for (let i = 0; i < hop; i++) s += d[j * hop + i] * d[j * hop + i];
    e[j] = Math.sqrt(s / hop);
    mean += e[j] / m;
  }
  let best = 0, bestLag = 0;
  for (let lag = Math.round(lo / 0.05); lag < Math.min(m / 2, Math.round(hi / 0.05)); lag++) {
    let ab = 0, aa = 0, bb = 0;
    for (let j = 0; j + lag < m; j++) {
      const a = e[j] - mean, b = e[j + lag] - mean;
      ab += a * b; aa += a * a; bb += b * b;
    }
    const c = ab / Math.sqrt(aa * bb || 1);
    if (c > best) { best = c; bestLag = lag * 0.05; }
  }
  return { score: best, lag: bestLag };
}

// ---- a car held flat out (setEngine with and without `soften`) ----
export function renderCruise(bank, ch, seconds, blend) {
  const pts = pointsFor(ch);
  const rOn = pts.map((_, j) => reader(bank.buffers[`eng:${ch}:${j}:on`], j * 0.37));
  const rOff = pts.map((_, j) => (bank.buffers[`eng:${ch}:${j}:off`] ? reader(bank.buffers[`eng:${ch}:${j}:off`], j * 0.61) : null));
  const n = Math.round(seconds * SR);
  const o = new Float32Array(n);
  const w = createWander(createRng(0x5eed58));
  const mixW = createWander(createRng(0x5eed59), { rate: 0.9 });
  const rpm = 0.985;
  let wd = 0, mw = 0;
  const cur = new Float32Array(pts.length * 2);
  for (let k = 0; k < n; k++) {
    if (k % 735 === 0) { wd = w.step(1 / 30); mw = mixW.step(1 / 30); }
    let i = 0;
    while (i < pts.length - 2 && rpm > pts[i + 1]) i++;
    let x = Math.max(0, Math.min(1, (rpm - pts[i]) / (pts[i + 1] - pts[i])));
    const soften = blend ? 0.7 : 0;
    if (soften > 0) x += (Math.max(0.08, Math.min(0.92, 0.5 + 0.38 * mw)) - x) * soften;
    const load = blend ? 1 - 0.1 * (0.5 + 0.5 * mw) : 1;
    const mul = 1 + 0.005 * wd + (blend ? 0.005 * mw : 0);
    let v = 0;
    for (let j = 0; j < pts.length; j++) {
      const want = j === i ? Math.cos((x * Math.PI) / 2) : j === i + 1 ? Math.sin((x * Math.PI) / 2) : 0;
      // the gains glide as in the game (a 28 ms time constant)
      cur[j] += (want * Math.sqrt(load) - cur[j]) * 0.0016;
      cur[pts.length + j] += (want * Math.sqrt(1 - load) - cur[pts.length + j]) * 0.0016;
      const rate = (rpm / pts[j]) * mul;
      const a = rOn[j](rate);
      const b = rOff[j] ? rOff[j](rate) : 0;
      v += a * cur[j] + b * cur[pts.length + j];
    }
    o[k] = v * 0.7 * (1 + 0.045 * wd);
  }
  return o;
}
// Does the engine's roughness come round again? A steady engine note
// always matches itself from one firing to the next, so the note is left
// out: this follows only how the loudness flutters (in 8 ms steps) and
// looks for the same flutter 0.3 to 1.3 s later (1 = an exact loop).
export function waveRepeat(d, from = 1) {
  const hop = Math.round(0.008 * SR);
  const a0 = Math.round(from * SR);
  const m = Math.floor((d.length - a0) / hop);
  const e = new Float32Array(m);
  for (let j = 0; j < m; j++) {
    let q = 0;
    for (let i = 0; i < hop; i++) q += d[a0 + j * hop + i] * d[a0 + j * hop + i];
    e[j] = Math.sqrt(q / hop);
  }
  // take out the slow drift (a 0.25 s running mean): the flutter is left
  const R = 16;
  const f = new Float32Array(m);
  for (let j = 0; j < m; j++) {
    let q = 0, c = 0;
    for (let k = Math.max(0, j - R); k <= Math.min(m - 1, j + R); k++) { q += e[k]; c++; }
    f[j] = e[j] - q / c;
  }
  let best = 0;
  for (let lag = Math.round(0.3 / 0.008); lag < Math.round(1.3 / 0.008); lag++) {
    let ab = 0, aa = 0, bb = 0;
    for (let j = 0; j + lag < m; j++) { ab += f[j] * f[j + lag]; aa += f[j] * f[j]; bb += f[j + lag] * f[j + lag]; }
    const c = ab / Math.sqrt(aa * bb || 1);
    if (c > best) best = c;
  }
  return best;
}

// ---- wind and road at 100 mph (fx.rush and fx.road in systems/audio.js) ----
// gusts false: the loops at a fixed level and rate, as they played before.
export function renderRush(bank, seconds, gusts) {
  const n = Math.round(seconds * SR);
  const o = new Float32Array(n);
  const wind = reader(bank.buffers.wind);
  const wind2 = reader(bank.buffers.wind, 0.55);
  const road = reader(bank.buffers.road, 0.4);
  const road2 = reader(bank.buffers.road, 0.8);
  const lo = lowpass();
  const hi = lowpass();
  const g1 = createWander(createRng(0x5eed5a), { rate: 0.55 });
  const g2 = createWander(createRng(0x5eed5b), { rate: 0.3 });
  let gu = 0, gu2 = 0, a = 0, b = 0;
  const speed = 45, sf = 45 / 35;
  const TWIN = 0.81, TWIN_GAIN = 0.74;
  for (let k = 0; k < n; k++) {
    if (gusts && k % 735 === 0) { a = g1.step(1 / 30); b = g2.step(1 / 30); }
    gu += (a - gu) * 0.0003;
    gu2 += (b - gu2) * 0.0003;
    const fc = (380 + speed * 24) * (1 + 0.2 * gu2 + 0.1 * gu);
    const w = gusts ? (wind(1 + 0.12 * gu2) + wind2(TWIN * (1 - 0.12 * gu))) * TWIN_GAIN : wind(1);
    // a band around fc (the game's band-pass, near enough)
    const band = lo(w, fc * 1.6) - hi(w, fc * 0.6);
    const rr = 0.7 + 0.55 * sf;
    const rd = gusts ? (road(rr * (1 + 0.07 * gu2)) + road2(rr * TWIN * (1 - 0.07 * gu2))) * TWIN_GAIN : road(rr);
    o[k] = band * 0.33 * (1 + 0.4 * gu) * 1.6 + rd * 0.55 * Math.pow(sf, 1.2) * (1 + 0.22 * gu2) * 0.5;
  }
  return o;
}

// ---- the helicopter (the player's rig in systems/audio.js) ----
export function renderHeli(bank, seconds = 14) {
  const n = Math.round(seconds * SR);
  const o = new Float32Array(n);
  const rotor = reader(bank.buffers.rotor);
  const wash = reader(bank.buffers.rotorwash);
  const tail = reader(bank.buffers.tail, 0.3);
  const tur = reader(bank.buffers.turbine, 0.5);
  const roar = reader(bank.buffers.jetroar, 0.2);
  const roarLp = lowpass();
  const hw = createWander(createRng(0x5eed5c), { rate: 1.2 });
  const bladeHz = (2 * 390) / 60;
  let h = 0, rs = 0, work = 0;
  for (let k = 0; k < n; k++) {
    const t = k / SR;
    // spool up 3 s, hover, climb at 6 s, a banked descent from 10 s
    const rsT = Math.min(1, t / 3);
    const workT = t < 3 ? 0.1 : t < 6 ? 0.3 : t < 10 ? 0.6 : 0.95;
    rs += (rsT - rs) * 0.0005;
    work += (workT - work) * 0.0002;
    if (k % 735 === 0) h = hw.step(1 / 30);
    const rr = Math.max(0.05, rs) * (bladeHz / 14) * (1 - 0.035 * work) * (1 + 0.004 * h);
    const pw = Math.pow(rs, 1.5);
    let v = rotor(rr) * pw * (0.5 + 0.55 * work);
    v += wash(rr) * pw * (0.55 + 0.3 * work) * (1 + 0.12 * h);
    v += tail(Math.max(0.05, rs)) * 0.2 * rs;
    v += tur(0.4 + 0.45 * rs + 0.05 * work) * 0.1 * rs;
    v += roarLp(roar(0.45 + 0.4 * rs + 0.12 * work), 500 + 900 * rs + 700 * work) * rs * (0.2 + 0.2 * work);
    o[k] = v * 0.85 * 0.6;
  }
  return o;
}

// ---- the street and the rewards ----
export function renderStreet(bank) {
  const n = Math.round(12 * SR);
  const o = new Float32Array(n);
  const crowd = reader(bank.buffers.crowd);
  const crowd2 = reader(bank.buffers.crowd, 0.5);
  const cw = createWander(createRng(0x5eed5d), { rate: 0.4 });
  let c = 0;
  for (let k = 0; k < n; k++) {
    if (k % 735 === 0) c = cw.step(1 / 30);
    // walking into a group of people and out again
    const near = Math.sin((Math.PI * k) / n);
    o[k] = (crowd(1 + 0.07 * c) + crowd2(0.93 - 0.06 * c)) * 0.2 * near * (1 + 0.25 * c);
  }
  const B = bank.buffers;
  shot(o, B.bark, 0.8, 0.25, 0.8);
  shot(o, B.bark, 1.5, 0.2, 1.35);
  shot(o, B.ding, 2.6, 0.12, 3.1);
  shot(o, B.ding, 2.6, 0.1, 3.9);
  shot(o, B.hornA, 4.0, 0.25);
  shot(o, B.yellA, 6.0, 0.7, 1);
  shot(o, B.yellB, 6.5, 0.6, 1.05);
  shot(o, B.yellC, 7.0, 0.6, 0.95);
  shot(o, B.scream, 7.6, 0.6, 1);
  shot(o, B.yellA, 8.6, 0.5, 1.15);
  shot(o, B.yellC, 9.0, 0.5, 1.1);
  return o;
}
export function renderRewards(bank) {
  const n = Math.round(11 * SR);
  const o = new Float32Array(n);
  const B = bank.buffers;
  // a chain of 13 scores, half a second apart
  for (let k = 0; k < 13; k++) {
    const rate = semisRate(comboSemis(k));
    shot(o, B.ding, 0.3 + k * 0.45, 0.6, rate);
    if (k % 3 === 2) shot(o, B.ding, 0.37 + k * 0.45, 0.33, rate * 1.4983);
  }
  // a gold stunt
  for (let k = 0; k < 5; k++) shot(o, B.ding, 7 + k * 0.075, 0.5, semisRate(comboSemis(5 + k)));
  // the flow paid in: the chime and coins
  shot(o, B.chime, 8.3, 0.6);
  const rng = createRng(7);
  for (let k = 0; k < 7; k++) shot(o, B.ding, 8.52 + k * 0.05, 0.3 * (0.5 + 0.5 * rng.next()), semisRate(comboSemis(6 + Math.floor(rng.next() * 5))));
  return o;
}

const isMain = process.argv[1] && process.argv[1].endsWith('audio-life.mjs');
if (isMain) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const oi = process.argv.indexOf('--out');
  const out = path.resolve(oi > 0 ? process.argv[oi + 1] : path.join(here, '..', 'dist', 'audio-lab'));
  await mkdir(path.join(out, 'samples'), { recursive: true });
  const bank = buildAll();
  const checks = [];
  const check = (name, ok, detail = '') => checks.push({ name, ok: !!ok, detail: String(detail) });
  const save = async (name, d) => {
    await writeFile(path.join(out, 'samples', `${name}.wav`), wav(d));
    const pk = peakOf(d);
    check(`${name}: audible, no clipping`, pk < 0.999 && rmsOf(d) > 0.003, `peak ${db(pk).toFixed(1)} dBFS, RMS ${db(rmsOf(d)).toFixed(1)} dBFS`);
  };

  const sea = renderSea(bank, 40);
  await save('sea', sea.data);
  const rep = envelopeRepeat(sea.data);
  check('sea: the loudness curve does not come round again (under 0.5)', rep.score < 0.5, `${rep.score.toFixed(2)} at ${rep.lag.toFixed(1)} s`);
  const sizes = sea.waves.map((w) => w.size);
  check('sea: waves differ in size (largest over 1.6x the smallest)', Math.max(...sizes) / Math.min(...sizes) > 1.6, `${sea.waves.length} waves, ${Math.min(...sizes).toFixed(2)} to ${Math.max(...sizes).toFixed(2)}`);

  // flat out for 8 s the old way (one engine loop, wind and road at a fixed
  // level), then 8 s as it plays now
  const mixed = (blend) => {
    const e = renderCruise(bank, 'v6', 8, blend);
    const r = renderRush(bank, 8, blend);
    for (let i = 0; i < e.length; i++) e[i] = e[i] * 0.7 + r[i];
    return e;
  };
  const before = mixed(false), after = mixed(true);
  const both = new Float32Array(before.length + after.length);
  both.set(before);
  both.set(after, before.length);
  await save('cruise-before-then-after', both);
  const wb = envelopeRepeat(renderRush(bank, 30, false), 1, 6), wa = envelopeRepeat(renderRush(bank, 30, true), 1, 6);
  check('wind and road at speed: the loudness curve does not come round again (under 0.5)', wa.score < 0.5, `fixed loops ${wb.score.toFixed(2)} at ${wb.lag.toFixed(1)} s, with gusts ${wa.score.toFixed(2)}`);
  const rb = waveRepeat(renderCruise(bank, 'v6', 6, false)), ra = waveRepeat(renderCruise(bank, 'v6', 6, true));
  check('held engine: its flutter does not come round more than before', ra <= rb + 0.02, `one loop ${rb.toFixed(2)}, blended ${ra.toFixed(2)} (1 = an exact loop)`);
  check('held engine: as loud as before (within 2 dB)', Math.abs(db(rmsOf(renderCruise(bank, 'v6', 6, true))) - db(rmsOf(renderCruise(bank, 'v6', 6, false)))) < 2);

  await save('helicopter', renderHeli(bank));
  await save('street', renderStreet(bank));
  await save('rewards', renderRewards(bank));

  const failed = checks.filter((c) => !c.ok);
  const md = ['## Life lab (sea, held engine, helicopter, street, rewards)', '', `Checks: ${checks.length - failed.length} of ${checks.length} pass.`, '', '| check | result | detail |', '|---|---|---|'];
  for (const c of checks) md.push(`| ${c.name} | ${c.ok ? 'ok' : 'FAIL'} | ${c.detail} |`);
  await writeFile(path.join(out, 'life-lab.md'), md.join('\n') + '\n');
  await writeFile(path.join(out, 'life-lab.json'), JSON.stringify({ checks, failed: failed.length, waves: sea.waves }, null, 1));
  for (const c of checks) console.log(`${c.ok ? 'ok  ' : 'FAIL'} ${c.name} (${c.detail})`);
  process.exit(failed.length ? 1 : 0);
}
