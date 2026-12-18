// Station composers for the car radio (docs/AUDIO.md, "Radio"). Each one
// writes one bar at a time as a list of notes:
//   { beat (0..4), inst, semi (from the sample's reference pitch), vel }
// like createComposer in music.js. The talk station also writes
//   { beat, inst: 'cap', text, dur }  (a caption to show, dur in seconds)
// and the vowel blips 'vocA', 'vocE', 'vocO', 'vocI'. Pure logic: runs in
// node tests. All variation comes from the seeded rng.
import { createComposer } from './music.js';
import { createRng } from '../core/rng.js';
import { createRadioSequencer } from '../core/radioseq.js';
import { DJ_LINES, AD_LINES, createCaptionPicker, pickIndex, syllables, nextNews, HEADLINE_PREFIX } from '../core/radio.js';

const pick = (rng, a) => a[Math.min(a.length - 1, Math.floor(rng.next() * a.length))];

// ---- station 1: chill driving synth (the original composer, own seed and tempo) ----
export function createChillComposer(rng) {
  return createComposer(rng, { tempo: [82, 12] });
}

// (The dance pop and evening jazz composers of 0.58 were off the dial since
// D6 and are gone: their samples made room for the Caribbean set.)

// ---- station 4: talk. A jingle, vowel-blip "speech" under a caption, songs,
// and an ad jingle after every third song. No words are ever spoken. ----
const ADJ = ['Midnight', 'Rusty', 'Quiet', 'Neon', 'Lazy', 'Golden', 'Foggy', 'Borrowed', 'Salty', 'Paper'];
const NOUN = ['Harbor', 'Gull', 'Causeway', 'Lantern', 'Engine', 'Tide', 'Postcard', 'Ferry', 'Rooftop', 'Anchor'];
const STING = ['Gullspeak: the talking shed of Palmjacked.', 'You are tuned to Gullspeak.', 'Gullspeak, now with more gulls.'];
const VOWELS = ['vocA', 'vocE', 'vocO', 'vocI'];
const LOOP = ['dj', 'song', 'dj', 'song', 'dj', 'song', 'ad'];
export const TALK_TEMPO = 96;
const BEATS_PER_S = TALK_TEMPO / 60;

// The notes and timing of one spoken line: one vowel blip per syllable,
// the pitch falling at the end of a statement and rising on a question.
// Returns the events (beats, from `at`) and the length in seconds.
export function speechEvents(text, rng, at = 0) {
  const ev = [];
  const words = String(text).split(/\s+/).filter(Boolean);
  let t = 0;
  let semi = Math.floor(rng.next() * 4) - 2;
  for (let w = 0; w < words.length; w++) {
    const word = words[w];
    const n = syllables(word);
    const last = /[.!?]$/.test(word);
    const q = /\?$/.test(word);
    for (let s = 0; s < n; s++) {
      semi = Math.max(-5, Math.min(5, semi + Math.floor(rng.next() * 5) - 2));
      let sm = semi + (s === 0 ? 1 : 0);
      if (last && s === n - 1) sm += q ? 3 : -3;
      ev.push({ beat: at + t * BEATS_PER_S, inst: pick(rng, VOWELS), semi: sm, vel: 0.5 + 0.35 * rng.next() + (s === 0 ? 0.1 : 0) });
      t += 0.15 + 0.07 * rng.next();
    }
    t += /[,;:]$/.test(word) ? 0.2 : last ? 0.34 : 0.07;
  }
  return { events: ev, seconds: t };
}

