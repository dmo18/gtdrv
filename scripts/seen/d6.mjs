// D6 radio music, seen in the running game: picks, in the phone's Radio app,
// the three music stations, the talk station and Radio off, and measures
// each music station two ways. Live: an AnalyserNode on the station's own
// bus (RMS and peak while it plays, RMS after Radio off). Offline: the same
// samples, notes and levels rendered by an OfflineAudioContext in the page
// (audio.radioRender), from which the beat interval and the strongest bass
// frequency are measured and compared with the sequencer's tempo and bass
// notes. Also read: the music duck gains under a test siren and an
// explosion, the strip hidden on foot, notes stopped when the tab hides.
// Headless Chromium has no ears: this proves sound, tempo and pitch, not
// that the music is good.
import { RADIO_MUSIC, MUSIC_IDS, homeBassHz, trackSeconds } from '../../src/core/radioseq.js';

export const item = 'd6';

const SILENCE = 0.0005; // RMS floor
const RENDER_S = 24;
const START_BAR = 8; // after the intro section

// Runs in the page: beat interval and bass peak of a rendered station.
async function analyse([id, seconds, startBar]) {
  const g = window.__rw;
  const r = await g.audio.radioRender(id, seconds, startBar);
  if (!r) return null;
  const sr = r.buffer.sampleRate;
  const L = r.buffer.getChannelData(0), R = r.buffer.getChannelData(1);
  const n = L.length;
  const x = new Float32Array(n);
  let sum = 0, peak = 0;
  for (let i = 0; i < n; i++) {
    const v = (L[i] + R[i]) * 0.5;
    x[i] = v;
    sum += v * v;
    const a = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    if (a > peak) peak = a;
  }
  // onset strength: rise of the energy in 5 ms hops
  const hop = Math.round(sr * 0.005);
  const m = Math.floor(n / hop);
  const env = new Float32Array(m);
  for (let k = 0; k < m; k++) {
    let e = 0;
    for (let i = k * hop; i < (k + 1) * hop; i++) e += x[i] * x[i];
    env[k] = Math.sqrt(e / hop);
  }
  const on = new Float32Array(m);
  for (let k = 1; k < m; k++) on[k] = Math.max(0, env[k] - env[k - 1]);
  // autocorrelation over lags of 0.40 to 1.00 s (one beat at 60 to 150 BPM)
  const hs = hop / sr;
  const ac = (lag) => {
    let s = 0;
    for (let k = 0; k + lag < m; k++) s += on[k] * on[k + lag];
    return s / (m - lag);
  };
  // a beat repeats at two and four beats too (a sample's own flutter does not)
  const score = (lag) => ac(lag) + ac(2 * lag) + ac(4 * lag);
  let best = 0, bl = 0;
  for (let lag = Math.round(0.4 / hs); lag <= Math.round(1.0 / hs); lag++) {
    const v = score(lag);
    if (v > best) { best = v; bl = lag; }
  }
  // fine position from the four beat peak (a quarter of its lag)
  let b4 = 4 * bl;
  for (let lag = 4 * bl - 3; lag <= 4 * bl + 3; lag++) if (ac(lag) > ac(b4)) b4 = lag;
  bl = b4 / 4;
  const a = ac(b4 - 1), b = ac(b4), c = ac(b4 + 1);
  const off = a - 2 * b + c !== 0 ? (0.5 * (a - c)) / (a - 2 * b + c) : 0;
  const beat = (bl + off / 4) * hs;
  // bass: strongest line from 35 to 110 Hz (the signal averaged down to about 1.1 kHz)
  const dec = Math.round(sr / 1100);
  const dn = Math.floor(n / dec);
  const d = new Float32Array(dn);
  for (let k = 0; k < dn; k++) {
    let s = 0;
    for (let i = 0; i < dec; i++) s += x[k * dec + i];
    d[k] = s / dec;
  }
  const dsr = sr / dec;
  const power = (f) => {
    let re = 0, im = 0;
    const w = (2 * Math.PI * f) / dsr;
    for (let k = 0; k < dn; k++) {
      const h = 0.5 - 0.5 * Math.cos((2 * Math.PI * k) / (dn - 1));
      re += d[k] * h * Math.cos(w * k);
      im += d[k] * h * Math.sin(w * k);
    }
    return re * re + im * im;
  };
  let bf = 0, bp = 0;
  for (let f = 35; f <= 110; f += 0.1) {
    const p = power(f);
    if (p > bp) { bp = p; bf = f; }
  }
  return { rms: Math.sqrt(sum / n), peak, beat, bassHz: bf, tempo: r.tempo, bass: r.bass, track: r.track };
}

