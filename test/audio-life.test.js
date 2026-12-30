// 0.58.93 (D: "the ocean waves are very repetitive ... at high speed it just
// starts repeating the same thing ... characters don't make enough noise"):
// the sea is drawn a wave at a time, wind and road do not come round again,
// the score note climbs, people shout, and the new sounds are in the bank.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../src/core/rng.js';
import { createSurf } from '../src/audio/surfwaves.js';
import { createCombo, comboSemis, semisRate, LADDER, COMBO_WINDOW } from '../src/audio/combo.js';
import { pickYell, blocksCar, crowdLevel, YELLS } from '../src/audio/streetlife.js';
import { buildAll } from '../scripts/audio-analyze.mjs';
import { renderSea, renderRush, envelopeRepeat } from '../scripts/audio-life.mjs';
import { pitchOf } from '../src/audio/analyze.js';

test('the sea: no two waves alike, gaps vary, never three in a row close together', () => {
  const surf = createSurf(createRng(11));
  const seen = new Set();
  const gaps = [], sizes = [];
  let close = 0;
  for (let k = 0; k < 400; k++) {
    const w = surf.next(0.2);
    for (const v of [w.gap, w.size, w.rise, w.fall, w.bright, w.rate, w.foam]) assert.ok(Number.isFinite(v) && v > 0);
    assert.ok(w.pan >= -1 && w.pan <= 1);
    assert.ok(w.size >= 0.25 && w.size <= 1.25 && w.gap >= 0.8 && w.gap < 8);
    seen.add(`${w.gap.toFixed(3)}/${w.size.toFixed(3)}/${w.bright.toFixed(0)}`);
    gaps.push(w.gap);
    sizes.push(w.size);
    close = w.gap < 1.55 ? close + 1 : 0;
    assert.ok(close < 2, 'two close waves at most');
  }
  assert.equal(seen.size, 400);
  assert.ok(Math.max(...gaps) / Math.min(...gaps) > 4, 'calm stretches and busy ones');
  assert.ok(Math.max(...sizes) / Math.min(...sizes) > 2.2, 'small waves and big ones');
});

test('the sea: the same seed gives the same waves; wind brings them bigger and closer', () => {
  const a = createSurf(createRng(5)), b = createSurf(createRng(5));
  for (let k = 0; k < 50; k++) assert.deepEqual({ ...a.next(0.3) }, { ...b.next(0.3) });
  const mean = (rough) => {
    const s = createSurf(createRng(9));
    let g = 0, z = 0;
    for (let k = 0; k < 600; k++) { const w = s.next(rough); g += w.gap; z += w.size; }
    return [g / 600, z / 600];
  };
  const calm = mean(0), storm = mean(1);
  assert.ok(storm[0] < calm[0] * 0.85 && storm[1] > calm[1] * 1.2, `${calm} -> ${storm}`);
});

test('the rendered sea and the wind and road at speed do not come round again', () => {
  const bank = buildAll(48000);
  const sea = envelopeRepeat(renderSea(bank, 40).data);
  assert.ok(sea.score < 0.5, `sea ${sea.score.toFixed(2)} at ${sea.lag} s`);
  const fixed = envelopeRepeat(renderRush(bank, 30, false), 1, 6);
  const now = envelopeRepeat(renderRush(bank, 30, true), 1, 6);
  assert.ok(fixed.score > 0.7, `loops at a fixed rate repeat (${fixed.score.toFixed(2)}): the measure sees it`);
  assert.ok(now.score < 0.5, `with gusts and two speeds ${now.score.toFixed(2)}`);
});

