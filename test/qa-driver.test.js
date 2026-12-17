// The pure half of the autonomous gameplay QA driver (scripts/qa-driver):
// seeded plans replay exactly, invariants catch what they claim, and
// findings deduplicate by key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makePlan, VOCAB, SUITES } from '../scripts/qa-driver/plan.js';
import { checkState, checkStep, checkLeak, checkStuck, deduplicate, ownerOfError } from '../scripts/qa-driver/checks.js';

const base = () => ({
  t: 10, px: 0, pz: 0, mode: 'car', paused: false, errCount: 0, errLast: [], balance: 100, scoreTotal: 50, spent: 0,
  owned: ['car:sedan'], fuel: 80, secrets: ['s1'], garageKeys: ['suv/1'],
  veh: { uid: 1, spec: 'sedan', kind: 'car', color: 5, x: 0, z: 0, y: 0, speed: 3, removed: false, mesh: true, meshDx: 0.1, ground: 0 },
});

test('a seed names one exact plan, and suites differ', () => {
  assert.deepEqual(makePlan(7, 20, 'chaos'), makePlan(7, 20, 'chaos'));
  assert.notDeepEqual(makePlan(7, 20, 'chaos'), makePlan(8, 20, 'chaos'));
  for (const s of SUITES) {
    const p = makePlan(3, 30, s);
    assert.equal(p[0].id, 'drive');
    for (const a of p) assert.ok(VOCAB.some((v) => v.id === a.id && v.w[s] > 0), a.id + ' allowed in ' + s);
  }
  assert.throws(() => makePlan(1, 5, 'nope'));
});

test('a clean snapshot has no findings', () => {
  assert.deepEqual(checkState(base()), []);
  assert.deepEqual(checkStep(base(), { ...base(), t: 11 }, { action: 'drive', steps: 60 }), []);
});

test('state invariants: NaN, removed craft, mismatch, under ground, negative balance, duplicates', () => {
  const s = base();
  s.px = NaN;
  s.veh.removed = true;
  s.veh.meshDx = 9;
  s.veh.y = -4;
  s.balance = -5;
  s.secrets = ['a', 'a'];
  const kinds = checkState(s).map((f) => f.kind).sort();
  assert.deepEqual(kinds, ['duplicate-reward', 'fell-through', 'missing-geometry', 'nan-state', 'negative-balance', 'render-collision-mismatch']);
});

test('step invariants: frozen time, lost ownership, substitution, repaint allowed only when asked', () => {
  const a = base();
  const b = { ...base(), owned: [], veh: { ...a.veh, spec: 'van', color: 9 } };
  const kinds = checkStep(a, b, { action: 'drive', steps: 120 }).map((f) => f.kind).sort();
  assert.deepEqual(kinds, ['frozen-sim', 'lost-ownership', 'model-substitution', 'paint-changed']);
  const c = { ...base(), t: 12, veh: { ...a.veh, color: 9 } };
  assert.deepEqual(checkStep(a, c, { action: 'paint', steps: 60, repaint: true }), []);
  // Paused time is not frozen.
  assert.deepEqual(checkStep({ ...a, paused: true }, { ...a, paused: true }, { action: 'menu', steps: 60 }), []);
});

test('reload invariants compare progress across the restart', () => {
  const a = base();
  const b = { ...base(), t: 0, scoreTotal: 40, fuel: 60, veh: { ...a.veh, uid: 2, color: 7 } };
  const keys = checkStep(a, b, { action: 'saveReload', reloaded: true }).map((f) => f.key).sort();
  assert.deepEqual(keys, ['lost-progress:score', 'save-restore:fuel', 'save-restore:paint', 'save-restore:score']);
});

test('errors are routed to the system that threw', () => {
  assert.equal(ownerOfError('garages.fixedUpdate: x'), 2);
  assert.equal(ownerOfError('wallet.render'), 4);
  assert.equal(ownerOfError('menu'), 5);
  assert.equal(ownerOfError('anything'), 1);
  const f = checkStep(base(), { ...base(), t: 11, errCount: 1, errLast: ['jobs.fixedUpdate: boom 12'] }, { action: 'startJob', steps: 60 });
  assert.equal(f.length, 1);
  assert.equal(f[0].owner, 2);
});

