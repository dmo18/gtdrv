// Instrument samples for the car radio stations (docs/AUDIO.md, "Radio").
// Like every other sound they are rendered once from code: no audio files.
// Stab (jingles), electric keys, upright-style bass, brush swish and a
// feathered kick; the Florida and Caribbean set: steel pan, a muted guitar
// chop, cowbell, rim click, and the tuning static heard between stations. Talk: four vowel blips made
// with a glottal pulse train through formant filters. They are a stylised
// texture, not speech: no words are ever spoken, the captions carry them.
import { R, TAU, white, removeDC, normalize, fadeEdges, addBurst, biquad, filter, svf, warm, harmonize, harmonizeParts } from './dsp.js';
import { saw } from './music.js';

const len = (s) => Math.round(s * R.sr);
const z = (n) => new Float32Array(n);

// Reference pitches (playbackRate = f / ref).
export const RADIO_REF = { stab: 220, keys: 220, dbass: 55, voc: 140, conga: 196, lead: 440, pan: 440, skank: 220 };

// Formants (F1, F2, F3 in Hz) of four vowels the blips cycle through.
const VOWELS = {
  A: [730, 1090, 2440],
  E: [530, 1840, 2480],
  O: [570, 840, 2410],
  I: [300, 2200, 2900],
};

// A voiced blip: a band-limited saw whose pitch sags a little, through
// three formant band-passes, with a short consonant puff at the front.
function vocal(name, rng) {
  const n = len(0.2);
  const src = z(n);
  const K = 24; // harmonics below about 3.4 kHz
  const TBL = 1024;
  const tb = new Float32Array(TBL + 1);
  for (let k = 1; k <= K; k++) for (let i = 0; i < TBL; i++) tb[i] += Math.sin((TAU * k * i) / TBL) / k;
  tb[TBL] = tb[0];
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / R.sr;
    const f = RADIO_REF.voc * (1.05 - 0.1 * (t / 0.2)); // a falling contour
    const j = ph | 0;
    src[i] = tb[j] + (tb[j + 1] - tb[j]) * (ph - j);
    ph += (f * TBL) / R.sr;
    if (ph >= TBL) ph -= TBL;
  }
  const out = z(n);
  const fm = VOWELS[name];
  const amp = [1, 0.7, 0.35];
  for (let b = 0; b < 3; b++) filter(src, out, biquad('bp', fm[b], 7 - b * 1.5), { gain: amp[b] * 3, add: true, loop: false });
  // consonant: a 14 ms band-passed puff
  const puff = z(n);
  addBurst(puff, 0, 0.012, 0.9, rng, { attack: 0.0015 });
  const pf = z(n);
  filter(puff, pf, biquad('bp', 3200, 0.8), { loop: false });
  for (let i = 0; i < n; i++) {
    const t = i / R.sr;
    const env = Math.min(1, t / 0.012) * Math.exp(-t / 0.085) * (t > 0.16 ? Math.max(0, 1 - (t - 0.16) / 0.04) : 1);
    out[i] = out[i] * env + pf[i] * 0.5;
  }
  return fadeEdges(normalize(removeDC(out), 0.7), 8, 300);
}

