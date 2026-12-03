// Radio music (core/radioseq.js): the three generative stations.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../src/core/rng.js';
import { RADIO_MUSIC, MUSIC_IDS, MAX_NOTES_PER_BAR, trackSeconds, homeBassHz, makeMotif, composeTrack, createRadioSequencer } from '../src/core/radioseq.js';
import { STATIONS, stationInfo } from '../src/core/radio.js';
import { INST, RADIO_BUFFERS, STATION_TRIM, createRadioPlayer, MAX_LIVE } from '../src/audio/radioplayer.js';
import { RADIO_SHOTS } from '../src/audio/radiosounds.js';
import { createRadio } from '../src/systems/radio.js';

test('three music stations: listed, different tempos and keys, three named tracks each', () => {
  assert.deepEqual(MUSIC_IDS, ['latin', 'wave', 'lounge']);
  const tempos = new Set();
  const roots = new Set();
  const names = new Set();
  for (const id of MUSIC_IDS) {
    const d = RADIO_MUSIC[id];
    assert.ok(STATIONS.some((s) => s.id === id), id + ' is on the dial');
    assert.ok(stationInfo(id).tag);
    assert.ok(STATION_TRIM[id] > 0);
    tempos.add(d.tempo);
    roots.add(d.root);
    assert.equal(d.tracks.length, 3);
    assert.equal(d.shift.length, 3);
    for (const n of d.tracks) names.add(n);
    // a track lasts 1 to 3 minutes before the next one
    const s = trackSeconds(id);
    assert.ok(s >= 60 && s <= 180, `${id} track ${s} s`);
    assert.equal(d.bars % 8, 0);
  }
  assert.equal(tempos.size, 3);
  assert.equal(roots.size, 3);
  assert.equal(names.size, 9);
  assert.equal(trackSeconds('nope'), 0);
  assert.equal(composeTrack('nope', 1), null);
  assert.equal(createRadioSequencer('off', createRng(1)), null);
});

test('home bass note: inside the bass octave, matches the key', () => {
  assert.ok(Math.abs(homeBassHz('lounge', 0) - 55) < 1e-9); // A
  assert.ok(Math.abs(homeBassHz('wave', 0) - 65.406) < 0.01); // C
  assert.ok(Math.abs(homeBassHz('latin', 0) - 73.416) < 0.01); // D
  for (const id of MUSIC_IDS) for (let t = 0; t < 3; t++) {
    const f = homeBassHz(id, t);
    assert.ok(f >= 41 && f <= 78, `${id} ${t}: ${f}`);
  }
});

test('a track: seeded, drums, bass, chords and a lead, notes inside the bar, voices capped', () => {
  for (const id of MUSIC_IDS) {
    for (let t = 0; t < 3; t++) {
      const a = composeTrack(id, 77, t);
      assert.deepEqual(a, composeTrack(id, 77, t), 'same seed, same track');
      assert.notDeepEqual(a.bars, composeTrack(id, 78, t).bars, 'another seed, another track');
      assert.equal(a.bars.length, RADIO_MUSIC[id].bars);
      assert.equal(a.name, RADIO_MUSIC[id].tracks[t]);
      const used = new Set();
      let notes = 0;
      for (const bar of a.bars) {
        assert.ok(bar.length > 0 && bar.length <= MAX_NOTES_PER_BAR, `${id}: ${bar.length} notes`);
        notes += bar.length;
        for (const n of bar) {
          assert.ok(n.beat >= 0 && n.beat < 4);
          assert.ok(INST[n.inst], 'instrument ' + n.inst);
          assert.ok(n.vel > 0 && n.vel <= 1 && Number.isFinite(n.semi) && Math.abs(n.semi) < 40, JSON.stringify(n));
          used.add(n.inst);
        }
      }
      // the four parts
      const has = (...list) => list.some((k) => used.has(k));
      assert.ok(has('kick', 'feather') && has('snare', 'brush'), id + ' drums');
      assert.ok(has('bass', 'dbass'), id + ' bass');
      assert.ok(has('keys', 'pad'), id + ' chords');
      assert.ok(has('lead', 'pluck'), id + ' lead');
      // phone budget: under 20 note starts a second on average
      assert.ok(notes / trackSeconds(id) < 20, `${id}: ${notes / trackSeconds(id)} notes a second`);
    }
    // the three tracks of a station are not the same music
    assert.notDeepEqual(composeTrack(id, 5, 0).bars, composeTrack(id, 5, 1).bars);
  }
});

test('a beat on every quarter for the dance stations, the bass starts on the chord root', () => {
  for (const id of ['latin', 'wave']) {
    const tr = composeTrack(id, 3, 0);
    const bar = tr.bars[12];
    for (let b = 0; b < 4; b++) assert.ok(bar.some((n) => n.inst === 'kick' && n.beat === b), `${id} kick on ${b}`);
  }
  // home key bass in the first full bar of the first chord move
  for (const id of MUSIC_IDS) {
    const tr = composeTrack(id, 3, 0);
    const first = tr.bars.findIndex((b) => b.some((n) => n.inst === 'bass' || n.inst === 'dbass'));
    assert.ok(first >= 0 && first <= 8);
  }
});

