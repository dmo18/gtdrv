// Gold can be earned in every story mission (docs/PLAYTEST.md 9). The medal
// rule (core/mission.js, pinned by test/missionrunner.test.js) is: bronze
// finished, silver one par target met, gold both, a missing target not met.
// So every playable row needs both targets: a time, and either a style
// score (missions about jumps) or a clean run (world/sbstory.js `clean`).
// The time par is checked against what the seen bots took.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { MISSIONS, MISSION_BY_ID, CLEAN_STYLE, clean } from '../src/world/sbstory.js';
import { A1_PAR, A2_PAR, A3_PAR } from '../src/world/sbslice.js';
import { C1_NEED } from '../src/world/sbchainc.js';
import { createMissionRun, stepMission, EV_DONE, EV_MISS, STEP } from '../src/core/mission.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';
import { createRng } from '../src/core/rng.js';
import { createStorySystem } from '../src/systems/story.js';
import { regionCity } from './regionfixture.js';
import { planFronts } from '../src/world/sbfronts.js';
import { resolvePlace } from '../src/world/storyplaces.js';

const PLAYABLE = MISSIONS.filter((m) => !m.stub);
// The finale's rows are another package's: stubs here until it lands. Once
// playable they must carry both targets too (the first test); their times
// are that package's to prove.
const NOT_MINE = ['A4', 'A5'];
const MINE = PLAYABLE.filter((m) => !NOT_MINE.includes(m.id));
// Missions about jumps: the style target is stunt points.
const STUNT_STYLE = { A1: A1_PAR.style, C1: C1_NEED };

// The seen bot's time for a mission: docs/seen/<file>.json numbers[<key>].
const SEEN = {
  A1: ['play-slice', 'a1Seconds'], A2: ['play-slice', 'a2Seconds'], A3: ['play-slice', 'a3Seconds'],
  B1: ['play-b', 'b1Seconds'], B3: ['play-b', 'b3Seconds'], B4: ['play-b', 'b4Seconds'],
  D1: ['play-d', 'd1Seconds'], D2: ['play-d', 'd2Seconds'], D3: ['play-d', 'd3Seconds'],
  E1: ['play-e', 'e1Time'], E2: ['play-e', 'e2Time'], E3: ['play-e', 'e3Time'],
  F1: ['play-f', 'f1Seconds'], F2: ['play-f', 'f2Seconds'], F3: ['play-f', 'f3Seconds'], F4: ['play-f', 'f4Seconds'],
};
// Played by no seen bot from start to end with a time written down: their
// time pars are still the first guesses (docs/STATUS.md).
const NOT_TIMED = ['B2', 'C1', 'C2', 'C3', 'C4', 'D4'];
const MARGIN = 1.15; // the par is at least 15 percent over the bot's time

const seenNumbers = (file) => JSON.parse(readFileSync(new URL(`../docs/seen/${file}.json`, import.meta.url), 'utf8')).numbers;

test('every playable mission has a par for each medal it can award: a time and a second target', () => {
  assert.ok(PLAYABLE.length >= 22, String(PLAYABLE.length));
  for (const m of MISSIONS) {
    if (m.stub) { assert.ok(NOT_MINE.includes(m.id), `${m.id} is a stub`); continue; }
    const p = m.par;
    assert.ok(p && p.time > 0, `${m.id}: a time par (silver)`);
    assert.ok(p.style > 0, `${m.id}: a second target (gold), else gold can never be earned`);
    if (Object.hasOwn(STUNT_STYLE, m.id)) {
      assert.equal(p.clean, undefined, m.id);
      assert.equal(p.style, STUNT_STYLE[m.id], `${m.id}: stunt points`);
    } else {
      assert.deepEqual(p, clean(p.time), `${m.id}: a clean run`);
      assert.equal(p.style, CLEAN_STYLE);
    }
  }
  assert.ok(CLEAN_STYLE > 0);
});

test('the table is the one source: no package lays a par without a second target over a row', () => {
  // The cold open slice names its pars; they are the rows'.
  assert.deepEqual(MISSION_BY_ID.A1.par, A1_PAR);
  assert.deepEqual(MISSION_BY_ID.A2.par, A2_PAR);
  assert.deepEqual(MISSION_BY_ID.A3.par, A3_PAR);
  assert.equal(MISSION_BY_ID.C1.par.style, C1_NEED);
  // No content file carries a time-only par (the shape that made gold unreachable).
  const dirs = ['../src/systems/', '../src/world/'];
  let files = 0;
  for (const d of dirs) {
    for (const f of readdirSync(new URL(d, import.meta.url))) {
      if (!/^(story|sb)[a-z]*\.js$/.test(f) || f === 'sbfinale.js' || f === 'storyfinale.js') continue;
      files++;
      const src = readFileSync(new URL(d + f, import.meta.url), 'utf8');
      assert.ok(!/style:\s*0\s*\}/.test(src), `${f}: a par with style 0`);
      for (const mm of src.matchAll(/register\('([A-F]\d)'[^\n]*\{\s*time:\s*(\d+),\s*style:\s*([A-Z0-9_]+)\s*\}/g)) {
        assert.equal(+mm[2], MISSION_BY_ID[mm[1]].par.time, `${f}: ${mm[1]} time is the row's`);
      }
    }
  }
  assert.ok(files >= 12, String(files));
});

