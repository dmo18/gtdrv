// Flight recorder: an always-on ring of the last seconds of play, one
// sample a drawn frame, in fixed typed arrays (nothing is allocated while
// recording). The pause menu's SEND FEEDBACK card turns it into a short
// text report (formatReport) the player can paste into a chat. Pure: no
// DOM, no three.js, no clock of its own (the caller hands in the times).

/** Event tags, one bit each, kept with the frame they happened in. */
export const TAG = {
  collision: 1, // the player's craft hit something
  respawn: 2, // respawn, travel or any teleport
  tile: 4, // a street tile finished building this frame
  quality: 8, // graphics tier, shed step or pixel ratio changed
  long: 16, // a frame over LONG_MS
  mark: 32, // the player tapped MARK
  prop: 64, // a prop was broken
  mode: 128, // got in or out of a craft
  resume: 256, // first frame after a pause
  spawn: 512, // a car or a person appeared near the player
  shader: 1024, // the renderer built a new shader program (a first-time material)
  upload: 2048, // new geometry or a new texture reached the GPU
};
export const TAG_NAMES = Object.keys(TAG);
export const LONG_MS = 50;
export const SLOW_MS = 33.4;
export const BUSY_MS = 12;
// The longest frames since the start (over TOP_MIN_MS), kept with what was going on.
export const TOP_N = 6;
export const TOP_MIN_MS = 100; // a frame whose own steps took this long was late because of the game's code, not the picture
// Jumps: the drawn car against what its speed asks for between two frames.
export const JUMP_M = 0.3; // 1 ft
export const BACK_M = 0.12;
export const CAM_JUMP_M = 0.45;
import { CONTACT_GAP } from './contact.js';

const QUIET_FRAMES = 20; // after a collision or teleport nothing counts as a jump

const FIELDS = ['ms', 'work', 'moved', 'x', 'z', 'heading', 'speed', 'cx', 'cz', 'car', 'ped'];

/**
 * createFlightRecorder({ seconds, capacity }): `seconds` is the window a
 * report covers, `capacity` the frames kept (2400 holds 20 s at 120 Hz).
 */
