// Street life and feedback sounds (pure synthesis, no Web Audio): people's
// shouts, a crowd murmur, a dog, the reward "ding", a broadband surf bed
// and the helicopter's rotor wash. They have their own seeded generator in
// the bank (banks.js `lifeRng`), so adding one never changes another sound.
//
// Voices are wordless: a buzzing source (the vocal folds) through three
// moving resonances (the mouth), with a little breath. No speech, no
// recordings.
import { R, TAU, svf, white, gauss, normalize, removeDC, fadeEdges, addMode, addBurst, lp1, filter, biquad } from './dsp.js';

const len = (s) => Math.round(s * R.sr);
const z = (n) => new Float32Array(n);
const lerp = (a, b, t) => a + (b - a) * t;

// A vocal-fold pulse train as one period (harmonics fall 9 dB an octave),
// read by phase.
const TBL = 1024;
let foldTable = null;
function folds() {
  if (foldTable) return foldTable;
  const t = z(TBL + 1);
  for (let i = 0; i < TBL; i++) {
    let s = 0;
    for (let k = 1; k <= 28; k++) s += Math.sin((TAU * k * i) / TBL) / Math.pow(k, 1.5);
    t[i] = s;
  }
  t[TBL] = t[0];
  return (foldTable = t);
}

// One syllable, added into `out` at sample `at` (wraps when loop).
//   f0: [start, peak, end] Hz, f1/f2: [start, end] Hz, f3: Hz
//   harsh 0..1: how rough and breathy (a shout is rougher than talk)
function syllable(out, at, dur, f0, f1, f2, f3, amp, rng, { harsh = 0.3, loop = false, peakAt = 0.3, att = 0.02, rel = 0.08 } = {}) {
  const sr = R.sr;
  const L = Math.max(8, Math.round(dur * sr));
  const src = z(L);
  const tb = folds();
  const nz = white(L, rng);
  let ph = rng.next();
  let jit = 0;
  for (let i = 0; i < L; i++) {
    const u = i / L;
    const f = u < peakAt ? lerp(f0[0], f0[1], u / peakAt) : lerp(f0[1], f0[2], (u - peakAt) / (1 - peakAt));
    if ((i & 63) === 0) jit = 0.012 * harsh * gauss(rng);
    ph += (f * (1 + jit)) / sr;
    const x = (ph - Math.floor(ph)) * TBL;
    const k = x | 0;
    const tone = tb[k] + (tb[k + 1] - tb[k]) * (x - k);
    const a = Math.min(1, u * dur / att) * Math.min(1, ((1 - u) * dur) / rel);
    // a rough voice: the folds do not close the same way every cycle
    const rough = 1 + harsh * 0.5 * Math.sin(TAU * ph * 0.5);
    src[i] = (tone * rough + nz[i] * (0.05 + 0.22 * harsh)) * a;
  }
  const tmp = z(L);
  const add = (g) => {
    for (let i = 0; i < L; i++) {
      let j = at + i;
      if (j >= out.length) {
        if (!loop) break;
        j %= out.length;
      }
      out[j] += tmp[i] * g * amp;
    }
  };
  svf(src, tmp, (u) => lerp(f1[0], f1[1], u), 7, 'bp');
  add(1);
  svf(src, tmp, (u) => lerp(f2[0], f2[1], u), 9, 'bp');
  add(0.7);
  if (f3 < sr * 0.11) {
    svf(src, tmp, () => f3, 9, 'bp');
    add(0.3 + 0.3 * harsh);
  }
}

