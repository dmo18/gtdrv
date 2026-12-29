// Plays the car radio stations through Web Audio (docs/AUDIO.md, "Radio").
// The composers (audio/radio.js, audio/music.js) write one bar at a time;
// this schedules each bar's notes a little ahead of the audio clock, like
// the background music does. Every tuned-in station has its own gain bus
// under the music bus; switching fades the old bus out and the new one in
// over FADE seconds with gain ramps (no click, no pop) and the old bus is
// disconnected once it is silent. Only the station on air is scheduled, so
// the cost is one bar of notes every couple of seconds.
// Nothing here runs unless a station is chosen, and nothing throws.
import { createRng } from '../core/rng.js';
import { sanitizeStation } from '../core/radio.js';
import { createStation } from './radio.js';

export const FADE = 0.6; // seconds of crossfade between stations
// Schedule the next bar when it is this close (seconds of audio clock).
// 0.58.45 (D: "sounds lock up and chop"): 0.5 s left the music silent
// whenever the game held the main thread for half a second (a streaming
// burst, a garbage collection on a phone), then restarted it mid-phrase.
// 1.5 s rides out those holds; a bar is only a few dozen notes.
export const AHEAD = 1.5;
const CAP_RING = 16; // captions waiting (AHEAD holds up to two bars of talk)

// How each instrument name maps to a bank buffer. p: pitched (playbackRate
// from the semitone offset), w: fold the pitch into one octave (bass),
// l: level, pan: alternate left and right a little.
export const INST = {
  pad: { b: 'm:pad', p: 1, w: 1, l: 0.16 },
  bass: { b: 'm:bass', p: 1, w: 1, l: 0.55 },
  pluck: { b: 'm:pluck', p: 1, l: 0.2, pan: 1 },
  kick: { b: 'm:kick', l: 0.6 },
  snare: { b: 'm:snare', l: 0.32 },
  hat: { b: 'm:hat', l: 0.18, pan: 1 },
  stab: { b: 'r:stab', p: 1, l: 0.2, pan: 1 },
  keys: { b: 'r:keys', p: 1, l: 0.24, pan: 1 },
  dbass: { b: 'r:dbass', p: 1, w: 1, l: 0.62 },
  brush: { b: 'r:brush', l: 0.3, pan: 1 },
  feather: { b: 'r:feather', l: 0.5 },
  conga: { b: 'r:conga', p: 1, l: 0.42, pan: 1 },
  clave: { b: 'r:clave', l: 0.26, pan: 1 },
  shaker: { b: 'm:hat', l: 0.1, pan: 1 }, // the hat, played quietly
  lead: { b: 'r:lead', p: 1, l: 0.24 },
  pan: { b: 'r:pan', p: 1, l: 0.3, pan: 1 },
  skank: { b: 'r:skank', p: 1, l: 0.2, pan: 1 },
  bell: { b: 'r:bell', l: 0.16, pan: 1 },
  rim: { b: 'r:rim', l: 0.3 },
  static: { b: 'r:static', l: 0.22 }, // between stations (createRadioPlayer tune)
  vocA: { b: 'r:vocA', p: 1, l: 0.5 },
  vocE: { b: 'r:vocE', p: 1, l: 0.5 },
  vocO: { b: 'r:vocO', p: 1, l: 0.5 },
  vocI: { b: 'r:vocI', p: 1, l: 0.5 },
};
export const RADIO_BUFFERS = ['m:kick', 'r:stab', 'r:keys', 'r:dbass', 'r:brush', 'r:feather', 'r:vocA', 'r:vocE', 'r:vocO', 'r:vocI', 'r:conga', 'r:clave', 'r:lead', 'r:pan', 'r:skank', 'r:bell', 'r:rim', 'r:static'];
// Headroom: every note is scheduled 0.6x (-4.4 dB) so the summed station
// stays under full scale wherever it is rendered (an offline render goes
// straight to its destination; talk peaked at 1.34). The station bus makes
// it up (1 / 0.6), so the level on air is unchanged.
export const RADIO_HEADROOM = 0.6;

