// Story rules and save (docs/DESIGN_PLAY.md section 4, package 1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createStory, sanitizeStory, isDefaultStory, isOpen, nextMission, openContacts,
  computeTurf, turfPercent, turfMarkCrossed, mercyFor, chainDoneCount, TURF_CAP,
} from '../src/core/story.js';
import {
  MISSIONS, MISSION_IDS, MISSION_BY_ID, TURF_DISTRICTS, CHAIN_IDS, REWARD_IDS, STAGE_KINDS, NEXT_ORDER, CONTACT_IDS,
} from '../src/world/sbstory.js';
import { loadProgress, saveProgress, sanitizeProgress, defaultProgress, SAVE_KEY, SAVE_VERSION } from '../src/core/save.js';
import { createRng } from '../src/core/rng.js';

const memory = (entries = {}) => {
  const m = new Map(Object.entries(entries));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};
const openIds = (s) => MISSION_IDS.filter((id) => isOpen(s.state, id));
const play = (s, id, medal = 'bronze') => {
  assert.ok(s.start(id), `${id} should start`);
  return s.finish(medal);
};

test('the table: 24 missions, six chains, one id each, valid references', () => {
  assert.equal(MISSIONS.length, 24);
  assert.equal(new Set(MISSION_IDS).size, 24);
  assert.deepEqual(CHAIN_IDS, ['A', 'B', 'C', 'D', 'E', 'F']);
  assert.deepEqual(CHAIN_IDS.map((c) => MISSIONS.filter((m) => m.chain === c).length), [5, 4, 4, 4, 3, 4]);
  assert.deepEqual([...NEXT_ORDER].sort(), [...MISSION_IDS].sort());
  for (const m of MISSIONS) {
    assert.ok(m.id.startsWith(m.chain));
    for (const n of m.needs) {
      if (typeof n === 'string') assert.ok(MISSION_BY_ID[n], `${m.id} needs ${n}`);
      if (n.any) for (const id of n.any) assert.ok(MISSION_BY_ID[id]);
    }
    for (const s of m.stages) assert.ok(STAGE_KINDS.includes(s.kind));
    if (!m.stub) assert.ok(m.brief.length === 2 && m.stages.length > 0 && m.par && m.start);
  }
  for (const id of ['A1', 'A2', 'A3', 'B1', 'C1']) assert.equal(MISSION_BY_ID[id].stub, undefined);
  assert.ok(REWARD_IDS.length > 20);
  assert.equal(TURF_DISTRICTS.length, 6);
});

test('a new story opens A1 only and points at it', () => {
  const s = createStory();
  assert.deepEqual(openIds(s), ['A1']);
  assert.equal(s.next().id, 'A1');
  assert.deepEqual(s.contacts([]), ['oda']);
  assert.equal(s.percent(), 0);
  assert.ok(isDefaultStory(s.state));
});

test('unlock order follows the design (2.4)', () => {
  const s = createStory();
  assert.equal(s.start('A2'), null, 'a closed mission does not start');
  play(s, 'A1');
  assert.deepEqual(openIds(s), ['A1', 'A2']);
  play(s, 'A2');
  assert.deepEqual(openIds(s).sort(), ['A1', 'A2', 'A3', 'B1', 'C1']);
  assert.deepEqual(s.contacts([]).sort(), ['kip', 'oda', 'pip']);
  assert.equal(isOpen(s.state, 'D1'), false);
  play(s, 'A3');
  assert.ok(isOpen(s.state, 'D1'));
  assert.equal(isOpen(s.state, 'E1'), false);
  play(s, 'C1'); // the first mission of B or C opens Brine
  assert.ok(isOpen(s.state, 'E1'));
  assert.equal(isOpen(s.state, 'F1'), false);
  play(s, 'E1'); // D1 or E1 opens Toad
  assert.ok(isOpen(s.state, 'F1'));
  assert.equal(isOpen(s.state, 'B2'), false, 'B2 needs B1');
  assert.equal(isOpen(s.state, 'A4'), false);
});