export function createTalkComposer(rng) {
  const song = createComposer(createRng(Math.floor(rng.next() * 1e9) + 1), { tempo: [TALK_TEMPO, 1] });
  const dj = createCaptionPicker(rng, DJ_LINES);
  const ads = createCaptionPicker(rng, AD_LINES, 3);
  let events = [];
  let built = 0; // beats written
  let sbar = 0; // bars taken from the song composer
  let step = -1; // -1: the opening jingle, then the LOOP
  let lastTitle = -1;
  let lastSting = -1;
  const root = song.root;

  // the song's own bars; without `full` only pad and bass (a bed under speech)
  function bed(beat, bars, full) {
    for (let k = 0; k < bars; k++) {
      for (const n of song.bar(sbar++)) {
        if (!full && n.inst !== 'pad' && n.inst !== 'bass') continue;
        events.push({ beat: beat + k * 4 + n.beat, inst: n.inst, semi: n.semi, vel: n.vel * (full ? 1 : 0.55) });
      }
    }
  }
  // two bars: a rising figure on the pentatonic notes of the key, then a tag chord
  function jingle(ad) {
    const at = built;
    const pent = [0, 2, 4, 7, 9];
    let d = Math.floor(rng.next() * 3);
    const pat = ad ? [0, 0.5, 1, 1.5, 2, 3] : [0, 0.75, 1.5, 2, 2.5, 3.5];
    const inst = ad ? 'stab' : 'keys';
    for (let k = 0; k < pat.length; k++) {
      d = Math.max(0, Math.min(9, d + (rng.next() < 0.7 ? 1 : -1)));
      const semi = root + pent[d % 5] + 12 * Math.floor(d / 5);
      events.push({ beat: at + pat[k], inst, semi, vel: 0.6 });
      events.push({ beat: at + pat[k], inst: 'pluck', semi: semi + 12, vel: 0.4 });
    }
    for (const c of [0, 4, 7]) events.push({ beat: at + 4, inst, semi: root + c + 7, vel: 0.65 });
    events.push({ beat: at + 4, inst: 'kick', semi: 0, vel: 0.9 }, { beat: at + 4, inst: 'pad', semi: root, vel: 0.5 });
    if (!ad) {
      lastSting = pickIndex(rng, STING.length, lastSting);
      events.push({ beat: at, inst: 'cap', text: STING[lastSting], dur: 4 });
    }
    built += 8;
  }
  function speech(text, prefix) {
    const sp = speechEvents(text, rng, built + 0.4);
    for (const e of sp.events) events.push(e);
    const bars = Math.max(1, Math.ceil((0.4 + sp.seconds * BEATS_PER_S) / 4));
    events.push({ beat: built, inst: 'cap', text: prefix + text, dur: Math.max(3, sp.seconds + 1.8) });
    bed(built, bars, false);
    built += bars * 4;
  }
  function songSeg() {
    lastTitle = pickIndex(rng, ADJ.length * NOUN.length, lastTitle);
    const title = `${ADJ[lastTitle % ADJ.length]} ${NOUN[Math.floor(lastTitle / ADJ.length) % NOUN.length]}`;
    events.push({ beat: built, inst: 'cap', text: `Now playing: ${title}`, dur: 4.5 });
    bed(built, 8, true);
    built += 32;
  }
  function addSegment() {
    if (step < 0) jingle(false);
    else {
      const kind = LOOP[step % LOOP.length];
      if (kind === 'dj') {
        const news = nextNews(); // a story headline takes the slot once earned (core/radio.js)
        if (news) speech(news, HEADLINE_PREFIX);
        else speech(dj.next(), '');
      }
      else if (kind === 'song') songSeg();
      else {
        jingle(true);
        speech(ads.next(), 'Ad: ');
      }
    }
    step++;
  }
  function bar(i) {
    while (built < (i + 1) * 4) addSegment();
    const lo = i * 4, hi = lo + 4;
    const out = [];
    const keep = [];
    for (const e of events) {
      if (e.beat >= lo && e.beat < hi) out.push({ ...e, beat: e.beat - lo });
      else if (e.beat >= hi) keep.push(e);
    }
    events = keep;
    return out;
  }
  return { tempo: TALK_TEMPO, root, bar };
}

export function createStation(id, rng) {
  if (id === 'chill') return createChillComposer(rng);
  if (id === 'talk') return createTalkComposer(rng);
  return createRadioSequencer(id, rng);
}