export function createFlightRecorder({ seconds = 20, capacity = 2400 } = {}) {
  const n = capacity | 0;
  const rec = {
    seconds,
    capacity: n,
    count: 0, // samples held (up to capacity)
    head: 0, // where the next sample goes
    ms: new Float32Array(n), // length of the drawn frame
    work: new Float32Array(n), // ms the frame's own steps took (0: not measured)
    moved: new Float32Array(n), // simulated seconds the drawn car moved through (0: none)
    steps: new Uint8Array(n), // fixed steps run in the frame
    x: new Float32Array(n), // the craft as drawn
    z: new Float32Array(n),
    heading: new Float32Array(n),
    speed: new Float32Array(n), // m/s
    cx: new Float32Array(n), // camera
    cz: new Float32Array(n),
    calls: new Uint16Array(n),
    tris: new Uint32Array(n),
    programs: new Uint8Array(n),
    car: new Float32Array(n), // nearest other car, m (999: none)
    ped: new Float32Array(n), // nearest person, m
    tags: new Uint16Array(n),
    // The frame's slowest part (a system call, the craft steps or the draw): its name's index in `names` and ms.
    sysIx: new Uint8Array(n),
    sysMs: new Float32Array(n),
    names: [''],
    // The frame being filled: set its fields, then commit().
    // sys, sysMs: the slowest single system call (or the draw) since the frame before.
    next: { ms: 0, work: 0, moved: 0, steps: 0, x: 0, z: 0, heading: 0, speed: 0, cx: 0, cz: 0, calls: 0, tris: 0, programs: 0, car: 999, ped: 999, sys: '', sysMs: 0 },
    pending: 0, // tags waiting for the next commit
    // Since the recorder was made (or reset): plain counters, no buffer.
    total: { frames: 0, ms: 0, slow: 0, long: 0, over100: 0, worst: 0, marks: 0 },
    // The TOP_N longest frames since the start (over TOP_MIN_MS), unordered.
    top: {
      n: 0, ms: new Float32Array(TOP_N), at: new Float32Array(TOP_N), steps: new Uint8Array(TOP_N), work: new Float32Array(TOP_N),
      speed: new Float32Array(TOP_N), x: new Float32Array(TOP_N), z: new Float32Array(TOP_N), tags: new Uint16Array(TOP_N),
      sys: new Array(TOP_N).fill(''), sysMs: new Float32Array(TOP_N),
    },
    /** Tag the frame being recorded (TAG.collision, ...). */
    tag(bit) {
      rec.pending |= bit;
    },
    commit() {
      const i = rec.head, f = rec.next, t = rec.total;
      const ms = f.ms > 0 ? f.ms : 0;
      let tags = rec.pending;
      rec.pending = 0;
      if (ms > LONG_MS) tags |= TAG.long;
      if (tags & TAG.mark) t.marks++;
      rec.ms[i] = ms;
      rec.work[i] = f.work > 0 ? f.work : 0;
      rec.moved[i] = f.moved > 0 ? f.moved : 0;
      rec.steps[i] = f.steps > 255 ? 255 : f.steps;
      rec.x[i] = f.x;
      rec.z[i] = f.z;
      rec.heading[i] = f.heading;
      rec.speed[i] = f.speed;
      rec.cx[i] = f.cx;
      rec.cz[i] = f.cz;
      rec.calls[i] = f.calls > 65535 ? 65535 : f.calls;
      rec.tris[i] = f.tris;
      rec.programs[i] = f.programs > 255 ? 255 : f.programs;
      rec.car[i] = f.car;
      rec.ped[i] = f.ped;
      rec.tags[i] = tags;
      let si = f.sys ? rec.names.indexOf(f.sys) : 0;
      if (si < 0 && rec.names.length < 255) { rec.names.push(f.sys); si = rec.names.length - 1; }
      rec.sysIx[i] = si > 0 ? si : 0;
      rec.sysMs[i] = f.sysMs > 0 ? f.sysMs : 0;
      rec.head = (i + 1) % n;
      if (rec.count < n) rec.count++;
      t.frames++;
      t.ms += ms;
      if (ms > SLOW_MS) t.slow++;
      if (ms > LONG_MS) t.long++;
      if (ms > 100) t.over100++;
      if (ms > t.worst) t.worst = ms;
      if (ms > TOP_MIN_MS) keepTop(rec.top, ms, t.ms - ms, f, tags);
    },
    reset() {
      rec.count = 0;
      rec.head = 0;
      rec.pending = 0;
      const t = rec.total;
      t.frames = t.ms = t.slow = t.long = t.over100 = t.worst = t.marks = 0;
      rec.top.n = 0;
    },
  };
  return rec;
}

// A long frame into the top list: a free slot, else the shortest one kept
// if this one is longer. at: ms played when the frame began.
function keepTop(top, ms, at, f, tags) {
  let k = top.n;
  if (k >= TOP_N) {
    k = 0;
    for (let q = 1; q < TOP_N; q++) if (top.ms[q] < top.ms[k]) k = q;
    if (top.ms[k] >= ms) return;
  } else top.n++;
  top.ms[k] = ms;
  top.at[k] = at;
  top.steps[k] = f.steps > 255 ? 255 : f.steps;
  top.work[k] = f.work > 0 ? f.work : 0;
  top.speed[k] = f.speed;
  top.x[k] = f.x;
  top.z[k] = f.z;
  top.tags[k] = tags;
  top.sys[k] = f.sys || '';
  top.sysMs[k] = f.sysMs > 0 ? f.sysMs : 0;
}

export function tagNames(bits) {
  let s = '';
  for (let k = 0; k < TAG_NAMES.length; k++) if (bits & (1 << k)) s += (s ? ',' : '') + TAG_NAMES[k];
  return s;
}

const angle = (a) => {
  let d = a % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return d;
};

/**
 * The window as numbers (built on a tap, never per frame). Returns
 * { frames, seconds, avgMs, medianMs, p95Ms, worstMs, slow, long, steps: [n0, n1, n2, n3plus],
 *   busy (frames whose steps took over BUSY_MS), calls, tris, programs, speed, nearest, worst: [...], jumps: [...], events: [...], marks: [...] }.
 * Times are seconds before the newest frame (0 is now, larger is earlier).
 */
