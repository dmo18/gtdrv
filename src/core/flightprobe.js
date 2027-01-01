// Feeds the flight recorder (core/flightrec.js) from the running game: one
// sample a drawn frame while play runs (not while paused or behind the
// title), event tags from the game's events, and the report text for the
// SEND FEEDBACK card. Reads the game only; nothing here changes the
// simulation, and nothing is allocated per frame. No DOM, no three.js.
import { createFlightRecorder, formatReport, summarize, TAG } from './flightrec.js';

import { flagSnapshot, flagText, vehicleSnapshot } from './runreport.js';
import { createSteerTrace, formatSteer } from './steertrace.js';

const SCAN_EVERY = 3; // frames between scans for the nearest car and person
export const SAMPLE_EVERY = 4; // drawn frames between timed ones (the system timers)
const TELEPORT_M = 30;

export function createFlightProbe(game, opts = {}) {
  const rec = createFlightRecorder(opts);
  const steer = createSteerTrace({ seconds: rec.seconds });
  const ev = game.events;
  let steps = 0, frame = 0, wasPaused = false;
  let lastX = 0, lastZ = 0, have = false;
  let lastQuality = -1, lastRatio = -1, lastShed = -1, lastBuilt = -1, lastProgs = -1, lastHeld = -1;
  let nearCar = 999, nearPed = 999;
  let contact = null;
  const mine = (v) => !!v && v === game.player.vehicle;
  if (ev && ev.on) {
    ev.on('vehicleImpact', (v) => { if (mine(v)) rec.tag(TAG.collision); });
    ev.on('vehicleCrash', (a, b) => {
      if (!mine(a) && !mine(b)) return;
      rec.tag(TAG.collision);
      const other = mine(a) ? b : a;
      if (other && (contact?.other !== other || rec.total.ms - contact.ms > 1000)) {
        contact = { ms: rec.total.ms, other, hit: vehicleSnapshot(other) };
      }
    });
    ev.on('respawn', () => rec.tag(TAG.respawn));
    ev.on('propBreak', () => rec.tag(TAG.prop));
    ev.on('mode', () => rec.tag(TAG.mode));
  }

  // The slowest single call of any system (its fixedUpdate or always): since
  // the start, and within about the recorder's window. A diagnostic clock
  // only; the wrappers allocate nothing per call and never change a result.
  const now = opts.now || (typeof performance !== 'undefined' ? () => performance.now() : null);
  // The system timers run on one drawn frame in SAMPLE_EVERY (opts.sampleEvery;
  // 1 times every frame, as the benches may ask): always on, their clock
  // reads were about 3.5% of the game's main-thread time (frame breakdown,
  // scripts/feel-bench.mjs). The parts average counts only sampled frames.
  const every = Math.max(1, (opts.sampleEvery | 0) || SAMPLE_EVERY);
  let sampling = true;
  const slow = { name: '', ms: 0, at: 0, allName: '', allMs: 0, allAt: 0, allTitle: false };
  // The slowest call since the last recorded frame (goes with that frame).
  let frameName = '', frameMs = 0;
  let timed = 0;
  // Where a played frame's time goes, on average since the start: each
  // part's (a system's step, its drawing, the final draw) time summed over
  // played frames. Indexes are handed out when a system is wrapped, never
  // per frame; `cur` holds the frame in progress, kept only if it was played.
  const PARTS = 96;
  const partName = ['final draw'], partSum = new Float64Array(PARTS), cur = new Float64Array(PARTS);
  const avg = { frames: 0, partFrames: 0, ms: 0, work: 0, steps: 0, draw: 0 };
  // The whole of a sampled frame's steps and of its drawing (game.js
  // loopStep and loopRender), so the report can say how much of a frame no
  // part accounts for.
  let curSteps = 0, curDraw = 0;
  // The final draw split in three (render/graphics.js): the shadow pass,
  // the picture, the final effects, JavaScript time on sampled frames. And the
  // GPU's own time for a whole draw, where the browser has a timer for it
  // (EXT_disjoint_timer_query_webgl2; most phone browsers have none): 'unknown' otherwise.
  const curSplit = new Float64Array(3), splitSum = new Float64Array(3);
  const gpu = { state: 'unknown', ms: 0, n: 0 };
  let splitFrames = 0, curSplitOn = false;
  const partOf = (name) => {
    if (partName.length >= PARTS) return -1;
    partName.push(name);
    return partName.length - 1;
  };
  const titleUp = () => !!(game.titleCam && game.titleCam.active);
  let craftIx = -1;
  function note(name, d, ix = -1) {
    if (ix >= 0) cur[ix] += d;
    const t = rec.total.ms;
    if (d > frameMs) { frameMs = d; frameName = name; }
    if (d > slow.allMs) { slow.allMs = d; slow.allName = name; slow.allAt = t; slow.allTitle = titleUp(); }
    if (d > slow.ms || t - slow.at > rec.seconds * 1000) { slow.ms = d; slow.name = name; slow.at = t; }
  }
  function timeSystems() {
    const list = game.systems;
    if (!now || !list || list.length === timed) return;
    timed = list.length;
    for (const sys of list) {
      if (!sys || !sys.name || sys.flightTimed) continue;
      sys.flightTimed = true;
      for (const key of ['fixedUpdate', 'always']) {
        const f = sys[key];
        if (typeof f !== 'function') continue;
        const ix = partOf(sys.name);
        sys[key] = function timed(dt) {
          if (!sampling) return f.call(sys, dt);
          const t = now();
          try { return f.call(sys, dt); } finally { note(sys.name, now() - t, ix); }
        };
      }
      // Its drawing work too (named apart: 'traffic draw').
      const r = sys.render;
      if (typeof r === 'function') {
        const label = sys.name + ' draw';
        const ix = partOf(label);
        sys.render = function timedRender(alpha, dt) {
          if (!sampling) return r.call(sys, alpha, dt);
          const t = now();
          try { return r.call(sys, alpha, dt); } finally { note(label, now() - t, ix); }
        };
      }
    }
  }

  function scan(x, z) {
    let best = 1e12;
    const vs = game.vehicles || [], own = game.player.vehicle;
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i];
      if (v === own || v.kind !== 'car') continue;
      const dx = v.x - x, dz = v.z - z, d = dx * dx + dz * dz;
      if (d < best) best = d;
    }
    const car = best < 998 * 998 ? Math.sqrt(best) : 999;
    best = 1e12;
    const slots = game.peds && game.peds.slots ? game.peds.slots : null;
    if (slots) {
      for (let i = 0; i < slots.length; i++) {
        const p = slots[i].ped;
        if (!p || !p.active) continue;
        const dx = p.x - x, dz = p.z - z, d = dx * dx + dz * dz;
        if (d < best) best = d;
      }
    }
    const ped = best < 998 * 998 ? Math.sqrt(best) : 999;
    // Somebody or something that was not near a moment ago: a likely pop-in.
    if ((car < 40 && nearCar - car > 30) || (ped < 25 && nearPed - ped > 15)) rec.tag(TAG.spawn);
    nearCar = car;
    nearPed = ped;
  }

  // The report's "where a frame goes" numbers: frame and own work average,
  // the 12 largest parts and every other of 0.05 ms or more (ms a played
  // frame; the phones' frame is many small parts), the whole of the steps and
  // of the drawing, and the sum of every part. Only when the report is made.
  function partsAverage() {
    const n = avg.frames, pn = avg.partFrames || 1;
    const all = partName.map((name, i) => [name, partSum[i] / pn]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]);
    let sum = 0;
    for (const x of all) sum += x[1];
    const split = splitFrames > 0 ? { shadows: splitSum[0] / splitFrames, picture: splitSum[1] / splitFrames, effects: splitSum[2] / splitFrames, gpu: gpu.state, gpuMs: gpu.n > 0 ? gpu.ms / gpu.n : -1, gpuN: gpu.n } : null;
    return { frames: n, ms: avg.ms / n, work: avg.work / n, top: all.filter((x, i) => i < 12 || x[1] >= 0.05).slice(0, 40), steps: avg.steps / pn, draw: avg.draw / pn, parts: sum, split };
  }

  const flags = [];
  const probe = {
    flags,
    rec,
    /** Every fixed step that ran (not paused). */
    step() {
      steps++;
      // The steering trace (core/steertrace.js): the thumb and the car, each step in a road car.
      const p = game.player, v = p && p.mode === 'car' ? p.vehicle : null;
      if (v && v.kind === 'car' && game.input) steer.step(game.input.steer, v);
    },
    /** The steering trace (tests, the feel scripts). */
    steer,
    /** True while this frame's parts are timed (game.js asks before it reads the clock). */
    get sampling() { return sampling && !!now; },
    /** A part of the frame that no system owns (game.js: the camera, the HUD, the street tiles): its index. */
    part: (name) => partOf(name),
    /** The time since t goes to part ix; returns the clock, for the next lap. */
    lap(ix, t) {
      const t1 = now();
      if (ix >= 0) cur[ix] += t1 - t;
      return t1;
    },
    /** The final draw's JavaScript time on this (sampled) frame: its shadow pass, the picture, the final effects, ms. */
    drawSplit(shadows, picture, effects) {
      curSplit[0] = shadows; curSplit[1] = picture; curSplit[2] = effects; // (the frame's last draw: a warm-up draw before it is not the picture shown)
      curSplitOn = true;
    },
    /** The GPU timer: 'timer' when the browser has one (then ms: one whole draw's GPU time, or omitted), else 'unknown'. */
    gpuTime(state, ms) {
      gpu.state = state;
      if (ms >= 0) { gpu.ms += ms; gpu.n++; }
    },
    /** The whole of this frame's steps (kind 0) or drawing (kind 1), ms. */
    whole(kind, ms) {
      if (kind === 0) curSteps += ms;
      else curDraw += ms;
    },
    /** The slowest system call: { name, ms } of the window, { allName, allMs, allAt } since the start. */
    slowest: () => slow,
    /** Every drawn frame; dt is the frame's length in seconds. */
    frame(dt) {
      timeSystems();
      const paused = !!game.paused || !!(game.titleCam && game.titleCam.active);
      // The craft steps and their contacts this frame (game.js), as one more part: they run outside any system.
      if (game.craftStepMs > 0) {
        if (craftIx < 0) craftIx = partOf('craft steps');
        note('craft steps', game.craftStepMs, craftIx);
        game.craftStepMs = 0;
      }
      // The last final draw (game.js), as one more part.
      if (game.lastDrawMs > frameMs) { frameMs = game.lastDrawMs; frameName = 'final draw'; }
      if (game.lastDrawMs > 0) cur[0] += game.lastDrawMs;
      if (paused) {
        cur.fill(0);
        wasPaused = true;
        steps = 0;
        frameName = '';
        frameMs = 0;
        return;
      }
      const ct = game.camTarget, cam = game.camera, p = game.player;
      const x = ct ? ct.x : p.x, z = ct ? ct.z : p.z;
      if (wasPaused) {
        wasPaused = false;
        rec.tag(TAG.resume);
      }
      if (have && (Math.abs(x - lastX) > TELEPORT_M || Math.abs(z - lastZ) > TELEPORT_M)) rec.tag(TAG.respawn);
      lastX = x;
      lastZ = z;
      have = true;
      if (frame++ % SCAN_EVERY === 0) scan(x, z);
      // Graphics changes and street tiles, read from counters that already exist.
      const gr = game.graphics, rn = game.renderer;
      const ratio = rn && rn.getPixelRatio ? rn.getPixelRatio() : 0;
      const shed = gr && gr.res ? gr.res.shed || 0 : 0;
      if (lastQuality >= 0 && (game.quality !== lastQuality || ratio !== lastRatio || shed !== lastShed)) rec.tag(TAG.quality);
      lastQuality = game.quality;
      lastRatio = ratio;
      lastShed = shed;
      // What the last draw did for the first time (the renderer's own counters):
      // a hitch with one of these tags is a shader build or a GPU upload.
      const inf = rn ? rn.info : null;
      if (inf && inf.memory) {
        const progs = inf.programs ? inf.programs.length : 0, held = inf.memory.geometries + inf.memory.textures;
        if (lastProgs >= 0 && progs > lastProgs) rec.tag(TAG.shader);
        if (lastHeld >= 0 && held > lastHeld) rec.tag(TAG.upload);
        lastProgs = progs;
        lastHeld = held;
      }
      const st = game.cityMesh && game.cityMesh.userData ? game.cityMesh.userData.stream : null;
      if (st && st.stats) {
        if (lastBuilt >= 0 && st.stats.built !== lastBuilt) rec.tag(TAG.tile);
        lastBuilt = st.stats.built;
      }
      const f = rec.next;
      f.ms = dt * 1000;
      // How long this frame's own steps took (a diagnostic only, never read by the game's logic).
      f.work = game.frameStartMs >= 0 && typeof performance !== 'undefined' ? performance.now() - game.frameStartMs : 0;
      f.moved = ct && ct.dt > 0 ? ct.dt : 0;
      f.steps = steps;
      steps = 0;
      f.x = x;
      f.z = z;
      f.heading = ct ? ct.heading : p.heading;
      f.speed = ct ? ct.speed || 0 : 0;
      f.cx = cam ? cam.position.x : x;
      f.cz = cam ? cam.position.z : z;
      const info = rn ? rn.info : null;
      f.calls = gr && gr.calls ? gr.calls : info ? info.render.calls : 0;
      f.tris = gr && gr.triangles ? gr.triangles : info ? info.render.triangles : 0;
      f.programs = info && info.programs ? info.programs.length : 0;
      f.car = nearCar;
      f.ped = nearPed;
      f.sys = frameName;
      f.sysMs = frameMs;
      avg.frames++;
      avg.ms += f.ms;
      avg.work += f.work;
      if (sampling) {
        avg.partFrames++;
        for (let i = 0; i < partName.length; i++) partSum[i] += cur[i];
        avg.steps += curSteps;
        avg.draw += curDraw;
        if (curSplitOn) {
          splitFrames++;
          for (let i = 0; i < 3; i++) splitSum[i] += curSplit[i];
        }
      }
      curSplit.fill(0);
      curSplitOn = false;
      cur.fill(0);
      curSteps = curDraw = 0;
      sampling = frame % every === 0;
      frameName = '';
      frameMs = 0;
      rec.commit();
    },
    /** The player's MARK button: tags this moment. */
    mark() {
      rec.tag(TAG.mark);
      const entry = flagSnapshot(game, rec, flags.length + 1);
      if (contact && rec.total.ms - contact.ms <= 5000) {
        const { ms, hit, other } = contact;
        entry.contact = { ms, hit, now: other.id === hit.id ? vehicleSnapshot(other) : null };
      }
      flags.push(entry);
      return entry;
    },
    /** The window as numbers (core/flightrec.js summarize). */
    summary(seconds) {
      return summarize(rec, seconds || rec.seconds);
    },
    /** The report text. env: { version, width, height, dpr, ua, cpu } (what only the page knows). */
    report(env = {}) {
      const gr = game.graphics;
      const tier = gr && gr.tierNow ? gr.tierNow() : null;
      const errs = game.errors && game.errors.list ? game.errors.list.map((e) => `${e.where}: ${e.message} (x${e.n})`) : [];
      const text = formatReport(rec, {
        version: env.version, width: env.width, height: env.height, dpr: env.dpr, ua: env.ua, cpu: env.cpu,
        map: game.city ? game.city.mapId || game.city.map || '' : '',
        tier: tier ? tier.name : game.quality <= 0.75 ? 'Low' : game.quality > 1 ? 'High' : 'Normal',
        ratio: tier ? Math.round(tier.ratio * 100) / 100 : 0,
        shed: tier ? tier.shed : 0,
        fps: tier ? tier.fps || 0 : 0,
        pick: gr && gr.pickNow ? gr.pickNow() : null, // the rate picker's own numbers (core/pacepick.js describe)
        real: game.realLook && game.realLook.describe ? game.realLook.describe() : '',
        mode: game.player ? game.player.mode : '',
        settings: game.progress ? game.progress.settings : null,
        errors: errs,
        audio: game.audio && game.audio.health ? game.audio.health() : null,
        slowsys: slow.allMs > 0 ? slow : null,
        parts: avg.frames > 0 ? partsAverage() : null,
        load: {
          titleMs: typeof window !== 'undefined' && window.__rwStartMs > 0 ? window.__rwStartMs : 0,
          playMs: game.playTapMs >= 0 ? game.playTapMs : -1,
          shadersMs: gr && gr.warmAt > 0 ? gr.warmAt : 0,
          programs: game.renderer && game.renderer.info && game.renderer.info.programs ? game.renderer.info.programs.length : 0,
          boot: typeof window !== 'undefined' && window.__rwBoot ? window.__rwBoot : null, // main.js: the start's parts
        },
      });
      const st = formatSteer(steer, game.input ? game.input.wheelRead : null);
      const pl = game.playLog && game.playLog.text ? game.playLog.text() : '';
      return text + (st ? '\n' + st : '') + (pl ? '\n\n' + pl : '') + '\n\n' + flagText(flags);
    },
  };
  return probe;
}
