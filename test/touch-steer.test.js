// Touch steering maths for the wheel style (src/ui/wheel.js): a relative drag
// with one rule per mode (travel round the wheel's center, or sideways travel),
// never the absolute position. And the drive-by weapon list for SWAP while driving.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dragSteer, createDragSteer, driveWeapons, nextInList, DRAG_FULL_PX, ROT_CORE_PX, ROT_HUB_PX, WHEEL_SLACK, WHEEL_TURN, WHEEL_SLIDE,
} from '../src/ui/wheel.js';
import { WEAPONS, WEAPON_IDS, createArms } from '../src/core/weapons.js';
import { pickWeapon } from '../src/ui/combathud.js';

const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
const DEG = Math.PI / 180;

// Drive a tracker along a path of points; returns the raw value after each.
function run(mode, path, center = [100, 100], sens = 1) {
  const t = createDragSteer(mode);
  const out = [t.down(path[0][0], path[0][1], center[0], center[1])];
  for (let i = 1; i < path.length; i++) out.push(t.move(path[i][0], path[i][1], sens));
  return { t, out };
}
const line = (x0, y0, x1, y1, n) => Array.from({ length: n + 1 }, (_, i) => [x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n]);
// An arc about (100, 100): radius r, from screen angle a0 (0 is 3 o'clock, clockwise grows), `px` of path (negative: counterclockwise).
const arc = (r, a0, px, n = 40) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 * DEG + (px / r) * i / n; return [100 + r * Math.cos(a), 100 + r * Math.sin(a)]; });

test('touch-down never steers, wherever the thumb lands, in both modes', () => {
  for (const mode of [WHEEL_TURN, WHEEL_SLIDE]) for (const [x, y] of [[100, 100], [168, 100], [100, 30], [30, 170], [260, 40]]) {
    const t = createDragSteer(mode);
    assert.equal(t.down(x, y, 100, 100), 0);
    assert.equal(t.raw, 0);
  }
});

// Task PLANTED (deliberate): full input at 80 px of travel, was 55 (the owner found the wheel loose). Owner
// 2026-12-27 (deliberate): "The steering ratio needs to be at least 50% harder meaning when I turn it should turn
// a lot more", then, 19:55 UTC, "Make it 30% more, not 50": 61 px since then (1.31 times).
test('slide mode: 61 px of sideways travel is full input at sensitivity 1, scaled by sensitivity, the same at every spot', () => {
  assert.equal(DRAG_FULL_PX, 61);
  const F = DRAG_FULL_PX;
  for (const c of [[100, 2000], [100, 100], [110, 60], [60, 140]]) {
    let r = run(WHEEL_SLIDE, line(90, 105, 90 + F / 2, 105, 5), c);
    assert.ok(near(r.out.at(-1), 0.5), String(r.out.at(-1)));
    r = run(WHEEL_SLIDE, line(90, 105, 90 + F, 105, 16), c);
    assert.ok(near(r.out.at(-1), 1));
    r = run(WHEEL_SLIDE, line(90, 105, 90 + F / 2 / 1.5, 105, 5), c, 1.5);
    assert.ok(near(r.out.at(-1), 0.5, 1e-9));
    r = run(WHEEL_SLIDE, line(90, 105, 90 - F, 105, 16), c, 0.5);
    assert.ok(near(r.out.at(-1), -0.5));
    r = run(WHEEL_SLIDE, line(90, 105, 90, 105 + 80, 16), c); // up and down is nothing
    assert.equal(r.out.at(-1), 0);
  }
});

// Owner 2026-12-28: "the car either turns really really fast so you can't really control it or it turns slow
// ... like the steering motor is broken". One move, one result: the same travel round the center is the same
// steer at every radius and from every clock position, both ways (it was 0.05 to 0.98 for the same 30 px).
test('turn mode: the same travel round the wheel is the same steer anywhere (rim, near the hub, outside the drawn wheel), both ways', () => {
  for (const r of [ROT_CORE_PX, 40, 55, 70, 110, 200]) for (let a0 = 0; a0 < 360; a0 += 30) for (const px of [15, 30, -30, DRAG_FULL_PX]) {
    const { out } = run(WHEEL_TURN, arc(r, a0, px));
    const want = Math.max(-1, Math.min(1, px / DRAG_FULL_PX));
    assert.ok(near(out.at(-1), want, 0.01), `r ${r} from ${a0} deg, ${px} px: ${out.at(-1)}`);
    // and it grows evenly on the way: no wait, no jump, never the other way
    for (let i = 1; i < out.length; i++) assert.ok((out[i] - out[i - 1]) * Math.sign(px) >= -1e-12 && Math.abs(out[i] - out[i - 1]) <= Math.abs(px) / DRAG_FULL_PX / 40 + 0.002, `r ${r} from ${a0} deg step ${i}`);
  }
});

