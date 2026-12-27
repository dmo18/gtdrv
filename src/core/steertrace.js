// Steering trace (owner 2026-12-25, "steering and response especially at
// higher speeds needs work"; a dozen rounds of steering changes were judged
// from words alone): the last seconds of the player's steering in a car,
// one sample a simulation step, for the SEND FEEDBACK report. It says what
// the thumb did and what the car did with it, by speed: how much of the
// wheel was used, how often it sat at the stop, how often the thumb swung
// from one side to the other (over-correcting), how hard the car turned,
// and the last seconds as a short series. Pure: typed arrays, no DOM, no
// three.js, no clock; nothing is allocated while recording.
const MPH = 2.23694, G = 9.81, DEG = 180 / Math.PI;

/** Speed bands of the summary (mph, lower edges). */
export const BANDS = [0, 40, 70];
export const BAND_NAMES = ['under 40 mph', '40 to 70 mph', 'over 70 mph'];
export const USE_MIN = 0.05; // the thumb is steering past this share of the wheel
export const FULL_MIN = 0.95; // at the stop
export const SWING_MIN = 0.15; // a swing is the input going from past this on one side to past it on the other
export const SWING_S = 0.6; // within this time: a correction of a correction, not two turns
export const SERIES_S = 6; // the series at the end covers this long
export const SERIES_HZ = 5;

const bandOf = (mph) => (mph >= BANDS[2] ? 2 : mph >= BANDS[1] ? 1 : 0);

/** createSteerTrace({ seconds, hz }): a ring of `seconds` of steps at `hz` a second. */
export function createSteerTrace({ seconds = 20, hz = 60 } = {}) {
  const n = Math.max(1, Math.round(seconds * hz));
  const t = {
    n, hz, count: 0, head: 0,
    input: new Float32Array(n), // the thumb, -1..1, as the car gets it
    steer: new Float32Array(n), // the car's steering after its speed curve and rate (share of lock)
    yaw: new Float32Array(n), // rad/s
    speed: new Float32Array(n), // m/s, along the car
    slide: new Float32Array(n), // rad, the asked slide (handbrake or power slide)
    /** One step: the steer input and the player's car (skipped with no car). */
    step(input, v) {
      if (!v) return;
      const i = t.head;
      t.input[i] = Number.isFinite(input) ? input : 0;
      t.steer[i] = Number.isFinite(v.steer) ? v.steer : 0;
      t.yaw[i] = Number.isFinite(v.yawRate) ? v.yawRate : 0;
      t.speed[i] = Number.isFinite(v.speed) ? v.speed : 0;
      t.slide[i] = Number.isFinite(v.slide) ? v.slide : 0;
      t.head = (i + 1) % n;
      if (t.count < n) t.count++;
    },
    clear() { t.count = 0; t.head = 0; },
  };
  return t;
}

/**
 * The trace as numbers: per speed band { s, used, mean, full, swings, g, slide }
 * (seconds in the band, share of them steering, the mean share of the wheel
 * while steering, share at the stop, swings a minute, the hardest turn in g,
 * share of the time sliding) and the series of the last SERIES_S seconds.
 */
export function summarizeSteer(t) {
  const bands = BANDS.map(() => ({ s: 0, used: 0, mean: 0, full: 0, swings: 0, g: 0, slide: 0 }));
  const series = [];
  const dt = 1 / t.hz, start = (t.head - t.count + t.n) % t.n;
  let side = 0, sideAt = -1; // the last side the thumb was clearly on, and the step it left it
  const every = Math.max(1, Math.round(t.hz / SERIES_HZ)), from = t.count - Math.round(SERIES_S * t.hz);
  for (let k = 0; k < t.count; k++) {
    const i = (start + k) % t.n;
    const x = t.input[i], ax = x < 0 ? -x : x, u = t.speed[i], mph = (u < 0 ? -u : u) * MPH;
    const b = bands[bandOf(mph)];
    b.s += dt;
    if (ax > USE_MIN) { b.used += dt; b.mean += ax * dt; }
    if (ax >= FULL_MIN) b.full += dt;
    const g = Math.abs(t.yaw[i] * u) / G;
    if (g > b.g) b.g = g;
    if (t.slide[i] !== 0) b.slide += dt;
    const now = x > SWING_MIN ? 1 : x < -SWING_MIN ? -1 : 0;
    if (now !== 0) {
      if (side !== 0 && now !== side && (k - sideAt) * dt <= SWING_S) b.swings++;
      side = now;
      sideAt = k;
    }
    if (k >= from && (k - Math.max(0, from)) % every === 0) series.push([Math.round(mph), Math.round(x * 100), Math.round(t.yaw[i] * DEG)]);
  }
  for (const b of bands) {
    b.mean = b.used > 0 ? b.mean / b.used : 0;
    b.swings = b.s > 0 ? b.swings * 60 / b.s : 0;
    b.full = b.s > 0 ? b.full / b.s : 0;
    b.slide = b.s > 0 ? b.slide / b.s : 0;
    b.used = b.s > 0 ? b.used / b.s : 0;
  }
  return { seconds: t.count * dt, bands, series };
}

const pc = (x) => Math.round(x * 100) + '%';

const STYLE_WORDS = ['not known yet', 'slides the thumb', 'turns the wheel'];
/** One line on how the wheel read the thumb (ui/wheel.js createDragSteer: stats and style); '' without strokes. */
export function formatWheelRead(w) {
  const st = w && w.stats;
  if (!st || !(st.strokes > 0)) return '';
  return ` wheel strokes since start: ${st.strokes} (${st.low} begun below the wheel's center), read as a turn ${st.turns}, as a slide ${st.slides}, held until clear ${st.held}, style changes ${st.switches}; the player ${STYLE_WORDS[w.style] || STYLE_WORDS[0]}`;
}

/** The report's lines (no trailing newline); '' with nothing recorded. `wheel`: the wheel tracker, for its line. */
export function formatSteer(t, wheel = null) {
  if (!t || t.count === 0) return '';
  const s = summarizeSteer(t);
  const lines = [`steering, last ${Math.round(s.seconds)} s in a car (wheel = share of the thumb's full travel):`];
  for (let i = 0; i < s.bands.length; i++) {
    const b = s.bands[i];
    if (b.s < 0.5) continue;
    lines.push(` ${BAND_NAMES[i]}: ${b.s.toFixed(1)} s, steering ${pc(b.used)} of it, wheel avg ${pc(b.mean)}, at the stop ${pc(b.full)}, swings ${Math.round(b.swings)} a min, hardest turn ${b.g.toFixed(1)} g, sliding ${pc(b.slide)}`);
  }
  if (s.series.length) lines.push(` last ${SERIES_S} s, ${SERIES_HZ} a second (mph wheel% turn deg/s): ` + s.series.map((r) => r.join(' ')).join(', '));
  const wl = formatWheelRead(wheel);
  if (wl) lines.push(wl);
  return lines.join('\n');
}