test('the gold time par is reachable: the seen bot beats it with 15 percent to spare', () => {
  const timed = Object.keys(SEEN);
  assert.deepEqual([...timed, ...NOT_TIMED].sort(), MINE.map((m) => m.id).sort(), 'every playable mission is timed or listed as not timed');
  for (const id of timed) {
    const [file, key] = SEEN[id];
    const t = seenNumbers(file)[key];
    assert.ok(Number.isFinite(t) && t > 0, `${id}: ${file}.json ${key}`);
    const par = MISSION_BY_ID[id].par.time;
    assert.ok(t * MARGIN <= par, `${id}: the bot took ${t} s, the par is ${par} s`);
  }
  // The pars never got tighter than the first guesses.
  const FIRST = { A1: 120, A2: 150, A3: 150, B1: 150, B2: 180, B3: 75, B4: 300, C1: 75, C2: 60, C3: 50, C4: 60, D1: 240, D2: 260, D3: 200, D4: 240, E1: 100, E2: 240, E3: 230, F1: 150, F2: 240, F3: 180, F4: 220 };
  for (const m of MINE) assert.ok(m.par.time >= FIRST[m.id], `${m.id}: ${m.par.time} against ${FIRST[m.id]}`);
});

test('under the pinned medal rule each row gives bronze, silver and gold', () => {
  // One short stage with the row's own par; the style score is what the host reports.
  const finish = (par, seconds, style) => {
    const run = createMissionRun({ id: 'T', stages: [{ kind: 'wait', text: 'Wait', wait: seconds }], par }, { seed: 1 });
    const w = { style };
    for (let k = 0; k < Math.ceil(seconds / STEP) + 5; k++) if (stepMission(run, STEP, w) === EV_DONE) break;
    assert.equal(run.phase, 'done');
    return run.medal;
  };
  for (const m of PLAYABLE) {
    const p = m.par;
    assert.equal(finish(p, 1, p.style), 'gold', `${m.id}: in time and the second target met`);
    assert.equal(finish(p, 1, 0), 'silver', `${m.id}: in time only`);
    assert.equal(finish(p, p.time + 1, p.style), 'silver', `${m.id}: the second target only`);
    assert.equal(finish(p, p.time + 1, 0), 'bronze', `${m.id}: neither`);
  }
});

// ---- the host scores a clean run ----

const DT = 1 / 60;
function hostGame() {
  const sb = regionCity('south-beach');
  if (!sb.fronts) sb.fronts = planFronts(sb);
  const s0 = resolvePlace(sb, { street: 'Ocean Drive', cross: '8th Street' });
  const events = createEvents();
  const car = { kind: 'car', spec: { id: 'sedan', health: 1000 }, x: s0.x, z: s0.z, heading: s0.heading, speed: 0, health: 1000, color: 1 };
  const game = {
    city: sb, events, time: 0, rng: createRng(5), progress: defaultProgress(),
    player: { mode: 'car', vehicle: car, walker: { x: s0.x, z: s0.z, heading: 0, speed: 0, life: 'ok' }, x: s0.x, z: s0.z, heading: s0.heading, wanted: 0 },
    vehicles: [car],
    hud: { toast() {}, setEvent() {} },
    traffic: { clearNear() {} },
    map: { markers: [], addLayer: () => ({ remove() {} }) },
    addVehicle(v) { game.vehicles.push(v); return v; },
    enterVehicle(v) { v.driver = 'player'; game.player.vehicle = v; game.player.mode = v.kind; return true; },
    setPlayerMode(m) { game.player.mode = m; },
  };
  const story = createStorySystem(game, null);
  const step = (n) => { for (let i = 0; i < n; i++) { game.time += DT; story.fixedUpdate(DT); } };
  const put = (x, z) => { const v = game.player.vehicle; v.x = x; v.z = z; game.player.x = x; game.player.z = z; };
  return { game, story, s0, step, put };
}
// A1 with a two leg test content and `par`; `missFirst`: the first leg's 2 s clock runs out once.
function playA1(par, missFirst, stunt = 0) {
  const h = hostGame();
  const { story, s0, step, put, game } = h;
  let misses = 0;
  game.events.on('storyMiss', () => { misses++; });
  story.register('A1', {
    start: { x: s0.x, z: s0.z, heading: s0.heading },
    stages: [
      { kind: 'go', text: 'First ring', x: s0.x + 60, z: s0.z, limit: 2 },
      { kind: 'go', text: 'Second ring', x: s0.x + 120, z: s0.z, checkpoint: true },
    ],
    par,
  });
  assert.ok(story.start('A1'));
  step(5);
  if (missFirst) { step(Math.ceil(2 / DT)); assert.equal(misses, 1); step(Math.ceil(1.2 / DT)); }
  if (stunt) game.events.emit('stunt', { ok: true, points: stunt });
  put(s0.x + 60, s0.z); step(3);
  put(s0.x + 120, s0.z); step(3);
  assert.equal(story.active, null, 'finished');
  assert.equal(misses, missFirst ? 1 : 0);
  return story.lastResult.medal;
}

test('host: a clean row gives gold for a clean run in time, silver after a miss, silver for a slow clean run', () => {
  assert.equal(playA1(clean(60), false), 'gold');
  assert.equal(playA1(clean(60), true), 'silver', 'in time, but a miss: not clean');
  assert.equal(playA1(clean(0.01), false), 'silver', 'clean, but over the time');
  assert.equal(playA1(clean(0.01), true), 'bronze');
  // Stunt points do not buy a clean run back, and a clean run is no stunt score.
  assert.equal(playA1(clean(60), true, 5000), 'silver');
  assert.equal(playA1({ time: 60, style: 300 }, false), 'silver', 'a stunt row: no jump, no gold');
  assert.equal(playA1({ time: 60, style: 300 }, true, 300), 'gold', 'a stunt row: a miss does not matter');
  // A row without a second target is as before (the pinned rule): silver at best.
  assert.equal(playA1({ time: 60 }, false), 'silver');
  assert.ok(EV_MISS > 0);
});