export function summarize(rec, seconds = rec.seconds) {
  const n = rec.capacity;
  // Walk back from the newest sample until the window is full.
  let frames = 0, span = 0;
  while (frames < rec.count) {
    const i = (rec.head - 1 - frames + 2 * n) % n;
    if (span + rec.ms[i] / 1000 > seconds && frames > 0) break;
    span += rec.ms[i] / 1000;
    frames++;
  }
  const first = (rec.head - frames + 2 * n) % n;
  const at = (k) => (first + k) % n;
  const out = {
    frames, seconds: span, avgMs: 0, medianMs: 0, p95Ms: 0, worstMs: 0, slow: 0, long: 0, busy: 0, steps: [0, 0, 0, 0],
    calls: { max: 0, avg: 0 }, tris: { max: 0, avg: 0 }, programs: 0,
    speed: { avg: 0, max: 0 }, nearest: { car: 999, ped: 999 },
    worst: [], jumps: [], events: [], marks: [],
  };
  if (!frames) return out;
  const sorted = new Float32Array(frames);
  const ago = new Float32Array(frames); // seconds before the newest frame's end
  let t = span, sumCalls = 0, sumTris = 0, sumSpeed = 0, quiet = QUIET_FRAMES, lastTags = 0, lastHit = Infinity;
  for (let k = 0; k < frames; k++) {
    const i = at(k), ms = rec.ms[i], tags = rec.tags[i];
    t -= ms / 1000;
    ago[k] = Math.max(0, t);
    sorted[k] = ms;
    if (ms > SLOW_MS) out.slow++;
    if (ms > LONG_MS) out.long++;
    if (rec.work[i] > BUSY_MS) out.busy++;
    out.steps[Math.min(3, rec.steps[i])]++;
    if (rec.calls[i] > out.calls.max) out.calls.max = rec.calls[i];
    if (rec.tris[i] > out.tris.max) out.tris.max = rec.tris[i];
    if (rec.programs[i] > out.programs) out.programs = rec.programs[i];
    sumCalls += rec.calls[i];
    sumTris += rec.tris[i];
    const sp = Math.abs(rec.speed[i]);
    sumSpeed += sp;
    if (sp > out.speed.max) out.speed.max = sp;
    if (rec.car[i] < out.nearest.car) out.nearest.car = rec.car[i];
    if (rec.ped[i] < out.nearest.ped) out.nearest.ped = rec.ped[i];
    // Events: each tag once per run of frames that carry it; a collision
    // once per contact episode (core/contact.js: frames that touch with
    // gaps under CONTACT_GAP s are one episode, not one event a gap).
    let fresh = tags & ~lastTags & ~TAG.long;
    if (tags & TAG.collision) {
      if (lastHit - t < CONTACT_GAP) fresh &= ~TAG.collision;
      lastHit = t;
    }
    if (fresh) out.events.push({ ago: ago[k], tags: fresh, x: rec.x[i], z: rec.z[i] });
    lastTags = tags;
    if (tags & TAG.mark) out.marks.push({ ago: ago[k], x: rec.x[i], z: rec.z[i], speed: rec.speed[i], worstMs: 0, jumpM: 0 });
    // Jumps: the drawn craft against its speed, and the camera against the craft.
    if (tags & (TAG.collision | TAG.respawn | TAG.mode | TAG.resume)) quiet = 0;
    else quiet++;
    if (k > 0 && quiet > QUIET_FRAMES && rec.moved[i] > 0) {
      const j = at(k - 1);
      const dx = rec.x[i] - rec.x[j], dz = rec.z[i] - rec.z[j];
      const h = rec.heading[j], dir = rec.speed[j] < 0 ? -1 : 1;
      const along = (dx * Math.cos(h) + dz * Math.sin(h)) * dir;
      const want = (Math.abs(rec.speed[i]) + Math.abs(rec.speed[j])) * 0.5 * rec.moved[i];
      const err = along - want;
      const turn = Math.abs(angle(rec.heading[i] - h));
      let kind = '', size = 0;
      if (sp > 3 && along < -BACK_M) { kind = 'back'; size = -along; } else if (Math.abs(err) > JUMP_M && Math.abs(err) > want * 0.5) { kind = err > 0 ? 'ahead' : 'short'; size = Math.abs(err); } else if (turn < 0.03) {
        const g1 = Math.hypot(rec.x[i] - rec.cx[i], rec.z[i] - rec.cz[i]), g0 = Math.hypot(rec.x[j] - rec.cx[j], rec.z[j] - rec.cz[j]);
        if (Math.abs(g1 - g0) > CAM_JUMP_M) { kind = 'camera'; size = Math.abs(g1 - g0); }
      }
      if (kind) out.jumps.push({ ago: ago[k], kind, m: size, speed: rec.speed[i], x: rec.x[i], z: rec.z[i], ms });
    }
  }
  // Each mark: the worst frame and the largest jump in the 2 s before it.
  for (const m of out.marks) {
    for (let k = 0; k < frames; k++) if (ago[k] >= m.ago && ago[k] <= m.ago + 2 && rec.ms[at(k)] > m.worstMs) m.worstMs = rec.ms[at(k)];
    for (const j of out.jumps) if (j.ago >= m.ago && j.ago <= m.ago + 2 && j.m > m.jumpM) m.jumpM = j.m;
  }
  // The ten longest frames, longest first.
  const order = [];
  for (let k = 0; k < frames; k++) order.push(k);
  order.sort((a, b) => rec.ms[at(b)] - rec.ms[at(a)]);
  for (let q = 0; q < Math.min(10, frames); q++) {
    const k = order[q], i = at(k);
    out.worst.push({ ago: ago[k], ms: rec.ms[i], work: rec.work[i], steps: rec.steps[i], speed: rec.speed[i], x: rec.x[i], z: rec.z[i], tags: rec.tags[i], sys: rec.names[rec.sysIx[i]] || '', sysMs: rec.sysMs[i] });
  }
  out.jumps.sort((a, b) => b.m - a.m);
  if (out.jumps.length > 12) out.jumps.length = 12;
  if (out.events.length > 40) out.events.splice(0, out.events.length - 40);
  sorted.sort();
  out.medianMs = sorted[frames >> 1];
  out.p95Ms = sorted[Math.min(frames - 1, Math.floor(frames * 0.95))];
  out.worstMs = sorted[frames - 1];
  out.avgMs = (span * 1000) / frames;
  out.calls.avg = sumCalls / frames;
  out.tris.avg = sumTris / frames;
  out.speed.avg = sumSpeed / frames;
  return out;
}