test('A4 needs two chains at their second mission; A5 needs A4 and three chains finished', () => {
  const s = createStory();
  for (const id of ['A1', 'A2', 'A3', 'B1', 'C1', 'B2']) play(s, id);
  assert.equal(isOpen(s.state, 'A4'), false, 'only B has reached its second mission');
  play(s, 'C2');
  assert.ok(isOpen(s.state, 'A4'));
  play(s, 'A4');
  assert.equal(isOpen(s.state, 'A5'), false);
  for (const id of ['B3', 'B4', 'C3', 'C4']) play(s, id);
  assert.equal(isOpen(s.state, 'A5'), false, 'two chains finished');
  for (const id of ['E1', 'E2', 'E3']) play(s, id);
  assert.ok(isOpen(s.state, 'A5'), 'B, C and E finished');
  assert.equal(s.next().id, 'A5', 'the finale jumps the queue');
  play(s, 'A5');
  assert.equal(s.next().id, 'D1');
});

test('every random order of play reaches all 24 missions and respects the needs', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const rng = createRng(seed);
    const s = createStory();
    let n = 0;
    for (;;) {
      const open = MISSION_IDS.filter((id) => isOpen(s.state, id) && !s.medal(id));
      if (!open.length) break;
      const id = open[Math.floor(rng.next() * open.length)];
      if (id !== 'A1') assert.ok(s.medal('A1'), `${id} before A1`);
      if (id !== 'A1' && id !== 'A2') assert.ok(s.medal('A2'), `${id} before A2`);
      if (id === 'A4') assert.ok(CHAIN_IDS.filter((c) => c !== 'A' && chainDoneCount(s.state, c) >= 2).length >= 2);
      if (id === 'A5') assert.ok(CHAIN_IDS.filter((c) => c !== 'A' && chainDoneCount(s.state, c) === MISSIONS.filter((x) => x.chain === c).length).length >= 3);
      play(s, id);
      n++;
    }
    assert.equal(n, 24, `seed ${seed} got stuck at ${n}`);
    assert.equal(s.next(), null);
  }
});

test('following the gold pin always finishes the story', () => {
  const s = createStory();
  let n = 0;
  for (let nx = s.next(); nx; nx = s.next()) { play(s, nx.id); n++; }
  assert.equal(n, 24);
  assert.equal(s.percent() > 0, true);
});

test('the shortest road to the finale is 16 missions with A5', () => {
  const s = createStory();
  const path = ['A1', 'A2', 'A3', 'B1', 'C1', 'B2', 'C2', 'A4', 'B3', 'B4', 'E1', 'E2', 'E3', 'C3', 'C4'];
  // A5 wants three other chains finished: B (4), E (3) and C (4) here.
  for (const id of path) play(s, id);
  assert.ok(isOpen(s.state, 'A5'));
  assert.equal(Object.keys(s.state.done).length + 1, 16);
});

test('medals: best is kept, never lowered, first finish pays grants once', () => {
  const s = createStory();
  const r = play(s, 'A1', 'silver');
  assert.equal(r.first, true);
  assert.deepEqual(r.rewards, ['safehouse-1', 'weapon-rattler', 'outfit-bowling', 'car-firstkeys']);
  assert.equal(s.medal('A1'), 'silver');
  const again = play(s, 'A1', 'bronze');
  assert.equal(again.first, false);
  assert.equal(again.medal, 'silver');
  assert.deepEqual(again.rewards, []);
  const up = play(s, 'A1', 'gold');
  assert.equal(up.upgraded, true);
  assert.equal(s.medal('A1'), 'gold');
  assert.ok(s.start('A1'));
  assert.equal(s.finish('platinum'), null, 'unknown medal is refused');
  s.abort();
  assert.equal(s.active, null);
  assert.equal(s.finish('gold'), null, 'nothing runs');
  assert.ok(s.start('A2'), 'A1 done opens A2');
});

test('only one mission runs at a time', () => {
  const s = createStory();
  assert.ok(s.start('A1'));
  assert.equal(s.start('A1'), null);
  assert.equal(s.active, 'A1');
});

