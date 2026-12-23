// The VIEW button held (the view ring, ui/touch.js) and the views the audit of 2026-12-22 reframed:
// on foot Chase and Close, the boat's Bow and the aircraft Cockpit by the craft's own size.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createChaseCamera, nosePoint } from '../src/render/chasecam.js';
import { BOAT_SPECS } from '../src/entities/boat.js';
import { AIRCRAFT_SPECS } from '../src/entities/aircraft.js';

const BOATS = Object.values(BOAT_SPECS), AIRCRAFT = Object.values(AIRCRAFT_SPECS).filter((s) => s.kind === 'plane' || s.kind === 'heli');

const DT = 1 / 60;
const make = (kind) => {
  const cam = new THREE.PerspectiveCamera(60, 915 / 412, 0.5, 1800);
  const chase = createChaseCamera(cam);
  chase.setShake(0);
  chase.setMode(kind);
  return { cam, chase };
};
const run = (chase, t, n = 180) => { for (let i = 0; i < n; i++) chase.update(t, DT, null, null); };
// Where a world height at the target shows on the screen: 0 top, 1 bottom.
const screenY = (cam, t, y) => {
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  const v = new THREE.Vector3(t.x, y, t.z).project(cam);
  return (1 - v.y) / 2;
};

test('pickView: any view of the kind by name, saved like a cycled one; an unknown name changes nothing', () => {
  const { chase } = make('car');
  assert.equal(chase.pickView('Overhead'), 'Overhead');
  assert.equal(chase.getView(), 'Overhead');
  assert.equal(chase.getCarView(), 'Overhead');
  assert.equal(chase.getPreferFirst(), false);
  assert.equal(chase.pickView('Cockpit'), 'Cockpit');
  assert.equal(chase.getPreferFirst(), true, 'first person is remembered for the other kinds');
  assert.equal(chase.isFirstPerson(), true);
  assert.equal(chase.pickView('Bow'), '', 'a car has no Bow');
  assert.equal(chase.getView(), 'Cockpit');
  // The next tap goes on from the picked view.
  assert.equal(chase.pickView('Far chase'), 'Far chase');
  assert.equal(chase.cycleView(), 'Cinematic');
  // Every view of every kind can be picked by the name viewNames lists.
  for (const kind of ['car', 'foot', 'boat', 'plane', 'heli', 'tank']) {
    const c = make(kind).chase;
    for (const name of c.viewNames()) assert.equal(c.pickView(name), name, `${kind} ${name}`);
  }
});

test('pickView during a replay hold: the pick stays when the replay lets go', () => {
  const { chase } = make('car');
  chase.pickView('Cockpit');
  assert.equal(chase.holdChase(true), true);
  assert.equal(chase.getView(), 'Chase');
  chase.pickView('Overhead');
  chase.holdChase(false);
  assert.equal(chase.getView(), 'Overhead');
});

test('on foot: Chase shows the whole body between the middle and the lower edge; Close shows the head, not just its top', () => {
  const t = { x: 0, z: 0, y: 0, heading: 0, pitch: 0, roll: 0, speed: 0, height: 1.5 }; // as game.js passes the walker
  const { cam, chase } = make('foot');
  chase.snap(t);
  run(chase, t);
  const head = screenY(cam, t, 1.8), feet = screenY(cam, t, 0);
  assert.ok(head > 0.4 && head < 0.58, `head at ${head.toFixed(2)} of the height`);
  assert.ok(feet > head + 0.22 && feet < 0.86, `feet at ${feet.toFixed(2)} (the objective line starts at 0.9)`);
  chase.pickView('Close');
  run(chase, t);
  const head2 = screenY(cam, t, 1.8), waist = screenY(cam, t, 1.0);
  assert.ok(head2 > 0.3 && head2 < 0.55, `Close: head at ${head2.toFixed(2)}`);
  assert.ok(waist < 0.9, `Close: the waist is on screen (${waist.toFixed(2)})`);
});

