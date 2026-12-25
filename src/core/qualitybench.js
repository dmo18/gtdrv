// The first-run benchmark (PLAN_V2 5.3 ST1): for about 3 s behind the title
// the frame times are collected and one graphics quality is picked, only when
// the player has never chosen one. Pure logic: main.js feeds frame times in
// milliseconds (measured by the browser); nothing here reads a clock.
//
//   const bench = createQualityBench();
//   if (bench.push(frameMs)) { const q = bench.result(); ... }

export const BENCH_MS = 3000; // length of the run
export const WARMUP_MS = 500; // shader compiles and the first draws are not counted
export const MIN_FRAMES = 60; // fewer counted frames than this: no verdict, except sustained slowness
export const MIN_SLOW_FRAMES = 20; // a slow device gets fewer frames in 3 s (50 ms: 50, 100 ms: 25)
const MAX_FRAMES = 1024;
const STALL_MS = 250; // a frame this long was a hidden page or a pause, not the load

// Quality values as stored in settings (core/save.js QUALITIES).
export const LOW = 0.75, NORMAL = 1, HIGH = 1.25;

// The setting has never been chosen: neither by the player (the menu sets
// qualityChosen), nor by an earlier benchmark, nor by any move away from Normal.
// A benchmark that moved away from Normal (and the player never chose) is
// measured again at each start (0.13.7): a run spoiled by the start-up work
// (shader compiles, the map raster) left a fast phone on Low, drawn soft.
export function neverChosen(settings) {
  if (!settings || typeof settings !== 'object') return false;
  if (settings.qualityChosen === true) return false;
  if (settings.qualityBenchmarked === true) return settings.quality === LOW || settings.quality === HIGH;
  return settings.quality === undefined || settings.quality === NORMAL;
}

// median and 95th percentile (ms) to a quality. A phone holding 60 fps keeps
// full resolution (Normal); only a phone clearly short of it drops to Low,
// and only a display that is far ahead of 60 fps is offered High.
// Low needs the typical frame to be slow (the median). Until 0.58.78 a slow
// 95th percentile alone (over 45 ms) also gave Low: one frame in twenty held
// up by the work that still runs behind the title (the sound bank, the map
// picture, the loaned car) put the owner's Galaxy S24 Ultra on Low, drawn at
// 720 lines. Stutter is not slowness, and fewer pixels do not cure it; a
// phone whose pixels really are too many is handled while it plays
// (render/adaptres.js), and that can be taken back.
export function pickQuality(medianMs, p95Ms) {
  if (!(medianMs > 0) || !(p95Ms > 0)) return NORMAL;
  if (medianMs > 24) return LOW;
  if (medianMs < 9.5 && p95Ms < 13) return HIGH;
  return NORMAL;
}

export function createQualityBench() {
  const frames = new Float32Array(MAX_FRAMES);
  const sorted = new Float32Array(MAX_FRAMES);
  let n = 0, elapsed = 0, done = false;
  return {
    // One frame time; returns true once the run is over.
    push(ms) {
      if (done) return true;
      if (!(ms > 0) || !Number.isFinite(ms)) return false;
      if (ms > STALL_MS) {
        elapsed += ms; // the clock moves on, the sample is dropped
      } else {
        elapsed += ms;
        if (elapsed > WARMUP_MS && n < MAX_FRAMES) frames[n++] = ms;
      }
      if (elapsed >= BENCH_MS) done = true;
      return done;
    },
    get done() { return done; },
    get frames() { return n; },
    // { quality, median, p95, frames } or null (too few frames to say).
    result() {
      if (n < MIN_SLOW_FRAMES) return null;
      for (let i = 0; i < n; i++) sorted[i] = frames[i];
      const view = sorted.subarray(0, n).sort();
      const median = view[Math.floor(n / 2)];
      const p95 = view[Math.min(n - 1, Math.floor(n * 0.95))];
      // 20 to 59 frames: only a sustained slow run (median over 24 ms; stalls
      // were already dropped) gives a verdict.
      if (n < MIN_FRAMES && !(median > 24)) return null;
      return { quality: pickQuality(median, p95), median, p95, frames: n };
    },
  };
}

// ---- device signals (A2 Any Android phone) ----
// Cheap facts read once at the first start, before any frame is measured:
// device memory in GB (navigator.deviceMemory: 0.25 to 8, missing on some
// browsers), logical cores, the screen in CSS pixels and its pixel ratio.
// They give a ceiling the frame probe can never lift: a 4 GB phone that
// draws an empty title screen fast still must not load the High tier.
// A missing or odd signal sets no limit (the probe decides alone).
//
//   memory 2 GB or less, or 2 cores or fewer, or 4 cores with 4 GB: Low
//   memory 4 GB or less, or 6 cores or fewer, or a screen whose short side
//   is 720 physical pixels or less (High spends on pixels it cannot show): Normal
//   anything else: High
const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
export function deviceCeiling(dev) {
  const d = dev && typeof dev === 'object' ? dev : {};
  const mem = num(d.memory), cores = num(d.cores);
  const w = num(d.width), h = num(d.height), dpr = num(d.dpr) || 1;
  const short = w && h ? Math.min(w, h) * dpr : 0;
  if ((mem && mem <= 2) || (cores && cores <= 2) || (mem && cores && mem <= 4 && cores <= 4)) return LOW;
  if ((mem && mem <= 4) || (cores && cores <= 6) || (short && short <= 720)) return NORMAL;
  return HIGH;
}

