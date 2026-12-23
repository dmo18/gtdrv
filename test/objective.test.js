import test from 'node:test';
import assert from 'node:assert/strict';
import { objectiveAngle, createObjective } from '../src/systems/objective.js';

test('arrow points ahead, right, left and behind', () => {
  assert.ok(Math.abs(objectiveAngle(0, 0, 0, 10, 0)) < 1e-9, 'ahead (heading 0 faces +x)');
  assert.ok(Math.abs(objectiveAngle(0, 0, 0, 0, 10) - 90) < 1e-9, 'toward +z is to the right');
  assert.ok(Math.abs(objectiveAngle(0, 0, 0, 0, -10) + 90) < 1e-9, 'left');
  assert.ok(Math.abs(Math.abs(objectiveAngle(0, 0, 0, -10, 0)) - 180) < 1e-9, 'behind');
  assert.ok(Math.abs(objectiveAngle(0, 0, Math.PI / 2, 0, 10)) < 1e-9, 'camera turned toward the target');
});

test('objective follows the active race checkpoint, then the waypoint, in node', () => {
  const game = {
    player: { x: 0, z: 0 }, camHeading: 0, paused: false, waypoint: null,
    activities: { active: { course: { name: 'Dock Dash', checkpoints: [{ x: 5, z: 5 }, { x: 40, z: 0 }] }, index: 1 } },
  };
  const o = createObjective(game, null);
  o.render();
  assert.equal(o.visible, true);
  assert.ok(Math.abs(o.distance - 40) < 1e-9);
  game.activities = { active: null };
  o.render();
  assert.equal(o.visible, false);
  game.waypoint = { x: 0, z: 30 };
  o.render();
  assert.equal(o.visible, true);
  assert.ok(Math.abs(o.angle - 90) < 1e-9);
});

test('a direct goal (a gate straight ahead on the street) gets the arrow and its distance, never a route', async () => {
  const { regionCity } = await import('./regionfixture.js');
  const c = regionCity('miami-beach');
  const e = c.edges.find((x) => x.length > 150 && !x.bridge && !x.oneway);
  const a = c.nodes[e.a];
  const h = Math.atan2(e.uz, e.ux);
  const goal = { x: a.x + e.ux * 120, z: a.z + e.uz * 120, label: 'Gate', heading: NaN, direct: true };
  const game = {
    city: c, paused: false, camHeading: h,
    player: { x: a.x + e.ux * 10, z: a.z + e.uz * 10, mode: 'car', vehicle: { heading: h, speed: 10 } },
    missions: { objective: goal },
  };
  const o = createObjective(game);
  o.refresh();
  for (let i = 0; i < 30; i++) o.fixedUpdate(1 / 60);
  o.render(0, 1 / 60);
  assert.equal(o.visible, true);
  assert.equal(o.routing, false, 'no route, so no "You have arrived" before the gate');
  assert.ok(Math.abs(o.distance - 110) < 1, String(o.distance));
  assert.ok(Math.abs(o.angle - objectiveAngle(game.player.x, game.player.z, h, goal.x, goal.z)) < 1e-6);
  // a destination set on the map wins over a direct gate (it gets its own route)
  game.waypoint = { x: a.x, z: a.z };
  o.render(0, 1 / 60);
  assert.equal(o.goalLabel(), 'Waypoint');
  game.waypoint = null;
  // the same goal not direct: routed as before
  goal.direct = false;
  o.refresh();
  o.render(0, 1 / 60);
  assert.equal(o.routing, true);
});

// D on 0.58.46: "when you set it in a map it doesn't actually update the target all the time".
test('the latest choice leads: a map pin beats a goal already there, a new mission step beats the pin', () => {
  let cleared = 0;
  const mission = { x: 500, z: 0, label: 'Ride to the Pier' };
  const game = {
    player: { x: 0, z: 0 }, camHeading: 0, paused: false, waypoint: null,
    missions: { objective: mission },
    map: { clearWaypoint() { cleared++; game.waypoint = null; } },
  };
  const o = createObjective(game, null);
  o.render();
  assert.equal(o.goalLabel(), 'Ride to the Pier');
  // the player taps a destination on the map: it leads, though the mission goal stays
  game.waypoint = { x: 0, z: 300 };
  o.refresh();
  assert.equal(o.goalLabel(), 'Waypoint');
  assert.deepEqual([o.goalPos().x, o.goalPos().z], [0, 300]);
  // the mission goal blinks out (a tracked gate near its line) and back: still the pin
  game.missions.objective = null;
  o.render();
  game.missions.objective = mission;
  o.render();
  assert.equal(o.goalLabel(), 'Waypoint');
  // a goal that drives along (a car to follow) is the same goal: still the pin
  for (let i = 0; i < 100; i++) { mission.x += 4; o.render(); }
  assert.equal(o.goalLabel(), 'Waypoint');
  assert.equal(cleared, 0);
  // the next mission step starts: it leads, and the pin comes off both maps
  mission.label = 'Lose the cops';
  o.render();
  assert.equal(o.goalLabel(), 'Lose the cops');
  assert.equal(cleared, 1);
  assert.equal(game.waypoint, null);
  // a new tap leads again
  game.waypoint = { x: -200, z: 0 };
  o.refresh();
  assert.equal(o.goalLabel(), 'Waypoint');
});