test('turf: first finish pays 60 over the chain, medals add 1 and 2, never over 100', () => {
  const s = createStory();
  const events = [];
  const t = createStory(s.state, (n, p) => events.push([n, p]));
  const r = play(t, 'A1', 'bronze');
  assert.equal(r.turf, 12);
  assert.equal(t.turf('oceandrive'), 12);
  play(t, 'A1', 'silver');
  assert.equal(t.turf('oceandrive'), 13);
  play(t, 'A1', 'gold');
  assert.equal(t.turf('oceandrive'), 14);
  assert.deepEqual(events.filter(([n]) => n === 'turf').map(([, p]) => p.value), [12, 13, 14]);
  // a whole chain: 60 plus 2 per mission
  for (const id of ['A2', 'A3']) play(t, id, 'gold');
  assert.equal(t.turf('oceandrive'), 3 * 14);
  // chain E: 60 / 3 = 20 each
  const e = createStory();
  for (const id of ['A1', 'A2', 'C1', 'E1', 'E2', 'E3']) play(e, id);
  assert.equal(e.turf('pier'), 60);
});

test('turf side sources cap per district and the whole stays at 100', () => {
  const s = createStory();
  assert.equal(s.addTurf('lincoln', 'flow', 10000), 2);
  assert.equal(s.addTurf('lincoln', 'flow', 4999), 0, 'a fraction is kept, not paid');
  assert.equal(s.addTurf('lincoln', 'flow', 1), 1);
  assert.equal(s.addTurf('lincoln', 'flow', 1e9), TURF_CAP.flow - 3);
  assert.equal(s.turf('lincoln'), 15);
  assert.equal(s.addTurf('lincoln', 'flow', 1e9), 0);
  for (let i = 0; i < 40; i++) s.addTurf('lincoln', 'gate', 1);
  assert.equal(s.turf('lincoln'), 25);
  for (let i = 0; i < 40; i++) s.addTurf('lincoln', 'enc', 1);
  for (let i = 0; i < 40; i++) s.addTurf('lincoln', 'prop', 1);
  assert.equal(s.turf('lincoln'), 40, '15 + 10 + 10 + 5');
  // bad input pays nothing
  assert.equal(s.addTurf('nowhere', 'gate', 1), 0);
  assert.equal(s.addTurf('lincoln', 'bogus', 1), 0);
  assert.equal(s.addTurf('lincoln', 'gate', -5), 0);
  assert.equal(s.addTurf('lincoln', 'gate', NaN), 0);
  assert.equal(s.addTurf('__proto__', 'gate', 1), 0);
  // everything maxed on the longest chain still ends at 100
  const m = createStory();
  for (const nx of ['A1', 'A2', 'A3', 'A4', 'A5']) { if (!isOpen(m.state, nx)) break; play(m, nx, 'gold'); }
  for (const src of ['flow', 'gate', 'enc', 'prop']) m.addTurf('oceandrive', src, 1e9);
  for (const d of TURF_DISTRICTS) assert.ok(m.turf(d) <= 100);
  assert.ok(computeTurf(m.state, 'oceandrive') <= 100);
});

test('a district reaches 100 only with street play on top of its chain', () => {
  const s = createStory();
  for (const id of ['A1', 'A2', 'A3']) play(s, id, 'gold');
  s.state.done.A4 = 'gold';
  s.state.done.A5 = 'gold';
  assert.equal(computeTurf(s.state, 'oceandrive'), 70);
  for (const src of ['flow', 'gate', 'enc', 'prop']) s.addTurf('oceandrive', src, 1e9);
  assert.equal(s.turf('oceandrive'), 100);
});

test('turf marks and the percent line', () => {
  assert.equal(turfMarkCrossed(24, 25), 25);
  assert.equal(turfMarkCrossed(25, 26), 0);
  assert.equal(turfMarkCrossed(10, 80), 75, 'the highest mark passed');
  assert.equal(turfMarkCrossed(99, 100), 100);
  const s = createStory();
  for (const id of ['A1', 'A2']) play(s, id);
  assert.equal(turfPercent(s.state), Math.round(24 / 6));
});