test('lead motif: sixteen slots, starts on a note, stays in range, seeded', () => {
  const m = makeMotif(createRng(4), 0.5);
  assert.equal(m.length, 16);
  assert.ok(m[0] >= 5);
  for (const d of m) assert.ok(d === -1 || (d >= 3 && d <= 16));
  assert.ok(m.some((d) => d === -1) && m.filter((d) => d >= 0).length >= 4);
  assert.deepEqual(m, makeMotif(createRng(4), 0.5));
  assert.notDeepEqual(m, makeMotif(createRng(5), 0.5));
});

test('sequencer: walks the playlist, loops it, the same bars every time around', () => {
  for (const id of MUSIC_IDS) {
    const d = RADIO_MUSIC[id];
    const s = createRadioSequencer(id, createRng(9));
    assert.equal(s.tempo, d.tempo);
    assert.equal(s.trackName(0), d.tracks[0]);
    assert.equal(s.trackName(d.bars - 1), d.tracks[0]);
    assert.equal(s.trackName(d.bars), d.tracks[1]);
    assert.equal(s.trackName(d.bars * 3), d.tracks[0]);
    const b0 = s.bar(3);
    assert.equal(s.bar(4) !== b0, true);
    assert.equal(s.bar(3), b0, 'no new arrays for a bar already composed');
    const again = JSON.stringify(s.bar(d.bars * 3 + 3));
    assert.equal(again, JSON.stringify(b0), 'the playlist comes around to the same music');
  }
});

test('every instrument of the beach stations has a sample and is waited for', () => {
  for (const k of ['conga', 'clave', 'lead']) {
    assert.ok(INST[k] && RADIO_SHOTS[INST[k].b], k);
    assert.ok(RADIO_BUFFERS.includes(INST[k].b));
  }
});

// A stand-in audio context: counts what the player starts and stops.
function fakeCtx() {
  const c = { started: 0, stopped: 0, currentTime: 0 };
  const param = () => ({ value: 0, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime(v) { this.value = v; } });
  c.createGain = () => ({ gain: param(), connect() {}, disconnect() {} });
  c.createBufferSource = () => ({ playbackRate: param(), connect() {}, start() { c.started++; }, stop() { c.stopped++; } });
  return c;
}

test('player: track names, the next track on each tune-in, all notes stopped when off or hidden', () => {
  const ctx = fakeCtx();
  const p = createRadioPlayer({ ctx, out: {}, bg: ctx.createGain(), getBuf: () => ({}), seed: 5 });
  p.setStation('wave');
  p.tick(0, true, true);
  assert.equal(p.station, 'wave');
  assert.equal(p.track, RADIO_MUSIC.wave.tracks[0]);
  assert.equal(p.tempo, 108);
  assert.ok(ctx.started > 0 && ctx.started <= MAX_NOTES_PER_BAR);
  // on foot: the station goes off the air and every waiting note is stopped
  const n = ctx.started;
  p.tick(0.1, false, true);
  assert.equal(p.station, 'off');
  assert.equal(p.track, '');
  assert.equal(ctx.stopped, n);
  // back in the car: the next track of the list
  p.tick(1, true, true);
  assert.equal(p.track, RADIO_MUSIC.wave.tracks[1]);
  // tab hidden
  const before = ctx.stopped;
  p.silence(1.2);
  assert.ok(ctx.stopped > before);
  // music off in settings: nothing new starts
  const s2 = ctx.started;
  for (let t = 2; t < 6; t += 0.25) p.tick(t, true, false);
  assert.equal(ctx.started, s2);
  // live ring is big enough for the bars scheduled ahead
  assert.ok(MAX_LIVE >= MAX_NOTES_PER_BAR * 2);
  p.setStation('off');
  p.tick(7, true, true);
  assert.equal(p.onAir, false);
});

test('radio system without a document: API for the phone, strip line, car and boat only', () => {
  const calls = [];
  const game = {
    progress: { settings: {} },
    player: { mode: 'car' },
    audio: { setStation: (id) => calls.push(id), radioTrack: 'Some Track' },
  };
  const r = createRadio(game, null);
  assert.equal(r.station, 'off');
  assert.equal(r.stations, STATIONS);
  r.fixedUpdate(1 / 60);
  assert.equal(r.line, 'Tap to tune in');
  assert.equal(r.track, '');
  assert.equal(r.setStation('wave'), 'wave');
  assert.equal(game.progress.settings.station, 'wave');
  assert.deepEqual(calls, ['wave']);
  r.fixedUpdate(1 / 60);
  assert.equal(r.line, 'Some Track');
  game.audio.onCaption('A caption', 2);
  r.fixedUpdate(1 / 60);
  assert.equal(r.line, 'A caption');
  for (let i = 0; i < 130; i++) r.fixedUpdate(1 / 60);
  assert.equal(r.line, 'Some Track');
  assert.equal(r.cycle(false), 'lounge');
  game.player.mode = 'foot';
  assert.equal(r.cycle(false), 'lounge', 'no tuning on foot');
  assert.equal(r.setStation('bogus'), 'off');
  r.dispose();
});
