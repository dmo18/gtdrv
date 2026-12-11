// The story result while the car moves (QA report 0.48.2, PJ-0482-01):
// a compact medal while moving, the full card once still, the reward
// granted once, and a tap still closes it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../src/core/rng.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';
import { createStorySystem } from '../src/systems/story.js';
import { resultLook, RESULT_MOVE, RESULT_STILL, RESULT_S, RESULT_MINI_S } from '../src/core/storyhost.js';
import { regionCity } from './regionfixture.js';
import { planFronts } from '../src/world/sbfronts.js';
import { resolvePlace } from '../src/world/storyplaces.js';

const DT = 1 / 60;

test('resultLook: compact while moving, full when still, no flicker in between', () => {
  assert.equal(resultLook('', 9), 'mini');
  assert.equal(resultLook('', 0), 'full');
  assert.equal(resultLook('', -6), 'mini', 'reversing counts as moving');
  assert.equal(resultLook('', (RESULT_STILL + RESULT_MOVE) / 2), 'mini');
  assert.equal(resultLook('mini', (RESULT_STILL + RESULT_MOVE) / 2), 'mini');
  assert.equal(resultLook('full', (RESULT_STILL + RESULT_MOVE) / 2), 'full');
  assert.equal(resultLook('full', RESULT_MOVE + 0.1), 'mini');
  assert.equal(resultLook('mini', RESULT_STILL - 0.1), 'full');
  assert.equal(resultLook('mini', NaN), 'full');
});

function storyGame() {
  const sb = regionCity('south-beach');
  if (!sb.fronts) sb.fronts = planFronts(sb);
  const events = createEvents();
  const s0 = resolvePlace(sb, { street: 'Ocean Drive', cross: '8th Street' });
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
  story.register('A1', { start: { x: s0.x, z: s0.z, heading: s0.heading }, skipAlways: true, skipTo: 0, stages: [{ kind: 'go', text: 'Far away', x: s0.x + 900, z: s0.z }] });
  const step = (n) => { for (let i = 0; i < n; i++) { game.time += DT; story.fixedUpdate(DT); } };
  return { game, story, car, step, events };
}

test('story result: SKIP while driving gives the compact medal, a stop the full card, the reward once', () => {
  const { story, car, step, events } = storyGame();
  let done = 0;
  events.on('storyDone', () => done++);
  assert.ok(story.start('A1'));
  step(10);
  car.speed = 12; // about 27 mph, GAS held
  for (let k = 0; k < 4 && story.active; k++) story.skip();
  assert.equal(story.active, null);
  assert.ok(story.resultOn);
  assert.equal(story.resultLook, 'mini', 'moving: the compact medal, not the card over the road');
  assert.equal(story.lastResult.medal, 'bronze');
  const medal = story.medal('A1');
  // Still moving after the full card's 4 s: the medal stays up (8 s) and stays compact.
  step(Math.ceil((RESULT_S + 0.5) / DT));
  assert.ok(story.resultOn);
  assert.equal(story.resultLook, 'mini');
  // Rolling slower but not still: no flicker.
  car.speed = (RESULT_STILL + RESULT_MOVE) / 2;
  step(5);
  assert.equal(story.resultLook, 'mini');
  // Stopped: the full card, with a fresh 4 s to read it.
  car.speed = 0;
  step(1);
  assert.equal(story.resultLook, 'full');
  step(Math.ceil((RESULT_S - 0.5) / DT));
  assert.ok(story.resultOn, 'the full card got its own 4 s');
  // Off again: compact again.
  car.speed = 10;
  step(1);
  assert.equal(story.resultLook, 'mini');
  step(Math.ceil(1 / DT));
  assert.equal(story.resultOn, false);
  assert.equal(story.resultLook, '');
  assert.equal(story.medal('A1'), medal, 'the medal is not changed by the look');
  assert.ok(done <= 1, 'the mission finished once');
});

test('story result: stopped at the finish shows the full card at once; a tap closes either look', () => {
  const { story, car, step } = storyGame();
  assert.ok(story.start('A1'));
  step(10);
  car.speed = 0;
  for (let k = 0; k < 4 && story.active; k++) story.skip();
  assert.equal(story.resultLook, 'full');
  story.closeResult();
  assert.equal(story.resultOn, false);
  // A trophy card outside a mission, while driving: compact, closed by a tap, no longer than RESULT_MINI_S.
  car.speed = 15;
  assert.ok(story.showCard({ title: 'Trophy', medal: 'gold', lines: ['Gold', 'a', 'b'] }));
  assert.equal(story.resultLook, 'mini');
  step(Math.ceil((RESULT_MINI_S + 0.1) / DT));
  assert.equal(story.resultOn, false);
});

test('resultLook: on foot stays compact; a tapped medal stays open', () => {
  assert.equal(resultLook('mini', 0, true), 'mini', 'out of the car: no card over the walker');
  assert.equal(resultLook('', 0, true), 'mini');
  assert.equal(resultLook('open', 0, true), 'open');
  assert.equal(resultLook('open', 20, false), 'open');
});

test('story result: exit, walk and re-enter keep the medal compact; a tap opens it, a second closes it', () => {
  const { game, story, car, step } = storyGame();
  assert.ok(story.start('A1'));
  step(10);
  car.speed = 12;
  for (let k = 0; k < 4 && story.active; k++) story.skip();
  assert.equal(story.resultLook, 'mini');
  // Exit: the car stops, the player is on foot.
  car.speed = 0;
  game.player.vehicle = null; game.player.mode = 'foot';
  step(1);
  assert.equal(story.resultLook, 'mini', 'Exit does not expand the medal over the walker');
  game.player.walker.speed = 1.4;
  step(30);
  assert.equal(story.resultLook, 'mini', 'walking keeps it compact');
  // Re-enter, still parked: the car is still, so the full card.
  game.player.vehicle = car; game.player.mode = 'car';
  step(1);
  assert.equal(story.resultLook, 'full');
  car.speed = 12;
  step(1);
  assert.equal(story.resultLook, 'mini');
  story.tapResult();
  assert.equal(story.resultLook, 'open', 'a tap opens the full card');
  step(1);
  assert.equal(story.resultLook, 'open', 'and it stays open while moving');
  story.tapResult();
  assert.equal(story.resultOn, false);
});
