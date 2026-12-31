// Audio system. Every sound is synthesised in the browser (no files, no
// network): at unlock a bank of sample buffers is generated a few
// milliseconds at a time (src/audio/banks.js), then everything plays
// from AudioBufferSourceNodes with playbackRate, gains and crossfades.
//
// - Engines: firing-pulse loops at four rpm points with on-load and
//   off-load layers (src/audio/engines.js), crossfaded by rpm/throttle.
// - Tires and road, boat wash and hull slaps, prop/jet/rotor rigs.
// - Impacts, doors, starter, horns, police siren as pooled voices.
// - A generated street impulse response for reverb, ambience beds that
//   follow place, time and weather, and quiet UI sounds.
// - Buses (engine, tires, world, effects, ui) into a gentle compressor
//   and a limiter. Silent no-op until unlock(), and when the browser has
//   no AudioContext. render() never throws.

import { createRng } from '../core/rng.js';
import { inContact } from '../core/contact.js';
import { windGain } from '../core/speedsense.js';
import { createBank, impulse } from '../audio/banks.js';
import { WEAPONS } from '../core/weapons.js';
import { ENGINES, engineFor, isJet, loopCycles, pitchFor, pointsFor } from '../audio/engines.js';
import { categoryLevels, BUS_CATEGORY, radioMix } from '../audio/levels.js';
import { createVoices, MAX_VOICES, MAX_RAW, MAX_SPOTS } from '../audio/voices.js';
import { createComposer } from '../audio/music.js';
import { createRadioPlayer, scheduleBar, renderStation, AHEAD } from '../audio/radioplayer.js';
import { canListen, sanitizeStation } from '../core/radio.js';
import { dopplerFactor, distanceLowpass, travelDelay } from '../audio/spatial.js';
import { createTankRig } from '../audio/tankrig.js'; // tank (task 32)
import { createWander } from '../audio/wander.js';
import { createSurf } from '../audio/surfwaves.js';
import { createCombo, comboSemis, semisRate } from '../audio/combo.js';
import { pickYell, blocksCar, crowdLevel, HORN_ANSWER_R, TALK_R, TALK_SPEED, cheerVoices, newSay, sayPlan, talkGap, voiceRate, nearestVenue, venueLevel, venueLowpass, venueStation } from '../audio/streetlife.js';
import { safetyCurve, bassCurve, BASS_HELPER } from '../audio/master.js';

const HEARING = 70; // meters for crash sounds
const OTHER_RANGE = 70; // meters for other craft engines
const OTHERS = 4;
const UPDATE_EVERY = 1 / 30; // seconds between parameter pushes
// Engine response (0.58.25, owner: delayed audio): how fast the sound
// follows the gearbox rpm and the throttle (per second), and the time
// constant of the pitch and level ramps on the audio thread (seconds).
export const RPM_FOLLOW = 40, LOAD_FOLLOW = 24, ENGINE_TC = 0.022;
// The share of its load an engine keeps while the gearbox changes gear.
export const SHIFT_LOAD = 0.5;
// Playback rate limits of an engine loop, wide enough to be passed nowhere
// between idle and the redline (see engineRig).
const ENGINE_RATE_MIN = 0.05;
const ENGINE_RATE_MAX = 12;
// An idling engine fires lightly; with no load at all it played only the
// overrun (fuel cut) layer, 11 dB under the firing one and with nothing
// over 300 Hz: on a phone speaker the car at the start line was silent
// (drive recording, scripts/audio-drive.mjs). The floor fades out by
// IDLE_BAND of rpm above idle, so a coast at speed is still a fuel cut.
export const IDLE_LOAD = 0.3, IDLE_BAND = 0.12;
// A hit to the player's own car dips its engine for a moment so the crash
// is heard over it: up to HIT_DIP of the level, back with HIT_DIP_TAU (s).
export const HIT_DIP = 0.6, HIT_DIP_TAU = 0.2;
// World ambience on foot against in a vehicle (x1.4 is +2.9 dB).
export const FOOT_WORLD = 1.4;
export function hitDip(strength) {
  return HIT_DIP * clamp(0.35 + strength / 18, 0, 1);
}
// The output buffer: 'balanced' by default (a smaller one crackled on
// Android when a frame ran long). ?audio=interactive asks for the smallest
// the device allows, so the owner can compare the two on a phone.
// Android (0.58.45, D: "sounds lock up and chop"): Chrome makes 'balanced'
// and 'playback' alike there a 20 ms buffer (media/base/audio_latency.cc),
// so a game frame that squeezes the audio thread still underruns it,
// heard as stutter and freezes on every sound. Android asks for
// ANDROID_LATENCY seconds instead; ?audio=balanced restores the old buffer
// for a side-by-side check.
export const ANDROID_LATENCY = 0.05;
export function latencyHintFor(search, ua = '', slow = false) {
  const q = String(search || '');
  if (/(?:^|[?&])audio=interactive(?:&|$)/.test(q)) return 'interactive';
  if (/(?:^|[?&])audio=balanced(?:&|$)/.test(q)) return 'balanced';
  return /Android/i.test(String(ua || '')) ? (slow ? SLOW_LATENCY : ANDROID_LATENCY) : 'balanced';
}
// A phone that runs the game's code slowly (0.58.114, a second phone: 505
// dropouts in 10 minutes at 26 frames a second, one 51 ms buffer each, the
// browser not compiling JavaScript) gets twice the buffer: sound 50 ms
// later, against a tenth of a second of silence about once a second.
export const SLOW_LATENCY = 0.1;
// Whether this browser runs plain arithmetic slowly, asked once when the
// sound starts: a fixed loop, best of three, 0.4 ms where the code is
// compiled and ten times that where it is only interpreted. A device
// reading, not game logic.
export const SLOW_CODE_MS = 2.5;
export function codeSpeedMs(now) {
  const a = new Float64Array(1024);
  let best = Infinity, s = 0;
  for (let r = 0; r < 3; r++) {
    const t = now();
    for (let k = 0; k < 60; k++) for (let i = 0; i < 1024; i++) { a[i] = a[i] * 0.5 + Math.sqrt(i + k) + s * 1e-9; s += a[i]; }
    best = Math.min(best, now() - t);
  }
  return best;
}
// Dropouts the browser counts (AudioContext.playbackStats) before the
// sound is made lighter for the rest of the session: this many new ones
// inside LIGHT_WINDOW seconds. See `lighten`.
export const LIGHT_AFTER = 3;
export const LIGHT_WINDOW = 10;
export function lightDue(newDropouts) {
  return newDropouts >= LIGHT_AFTER;
}
// A parameter move closer than this to the last one sent (0.2 %: 0.02 dB,
// 3 cents) is not sent again; see `set`.
const SET_TOL = 0.002;
const PLACE_EVERY = 0.5; // seconds between place/enclosure probes
const WAVE_MUSIC = 1.4; // music gain during a flow Heat Wave (docs/DESIGN_PLAY.md 3.1: the music gets louder)
const SLICE_MS = 5; // generation budget per slice
// Before the bank can play: bigger slices, because a slice waits for the
// next frame (schedule), so their count (not their length) sets how long
// it takes.
const FIRST_SLICE_MS = 8;

// Default bus levels (the master is set separately). Engines sit under
// the world so the city still reads.
// (A1: music up 3 dB; it sat 6 dB under every effect in the phone check)
// The menu press tick at full volume settings: quiet, well under the click and the chime of the ui bus.
const UI_TAP_LEVEL = 0.07;
// Music from a bar or cafe at its door, on the world bus (the radio in a
// car plays its notes at 1 on the music bus at 0.28).
const VENUE_GAIN = 0.5;
const BUS = { engine: 0.42, tires: 0.5, world: 0.6, effects: 0.75, ui: 0.4, music: 0.28 };
// Inside the car (the Cockpit view): engine, tires and the world outside
// reach the ear through the body, so one shared low-pass closes over them
// and the outside world steps down. Outside views keep it wide open.
export const CABIN = { openHz: 18000, closedHz: 2400, worldIn: 0.7, tau: 0.12 };
const CABIN_BUSES = ['engine', 'tires', 'world'];
const GESTURES = ['touchend', 'pointerup', 'click', 'keydown'];

const URBAN = { downtown: 1, midtown: 0.85, industrial: 0.8, docks: 0.6, residential: 0.45, park: 0.35, beach: 0.3, airfield: 0.25, shore: 0.3 };
const CRICKET = { residential: 1, park: 1, beach: 0.6, airfield: 0.7, shore: 0.5, midtown: 0.25 };

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const fin = (v, d = 0) => (Number.isFinite(v) ? v : d);

