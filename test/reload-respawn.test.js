// H4: RELOAD refills a depleted magazine in fixed sim steps, RESPAWN puts the
// player (and the car) back on a legal spot.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RULES, WEAPONS, createArms, startReload, stepArms, tryUse, USE_NO } from '../src/core/weapons.js';
import { createEvents } from '../src/core/events.js';
import { createCollisionWorld } from '../src/world/collision.js';
import { createInput } from '../src/core/input.js';
import { createWalker } from '../src/entities/onfoot.js';
import { createCombat } from '../src/systems/combat.js';

const DT = 1 / 60;

test('H4 reload: default rules, every magazine weapon refills after its reload time in steps', () => {
  assert.equal(RULES.unlimitedAmmo, true, 'default rules unchanged');
  let n = 0;
  for (const id of Object.keys(WEAPONS)) {
    const w = WEAPONS[id];
    if (!(w.mag > 1)) continue;
    n++;
    const arms = createArms();
    arms.weapon = id;
    arms.mag[id] = w.mag;
    assert.equal(startReload(arms, id), false, `${id}: blocked when full`);
    assert.notEqual(tryUse(arms, id), USE_NO);
    arms.cool = 0;
    assert.notEqual(tryUse(arms, id), USE_NO);
    arms.cool = 0;
    assert.equal(arms.mag[id], w.mag - 2, `${id}: count drops`);
    assert.equal(startReload(arms, id), true, `${id}: reload starts`);
    assert.equal(startReload(arms, id), false, `${id}: not twice`);
    let steps = 0, done = null;
    while (done === null && steps < 60 * 10) {
      done = stepArms(arms, DT);
      steps++;
    }
    assert.equal(done, id);
    assert.equal(arms.mag[id], w.mag);
    assert.ok(Math.abs(steps - w.reload * 60) <= 2, `${id}: ${steps} steps for ${w.reload} s`);
  }
  assert.ok(n >= 3, 'pistol, smg and shotgun at least');
  assert.equal(startReload(createArms(), 'nothing'), false, 'no such weapon');
});

function game() {
  const collision = createCollisionWorld();
  const nodes = [{ id: 0, x: 0, z: 0 }, { id: 1, x: 100, z: 0 }];
  const city = { nodes, spawn: { x: 0, z: 0, heading: 0 }, isGround: () => true };
  const walker = createWalker(10, 10, 0);
  const g = {
    events: createEvents(), collision, city, world: { collision, city }, seaY: -0.6,
    vehicles: [], actors: [], time: 0,
    player: { mode: 'foot', vehicle: null, walker, x: 10, z: 10, y: 0, health: 100, wanted: 0 },
    input: createInput(),
  };
  createCombat(g, { seed: 3 });
  return g;
}

test('H4 reload button path: input reload starts it, ammo refills, blocked when full', () => {
  const g = game();
  const w = g.player.walker;
  const id = w.arms.weapon;
  const wpn = WEAPONS[id];
  assert.ok(wpn.mag > 1, `starts with a magazine weapon (${id})`);
  w.arms.mag[id] = 3;
  let started = 0;
  g.events.on('reload', () => started++);
  g.input.press('reload');
  g.combat.fixedUpdate(DT);
  assert.equal(started, 1, 'reload event');
  assert.equal(w.arms.reloading, id);
  assert.ok(w.arms.reloadT > 0 && w.arms.reloadT <= wpn.reload);
  for (let i = 0; i < Math.ceil(wpn.reload * 60) + 3; i++) g.combat.fixedUpdate(DT);
  assert.equal(w.arms.mag[id], wpn.mag, 'ammo refilled');
  assert.equal(w.arms.reloading, null);
  g.input.press('reload');
  g.combat.fixedUpdate(DT);
  assert.equal(started, 1, 'blocked when full');
});

test('RELOAD always answers: a line for full, empty-handed and already reloading', async () => {
  const { reloadRefusal } = await import('../src/core/weapons.js');
  const arms = createArms();
  arms.mag.pistol = WEAPONS.pistol.mag;
  assert.equal(reloadRefusal(arms, 'pistol'), 'Magazine full');
  assert.equal(reloadRefusal(arms, 'wrench'), 'Nothing to reload');
  arms.mag.pistol = 1;
  assert.equal(reloadRefusal(arms, 'pistol'), '');
  assert.equal(startReload(arms, 'pistol'), true);
  assert.equal(reloadRefusal(arms, 'pistol'), 'Reloading');
  // The game says so on the HUD, both when it starts and when it cannot.
  const g = game();
  const toasts = [];
  g.hud = { toast: (t) => toasts.push(t) };
  const w = g.player.walker;
  w.arms.weapon = 'pistol';
  w.arms.mag.pistol = WEAPONS.pistol.mag;
  g.input.press('reload'); g.input.release('reload');
  g.combat.fixedUpdate(DT); g.input.endStep();
  assert.equal(w.arms.reloading, null);
  assert.ok(toasts.some((t) => t.endsWith('Magazine full')), toasts.join('|'));
  w.arms.mag.pistol = 2;
  g.input.press('reload'); g.input.release('reload');
  g.combat.fixedUpdate(DT); g.input.endStep();
  assert.equal(w.arms.reloading, 'pistol');
  assert.ok(toasts.some((t) => t.endsWith('Reloading')), toasts.join('|'));
  for (const t of toasts) assert.ok(!/[–—]/.test(t), t);
});