// Runs in the page: RMS and peak on the bus of the station on air, polled for `ms`.
async function listen([ms]) {
  const g = window.__rw;
  const bus = g.audio.debug.radio && g.audio.debug.radio.bus;
  const w = window.__d6 || (window.__d6 = {});
  if (bus && w.bus !== bus) {
    w.an = bus.context.createAnalyser();
    w.an.fftSize = 2048;
    bus.connect(w.an);
    w.bus = bus;
    w.data = new Float32Array(2048);
  }
  if (!w.an) return { rms: -1, peak: -1 };
  let sum = 0, cnt = 0, peak = 0;
  const t0 = performance.now();
  while (performance.now() - t0 < ms) {
    w.an.getFloatTimeDomainData(w.data);
    for (let i = 0; i < w.data.length; i++) {
      const v = w.data[i];
      sum += v * v;
      if (Math.abs(v) > peak) peak = Math.abs(v);
    }
    cnt += w.data.length;
    await new Promise((r) => setTimeout(r, 60));
  }
  return { rms: Math.sqrt(sum / cnt), peak };
}

const strip = (page) => page.evaluate(() => {
  const g = window.__rw;
  const s = document.querySelector('.rw-radiocap');
  const r = g.audio.debug.radio || {};
  const b = s.getBoundingClientRect();
  return {
    on: s.classList.contains('rw-on'), name: s.firstChild.textContent, line: s.lastChild.textContent,
    station: g.radio.station, onAir: r.station, track: r.track, buses: r.buses, mode: g.player.mode,
    x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height),
  };
});