// The tier to start on before the probe has run: Normal, or Low on a
// device whose ceiling is Low. Never High unmeasured.
export function startQuality(dev) {
  return Math.min(NORMAL, deviceCeiling(dev));
}

// The automatic choice: the probe's verdict (a quality, or null when the
// run was too short to say) held under the device ceiling.
export function pickTier(dev, probeQuality) {
  const ceil = deviceCeiling(dev);
  const q = probeQuality === LOW || probeQuality === NORMAL || probeQuality === HIGH ? probeQuality : Math.min(NORMAL, ceil);
  return Math.min(q, ceil);
}

// What may be stored BEFORE any frame is measured: a quality, or null for
// "store nothing yet". Only the device signals alone being decisive counts:
// the ceiling is Low (the probe can never lift it), or a stored quality sits
// above the ceiling. Anything else stays unmarked and unset, so a probe cut
// short by an early Play is run again at the next start.
export function preProbeTier(dev, quality) {
  const ceil = deviceCeiling(dev);
  if (ceil === LOW) return LOW;
  if ((quality === NORMAL || quality === HIGH) && quality > ceil) return ceil;
  return null;
}

// A Low that an earlier benchmark stored on a device whose signals allow
// High (8 GB, 8 cores, a dense screen) and that the player never chose: it
// came from the stutter rule above far more likely than from a slow phone.
// Such a page starts on Normal again and is measured afresh; a weaker
// device keeps its Low until its own new measurement says otherwise.
export function distrustLow(settings, dev) {
  const st = settings && typeof settings === 'object' ? settings : {};
  return st.quality === LOW && st.qualityBenchmarked === true && st.qualityChosen !== true && deviceCeiling(dev) === HIGH;
}

// The quality a page starts on, known before the game is built: the stored
// setting, or what the device signals alone store at once (preProbeTier).
// main.js uses it for what is fixed when a mesh is made (the car paint's
// material kind), so a phone that starts on Low never compiles the others.
// Owner decision 2026-12-25 ("It must no matter what always start on high
// graphics mode"): every start is on High on every device, unless the
// player picked a level in Settings (qualityChosen), which is kept. No
// probe and no device signal lowers the start any more; a phone that
// cannot hold High sheds detail while it plays (render/adaptres.js), and
// that is taken back. The probe and the device ceiling above stay as pure
// functions (tests, and the report's device line) but choose nothing.
// One fact is the exception (0.58.87, the Android emulators of the Play
// Lab: 102 s to a title that could not answer a tap): a browser that draws
// in software has no graphics chip at all (dev.software, softwareRenderer
// below). It starts on Low; no speed is measured for that.
// Owner decision 2026-12-25 14:34 UTC ("Weak hardware starts lower"): two
// more facts lower the start, again without measuring any speed
// (startCeiling): 2 GB of memory or 2 cores start on Low, 4 GB or 6 cores
// on Normal, every other device on High. A signal the browser does not
// give lowers nothing.
export function startCeiling(dev) {
  const d = dev && typeof dev === 'object' ? dev : {};
  if (d.software === true) return LOW;
  const mem = num(d.memory), cores = num(d.cores);
  if ((mem && mem <= 2) || (cores && cores <= 2)) return LOW;
  if ((mem && mem <= 4) || (cores && cores <= 6)) return NORMAL;
  return HIGH;
}
export function bootQuality(settings, dev) {
  const st = settings && typeof settings === 'object' ? settings : {};
  if (st.qualityChosen !== true) return startCeiling(dev);
  return st.quality === LOW || st.quality === NORMAL || st.quality === HIGH ? st.quality : HIGH;
}

// Puts that start tier into the stored settings; true when they changed
// (the caller saves). A level left by an old benchmark is not a pick.
export function applyStartTier(settings, dev) {
  if (!settings || typeof settings !== 'object') return false;
  const q = bootQuality(settings, dev);
  if (settings.quality === q && (settings.qualityChosen === true || settings.qualityBenchmarked === undefined)) return false;
  settings.quality = q;
  if (settings.qualityChosen !== true) delete settings.qualityBenchmarked;
  return true;
}

// Reads the signals from browser-like objects (both optional).
export function readDevice(nav, win) {
  const n = nav || {}, w = win || {};
  return {
    memory: num(n.deviceMemory), cores: num(n.hardwareConcurrency),
    width: num(w.innerWidth), height: num(w.innerHeight), dpr: num(w.devicePixelRatio) || 1,
  };
}

// True when the WebGL renderer's name says the pictures are drawn by the
// processor (SwiftShader, llvmpipe, softpipe, a "software" rasterizer): a
// fact about the device, not a measurement.
export function softwareRenderer(name) {
  return typeof name === 'string' && /swiftshader|llvmpipe|softpipe|software/i.test(name);
}