const MPH = 2.23694, FT = 3.28084;
const r0 = (v) => String(Math.round(v));
const r1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
const k1 = (v) => (v >= 1000 ? r0(v / 1000) + 'k' : r0(v));
const near = (m) => (m >= 999 ? 'none' : r0(m * FT) + ' ft');

/**
 * The report as plain text, short enough to paste into a chat.
 * info: { version, map, width, height, dpr, tier, ratio, shed, ua, mode, settings: {key: value}, errors: [text],
 *   slowsys, load: { titleMs, shadersMs, playMs, programs } (page times in ms) }.
 */
export function formatReport(rec, info = {}, seconds = rec.seconds) {
  const s = summarize(rec, seconds), t = rec.total, L = [];
  L.push(`PALMJACKED FEEDBACK v${info.version || '?'}${info.map ? ' ' + info.map : ''}`);
  L.push(`screen ${r0(info.width || 0)}x${r0(info.height || 0)} at ${info.dpr || 1}x, tier ${info.tier || '?'}${info.ratio ? ' drawn at ' + info.ratio + 'x' : ''}${info.shed ? ', shed ' + info.shed : ''}${info.fps ? ', paced at ' + info.fps + ' a second' : ''}${info.mode ? ', in ' + info.mode : ''}`);
  // Why the picture rate is what it is (core/pacepick.js): the numbers the picker itself goes by.
  if (info.pick) {
    const k = info.pick;
    let line = `rate picker: own work ${r1(k.workMs)} ms and frame ${r1(k.frameMs)} ms (smoothed), late frames ${r0(k.late * 100)}%, stepped down ${k.downs} times`;
    if (k.level > 0) line += `; back up when own work stays under ${r1(k.upUnderMs)} ms for ${r0(k.upNeeds)} s (${r0(k.upHeld)} s so far)${k.holding ? '' : '; not holding this rate'}`;
    else line += `; steps down when frames come late with own work over ${r1(k.downOverMs)} ms`;
    L.push(line);
  }
  if (info.real) L.push(`real look: ${info.real}`);
  if (!s.frames) {
    L.push('no frames recorded yet');
  } else {
    L.push(`last ${r1(s.seconds)} s: ${s.frames} frames, ${r0(1000 / s.avgMs)} fps, frame ms avg ${r1(s.avgMs)} median ${r1(s.medianMs)} p95 ${r1(s.p95Ms)} worst ${r0(s.worstMs)}`);
    L.push(`slow frames: ${s.slow} over 33 ms, ${s.long} over 50 ms, ${s.busy} with steps over ${BUSY_MS} ms; steps per frame 0/1/2/3+: ${s.steps.join('/')}`);
    L.push(`draw calls max ${s.calls.max} avg ${r0(s.calls.avg)}, triangles max ${k1(s.tris.max)} avg ${k1(s.tris.avg)}, programs ${s.programs}`);
    L.push(`speed avg ${r0(s.speed.avg * MPH)} max ${r0(s.speed.max * MPH)} mph; nearest car ${near(s.nearest.car)}, person ${near(s.nearest.ped)}`);
    const head = 'worst frames (s ago, ms, steps, step ms, mph, map x z, tags, slowest part):';
    L.push(head);
    for (const w of s.worst) {
      if (w.ms <= SLOW_MS && L[L.length - 1] !== head) break;
      L.push(` -${r1(w.ago)} ${r0(w.ms)} ${w.steps} ${r0(w.work)} ${r0(Math.abs(w.speed) * MPH)} ${r0(w.x)} ${r0(w.z)} ${tagNames(w.tags) || '-'} ${w.sys ? w.sys + ' ' + r0(w.sysMs) : '-'}`);
    }
    if (s.jumps.length) {
      L.push('jumps (s ago, kind, ft, mph, frame ms, map x z):');
      for (const j of s.jumps) L.push(` -${r1(j.ago)} ${j.kind} ${r1(j.m * FT)} ${r0(Math.abs(j.speed) * MPH)} ${r0(j.ms)} ${r0(j.x)} ${r0(j.z)}`);
    } else L.push('jumps: none');
    if (s.marks.length) {
      L.push('marks (s ago, mph, map x z, worst ms and largest jump ft in the 2 s before):');
      for (const m of s.marks) L.push(` -${r1(m.ago)} ${r0(Math.abs(m.speed) * MPH)} ${r0(m.x)} ${r0(m.z)} ${r0(m.worstMs)} ${r1(m.jumpM * FT)}`);
    } else L.push('marks: none');
    if (s.events.length) {
      let line = 'events:';
      for (const e of s.events) line += ` -${r1(e.ago)} ${tagNames(e.tags)};`;
      L.push(line);
    } else L.push('events: none');
  }
  L.push(`since start: ${r0(t.ms / 1000)} s played, ${t.frames} frames, ${t.slow} over 33 ms, ${t.long} over 50 ms, ${t.over100} over 100 ms, worst ${r0(t.worst)} ms, marks ${t.marks}`);
  if (info.load && info.load.titleMs > 0) {
    const ld = info.load;
    let line = `load: title ready at ${r1(ld.titleMs / 1000)} s`;
    if (ld.shadersMs > 0) line += `, every shader ready at ${r1(ld.shadersMs / 1000)} s`;
    if (ld.playMs >= 0) line += `, Play took ${r0(ld.playMs)} ms`;
    if (ld.programs > 0) line += `, ${ld.programs} programs`;
    L.push(line);
    // The start's parts (main.js): our own code by stage, and the waits, which are not our code running.
    if (ld.boot && ld.boot.stages) {
      const bt = ld.boot, st = Object.entries(bt.stages).filter((x) => x[1] >= 50).map((x) => `${x[0]} ${r1(x[1] / 1000)}`);
      let own = 0;
      for (const k in bt.stages) own += bt.stages[k];
      // The shader warm-up shares the thread with the models' decoding: how much of the wait it was still running.
      const over = bt.modelsFromMs > 0 && ld.shadersMs > 0 ? Math.min(bt.modelsMs, ld.shadersMs - bt.modelsFromMs) : 0;
      const busy = over >= 50 ? ` (shaders still building for ${r1(over / 1000)} of it)` : '';
      const named = bt.scriptMs + bt.cityMs + own + bt.waitMs + bt.modelsMs + bt.firstDrawMs;
      L.push(`load parts (s): script began at ${r1(bt.scriptMs / 1000)}, map ${r1(bt.cityMs / 1000)}, ${st.join(', ')}, waits between stages ${r1(bt.waitMs / 1000)}, waiting for car models ${r1(bt.modelsMs / 1000)}${busy}, first picture ${r1(bt.firstDrawMs / 1000)}, the rest ${r1(Math.max(0, ld.titleMs - named) / 1000)}`);
    }
  }
  if (info.audio) {
    // the output buffer and the underruns heard as stutter (-1: the browser does not count them)
    const a = info.audio;
    const hint = typeof a.hint === 'number' ? `${r0(a.hint * 1000)} ms` : a.hint;
    let line = `audio: ${a.state}, ${a.rate} Hz, asked ${hint}, base ${a.baseMs} ms, output ${a.outMs} ms`;
    line += a.underruns >= 0 ? `, underruns ${a.underruns} (${a.underrunMs} ms)` : ', underruns not counted';
    line += `, loops parked ${a.parked}, woken ${a.woken}`;
    // slow code: twice the buffer was asked; lighter: reverb and oversampling off (systems/audio.js lighten)
    if (a.slowCode) line += ', slow code';
    if (a.light) line += ', lighter sound';
    L.push(line);
  }
  const top = rec.top;
  if (top && top.n) {
    L.push('longest frames since start (s played, ms, steps, step ms, mph, map x z, tags, slowest part):');
    const ks = [];
    for (let k = 0; k < top.n; k++) ks.push(k);
    ks.sort((a, b) => top.ms[b] - top.ms[a]);
    for (const k of ks) {
      const part = top.sys[k] ? `${top.sys[k]} ${r0(top.sysMs[k])}` : '-';
      L.push(` ${r1(top.at[k] / 1000)} ${r0(top.ms[k])} ${top.steps[k]} ${r0(top.work[k])} ${r0(Math.abs(top.speed[k]) * MPH)} ${r0(top.x[k])} ${r0(top.z[k])} ${tagNames(top.tags[k]) || '-'} ${part}`);
    }
  }
  if (info.parts) {
    const q = info.parts;
    L.push(`average frame since start: ${q.ms.toFixed(1)} ms, own work ${q.work.toFixed(1)} ms; largest parts (ms a frame): ${q.top.map((x) => `${x[0]} ${x[1].toFixed(1)}`).join(', ')}`);
    if (q.steps > 0 || q.draw > 0) L.push(`of a frame: steps ${q.steps.toFixed(1)} ms, drawing ${q.draw.toFixed(1)} ms, all named parts ${q.parts.toFixed(1)} ms, in no part ${Math.max(0, q.steps + q.draw - q.parts).toFixed(1)} ms`);
    // Where the final draw goes. Only what the browser can time is given as a number.
    if (q.split) {
      const d = q.split;
      const g = d.gpu === 'timer' ? (d.gpuN > 0 ? `${d.gpuMs.toFixed(1)} ms a draw (GPU timer, ${d.gpuN} draws)` : 'unknown (GPU timer present, no reading yet)') : 'unknown (this browser has no GPU timer)';
      L.push(`of the final draw, JavaScript time (ms a frame): shadow pass ${d.shadows.toFixed(1)}, picture ${d.picture.toFixed(1)}, final effects ${d.effects.toFixed(1)}; GPU time: ${g}`);
      L.push(`outside the game's JavaScript: ${Math.max(0, q.ms - q.work).toFixed(1)} ms a frame (browser, graphics driver, GPU and the wait for the screen together; the browser cannot split these)`);
    }
  }
  if (info.slowsys) {
    const q = info.slowsys;
    const when = q.allTitle ? 'behind the title' : `at ${r0(q.allAt / 1000)} s played`;
    L.push(`slowest part (one call): ${q.name || '?'} ${r1(q.ms)} ms in the last ${r0(rec.seconds)} s; since start ${q.allName || '?'} ${r1(q.allMs)} ms ${when}`);
  }
  if (info.settings) {
    let line = 'settings:';
    for (const k of Object.keys(info.settings).sort()) {
      const v = info.settings[k];
      if (v === null || v === undefined || typeof v === 'object' || typeof v === 'function') continue;
      line += ` ${k}=${typeof v === 'number' ? Math.round(v * 100) / 100 : v}`;
    }
    L.push(line);
  }
  if (info.errors && info.errors.length) L.push('errors: ' + info.errors.slice(0, 5).join(' | '));
  if (info.ua) L.push('browser: ' + info.ua);
  if (info.cpu) L.push('processor: ' + info.cpu);
  return L.join('\n');
}
// Keep the field list honest for tests (every Float32 field exists on a recorder).
export const FLOAT_FIELDS = FIELDS;