export const RADIO_SHOTS = {
  // ---- dance ----
  'r:stab'() {
    const n = len(0.32);
    const out = z(n);
    for (const d of [-0.008, 0.006]) saw(out, 220, 0.5, 0, 4500, d);
    const f = svf(out, z(n), (u) => 4200 * Math.exp(-u * 3.2) + 500, 1.4, 'lp');
    for (let i = 0; i < n; i++) {
      const t = i / R.sr;
      f[i] *= Math.min(1, t / 0.003) * Math.exp(-t / 0.1);
    }
    return fadeEdges(normalize(removeDC(f), 0.7), 4, 800);
  },
  // ---- jazz ----
  *'r:keys'() {
    const n = len(1.1); // 1.3 s until the Caribbean set; at 1.1 s the note is 17 dB down and faded
    const out = z(n);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / R.sr;
      ph += (TAU * RADIO_REF.keys) / R.sr;
      const idx = 1.3 * Math.exp(-t / 0.09) + 0.15;
      const tine = Math.sin(ph * 4 + 0.4) * 0.12 * Math.exp(-t / 0.05);
      out[i] = (Math.sin(ph + idx * Math.sin(ph)) + tine) * Math.min(1, t / 0.003) * Math.exp(-t / 0.55);
      if (i === n >> 1) yield;
    }
    yield;
    return fadeEdges(normalize(removeDC(out), 0.7), 4, 2500);
  },
  *'r:dbass'() {
    const n = len(0.9);
    const out = z(n);
    const f0 = RADIO_REF.dbass;
    for (let k = 1; k <= 7; k++) {
      const a = 1 / Math.pow(k, 1.35);
      const tau = 0.5 / Math.pow(k, 0.7);
      for (let i = 0; i < n; i++) {
        const t = i / R.sr;
        out[i] += Math.sin(TAU * f0 * k * t) * a * Math.exp(-t / tau);
      }
      yield;
    }
    for (let i = 0; i < n; i++) out[i] *= Math.min(1, i / R.sr / 0.006);
    warm(out, 1.4, 0.15);
    yield* harmonizeParts(out, 100, 0.8, { hi: 600 });
    return fadeEdges(normalize(removeDC(out), 0.8), 4, 2000);
  },
  'r:brush'(rng) {
    const n = len(0.32);
    const w = white(n, rng);
    const out = z(n);
    filter(w, out, biquad('bp', 5200, 0.45), { loop: false });
    for (let i = 0; i < n; i++) {
      const u = i / n;
      out[i] *= Math.sin(Math.PI * Math.pow(u, 0.6)) * (0.6 + 0.4 * Math.sin(u * 14));
    }
    return fadeEdges(normalize(out, 0.5), 32, 400);
  },
  'r:feather'() {
    const n = len(0.18);
    const out = z(n);
    for (let i = 0; i < n; i++) {
      const t = i / R.sr;
      out[i] = Math.sin(TAU * (62 + 30 * Math.exp(-t / 0.03)) * t) * Math.min(1, t / 0.003) * Math.exp(-t / 0.05);
    }
    harmonize(out, 100, 0.8, { hi: 500 });
    return fadeEdges(normalize(removeDC(out), 0.6), 2, 500);
  },
  // ---- beach stations (core/radioseq.js) ----
  // hand drum: a skin tone that drops a little, with a soft slap at the front
  'r:conga'(rng) {
    const n = len(0.22);
    const out = z(n);
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const t = i / R.sr;
      ph += (TAU * RADIO_REF.conga * (1 + 0.18 * Math.exp(-t / 0.012))) / R.sr;
      out[i] = (Math.sin(ph) + 0.35 * Math.sin(ph * 1.59)) * Math.min(1, t / 0.002) * Math.exp(-t / 0.085);
    }
    const slap = z(n);
    addBurst(slap, 0, 0.006, 0.5, rng);
    filter(slap, out, biquad('bp', 1900, 0.9), { add: true, loop: false });
    return fadeEdges(normalize(removeDC(out), 0.7), 2, 500);
  },
  // two wooden sticks: a short, bright knock
  'r:clave'() {
    const n = len(0.06);
    const out = z(n);
    for (let i = 0; i < n; i++) {
      const t = i / R.sr;
      out[i] = (Math.sin(TAU * 1780 * t) + 0.18 * Math.sin(TAU * 2950 * t)) * Math.min(1, t / 0.0008) * Math.exp(-t / 0.014);
    }
    return fadeEdges(normalize(out, 0.5), 1, 200);
  },
  // lead voice: two slightly detuned saws through a closing filter, with a
  // slow wobble that starts late in the note
  'r:lead'() {
    const n = len(0.34);
    const out = z(n);
    for (const d of [-0.004, 0.004]) saw(out, RADIO_REF.lead, 0.5, 0, 5000, d);
    const f = svf(out, z(n), (u) => 2600 * Math.exp(-u * 1.6) + 900, 1.1, 'lp');
    for (let i = 0; i < n; i++) {
      const t = i / R.sr;
      const vib = 1 + 0.12 * Math.min(1, t / 0.2) * Math.sin(TAU * 5.5 * t);
      f[i] *= Math.min(1, t / 0.012) * Math.exp(-t / 0.17) * vib;
    }
    return fadeEdges(normalize(removeDC(f), 0.7), 8, 1200);
  },
  // ---- Florida and Caribbean set (core/radioseq.js) ----
  // steel pan: a tuned note with its octave and twelfth (how a pan is
  // tuned), the fundamental beating a little against a twin, a soft
  // mallet tick at the front; upper partials die first
  *'r:pan'(rng) {
    const n = len(0.7);
    const out = z(n);
    const f0 = RADIO_REF.pan;
    const parts = [[1, 1, 0.62], [1.0035, 0.45, 0.5], [2, 0.55, 0.3], [3, 0.28, 0.16], [4.07, 0.08, 0.06]];
    for (const [m, a, tau] of parts) {
      const w = TAU * f0 * m;
      for (let i = 0; i < n; i++) {
        const t = i / R.sr;
        out[i] += Math.sin(w * t * (1 + 0.004 * Math.exp(-t / 0.02))) * a * Math.exp(-t / tau);
      }
      yield;
    }
    for (let i = 0; i < n; i++) out[i] *= Math.min(1, i / R.sr / 0.004);
    const tick = z(n);
    addBurst(tick, 0, 0.005, 0.25, rng, { attack: 0.0005 });
    filter(tick, out, biquad('bp', 3000, 1.2), { add: true, loop: false });
    return fadeEdges(normalize(removeDC(out), 0.7), 2, 1500);
  },
  // muted guitar chop (the reggae skank and the calypso strum): a plucked
  // string, damped by the palm almost at once, thinned below 250 Hz
  'r:skank'(rng) {
    const n = len(0.16);
    const out = z(n);
    const N = Math.max(2, Math.round(R.sr / RADIO_REF.skank));
    const line = white(N, rng);
    let prev = 0;
    for (let i = 0; i < n; i++) {
      const j = i % N;
      const v = line[j];
      line[j] = 0.5 * (v + prev) * 0.994;
      prev = v;
      const t = i / R.sr;
      out[i] = v * Math.min(1, t / 0.002) * Math.exp(-t / 0.045);
    }
    const f = z(n);
    filter(out, f, biquad('hp', 250, 0.7), { loop: false });
    return fadeEdges(normalize(removeDC(f), 0.7), 2, 400);
  },
  // cowbell: two square-ish tones a little under a sixth apart, bright and short
  'r:bell'() {
    const n = len(0.18);
    const out = z(n);
    for (const f of [562, 845]) {
      for (const [k, a] of [[1, 1], [3, 0.3], [5, 0.12]]) {
        for (let i = 0; i < n; i++) out[i] += Math.sin(TAU * f * k * (i / R.sr)) * a;
      }
    }
    for (let i = 0; i < n; i++) {
      const t = i / R.sr;
      out[i] *= Math.min(1, t / 0.0015) * (0.7 * Math.exp(-t / 0.018) + 0.3 * Math.exp(-t / 0.08));
    }
    return fadeEdges(normalize(removeDC(out), 0.5), 1, 300);
  },
  // rim click (the reggae one drop): a woody knock and a short crack
  'r:rim'(rng) {
    const n = len(0.08);
    const out = z(n);
    for (let i = 0; i < n; i++) {
      const t = i / R.sr;
      out[i] = (Math.sin(TAU * 1650 * t) * Math.exp(-t / 0.008) + 0.6 * Math.sin(TAU * 420 * t) * Math.exp(-t / 0.02)) * Math.min(1, t / 0.0006);
    }
    const crack = z(n);
    addBurst(crack, 0, 0.012, 0.6, rng, { attack: 0.0004 });
    filter(crack, out, biquad('bp', 900, 0.8), { add: true, loop: false });
    return fadeEdges(normalize(removeDC(out), 0.6), 1, 200);
  },
  // tuning static between stations: band-limited hiss with crackle and a
  // falling heterodyne whistle, so a change of station sounds like a radio
  'r:static'(rng) {
    const n = len(0.3);
    const w = white(n, rng);
    const out = z(n);
    filter(w, out, biquad('bp', 2200, 0.5), { loop: false });
    let crackle = 0;
    let ph = 0;
    for (let i = 0; i < n; i++) {
      const u = i / n;
      if (rng.next() < 0.004) crackle = 1;
      crackle *= 0.995;
      ph += (TAU * (2600 - 1700 * u)) / R.sr;
      out[i] = (out[i] * (0.5 + 0.9 * crackle) + 0.12 * Math.sin(ph)) * Math.sin(Math.PI * Math.pow(u, 0.7));
    }
    return fadeEdges(normalize(removeDC(out), 0.6), 16, 400);
  },
  // ---- talk ----
  'r:vocA'(rng) { return vocal('A', rng); },
  'r:vocE'(rng) { return vocal('E', rng); },
  'r:vocO'(rng) { return vocal('O', rng); },
  'r:vocI'(rng) { return vocal('I', rng); },
};

// Samples that are low enough to be made at half rate.
// (the steel pan's partials sit under 2 kHz: half rate holds it, 30 KB saved)
export const RADIO_LOW = ['r:dbass', 'r:feather', 'r:conga', 'r:lead', 'r:pan'];