// Level of each station against the others (set from measurements).
// 0.58 audio lab (scripts/audio-soak.mjs, 40 s offline, two seeds): music
// stations -13.5 to -16 dB RMS; talk was -9.6 with peaks of 2.4, so 5 dB down.
export const STATION_TRIM = { chill: 1, talk: 1.3, latin: 1.1, wave: 0.9, lounge: 1.5, steel: 1, riddim: 1.2 };

// Sources that may still be sounding or waiting: kept in a ring so they
// can all be stopped when the radio goes off or the tab is hidden.
export const MAX_LIVE = 256; // two bars ahead of the busiest station (48 notes) with room to spare

// Schedule one bar of notes. st: { bus, panL, panR, flip }. Used by the
// background music (audio.js) and by every station. Captions go to
// onCap(text, dur, atTime). Returns the number of sources started.
export function scheduleBar(ctx, getBuf, notes, t0, barS, st, onCap, trim = 1) {
  let n = 0;
  for (let i = 0; i < notes.length; i++) {
    const nt = notes[i];
    const at = t0 + (nt.beat * barS) / 4;
    if (nt.inst === 'cap') {
      if (onCap) onCap(nt.text, nt.dur, at);
      continue;
    }
    const def = INST[nt.inst];
    const b = def ? getBuf(def.b) : null;
    if (!b) continue;
    let semi = nt.semi;
    if (def.w) semi = ((((semi + 5) % 12) + 12) % 12) - 5;
    const src = ctx.createBufferSource();
    src.buffer = b;
    if (def.p) src.playbackRate.value = Math.pow(2, semi / 12);
    const g = ctx.createGain();
    g.gain.value = nt.vel * def.l * trim;
    src.connect(g);
    let dest = st.bus;
    if (def.pan) {
      st.flip = !st.flip;
      dest = st.flip ? st.panL : st.panR;
    }
    g.connect(dest);
    src.onended = () => g.disconnect();
    src.start(at);
    if (st.live) {
      st.live[st.liveAt] = src;
      st.liveAt = (st.liveAt + 1) % st.live.length;
    }
    n++;
  }
  return n;
}

// The generator a station starts from: its own seed under the game's.
export function stationRng(seed, id) {
  return createRng((((seed >>> 0) ^ (id.charCodeAt(0) * 2654435761)) >>> 0) + id.length * 7);
}

// Render `seconds` of a station from bar `startBar` in an offline context
// with the same samples, notes and levels as on air (for the proof script:
// scripts/seen/d6.mjs measures tempo and bass from it). Also counts the
// bass notes written, by frequency. Returns { buffer, tempo, bass }.
export async function renderStation(Offline, getBuf, id, seed, seconds, startBar = 0, sampleRate = 44100) {
  const comp = createStation(id, stationRng(seed, id));
  if (!comp || !Offline) return null;
  const ctx = new Offline(2, Math.ceil(seconds * sampleRate), sampleRate);
  const pan = (v) => {
    if (!ctx.createStereoPanner) return ctx.destination;
    const p = ctx.createStereoPanner();
    p.pan.value = v;
    p.connect(ctx.destination);
    return p;
  };
  const st = { bus: ctx.destination, panL: pan(-0.35), panR: pan(0.35), flip: false };
  const barS = 240 / comp.tempo;
  const bass = {};
  for (let k = 0; k * barS < seconds; k++) {
    const notes = comp.bar(startBar + k);
    scheduleBar(ctx, getBuf, notes, k * barS, barS, st, null, (STATION_TRIM[id] || 1) * RADIO_HEADROOM);
    for (const nt of notes) {
      const b = INST[nt.inst] && INST[nt.inst].b;
      if (b !== 'm:bass' && b !== 'r:dbass') continue;
      const hz = (55 * Math.pow(2, (((((nt.semi + 5) % 12) + 12) % 12) - 5) / 12)).toFixed(2);
      bass[hz] = (bass[hz] || 0) + 1;
    }
  }
  const buffer = await ctx.startRendering();
  return { buffer, tempo: comp.tempo, bass, track: comp.trackName ? comp.trackName(startBar) : '' };
}