test('grants, trophies, seen contacts and side bests are allow-listed and once only', () => {
  const s = createStory();
  const seen = [];
  const t = createStory(s.state, (n, p) => seen.push([n, p.reward]));
  assert.equal(t.grant('weapon-rattler'), true);
  assert.equal(t.grant('weapon-rattler'), false);
  assert.equal(t.grant('free-money'), false);
  assert.equal(t.grant(42), false);
  assert.deepEqual(seen, [['granted', 'weapon-rattler']]);
  assert.equal(t.trophy(3), true);
  assert.equal(t.trophy(3), false);
  assert.equal(t.trophy(6), false);
  assert.equal(t.trophy(1.5), false);
  t.trophy(2);
  assert.deepEqual(s.state.trophies, [2, 3]);
  assert.equal(t.markSeen('oda'), true);
  assert.equal(t.markSeen('oda'), false);
  assert.equal(t.markSeen('marla'), false);
  assert.equal(t.sideBest('fare', 4), true);
  assert.equal(t.sideBest('fare', 3), false);
  assert.equal(t.sideBest('shift', Infinity), false);
  assert.equal(t.sideBest('other', 3), false);
  assert.deepEqual(s.state.side, { fare: 4, shift: 0 });
});

test('mercy: 10 percent easier at 2 and 4 misses, SKIP at 3, per checkpoint; skip caps the medal at bronze', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 9].map((n) => mercyFor(n).steps), [0, 0, 1, 1, 2, 2]);
  assert.deepEqual([0, 1, 2, 3, 4].map((n) => mercyFor(n).skip), [false, false, false, true, true]);
  assert.equal(mercyFor(4).ease, 0.2);
  const s = createStory();
  s.start('A1');
  s.miss(0);
  assert.deepEqual([s.mercy.misses, s.mercy.steps, s.mercy.skip], [1, 0, false]);
  s.miss(0);
  assert.deepEqual([s.mercy.misses, s.mercy.steps, s.mercy.skip], [2, 1, false]);
  assert.equal(s.skip(), false, 'SKIP not offered yet');
  s.miss(0);
  assert.equal(s.mercy.skip, true);
  s.miss(1); // another checkpoint starts again
  assert.deepEqual([s.mercy.misses, s.mercy.steps, s.mercy.skip], [1, 0, false]);
  s.miss(1); s.miss(1);
  s.miss(1);
  assert.equal(s.mercy.steps, 2);
  s.checkpoint();
  assert.equal(s.mercy.misses, 0);
  s.miss(2); s.miss(2); s.miss(2);
  assert.equal(s.skip(), true);
  assert.equal(s.finish('gold').medal, 'bronze');
  // mercy resets with a new start and the object is the same one (no allocation)
  const m = s.mercy;
  s.start('A1');
  assert.equal(s.mercy, m);
  assert.equal(m.misses, 0);
  assert.equal(m.skip, false);
});

test('the story state is deterministic: the same plays give the same state', () => {
  const run = () => {
    const rng = createRng(7);
    const s = createStory();
    for (let i = 0; i < 60; i++) {
      const open = MISSION_IDS.filter((id) => isOpen(s.state, id));
      const id = open[Math.floor(rng.next() * open.length)];
      play(s, id, ['bronze', 'silver', 'gold'][Math.floor(rng.next() * 3)]);
      s.addTurf(TURF_DISTRICTS[Math.floor(rng.next() * 6)], 'flow', Math.floor(rng.next() * 9000));
    }
    return JSON.stringify(s.state);
  };
  assert.equal(run(), run());
});

test('reading the rules does not allocate', () => {
  const s = createStory();
  for (const id of ['A1', 'A2', 'A3', 'B1', 'C1']) play(s, id, 'silver');
  const out = [];
  for (let i = 0; i < 2000; i++) { nextMission(s.state); openContacts(s.state, out); isOpen(s.state, 'A4'); turfPercent(s.state); }
  // The least growth of three rounds: an allocation per call grows the heap in every round, while a
  // one-off (the optimizing compiler or a late collection on a busy CI runner, seen at 3.9 MB once
  // in a round) shows in one only.
  let grown = Infinity;
  for (let round = 0; round < 3 && grown >= 2e6; round++) {
    const before = process.memoryUsage().heapUsed;
    for (let i = 0; i < 200000; i++) { nextMission(s.state); openContacts(s.state, out); isOpen(s.state, 'A5'); mercyFor(i & 7, s.mercy); }
    grown = Math.min(grown, process.memoryUsage().heapUsed - before);
  }
  assert.ok(grown < 2e6, `heap grew ${grown}`);
});