test('the score note climbs with the chain, starts again after a pause, and stays in tune at the top', () => {
  const c = createCombo();
  let t = 10;
  const steps = [];
  for (let k = 0; k < 14; k++) { steps.push(c.hit(t)); t += 1; }
  assert.deepEqual(steps, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
  assert.equal(c.hit(t + COMBO_WINDOW + 0.1), 0, 'a pause starts the chain again');
  c.reset();
  assert.equal(c.hit(t), 0);
  for (let k = 1; k < LADDER.length; k++) assert.ok(comboSemis(k) > comboSemis(k - 1), 'each step higher');
  for (let k = LADDER.length; k < 40; k++) assert.ok(comboSemis(k) === 21 || comboSemis(k) === 24, 'rocks between the two top notes');
  assert.notEqual(comboSemis(LADDER.length), comboSemis(LADDER.length + 1));
  assert.ok(Math.abs(semisRate(12) - 2) < 1e-9 && semisRate(0) === 1);
  for (const s of LADDER) assert.ok([0, 2, 4, 7, 9].includes(s % 12), 'major pentatonic: any two notes sound well together');
});

test('people: never the same shout twice running, the long scream only for real danger', () => {
  const rng = createRng(3);
  let last = '';
  const seen = new Set();
  for (let k = 0; k < 300; k++) {
    const y = pickYell(rng, last, 0.2);
    assert.notEqual(y, last);
    assert.notEqual(y, 'scream');
    seen.add(y);
    last = y;
  }
  assert.equal(seen.size, 3);
  for (let k = 0; k < 300; k++) { const y = pickYell(rng, last, 1); assert.notEqual(y, last); seen.add(y); last = y; }
  assert.deepEqual([...seen].sort(), [...YELLS].sort());
});

test('drivers honk at a player stopped right ahead, not beside, behind, far off or while they still roll', () => {
  // the car faces +x
  assert.ok(blocksCar(6, 0.5, 1, 0, 0));
  assert.ok(!blocksCar(6, 3, 1, 0, 0), 'on the sidewalk beside');
  assert.ok(!blocksCar(-6, 0, 1, 0, 0), 'behind');
  assert.ok(!blocksCar(20, 0, 1, 0, 0), 'far ahead');
  assert.ok(!blocksCar(6, 0, 1, 0, 8), 'the car still moves');
  assert.ok(blocksCar(0, 6, 0, 1, 0.5), 'a car facing +z');
  assert.equal(crowdLevel(0), 0);
  assert.ok(crowdLevel(3) > 0.4 && crowdLevel(3) < crowdLevel(9) && crowdLevel(50) === 1);
});

test('the new sounds: in the bank, voices pitched like voices, the wash in step with the rotor', () => {
  const bank = buildAll(48000);
  const B = bank.buffers;
  for (const n of ['surf', 'rotorwash', 'crowd', 'yellA', 'yellB', 'yellC', 'scream', 'bark', 'ding']) assert.ok(B[n], n);
  assert.equal(B.rotorwash.length, B.rotor.length, 'same length: the two loops stay in step at any rotor speed');
  assert.ok(bank.loops.includes('rotorwash') && bank.loops.includes('crowd') && bank.loops.includes('surf'));
  const f = (n, lo, hi) => pitchOf(B[n].getChannelData(0), B[n].sampleRate, lo, hi);
  const man = f('yellA', 80, 600), woman = f('yellB', 80, 600), scream = f('scream', 200, 1200);
  assert.ok(man > 120 && man < 230, `a man's shout ${man.toFixed(0)} Hz`);
  assert.ok(woman > 230 && woman < 430, `a woman's shout ${woman.toFixed(0)} Hz`);
  assert.ok(scream > 480 && scream < 800, `the scream ${scream.toFixed(0)} Hz`);
  const ding = f('ding', 300, 1500);
  assert.ok(Math.abs(ding / 659.3 - 1) < 0.03, `the reward note is E5 (${ding.toFixed(0)} Hz)`);
});

// People who speak, answer and cheer (0.58.116, D: "a ghost town").
test('street life: every walker has their own voice, the same each time', async () => {
  const { voiceRate } = await import('../src/audio/streetlife.js');
  const seen = new Set();
  for (let i = 0; i < 40; i++) {
    const r = voiceRate(i);
    assert.ok(r >= 0.78 && r <= 1.3, `voice ${i} ${r}`);
    assert.equal(voiceRate(i), r);
    seen.add(r.toFixed(2));
  }
  assert.ok(seen.size > 20, `40 walkers, ${seen.size} different voices`);
});

test('street life: more is said where more people are, and a word or two at a time', async () => {
  const { talkGap, sayPlan, newSay, cheerVoices } = await import('../src/audio/streetlife.js');
  const { createRng } = await import('../src/core/rng.js');
  const rng = createRng(7);
  const mean = (people) => { let s = 0; for (let k = 0; k < 400; k++) s += talkGap(rng, people); return s / 400; };
  const alone = mean(1), busy = mean(8);
  assert.ok(alone > 6 && alone < 8, `alone ${alone}`);
  assert.ok(busy > 2 && busy < 3.2, `busy ${busy}`);
  const out = newSay();
  for (let k = 0; k < 200; k++) {
    sayPlan(rng, out);
    assert.ok(out.n >= 1 && out.n <= 3);
    for (let j = 1; j < out.n; j++) {
      assert.notEqual(out.name[j], out.name[j - 1], 'no sound twice running');
      assert.ok(out.at[j] - out.at[j - 1] >= 0.2);
    }
  }
  assert.equal(cheerVoices(0, 'gold'), 0, 'nobody there, nobody cheers');
  assert.equal(cheerVoices(1, 'gold'), 1);
  assert.equal(cheerVoices(9, 'gold'), 4);
  assert.equal(cheerVoices(9, 'bronze'), 2);
});

test('venue music: the nearest cafe front, its own station, quiet with distance and under the car radio', async () => {
  const { nearestVenue, venueStation, venueLevel, venueLowpass, VENUE_R, VENUE_STATIONS } = await import('../src/audio/streetlife.js');
  const fronts = [
    { id: 0, kind: 'hotel', door: { x: 1, z: 0 }, tables: [] },
    { id: 1, kind: 'cafe', door: { x: 20, z: 0 }, tables: [] },
    { id: 2, kind: 'cafe', door: { x: 0, z: 23 }, tables: [{ x: 0, z: 22 }] },
    { id: 3, kind: 'cafe', door: { x: 500, z: 0 }, tables: [] },
  ];
  const out = { id: -1, x: 0, z: 0, d: 0 };
  nearestVenue(fronts, 0, 0, out);
  assert.equal(out.id, 2, 'the terrace a little further wins over the bare front');
  assert.equal(out.d, 23);
  nearestVenue(fronts, 300, 300, out);
  assert.equal(out.id, -1);
  nearestVenue(null, 0, 0, out);
  assert.equal(out.id, -1);
  const seen = new Set();
  for (let i = 0; i < 60; i++) {
    const s = venueStation(i);
    assert.ok(VENUE_STATIONS.includes(s) && s !== 'talk');
    assert.equal(venueStation(i), s);
    seen.add(s);
  }
  assert.equal(seen.size, VENUE_STATIONS.length, 'every station is played somewhere');
  assert.equal(venueLevel(0, 1, false, false), 1);
  assert.equal(venueLevel(VENUE_R, 1, false, false), 0);
  assert.equal(venueLevel(5, 1, true, true), 0, 'the car radio is on: no second tune over it');
  assert.ok(venueLevel(10, 0, false, false) < venueLevel(10, 1, false, false), 'louder at night');
  assert.ok(venueLevel(10, 1, true, false) < venueLevel(10, 1, false, false), 'softer from inside a car');
  assert.ok(venueLowpass(0, false) > 3000 && venueLowpass(VENUE_R, false) < 700, 'dull from far, open at the door');
});