export async function run(h) {
  const { page } = h;
  const numbers = {};
  const notes = [];
  const fails = [];
  const need = (ok, what) => { if (!ok) fails.push(what); };
  const wait = (ms) => page.waitForTimeout(ms);

  await h.steps(20, 10);
  let s = await strip(page);
  need(s.mode === 'car' || s.mode === 'boat', 'starts in a car: ' + s.mode);
  need(!s.on && s.station === 'off', 'no strip while the radio is off: ' + JSON.stringify(s));
  await h.shot('strip-off');
  // The phone's Radio app, with real key presses and taps: P opens the phone,
  // a tap opens Radio, a tap picks the station, P puts the phone away.
  const vis = (sel) => page.evaluate((sel) => {
    const b = document.querySelector(sel);
    return !!b && b.getBoundingClientRect().width > 0;
  }, sel);
  const tap = async (id) => {
    const st = `.rw-ph-btn[data-station="${id}"]`;
    await page.keyboard.press('KeyP');
    await page.waitForFunction(() => window.__rw.phone.isOpen(), null, { timeout: 15000 });
    if (!(await vis(st))) await page.click('.rw-ph-app[data-app="radio"]', { timeout: 15000 });
    await page.click(st, { timeout: 15000 });
    await page.keyboard.press('KeyP');
    await page.waitForFunction(() => !window.__rw.phone.isOpen(), null, { timeout: 15000 });
  };

  // the real loop from here: the audio clock runs in real time
  await page.evaluate(() => window.__rw.loop.start());
  // a real tap tunes to the first station
  await tap(MUSIC_IDS[0]);
  // the title's START tap starts the sound in a real game; ?autostart skips the title
  await page.evaluate(() => window.__rw.audio.unlock());
  const t0 = Date.now();
  await page.waitForFunction(() => {
    const d = window.__rw.audio.debug;
    return d.radio && d.radio.ready;
  }, null, { timeout: 280000, polling: 500 });
  numbers.samplesReadyS = +((Date.now() - t0) / 1000).toFixed(1);
  numbers.sampleRate = await page.evaluate(() => window.__rw.audio.debug.sampleRate);

  let lastBus = false;
  for (let i = 0; i < MUSIC_IDS.length; i++) {
    const id = MUSIC_IDS[i];
    const def = RADIO_MUSIC[id];
    if (i > 0) await tap(id);
    await page.waitForFunction((id) => window.__rw.audio.debug.radio.station === id, id, { timeout: 30000 });
    await wait(1500);
    s = await strip(page);
    need(s.station === id && s.onAir === id, `${id}: tuned (${s.station}/${s.onAir})`);
    need(s.on && def.tracks.includes(s.track) && s.line === s.track, `${id}: strip shows the track: "${s.line}" / "${s.track}"`);
    // the strip lies over the steering zone: a touch on it must reach the zone
    const under = await page.evaluate(() => {
      const el = document.querySelector('.rw-radiocap'), b = el.getBoundingClientRect();
      const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      return top === el || el.contains(top) ? 1 : 0;
    });
    numbers[id + '_stripTakesTouch'] = under;
    numbers.stripW = s.w;
    numbers.stripH = s.h;
    need(under === 0, `${id}: the strip takes touches`);
    const live = await page.evaluate(listen, [4000]);
    lastBus = true;
    await page.evaluate(() => window.__rw.loop.stop());
    await h.shot('strip-' + id);
    const a = await page.evaluate(analyse, [id, RENDER_S, START_BAR]);
    await page.evaluate(() => window.__rw.loop.start());
    if (!a) { fails.push(id + ': no offline render'); continue; }
    const beatWant = 60 / def.tempo;
    const written = Object.entries(a.bass).sort((p, q) => q[1] - p[1]);
    const near = written.reduce((best, [hz]) => (Math.abs(+hz - a.bassHz) < Math.abs(best - a.bassHz) ? +hz : best), 1e9);
    numbers[id + '_liveRms'] = +live.rms.toFixed(4);
    numbers[id + '_livePeak'] = +live.peak.toFixed(3);
    numbers[id + '_rms'] = +a.rms.toFixed(4);
    numbers[id + '_peak'] = +a.peak.toFixed(3);
    numbers[id + '_beatS'] = +a.beat.toFixed(4);
    numbers[id + '_beatWantS'] = +beatWant.toFixed(4);
    numbers[id + '_bpm'] = +(60 / a.beat).toFixed(1);
    numbers[id + '_bassHz'] = +a.bassHz.toFixed(1);
    numbers[id + '_bassNearestWrittenHz'] = near;
    numbers[id + '_bassMostWrittenHz'] = +written[0][0];
    numbers[id + '_homeBassHz'] = +homeBassHz(id, 0).toFixed(2);
    numbers[id + '_trackS'] = +trackSeconds(id).toFixed(1);
    notes.push(`${id}: "${s.name}" / "${s.line}", offline track "${a.track}", bass notes written ${written.map(([hz, c]) => hz + ' Hz x' + c).join(', ')}`);
    need(live.rms > 0.003 && live.peak <= 1.5, `${id}: live level ${live.rms}`);
    // the station bus sits before the music bus gain (0.28 by default) and the limiter
    need(a.rms > 0.01 && a.peak < 1.5, `${id}: offline level rms ${a.rms} peak ${a.peak}`);
    need(Math.abs(a.beat - beatWant) < 0.012, `${id}: beat ${a.beat} s, want ${beatWant} s`);
    need(Math.abs(near - a.bassHz) / near < 0.03, `${id}: bass peak ${a.bassHz} Hz is not a written bass note (${near})`);
  }

  // the siren and an explosion push the music down
  await page.evaluate(() => window.__rw.audio.testSiren(true));
  await wait(1500);
  numbers.sirenDuckGain = +(await page.evaluate(() => window.__rw.audio.debug.musicDucks.siren)).toFixed(3);
  await page.evaluate(() => window.__rw.audio.testSiren(false));
  await wait(1200);
  numbers.sirenDuckAfter = +(await page.evaluate(() => window.__rw.audio.debug.musicDucks.siren)).toFixed(3);
  numbers.boomDuckMin = +(await page.evaluate(async () => {
    const g = window.__rw;
    g.events.emit('explosion', { x: g.player.x + 12, z: g.player.z, radius: 8 });
    let lo = 1;
    const t0 = performance.now();
    while (performance.now() - t0 < 1200) {
      lo = Math.min(lo, g.audio.debug.musicDucks.boom);
      await new Promise((r) => setTimeout(r, 30));
    }
    return lo;
  })).toFixed(3);
  need(numbers.sirenDuckGain < 0.7 && numbers.sirenDuckAfter > 0.9, `siren duck ${numbers.sirenDuckGain} then ${numbers.sirenDuckAfter}`);
  need(numbers.boomDuckMin < 0.8, `explosion duck ${numbers.boomDuckMin}`);

  // talk station, then Radio off: the station bus goes silent and is dropped
  await tap('talk');
  await wait(400);
  s = await strip(page);
  need(s.station === 'talk', 'the talk station: ' + s.station);
  await tap('off');
  await wait(2500);
  s = await strip(page);
  const offLive = lastBus ? await page.evaluate(listen, [1500]) : { rms: -1, peak: -1 };
  numbers.off_liveRms = +offLive.rms.toFixed(5);
  numbers.off_buses = s.buses;
  need(s.station === 'off' && s.onAir === 'off' && !s.on, 'Radio off: ' + JSON.stringify(s));
  need(offLive.rms >= 0 && offLive.rms < SILENCE && s.buses === 0, `off: rms ${offLive.rms}, buses ${s.buses}`);

  // tab hidden (faked: headless cannot hide a tab, so document.hidden is
  // overridden and the event sent by hand): waiting notes are stopped and
  // the audio clock is suspended
  const hid = await page.evaluate(async () => {
    const g = window.__rw;
    const nap = (ms) => new Promise((r) => setTimeout(r, ms));
    g.radio.setStation('lounge');
    await nap(2500);
    const before = g.audio.debug.radio.stats.stopped;
    const bars = g.audio.debug.radio.stats.bars;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
    await nap(1200);
    const out = { stopped: g.audio.debug.radio.stats.stopped - before, state: g.audio.output ? g.audio.output.context.state : '?', bars: g.audio.debug.radio.stats.bars - bars };
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
    // the game pauses itself when hidden: resume as the player would
    out.paused = g.paused ? 1 : 0;
    g.paused = false;
    g.events.emit('pause', false);
    await nap(1500);
    out.back = g.audio.output ? g.audio.output.context.state : '?';
    return out;
  });
  numbers.hidden_notesStopped = hid.stopped;
  numbers.hidden_suspended = hid.state === 'suspended' ? 1 : 0;
  numbers.hidden_gamePaused = hid.paused;
  need(hid.stopped > 0 && hid.state === 'suspended' && hid.back === 'running', 'hidden tab: ' + JSON.stringify(hid));

  // on foot: a chosen station does not play and the strip is gone
  const foot = await page.evaluate(async () => {
    const g = window.__rw;
    g.radio.setStation('wave');
    await new Promise((r) => setTimeout(r, 1500));
    const inCar = g.audio.debug.radio.station;
    g.exitVehicle();
    await new Promise((r) => setTimeout(r, 2500));
    const s = document.querySelector('.rw-radiocap');
    return { inCar, mode: g.player.mode, onAir: g.audio.debug.radio.station, buses: g.audio.debug.radio.buses, strip: s.classList.contains('rw-on') ? 1 : 0 };
  });
  numbers.foot_stripShown = foot.strip;
  numbers.foot_buses = foot.buses;
  need(foot.inCar === 'wave' && foot.mode === 'foot' && foot.onAir === 'off' && foot.strip === 0 && foot.buses === 0, 'on foot: ' + JSON.stringify(foot));
  await page.evaluate(() => window.__rw.loop.stop());
  await h.shot('on-foot');

  const st = await page.evaluate(() => {
    const r = window.__rw.audio.debug.radio.stats;
    return { bars: r.bars, maxMs: r.maxMs, avgMs: r.bars ? r.ms / r.bars : 0, maxNotes: r.maxNotes, stopped: r.stopped, tunes: r.tunes };
  });
  await page.evaluate(() => window.__rw.loop.stop());
  numbers.barsScheduled = st.bars;
  numbers.barScheduleAvgMs = +st.avgMs.toFixed(3);
  numbers.barScheduleWorstMs = +st.maxMs.toFixed(3);
  numbers.maxNotesInABar = st.maxNotes;
  numbers.notesStoppedEarly = st.stopped;
  numbers.tunes = st.tunes;
  need(st.stopped > 0, 'no waiting note was ever stopped on a station change');

  if (fails.length) console.log('d6 fails:\n  ' + fails.join('\n  '));
  console.log(notes.join('\n'));
  numbers.failed = fails.length;
  return { numbers, pass: fails.length === 0 };
}