// ---- the save ----

test('sanitizeStory: not an object gives a new story', () => {
  for (const v of [undefined, null, 5, 'x', [], [1, 2], true]) assert.ok(isDefaultStory(sanitizeStory(v)));
});

test('sanitizeStory drops hostile values field by field', () => {
  const hostile = {
    done: { A1: 'platinum', A2: 'gold', ZZ: 'gold', __proto__: { A3: 'gold' }, constructor: 'gold', B1: 7, C1: null, A3: ['gold'], D1: 'silver' },
    turf: { oceandrive: 9999, pier: -5, bogus: 50 },
    extra: { oceandrive: { flow: 1e12, gate: -3, enc: 'x', prop: 2.7, junk: 1 }, bogus: { gate: 5 }, lincoln: 5, lummus: { gate: NaN, flow: Infinity } },
    granted: ['weapon-rattler', 'weapon-rattler', 'free-money', 5, null, {}, '__proto__'],
    trophies: [3, 3, 9, 0, 'x', 1.5, 2, -1],
    side: { fare: -4, shift: 1e99, other: 1 },
    seen: ['oda', 'oda', 'marla', 3],
    junk: 'x',
  };
  const s = sanitizeStory(hostile);
  assert.deepEqual(s.done, { A2: 'gold', D1: 'silver' });
  assert.deepEqual(Object.keys(s).sort(), ['done', 'extra', 'granted', 'seen', 'side', 'trophies', 'turf']);
  assert.deepEqual(s.granted, ['weapon-rattler']);
  assert.deepEqual(s.trophies, [2, 3]);
  assert.deepEqual(s.seen, ['oda']);
  assert.deepEqual(s.side, { fare: 0, shift: 1000000 });
  assert.equal(s.extra.oceandrive.flow, TURF_CAP.flow * 5000);
  assert.equal(s.extra.oceandrive.gate, 0);
  assert.equal(s.extra.oceandrive.enc, 0);
  assert.equal(s.extra.oceandrive.prop, 2);
  assert.equal(s.extra.lummus.gate, 0);
  assert.equal(s.extra.lummus.flow, 0);
  assert.equal(s.extra.lincoln.gate, 0);
  assert.equal(Object.hasOwn(s.extra, 'bogus'), false);
  assert.equal(s.turf.pier, 0, 'a saved turf number is never trusted');
  assert.equal(Object.hasOwn(s.turf, 'bogus'), false);
  assert.equal(s.turf.oceandrive, 14 + 15 + 2, 'A2 gold, flow and prop');
  for (const d of TURF_DISTRICTS) assert.ok(s.turf[d] >= 0 && s.turf[d] <= 100);
  assert.equal(Object.getPrototypeOf(s.done), Object.prototype);
  assert.equal(({}).A3, undefined);
  assert.deepEqual(sanitizeStory(JSON.parse(JSON.stringify(s))), s, 'idempotent');
});

test('sanitizeStory survives huge arrays and deep junk', () => {
  const big = { granted: new Array(1e6).fill('weapon-rattler'), seen: new Array(1e6).fill('oda'), trophies: new Array(1e6).fill(2), done: { A1: { toString() { throw new Error('x'); } } } };
  const s = sanitizeStory(big);
  assert.deepEqual(s.granted, ['weapon-rattler']);
  assert.deepEqual(s.trophies, [2]);
  assert.deepEqual(s.done, {});
  const getter = { get done() { throw new Error('boom'); } };
  assert.ok(isDefaultStory(sanitizeStory(getter)));
});