test('nosePoint: the forward view is past the stem of every boat and the nose of every plane, never inside the hull', () => {
  const o = { ahead: 0, up: 0 };
  for (const s of BOATS) {
    assert.ok(nosePoint('bow', s, o));
    assert.ok(o.ahead > s.length / 2 && o.ahead < s.length / 2 + 0.5, `${s.id} ahead ${o.ahead}`);
    assert.ok(o.up >= 0.9 && o.up <= 2.0 && o.up <= Math.max(0.9, s.height), `${s.id} up ${o.up}`);
  }
  for (const s of AIRCRAFT) {
    assert.ok(nosePoint(s.kind, s, o), s.id);
    if (s.kind === 'plane') assert.ok(o.ahead > s.length / 2, `${s.id} ahead ${o.ahead}`);
    else assert.ok(o.ahead >= 1.8 && o.ahead < s.length / 2, `${s.id} ahead ${o.ahead}`);
    assert.ok(o.up < s.height, `${s.id} up ${o.up}`);
  }
  assert.equal(nosePoint('bow', null, o), false);
  assert.equal(nosePoint('car', { length: 4 }, o), false);
});

test('Bow on the 9 m fisher sits ahead of its stem (it was 2.4 m ahead of the middle, inside the cabin)', () => {
  const fisher = BOATS.find((s) => s.id === 'fisher');
  const t = { x: 0, z: 0, y: 0, heading: 0, pitch: 0, roll: 0, speed: 6, height: 1.2, vehicle: { spec: fisher } };
  const { cam, chase } = make('boat');
  chase.pickView('Bow');
  chase.snap(t);
  run(chase, t);
  assert.ok(cam.position.x > fisher.length / 2, `camera ${cam.position.x.toFixed(2)} m ahead, stem at ${fisher.length / 2}`);
  assert.ok(cam.position.y > 1.2 && cam.position.y < 2.2, `at deck height (${cam.position.y.toFixed(2)})`);
  const dir = new THREE.Vector3();
  cam.getWorldDirection(dir);
  assert.ok(dir.x > 0.99 && Math.abs(dir.y) < 0.06, 'looks level, ahead');
  // Without a spec (tests, a craft with no size) the view keeps its fixed point.
  const b = make('boat');
  b.chase.pickView('Bow');
  const t2 = { ...t, vehicle: null };
  b.chase.snap(t2);
  run(b.chase, t2);
  assert.ok(Math.abs(b.cam.position.x - 2.4) < 0.05);
});

test('swapView (a tap on VIEW): back and forth between the last two views; with none before, Chase and the first-person view', () => {
  const { chase } = make('car');
  assert.equal(chase.swapName(), 'Cockpit');
  assert.equal(chase.swapView(), 'Cockpit', 'a new session: from Chase to the cockpit');
  assert.equal(chase.getCarView(), 'Cockpit');
  assert.equal(chase.swapView(), 'Chase');
  assert.equal(chase.swapView(), 'Cockpit');
  // A pick from the ring: the tap then goes between it and the view before it.
  chase.pickView('Overhead');
  assert.equal(chase.swapName(), 'Cockpit');
  assert.equal(chase.swapView(), 'Cockpit');
  assert.equal(chase.swapView(), 'Overhead');
  assert.equal(chase.swapView(), 'Cockpit');
  assert.equal(chase.getPreferFirst(), true);
  // Picking the view already on changes nothing: the tap still goes back.
  chase.pickView('Cockpit');
  assert.equal(chase.swapView(), 'Overhead');
  // Each kind keeps its own pair; a kind without first person (tank) goes to its last view and back.
  for (const [kind, other] of [['foot', 'Eye'], ['boat', 'Bow'], ['plane', 'Cockpit'], ['heli', 'Cockpit'], ['tank', 'Gunner']]) {
    const c = make(kind).chase;
    c.pickView('Chase');
    assert.equal(c.swapView(), other, kind);
    assert.equal(c.swapView(), 'Chase', kind);
  }
  // From another view with nothing before it (a saved Far chase): the tap goes to Chase.
  const b = make('car').chase;
  b.setView('Far chase');
  assert.equal(b.swapView(), 'Chase');
});