function hashId(id) {
  let h = 7;
  const s = String(id == null ? '' : id);
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

// 0 by day, 1 at night, from the clock in hours.
function nightOf(h) {
  if (!Number.isFinite(h)) return 0;
  const d = Math.abs((((h % 24) + 24) % 24) - 12.5);
  return clamp((d - 6) / 1.5, 0, 1);
}

export function createAudio(game) {
  const Ctor = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
  const rng = createRng(0xa0d10);
  let ctx = null;
  let master = null;
  let comp = null;
  let limiter = null;
  let shaper = null;
  const bus = {};
  const send = {};
  let duck = null; // world-bus ducking at speed
  let convolver = null;
  let bassSh = null;
  let slowCode = false; // this browser runs the game's code slowly (codeSpeedMs), read when the sound starts
  let light = false; // the lighter sound is on (lighten)
  let lightAt = 0; // next look at the browser's dropout counter, context seconds
  const drops = new Float64Array(6); // that counter at the last looks, LIGHT_WINDOW seconds in all
  let dropsI = 0;
  let ret = null;
  let bank = null;
  let voices = null;
  let ready = false;
  let muted = false;
  let hidden = typeof document !== 'undefined' && document.hidden === true;
  let wantRunning = true;
  let solo = false; // the Tuning screen's rev preview: only the engine bus is heard over the pause
  let quiet = false; // the game is paused: master gain at 0, the context keeps running
  const vol = { master: 0.8, engine: 1, tires: 1, world: 1, effects: 1, ui: 1, music: 0.6, sfx: 1, ambience: 1, musicOn: true, muteAll: false };
  let musicBus = null; // music -> its own duck -> master
  let musicDuck = null;
  let sirenDuck = null; // music steps back under a close siren (after the explosion duck)
  let bgBus = null; // the background score; the radio takes over from it
  let radioPlayer = null;
  // music from the nearest bar or cafe (audio/streetlife.js): a second
  // player of the radio's stations, quiet and dulled, from the venue's door
  let venuePlayer = null;
  let venueG = null;
  let venueLp = null;
  let venuePan = null;
  let venueOn = false; // tuned and allowed to sound
  let venueId = -1; // the front it plays for
  let venueLvl = 0;
  const venue = { id: -1, x: 0, z: 0, d: Infinity };
  let radioLive = false; // a station is sounding in a car or boat: RADIO_MIX applies
  const rmix = radioMix(false);
  let wantStation = 'off';
  let sirenDuckV = 1;
  let waveOn = false; // a flow Heat Wave (systems/flow.js): the music steps up
  let boomDuck = null; // world ambience ducking under explosions
  let bassIn = null;
  let cabinLp = null; // the inside-the-car filter (CABIN)
  let cabinOn = false;
  let resumeAt = 0;
  const perf = { renderMs: 0, renderN: 0, renderMax: 0, over4: 0, errors: 0, lastError: '', moves: 0 };
  let disposed = false;
  const unsubs = [];
  const gen = { startMs: 0, wallMs: 0, fullMs: 0, cpuMs: 0, lazyMs: 0, maxSliceMs: 0, slices: 0 };

  let acc = 0;
  let placeAcc = PLACE_EVERY;
  let lastUpdate = 0;
  const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  // ---- small node helpers ----
  function gainNode(v, dest) {
    const g = ctx.createGain();
    g.gain.value = v;
    if (dest) g.connect(dest);
    return g;
  }
  function biq(type, f, q, dest) {
    const b = ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    if (dest) b.connect(dest);
    return b;
  }
  function panNode(dest, v = 0) {
    if (!ctx.createStereoPanner) return null;
    const p = ctx.createStereoPanner();
    p.pan.value = v;
    p.connect(dest);
    return p;
  }
  // Every sound's level, pitch and filter is aimed here once a frame, and
  // most frames ask for what the parameter is already heading to (96 % of
  // 2,100 moves a second in a parked car). Each move is a command the
  // sound thread has to take over from the game and then follow sample by
  // sample, so one is only sent when the target really changed (SET_TOL),
  // when it is asked for faster, or when the parameter was moved by
  // something else and did not arrive.
  function set(param, v, now, tc = 0.05) {
    if (!Number.isFinite(v)) return;
    const last = param._to;
    if (last !== undefined && tc >= param._tc && Math.abs(v - last) <= SET_TOL * Math.abs(last) + 1e-4) {
      if (now < param._until) return;
      const d = param.value - v;
      if (!(Math.abs(d) > 2 * SET_TOL * Math.abs(v) + 2e-4)) return;
    }
    param._to = v;
    param._tc = tc;
    param._until = now + 4 * tc;
    param.setTargetAtTime(v, now, tc);
    perf.moves++;
  }
  function buf(name) {
    return bank ? bank.buffers[name] || null : null;
  }
  // A looping source of a bank buffer, started at a random point.
  function loopSrc(name, dest, rate = 1) {
    const b = buf(name);
    if (!b) return null;
    const s = ctx.createBufferSource();
    s.buffer = b;
    s.loop = true;
    s.playbackRate.value = rate;
    s.connect(dest);
    s.start(0, rng.next() * b.duration);
    return s;
  }
  // A persistent loop: source -> [filter] -> gain -> dest.
  function bed(name, dest, { filterType = null, f = 1000, q = 0.7, stereo = false } = {}) {
    const g = gainNode(0, dest);
    const f0 = filterType ? biq(filterType, f, q, g) : null;
    const into = f0 || g;
    const outs = [];
    if (stereo) {
      const l = panNode(into, -0.65);
      const r = panNode(into, 0.65);
      outs.push(l || into, r || into);
    } else {
      outs.push(into);
    }
    const srcs = outs.map((d) => loopSrc(name, d));
    return { name, g, f: f0, outs, srcs, s: srcs[0], quietAt: -1, parked: false };
  }
  // Silent loops are parked (0.58.45, D: "sounds lock up and chop"). A loop
  // keeps the audio thread busy even at zero gain; on a phone about 16 of
  // them (rain on a dry day, boat wash in a car, gravel on the road, the
  // siren with no police near ...) ran all the time. Once a bed has wanted
  // silence for PARK_AFTER seconds (and its gain ramp has settled) its
  // sources stop; the first wish for sound starts them again under a gain
  // that is still near zero, so it fades in as before.
  const PARK_LEVEL = 1e-3;
  const PARK_AFTER = 2;
  const parkStats = { parked: 0, woken: 0 };
  function gateLoops(b, v, now, tc) {
    if (v > PARK_LEVEL) {
      b.quietAt = -1;
      if (b.parked) {
        b.parked = false;
        for (let i = 0; i < b.outs.length; i++) b.srcs[i] = loopSrc(b.name, b.outs[i]);
        b.s = b.srcs[0];
        parkStats.woken++;
      }
      return;
    }
    if (b.parked) return;
    if (b.quietAt < 0) {
      b.quietAt = now;
      return;
    }
    if (now - b.quietAt < Math.max(PARK_AFTER, 6 * tc)) return;
    for (let i = 0; i < b.srcs.length; i++) {
      const x = b.srcs[i];
      if (!x) continue;
      try { x.stop(now); } catch { /* already stopped */ }
      try { x.disconnect(); } catch { /* gone */ }
      b.srcs[i] = null;
    }
    b.s = null;
    b.parked = true;
    parkStats.parked++;
  }
  // Set a bed's level (like set on its gain) and park it while silent.
  function level(b, v, now, tc = 0.05) {
    if (!Number.isFinite(v)) return;
    set(b.g.gain, v, now, tc);
    gateLoops(b, v, now, tc);
  }

  // Stereo pan and distance gain for a world position, from the player.
  const sp = { gain: 1, pan: 0, d: 0, nx: 0, nz: 0 };
  function spatial(x, z, range) {
    const p = game.player;
    const dx = fin(x) - fin(p.x);
    const dz = fin(z) - fin(p.z);
    const d = Math.sqrt(dx * dx + dz * dz);
    const e = game.camera && game.camera.matrixWorld && game.camera.matrixWorld.elements;
    let rx = 1;
    let rz = 0;
    if (e) {
      rx = fin(e[0], 1);
      rz = fin(e[2], 0);
    }
    sp.d = d;
    sp.nx = d > 0.01 ? dx / d : 0;
    sp.nz = d > 0.01 ? dz / d : 0;
    sp.gain = d >= range ? 0 : Math.pow(1 - d / range, 1.6) * Math.min(1, 10 / Math.max(1, d));
    sp.pan = d > 0.5 ? clamp((dx * rx + dz * rz) / d, -1, 1) * 0.8 : 0;
    return sp;
  }
  // Is a wall between the player and the source last given to spatial()?
  function occluded(d) {
    const col = game.collision;
    if (!col || !col.raycast || d < 6) return false;
    const p = game.player;
    return fin(col.raycast(fin(p.x), fin(p.z), sp.nx, sp.nz, d), d) < d - 3;
  }
  function playerVel(out) {
    const v = game.player.mode !== 'foot' ? game.player.vehicle : null;
    out.vx = v ? fin(v.vx) : 0;
    out.vz = v ? fin(v.vz) : 0;
    return out;
  }
  const pvel = { vx: 0, vz: 0 };
  // Doppler factor for a source moving at (vx, vz), with sp filled in.
  function doppler(vx, vz) {
    return dopplerFactor((fin(vx) - pvel.vx) * sp.nx + (fin(vz) - pvel.vz) * sp.nz); // + = receding
  }

  // ---- engine rigs ----
  // An engine loop set: 4 rpm points x (on, off) layers, crossfaded.
  // The loops of one engine are kept in step (0.58.109): two rpm loops
  // play the same note, so their sum depends on where each one is in its
  // engine cycle. Started at chance points, the same gear change read 0 to
  // -10 dB with every control value identical, a hole by luck. Every loop
  // begins on a firing of cylinder one (audio/engines.js), so all start
  // together at their first sample, and `per[i]` is the rate per unit of
  // rpm that gives each loop's real cycle time (its length is rounded to
  // whole samples, which 1 / pts[i] ignores and which let them slip).
  function engineRig(ch, dest, withOff = true) {
    const pts = pointsFor(ch);
    const out = gainNode(0, dest);
    const on = [];
    const off = [];
    const per = [];
    const t0 = ctx.currentTime + 0.03;
    const src = (name, g, rate) => {
      const b = buf(name);
      if (!b) return null;
      const s = ctx.createBufferSource();
      s.buffer = b;
      s.loop = true;
      s.playbackRate.value = rate;
      s.connect(g);
      s.start(t0, 0);
      return s;
    };
    for (let i = 0; i < pts.length; i++) {
      const b = buf(`eng:${ch}:${i}:on`);
      per.push(b ? (ENGINES[ch].red * b.duration) / loopCycles(ch, pts[i]) / 120 : 1 / pts[i]);
      const rate = clamp(pts[0] * per[i], ENGINE_RATE_MIN, ENGINE_RATE_MAX);
      const g1 = gainNode(0, out);
      on.push({ g: g1, s: src(`eng:${ch}:${i}:on`, g1, rate) });
      if (withOff) {
        const g2 = gainNode(0, out);
        off.push({ g: g2, s: src(`eng:${ch}:${i}:off`, g2, rate) });
      }
    }
    return { ch, pts, per, out, on, off, rateAt: -1, rateTc: -1 };
  }
  function setEngine(r, rpm, load, level, mul, now, tc = ENGINE_TC, soften = 0, drift = 0) {
    const pts = r.pts;
    const n = pts.length;
    let i = 0;
    while (i < n - 2 && rpm > pts[i + 1]) i++;
    let x = clamp((rpm - pts[i]) / (pts[i + 1] - pts[i]), 0, 1);
    // Held at one speed, one loop played alone and its 0.64 s came round
    // again and again (D: "at high speed it just starts repeating the same
    // thing"). `soften` pulls the mix toward both neighbors, which play the
    // same note from different loops at different rates, and `drift` moves
    // that mix about, so no stretch of sound comes twice.
    if (soften > 0) x += (clamp(0.5 + 0.38 * drift, 0.08, 0.92) - x) * soften;
    const wA = Math.cos((x * Math.PI) / 2);
    const wB = Math.sin((x * Math.PI) / 2);
    const lOn = r.off.length ? Math.sqrt(clamp(load, 0, 1)) : 1;
    const lOff = r.off.length ? Math.sqrt(1 - clamp(load, 0, 1)) : 0;
    // The rates of all loops move together or not at all, by one decision
    // for the engine (0.1 % of pitch, under 2 cents), never loop by loop:
    // they stay in step only while every loop gets the same moves (see
    // engineRig), so `set` and its own tolerance are not used for them.
    const rr = Math.max(0.02, rpm) * mul;
    const move = !(Math.abs(rr - r.rateAt) <= 0.001 * r.rateAt) || tc !== r.rateTc;
    if (move) {
      r.rateAt = rr;
      r.rateTc = tc;
    }
    for (let j = 0; j < n; j++) {
      const w = j === i ? wA : j === i + 1 ? wB : 0;
      // never held at a limit inside the rev range: a held loop falls out
      // of step with the others (the limits were 0.2 and 3.2, which the
      // idle loop passed at 45 % of the revs and the top loop at idle)
      const rate = clamp(rr * r.per[j], ENGINE_RATE_MIN, ENGINE_RATE_MAX);
      const a = r.on[j];
      if (a.s && move) a.s.playbackRate.setTargetAtTime(rate, now, tc);
      set(a.g.gain, w * lOn, now, tc);
      const b = r.off[j];
      if (b) {
        if (b.s && move) b.s.playbackRate.setTargetAtTime(rate, now, tc);
        set(b.g.gain, w * lOff, now, tc);
      }
    }
    set(r.out.gain, level, now, tc * 1.5);
  }
  // Stop a rig with a short wind-down (engine shutdown).
  function stopSources(list, out, now, windDown) {
    set(out.gain, 0, now, windDown ? 0.25 : 0.06);
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (!s) continue;
      try {
        if (windDown) s.playbackRate.setTargetAtTime(s.playbackRate.value * 0.45, now, 0.35);
        s.stop(now + (windDown ? 1.4 : 0.4));
      } catch {
        /* already stopped */
      }
    }
    const first = list.find((s) => s);
    if (first) {
      first.onended = () => {
        try {
          out.disconnect();
        } catch {
          /* gone */
        }
      };
    }
  }
  function rigSources(r) {
    const list = [];
    if (r.on) for (const a of r.on) list.push(a.s);
    if (r.off) for (const a of r.off) list.push(a.s);
    if (r.srcs) for (const s of r.srcs) list.push(s);
    return list;
  }

  // Simulated revs: from v.rpm/v.gear when the craft has them, else a
  // gearbox model from speed and throttle.
  function inTopGear(st, c, e) {
    const top = (c.spec && c.spec.gears) || e.gears || 5;
    return st.gear >= top;
  }
  // idleLoad: the load an idling engine holds (the player's car: IDLE_LOAD)
  function simRpm(st, c, ch, dt, idleLoad = 0) {
    const e = ENGINES[ch];
    const idle = e.idle / e.red;
    const th = clamp(fin(c.throttle), 0, 1);
    const sp0 = Math.abs(fin(c.speed));
    const maxS = (c.spec && c.spec.maxSpeed) || 40;
    const ratio = sp0 / maxS;
    let target;
    let rate;
    if (Number.isFinite(c.rpm)) {
      target = clamp(c.rpm, 0, 1.05);
      if (Number.isFinite(c.gear) && c.gear !== st.gear) {
        if (st.gear > 0 && c.gear > st.gear) st.shiftT = 0.14;
        st.gear = c.gear;
      }
      // the gearbox reports its own shift: cut the load layer meanwhile
      if (Number.isFinite(c.shiftT) && c.shiftT > 0 && st.shiftT <= 0) st.shiftT = Math.min(0.2, c.shiftT);
      // the gearbox rpm is already smoothed (entities/vehicle.js, 14/s): a
      // second slow filter here made the engine answer the gas late
      rate = RPM_FOLLOW;
    } else if (c.kind === 'car') {
      const G = e.gears || 5;
      const inGear = (g) => (ratio / (Math.pow(g / G, 0.85) * 1.02)) * 0.92 + idle * 0.4;
      let g = st.gear > 0 ? st.gear : 1;
      const upAt = 0.48 + 0.4 * th;
      if (inGear(g) > upAt && g < G) {
        g++;
        st.shiftT = 0.16;
      } else if (g > 1 && inGear(g) < 0.3) {
        g--;
      }
      st.gear = g;
      target = Math.max(idle + th * 0.05, inGear(g));
      if (sp0 < 2.5) target = Math.max(target, idle + th * 0.42 * (1 - sp0 / 5));
      const slip = fin(c.slip);
      if (slip > 0.5 && th > 0.5) target += 0.14 * (slip - 0.5);
      rate = st.shiftT > 0 ? 16 : target > st.rpm ? 3 + 5 * th : 4;
    } else if (c.kind === 'boat') {
      target = idle + (0.84 - idle) * Math.pow(th, 0.8) + ratio * 0.1;
      rate = target > st.rpm ? 2.4 : 1.6;
    } else {
      target = th > 0.02 || ratio > 0.2 ? 0.32 + 0.6 * th + 0.1 * ratio : idle;
      rate = 2;
    }
    if (!Number.isFinite(st.rpm)) st.rpm = idle;
    st.rpm += (clamp(target, 0, 1.08) - st.rpm) * Math.min(1, rate * dt);
    let lt = th > 0.04 ? 0.35 + 0.65 * th : idleLoad * clamp(1 - (st.rpm - idle) / IDLE_BAND, 0, 1);
    // rev limiter: the ignition cuts in and out about 14 times a second.
    // Not in top gear: top speed is the redline of the top gear
    // (entities/vehicle.js), so a car held flat out sat on the limiter for
    // as long as the gas was down, its engine note chopped 14 times a
    // second with a pitch step each time (D, 0.58.73: "at high speeds,
    // sound cracks and freezes a bit"). There the engine holds its note.
    if (c.kind === 'car' && st.rpm > 0.97 && th > 0.5 && !inTopGear(st, c, e)) {
      st.limT += dt;
      if ((st.limT * 14) % 1 < 0.45) {
        lt = 0;
        st.rpm -= 0.035;
      }
      st.limiting = true;
    } else {
      st.limiting = false;
    }
    // A gear change eases the load, it does not cut it (D, 0.58.86: "choppy
    // sound"): at zero load only the overrun layer plays, which a phone
    // speaker barely carries, so every shift was a hole of 13 to 15 dB for
    // 0.16 s in everything heard. The falling revs and the clunk tell the
    // shift; the engine keeps SHIFT_LOAD of its load through it.
    if (st.shiftT > 0) {
      st.shiftT -= dt;
      lt *= SHIFT_LOAD;
    }
    const prev = st.load;
    st.load += (lt - st.load) * Math.min(1, LOAD_FOLLOW * dt);
    if (prev > 0.45 && st.load <= 0.45) st.liftT = st.t;
    st.t += dt;
    return st.rpm;
  }
  const newSim = () => ({ rpm: NaN, gear: 0, shiftT: 0, load: 0, liftT: -9, t: 0, limT: 0, limiting: false });

  // ---- the player's craft ----
  const pv = {
    key: '', craft: null, rig: null, ch: null, sim: newSim(), startT: 0, started: true,
    spool: 0, prevY: 0, prevVy: 0, slapT: 0, popT: 0, offRoad: false, pending: false,
    boost: 0, bovT: 0, lastGear: 0, prevLoad: 0, wander: createWander(createRng(0x5eed58)),
    // a held speed (steady 0..1) and the slow drifts that keep it alive
    steady: 0, lastRpm: 0, mixW: createWander(createRng(0x5eed59), { rate: 0.9 }), gust: createWander(createRng(0x5eed5a), { rate: 0.55 }),
    gust2: createWander(createRng(0x5eed5b), { rate: 0.3 }), heliW: createWander(createRng(0x5eed5c), { rate: 1.2 }),
  };
  let enterT = -9;
  let enterCrank = false;
  let fx = null; // persistent craft loops (tires, wind, wash ...)

  function buildFx() {
    fx = {
      road: bed('road', bus.tires),
      gravel: bed('gravel', bus.tires),
      squeal: bed('squeal', bus.tires),
      wet: bed('wet', bus.tires),
      rush: bed('wind', bus.tires, { filterType: 'bandpass', f: 600, q: 0.6 }),
      wash: bed('wash', bus.tires),
      buffet: bed('buffet', bus.tires),
      scrape: bed('scrape', bus.effects),
      cabin: bed('wind', bus.world, { filterType: 'lowpass', f: 500, q: 0.6 }),
    };
  }

  // Tank (task 32): the 'tracks' rig and the crush crunch, src/audio/tankrig.js.
  const tankRig = createTankRig({
    gainNode, biq, loopSrc, set, bus,
    playAt(name, x, z, range, g, rate) {
      spatial(x, z, range);
      if (sp.gain > 0.01) voices.play(bus.effects, sp.gain * g, sp.pan, (v, t) => v.add(name, t, 1, rate));
    },
  });
  function buildPlayerRig(c) {
    const kind = c.kind;
    if (kind === 'tank') return tankRig.build(c);
    const ch = engineFor(c);
    if (ch) {
      const r = engineRig(ch, bus.engine, true);
      r.kind = 'engine';
      const e = ENGINES[ch];
      if (e.turbo && kind === 'car') {
        r.turboG = gainNode(0, bus.engine);
        r.turboS = loopSrc('turbo', r.turboG, 0.6);
        if (r.turboS) r.off.push({ g: r.turboG, s: r.turboS, extra: true });
      }
      return r;
    }
    if (kind === 'plane') {
      // jet: two turbine whines and a broadband roar
      const out = gainNode(0, bus.engine);
      const tg = gainNode(0.5, out);
      const t2 = gainNode(0.25, out);
      const lp = biq('lowpass', 800, 0.5, null);
      const rg = gainNode(0, out);
      lp.connect(rg);
      const s1 = loopSrc('turbine', tg, 0.6);
      const s2 = loopSrc('turbine', t2, 0.6);
      const s3 = loopSrc('jetroar', lp, 1);
      // 'turbine' engines (fighter): an afterburner roar layer (src/audio/turbine.js).
      const abG = c.spec && c.spec.engine === 'turbine' ? gainNode(0, out) : null;
      const s4 = abG ? loopSrc('abroar', abG, 1) : null;
      return { kind: 'jet', out, tg, t2, lp, rg, abG, srcs: s4 ? [s1, s2, s3, s4] : [s1, s2, s3], s1, s2, s3, s4 };
    }
    if (kind === 'heli') {
      const out = gainNode(0, bus.engine);
      const rotG = gainNode(0, out);
      const tailG = gainNode(0, out);
      const turG = gainNode(0, out);
      const s1 = loopSrc('rotor', rotG, 0.1);
      const s2 = loopSrc('tail', tailG, 0.5);
      const s3 = loopSrc('turbine', turG, 0.4);
      const blades = (c.spec && c.spec.blades) || 2;
      const bladeHz = (blades * (blades > 2 ? 250 : 390)) / 60;
      // 0.58.93 (D: "flying a helicopter doesn't sound realistic"): the
      // rotor was a dry tick with a whine. Now the air it throws down
      // (rotorwash, in step with the blades) and the engine's roar under
      // the whine; both arrive with the later sounds (heliExtras).
      const washG = gainNode(0, out);
      const roarLp = biq('lowpass', 900, 0.5, null);
      const roarG = gainNode(0, out);
      roarLp.connect(roarG);
      const rig = { kind: 'heli', out, rotG, tailG, turG, washG, roarG, roarLp, srcs: [s1, s2, s3], s1, s2, s3, s4: null, s5: null, bladeHz };
      heliExtras(rig);
      return rig;
    }
    return null;
  }

  // The wash starts in step with the blade loop: both are 8 blade passes
  // long and get the same rate, so started at the same point they stay
  // together. (The rotor loop started at a random point: restart it.)
  function heliExtras(r) {
    if (!r.s4 && buf('rotorwash') && buf('rotor')) {
      const rate = r.s1 ? r.s1.playbackRate.value : 0.1;
      if (r.s1) {
        try { r.s1.stop(); r.s1.disconnect(); } catch { /* gone */ }
      }
      const mk = (name, dest) => {
        const s = ctx.createBufferSource();
        s.buffer = buf(name);
        s.loop = true;
        s.playbackRate.value = rate;
        s.connect(dest);
        s.start(0, 0);
        return s;
      };
      r.s1 = mk('rotor', r.rotG);
      r.s4 = mk('rotorwash', r.washG);
      r.srcs[0] = r.s1;
      r.srcs.push(r.s4);
    }
    if (!r.s5 && buf('jetroar')) {
      r.s5 = loopSrc('jetroar', r.roarLp, 0.7);
      if (r.s5) r.srcs.push(r.s5);
    }
  }

  function updatePlayer(now, dt) {
    const p = game.player;
    const rv = revNow();
    const c = rv ? rv.car : p.mode === 'foot' ? null : p.vehicle;
    const inside = !!(c && c.kind === 'car' && game.chase && game.chase.getView && game.chase.getView() === 'Cockpit');
    if (inside !== cabinOn && cabinLp) {
      cabinOn = inside;
      cabinLp.frequency.setTargetAtTime(inside ? CABIN.closedHz : CABIN.openHz, now, CABIN.tau);
      applyBus();
    }
    const key = c && c.spec ? `${c.kind}:${c.spec.id}:${c.id}` : '';
    if (key !== pv.key) {
      if (pv.rig) stopSources(rigSources(pv.rig), pv.rig.out, now, true);
      pv.rig = null;
      pv.key = key;
      pv.craft = c;
      pv.sim = newSim();
      pv.spool = 0;
      pv.prevY = c ? fin(c.y) : 0;
      pv.prevVy = 0;
      pv.pending = !!(c && c.spec);
      if (c && c.spec) {
        pv.ch = engineFor(c);
        const fresh = now - enterT < 0.6;
        pv.startT = fresh && enterCrank ? enterT + 1.55 : now;
        pv.started = !(fresh && enterCrank);
      }
    }
    if (pv.pending && engineReady(pv.ch)) {
      pv.pending = false;
      pv.rig = buildPlayerRig(c);
      if (now > pv.startT) pv.startT = now;
    }
    updateHorn(c, now);
    const r = pv.rig;
    const speed = c ? Math.abs(fin(c.speed)) : 0;
    const maxS = c && c.spec && c.spec.maxSpeed ? c.spec.maxSpeed : 40;
    const th = c ? clamp(fin(c.throttle), 0, 1) : 0;
    // gas during the door-and-crank sequence: the engine catches at once
    // instead of staying silent for the rest of the 1.55 s
    if (!pv.started && th > 0.1 && now > enterT + 0.55 && pv.startT > now) pv.startT = now;

    // engine
    if (r && r.kind === 'engine') {
      let rpm;
      if (rv) {
        // hold to rev (core/tunecam.js): never under this engine's own idle
        const s = pv.sim;
        rpm = s.rpm = Math.max(ENGINES[r.ch].idle / ENGINES[r.ch].red, rv.rpm);
        s.load += (rv.load - s.load) * Math.min(1, LOAD_FOLLOW * dt);
        if (!rv.held && pv.prevLoad > 0.45 && s.load <= 0.45) s.liftT = s.t;
        s.t += dt;
      } else rpm = simRpm(pv.sim, c, r.ch, dt, IDLE_LOAD);
      let level = 0;
      if (now >= pv.startT) {
        if (!pv.started) {
          // the engine catches: a flare above idle
          pv.started = true;
          pv.sim.rpm = rpm + 0.22;
          pop(0.5);
        }
        level = 0.75 * (0.5 + 0.5 * Math.min(1, pv.sim.rpm)) * (0.72 + 0.28 * pv.sim.load) * (rv ? rv.level : 1);
      }
      // 0.58: a slow drift (about +-0.5 % pitch, +-0.4 dB) so the 0.64 s
      // loop never repeats exactly (src/audio/wander.js)
      const wd = pv.wander.step(dt);
      const dip = dipV > 0.01 ? dipV * Math.exp(-(now - dipT) / HIT_DIP_TAU) : 0;
      // how long the revs have held still (about a second to count as held)
      const still = dt > 0 && Math.abs(pv.sim.rpm - pv.lastRpm) / dt < 0.05 && pv.sim.rpm > 0.3;
      pv.lastRpm = pv.sim.rpm;
      pv.steady += ((still ? 1 : 0) - pv.steady) * Math.min(1, dt * (still ? 0.9 : 7));
      const mw = pv.mixW.step(dt);
      const held = pv.steady * pv.steady;
      setEngine(r, pv.sim.rpm, clamp(pv.sim.load - 0.1 * held * (0.5 + 0.5 * mw), 0, 1), level * (1 + 0.045 * wd) * (1 - dip),
        pitchFor(c) * (1 + 0.005 * wd + 0.005 * held * mw), now, ENGINE_TC, 0.7 * held, mw);
      const e = ENGINES[r.ch];
      // turbo: boost builds with load and revs; the valve dumps it on lift
      if (r.turboG) {
        const want = pv.sim.load > 0.5 ? clamp((pv.sim.rpm - 0.25) / 0.6, 0, 1) : 0;
        pv.boost += (want - pv.boost) * Math.min(1, dt * (want > pv.boost ? 1.6 : 6));
        set(r.turboG.gain, level > 0 ? 0.13 * e.turbo * pv.boost * pv.boost : 0, now, 0.05);
        if (r.turboS) set(r.turboS.playbackRate, 0.55 + 0.75 * pv.boost, now, 0.08);
        if (pv.prevLoad > 0.6 && pv.sim.load < 0.35 && pv.boost > 0.4 && now > pv.bovT) {
          voices.raw('blowoff', bus.engine, 0.3 * e.turbo * pv.boost, 0.9 + 0.2 * rng.next());
          pv.bovT = now + 0.6;
        }
      }
      pv.prevLoad = pv.sim.load;
      // a clunk through the body on each upshift
      if (pv.sim.gear > pv.lastGear && pv.lastGear > 0 && level > 0) {
        voices.raw('shift', bus.engine, 0.16, 0.9 + 0.2 * rng.next());
        // the turbo still dumps its boost on an upshift (the load no longer
        // falls far enough in a shift for the lift-off rule above)
        if (r.turboG && pv.boost > 0.4 && now > pv.bovT) {
          voices.raw('blowoff', bus.engine, 0.3 * e.turbo * pv.boost, 0.9 + 0.2 * rng.next());
          pv.bovT = now + 0.6;
        }
      }
      // 0.58: a softer, lower clunk on a downshift off throttle, and a
      // crackle from the burble engines as the revs come up on the brake
      else if (pv.sim.gear < pv.lastGear && pv.sim.gear > 0 && level > 0 && pv.sim.load < 0.3) {
        voices.raw('shift', bus.engine, 0.1, 0.72 + 0.1 * rng.next());
        if (e.burble >= 0.3 && now > pv.popT) {
          pop(0.3 + 0.2 * rng.next());
          pv.popT = now + 0.12;
        }
      }
      pv.lastGear = pv.sim.gear;
      // overrun burble on lift-off for the V8 and sports engines
      if (e.burble >= 0.3 && pv.sim.load < 0.12 && pv.sim.rpm > 0.42 && pv.sim.t - pv.sim.liftT < 1.6 && now > pv.popT) {
        pop(0.25 + 0.35 * rng.next());
        pv.popT = now + 0.05 + rng.next() * 0.22;
      }
    } else if (r && r.kind === 'jet') {
      pv.spool += (th - pv.spool) * Math.min(1, dt * 0.8);
      const s = pv.spool;
      const air = clamp(speed / maxS, 0, 1.3);
      if (r.s1) set(r.s1.playbackRate, 0.55 + 0.8 * s + 0.05 * air, now, 0.08);
      if (r.s2) set(r.s2.playbackRate, (0.55 + 0.8 * s) * 0.71, now, 0.08);
      set(r.lp.frequency, 450 + 3800 * s, now, 0.1);
      set(r.rg.gain, 0.25 + 0.75 * s, now, 0.1);
      set(r.tg.gain, 0.22 + 0.25 * s, now, 0.1);
      if (r.abG) {
        const ab = clamp(fin(c.afterburner), 0, 1);
        set(r.abG.gain, 0.95 * ab, now, 0.12);
        if (r.s4) set(r.s4.playbackRate, 0.85 + 0.25 * ab + 0.1 * clamp(speed / maxS, 0, 1.3), now, 0.1);
      }
      set(r.out.gain, 0.7, now, 0.2);
    } else if (r && r.kind === 'heli') {
      const rs = clamp(fin(c.rotorSpeed), 0, 1.2);
      if (!r.s4 || !r.s5) heliExtras(r);
      // How hard the blades work: pulling up, and most of all coming down
      // or banking through their own wake, which is when a real rotor slaps.
      const work = clamp(0.55 * th + clamp(-fin(c.vy) / 6, 0, 1) * 0.6 + Math.abs(fin(c.roll)) * 0.9 + Math.abs(fin(c.pitch)) * 0.6, 0, 1);
      const hw = pv.heliW.step(dt);
      // the rotor sags a little under load and never holds dead still
      const rr = Math.max(0.05, rs) * (r.bladeHz / 14) * (1 - 0.035 * work) * (1 + 0.004 * hw);
      if (r.s1) set(r.s1.playbackRate, rr, now, 0.1);
      if (r.s4) set(r.s4.playbackRate, rr, now, 0.1);
      if (r.s2) set(r.s2.playbackRate, Math.max(0.05, rs) * (1 + 0.004 * hw), now, 0.1);
      if (r.s3) set(r.s3.playbackRate, 0.4 + 0.45 * rs + 0.05 * work, now, 0.1);
      if (r.s5) set(r.s5.playbackRate, 0.45 + 0.4 * rs + 0.12 * work, now, 0.2);
      const pw = Math.pow(rs, 1.5);
      set(r.rotG.gain, pw * (0.5 + 0.55 * work), now, 0.1);
      set(r.washG.gain, pw * (0.55 + 0.3 * work) * (1 + 0.12 * hw), now, 0.12);
      set(r.tailG.gain, 0.2 * rs, now, 0.1);
      set(r.turG.gain, 0.1 * rs, now, 0.1);
      set(r.roarG.gain, rs * (0.2 + 0.2 * work), now, 0.2);
      set(r.roarLp.frequency, 500 + 900 * rs + 700 * work, now, 0.2);
      set(r.out.gain, 0.85, now, 0.2);
    } else if (r && r.kind === 'tracks') {
      tankRig.update(r, c, now, dt);
    }

    // tires, wind, water
    const isCar = !!c && c.kind === 'car';
    const isBoat = !!c && c.kind === 'boat';
    const isAir = !!c && (c.kind === 'plane' || c.kind === 'heli');
    const sf = clamp(speed / 35, 0, 1.4);
    const rain = game.weather ? clamp(fin(game.weather.rain), 0, 1) : 0;
    const off = isCar && pv.offRoad;
    // gusts and changing road: the 2 s road and 2.5 s wind loops played at
    // a fixed level and pitch were the same sound over and over at speed
    const gu = pv.gust.step(dt);
    const gu2 = pv.gust2.step(dt);
    level(fx.road, isCar ? 0.55 * Math.pow(sf, 1.2) * (off ? 0.35 : 1) * (1 + 0.22 * gu2) : 0, now);
    // (the road's speed drifts by up to a fifth: its 2 s loop came round every 1.4 s at 100 mph.
    // A second copy at another speed measured the same and cost a running loop.)
    if (fx.road.s) set(fx.road.s.playbackRate, (0.7 + 0.55 * sf) * (1 + 0.18 * gu2 + 0.11 * gu), now, 0.3);
    level(fx.gravel, off ? 0.6 * clamp(speed / 18, 0, 1) : 0, now);
    if (fx.gravel.s) set(fx.gravel.s.playbackRate, 0.8 + 0.4 * sf, now);
    const slip = isCar ? fin(c.slip) : 0;
    const sq = clamp((slip - 0.22) / 0.6, 0, 1) * clamp(Math.max(speed, th * 8) / 5, 0, 1) * (off ? 0.15 : 1);
    level(fx.squeal, 0.42 * sq, now, 0.06);
    // pitch follows the slip (harder slide, higher, rawer note); smooth,
    // no per-update random jitter (that was a zipper-like warble)
    if (fx.squeal.s) set(fx.squeal.s.playbackRate, 0.86 + 0.2 * sq + 0.04 * sf, now, 0.12);
    level(fx.wet, isCar ? 0.5 * rain * clamp(speed / 22, 0, 1) : 0, now, 0.2);
    let rush = 0;
    // (0.13.7: heard from town speed on, 0.05 at 30 mph, was 0.027; 0.33 at 100 mph, was 0.30)
    // (Speed sense, docs/FEEL.md: core/speedsense.js windGain, 0.22 at 60 mph, was 0.14.)
    if (isCar) rush = windGain(speed);
    else if (isBoat) rush = 0.15 * Math.pow(sf, 2);
    else if (isAir) rush = 0.5 * Math.pow(clamp(speed / maxS, 0, 1.3), 2);
    level(fx.rush, rush * (1 + 0.4 * gu), now, 0.15);
    set(fx.rush.f.frequency, (380 + speed * (isAir ? 14 : 24)) * (1 + 0.2 * gu2 + 0.1 * gu), now, 0.15);
    if (fx.rush.s) set(fx.rush.s.playbackRate, 1 + 0.12 * gu2, now, 0.4); // (one copy: gusts and this drift are enough for the wind)
    level(fx.wash, isBoat ? 0.5 * clamp(fin(c.wake), 0, 1) + 0.25 * sf : 0, now, 0.1);
    if (fx.wash.s) set(fx.wash.s.playbackRate, 0.8 + 0.4 * sf, now);
    level(fx.buffet, isAir && c.stalled ? 0.55 : 0, now, 0.08);
    const alt = isAir ? clamp((fin(c.y) - 30) / 150, 0, 1) : 0;
    level(fx.cabin, alt * (0.12 + 0.2 * clamp(speed / maxS, 0, 1)), now, 0.4);

    // hull slaps from the boat's bounce
    if (isBoat && dt > 0) {
      const y = fin(c.y);
      const vy = (y - pv.prevY) / dt;
      if (pv.prevVy < -0.35 && vy - pv.prevVy > 0.5 && now > pv.slapT) {
        const s = clamp((vy - pv.prevVy) / 2.5, 0.15, 1);
        slap(c, s);
        pv.slapT = now + 0.18;
      }
      pv.prevY = y;
      pv.prevVy = vy;
    }

    // scrape loop while impacts keep coming: the impact events come once
    // per contact episode (core/contact.js), so a car still rubbing along
    // something keeps it going while it moves (not while it sits pressed
    // against it: that was a scrape at 0 mph)
    if (isCar && speed > 1.5 && inContact(c, fin(game.time))) scrapeT = now;
    const scraping = now - scrapeT < 0.16;
    level(fx.scrape, scraping ? scrapeLevel * clamp(speed / 8, 0.25, 1) : 0, now, scraping ? 0.03 : 0.08);
    if (fx.scrape.s) set(fx.scrape.s.playbackRate, 0.85 + 0.3 * sf, now);
  }

  // ---- footsteps ----
  let stepAcc = 0.5;
  function updateSteps(dt) {
    const p = game.player;
    if (p.mode !== 'foot') return;
    const w = p.walker || p;
    const spd = fin(w.speed);
    if (spd < 0.3) {
      stepAcc = 0.5;
      return;
    }
    stepAcc += spd * dt;
    const stride = spd > 4 ? 1.3 : 0.75;
    if (stepAcc < stride) return;
    stepAcc -= stride;
    const soft = place.park || place.district === 'beach';
    voices.raw(`step${soft ? 'Soft' : 'Hard'}${Math.floor(rng.next() * 3)}`, bus.effects, spd > 4 ? 0.3 : 0.2, 0.92 + 0.16 * rng.next());
  }

  function pop(g) {
    const r = pv.rig;
    if (!r || !r.out) return;
    const name = `pop${Math.floor(rng.next() * 3)}`;
    voices.raw(name, bus.engine, g * 0.5, 0.85 + rng.next() * 0.35);
  }

  function slap(c, s) {
    voices.raw(`slap${Math.floor(rng.next() * 3)}`, bus.effects, 0.25 + 0.5 * s, 0.85 + 0.3 * rng.next());
    if (s > 0.6) voices.raw('splash', bus.effects, 0.15 * s, 1.1 + 0.2 * rng.next());
  }

  // ---- horn (while held) ----
  let horn = null;
  function updateHorn(c, now) {
    const want = !!(c && (c.kind === 'car' || c.kind === 'boat') && game.input && game.input.held && game.input.held('horn'));
    if (want && !horn) {
      hornAnswer(now);
      const id = c.spec && c.spec.id;
      const h = hashId(id);
      const deep = c.kind === 'boat' || id === 'truck' || id === 'van' || !!(c.spec && c.spec.service); // the fire truck's air horn: hornB is 155 and 196 Hz
      const rate = c.kind === 'boat' ? 0.78 : deep ? 0.96 + (h % 5) * 0.03 : 0.9 + (h % 7) * 0.035;
      const g = gainNode(0, bus.effects);
      const s = loopSrc(deep ? 'hornB' : 'hornA', g, rate);
      if (!s) return;
      g.gain.setTargetAtTime(0.42, now, 0.008);
      horn = { g, s };
    } else if (!want && horn) {
      const hn = horn;
      horn = null;
      hn.g.gain.setTargetAtTime(0, now, 0.025);
      hn.s.stop(now + 0.2);
      hn.s.onended = () => hn.g.disconnect();
    }
  }

  // ---- other craft (up to 4 nearest moving) ----
  const slots = [];
  const near = new Array(OTHERS).fill(null);
  const nearD = new Array(OTHERS).fill(0);
  function buildSlots() {
    for (let i = 0; i < OTHERS; i++) {
      const pan = panNode(bus.engine);
      const g = gainNode(0, pan || bus.engine);
      const lp = biq('lowpass', 1500, 0.6, g);
      slots.push({ v: null, rig: null, rigKey: '', lp, g, pan, sim: newSim(), passT: 0, lastD: 999, occT: 0, occ: 0, occS: 0, blockT: 0, honkT: 0 });
    }
  }
  function slotRig(v) {
    const ch = engineFor(v);
    if (ch) return { key: ch, rig: Object.assign(engineRig(ch, null, false), { kind: 'engine' }) };
    if (v.kind === 'heli') {
      const out = gainNode(0, null);
      // the blades and the air they throw down, started together (in step)
      const wg = gainNode(0.8, out);
      const srcs = [];
      for (const [name, dest] of [['rotor', out], ['rotorwash', wg]]) {
        const b = buf(name);
        if (!b) continue;
        const q = ctx.createBufferSource();
        q.buffer = b;
        q.loop = true;
        q.connect(dest);
        q.start(0, 0);
        srcs.push(q);
      }
      return { key: 'heli', rig: { kind: 'heli', out, srcs } };
    }
    if (v.kind === 'tank') {
      const out = gainNode(0, null);
      return { key: 'tracks', rig: { kind: 'jet', out, srcs: [loopSrc('tankTracks', out, 1)] } };
    }
    const out = gainNode(0, null);
    return { key: 'jet', rig: { kind: 'jet', out, srcs: [loopSrc('jetroar', out, 1)] } };
  }
  function updateOthers(now, dt) {
    for (let i = 0; i < OTHERS; i++) near[i] = null;
    const vs = game.vehicles || [];
    const pl = game.player;
    const own = pl.mode === 'foot' ? null : pl.vehicle;
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i];
      if (!v || v === own || v.wrecked || !v.spec) continue;
      const moving = Math.abs(fin(v.speed)) > 1.5 || (v.kind === 'heli' && fin(v.rotorSpeed) > 0.2) || (v.driver && v.kind === 'car');
      if (!moving) continue;
      const dx = fin(v.x) - fin(pl.x);
      const dz = fin(v.z) - fin(pl.z);
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d > OTHER_RANGE) continue;
      let k = OTHERS;
      while (k > 0 && (near[k - 1] === null || nearD[k - 1] > d)) k--;
      if (k >= OTHERS) continue;
      for (let m = OTHERS - 1; m > k; m--) {
        near[m] = near[m - 1];
        nearD[m] = nearD[m - 1];
      }
      near[k] = v;
      nearD[k] = d;
    }
    // keep slots whose craft is still near; free the others
    for (const s of slots) {
      if (s.v && !near.includes(s.v)) s.v = null;
    }
    for (let i = 0; i < OTHERS; i++) {
      const v = near[i];
      if (!v || slots.some((s) => s.v === v) || !engineReady(engineFor(v))) continue;
      const s = slots.find((q) => !q.v);
      if (!s) break;
      s.v = v;
      s.sim = newSim();
      s.lastD = 999;
      s.blockT = 0;
      const want = engineFor(v) || (v.kind === 'heli' ? 'heli' : v.kind === 'tank' ? 'tracks' : 'jet');
      if (want !== s.rigKey) {
        if (s.rig) stopSources(rigSources(s.rig), s.rig.out, now, false);
        const made = slotRig(v);
        s.rig = made.rig;
        s.rigKey = made.key;
        s.rig.out.connect(s.lp);
      }
    }
    for (const s of slots) {
      if (!s.v || !s.rig) {
        set(s.g.gain, 0, now, 0.15);
        continue;
      }
      const v = s.v;
      spatial(v.x, v.z, OTHER_RANGE);
      const dop = doppler(v.vx, v.vz);
      s.dop = dop;
      const close = 1 - sp.d / OTHER_RANGE;
      // occlusion-lite: one ray every quarter second to the source
      if (now > s.occT) {
        s.occT = now + 0.25;
        s.occ = occluded(sp.d) ? 1 : 0;
      }
      s.occS += (s.occ - s.occS) * 0.3;
      set(s.lp.frequency, (500 + 4200 * close * close) * (1 - 0.55 * s.occS), now, 0.1);
      if (s.pan) set(s.pan.pan, sp.pan, now, 0.08);
      const spd = Math.abs(fin(v.speed));
      if (s.rig.kind === 'engine') {
        simRpm(s.sim, v, s.rig.ch, dt);
        setEngine(s.rig, s.sim.rpm, 1, 1, pitchFor(v) * (0.97 + (hashId(v.id) % 7) * 0.01) * dop, now, 0.06);
        set(s.g.gain, 0.7 * sp.gain * (0.6 + 0.4 * s.sim.load), now, 0.08);
      } else if (s.rig.kind === 'heli') {
        const rs = clamp(fin(v.rotorSpeed), 0, 1.2);
        for (let k = 0; k < s.rig.srcs.length; k++) set(s.rig.srcs[k].playbackRate, Math.max(0.05, rs) * dop, now, 0.1);
        set(s.rig.out.gain, 1, now, 0.1);
        set(s.g.gain, 0.8 * sp.gain * rs, now, 0.1);
      } else {
        const src = s.rig.srcs[0];
        if (src) set(src.playbackRate, (0.8 + 0.3 * clamp(fin(v.throttle), 0, 1)) * dop, now, 0.1);
        set(s.rig.out.gain, 1, now, 0.1);
        set(s.g.gain, 0.8 * sp.gain, now, 0.1);
      }
      // a whoosh when a fast car goes by close
      if (v.kind === 'car' && sp.d < 9 && s.lastD >= 9 && spd > 12 && now > s.passT) {
        voices.spot(`whoosh${Math.floor(rng.next() * 2)}`, 0.18 * clamp(spd / 30, 0.4, 1), sp.pan, 1.2 + rng.next() * 0.2);
        s.passT = now + 2;
      }
      // Drivers use the horn: at a player who stands or sits stopped in
      // their way (a tap, then longer), and as a fast player cuts by.
      if (v.kind === 'car' && v.driver && v.driver !== 'player' && !v.siren) {
        const hd = fin(v.heading);
        const inWay = blocksCar(-sp.nx * sp.d, -sp.nz * sp.d, Math.cos(hd), Math.sin(hd), spd);
        s.blockT = inWay ? s.blockT + dt : 0;
        const cut = sp.d < 7 && s.lastD >= 7 && Math.hypot(pvel.vx - fin(v.vx), pvel.vz - fin(v.vz)) > 16;
        // (once traffic says itself when a driver honks, `carHonk`, the blocked
        // case is its call and only the cut-by honk is decided here)
        if (now > s.honkT && ((!trafficHonks && s.blockT > 1.1) || (cut && rng.next() < 0.6))) {
          const deep = !!(v.spec && (v.spec.id === 'truck' || v.spec.id === 'van' || v.spec.service));
          const long = cut || s.blockT > 4;
          voices.spot(deep ? 'hornB' : 'hornA', clamp(0.1 + 0.5 * sp.gain, 0.1, 0.42), sp.pan,
            (0.94 + (hashId(v.id) % 9) * 0.015) * dop, distanceLowpass(sp.d, 70), long ? 0.5 + 0.5 * rng.next() : 0.16 + 0.12 * rng.next());
          s.honkT = now + (cut ? 4 : 1.6 + 3.5 * rng.next());
        }
      } else s.blockT = 0;
      s.lastD = sp.d;
    }
  }

  // ---- police siren ----
  let siren = null;
  let sirenOn = false;
  let sirenNear = false; // a police car with its siren is within earshot
  let policeSiren = false, craftSiren = false; // police chase / a police craft's SIREN
  let sirenTest = false;
  const SIREN_TEST_CAR = { x: 0, z: 0, vx: 0, vz: 0, spec: { id: 'police' }, siren: true };
  function buildSiren() {
    const pan = panNode(bus.effects);
    const out = gainNode(0, pan || bus.effects);
    const lp = biq('lowpass', 6000, 0.5, out);
    const gw = gainNode(1, lp);
    const gy = gainNode(0, lp);
    const sw = loopSrc('sirenWail', gw, 1);
    const sy = loopSrc('sirenYelp', gy, 1);
    // The ambulance's two-tone hi-lo (docs/REVAMP.md 6.11 SIRENS): a square
    // tone stepped between 960 and 770 Hz every 0.5 s of game time.
    const gh = gainNode(0, lp);
    let hilo = null;
    if (ctx.createOscillator) {
      hilo = ctx.createOscillator();
      hilo.type = 'square';
      hilo.frequency.value = 960;
      hilo.connect(gh);
      hilo.start();
    }
    // the two loops park like the beds while no siren is in earshot
    const loopBed = (name, d, src) => ({ name, outs: [d], srcs: [src], s: src, quietAt: -1, parked: false });
    siren = { pan, out, lp, gw, gy, gh, sw, sy, hilo, phase: 0, bw: loopBed('sirenWail', gw, sw), by: loopBed('sirenYelp', gy, sy) };
  }
  function updateSiren(now, dt) {
    if (!siren) return;
    // nearest siren vehicle (police, and since V1 any spec.siren vehicle:
    // ambulance, fire truck, also AI ones on call), preferring one with its siren on
    const vs = game.vehicles || [];
    let best = null;
    let bd = Infinity;
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i];
      // Only a police vehicle with its siren actually running can be heard.
      if (!v || !(v.police || (v.spec && (v.spec.police || v.spec.siren))) || v.wrecked || !v.siren) continue;
      // A police helicopter's light bar flashes but it has no siren (only
      // the player's own, on SIREN): an AI heli overhead used to wail and
      // duck the music for as long as it hunted.
      if ((v.kind === 'heli' || v.kind === 'plane') && v.driver !== 'player') continue;
      const dx = fin(v.x) - fin(game.player.x);
      const dz = fin(v.z) - fin(game.player.z);
      const d = dx * dx + dz * dz - (v.siren ? 1e6 : 0);
      if (d < bd) {
        bd = d;
        best = v;
      }
    }
    let g = 0; // silent unless a siren is running nearby
    let dop = 1;
    sirenNear = false;
    // The phone check (src/ui/phonecheck.js) has no police car: testSiren
    // plays the police siren as if one were parked 20 m away.
    if (!best && sirenTest) {
      best = SIREN_TEST_CAR;
      best.x = fin(game.player.x) - 20;
      best.z = fin(game.player.z) + 4;
      playerVel(best); // keeps pace with the player: no doppler
    }
    if (best) {
      spatial(best.x, best.z, 320);
      sirenNear = sp.d < 150;
      dop = doppler(best.vx, best.vz);
      // the siren buffer is dense (RMS about -5 dBFS): keep it under the mix
      // (the buffer is now a clean near-sine at about -10 dBFS RMS)
      g = 0.5 * Math.pow(Math.max(0, 1 - sp.d / 320), 1.4) * Math.min(1, 25 / Math.max(1, sp.d));
      const occ = occluded(sp.d) ? 0.45 : 1;
      set(siren.lp.frequency, (1500 + 6000 * Math.max(0, 1 - sp.d / 200)) * occ, now, 0.1);
      if (siren.pan) set(siren.pan.pan, sp.pan, now, 0.1);
    } else if (siren.pan) {
      set(siren.pan.pan, 0, now, 0.1);
    }
    // original pattern: long wail, then a burst of yelp (police); the fire
    // truck's deep wail is the wail slowed and lowered; the ambulance hi-lo
    gateLoops(siren.bw, g, now, 0.1);
    gateLoops(siren.by, g, now, 0.1);
    siren.sw = siren.bw.s;
    siren.sy = siren.by.s;
    if (!best) {
      sirenNear = false;
      set(siren.out.gain, 0, now, 0.06);
      return;
    }
    const kind = best.spec ? best.spec.id : 'police';
    siren.phase = (siren.phase + dt) % 11;
    const hilo = kind === 'ambulance' && siren.hilo ? 1 : 0;
    const deep = kind === 'firetruck';
    const yelp = hilo || deep ? 0 : siren.phase > 7.2 ? 1 : 0;
    set(siren.gw.gain, hilo ? 0 : 1 - yelp, now, 0.08);
    set(siren.gy.gain, yelp, now, 0.08);
    set(siren.gh.gain, hilo * 0.5, now, 0.02);
    if (hilo) set(siren.hilo.frequency, (Math.floor((game.time || 0) / 0.5) % 2 ? 770 : 960) * dop, now, 0.005);
    if (siren.sw) set(siren.sw.playbackRate, dop * (deep ? 0.68 : 1), now, 0.1);
    if (siren.sy) set(siren.sy.playbackRate, dop, now, 0.1);
    set(siren.out.gain, g, now, 0.1);
  }

  // ---- world ambience ----
  let amb = null;
  const place = { district: 'midtown', urban: 0.8, cricket: 0.2, shore: 50, enclosure: 0, park: false };
  let gullT = 3;
  let clankT = 2;
  let hornT = 12;
  let whooshT = 5;
  let barkT = 9;
  let bellT = 14;
  const crowdWander = createWander(createRng(0x5eed5d), { rate: 0.4 });
  function buildAmbience() {
    surfG = gainNode(0, duck);
    amb = {
      city: bed('city', duck, { filterType: 'lowpass', f: 1800, q: 0.5, stereo: true }),
      crickets: bed('crickets', duck, { stereo: true }),
      // the far sea: plain noise, dull. The waves themselves: surfWave.
      surf: bed('surf', duck, { filterType: 'lowpass', f: 700, q: 0.5, stereo: true }),
      crowd: bed('crowd', duck, { filterType: 'lowpass', f: 2400, q: 0.5, stereo: true }),
      lap: bed('lap', duck, { stereo: true }),
      wind: bed('wind', duck, { filterType: 'bandpass', f: 500, q: 0.5, stereo: true }),
      rain: bed('rain', duck, { filterType: 'lowpass', f: 8000, q: 0.5, stereo: true }),
      birds: bed('birds', duck, { stereo: true }),
    };
  }
  // ---- the sea, one wave at a time (src/audio/surfwaves.js) ----
  const surf = createSurf(createRng(0x5ea5a1));
  let surfG = null;
  let waveT = 0;
  let wavesOn = 0;
  const MAX_WAVES = 4;
  const tidy = (nodes) => {
    for (let i = 0; i < nodes.length; i++) {
      try { nodes[i].disconnect(); } catch { /* gone */ }
    }
  };
  // One breaking wave: sea noise swelling as its low-pass opens (the wave
  // stands up and crashes), then running out; behind it the hiss of foam
  // on the sand. Every number comes from `w`, so no two are alike.
  function surfWave(now, w) {
    const b = buf('surf');
    if (!b || !surfG || wavesOn >= MAX_WAVES) return;
    // (its tail is faded out after 2.2 time constants: a wave is done in 3 to 8 s)
    const end = now + w.rise + w.fall * 2.2 + 1.3;
    const pan = panNode(surfG, w.pan);
    const dest = pan || surfG;
    const g = gainNode(0, dest);
    const lp = biq('lowpass', 240, 0.6, g);
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.loop = true;
    src.playbackRate.value = w.rate;
    src.connect(lp);
    const peak = 1.25 * w.size;
    const tb = now + w.rise;
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(peak * 0.3, now + w.rise * 0.65);
    g.gain.linearRampToValueAtTime(peak, tb);
    g.gain.setTargetAtTime(0, tb, w.fall);
    g.gain.setTargetAtTime(0, tb + w.fall * 2.2, 0.25);
    lp.frequency.setValueAtTime(240, now);
    lp.frequency.exponentialRampToValueAtTime(w.bright, tb);
    lp.frequency.setTargetAtTime(420, tb + 0.15, w.fall * 0.9);
    src.start(now, rng.next() * b.duration);
    src.stop(end);
    const nodes = [src, lp, g];
    if (pan) nodes.push(pan);
    const hb = buf('rain');
    if (hb) {
      const g2 = gainNode(0, dest);
      const hp = biq('highpass', 2600, 0.5, g2);
      const s2 = ctx.createBufferSource();
      s2.buffer = hb;
      s2.loop = true;
      s2.playbackRate.value = 0.75 + 0.35 * w.rate;
      s2.connect(hp);
      const t1 = now + w.rise * 0.85;
      g2.gain.setValueAtTime(0, t1);
      g2.gain.linearRampToValueAtTime(0.34 * w.size * w.foam, t1 + 0.35);
      g2.gain.setTargetAtTime(0, t1 + 0.35, w.fall * 1.2);
      g2.gain.setTargetAtTime(0, tb + w.fall * 2.2, 0.25);
      s2.start(t1, rng.next() * hb.duration);
      s2.stop(end);
      nodes.push(s2, hp, g2);
    }
    wavesOn++;
    src.onended = () => {
      wavesOn--;
      tidy(nodes);
    };
  }

  // ---- people within earshot (the murmur bed) ----
  let peopleNear = 0;
  const PEOPLE_R2 = 26 * 26;
  // the nearest of them (slot number and place), for the one who speaks
  const nearP = { i: -1, x: 0, z: 0, d2: Infinity, i2: -1, x2: 0, z2: 0, d22: Infinity };
  function countPeople(x, z) {
    const sl = game.peds && game.peds.slots;
    let n = 0;
    nearP.i = nearP.i2 = -1;
    nearP.d2 = nearP.d22 = Infinity;
    if (sl) {
      for (let i = 0; i < sl.length; i++) {
        const pd = sl[i].ped;
        if (!pd || !pd.active || pd.state === 'fleeing') continue;
        const dx = fin(pd.x) - x;
        const dz = fin(pd.z) - z;
        const d2 = dx * dx + dz * dz;
        if (d2 < PEOPLE_R2) n++;
        if (d2 < nearP.d2) {
          nearP.i2 = nearP.i; nearP.x2 = nearP.x; nearP.z2 = nearP.z; nearP.d22 = nearP.d2;
          nearP.i = i; nearP.x = pd.x; nearP.z = pd.z; nearP.d2 = d2;
        } else if (d2 < nearP.d22) {
          nearP.i2 = i; nearP.x2 = pd.x; nearP.z2 = pd.z; nearP.d22 = d2;
        }
      }
    }
    return n;
  }
  // ---- people speak, answer the horn and cheer (audio/streetlife.js) ----
  // A walker near a slow or standing player says a word or two in a voice
  // of their own, from where they stand; a second one sometimes answers.
  let talkT = 6;
  let hornYellT = 0;
  const say = newSay();
  const life = { said: 0, answered: 0, cheered: 0, honked: 0, watched: 0 };
  function speak(i, x, z, now, level, lp, delay) {
    spatial(x, z, 30);
    if (sp.gain < 0.02) return false;
    sayPlan(rng, say);
    const vr = voiceRate(i);
    return voices.play(bus.world, clamp(level * (0.3 + 1.4 * sp.gain), 0, 0.5), sp.pan, (v, t) => {
      for (let k = 0; k < say.n; k++) if (buf(say.name[k])) v.add(say.name[k], t + delay + say.at[k], say.level[k], vr * say.rate[k]);
    }, lp);
  }
  function updateTalk(now, speed, alt) {
    if (now < talkT) return;
    if (nearP.i < 0 || nearP.d2 > TALK_R * TALK_R || speed > TALK_SPEED || alt > 0.05 || lowPriority()) {
      talkT = now + 0.5;
      return;
    }
    talkT = now + talkGap(rng, peopleNear);
    // spoken, not shouted: quiet and without the top of the voice
    if (speak(nearP.i, nearP.x, nearP.z, now, 0.34, 2300, 0)) life.said++;
    if (nearP.i2 >= 0 && nearP.d22 < TALK_R * TALK_R && rng.next() < 0.4) speak(nearP.i2, nearP.x2, nearP.z2, now, 0.3, 2300, 0.55 + 0.3 * rng.next());
  }
  // Traffic says when a driver honks at the player (`carHonk`, kind
  // 'blocked' or 'close'): the horn sounds from that car. From the first
  // such event on, the blocked-driver rule in the vehicle voices is off.
  let trafficHonks = false;
  let carHonkT = 0;
  function onCarHonk(v, kind) {
    trafficHonks = true;
    if (!ready || !v) return;
    const now = ctx.currentTime;
    if (now < carHonkT || lowPriority()) return;
    carHonkT = now + 0.5;
    spatial(v.x, v.z, HEARING);
    if (sp.gain < 0.01) return;
    const deep = !!(v.spec && (v.spec.id === 'truck' || v.spec.id === 'van' || v.spec.service));
    voices.spot(deep ? 'hornB' : 'hornA', clamp(0.1 + 0.5 * sp.gain, 0.1, 0.42), sp.pan,
      0.94 + (hashId(v.id) % 9) * 0.015, distanceLowpass(sp.d, 70), kind === 'close' ? 0.5 + 0.4 * rng.next() : 0.16 + 0.14 * rng.next());
    life.honked++;
  }
  // A walker stops to watch the player (`pedWatches`, kind 'stunt', 'crash',
  // 'horn' or 'slide'): one of them makes a sound, in their own voice. Many
  // fire in one step, so at most one every 1.2 s; the horn has its answer
  // already (hornAnswer) and a medal stunt its cheer, so those wait longer.
  let watchT = 0;
  function onPedWatches(ped, kind) {
    if (!ready || !ped) return;
    const now = ctx.currentTime;
    if (now < watchT || lowPriority()) return;
    if (kind === 'horn' && now < hornYellT) return;
    watchT = now + 1.2;
    if (kind === 'horn') hornYellT = now + 3;
    const sl = game.peds && game.peds.slots;
    let i = 0;
    if (sl) for (let k = 0; k < sl.length; k++) if (sl[k].ped === ped) { i = k; break; }
    spatial(ped.x, ped.z, 45);
    if (sp.gain < 0.02) return;
    // a rising "woo" for a stunt or a slide, a lower "oh" for a crash, a shout for the horn
    const name = kind === 'crash' ? 'yellA' : kind === 'horn' ? 'yellC' : 'yellB';
    if (!buf(name)) return;
    const rate = voiceRate(i) * (kind === 'crash' ? 0.85 : kind === 'horn' ? 1 : 1.25);
    if (voices.play(bus.effects, clamp(0.18 + 1.1 * sp.gain, 0, 0.7), sp.pan, (v, t) => v.add(name, t + 0.15 + 0.2 * rng.next(), 1, rate), distanceLowpass(sp.d, 70))) life.watched++;
  }
  // Someone shouts back when the horn sounds near them.
  function hornAnswer(now) {
    if (!ready || now < hornYellT || nearP.i < 0 || nearP.d2 > HORN_ANSWER_R * HORN_ANSWER_R || lowPriority()) return;
    hornYellT = now + 3 + 2 * rng.next();
    spatial(nearP.x, nearP.z, 40);
    const name = pickYell(rng, lastYell, 0);
    if (sp.gain < 0.02 || !buf(name)) return;
    lastYell = name;
    const vr = voiceRate(nearP.i);
    if (voices.play(bus.effects, clamp(0.2 + 1.2 * sp.gain, 0, 0.8), sp.pan, (v, t) => v.add(name, t + 0.3 + 0.25 * rng.next(), 1, vr), distanceLowpass(sp.d, 70))) life.answered++;
  }
  // People who saw a stunt cheer it: a few high, rising voices, not together.
  function cheer(medal) {
    const n = cheerVoices(peopleNear, medal);
    if (!n || !buf('yellB') || lowPriority()) return;
    spatial(nearP.x, nearP.z, 60);
    if (sp.gain < 0.02) return;
    const pan = sp.pan;
    watchT = ctx.currentTime + 1.5; // the cheer is the onlookers' sound for this one
    if (voices.play(bus.effects, clamp(0.25 + 1.1 * sp.gain, 0, 0.8), pan, (v, t) => {
      for (let k = 0; k < n; k++) v.add('yellB', t + 0.25 + 0.14 * k + 0.1 * rng.next(), 1 - 0.12 * k, 1.3 + 0.35 * rng.next());
    }, distanceLowpass(sp.d, 70))) life.cheered++;
  }

  function probePlace() {
    const p = game.player;
    const city = game.city;
    const x = fin(p.x);
    const z = fin(p.z);
    let district = 'midtown';
    if (city && city.districtOf) district = city.districtOf(x, z) || district;
    place.shore = city && city.shoreDist ? fin(city.shoreDist(x, z), 50) : 50;
    peopleNear = countPeople(x, z);
    probeVenue(x, z);
    place.park = false;
    if (city && city.blocks && city.blocks.length) {
      const bl = city.blocks;
      for (let i = 0; i < bl.length; i++) {
        const b = bl[i];
        if (b.district === 'park' && x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) {
          place.park = true;
          break;
        }
      }
    }
    if (place.park) district = 'park';
    place.district = district;
    place.urban = URBAN[district] != null ? URBAN[district] : 0.6;
    place.cricket = CRICKET[district] || 0.1;
    // off-road check for the player's car
    const c = p.mode === 'foot' ? null : p.vehicle;
    pv.offRoad = !!(c && c.kind === 'car' && city && city.onRoad && !city.onRoad(fin(c.x), fin(c.z)));
    // enclosure: four short rays to nearby walls
    let enc = 0;
    const col = game.collision;
    const y = c ? fin(c.y) : fin(p.y);
    if (col && col.raycast && y < 25) {
      const R = 45;
      const dirs = [1, 0, 0, 1, -1, 0, 0, -1];
      for (let k = 0; k < 8; k += 2) {
        const d = fin(col.raycast(x, z, dirs[k], dirs[k + 1], R), R);
        if (d < R) enc += 1 - d / R;
      }
      enc /= 4;
    }
    place.enclosure += (enc - place.enclosure) * 0.5;
  }
  function updateAmbience(now) {
    if (!amb) return;
    const p = game.player;
    const c = p.mode === 'foot' ? null : p.vehicle;
    const W = game.weather || null;
    const night = nightOf(game.clock);
    const sd = place.shore;
    const land = clamp((sd + 10) / 40, 0, 1);
    const nearShore = clamp(1 - Math.abs(sd) / 70, 0, 1);
    const y = c ? fin(c.y) : fin(p.y);
    const alt = clamp(y / 120, 0, 1);
    const rain = W ? clamp(fin(W.rain), 0, 1) : 0;
    const wind = W ? fin(W.wind, 3) : 3;
    const inCar = !!c && c.kind === 'car';
    const speed = c ? Math.abs(fin(c.speed)) : 0;

    level(amb.city, 0.3 * land * place.urban * (1 - 0.6 * night) * (1 - 0.8 * alt), now, 0.8);
    set(amb.city.f.frequency, 500 + 1400 * (1 - night), now, 1);
    level(amb.birds, 0.1 * (1 - night) * land * (1 - 0.6 * place.urban) * (1 - alt) * (1 - 0.9 * rain), now, 1.2);
    level(amb.crickets, 0.16 * night * land * place.cricket * (1 - alt) * (1 - 0.8 * rain), now, 1.2);
    // The sea (0.58.93, D: "the ocean waves are very repetitive"): a dull
    // far wash, and each wave made on its own (surfWave): its moment, size,
    // length, brightness and place along the shore are all drawn fresh, in
    // sets, closer and bigger when the wind blows.
    const sea = nearShore * (place.district === 'beach' ? 1.3 : 1) * (1 - 0.8 * alt);
    level(amb.surf, 0.1 * sea, now, 1);
    if (surfG) {
      set(surfG.gain, 0.6 * sea, now, 0.6);
      if (sea > 0.04 && now >= waveT) {
        const w = surf.next(clamp((wind - 1) / 12, 0, 1));
        surfWave(now, w);
        waveT = now + w.gap;
      }
    }
    // People near (D: "characters don't make enough noise for you to be
    // aware of your surroundings"): a wordless murmur that grows with the
    // number of people within 26 m, heard on foot and from a slow car.
    const cw = crowdWander.step(1 / 30);
    level(amb.crowd, 0.2 * crowdLevel(peopleNear) * (1 - alt) * (c ? 0.5 * (1 - clamp(speed / 22, 0, 1)) : 1) * (1 + 0.25 * cw), now, 0.7);
    updateTalk(now, speed, alt);
    levelVenue(now, night, !!c, alt);
    if (amb.crowd.srcs[0]) set(amb.crowd.srcs[0].playbackRate, 1 + 0.07 * cw, now, 0.5);
    if (amb.crowd.srcs[1]) set(amb.crowd.srcs[1].playbackRate, 0.93 - 0.06 * cw, now, 0.5);
    const harbor = place.district === 'docks' ? 0.22 : sd < -20 ? 0.14 * (1 - alt) : 0;
    level(amb.lap, harbor, now, 1);
    const wb = clamp((wind - 1) / 12, 0, 1);
    level(amb.wind, 0.04 + 0.26 * Math.pow(wb, 1.2) + 0.1 * alt, now, 1);
    set(amb.wind.f.frequency, 320 + 45 * wind, now, 1);
    level(amb.rain, 0.36 * rain, now, 0.8);
    set(amb.rain.f.frequency, inCar ? 1800 : 8000, now, 0.3);
    // duck the ambience a little at speed
    // and further under a playing car radio (levels.js RADIO_MIX)
    // and up on foot: out of the car the street, surf and birds are the
    // scene (FOOT_WORLD; standing on Ocean Drive the world sat 20 dB under
    // a drive on the same volume setting)
    set(duck.gain, (1 - 0.35 * clamp(speed / 40, 0, 1)) * rmix.ambience * (c ? 1 : FOOT_WORLD), now, 0.5);

    // reverb sends follow the street's enclosure
    const enc = clamp(place.enclosure, 0, 1) * (1 - alt);
    set(send.engine.gain, 0.04 + 0.22 * enc, now, 0.5);
    set(send.tires.gain, 0.03 + 0.18 * enc, now, 0.5);
    set(send.effects.gain, 0.16 + 0.45 * enc, now, 0.5);
    set(send.world.gain, 0.12 + 0.12 * enc, now, 0.5);

    // occasional spot sounds
    const t = now;
    if (nearShore > 0.15 && night < 0.5 && t > gullT) {
      voices.spot(`gull${Math.floor(rng.next() * 3)}`, 0.2 * nearShore * (1 - alt), rng.next() * 1.6 - 0.8, 0.9 + rng.next() * 0.25);
      gullT = t + 4 + rng.next() * 9;
    }
    if (place.district === 'docks' && land > 0.3 && t > clankT) {
      voices.spot(`clank${Math.floor(rng.next() * 2)}`, 0.12 + 0.08 * rng.next(), rng.next() * 1.6 - 0.8, 0.8 + rng.next() * 0.4, 2600);
      clankT = t + 3 + rng.next() * 6;
    }
    if (place.urban > 0.6 && night < 0.6 && land > 0.5 && alt < 0.3 && t > hornT) {
      voices.spot(rng.next() < 0.7 ? 'hornA' : 'hornB', 0.045, rng.next() * 1.6 - 0.8, 0.85 + rng.next() * 0.25, 900, 0.18 + rng.next() * 0.35);
      hornT = t + 18 + rng.next() * 25;
    }
    // a dog somewhere (big or small by its pitch), a bicycle bell by day
    if (place.urban < 0.6 && land > 0.5 && alt < 0.2 && t > barkT) {
      const size = 0.72 + 0.75 * rng.next();
      voices.spot('bark', 0.07 + 0.07 * rng.next(), rng.next() * 1.6 - 0.8, size, 2600);
      if (rng.next() < 0.5) barkT = t + 0.5 + 0.4 * rng.next(); // it answers itself
      else barkT = t + 14 + rng.next() * 30;
    }
    if ((place.district === 'beach' || place.park) && night < 0.4 && land > 0.5 && alt < 0.2 && t > bellT) {
      const pan = rng.next() * 1.6 - 0.8;
      voices.spot('ding', 0.05, pan, 3.1, 6000);
      voices.spot('ding', 0.045, pan, 3.1 * (rng.next() < 0.5 ? 1 : 1.26), 6000);
      bellT = t + 20 + rng.next() * 35;
    }
    if (place.urban > 0.5 && land > 0.5 && alt < 0.3 && t > whooshT) {
      voices.spot(`whoosh${Math.floor(rng.next() * 2)}`, 0.07 * (1 - 0.6 * night), rng.next() * 1.6 - 0.8, 0.8 + rng.next() * 0.3, 1800);
      whooshT = t + 5 + rng.next() * 9;
    }
  }

  // ---- event sounds ----
  let lastCrash = -1;
  let scrapeT = -9;
  let scrapeLevel = 0;
  let dipV = 0; // the engine dip of the last hit to the player's car (hitDip)
  let dipT = -9;
  function crashAt(x, z, strength, own = false) {
    if (!ready) return;
    const now = ctx.currentTime;
    if (now - lastCrash < 0.1 || strength < 1.5) return;
    spatial(x, z, HEARING);
    const s = clamp(strength / 18, 0.08, 1);
    // (0.4 + 0.6 s before: a hard hit sat 13 dB under the engine)
    const vg = sp.gain * (0.55 + 0.6 * s);
    if (vg <= 0.01) return;
    lastCrash = now;
    if (own) {
      dipV = hitDip(strength);
      dipT = now;
    }
    voices.play(bus.effects, vg, sp.pan, (v, t) => {
      // the body blow grows on past a medium hit (strength 9): a strength
      // 30 crash was 2.3 dB over a strength 10 one, inside the spread of
      // the random variant and pitch (the soak's order check failed on it)
      v.add(`thud${Math.floor(rng.next() * 3)}`, t, 1 + 0.7 * Math.max(0, s - 0.5), 0.85 + 0.3 * rng.next());
      if (strength > 2.5) {
        // metal: the crunch through a few resonances picked per hit
        const bands = [];
        for (let k = 0; k < 3; k++) bands.push([400 + rng.next() * 3400, 3 + rng.next() * 6, 1.4]);
        v.add(`crunch${Math.floor(rng.next() * 2)}`, t + 0.004, 0.35 + 0.6 * s, 0.85 + 0.3 * rng.next(), bands);
      }
      if (strength > 11) v.add(`glass${Math.floor(rng.next() * 2)}`, t + 0.01, 0.5 * s, 0.9 + 0.2 * rng.next());
    });
  }
  function posOf(c) {
    return c && Number.isFinite(c.x) ? c : game.player;
  }
  function onImpact(c, strength) {
    if (!ready) return;
    const st = fin(strength);
    const own = game.player.mode !== 'foot' && c === game.player.vehicle;
    if (own) {
      scrapeT = ctx.currentTime;
      scrapeLevel = clamp(0.15 + st / 10, 0.15, 0.55);
    }
    const q = posOf(c);
    crashAt(q.x, q.z, st, own);
  }
  // A light prop knocked over by a car (a fence, a bench, a sign: they
  // give way at any speed, world/propsolid.js): a soft bump, at walking
  // pace too (crashAt is silent under 1.5 m/s), once per 0.08 s.
  let lastProp = -1;
  function onPropBreak(e) {
    if (!ready || !e) return;
    const now = ctx.currentTime;
    if (now - lastProp < 0.08) return;
    spatial(fin(e.x), fin(e.z), HEARING);
    const s = clamp(fin(e.speed) / 15, 0.15, 1);
    const vg = sp.gain * (0.4 + 0.45 * s);
    if (vg <= 0.01) return;
    lastProp = now;
    voices.play(bus.effects, vg, sp.pan, (v, t) => {
      v.add(`thud${Math.floor(rng.next() * 3)}`, t, 0.8, 1.05 + 0.3 * rng.next());
      // the thing itself giving way: a short, higher clatter (the bump
      // alone was lost under the engine on a phone speaker)
      v.add(`crunch${Math.floor(rng.next() * 2)}`, t + 0.006, 0.14 + 0.3 * s, 1.25 + 0.3 * rng.next());
    });
    if (sp.d < 8 && game.player.mode !== 'foot') {
      const d = 0.5 * hitDip(fin(e.speed) * 0.4);
      if (d > dipV * Math.exp(-(now - dipT) / HIT_DIP_TAU)) {
        dipV = d;
        dipT = now;
      }
    }
  }
  function onCrash(a, b, strength) {
    if (!ready) return;
    const ca = posOf(a);
    const cb = posOf(b);
    const pc = game.player.mode !== 'foot' ? game.player.vehicle : null;
    crashAt((fin(ca.x) + fin(cb.x)) / 2, (fin(ca.z) + fin(cb.z)) / 2, fin(strength), !!pc && (a === pc || b === pc));
  }
  // BOOST (game event { craft, on, vehicle }): a whoosh and the turbo spooling
  // up on the way in, the blow-off valve dumping on the way out.
  function onBoost(e) {
    if (!e || !game.player || e.vehicle !== game.player.vehicle || !ctx || !voices || !bus.engine) return;
    if (e.on) {
      // a rising filtered-noise sweep on the effects bus: it was the plain
      // whoosh at 0.35 under the engine bus and could not be heard
      voices.raw(buf('boostWhoosh') ? 'boostWhoosh' : 'whoosh', bus.effects, 0.8, 1);
      if (e.craft === 'car') pv.boost = 1;
    } else if (e.craft === 'car') {
      voices.raw('blowoff', bus.engine, 0.4, 0.9 + 0.2 * rng.next());
    }
  }

  function onEnter(v) {
    if (!ready) return;
    const now = ctx.currentTime;
    const crank = !!v && (v.kind === 'car' || v.kind === 'boat' || (v.kind === 'plane' && !isJet(v)));
    enterT = now;
    enterCrank = crank;
    // A motorcycle has no door: no latch, no slam (the seen move, core/boarding.js).
    const door = !(v && v.spec && v.spec.body === 'bike');
    voices.play(bus.effects, 0.7, 0, (vc, t) => {
      if (door) vc.add('doorOpen', t, 0.8, 1);
      if (door) vc.add('doorClose', t + 0.5, 1, v && v.kind === 'boat' ? 1.3 : 1);
      if (crank) vc.add('crank', t + 0.8, 0.55, v.kind === 'boat' ? 1.2 : v.kind === 'plane' ? 0.85 : 1);
    });
  }
  function onExit(v) {
    if (!ready) return;
    if (v && v.spec && v.spec.body === 'bike') return;
    // With the door as it is seen (core/boarding.js): open at the press, shut as the player walks off.
    voices.play(bus.effects, 0.7, 0, (vc, t) => {
      vc.add('doorOpen', t + 0.02, 0.8, 1);
      vc.add('doorClose', t + 0.44, 0.9, v && v.kind === 'boat' ? 1.3 : 1);
    });
  }
  // A menu press (ui/press.js). The pause menu shuts the master gain, so this short tick goes
  // straight to the output at the player's own levels (master, sound effects, mute all). It is
  // made on the tap (two nodes, freed when it ends), never per frame. kind 1: the main action.
  let tapAt = -1;
  function uiTap(kind = 0) {
    if (!ctx || hidden || ctx.state !== 'running') return false;
    const L = categoryLevels(vol, muted);
    const level = L.master * L.effects * vol.ui * UI_TAP_LEVEL;
    const t = ctx.currentTime;
    if (!(level > 0) || t - tapAt < 0.05) return false;
    tapAt = t;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(kind === 1 ? 660 : 880, t);
    o.frequency.exponentialRampToValueAtTime(kind === 1 ? 1320 : 1175, t + 0.045);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (kind === 1 ? 0.11 : 0.06));
    o.connect(g);
    g.connect(ctx.destination);
    o.start(t);
    o.stop(t + 0.13);
    o.onended = () => { o.disconnect(); g.disconnect(); };
    return true;
  }
  function uiShot(name, g) {
    if (!ready) return;
    voices.play(bus.ui, g, 0, (v, t) => v.add(name, t, 1, 1));
  }
  // ---- the reward note (src/audio/combo.js) ----
  // Every score in a chain plays one step higher: a run of near misses,
  // drifts and smashes plays a rising tune (they were all the same click).
  const combo = createCombo();
  function flowNote(strong) {
    if (!ready) return;
    if (!buf('ding')) {
      uiShot(strong ? 'checkpoint' : 'click', 0.5);
      return;
    }
    const rate = semisRate(comboSemis(combo.hit(ctx.currentTime)));
    voices.play(bus.ui, strong ? 0.62 : 0.5, 0, (v, t) => {
      v.add('ding', t, 1, rate);
      if (strong) v.add('ding', t + 0.07, 0.55, rate * 1.4983); // a fifth above: the bigger moments ring twice
    });
  }
  // A run of quick notes: up for a win (first step, how many), or a
  // scatter of high ones for points paid in (coins).
  function dingRun(from, n, gap, g, scatter = false, wait = 0) {
    if (!ready || !buf('ding')) return;
    voices.play(bus.ui, g, 0, (v, t) => {
      for (let k = 0; k < n; k++) {
        const step = scatter ? from + Math.floor(rng.next() * 5) : from + k;
        v.add('ding', t + wait + k * gap, scatter ? 0.5 + 0.5 * rng.next() : 0.7 + 0.3 * (k / Math.max(1, n - 1)), semisRate(comboSemis(step)));
      }
    });
  }
  function onStunt(e) {
    if (!e || !e.player || !e.ok || !(e.points > 0)) return;
    const n = e.medal === 'gold' ? 5 : e.medal === 'silver' ? 4 : e.medal === 'bronze' ? 3 : 0;
    if (n) dingRun(e.medal === 'gold' ? 5 : 3, n, 0.075, 0.6, false, 0.16);
    if (ready) cheer(e.medal);
  }
  // ---- people shout (src/audio/streetlife.js) ----
  let yellT = 0;
  let lastYell = '';
  function onPedStartled(ped) {
    if (!ready || !ped) return;
    const now = ctx.currentTime;
    if (now < yellT || lowPriority()) return;
    spatial(ped.x, ped.z, 48);
    if (sp.gain < 0.01) return;
    const c = game.player.mode === 'foot' ? null : game.player.vehicle;
    const name = pickYell(rng, lastYell, c ? clamp(Math.abs(fin(c.speed)) / 18, 0, 1) : 0);
    if (!buf(name)) return;
    lastYell = name;
    yellT = now + 0.15 + 0.3 * rng.next();
    voices.play(bus.effects, clamp(0.25 + 1.5 * sp.gain, 0, 1), sp.pan, (v, t) => v.add(name, t + 0.1 * rng.next(), 1, 0.88 + 0.3 * rng.next()), distanceLowpass(sp.d, 70));
  }

  // A flow tier up: the bigger chime, louder than the plain one and
  // raised a whole tone per tier (x2 as made, x5 three whole tones up).
  function onFlowTier(tier) {
    if (!ready) return;
    const rate = Math.pow(2, (2 * Math.max(0, Math.min(3, (tier | 0) - 2))) / 12);
    voices.play(bus.ui, 0.85, 0, (v, t) => v.add('chimeTier', t, 1, rate));
  }
  function onSplash(a, b) {
    if (!ready) return;
    let x = fin(game.player.x);
    let z = fin(game.player.z);
    if (a && typeof a === 'object' && Number.isFinite(a.x)) {
      x = a.x;
      z = a.z;
    } else if (Number.isFinite(a) && Number.isFinite(b)) {
      x = a;
      z = b;
    }
    spatial(x, z, HEARING);
    voices.play(bus.effects, sp.gain * 0.7, sp.pan, (v, t) => v.add('splash', t, 1, 0.9 + 0.2 * rng.next()));
  }

  // ---- combat sounds (docs/COMBAT.md events) ----
  // Weapon sounds are single shots; rattle comes from the fire rate.
  // Everything is positioned: distance falloff, stereo pan, and a delay
  // for sound travel. Quiet detail sounds give way when voices run low.
  const GUNS = {
    pistol: { buf: 'gunPistol', n: 3, g: 1.15, range: 200, gap: 0.03, last: -9, casing: true },
    smg: { buf: 'gunSmg', n: 3, g: 0.9, range: 200, gap: 0.05, last: -9, casing: true },
    scatter: { buf: 'gunScatter', n: 1, g: 1, range: 260, gap: 0.2, last: -9 },
    lobber: { buf: 'gunLobber', n: 1, g: 0.9, range: 220, gap: 0.2, last: -9 },
    coax: { buf: 'gunRifle', n: 2, g: 0.7, range: 240, gap: 0.06, last: -9 }, // tank (task 32)
    nosegun: { buf: 'gunCannon', n: 2, g: 0.75, range: 280, gap: 0.04, last: -9 },
  };
  const lastC = { impact: -9, hit: -9, down: -9, whiz: -9, reload: -9, melee: -9, casing: -9, mark: -9, kill: -9, land: -9, part: -9 };
  // Distance dulls a sound: air absorbs the highs.
  const distLp = distanceLowpass;
  const lowPriority = () => voices.count >= MAX_VOICES - 2;
  const SOUND_V = 340;
  function combatGate(key, gap) {
    const now = ctx.currentTime;
    if (now - lastC[key] < gap) return false;
    lastC[key] = now;
    return true;
  }
  function ownShot(shooter) {
    const pl = game.player;
    return !!pl && (shooter === pl.walker || shooter === pl);
  }
  function onShot(e) {
    if (!ready || !e) return;
    const w = e.weapon;
    const x = fin(e.x);
    const z = fin(e.z);
    if (w === 'wrench') {
      if (e.hitKind === 'none' && combatGate('melee', 0.1)) {
        spatial(x, z, 50);
        voices.play(bus.effects, sp.gain * 0.35, sp.pan, (v, t) => v.add(`whoosh${Math.floor(rng.next() * 2)}`, t, 1, 1.5 + rng.next() * 0.3));
      }
      return;
    }
    if (w === 'fizz' || w === 'sticky') {
      // Pin out, then the toss.
      spatial(x, z, 60);
      voices.play(bus.effects, sp.gain * 0.5, sp.pan, (v, t) => {
        v.add('pin', t, 0.8, 0.95 + rng.next() * 0.1);
        v.add(`whoosh${Math.floor(rng.next() * 2)}`, t + 0.08, 0.5, 1.3);
      });
      return;
    }
    if (w === 'bomb' || w === 'missile' || w === 'cannon') return; // sounds come from `launch`
    const def = GUNS[w];
    if (!def) return;
    const own = ownShot(e.shooter);
    const now = ctx.currentTime;
    if (now - def.last >= def.gap && (own || !lowPriority())) {
      def.last = now;
      spatial(x, z, def.range);
      const delay = own ? 0 : Math.min(0.6, sp.d / SOUND_V);
      const name = def.n > 1 ? `${def.buf}${Math.floor(rng.next() * def.n)}` : def.buf;
      const rate = 0.95 + rng.next() * 0.1;
      // between buildings: a slap-back echo off the facades
      const enc = clamp(place.enclosure, 0, 1);
      const casing = own && def.casing && game.player.mode === 'foot' && combatGate('casing', 0.12);
      voices.play(bus.effects, sp.gain * def.g, sp.pan, (v, t) => {
        v.add(name, t + delay, 1, rate);
        if (enc > 0.2) v.add(name, t + delay + 0.05 + 0.12 * (1 - enc), 0.3 * enc, rate * 0.97);
        if (casing) v.add(`casing${Math.floor(rng.next() * 2)}`, t + 0.3 + rng.next() * 0.1, 0.22, 0.9 + rng.next() * 0.2);
      }, own ? 0 : distLp(sp.d, 150));
    }
    if (w === 'lobber') return;
    // A bullet passing close to the player (not their own).
    const hx = fin(e.hx, x);
    const hz = fin(e.hz, z);
    const pl = game.player;
    if (!own && pl && !lowPriority()) {
      const sx = hx - x;
      const sz = hz - z;
      const l2 = sx * sx + sz * sz;
      if (l2 > 4) {
        const t = clamp(((fin(pl.x) - x) * sx + (fin(pl.z) - z) * sz) / l2, 0, 1);
        const cx = x + sx * t;
        const cz = z + sz * t;
        const dd = Math.hypot(cx - fin(pl.x), cz - fin(pl.z));
        if (dd < 3.5 && t > 0.02 && combatGate('whiz', 0.08)) {
          spatial(cx, cz, 60);
          voices.play(bus.effects, 0.6 * (1 - dd / 3.5), sp.pan, (v, tt) => v.add(`whiz${Math.floor(rng.next() * 2)}`, tt, 1, 0.9 + rng.next() * 0.3));
        }
      }
    }
    // Strikes on walls and ground (people and craft sound from `hit`).
    if ((e.hitKind === 'wall' || e.hitKind === 'ground') && !lowPriority() && combatGate('impact', 0.045)) {
      spatial(hx, hz, 55);
      const rico = rng.next() < 0.3;
      voices.play(bus.effects, sp.gain * (rico ? 0.5 : 0.6), sp.pan, (v, t) => {
        v.add(`impactConcrete${Math.floor(rng.next() * 3)}`, t, 1, (e.hitKind === 'ground' ? 0.8 : 1) + rng.next() * 0.15);
        if (rico) v.add(`ricochet${Math.floor(rng.next() * 2)}`, t + 0.01, 0.8, 0.9 + rng.next() * 0.3);
      }, distLp(sp.d, 80));
    }
  }
  // The player's own hit (REVAMP 6.7 sound hooks): a dry tick, not
  // positioned; a kill adds the falling two-note cue 40 ms after it.
  let markAt = -9;
  function hitMarker(e) {
    if (!e.byPlayer || e.kind === 'fire' || e.kind === 'blast' || !combatGate('mark', 0.05)) return;
    markAt = ctx.currentTime;
    voices.play(bus.ui || bus.effects, 0.42, 0, (v, t) => v.add('hitTick', t, 1, e.mat === 'metal' ? 0.9 : 1));
  }
  function onKill(e) {
    if (!ready || !e || !e.byPlayer || !combatGate('kill', 0.06)) return;
    const now = ctx.currentTime;
    const at = Math.max(0, markAt + 0.04 - now);
    voices.play(bus.ui || bus.effects, 0.5, 0, (v, t) => v.add('killCue', t + at, 1, 1));
  }
  // A body hits the ground: the fall thud where it lands.
  function onBodyLand(e) {
    if (!ready || !e || lowPriority() || !combatGate('land', 0.05)) return;
    spatial(fin(e.x), fin(e.z), 60);
    if (sp.gain < 0.01) return;
    voices.play(bus.effects, sp.gain * 0.7, sp.pan, (v, t) => v.add(`thud${Math.floor(rng.next() * 3)}`, t, 1, 1.05 + rng.next() * 0.15));
  }
  // A thrown part lands (combatfx sends at most 4 per blast): a metal clatter.
  function onPartLand(e) {
    if (!ready || !e || lowPriority() || !combatGate('part', 0.04)) return;
    spatial(fin(e.x), fin(e.z), 80);
    if (sp.gain < 0.01) return;
    const heavy = e.part === 'wheel' || e.part === 'door' || e.part === 'hood';
    voices.play(bus.effects, sp.gain * (heavy ? 0.65 : 0.45), sp.pan, (v, t) => {
      v.add(`impactMetal${Math.floor(rng.next() * 3)}`, t, 1, heavy ? 0.6 + rng.next() * 0.1 : 0.9 + rng.next() * 0.2);
      if (heavy) v.add(`clank${Math.floor(rng.next() * 2)}`, t + 0.01, 0.6, 0.7);
    }, distLp(sp.d, 90));
  }
  function onHit(e) {
    if (!ready || !e || !e.target) return;
    const k = e.kind;
    hitMarker(e);
    if (k !== 'bullet' && k !== 'melee') return;
    if (lowPriority() && !ownShot(e.source)) return;
    if (!combatGate('hit', 0.035)) return;
    const craft = !!(e.target.spec && e.target.hp === undefined);
    spatial(fin(e.x), fin(e.z), 70);
    const g = sp.gain;
    voices.play(bus.effects, g * (k === 'melee' ? 1 : 0.7), sp.pan, (v, t) => {
      if (k === 'melee') {
        v.add(`thwack${Math.floor(rng.next() * 2)}`, t, 1, 0.9 + rng.next() * 0.2);
        if (craft) v.add(`clank${Math.floor(rng.next() * 2)}`, t, 0.6, 0.8);
      } else if (craft) {
        v.add(`impactMetal${Math.floor(rng.next() * 3)}`, t, 0.9, 0.9 + rng.next() * 0.25);
        if (rng.next() < 0.3) v.add(`ricochet${Math.floor(rng.next() * 2)}`, t + 0.01, 0.5, 1);
      } else {
        v.add(`bodyHit${Math.floor(rng.next() * 2)}`, t, 1, 0.9 + rng.next() * 0.25);
      }
    });
  }
  function onDown(e) {
    if (!ready || !e || !e.target || (e.target.spec && e.target.hp === undefined)) return;
    if (e.target.rag) return; // a tumbling body thuds when it lands (bodyLand)
    if (lowPriority() || !combatGate('down', 0.08)) return;
    spatial(fin(e.target.x), fin(e.target.z), 60);
    voices.play(bus.effects, sp.gain * 0.6, sp.pan, (v, t) => v.add(`thud${Math.floor(rng.next() * 3)}`, t + 0.05, 1, 1.1));
  }
  // Explosions are layered: crack (near only), body, rumble tail and
  // debris rain (near only). Size from `size` and `radius`; sound arrives
  // late by distance / speed of sound and duller with distance.
  function onExplosion(e) {
    if (!ready || !e) return;
    const rad = clamp(fin(e.radius, 6), 1, 48);
    // Merged mine blast (core/mines.js): level 0..1 adds a deeper, longer roll.
    const mega = e.count > 1 ? clamp(fin(e.level, 0), 0, 1) : -1;
    const sizeK = e.size === 'huge' ? 1.5 : e.size === 'big' ? 1.2 : e.size === 'small' ? 0.85 : 1;
    const k = clamp(Math.sqrt(rad / 8) * sizeK, 0.5, mega > 0 ? 2.2 + 0.6 * mega : 2.2);
    const range = 350 + 350 * k;
    spatial(fin(e.x), fin(e.z), range);
    const d = sp.d;
    if (d >= range) return;
    const near = Math.min(1, 25 / Math.max(5, d));
    const g = Math.pow(1 - d / range, 1.2) * (0.3 + 0.7 * near) * clamp(0.55 + 0.3 * k, 0.5, 1.2);
    if (g < 0.01) return;
    const delay = travelDelay(d, 0.5); // REVAMP 6.7: at most 0.5 s late
    const pan = sp.pan * (d < 8 ? d / 8 : 1);
    const lp = distLp(d, 160);
    if (e.puff) {
      voices.play(bus.effects, g * 0.4, pan, (v, t) => v.add('thud0', t + delay, 1, 0.8), lp);
      return;
    }
    const rate = clamp(1.15 - 0.22 * k, 0.65, 1.15) * (0.96 + 0.08 * rng.next());
    const crackG = clamp(1 - d / 300, 0, 1);
    const pick = () => Math.floor(rng.next() * 2);
    voices.play(bus.effects, Math.min(1.3, g), pan, (v, t) => {
      const t0 = t + delay;
      // Three layers: crack at 0 ms, thump at 0 ms, the rumble tail from 60 ms.
      if (crackG > 0.02) v.add(`blastCrack${pick()}`, t0, 0.9 * crackG, rate * 1.1);
      v.add('blastThump', t0, 0.9, clamp(1.1 - 0.12 * k, 0.8, 1.1));
      v.add(`blastBody${pick()}`, t0 + 0.003, 0.85, rate);
      v.add('blastTail', t0 + 0.06, 0.5 + 0.2 * k + 0.4 * (1 - near), rate * 0.95);
      if (k > 1.3) v.add(`blastBody${pick()}`, t0 + 0.06, 0.5, rate * 0.7);
      if (mega >= 0) {
        v.add('blastThump', t0 + 0.12, 0.6 + 0.3 * mega, 0.72 - 0.14 * mega);
        v.add('blastTail', t0 + 0.2, 0.5 + 0.5 * mega, 0.62 - 0.12 * mega);
        if (mega >= 0.5) v.add(`blastBody${pick()}`, t0 + 0.35, 0.45 + 0.3 * mega, 0.5);
      }
      if (d < 90) v.add(`debris${pick()}`, t0 + 0.2 + 0.1 * rng.next(), 0.55 * (1 - d / 90), 0.9 + 0.2 * rng.next());
    }, lp);
    // music and the ambience step back for a moment
    const now = ctx.currentTime;
    // Music ducks 6 dB for 0.8 s when the blast is within 60 m.
    const dk = Math.max(d < 60 ? 0.5 : 0, clamp(g * 0.9, 0, 0.75));
    if (musicDuck) {
      musicDuck.gain.cancelScheduledValues(now);
      musicDuck.gain.setTargetAtTime(1 - dk, now + delay, 0.03);
      musicDuck.gain.setTargetAtTime(1, now + delay + 0.8, 1.2);
    }
    if (boomDuck) {
      boomDuck.gain.cancelScheduledValues(now);
      boomDuck.gain.setTargetAtTime(1 - dk * 0.6, now + delay, 0.03);
      boomDuck.gain.setTargetAtTime(1, now + delay + 0.6, 1);
    }
  }
  // ---- burning hulls (hullBurn {id, on, x, z}): a fire crackle loop on the
  // nearest two; the rest are not heard ----
  const HULLS = 6;
  const hullOn = [];
  for (let i = 0; i < HULLS; i++) hullOn.push({ id: -2, x: 0, z: 0, on: false });
  let fireLoops = null;
  function onHullBurn(e) {
    if (!e) return;
    let free = null;
    for (let i = 0; i < HULLS; i++) {
      const h = hullOn[i];
      if (h.on && h.id === e.id) {
        if (!e.on) h.on = false;
        return;
      }
      if (!h.on && !free) free = h;
    }
    if (!e.on || !free) return;
    free.on = true;
    free.id = e.id;
    free.x = fin(e.x);
    free.z = fin(e.z);
  }
  function buildFireLoops() {
    if (!buf('fireCrackle')) return null;
    const mk = () => {
      const pan = panNode(bus.effects);
      const g = gainNode(0, pan || bus.effects);
      const s = loopSrc('fireCrackle', g, 0.9 + rng.next() * 0.2);
      return { pan, g, s };
    };
    return [mk(), mk()];
  }
  function updateFire(now) {
    let any = false;
    for (let i = 0; i < HULLS; i++) if (hullOn[i].on) any = true;
    if (!any && !fireLoops) return;
    if (!fireLoops) fireLoops = buildFireLoops();
    if (!fireLoops) return;
    // The two nearest burning hulls get the two loops.
    let a = -1, b = -1, da = Infinity, db = Infinity;
    const p = game.player;
    for (let i = 0; i < HULLS; i++) {
      const h = hullOn[i];
      if (!h.on) continue;
      const d = Math.hypot(h.x - fin(p.x), h.z - fin(p.z));
      if (d < da) {
        b = a;
        db = da;
        a = i;
        da = d;
      } else if (d < db) {
        b = i;
        db = d;
      }
    }
    for (let k = 0; k < 2; k++) {
      const L = fireLoops[k];
      const i = k === 0 ? a : b;
      if (i < 0) {
        set(L.g.gain, 0, now, 0.3);
        continue;
      }
      spatial(hullOn[i].x, hullOn[i].z, 70);
      set(L.g.gain, sp.gain * 0.5, now, 0.2);
      if (L.pan) set(L.pan.pan, sp.pan, now, 0.1);
    }
  }
  // ---- arms (docs/ARMS.md section 7) ----
  function onLaunch(e) {
    if (!ready || !e) return;
    spatial(fin(e.x), fin(e.z), 260);
    const own = ownShot(e.shooter);
    if (!own && lowPriority()) return;
    const w = e.weapon;
    voices.play(bus.effects, sp.gain, sp.pan, (v, t) => {
      if (w === 'missile') {
        v.add('rocketLaunch', t, 1, 0.92 + rng.next() * 0.1);
      } else if (w === 'bomb') {
        v.add(`clank${Math.floor(rng.next() * 2)}`, t, 0.8, 0.55);
      } else if (w === 'cannon') {
        v.add('tankBoom', t, 1, 0.95 + rng.next() * 0.08); // tank (task 32)
        v.add('blastTail', t + 0.04, 0.45, 1.15);
      } else {
        v.add('rocketLaunch', t, 0.8, 1.1);
        v.add('gunScatter', t, 0.6, 0.6);
      }
    });
  }
  function onBombFall(e) {
    if (!ready || !e) return;
    spatial(fin(e.x), fin(e.z), 300);
    // The whistle lasts about the fall; a high drop starts it later.
    const fall = Math.sqrt(Math.max(0, 2 * fin(e.y) / 9.81));
    const start = Math.max(0, fall - 2.6);
    voices.play(bus.effects, sp.gain * 0.7, sp.pan, (v, t) => v.add('whistle', t + start, 1, 1));
  }
  function onLock(e) {
    if (!ready || !e || !game.player || e.craft !== game.player.vehicle) return;
    if (e.state === 'lost') return;
    voices.play(bus.ui, 0.45, 0, (v, t) => {
      if (e.state === 'locked') v.add('lockOn', t, 1, 1);
      else v.add('lockSeek', t, 1, 1);
    });
  }
  function onSticky(e) {
    if (!ready || !e || !e.on) return;
    spatial(fin(e.x), fin(e.z), 40);
    if (sp.gain < 0.02) return;
    voices.play(bus.effects, sp.gain * (e.beep ? 0.35 : 0.6), sp.pan, (v, t) => {
      if (e.beep) v.add('beep', t, 1, 1);
      else v.add(`thud${Math.floor(rng.next() * 3)}`, t, 0.7, 1.6);
    });
  }
  function onDetonate() {
    if (!ready) return;
    voices.play(bus.effects, 0.5, 0, (v, t) => v.add('emptyClick', t, 1, 0.7));
  }
  function onBounce(e) {
    if (!ready || !e || voices.count >= MAX_VOICES - 1) return;
    spatial(fin(e.x), fin(e.z), 40);
    if (sp.gain < 0.02) return;
    voices.play(bus.effects, sp.gain * Math.min(0.6, fin(e.v) / 15), sp.pan, (v, t) => v.add(`tink${Math.floor(rng.next() * 2)}`, t, 1, 0.9 + rng.next() * 0.2));
  }
  function onBurning(e) {
    if (!ready || !e || !e.on || !e.craft) return;
    spatial(fin(e.craft.x), fin(e.craft.z), 90);
    voices.play(bus.effects, sp.gain * 0.45, sp.pan, (v, t) => v.add('whoosh0', t, 1, 0.55));
  }
  function onReload(e) {
    if (!ready || !e || !e.actor || lowPriority() || !combatGate('reload', 0.05)) return;
    const def = WEAPONS[e.weapon];
    if (!def || !def.reload) return;
    spatial(fin(e.actor.x), fin(e.actor.z), 45);
    const g = sp.gain * 0.55;
    const tEnd = Math.max(0.25, def.reload * 0.75);
    voices.play(bus.effects, g, sp.pan, (v, t) => {
      v.add('reloadA', t + 0.12, 1, 0.95 + rng.next() * 0.1);
      v.add('reloadB', t + tEnd, 1, 0.95 + rng.next() * 0.1);
    });
  }
  function onEmpty(e) {
    if (!ready || !e || !e.actor || lowPriority()) return;
    spatial(fin(e.actor.x), fin(e.actor.z), 35);
    voices.play(bus.effects, sp.gain * 0.35, sp.pan, (v, t) => v.add('emptyClick', t + 0.1, 1, 1));
  }
  function onSwitch(e) {
    if (!ready || !e || !e.actor || !ownShot(e.actor)) return;
    voices.play(bus.effects, 0.3, 0, (v, t) => v.add('reloadA', t, 1, 1.25));
  }
  function onPlayerDown() {
    if (!ready) return;
    voices.play(bus.effects, 0.7, 0, (v, t) => {
      v.add('thud0', t, 1, 0.8);
      v.add('bodyHit0', t + 0.02, 0.8, 0.8);
    });
  }
  function guard(fn) {
    return (a, b, c) => {
      try {
        if (ctx && !disposed) fn(a, b, c);
      } catch {
        /* never let audio break the game */
      }
    };
  }

  // ---- music (src/audio/music.js) ----
  const mus = { comp: null, bar: 0, nextT: 0, panL: null, panR: null, flip: false };
  function updateMusic(now) {
    if (!musicBus || !buf('m:kick')) return;
    const play = vol.musicOn && vol.music > 0 && !muted && !vol.muteAll && vol.master > 0;
    updateRadio(now, play);
    // a station on air replaces the background score (it fades out and back);
    // in a car or boat the score stays silent even with the radio off
    if (!play || (radioPlayer && (radioPlayer.onAir || !radioPlayer.bgOn))) {
      mus.nextT = 0;
      return;
    }
    if (!mus.comp) {
      mus.comp = createComposer(createRng(0x5eed + (hashId(game.seed) % 997)));
      mus.bus = bgBus || musicBus;
      mus.panL = panNode(mus.bus, -0.35) || mus.bus;
      mus.panR = panNode(mus.bus, 0.35) || mus.bus;
    }
    const barS = 240 / mus.comp.tempo;
    if (mus.nextT < now + 0.05) mus.nextT = now + 0.15;
    // schedule AHEAD seconds ahead, like the radio (rides out a held main thread)
    for (let k = 0; k < 2 && mus.nextT < now + AHEAD; k++) {
      scheduleBar(ctx, buf, mus.comp.bar(mus.bar++), mus.nextT, barS, mus);
      mus.nextT += barS;
    }
  }
  // ---- the car radio (audio/radioplayer.js, docs/AUDIO.md) ----
  // The venue's music: tuned without the radio's static (one tick with the
  // music off does the tuning), scheduled from the same pump as the radio.
  // Not played with the lighter sound on (a phone that drops out).
  function updateVenue(now, play) {
    if (!venuePlayer) return;
    const want = venueOn && !light && play && !hidden;
    if (!want) {
      venuePlayer.tick(now, false, false);
      venueId = -1;
      return;
    }
    if (venueId !== venue.id) {
      venueId = venue.id;
      venuePlayer.setStation(venueStation(venue.id));
      venuePlayer.tick(now, true, false);
      return;
    }
    venuePlayer.tick(now, true, true);
  }
  // Which venue, how loud and from where: looked up with the place probe.
  function probeVenue(x, z) {
    nearestVenue(game.city && game.city.fronts, x, z, venue);
  }
  function levelVenue(now, night, inCar, alt) {
    if (!venueG) return;
    const own = !!(radioPlayer && radioPlayer.onAir && inCar);
    const lvl = venue.id >= 0 && alt < 0.05 ? venueLevel(venue.d, night, inCar, own) : 0;
    venueLvl = lvl;
    // keeps playing while it fades to nothing, then stops being scheduled
    venueOn = lvl > 0.002 || (venueOn && venueG.gain.value > 0.004);
    set(venueG.gain, VENUE_GAIN * lvl, now, 0.6);
    if (lvl > 0) {
      set(venueLp.frequency, venueLowpass(venue.d, inCar), now, 0.4);
      spatial(venue.x, venue.z, 60);
      if (venuePan) set(venuePan.pan, 0.7 * sp.pan, now, 0.3);
    }
  }
  function updateRadio(now, play) {
    if (!radioPlayer) return;
    const m = game.player ? game.player.mode : 'foot';
    radioPlayer.tick(now, canListen(m), play && !hidden);
    updateVenue(now, play);
    const live = !!(radioPlayer.onAir && play && !hidden);
    if (live !== radioLive) {
      radioLive = live;
      radioMix(live, rmix);
      applyBus();
    }
    // music steps back under a close siren, on its own gain after the explosion duck
    if (sirenDuck) {
      const want = (sirenNear ? 0.55 : 1) * (waveOn ? WAVE_MUSIC : 1);
      if (want !== sirenDuckV) {
        sirenDuckV = want;
        sirenDuck.gain.setTargetAtTime(want, now, 0.2);
      }
    }
  }
  function setStation(id) {
    wantStation = sanitizeStation(id);
    if (radioPlayer) radioPlayer.setStation(wantStation);
  }

  // ---- context life cycle ----
  function onGesture() {
    if (!ctx || disposed || ctx.state === 'running' || hidden) return;
    const p = ctx.resume();
    if (p && p.catch) p.catch(() => {});
  }
  function applyBus() {
    if (!ctx) return;
    const now = ctx.currentTime;
    // master * category: the master node scales everything, each bus its category
    const L = categoryLevels(vol, muted || quiet);
    // faster fall to silence so Mute all is gone well inside 0.1 s
    master.gain.setTargetAtTime(L.master, now, L.master === 0 ? 0.012 : 0.03);
    for (const k of Object.keys(BUS)) {
      const cat = L[BUS_CATEGORY[k]];
      const v = k === 'music' ? cat * rmix.music : cat * vol[k];
      bus[k].gain.setTargetAtTime(solo && k !== 'engine' ? 0 : BUS[k] * v * (k === 'world' && cabinOn ? CABIN.worldIn : 1), now, 0.04);
    }
  }

  // The pause menu silences the game through the master gain; only a hidden
  // app suspends the context. (0.36.1, owner: "if you pause to go into the
  // main menu, when you go back into the game, there's no more audio. If
  // you pause again and go back again, then it works": on Android a
  // suspend() and resume() pair could leave the output silent while the
  // context said 'running'; a pause no longer suspends at all.)
  /** The Tuning screen's rev preview while it sounds (systems/tuning.js), else null. */
  function revNow() {
    const t = game.paused ? game.tuning : null;
    return t && t.isOpen && t.rev && t.rev.active ? t.rev : null;
  }
  function syncQuiet() {
    const rv = revNow();
    const q = !!game.paused && !rv;
    // The other buses stay shut until the game runs again, so nothing leaks as the engine stops.
    const s = !!game.paused && (solo || !!rv);
    if (q === quiet && s === solo) return;
    quiet = q;
    solo = s;
    applyBus();
  }
  function syncRunState() {
    if (!ctx) return;
    syncQuiet();
    const want = !hidden;
    if (want === wantRunning && (!want || ctx.state === 'running')) return;
    // a context the system suspended or interrupted: retry now and then
    const t = nowMs();
    if (want === wantRunning && t < resumeAt) return;
    resumeAt = t + 500;
    wantRunning = want;
    const p = want ? ctx.resume() : ctx.suspend();
    if (p && p.catch) p.catch(() => {});
  }

  function onVisibility() {
    hidden = document.hidden === true;
    // a hidden tab keeps no radio note sounding or waiting
    if (hidden && radioPlayer && ctx) radioPlayer.silence(ctx.currentTime);
    if (hidden && venuePlayer && ctx) venuePlayer.silence(ctx.currentTime);
    syncRunState();
  }

  // One slice a refresh at most, run just after the frame (owner
  // 2026-12-20, "the opening screen is very very choppy"): a message
  // posted from an animation frame callback runs once that frame is drawn.
  // Messages alone ran slices back to back between frames, so the title's
  // frames came late by a slice or two at random. A hidden page (no
  // animation frames) keeps the old way.
  const hasRaf = typeof requestAnimationFrame === 'function' && typeof document !== 'undefined';
  function schedule(fn) {
    if (hasRaf && !document.hidden) requestAnimationFrame(() => post(fn));
    else post(fn);
  }
  function post(fn) {
    if (typeof MessageChannel !== 'undefined') {
      const ch = new MessageChannel();
      ch.port1.onmessage = () => {
        ch.port1.close();
        fn();
      };
      ch.port2.postMessage(0);
    } else {
      setTimeout(fn, 0);
    }
  }
  let pumping = false;
  let extrasBuilt = false;
  function ensurePump() {
    if (!pumping && bank && !disposed) {
      pumping = true;
      schedule(pump);
    }
  }
  // An engine character's loops, generating them on first use.
  function engineReady(ch) {
    if (!ch) return true;
    if (buf(`eng:${ch}:0:off`)) return true;
    if (bank && bank.request(ch)) ensurePump();
    return false;
  }

  function startBank(factory) {
    const c = game.player && game.player.mode !== 'foot' ? game.player.vehicle : null;
    try {
      bank = createBank(factory, { first: engineFor(c) });
    } catch {
      bank = null;
    }
    gen.startMs = nowMs();
  }
  // The title screen starts the bank before the Start tap (no audio
  // context yet: AudioBuffers need none), so sound is there the moment
  // play starts instead of seconds later (owner, 0.58.24: delayed audio).
  function prewarm() {
    if (disposed || bank || ctx || !Ctor || typeof AudioBuffer === 'undefined') return false;
    let made = false;
    try {
      new AudioBuffer({ length: 1, sampleRate: 22050 });
      made = true;
    } catch {
      /* an old browser: the bank waits for the context */
    }
    if (!made) return false;
    startBank({
      sampleRate: 48000,
      createBuffer: (numberOfChannels, length, sampleRate) => new AudioBuffer({ numberOfChannels, length, sampleRate }),
    });
    ensurePump();
    return !!bank;
  }

  function pump() {
    if (disposed || !bank) {
      pumping = false;
      return;
    }
    const t0 = nowMs();
    let r;
    try {
      r = bank.step(ready ? SLICE_MS : FIRST_SLICE_MS);
    } catch {
      bank = null;
      return;
    }
    const e = nowMs() - t0;
    if (ready) gen.lazyMs += e;
    else gen.cpuMs += e;
    gen.slices++;
    if (e > gen.maxSliceMs) gen.maxSliceMs = e;
    if (r && typeof r.then === 'function') {
      // waiting for offline renders on the audio thread
      r.then(() => schedule(pump));
      return;
    }
    try {
      if (!ready && bank.essential) {
        if (!gen.wallMs) gen.wallMs = nowMs() - gen.startMs;
        if (ctx && master) onBankReady();
      }
      if (ready && !extrasBuilt && bank.extras) {
        extrasBuilt = true;
        gen.fullMs = nowMs() - gen.startMs;
        buildSiren();
        buildAmbience();
      }
    } catch {
      /* keep going without the failed part */
    }
    if (!r) {
      schedule(pump);
      return;
    }
    pumping = false;
  }

  function onBankReady() {
    if (ready) return;
    // a convolver needs its response at the context's own rate (a prewarmed bank guessed it)
    if (bank.buffers.ir && bank.buffers.ir.sampleRate !== ctx.sampleRate) bank.buffers.ir = impulse(ctx, createRng(0x5a18));
    if (convolver && bank.buffers.ir) convolver.buffer = bank.buffers.ir;
    buildFx();
    buildSlots();
    ready = true;
  }

  function unlock() {
    if (disposed || !Ctor) return;
    if (ctx) {
      if (ctx.state !== 'running' && !hidden) {
        const p = ctx.resume();
        if (p && p.catch) p.catch(() => {});
      }
      return;
    }
    try {
      // 'interactive' asks for the smallest output buffer the device
      // allows; the context runs at the device's own rate (often 48 kHz
      // on Android), which every buffer here is resampled to as it plays.
      try {
        // 'balanced', not 'interactive': Android Chrome then gives the
        // audio thread a larger buffer, so a busy frame does not underrun
        // it (underruns are heard as crackle on every sound)
        slowCode = codeSpeedMs(nowMs) > SLOW_CODE_MS;
        ctx = new Ctor({ latencyHint: latencyHintFor(typeof location !== 'undefined' ? location.search : '', typeof navigator !== 'undefined' ? navigator.userAgent : '', slowCode) });
      } catch {
        ctx = new Ctor();
      }
      master = gainNode(0, null);
      // Master chain: slow, gentle glue compression (no audible pumping),
      // a fast peak limiter, then a safety curve that is exactly linear
      // below 0.8 and only rounds off what the limiter lets through.
      comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 12;
      comp.ratio.value = 2.5;
      comp.attack.value = 0.006;
      comp.release.value = 0.4;
      limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -4;
      limiter.knee.value = 2;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.001;
      limiter.release.value = 0.12;
      shaper = ctx.createWaveShaper();
      shaper.curve = safetyCurve();
      // oversampled, so the rounding of rare peaks does not alias
      shaper.oversample = '4x';
      // the compressors add automatic make-up gain; trim it back
      // (A1: 0.75 -> 1: the whole mix sat at -22 to -27 dBFS RMS, quiet on
      // a phone; the limiter at -4 dBFS still holds every peak)
      const trim = gainNode(1, limiter);
      master.connect(comp);
      comp.connect(trim);
      limiter.connect(shaper);
      shaper.connect(ctx.destination);
      // Phone-speaker bass: the lows (which a phone cannot move) are
      // turned into their 2nd and 3rd harmonics and mixed in, so booms and
      // engines keep their weight. Three filters and a curve, run once.
      bassIn = biq('lowpass', 140, 0.7, null);
      bassSh = ctx.createWaveShaper();
      bassSh.curve = bassCurve();
      bassSh.oversample = '2x';
      const bassIn2 = biq('lowpass', 140, 0.7, null);
      const bassHp = biq('highpass', 170, 0.7, null);
      const bassLp = biq('lowpass', 750, 0.7, null);
      const bassG = gainNode(BASS_HELPER, comp);
      master.connect(bassIn);
      bassIn.connect(bassIn2);
      bassIn2.connect(bassSh);
      bassSh.connect(bassHp);
      bassHp.connect(bassLp);
      bassLp.connect(bassG);
      // reverb shared by all buses through per-bus sends
      ret = gainNode(0.55, master);
      if (ctx.createConvolver) {
        convolver = ctx.createConvolver();
        convolver.connect(ret);
      }
      sirenDuck = gainNode(1, master);
      musicDuck = gainNode(1, sirenDuck);
      cabinLp = biq('lowpass', CABIN.openHz, 0.5, master);
      for (const k of Object.keys(BUS)) {
        bus[k] = gainNode(BUS[k], k === 'music' ? musicDuck : CABIN_BUSES.includes(k) ? cabinLp : master);
        if (k !== 'ui') {
          send[k] = gainNode(k === 'music' ? 0.12 : 0.1, convolver || null);
          bus[k].connect(send[k]);
        }
      }
      musicBus = bus.music;
      bgBus = gainNode(1, musicBus);
      radioPlayer = createRadioPlayer({
        ctx, out: musicBus, bg: bgBus, getBuf: buf, seed: 0x7a11 + (hashId(game.seed) % 9973), nowMs,
        caption: (text, dur) => { if (api.onCaption) api.onCaption(text, dur); },
      });
      radioPlayer.setStation(wantStation);
      // the venue's music goes with the street sounds (the ambience volume)
      venueG = gainNode(0, bus.world);
      venuePan = panNode(venueG, 0);
      venueLp = biq('lowpass', 800, 0.5, venuePan || venueG);
      venuePlayer = createRadioPlayer({ ctx, out: venueLp, bg: gainNode(0, null), getBuf: buf, seed: 0x7e11 + (hashId(game.seed) % 9973), nowMs });
      boomDuck = gainNode(1, bus.world);
      duck = gainNode(1, boomDuck);
      voices = createVoices(ctx, () => bank && bank.buffers, rng, duck);
    } catch {
      ctx = null;
      return;
    }
    applyBus();
    if (slowCode) lighten();
    wantRunning = true;
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
    // Android Chrome only lets a context start inside a real activation
    // (touchend, pointerup, click, key), not on touchstart: keep trying on
    // each of those until it runs, and again after it is interrupted.
    if (typeof window !== 'undefined' && window.addEventListener) {
      for (const g of GESTURES) window.addEventListener(g, onGesture, { passive: true, capture: true });
    }
    const p = ctx.resume();
    if (p && p.catch) p.catch(() => {});
    syncRunState();

    // generate the sound bank a few milliseconds at a time, unless the
    // title screen already started it (prewarm): then it may be done
    if (!bank) startBank(ctx);
    else if (bank.essential) onBankReady();
    ensurePump();

    const ev = game.events;
    if (ev && !unsubs.length) {
      unsubs.push(
        ev.on('vehicleImpact', guard(onImpact)),
        ev.on('vehicleCrash', guard(onCrash)),
        ev.on('propBreak', guard(onPropBreak)),
        ev.on('enter', guard(onEnter)),
        ev.on('boost', guard(onBoost)),
        ev.on('exit', guard(onExit)),
        // (from the flow system a click or checkpoint is a score: the climbing note)
        ev.on('ui', guard((from) => { if (from === 'flow') flowNote(false); else uiShot('click', 0.5); })),
        ev.on('reward', guard(() => uiShot('chime', 0.6))),
        ev.on('reward', guard((a, from) => { if (from === 'flow') dingRun(6, 7, 0.05, 0.4, true, 0.22); })), // points paid in: coins after the chime
        ev.on('stunt', guard(onStunt)),
        ev.on('pedStartled', guard(onPedStartled)),
        ev.on('carHonk', guard(onCarHonk)),
        ev.on('pedWatches', guard(onPedWatches)),
        ev.on('bought', guard(() => dingRun(6, 6, 0.05, 0.4, true))),
        ev.on('unlocked', guard(() => dingRun(2, 6, 0.07, 0.6))),
        ev.on('pickup', guard(() => dingRun(7, 2, 0.08, 0.5))),
        // Every other success the HUD celebrates gets the same chime, so a
        // job paid, a secret, a hidden spot, a garage, an adventure or a
        // turf mark never lands in silence beside a chiming street event.
        ev.on('jobDone', guard(() => uiShot('chime', 0.6))),
        ev.on('storyResult', guard(() => uiShot('chime', 0.6))),
        ev.on('secret', guard(() => uiShot('chime', 0.55))),
        ev.on('hiddenSpot', guard(() => uiShot('chime', 0.55))),
        ev.on('garageFound', guard(() => uiShot('chime', 0.55))),
        ev.on('adventureDone', guard(() => uiShot('chime', 0.6))),
        ev.on('turfMark', guard(() => uiShot('chime', 0.5))),
        ev.on('flowTier', guard(onFlowTier)),
        ev.on('heatWave', guard((on) => { waveOn = !!on; })),
        ev.on('fail', guard(() => { combo.reset(); uiShot('fail', 0.6); })),
        ev.on('checkpoint', guard((from) => { if (from === 'flow') flowNote(true); else uiShot('checkpoint', 0.5); })),
        ev.on('splash', guard(onSplash)),
        ev.on('shot', guard(onShot)),
        ev.on('hit', guard(onHit)),
        ev.on('kill', guard(onKill)),
        ev.on('bodyLand', guard(onBodyLand)),
        ev.on('partLand', guard(onPartLand)),
        ev.on('hullBurn', guard(onHullBurn)),
        ev.on('down', guard(onDown)),
        ev.on('explosion', guard(onExplosion)),
        ev.on('burning', guard(onBurning)),
        ev.on('reload', guard(onReload)),
        ev.on('empty', guard(onEmpty)),
        ev.on('weaponSwitch', guard(onSwitch)),
        ev.on('playerDown', guard(onPlayerDown)),
        ev.on('siren', guard((on) => {
          // police.js sends a boolean; a police craft's SIREN sends {craft, on}.
          if (on && typeof on === 'object') craftSiren = !!on.on;
          else policeSiren = !!on;
          sirenOn = policeSiren || craftSiren;
        })),
        ev.on('launch', guard(onLaunch)),
        ev.on('bombFall', guard(onBombFall)),
        ev.on('lock', guard(onLock)),
        ev.on('sticky', guard(onSticky)),
        ev.on('detonate', guard(onDetonate)),
        ev.on('bounce', guard(onBounce)),
        ev.on('crush', guard((e) => tankRig.crush(e))), // tank (task 32)
        // Task 33: police heli spotlight switch, fighter shock ring.
        ev.on('spotlight', guard(() => uiShot('spotClick', 0.7))),
        ev.on('shockRing', guard((v) => {
          if (v === game.player.vehicle) uiShot('shockThump', 0.8);
        })),
        ev.on('pause', guard(() => syncRunState())),
      );
    }
  }

  function render(_alpha, dt) {
    if (!ctx || disposed) return;
    try {
      syncRunState();
      if (!wantRunning || !ready || quiet) return;
      const step = clamp(fin(dt, 1 / 60), 0, 0.25);
      acc += step;
      placeAcc += step;
      if (acc < UPDATE_EVERY) return;
      const r0 = nowMs();
      const now = ctx.currentTime;
      watchDropouts(now);
      const udt = clamp(lastUpdate > 0 ? now - lastUpdate : acc, 1 / 120, 0.25);
      lastUpdate = now;
      acc = 0;
      playerVel(pvel);
      if (placeAcc >= PLACE_EVERY) {
        placeAcc = 0;
        probePlace();
      }
      updatePlayer(now, udt);
      if (solo) { voices.tick(now); return; } // the world stands still behind the Tuning screen
      updateOthers(now, udt);
      updateSiren(now, udt);
      updateAmbience(now);
      updateSteps(udt);
      updateMusic(now);
      updateFire(now);
      voices.tick(now);
      const ms = nowMs() - r0;
      perf.renderMs += ms;
      perf.renderN++;
      if (ms > perf.renderMax) perf.renderMax = ms;
      if (ms > 4) perf.over4++;
    } catch (e) {
      /* never throw from render; counted, so a lab run can see a broken update (debug.renderErrors) */
      perf.errors++;
      if (perf.errors < 4) perf.lastError = String((e && e.message) || e);
    }
  }

  function setVolume(v) {
    if (!v) return;
    for (const k of ['master', 'engine', 'tires', 'world', 'effects', 'ui', 'music', 'sfx', 'ambience']) {
      if (Number.isFinite(v[k])) vol[k] = clamp(v[k], 0, 1);
    }
    if (typeof v.musicOn === 'boolean') vol.musicOn = v.musicOn;
    if (typeof v.muteAll === 'boolean') vol.muteAll = v.muteAll;
    try {
      applyBus();
    } catch {
      /* ignore */
    }
  }

  function setMuted(m) {
    muted = !!m;
    try {
      applyBus();
    } catch {
      /* ignore */
    }
  }

  function dispose() {
    disposed = true;
    for (let i = 0; i < unsubs.length; i++) unsubs[i]();
    unsubs.length = 0;
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
    if (typeof window !== 'undefined' && window.removeEventListener) {
      for (const g of GESTURES) window.removeEventListener(g, onGesture, { capture: true });
    }
    if (ctx) {
      const c = ctx;
      ctx = null;
      ready = false;
      c.close().catch(() => {});
    }
  }

  // The lighter sound, for a phone whose sound drops out (0.58.114: the
  // dropouts follow late frames on phones that run the code uncompiled).
  // The sound thread then has less to do in each buffer: no street reverb
  // (the largest single cost of the master chain) and no oversampling in
  // the two curves (the safety curve only rounds rare peaks; the bass
  // helper sits under 750 Hz). It stays on for the session: the first
  // dropouts or a slow-code reading turn it on, nothing turns it off.
  function lighten() {
    if (light || !ctx) return;
    light = true;
    try {
      for (const k of Object.keys(send)) send[k].disconnect();
      if (convolver) convolver.disconnect();
      if (shaper) shaper.oversample = 'none';
      if (bassSh) bassSh.oversample = 'none';
    } catch {
      // a node that is already gone
    }
  }
  // Looked at every LIGHT_WINDOW / 5 seconds of sound, never per frame.
  function watchDropouts(now) {
    if (light || now < lightAt) return;
    lightAt = now + LIGHT_WINDOW / 5;
    const ps = ctx.playbackStats;
    const n = ps && Number.isFinite(ps.underrunEvents) ? ps.underrunEvents : 0;
    // drops holds the last six looks: the oldest is LIGHT_WINDOW ago
    const oldest = drops[(dropsI + 1) % drops.length];
    dropsI = (dropsI + 1) % drops.length;
    drops[dropsI] = n;
    if (lightDue(n - oldest)) lighten();
  }

  const api = {
    name: 'audio',
    lighten, // for the lab: the lighter sound on demand
    unlock,
    prewarm,
    render,
    setStation,
    // For the feedback report: the output buffer and, where the browser
    // counts them (AudioContext.playbackStats), the underruns heard as
    // stutter. null before the context exists. Allocates: not per frame.
    health() {
      if (!ctx) return null;
      const ps = ctx.playbackStats || null;
      const ms = (v) => (Number.isFinite(v) ? Math.round(v * 1000) : -1);
      return {
        hint: latencyHintFor(typeof location !== 'undefined' ? location.search : '', typeof navigator !== 'undefined' ? navigator.userAgent : '', slowCode),
        slowCode, light, moves: perf.moves,
        rate: ctx.sampleRate, state: ctx.state,
        baseMs: ms(ctx.baseLatency), outMs: ms(ctx.outputLatency),
        underruns: ps && Number.isFinite(ps.underrunEvents) ? ps.underrunEvents : -1,
        underrunMs: ps ? ms(ps.underrunDuration) : -1,
        parked: parkStats.parked, woken: parkStats.woken,
      };
    },
    // Proof scripts: a station rendered offline with the bank's own samples
    // (audio/radioplayer.js renderStation); null before the bank is ready.
    radioRender(id, seconds, startBar = 0) {
      const Off = typeof OfflineAudioContext !== 'undefined' ? OfflineAudioContext : null;
      if (!ctx || !radioPlayer || !radioPlayer.ready || !Off) return null;
      return renderStation(Off, buf, sanitizeStation(id), 0x7a11 + (hashId(game.seed) % 9973), seconds, startBar);
    },
    // Name of the radio track on air ('' when none).
    // Tests and proof scripts: the master gain's target (0 when paused or muted).
    /** True while the cabin filter is closed (the Cockpit view in a car). */
    get inCabin() { return cabinOn; },
    get ready() { return ready; },
    get masterLevel() {
      return master ? categoryLevels(vol, muted || quiet).master : -1;
    },
    get contextState() {
      return ctx ? ctx.state : 'none';
    },
    get radioTrack() {
      return radioPlayer ? radioPlayer.track : '';
    },
    // False while the station samples are still being made (a chosen
    // station is silent until then): the radio strip says "Tuning in".
    get radioReady() {
      return !!(radioPlayer && radioPlayer.ready);
    },
    // Phone check: play the police siren as if a car were 20 m away.
    testSiren(on) {
      sirenTest = !!on;
    },
    get station() {
      return wantStation;
    },
    onCaption: null, // (text | null, seconds): the talk station's captions
    setVolume,
    setMuted,
    uiTap,
    dispose,
    get output() {
      return shaper;
    },
    get activeVoices() {
      return voices ? voices.count : 0;
    },
    // For tests and tuning: generation stats, buffers and bus taps.
    get debug() {
      return {
        ready,
        genWallMs: gen.wallMs,
        genCpuMs: gen.cpuMs,
        lazyMs: gen.lazyMs,
        fullMs: gen.fullMs,
        maxSliceMs: gen.maxSliceMs,
        slices: gen.slices,
        bankStats: bank ? bank.stats : null,
        bytes: bank ? bank.bytes : 0,
        buffers: bank ? bank.buffers : null,
        loops: bank ? bank.loops : [],
        buses: bus,
        reverb: ret,
        master,
        cabin: cabinLp, // engine, tires and world reach the master through it (CABIN)
        comp,
        limiter,
        sirenOn,
        siren: siren ? siren.out : null,
        rpm: pv.sim.rpm,
        gear: pv.sim.gear,
        limiting: pv.sim.limiting,
        boost: pv.boost,
        musicBar: mus.bar,
        radio: radioPlayer ? { live: radioLive, mix: { music: rmix.music, ambience: rmix.ambience }, bgOn: radioPlayer.bgOn, station: radioPlayer.station, track: radioPlayer.track, trackIndex: radioPlayer.trackIndex, tempo: radioPlayer.tempo, stats: radioPlayer.stats, buses: radioPlayer.buses, bus: radioPlayer.currentBus, ready: radioPlayer.ready } : null,
        bgBus,
        musicDucks: { siren: sirenDuck ? sirenDuck.gain.value : 1, boom: musicDuck ? musicDuck.gain.value : 1 },
        others: slots.map((q) => ({ v: q.v, dop: q.dop || 1 })),
        musicBus,
        renderMsAvg: perf.renderN ? perf.renderMs / perf.renderN : 0,
        renderMsMax: perf.renderMax,
        renderN: perf.renderN,
        renderOver4: perf.over4,
        renderErrors: perf.errors,
        renderError: perf.lastError,
        waves: wavesOn,
        venue: { id: venue.id, d: venue.d, level: venueLvl, on: venueOn, station: venuePlayer ? venuePlayer.station : 'off', bars: venuePlayer ? venuePlayer.stats.bars : 0 },
        life, // people heard: said, answered (the horn), cheered
        peopleNear,
        caps: { voices: MAX_VOICES, raw: MAX_RAW, spots: MAX_SPOTS },
        sampleRate: ctx ? ctx.sampleRate : 0,
      };
    },
  };
  return api;
}