test('a step that jumps far away is a new step too (same label)', () => {
  const mission = { x: 500, z: 0, label: 'Deliver' };
  const game = { player: { x: 0, z: 0 }, camHeading: 0, paused: false, waypoint: null, missions: { objective: mission } };
  const o = createObjective(game, null);
  o.render();
  game.waypoint = { x: 0, z: 300 };
  o.render();
  assert.equal(o.goalLabel(), 'Waypoint');
  mission.x = -900;
  o.render();
  assert.equal(o.goalLabel(), 'Deliver');
  assert.equal(game.waypoint, null, 'no map: the pin itself is dropped');
});

test('the road arrows follow the turn pill: guiding for a chosen goal, not for a merely tracked adventure', async () => {
  const { regionCity } = await import('./regionfixture.js');
  const c = regionCity('miami-beach');
  const e = c.edges.find((x) => x.length > 150 && !x.bridge && !x.oneway);
  const a = c.nodes[e.a];
  const h = Math.atan2(e.uz, e.ux);
  const game = {
    city: c, paused: false, camHeading: h, waypoint: null,
    player: { x: a.x + e.ux * 10, z: a.z + e.uz * 10, mode: 'car', vehicle: { heading: h, speed: 10 } },
    adventures: { objective: { x: a.x + 400, z: a.z + 400, label: 'Adventure' } },
  };
  const o = createObjective(game);
  o.refresh();
  for (let i = 0; i < 30; i++) o.fixedUpdate(1 / 60);
  assert.equal(o.routing, true);
  assert.equal(o.guiding, false, 'a tracked adventure: the minimap line only');
  game.waypoint = { x: a.x + 400, z: a.z + 400 };
  o.refresh();
  for (let i = 0; i < 30; i++) o.fixedUpdate(1 / 60);
  assert.equal(o.guiding, true);
});

test('a map pin reached by boat, plane or helicopter arrives once and clears; a mission goal is the mission\'s to end', () => {
  for (const mode of ['boat', 'plane', 'heli']) {
    const toasts = [];
    const game = { player: { x: 0, z: 0, mode, vehicle: { heading: 0, speed: 5 } }, camHeading: 0, paused: false, waypoint: { x: 400, z: 0 }, hud: { toast: (t) => toasts.push(t) } };
    const o = createObjective(game);
    for (let i = 0; i < 30; i++) o.fixedUpdate(1 / 60);
    assert.ok(game.waypoint, mode + ': still on the way');
    game.player.x = 380;
    for (let i = 0; i < 30; i++) o.fixedUpdate(1 / 60);
    assert.equal(game.waypoint, null, mode);
    assert.deepEqual(toasts, ['You have arrived'], mode);
    game.missions = { objective: { x: 380, z: 0, label: 'Deliver' } };
    for (let i = 0; i < 30; i++) o.fixedUpdate(1 / 60);
    assert.equal(toasts.length, 1, mode);
  }
});

test('in the first minutes the arrow points at the next mission, not at an adventure that tracked itself', async () => {
  const { regionCity } = await import('./regionfixture.js');
  const c = regionCity('miami-beach');
  const e = c.edges.find((x) => x.length > 150 && !x.bridge && !x.oneway);
  const a = c.nodes[e.a];
  const done = {};
  const game = {
    city: c, paused: false, camHeading: 0, waypoint: null,
    player: { x: a.x, z: a.z, mode: 'car', vehicle: { heading: 0, speed: 10 } },
    adventures: { objective: { x: a.x + 400, z: a.z + 400, label: 'Pointe to Park' } },
    story: { nextPin: { x: a.x + 50, z: a.z }, medal: (id) => done[id] || null },
  };
  const o = createObjective(game);
  o.refresh();
  assert.equal(o.goalLabel(), 'Next mission');
  done.A1 = 'gold';
  done.A2 = 'bronze';
  o.refresh();
  assert.equal(o.goalLabel(), 'Pointe to Park', 'later the tracked adventure leads again');
});
