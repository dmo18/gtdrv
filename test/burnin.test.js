// The burn-in harness (scripts/burnin.mjs): its matrix covers what the owner
// asked for, its limits are the ones written down, and its verdict fails on
// each of them. Pure: no browser is started here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PROFILES, LIMITS, judge, heapSlope, histQuantile, warmupOf, summaryMarkdown } from '../scripts/burnin.mjs';

const clean = () => ({
  profile: PROFILES[0],
  numbers: {
    gameMinutes: 60, pageErrors: 0, gameErrors: 0, programsMax: 58, heapMbPerHour: 4, camJumps: 0, recorderCameraJumps: 0, wedgeMaxS: 0.4,
    framesOver100: 0, glitches: 0, uiStuck: 0, saveRoundTrip: 1, frameMsP50: 3, frameMsP95: 6, frameMsP99: 9, frameMsMax: 40,
  },
});

test('burn-in: the matrix covers the sizes, tiers, day and night, clear and rain', () => {
  const short = PROFILES.filter((p) => !p.soak);
  const sizes = new Set(short.map((p) => `${p.w}x${p.h}`));
  for (const s of ['780x360', '986x443', '915x412', '1080x480', '640x360', '690x280', '1280x800', '1920x1080', '412x915']) assert.ok(sizes.has(s), 'size ' + s);
  // The owner's phone at its own pixel ratio, on every tier.
  const s24 = short.filter((p) => p.w === 986 && p.h === 443 && p.dpr === 2.44);
  assert.deepEqual(new Set(s24.map((p) => p.tier)), new Set(['Low', 'Normal', 'High']));
  for (const tier of ['Low', 'Normal', 'High']) {
    const of = short.filter((p) => p.tier === tier);
    assert.ok(of.some((p) => p.hour === 13) && of.some((p) => p.hour === 23), tier + ' by day and by night');
    assert.ok(of.some((p) => p.weather === 'clear') && of.some((p) => p.weather === 'rain'), tier + ' clear and in rain');
  }
  assert.ok(short.some((p) => p.portrait), 'a phone held upright');
  assert.ok(short.some((p) => !p.touch), 'a desktop without touch');
  assert.ok(short.filter((p) => p.story).length >= 3, 'the story on several profiles');
  const names = new Set(PROFILES.map((p) => p.name));
  assert.equal(names.size, PROFILES.length, 'every profile has its own name');
});

test('burn-in: four long soaks of 60 to 120 game minutes', () => {
  const soaks = PROFILES.filter((p) => p.soak);
  assert.equal(soaks.length, 4);
  for (const p of soaks) assert.ok(p.minutes >= 60 && p.minutes <= 120, p.name);
  assert.ok(soaks.some((p) => p.hour === 'live' && p.weather === 'live'), 'the clock and the weather run by themselves in a soak');
  assert.ok(new Set(soaks.map((p) => p.tier)).size === 3, 'every tier soaks');
});

test('burn-in: the limits are the ones asked for', () => {
  assert.equal(LIMITS.programs, 60);
  assert.equal(LIMITS.heapMbPerHour, 20);
  assert.equal(LIMITS.wedgeS, 2);
  assert.equal(LIMITS.frameMs, 100);
  assert.ok(Math.abs(LIMITS.camJumpM - 0.3048) < 1e-9);
});

test('burn-in: a clean run passes and each limit fails it', () => {
  assert.deepEqual(judge(clean()).fails, []);
  const breakIt = (edit) => { const r = clean(); edit(r.numbers, r); return judge(r).fails.length; };
  assert.equal(breakIt((n) => { n.pageErrors = 1; }), 1);
  assert.equal(breakIt((n) => { n.gameErrors = 1; }), 1);
  assert.equal(breakIt((n) => { n.programsMax = 61; }), 1);
  assert.equal(breakIt((n) => { n.programsMax = 60; }), 0);
  assert.equal(breakIt((n) => { n.heapMbPerHour = 20.1; }), 1);
  assert.equal(breakIt((n) => { n.camJumps = 1; }), 1);
  assert.equal(breakIt((n) => { n.recorderCameraJumps = 1; }), 1);
  assert.equal(breakIt((n) => { n.wedgeMaxS = 2.02; }), 1);
  assert.equal(breakIt((n) => { n.wedgeMaxS = 2; }), 0);
  assert.equal(breakIt((n) => { n.framesOver100 = 1; }), 1);
  assert.equal(breakIt((n) => { n.glitches = 1; }), 1);
  assert.equal(breakIt((n) => { n.uiStuck = 1; }), 1);
  assert.equal(breakIt((n) => { n.saveRoundTrip = 0; }), 1);
  assert.equal(breakIt((n, r) => { r.crashed = 'the page closed'; }), 1);
});

test('burn-in: heap growth over a short run is a note, over a long run a failure', () => {
  const r = clean();
  r.numbers.heapMbPerHour = 45;
  r.numbers.gameMinutes = 10;
  const short = judge(r);
  assert.equal(short.fails.length, 0);
  assert.ok(short.warns.some((w) => /heap/.test(w)));
  r.numbers.gameMinutes = LIMITS.heapMinMinutes;
  assert.ok(judge(r).fails.some((w) => /heap/.test(w)));
});

test('burn-in: the heap slope is MB per game hour after the warm-up', () => {
  // 0.5 MB a minute after minute 3, a jump before it that must not count.
  const s = [[1, 100], [2, 160], [3, 200], [4, 200.5], [5, 201], [6, 201.5], [7, 202]];
  assert.ok(Math.abs(heapSlope(s, 3) - 30) < 1e-6);
  assert.equal(heapSlope([[3, 1], [4, 2], [5, 3]], 3), null, 'too few samples');
  assert.ok(Math.abs(heapSlope([[3, 50], [4, 50], [5, 50], [6, 50]], 3)) < 1e-9);
  assert.equal(warmupOf(10), 3);
  assert.equal(warmupOf(120), 30);
});

test('burn-in: quantiles from the frame histogram', () => {
  const h = new Array(800).fill(0);
  h[11] = 90; // 2.75 to 3 ms
  h[39] = 9; // 9.75 to 10 ms
  h[799] = 1; // everything over
  assert.equal(histQuantile(h, 0.25, 0.5), 3);
  assert.equal(histQuantile(h, 0.25, 0.95), 10);
  assert.equal(histQuantile(h, 0.25, 1), 200);
  assert.equal(histQuantile(new Array(8).fill(0), 0.25, 0.5), 0);
});

test('burn-in: the summary table has a row a profile and says FAIL where it failed', () => {
  const a = clean(), b = clean();
  b.profile = PROFILES[1];
  b.numbers.programsMax = 61;
  for (const r of [a, b]) Object.assign(r, judge(r));
  const md = summaryMarkdown([a, b]).split('\n');
  assert.equal(md.length, 4);
  assert.ok(md[2].includes(PROFILES[0].name) && / pass \|$/.test(md[2]));
  assert.ok(md[3].includes(PROFILES[1].name) && /FAIL \(1\)/.test(md[3]));
  assert.ok(!/[–—]/.test(md.join('\n')), 'no long dashes');
});
