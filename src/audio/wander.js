// Slow, smooth random drift (pure, no Web Audio). Engine loops are 0.64 s
// long; played at a fixed rate the ear hears the same 0.64 s again and
// again. A real engine never holds exactly still: combustion varies a
// little cycle to cycle. A tiny drift of pitch and level (well under a
// semitone and a decibel) breaks that exact repetition.
// Ornstein-Uhlenbeck walk: pulled back to 0, value stays inside -1..1.
// Seeded through the caller's rng; no allocation per step.
export function createWander(rng, { rate = 1.6, spread = 0.9 } = {}) {
  let v = 0;
  let y = 0; // a second, low-passed stage: no steps the ear could hear
  return {
    step(dt) {
      if (!(dt > 0)) return y;
      const d = Math.min(dt, 0.25);
      const noise = (rng.next() * 2 - 1) * spread * Math.sqrt(d * rate * 3);
      v += -v * rate * d + noise;
      if (v > 1) v = 1;
      else if (v < -1) v = -1;
      y += (v - y) * Math.min(1, d * 4);
      return y;
    },
    get value() {
      return y;
    },
  };
}