test('turn mode: travel toward or away from the center is nothing; down the right side is right, up it is left; on the hub sideways travel counts', () => {
  assert.ok(near(run(WHEEL_TURN, line(130, 100, 190, 100, 12)).out.at(-1), 0)); // straight out along 3 o'clock
  assert.ok(near(run(WHEEL_TURN, line(100, 30, 100, 80, 12)).out.at(-1), 0)); // straight in from 12 o'clock
  const down = run(WHEEL_TURN, line(160, 80, 160, 120, 12)).out.at(-1);
  const up = run(WHEEL_TURN, line(160, 120, 160, 80, 12)).out.at(-1);
  assert.ok(down > 0.55 && near(up, -down), `${down} ${up}`);
  // On the hub a move right is a right turn whichever side of the center it is on, and through the core it
  // becomes the travel round the center without a step.
  for (const [ox, oy] of [[0, 0], [0, ROT_HUB_PX - 1], [-5, 6], [8, -3]]) assert.ok(near(dragSteer(WHEEL_TURN, ox, oy, 10, 0), 10 / DRAG_FULL_PX));
  assert.ok(near(dragSteer(WHEEL_TURN, 0, -ROT_CORE_PX, 10, 0), 10 / DRAG_FULL_PX));
  assert.ok(near(dragSteer(WHEEL_TURN, 0, ROT_CORE_PX, 10, 0), -10 / DRAG_FULL_PX));
  let last = dragSteer(WHEEL_TURN, 0, ROT_HUB_PX, 10, 0);
  for (let r = ROT_HUB_PX; r <= ROT_CORE_PX + 4; r += 1) { const v = dragSteer(WHEEL_TURN, 0, r, 10, 0); assert.ok(v <= last && last - v < 0.03, `r ${r}: ${v}`); last = v; }
  // A straight swipe across the top is a right turn, across the bottom a left turn (it is a wheel).
  assert.ok(run(WHEEL_TURN, line(70, 50, 130, 50, 12)).out.at(-1) > 0.7);
  assert.ok(run(WHEEL_TURN, line(70, 150, 130, 150, 12)).out.at(-1) < -0.7);
});

test('no memory: the same stroke gives the same steer whatever came before, in both modes', () => {
  for (const mode of [WHEEL_TURN, WHEEL_SLIDE]) {
    const t = createDragSteer(mode);
    const probe = () => { t.down(60, 140, 100, 100); let v = 0; for (const [x, y] of arc(57, 135, 30).slice(1)) v = t.move(x, y); t.up(); return v; };
    const first = probe();
    for (const path of [arc(55, 0, 200), line(40, 160, 160, 160, 20), arc(30, 200, -90), line(100, 40, 100, 160, 20)]) { t.down(path[0][0], path[0][1], 100, 100); for (const [x, y] of path.slice(1)) t.move(x, y); t.up(); }
    assert.equal(probe(), first);
  }
});

// Task GRIP: pushing past full lock stores at most WHEEL_SLACK of extra
// travel, so the first move back answers at once and a return to the
// touch-down point is near the center again.
test('past full lock: at most 10 percent of travel is stored; reversing reduces the steer at once (both modes)', () => {
  for (const mode of [WHEEL_TURN, WHEEL_SLIDE]) {
    const t = createDragSteer(mode);
    const y = mode === WHEEL_TURN ? -200 : 300; // turn mode: far above the center, where a move right is travel round it
    t.down(100, y, 100, 100);
    const k = mode === WHEEL_TURN ? 1.02 : 1; // (a straight line 300 px from the center is within 2 percent of the circle)
    for (let x = 100; x <= 100 + 1.5 * DRAG_FULL_PX; x += 4) t.move(x, y);
    const x1 = 100 + 1.5 * DRAG_FULL_PX;
    t.move(x1, y);
    assert.equal(t.raw, 1);
    assert.ok(t.acc <= 1 + WHEEL_SLACK + 1e-12, `stored ${t.acc}`);
    t.move(x1 - DRAG_FULL_PX * WHEEL_SLACK * k - 1, y);
    assert.ok(t.raw < 1, 'a move back answers once past the slack');
    t.move(x1 - DRAG_FULL_PX / 2, y);
    assert.ok(Math.abs(t.raw - (1 + WHEEL_SLACK - 0.5)) < 0.02, `steer ${t.raw} after half the travel back`);
    assert.equal(t.up(), 0);
    assert.equal(t.move(300, y), 0); // lifted: moves do nothing
  }
});


test('drive-by weapons for SWAP while driving are the ones marked driveBy', () => {
  const list = driveWeapons(WEAPONS, WEAPON_IDS);
  assert.ok(list.length >= 2);
  for (const id of list) assert.equal(WEAPONS[id].driveBy, true);
  for (const id of WEAPON_IDS) if (WEAPONS[id].driveBy) assert.ok(list.includes(id));
  assert.equal(nextInList(list, list[0]), list[1]);
  assert.equal(nextInList(list, list.at(-1)), list[0]);
  assert.equal(nextInList(list, 'wrench'), list[0]);
  assert.equal(nextInList([], 'x'), null);
});

test('the weapon wheel in a car sets the drive-by gun and announces it; foot weapons are refused', () => {
  const sent = [];
  const walker = { arms: createArms('pistol') };
  const game = { player: { walker, vehicle: { kind: 'car' } }, events: { emit: (n, e) => sent.push([n, e.weapon, e.actor]) } };
  const list = driveWeapons(WEAPONS, WEAPON_IDS);
  const other = list.find((id) => id !== walker.arms.lastGun);
  assert.equal(pickWeapon(game, other), true);
  assert.equal(walker.arms.lastGun, other);
  assert.equal(walker.arms.weapon, 'pistol'); // the weapon on foot is kept
  assert.deepEqual(sent, [['weaponSwitch', other, walker]]);
  const notDrive = WEAPON_IDS.find((id) => !WEAPONS[id].driveBy);
  assert.equal(pickWeapon(game, notDrive), false);
  assert.equal(pickWeapon(game, other), false); // already that one
  game.player.vehicle = { kind: 'plane' };
  assert.equal(pickWeapon(game, list[0]), false);
  // on foot it goes through the combat system
  let picked = null;
  game.player.vehicle = null;
  game.combat = { pickWeapon: (id) => { picked = id; return true; } };
  assert.equal(pickWeapon(game, 'smg'), true);
  assert.equal(picked, 'smg');
});