test('progress: a new save has an empty story and the field round trips', () => {
  const p = defaultProgress();
  assert.ok(isDefaultStory(p.story));
  const st = memory();
  const s = createStory(p.story);
  play(s, 'A1', 'gold');
  s.addTurf('collins', 'gate', 3);
  s.trophy(2);
  assert.equal(saveProgress(st, p), true);
  const back = loadProgress(st);
  assert.equal(back.version, SAVE_VERSION, 'no version bump');
  assert.equal(SAVE_VERSION, 4);
  assert.deepEqual(back.story, p.story);
  assert.equal(back.story.done.A1, 'gold');
  assert.equal(back.story.turf.collins, 3);
  assert.deepEqual(sanitizeProgress(JSON.parse(JSON.stringify(back))), back);
});

test('an old save (0.19.0 shape, no story field) loads with all its fields and an empty story', () => {
  const old = defaultProgress();
  old.score.total = 123456;
  old.score.best.jump = 41;
  old.medals['stunt-1'] = 'gold';
  old.bestTimes['race-1'] = 61.5;
  old.stats.distance = 9999;
  old.settings.quality = 1.25;
  old.settings.steering = 'tilt';
  old.loop.totals = { ...old.loop.totals };
  old.secrets = { found: [], ghostwake: false };
  delete old.story;
  assert.equal(Object.hasOwn(old, 'story'), false);
  const st = memory({ [SAVE_KEY]: JSON.stringify(old) });
  const p = loadProgress(st);
  assert.deepEqual(Object.keys(p).sort(), Object.keys(defaultProgress()).sort());
  assert.equal(p.version, SAVE_VERSION);
  assert.equal(p.score.total, 123456);
  assert.equal(p.score.best.jump, 41);
  assert.equal(p.medals['stunt-1'], 'gold');
  assert.equal(p.bestTimes['race-1'], 61.5);
  assert.equal(p.stats.distance, 9999);
  assert.equal(p.settings.quality, 1.25);
  assert.equal(p.settings.steering, 'tilt');
  assert.deepEqual(p.loop, defaultProgress().loop);
  assert.ok(isDefaultStory(p.story));
  assert.equal(createStory(p.story).next().id, 'A1');
  assert.equal(saveProgress(st, p), true);
  assert.deepEqual(loadProgress(st), p);
});

test('corrupt story data in a save is dropped and the rest of the save stays', () => {
  const bad = [
    7, 'x', [], null, { done: 'A1' }, { done: [], turf: [], extra: [], granted: {}, trophies: 'x', side: 4, seen: 5 },
    { done: { A1: { medal: 'gold' } }, extra: { oceandrive: [1, 2] } },
  ];
  for (const story of bad) {
    const base = defaultProgress();
    base.score.total = 777;
    const st = memory({ [SAVE_KEY]: JSON.stringify({ ...base, story }) });
    const p = loadProgress(st);
    assert.equal(p.score.total, 777);
    assert.ok(isDefaultStory(p.story), JSON.stringify(story));
  }
  const p = sanitizeProgress({ version: 4, story: { done: { A1: 'gold', Q9: 'gold' }, turf: { oceandrive: 100 } } });
  assert.deepEqual(p.story.done, { A1: 'gold' });
  assert.equal(p.story.turf.oceandrive, 12 + 2);
});

test('CONTACT_IDS and rewards are consistent', () => {
  assert.equal(CONTACT_IDS.length, 6);
  for (const m of MISSIONS) for (const r of m.reward) assert.ok(REWARD_IDS.includes(r));
});

test('First Keys: the tutorial car is earned by a full run only; a skipped run leaves it for a later one', () => {
  const s = createStory();
  s.start('A1');
  assert.ok(s.skip(true));
  const r = s.finish('gold', 60);
  assert.deepEqual(r.rewards, ['safehouse-1', 'weapon-rattler', 'outfit-bowling'], 'skipped: no car');
  assert.ok(!s.granted('car-firstkeys'));
  s.start('A1');
  const again = s.finish('bronze', 200);
  assert.equal(again.first, false);
  assert.deepEqual(again.rewards, ['car-firstkeys'], 'a replay played to its end pays it');
  s.start('A1');
  assert.deepEqual(s.finish('gold', 90).rewards, [], 'once');
});
