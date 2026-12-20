// Extra vehicle and ambience sounds (banks.js registers these):
//   turbo     loop: turbocharger whistle (two inharmonic tones plus air)
//   blowoff   one-shot: the valve dumping boost on lift-off, with flutter
//   shift     one-shot: a gear change clunk through the body
//   birds     loop: daytime song birds, sparse chirps and trills
import { R, TAU, white, removeDC, normalize, fadeEdges, addMode, addBurst, biquad, filter, svf, smoothRandom } from './dsp.js';

const len = (s) => Math.round(s * R.sr);
const z = (n) => new Float32Array(n);
const spec = (n, parts, finish) => ({ sr: R.sr, n, loop: true, parts, post: [], finish });

export const CAR_LOOPS = {
  turbo(rng) {
    const n = R.sr; // 1 s, whole-Hz tones loop
    const m = smoothRandom(n, 9, rng);
    return spec(n, [{ x: white(n, rng), bands: [['bp', 3000, 4, 0.5], ['bp', 5200, 6, 0.25]] }], (out) => {
      for (let i = 0; i < n; i++) {
        const t = i / R.sr;
        out[i] += (Math.sin(TAU * 3100 * t) * 0.5 + Math.sin(TAU * 4650 * t + 0.6) * 0.18 + Math.sin(TAU * 6200 * t + 1.1) * 0.08) * (0.85 + 0.15 * m[i]);
      }
      return normalize(removeDC(out), 0.3);
    });
  },
  *birds(rng) {
    const n = len(4);
    const out = z(n);
    const calls = 9 + Math.floor(rng.next() * 4);
    for (let c = 0; c < calls; c++) {
      const at = Math.floor(rng.next() * n);
      const f0 = 2600 + rng.next() * 2200;
      const kind = rng.next();
      const notes = kind < 0.4 ? 1 : 2 + Math.floor(rng.next() * 5);
      const amp = 0.25 + 0.75 * rng.next() * rng.next();
      let t0 = 0;
      for (let k = 0; k < notes; k++) {
        const L = Math.floor((kind < 0.4 ? 0.12 : 0.04 + rng.next() * 0.03) * R.sr);
        const up = rng.next() < 0.5;
        let ph = 0;
        for (let j = 0; j < L; j++) {
          const u = j / L;
          const f = f0 * (up ? 0.8 + 0.4 * u : 1.2 - 0.45 * u) * (1 + 0.04 * Math.sin(TAU * 40 * j / R.sr));
          ph += (TAU * f) / R.sr;
          out[(at + t0 + j) % n] += Math.sin(ph) * Math.sin(Math.PI * u) * amp;
        }
        t0 += L + Math.floor((0.02 + rng.next() * 0.03) * R.sr);
      }
      if (c % 3 === 2) yield; // a few calls a slice (audio/banks.js)
    }
    yield;
    filter(out, out, biquad('hp', 1800, 0.7), { loop: true });
    return normalize(removeDC(out), 0.6);
  },
};

export const CAR_SHOTS = {
  blowoff(rng) {
    const n = len(0.6);
    const w = white(n, rng);
    for (let i = 0; i < n; i++) {
      const t = i / R.sr;
      // flutter: the valve chattering at about 22 Hz
      const fl = 0.6 + 0.4 * Math.max(0, Math.sin(TAU * 22 * t));
      w[i] *= Math.min(1, t / 0.008) * Math.exp(-t / 0.16) * fl;
    }
    const out = svf(w, z(n), (u) => 3600 - 2200 * u, 1.6, 'bp');
    const hi = z(n);
    filter(w, hi, biquad('hp', 5000, 0.7), { loop: false });
    for (let i = 0; i < n; i++) out[i] += hi[i] * 0.3;
    return fadeEdges(normalize(removeDC(out), 0.8), 8, 800);
  },
  // footsteps (0.58.18, owner: the old ones were clicks): a rubber sole, not
  // a tap. Every attack is a few milliseconds (a 1 ms edge reads as a click),
  // the energy sits low (a dull heel thump and the body's weight), then the
  // toe rolls off a beat later. No bright band at all on the sidewalk.
  stepHard(rng) {
    const out = z(len(0.16));
    const t = z(out.length), u = z(out.length);
    // heel: a soft-edged noise thump, low-passed well under the click band
    addBurst(t, 0, 0.014, 1, rng, { attack: 0.004 });
    filter(t, u, biquad('lp', 1100 + rng.next() * 250, 0.7), { loop: false });
    filter(u, out, biquad('hp', 90, 0.7), { gain: 0.9, add: true, loop: false });
    addMode(out, 0, 80 + rng.next() * 25, 0.03, 0.35); // the weight landing
    // toe roll-off, quieter and a little brighter, 45 to 65 ms later
    t.fill(0); u.fill(0);
    addBurst(t, len(0.045 + rng.next() * 0.02), 0.016, 0.45, rng, { attack: 0.006 });
    filter(t, u, biquad('lp', 1900, 0.7), { loop: false });
    filter(u, out, biquad('hp', 250, 0.7), { add: true, loop: false });
    // a breath of grit under the sole (texture, far below the thump)
    t.fill(0);
    addBurst(t, len(0.003), 0.03, 0.05, rng, { attack: 0.008 });
    filter(t, out, biquad('bp', 2600, 0.8), { add: true, loop: false });
    return fadeEdges(normalize(removeDC(out), 0.55), 8, 600);
  },
  // sand and grass: a slow press and a short crunch of grains
  stepSoft(rng) {
    const out = z(len(0.22));
    const t = z(out.length), u = z(out.length);
    addBurst(t, 0, 0.05, 1, rng, { attack: 0.018 });
    filter(t, u, biquad('lp', 1200, 0.6), { loop: false });
    filter(u, out, biquad('hp', 120, 0.7), { gain: 0.8, add: true, loop: false });
    addMode(out, 0, 70 + rng.next() * 20, 0.035, 0.25);
    t.fill(0);
    for (let k = 0; k < 9; k++) addBurst(t, len(0.01 + rng.next() * 0.09), 0.004, 0.12 + rng.next() * 0.1, rng, { attack: 0.002 });
    filter(t, out, biquad('lp', 2800, 0.7), { add: true, loop: false });
    return fadeEdges(normalize(removeDC(out), 0.45), 12, 600);
  },
  shift(rng) {
    const out = z(len(0.18));
    addMode(out, 0, 180, 0.03, 0.8);
    addMode(out, 0, 520, 0.012, 0.3);
    const b = z(out.length);
    addBurst(b, 0, 0.004, 0.5, rng);
    filter(b, out, biquad('bp', 1400, 1), { add: true, loop: false });
    return fadeEdges(normalize(removeDC(out), 0.7));
  },
};
