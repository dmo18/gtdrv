// Radio music: five generative Florida and Caribbean stations (calypso and
// steel pan, salsa, island reggae, Miami night synth, Keys beach lounge). Pure logic, runs in node tests.
// A station is a playlist of tracks; a track is a fixed number of bars
// composed once from a seed (drums, bass, chords, lead), so it loops the
// same way every time it comes around. Every note choice comes from
// createRng: nothing is copied from any existing song. The rhythm
// figures used (a clave, an eighth note bass, a bossa style comp) are
// common practice patterns, the chord moves are plain diatonic ones and
// the lead lines are seeded random walks over the scale.
//
// Notes use the format of audio/radioplayer.js scheduleBar:
//   { beat (0..4), inst, semi (from the sample's reference pitch), vel }
import { createRng } from './rng.js';
import { stationInfo } from './radio.js';

const MINOR = [0, 2, 3, 5, 7, 8, 10];
const MAJOR = [0, 2, 4, 5, 7, 9, 11];

// root: semitones from A (bass reference 55 Hz, folded into -5..+6).
// bars: bars per track. prog: four bar chord moves (scale steps).
export const RADIO_MUSIC = {
  // calypso and soca: four on the floor, cowbell, strummed chords, a steel pan lead
  steel: {
    tempo: 112, root: 1, mode: MAJOR, bars: 56, keyName: 'B flat major', ident: 'pan',
    tracks: ['Conch Shell Shuffle', 'Trade Wind Jump Up', 'Mangrove Carnival'],
    shift: [0, -3, 2],
    prog: [[0, 3, 4, 0], [0, 4, 0, 3], [0, 5, 3, 4], [3, 4, 0, 0]],
  },
  // island reggae: the one drop, the skank on two and four, a deep bass and a melodica-style lead
  riddim: {
    tempo: 76, root: -2, mode: MINOR, bars: 32, keyName: 'G minor', ident: 'skank',
    tracks: ['Seven Mile Sunset', 'Hibiscus Steppers', 'No Rush on Duval'],
    shift: [0, 2, -3],
    prog: [[0, 3, 0, 3], [0, 6, 5, 6], [0, 3, 4, 3], [5, 6, 0, 0]],
  },
  latin: {
    tempo: 98, root: 5, mode: MINOR, bars: 48, keyName: 'D minor', ident: 'keys',
    tracks: ['Espanola Way Sunrise', 'Mango Cart', 'Dominoes at Dusk'],
    shift: [0, -2, -3],
    prog: [[0, 3, 4, 0], [0, 5, 3, 4], [0, 6, 5, 4], [3, 0, 4, 0]],
  },
  wave: {
    tempo: 108, root: 3, mode: MINOR, bars: 56, keyName: 'C minor', ident: 'lead',
    tracks: ['Causeway After Midnight', 'Pink Neon Rain', 'Chrome Palms'],
    shift: [0, 2, -1],
    prog: [[0, 5, 2, 6], [0, 5, 3, 4], [5, 6, 0, 0], [0, 2, 5, 6]],
  },
  lounge: {
    tempo: 82, root: 0, mode: MAJOR, bars: 40, keyName: 'A major', ident: 'pan',
    tracks: ['Low Tide Hammock', 'Pastel Balcony', 'Slow Fan, Open Window'],
    shift: [0, -2, 3],
    prog: [[0, 3, 1, 4], [1, 4, 0, 5], [0, 5, 1, 4], [3, 2, 1, 4]],
  },
};
export const MUSIC_IDS = Object.keys(RADIO_MUSIC);
export const MAX_NOTES_PER_BAR = 48;

// Seconds one track lasts before the next one starts.
export function trackSeconds(id) {
  const d = RADIO_MUSIC[id];
  return d ? (d.bars * 240) / d.tempo : 0;
}

// The bass note frequency (Hz) of the home chord of a track, as the
// player sounds it (folded into one octave around 55 Hz).
export function homeBassHz(id, track = 0) {
  const d = RADIO_MUSIC[id];
  if (!d) return 0;
  const semi = d.root + d.shift[((track % d.shift.length) + d.shift.length) % d.shift.length];
  const fold = ((((semi + 5) % 12) + 12) % 12) - 5;
  return 55 * Math.pow(2, fold / 12);
}

const pickOf = (rng, a) => a[Math.min(a.length - 1, Math.floor(rng.next() * a.length))];