test('leaks need a steady rise, stuck needs the throttle held', () => {
  assert.equal(checkLeak('dom', [100, 101, 100, 102]), null);
  assert.equal(checkLeak('dom', [100, 110, 120, 130]).kind, 'resource-leak');
  assert.equal(checkLeak('dom', [100, 103, 106, 109], { slack: 5 }), null);
  assert.equal(checkStuck([{ x: 0, z: 0, throttle: 1 }, { x: 1, z: 0, throttle: 1 }]).kind, 'stuck');
  assert.equal(checkStuck([{ x: 0, z: 0, throttle: 0 }, { x: 1, z: 0, throttle: 1 }]), null);
  assert.equal(checkStuck([{ x: 0, z: 0, throttle: 1 }, { x: 30, z: 0, throttle: 1 }]), null);
});

test('deduplicate keeps one record per key with the shortest reproduction', () => {
  const d = deduplicate([
    { key: 'k', kind: 'stuck', owner: 1, seed: 1, actions: ['a', 'b', 'c'], detail: 'long' },
    { key: 'k', kind: 'stuck', owner: 1, seed: 2, actions: ['a'], detail: 'short' },
    { key: 'j', kind: 'stale-ui', owner: 5, seed: 1, actions: ['a'] },
  ]);
  assert.equal(d.length, 2);
  assert.equal(d[0].hits, 2);
  assert.deepEqual(d[0].seeds, [1, 2]);
  assert.equal(d[0].detail, 'short');
});

test('P0 detectors: a building entered, sparks with nothing near, fire without a wreck', () => {
  const a = { ...base(), fx: { inside: 0, openScrapeSteps: 0, openImpacts: 0, fireSteps: 0 } };
  const b = { ...base(), t: 12, fx: { inside: 1, openScrapeSteps: 8, openImpacts: 1, fireSteps: 2, last: { spec: 'convertible', what: 'scrape sparks with nothing near' } },
    insideLast: { spec: 'sedan', speed: 20, box: [1, 2, 3, 4], h: 9, kind: 'building', osm: '', collision: 'missing here', x: 2, z: 3 } };
  const kinds = checkStep(a, b, { action: 'drive', steps: 60 }).map((x) => x.kind).sort();
  assert.deepEqual(kinds, ['building-entered', 'phantom-sparks', 'unexpected-fire']);
  // A few spark samples against a real wall are normal; counters reset with a reload.
  assert.deepEqual(checkStep(a, { ...a, t: 12, fx: { inside: 0, openScrapeSteps: 3, openImpacts: 0, fireSteps: 0 } }, { action: 'drive', steps: 60 }), []);
});

test('touch lab: layout rules (hidden, small, covered, overlap, edge, exit near pedals, moved)', async () => {
  const { judgeLayout, judgePlacement } = await import('../scripts/qa-driver/touchlab.mjs');
  const box = (x, y, w, h, extra = {}) => ({ x: x + w / 2, y: y + h / 2, w, h, l: x, t: y, r: x + w, b: y + h, hit: true, ...extra });
  const good = { gas: box(760, 250, 70, 100), brake: box(680, 270, 64, 80), handbrake: box(680, 180, 64, 60), exit: box(780, 120, 56, 56), steer: box(20, 200, 140, 140), camera: box(600, 20, 48, 48) };
  assert.deepEqual(judgeLayout(good, '844x390'), []);
  const kinds = (f) => f.map((x) => x.key.split(':')[1]).sort();
  const noHb = { ...good }; delete noHb.handbrake;
  assert.deepEqual(kinds(judgeLayout(noHb, '844x390')), ['car-hidden-handbrake']);
  assert.deepEqual(kinds(judgeLayout({ ...good, handbrake: box(680, 180, 40, 30) }, '844x390')), ['car-small-handbrake']);
  assert.deepEqual(kinds(judgeLayout({ ...good, gas: box(760, 250, 70, 100, { hit: false, cover: 'toast' }) }, '844x390')), ['car-covered-gas']);
  assert.deepEqual(kinds(judgeLayout({ ...good, exit: box(770, 200, 56, 56) }, '844x390')), ['car-exit-near-gas', 'car-overlap-gas-exit']);
  assert.deepEqual(kinds(judgeLayout({ ...good, gas: box(800, 250, 70, 100) }, '844x390')), ['car-edge-gas']);
  // Tier 2 may be one tap away: missing is not a find, small is.
  const noCam = { ...good }; delete noCam.camera;
  assert.deepEqual(judgeLayout(noCam, '844x390'), []);
  assert.deepEqual(kinds(judgeLayout({ ...good, camera: box(600, 20, 30, 30) }, '844x390')), ['car-small-camera']);
  assert.deepEqual(judgePlacement({ car: good, pickup: good }, '844x390'), []);
  const moved = judgePlacement({ car: good, pickup: { ...good, gas: box(700, 250, 70, 100) } }, '844x390');
  assert.equal(moved.length, 1);
  assert.match(moved[0].detail, /gas moves 60 px between car and pickup/);
});
