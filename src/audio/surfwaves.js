// The sea, one wave at a time (pure, no Web Audio). The old surf was one
// 5.5 s loop with two fixed waves: the same pair, forever. Here every wave
// is drawn fresh: when it comes, how big it is, how long it takes to break
// and run out, how bright its crash is and where it lands along the beach.
// Waves come in sets, as on a real shore: a slow swell makes some minutes
// calm and others busy. The audio system shapes plain sea noise with these
// numbers (systems/audio.js surfWave). Seeded; nothing allocated per wave.
import { createWander } from './wander.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function createSurf(rng) {
  const swell = createWander(rng, { rate: 0.12, spread: 1 });
  const w = { gap: 3, size: 0.6, rise: 0.8, fall: 1.4, bright: 2200, pan: 0, rate: 1, foam: 0.5 };
  let twin = false;
  return {
    // rough 0..1: how hard the wind blows (bigger, closer waves).
    // Returns the same object each call: read it before the next call.
    next(rough = 0) {
      const r = clamp(rough, 0, 1);
      let s = 0;
      // the swell moves on by about the length of a gap
      for (let k = 0; k < 16; k++) s = swell.step(0.25);
      const set = 0.5 + 0.5 * s; // 0 calm .. 1 a big set
      const u = rng.next();
      w.size = clamp(0.3 + 0.45 * set + 0.35 * u * u + 0.3 * r, 0.25, 1.25);
      w.rise = 0.45 + 0.9 * rng.next() * (0.6 + 0.4 * w.size);
      w.fall = 0.8 + 1.5 * w.size * (0.6 + 0.4 * rng.next());
      w.bright = 1300 + 1900 * rng.next() * (0.5 + 0.5 * w.size);
      w.pan = rng.next() * 1.7 - 0.85;
      w.rate = 0.6 + 0.65 * rng.next();
      w.foam = 0.25 + 0.75 * rng.next();
      // now and then two waves close together, never three
      const pair = !twin && rng.next() < 0.22;
      twin = pair;
      w.gap = pair ? 0.8 + 0.7 * rng.next() : Math.max(1.6, (2.4 + 5.2 * rng.next()) * (1 - 0.3 * set) * (1 - 0.3 * r));
      return w;
    },
  };
}
