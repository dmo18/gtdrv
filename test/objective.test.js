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