// A lead motif: 16 eighth note slots over two bars; each slot is a scale
// step (7 = the octave above the root) or -1 for a rest.
export function makeMotif(rng, rest) {
  const out = new Array(16);
  let d = 7 + Math.floor(rng.next() * 5);
  const moves = [-2, -1, -1, 0, 1, 1, 2];
  for (let k = 0; k < 16; k++) {
    // the first slot always sounds; rests are more likely off the beat
    const r = k === 0 ? 0 : rest * (k % 2 ? 1.25 : 0.8);
    if (rng.next() < r) {
      out[k] = -1;
      continue;
    }
    d += pickOf(rng, moves);
    if (d < 5) d += 2;
    if (d > 14) d -= 2;
    out[k] = d;
  }
  return out;
}

// Compose one whole track: an array of bars, each an array of notes.
export function composeTrack(id, seed, track = 0) {
  const def = RADIO_MUSIC[id];
  if (!def) return null;
  const rng = createRng(((seed >>> 0) ^ Math.imul(track + 1, 0x9e3779b1)) >>> 0);
  const root = def.root + def.shift[track % def.shift.length];
  const mode = def.mode;
  const deg = (d) => mode[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);
  const progA = pickOf(rng, def.prog);
  let progB = pickOf(rng, def.prog);
  if (progB === progA) progB = def.prog[(def.prog.indexOf(progA) + 1) % def.prog.length];
  const rest = id === 'lounge' || id === 'riddim' ? 0.55 : id === 'wave' ? 0.45 : 0.35;
  const motifA = makeMotif(rng, rest);
  const motifB = makeMotif(rng, rest);
  // montuno / arpeggio shape: which chord tone each eighth plays (-1 rest)
  const shape = new Array(8);
  for (let k = 0; k < 8; k++) shape[k] = rng.next() < (id === 'wave' ? 0.1 : 0.3) ? -1 : Math.floor(rng.next() * 4);
  // the station ident: a rising four note figure on the station's own
  // instrument over the first bar, with the station's slogan as a caption
  const identNotes = [0, 2, 4, 7].map((d, k) => ({ beat: k * 0.5 + (k === 3 ? 0.5 : 0), d }));
  const slogan = (stationInfo(id) || {}).slogan || '';
  const sections = Math.ceil(def.bars / 8);
  const bars = [];

  // chord tones of a scale step: triad, or a seventh chord for the lounge.
  // The Latin station plays the chord on the fifth step as major (raised
  // third), the usual harmonic minor move.
  const tones = [0, 0, 0, 0];
  function chord(step) {
    tones[0] = deg(step);
    tones[1] = deg(step + 2);
    tones[2] = deg(step + 4);
    tones[3] = id === 'lounge' ? deg(step + 6) : deg(step) + 12;
    if (id === 'latin' && ((step % 7) + 7) % 7 === 4) tones[1] += 1;
  }
  // nearest chord step for a lead note on a strong beat
  function snap(d, step) {
    let best = d;
    let bd = 99;
    for (let o = -2; o <= 2; o++) {
      const rel = (((d + o - step) % 7) + 7) % 7;
      if ((rel === 0 || rel === 2 || rel === 4) && Math.abs(o) < bd) {
        bd = Math.abs(o);
        best = d + o;
      }
    }
    return best;
  }

  for (let i = 0; i < def.bars; i++) {
    const sec = Math.floor(i / 8);
    const inSec = i % 8;
    const last = sec === sections - 1;
    // section plan: 0 intro, odd sections full, even ones lighter, the
    // one before the last is a breakdown on the second chord move
    const intro = sec === 0;
    const breakdown = !intro && !last && sec === sections - 2;
    const lead = !intro && !breakdown && (sec % 2 === 0 || last);
    const prog = breakdown || sec % 3 === 2 ? progB : progA;
    const step = prog[inSec % 4];
    const nextStep = prog[(inSec + 1) % 4];
    chord(step);
    const n = [];
    const add = (beat, inst, semi, vel) => n.push({ beat, inst, semi, vel });
    const drums = !breakdown && (!intro || inSec >= 4);
    const fill = inSec === 7 && !last;

    if (id === 'steel') {
      // soca pulse: kick on every beat, cowbell and hats on the off beats
      if (drums) {
        for (let b = 0; b < 4; b++) add(b, 'kick', 0, b % 2 ? 0.6 : 0.8);
        for (let b = 0.5; b < 4; b += 1) add(b, 'bell', 0, 0.5);
        for (const b of [1, 3]) add(b, 'snare', 0, 0.45);
        for (let b = 0.5; b < 4; b += 1) add(b, 'hat', 0, 0.3);
      } else for (let b = 0.5; b < 4; b += 1) add(b, 'shaker', 0, 0.4);
      if (fill) for (const b of [3, 3.25, 3.5, 3.75]) add(b, 'conga', b >= 3.5 ? 7 : 5, 0.45 + (b - 3) * 0.3);
      // calypso bass: root, the root again before two, the fifth, the next root early
      if (!intro || inSec >= 4) {
        add(0, 'bass', root + tones[0], 0.8);
        add(1.5, 'bass', root + tones[0], 0.6);
        add(2, 'bass', root + tones[2], 0.7);
        chord(nextStep);
        add(3.5, 'bass', root + tones[0], 0.65);
        chord(step);
      }
      // strummed chords: down on the beat, chops on the off beats
      if (!breakdown || inSec >= 4) {
        for (const [b, v] of [[0, 0.45], [0.5, 0.3], [1.5, 0.4], [2, 0.3], [2.5, 0.42], [3.5, 0.35]]) {
          for (let k = 0; k < 3; k++) add(b + k * 0.015, 'skank', root + tones[k], v);
        }
      }
      // pans hold the chord as a soft roll in the intro and the breakdown
      if (intro || breakdown) for (let k = 0; k < 3; k++) for (const b of [0, 1, 2, 3]) add(b, 'pan', root + tones[k] - 12, 0.18);
    } else if (id === 'riddim') {
      // one drop: kick and rim together on the third beat only
      if (drums) {
        add(2, 'kick', 0, 0.9);
        add(2, 'rim', 0, 0.75);
        for (let b = 0; b < 4; b += 0.5) add(b + (b % 1 ? 0.08 : 0), 'hat', 0, b % 1 ? 0.22 : 0.32);
      }
      if (fill) for (const b of [3, 3.33, 3.67]) add(b, 'rim', 0, 0.5);
      // the skank on two and four, and an organ-like bubble on the keys
      if (!breakdown || inSec >= 4) {
        for (const b of [1, 3]) for (let k = 0; k < 3; k++) add(b + k * 0.01, 'skank', root + tones[k] + 12, 0.55);
        if (!intro) for (const b of [0.5, 1.5, 2.5, 3.5]) add(b, 'keys', root + tones[(b * 2) % 3 | 0], 0.18);
      } else for (let k = 0; k < 3; k++) add(0, 'pad', root + tones[k], 0.35);
      // deep bass: root, a push before two, the fifth, a step toward the next root
      if (!intro || inSec >= 4) {
        add(0, 'bass', root + tones[0], 0.9);
        add(0.75, 'bass', root + tones[0], 0.6);
        add(1.5, 'bass', root + tones[2], 0.75);
        add(2.5, 'bass', root + tones[1], 0.65);
        chord(nextStep);
        add(3.5, 'bass', root + tones[0], 0.6);
        chord(step);
      }
    } else if (id === 'latin') {
      // clave: three hits then two, over two bars
      if (i % 2 === 0) for (const b of [0, 1.5, 3]) add(b, 'clave', 0, 0.55);
      else for (const b of [1, 2]) add(b, 'clave', 0, 0.55);
      if (drums) for (let b = 0; b < 4; b++) add(b, 'bell', 0, b === 0 ? 0.5 : 0.36);
      for (let b = drums ? 0.5 : 0; b < 4; b += drums ? 1 : 0.5) add(b, 'shaker', 0, b % 1 ? 0.3 : 0.45);
      // congas: ghost taps, a slap on two, two open tones into the next beat
      add(1, 'conga', 5, 0.6);
      add(3, 'conga', 0, 0.7);
      add(3.5, 'conga', 0, 0.6);
      if (!intro) for (const b of [0.5, 2.5]) add(b, 'conga', 3, 0.25);
      if (drums) {
        for (let b = 0; b < 4; b++) add(b, 'kick', 0, b % 2 ? 0.6 : 0.85);
        for (const b of [0.75, 1.5, 2.75, 3.5]) add(b, 'snare', 0, 0.42);
      }
      if (fill) for (const b of [2, 2.5, 3, 3.25, 3.5, 3.75]) add(b, 'conga', b >= 3 ? 5 : 2, 0.4 + (b - 2) * 0.2);
      if (!intro || inSec >= 4) {
        // bass: root, the fifth before three, then the next root early
        add(0, 'bass', root + tones[0], 0.75);
        add(1.5, 'bass', root + tones[2], 0.7);
        chord(nextStep);
        add(3, 'bass', root + tones[0], 0.8);
        chord(step);
      }
      // piano style figure on the keys: eighths around the chord
      if (!breakdown || inSec >= 4) {
        for (let k = 0; k < 8; k++) {
          const a = shape[(k + (i % 2) * 3) % 8];
          if (a < 0) continue;
          add(k * 0.5, 'keys', root + tones[a], k % 2 ? 0.5 : 0.36);
        }
      } else {
        for (let k = 0; k < 3; k++) add(0, 'pad', root + tones[k], 0.4);
      }
    } else if (id === 'wave') {
      for (let k = 0; k < 3; k++) add(0, 'pad', root + tones[k], intro ? 0.5 : 0.36);
      if (drums) {
        for (let b = 0; b < 4; b++) add(b, 'kick', 0, 0.9);
        for (const b of [1, 3]) add(b, 'snare', 0, 0.8);
        for (let b = 0.5; b < 4; b += 1) add(b, 'hat', 0, 0.4);
      }
      if (fill) for (const b of [3, 3.25, 3.5, 3.75]) add(b, 'snare', 0, 0.3 + (b - 3) * 0.5);
      // eighth note bass on the root, the last one leaning to the next chord
      if (!intro) {
        for (let k = 0; k < 8; k++) {
          if (breakdown && k % 2) continue;
          add(k * 0.5, 'bass', root + tones[0], k % 2 ? 0.55 : 0.75);
        }
      }
      // sixteenth arpeggio, up through the chord
      if (intro ? inSec >= 4 : !lead || last) {
        for (let k = 0; k < 16; k++) {
          const a = shape[k % 8];
          if (a < 0 || (k % 4 === 3 && !last)) continue;
          add(k * 0.25, 'pluck', root + tones[(a + (k >> 2)) % 4] - 12, 0.3 + (k % 4 === 0 ? 0.14 : 0));
        }
      }
    } else {
      // lounge: electric keys, round bass, brushes and a soft shaker
      for (let k = 0; k < 4; k++) add(0, 'keys', root + tones[k], 0.42);
      if (!intro) {
        for (let k = 1; k < 4; k++) add(1.5, 'keys', root + tones[k], 0.3);
        if (inSec % 2) for (let k = 1; k < 4; k++) add(3, 'keys', root + tones[k], 0.26);
      }
      if (breakdown || last) for (let k = 0; k < 3; k++) add(0, 'pad', root + tones[k], 0.3);
      if (drums) {
        add(0, 'feather', 0, 0.8);
        add(2.5, 'feather', 0, 0.55);
        for (const b of [1, 3]) add(b, 'brush', 0, 0.6);
        for (let b = 0; b < 4; b += 0.5) add(b, 'shaker', 0, b % 1 ? 0.3 : 0.18);
        if (sec % 2) for (const b of [1.5, 3.5]) add(b, 'conga', 0, 0.28);
      }
      if (!intro || inSec >= 4) {
        add(0, 'dbass', root + tones[0], 0.8);
        if (!breakdown) add(1.5, 'dbass', root + tones[2], 0.55);
        add(2, 'dbass', root + tones[0], 0.65);
        chord(nextStep);
        if (!breakdown) add(3.5, 'dbass', root + tones[0] - 1, 0.5);
        chord(step);
      }
    }

    if (lead) {
      // phrase of eight bars: A A B A, two bars each
      const m = Math.floor(inSec / 2) === 2 ? motifB : motifA;
      const inst = id === 'lounge' || id === 'steel' ? 'pan' : 'lead';
      const oct = id === 'wave' || id === 'latin' ? 0 : -12;
      for (let k = 0; k < 8; k++) {
        let d = m[(inSec % 2) * 8 + k];
        if (d < 0) continue;
        if (k % 4 === 0) d = snap(d, step);
        add(k * 0.5, inst, root + deg(d) + oct, k % 2 ? 0.5 : 0.62);
      }
    }
    // the ident opens every track
    if (i === 0 && def.ident) {
      for (const e of identNotes) add(e.beat, def.ident, root + deg(e.d) + (def.ident === 'skank' ? 12 : def.ident === 'pan' || def.ident === 'lead' ? -12 : 0), 0.6);
      if (slogan) n.push({ beat: 0, inst: 'cap', text: slogan, dur: 4.5 });
    }
    if (n.length > MAX_NOTES_PER_BAR) n.length = MAX_NOTES_PER_BAR;
    bars.push(n);
  }
  return { id, track, root, tempo: def.tempo, name: def.tracks[track % def.tracks.length], bars };
}

// A station as the player wants it: { tempo, bar(i) }. Bar numbers run
// through the playlist; a track is composed when its first bar is asked
// for (once every minute or two, never per frame) and kept until the next.
export function createRadioSequencer(id, rng) {
  const def = RADIO_MUSIC[id];
  if (!def) return null;
  const seed = Math.floor(rng.next() * 4294967296) >>> 0;
  let cur = null;
  const trackOf = (i) => Math.floor(Math.max(0, i) / def.bars) % def.tracks.length;
  return {
    tempo: def.tempo,
    root: def.root,
    barsPerTrack: def.bars,
    tracks: def.tracks.length,
    trackIndex: trackOf,
    trackName: (i) => def.tracks[trackOf(i)],
    bar(i) {
      const t = trackOf(i);
      if (!cur || cur.track !== t) cur = composeTrack(id, seed, t);
      return cur.bars[Math.max(0, i) % def.bars];
    },
  };
}