// o: { ctx, out (music bus), bg (gain of the background music), getBuf,
//      seed, caption(text|null, dur), now() -> ms for stats }
export function createRadioPlayer(o) {
  const { ctx, out, bg, getBuf } = o;
  const nowMs = o.nowMs || (() => 0);
  let want = 'off';
  let cur = null; // { id, bus, panL, panR, comp, bar, nextT, flip, trim }
  const retiring = [];
  let ready = false;
  let bgOn = true;
  // captions waiting for their time on the audio clock
  const capT = new Float64Array(CAP_RING);
  const capDur = new Float64Array(CAP_RING);
  const capText = new Array(CAP_RING).fill('');
  let capHead = 0;
  let capN = 0;
  const stats = { bars: 0, ms: 0, maxMs: 0, notes: 0, maxNotes: 0, tunes: 0, stopped: 0, statics: 0 };
  const tunedIn = {}; // times each station was tuned in: the next track starts each time

  const panner = (dest, v) => {
    if (!ctx.createStereoPanner) return dest;
    const p = ctx.createStereoPanner();
    p.pan.value = v;
    p.connect(dest);
    return p;
  };
  function ramp(param, to, now, secs) {
    try {
      if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(now);
      else {
        const v = param.value;
        param.cancelScheduledValues(now);
        param.setValueAtTime(v, now);
      }
      param.linearRampToValueAtTime(to, now + secs);
    } catch {
      param.value = to;
    }
  }
  function onCap(text, dur, at) {
    if (capN >= CAP_RING) return;
    const i = (capHead + capN) % CAP_RING;
    capT[i] = at;
    capDur[i] = dur;
    capText[i] = text;
    capN++;
  }
  function clearCaps() {
    capN = 0;
    capHead = 0;
  }

  // Stop every source of a station at time `at` (already ended ones throw: ignored).
  function stopLive(st, at) {
    const a = st.live;
    for (let i = 0; i < a.length; i++) {
      if (!a[i]) continue;
      try { a[i].stop(at); } catch { /* already ended */ }
      a[i] = null;
      stats.stopped++;
    }
  }

  // A burst of tuning static on the music bus, as a station comes in.
  function crackle(now, st) {
    const b = getBuf(INST.static.b);
    if (!b) return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = b;
      const g = ctx.createGain();
      g.gain.value = INST.static.l;
      src.connect(g);
      g.connect(out);
      src.onended = () => g.disconnect();
      src.start(now);
      st.live[st.liveAt] = src; // stopped with the station's notes
      st.liveAt = (st.liveAt + 1) % st.live.length;
      stats.statics++;
    } catch { /* never let the radio break the game */ }
  }
  // The background score plays on foot only (and in crafts without a
  // radio). In a car or boat the radio is the only music: with the radio
  // off there is none (D, 0.58.40: "radio off still plays music").
  function setBg(on, now) {
    if (on === bgOn) return;
    bgOn = on;
    ramp(bg.gain, on ? 1 : 0, now, FADE);
  }

  function tune(id, now, play) {
    // the old station fades out on its own bus; the bus is dropped later
    if (cur) {
      ramp(cur.bus.gain, 0, now, FADE);
      stopLive(cur, now + FADE + 0.05);
      retiring.push({ bus: cur.bus, killAt: now + FADE + 0.25 });
      cur = null;
    }
    clearCaps();
    if (o.caption) o.caption(null, 0);
    stats.tunes++;
    if (id === 'off') return;
    const bus = ctx.createGain();
    bus.gain.value = 0;
    bus.connect(out);
    ramp(bus.gain, 1 / RADIO_HEADROOM, now, FADE);
    // every tune-in starts the station from its beginning, from its own seed
    const rng = stationRng(o.seed, id);
    const comp = createStation(id, rng);
    // a music station opens on the next track of its list each time it is tuned in
    const turn = tunedIn[id] || 0;
    tunedIn[id] = turn + 1;
    cur = {
      id, bus, panL: panner(bus, -0.35), panR: panner(bus, 0.35), comp,
      bar: comp.barsPerTrack ? (turn % comp.tracks) * comp.barsPerTrack : 0, nextT: 0, flip: false, trim: (STATION_TRIM[id] || 1) * RADIO_HEADROOM,
      live: new Array(MAX_LIVE).fill(null), liveAt: 0, wasPlaying: false,
    };
    if (play) crackle(now, cur);
  }

  // Called every render. listen: the player is in a car or boat.
  // play: music is audible at all (on, volume up, not muted).
  function tick(now, listen, play) {
    if (!ready) {
      let ok = true;
      for (let i = 0; i < RADIO_BUFFERS.length && ok; i++) ok = !!getBuf(RADIO_BUFFERS[i]);
      ready = ok;
    }
    const eff = listen && ready ? want : 'off';
    setBg(!listen, now);
    if ((cur ? cur.id : 'off') !== eff) tune(eff, now, play);
    for (let i = retiring.length - 1; i >= 0; i--) {
      if (now > retiring[i].killAt) {
        try { retiring[i].bus.disconnect(); } catch { /* already gone */ }
        retiring.splice(i, 1);
      }
    }
    // captions whose time has come
    while (capN > 0 && capT[capHead] <= now) {
      if (o.caption && cur) o.caption(capText[capHead], capDur[capHead]);
      capHead = (capHead + 1) % CAP_RING;
      capN--;
    }
    if (!cur) return;
    if (!play) {
      // music switched off, muted or the tab hidden: nothing keeps sounding
      if (cur.wasPlaying) stopLive(cur, now + 0.03);
      cur.wasPlaying = false;
      cur.nextT = 0;
      clearCaps();
      return;
    }
    cur.wasPlaying = true;
    const barS = 240 / cur.comp.tempo;
    if (cur.nextT < now + 0.05) cur.nextT = now + 0.15;
    // (at most two bars per call: a long hold is caught up without a burst)
    for (let k = 0; k < 2 && cur.nextT < now + AHEAD; k++) {
      const t0 = nowMs();
      const notes = cur.comp.bar(cur.bar++);
      const n = scheduleBar(ctx, getBuf, notes, cur.nextT, barS, cur, onCap, cur.trim);
      cur.nextT += barS;
      const ms = nowMs() - t0;
      stats.bars++;
      stats.ms += ms;
      stats.notes += n;
      if (ms > stats.maxMs) stats.maxMs = ms;
      if (n > stats.maxNotes) stats.maxNotes = n;
    }
  }

  return {
    setStation(id) { want = sanitizeStation(id); },
    tick,
    // Stop everything that sounds or waits now (tab hidden, game paused).
    silence(now) {
      if (!cur) return;
      stopLive(cur, now);
      cur.wasPlaying = false;
      cur.nextT = 0;
      clearCaps();
    },
    get want() { return want; },
    get station() { return cur ? cur.id : 'off'; },
    get onAir() { return !!cur; },
    // The background score's gain is up (on foot) or down (in a car or boat).
    get bgOn() { return bgOn; },
    get stats() { return stats; },
    get buses() { return (cur ? 1 : 0) + retiring.length; },
    get ready() { return ready; },
    get currentBus() { return cur ? cur.bus : null; },
    // Name of the track on air ('' for none, or for a station without tracks).
    get track() { return cur && cur.comp.trackName ? cur.comp.trackName(Math.max(0, cur.bar - 1)) : ''; },
    get trackIndex() { return cur && cur.comp.trackIndex ? cur.comp.trackIndex(Math.max(0, cur.bar - 1)) : -1; },
    get tempo() { return cur ? cur.comp.tempo : 0; },
  };
}