export const LIFE_LOOPS = {
  // Broadband sea noise with no waves in it: the audio system shapes every
  // breaking wave itself (src/audio/surfwaves.js), so none comes twice.
  surf(rng) {
    const n = len(2);
    const out = white(n, rng);
    // a soft tilt toward the low end (a sea, not a hiss)
    const low = z(n);
    filter(out, low, biquad('lp', 500, 0.6), { loop: true });
    for (let i = 0; i < n; i++) out[i] = out[i] * 0.22 + low[i] * 1.6;
    lp1(out, 2600, { loop: true });
    return normalize(removeDC(out), 0.7);
  },
  // The air a rotor throws down: noise that swells and sweeps in tone once
  // per blade pass. Same length as `rotor` (8 passes at 14 Hz), so the two
  // stay in step at any rotor speed.
  rotorwash(rng) {
    const passes = 8;
    const n = Math.round((passes / 14) * R.sr);
    const src = white(n, rng);
    const body = z(n);
    const air = z(n);
    // the tone of the wash rises as a blade comes over and falls behind it
    const sweepAt = (u) => {
      const p = (u * passes) % 1;
      return 380 + 1500 * Math.exp(-Math.pow((p - 0.2) / 0.2, 2));
    };
    // run the swept filter twice round so its state is settled at the seam
    svf(src, air, sweepAt, 1.6, 'bp');
    svf(src, air, sweepAt, 1.6, 'bp');
    filter(src, body, biquad('lp', 260, 0.7), { loop: true });
    const out = z(n);
    for (let i = 0; i < n; i++) {
      const p = ((i / n) * passes) % 1;
      const k = Math.floor((i / n) * passes);
      const beat = (k % 2 ? 0.88 : 1) * Math.exp(-Math.pow((p - 0.2) / 0.24, 2));
      out[i] = air[i] * (0.3 + 0.9 * beat) + body[i] * (0.5 + 1.6 * beat) + src[i] * 0.05 * (0.4 + beat);
    }
    return normalize(removeDC(out), 0.8);
  },
  // People talking somewhere near: many short overlapping syllables, none
  // of them a word.
  *crowd(rng) {
    const n = len(2.2);
    const out = z(n);
    for (let k = 0; k < 70; k++) {
      const woman = rng.next() < 0.5;
      const base = (woman ? 190 : 105) * (1 + 0.35 * rng.next());
      const dur = 0.07 + 0.16 * rng.next();
      const f1 = 320 + 480 * rng.next();
      const f2 = 950 + 1250 * rng.next();
      syllable(out, Math.floor(rng.next() * n), dur,
        [base, base * (1.05 + 0.2 * rng.next()), base * (0.85 + 0.2 * rng.next())],
        [f1, f1 + 200 * (rng.next() - 0.5)], [f2, f2 + 500 * (rng.next() - 0.5)], 2700,
        0.3 + 0.7 * rng.next(), rng, { harsh: 0.15, loop: true, att: 0.02, rel: 0.04 });
      if (k % 6 === 5) yield;
    }
    // the room they stand in: a low hum of far voices under the near ones
    const far = white(n, rng);
    const hum = z(n);
    filter(far, hum, biquad('bp', 420, 1.1), { loop: true });
    filter(far, hum, biquad('bp', 1100, 1.4), { gain: 0.35, add: true, loop: true });
    let p = 0;
    for (let i = 0; i < n; i++) p = Math.max(p, Math.abs(out[i]));
    let q = 0;
    for (let i = 0; i < n; i++) q = Math.max(q, Math.abs(hum[i]));
    for (let i = 0; i < n; i++) out[i] += hum[i] * ((0.16 * p) / (q || 1));
    lp1(out, 2600, { loop: true });
    return normalize(removeDC(out), 0.7);
  },
};

// A shout: an optional breath, then one syllable.
function shout(dur, f0, f1, f2, f3, rng, { breath = 0, harsh = 0.55, peakAt = 0.3 } = {}) {
  const n = len(dur + breath + 0.03);
  const out = z(n);
  if (breath > 0) {
    const h = z(n);
    addBurst(h, 0, breath * 0.6, 0.5, rng, { attack: breath * 0.5 });
    filter(h, out, biquad('bp', f2[0], 2), { gain: 0.5, add: true, loop: false });
  }
  syllable(out, len(breath), dur, f0, f1, f2, f3, 1, rng, { harsh, peakAt, att: 0.015, rel: 0.07 });
  return fadeEdges(normalize(removeDC(out), 0.8), 16, 400);
}

export const LIFE_SHOTS = {
  // "Hey!" (a man)
  yellA: (rng) => shout(0.3, [150, 205, 135], [560, 340], [1750, 2250], 2750, rng, { breath: 0.05 }),
  // "Whoa!" (a woman)
  yellB: (rng) => shout(0.36, [290, 400, 250], [340, 640], [720, 1080], 2800, rng, { peakAt: 0.4 }),
  // "Ah!" (short, startled)
  yellC: (rng) => shout(0.24, [215, 330, 200], [820, 560], [1350, 1000], 2600, rng, { harsh: 0.65, peakAt: 0.2 }),
  // A long cartoon "aaah!" of someone running for it
  scream: (rng) => shout(0.56, [520, 760, 600], [900, 780], [1500, 1350], 3000, rng, { harsh: 0.5, peakAt: 0.25 }),
  // A dog: two barks (played lower for a big dog, higher for a small one)
  bark(rng) {
    const n = len(0.36);
    const out = z(n);
    for (const [t, g] of [[0, 1], [0.19, 0.85]]) {
      syllable(out, len(t), 0.11, [520, 430, 210], [650, 950], [1500, 1900], 2900, g, rng, { harsh: 1, peakAt: 0.15, att: 0.006, rel: 0.05 });
    }
    return fadeEdges(normalize(removeDC(out), 0.8), 8, 300);
  },
  // The reward note: a bright struck bar (E5). The audio system plays it
  // higher with every link of a chain (src/audio/combo.js).
  ding(rng) {
    const n = len(0.34);
    const out = z(n);
    const f = 659.3;
    addMode(out, 0, f, 0.11, 0.7);
    addMode(out, 0, f * 2, 0.07, 0.22);
    addMode(out, 0, f * 3.01, 0.045, 0.2);
    addMode(out, 0, f * 4.16, 0.02, 0.12);
    const c = z(n);
    addBurst(c, 0, 0.0015, 0.35, rng);
    filter(c, out, biquad('hp', 2500, 0.7), { gain: 1, add: true, loop: false });
    return fadeEdges(normalize(out, 0.7), 8, 600);
  },
};

// Half rate: nothing in them above 5 kHz.
export const LIFE_LOW = ['surf', 'crowd'];
