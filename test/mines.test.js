// Sticky mines: the pure scaling math (src/core/mines.js) and the merged
// blast in the combat system (docs/ARMS.md section 1).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MINE_MAX, MINE_LINK, MINE_R1, MINE_SCALE1, FX_ALPHA_MAX, FX_ADD_MAX, FX_CHUNKS_MAX,
  mineRadius, mineScale, mineLevel, mineVisual, mineSafe, mineBlast, mineFx, clusterMines,
} from '../src/core/mines.js';
import { createCombat, initActor, addActor, STICKY_MAX, STICKY_GAP, BLAST_DMG } from '../src/systems/combat.js';
import { WEAPONS, RULES, createArms } from '../src/core/weapons.js';
import { createEvents } from '../src/core/events.js';
import { createCollisionWorld } from '../src/world/collision.js';
import { createWalker } from '../src/entities/onfoot.js';
import { createVehicle } from '../src/entities/vehicle.js';
import { priceOf, weaponKey, isFree } from '../src/core/wallet.js';

const DT = 1 / 60;
function makeGame() {
  const collision = createCollisionWorld();
  const city = { nodes: [{ id: 0, x: 0, z: 0 }], spawn: { x: 0, z: 0, heading: 0 }, isGround: () => true };
  const walker = createWalker(0, 0, 0);
  const game = {
    events: createEvents(), collision, city, world: { collision, city }, seaY: -0.6,
    vehicles: [], actors: [], time: 0,
    player: { mode: 'foot', vehicle: null, walker, x: 0, z: 0, y: 0, health: 100, wanted: 0 },
    input: null,
  };
  createCombat(game, { seed: 3 });
  walker.arms = createArms('sticky');
  return game;
}
const steps = (g, n) => {
  for (let i = 0; i < n; i++) g.combat.fixedUpdate(DT);
};
// Place a mine by hand (the throw itself is covered in arms.test.js).
function place(g, x, z, y = 0.04) {
  const st = g.combat.stickies.find((s) => !s.active);
  Object.assign(st, { active: true, x, y, z, owner: g.player.walker, age: 0, beepT: 1, fuse: -1, grp: -1, craft: null, actor: null, seq: 1000 + st.index });
  return st;
}
const car = (g, x, z) => {
  const c = createVehicle('sedan', x, z, 0);
  g.vehicles.push(c);
  return c;
};

test('mines: radius, damage and level grow with the count and stop at the cap', () => {
  assert.equal(MINE_MAX, 12);
  assert.equal(STICKY_MAX, MINE_MAX);
  assert.equal(mineRadius(1), MINE_R1);
  assert.equal(mineScale(1), MINE_SCALE1);
  assert.equal(WEAPONS.sticky.blast, MINE_R1);
  assert.equal(WEAPONS.sticky.blastScale, MINE_SCALE1);
  let pr = 0, ps = 0, pv = 0;
  for (let n = 1; n <= MINE_MAX; n++) {
    const b = mineBlast(n);
    assert.ok(b.radius > pr && b.scale > ps && b.vs > pv, `grows at ${n}`);
    assert.ok(b.safe > b.radius, 'safe distance is outside the blast');
    pr = b.radius;
    ps = b.scale;
    pv = b.vs;
  }
  assert.ok(Math.abs(mineRadius(3) - 14.4) < 0.2 && Math.abs(mineRadius(8) - 31.7) < 0.2 && Math.abs(mineRadius(12) - 43.8) < 0.2);
  assert.ok(mineRadius(12) <= 45 && mineScale(12) <= 9.1, 'the cap stays under a bomb run');
  assert.equal(mineLevel(1), 0);
  assert.equal(mineLevel(12), 1);
  assert.ok(mineVisual(12) > 3 && mineVisual(12) < 3.6);
  // Past the cap and junk input: clamped.
  assert.equal(mineRadius(99), mineRadius(12));
  assert.equal(mineRadius(0), mineRadius(1));
  assert.equal(mineRadius(NaN), mineRadius(1));
  assert.equal(mineSafe(-4), mineSafe(1));
  assert.deepEqual([1, 2, 4, 8, 12].map((n) => mineBlast(n).tier), ['single', 'cluster', 'big', 'mega', 'mega']);
});

test('mines: effect budget fits the particle pools, Low is much cheaper', () => {
  const none = mineFx(0, 1);
  assert.equal(none.alpha + none.add + none.chunks, 0, 'one mine adds nothing');
  for (const q of [0.25, 0.5, 0.75, 1]) {
    for (let n = 2; n <= MINE_MAX; n++) {
      const f = mineFx(mineLevel(n), q);
      assert.ok(f.alpha <= FX_ALPHA_MAX && f.add <= FX_ADD_MAX && f.chunks <= FX_CHUNKS_MAX, `budget at ${n} q${q}: ${f.alpha} ${f.add} ${f.chunks}`);
    }
  }
  const hi = mineFx(1, 1), lo = mineFx(1, 0.25);
  assert.ok(lo.alpha <= hi.alpha * 0.35 && lo.add <= hi.add * 0.45, `low ${lo.alpha}/${lo.add} vs high ${hi.alpha}/${hi.add}`);
  assert.ok(mineFx(0.5, 1).alpha < hi.alpha);
  const low = mineFx(1, 0.75);
  assert.ok(low.alpha <= hi.alpha * 0.55 && low.chunks <= hi.chunks * 0.55, 'the Low tier (quality 0.75) gets half');
});

test('mines: clusters link through neighbors, far ones stay apart', () => {
  const x = new Float32Array([0, 10, 20, 100, 105, 300]);
  const z = new Float32Array(6);
  const g = new Int8Array(6);
  assert.equal(clusterMines(x, z, 6, MINE_LINK, g), 3);
  assert.deepEqual([...g], [0, 0, 0, 3, 3, 5]);
  assert.equal(clusterMines(x, z, 0, MINE_LINK, g), 0);
  assert.equal(clusterMines(x, z, 1, MINE_LINK, g), 1);
});

test('mines: a group goes off as ONE blast sized by its count; a far mine blows on its own', () => {
  const g = makeGame();
  const w = g.player.walker;
  const ex = [], det = [];
  g.events.on('explosion', (e) => ex.push({ ...e }));
  g.events.on('detonate', (e) => det.push({ ...e }));
  for (let i = 0; i < 8; i++) place(g, 60 + (i % 4) * 2, (i >> 2) * 2);
  place(g, 200, 0);
  const pl = g.combat.minePlan(w);
  assert.equal(pl.n, 2);
  assert.equal(pl.total, 9);
  assert.equal(pl.count[0], 8);
  assert.ok(Math.abs(pl.r[0] - mineRadius(8)) < 1e-3);
  assert.equal(g.combat.mineDanger(w), 0, 'the player at 60 m is outside the 32 m blast');
  assert.equal(g.combat.detonateStickies(w), 9);
  assert.deepEqual([det[0].count, det[0].groups], [9, 2]);
  steps(g, Math.ceil(STICKY_GAP * 60) + 30);
  assert.equal(ex.length, 2);
  assert.equal(ex[0].count, 8);
  assert.ok(Math.abs(ex[0].radius - mineRadius(8)) < 1e-6 && Math.abs(ex[0].scale - mineScale(8)) < 1e-6);
  assert.ok(Math.abs(ex[0].x - 63) < 0.01 && Math.abs(ex[0].z - 1) < 0.01, 'at the middle of the group');
  assert.equal(ex[0].size, 'huge');
  assert.ok(ex[0].level > 0.6 && ex[0].vs > 2);
  assert.deepEqual([ex[1].count, ex[1].radius, ex[1].scale, ex[1].level, ex[1].vs], [1, 6, 1.4, 0, 0], 'one mine is the plain blast');
  assert.equal(g.combat.countStickies(w), 0);
  assert.equal(g.combat.lastMine.count, 1);
});

test('mines: more mines throw more cars, farther out, and hurt more', () => {
  const run = (n) => {
    const g = makeGame();
    const cars = [];
    for (let i = 0; i < 6; i++) cars.push(car(g, 60 + 6 + i * 7, 0));
    const a = initActor({ x: 60, z: 20, y: 0, heading: 0, radius: 0.35, px: 60, pz: 20, vx: 0, vz: 0 }, 'civ');
    addActor(g, a);
    const hp0 = a.hp;
    for (let i = 0; i < n; i++) place(g, 60, i * 0.3);
    g.combat.detonateStickies(g.player.walker);
    steps(g, 2);
    const lm = g.combat.lastMine;
    const lift = Math.max(...cars.map((c) => c.tvy || 0));
    return { tossed: lm.tossed, hit: lm.craftHit, lift, hp: a.hp, hp0, radius: lm.radius };
  };
  const one = run(1), three = run(3), max = run(MINE_MAX);
  assert.ok(one.tossed >= 1 && three.tossed > one.tossed && max.tossed > three.tossed, `tossed ${one.tossed} ${three.tossed} ${max.tossed}`);
  assert.equal(max.tossed, 6);
  assert.ok(max.lift > one.lift * 1.3, `lift ${one.lift} -> ${max.lift}`);
  assert.equal(one.hp, one.hp0, 'a person 20 m away is safe from one mine');
  assert.ok(max.hp <= 0, 'and not from twelve');
  assert.ok(max.radius > 40);
});

test('mines: the player is told when too close, cannot die by default, and is hurt honestly under the classic rules', () => {
  const g = makeGame();
  const w = g.player.walker;
  for (let i = 0; i < MINE_MAX; i++) place(g, 20 + (i % 4), (i >> 2));
  assert.ok(g.combat.mineDanger(w) > 15, `inside the blast by ${g.combat.mineDanger(w)} m`);
  const hp = w.hp;
  g.combat.detonateStickies(w);
  steps(g, 2);
  assert.equal(w.hp, hp, 'default rules: the player cannot die');
  assert.ok(g.combat.lastMine.playerD < g.combat.lastMine.radius);
  // Classic rules (the Hard switch turns invulnerable off).
  const was = RULES.invulnerable;
  RULES.invulnerable = false;
  try {
    const g2 = makeGame();
    const w2 = g2.player.walker;
    for (let i = 0; i < MINE_MAX; i++) place(g2, 20 + (i % 4), (i >> 2));
    const hp2 = w2.hp;
    g2.combat.detonateStickies(w2);
    steps(g2, 2);
    assert.ok(w2.hp < hp2 - BLAST_DMG * 0.3, `hurt: ${hp2} -> ${w2.hp}`);
  } finally {
    RULES.invulnerable = was;
  }
});

test('mines: breakable street props inside the blast are cleared, up to the plan', () => {
  const g = makeGame();
  const col = g.collision;
  const posts = [];
  for (let i = 0; i < 5; i++) {
    const s = col.addCircle(64 + i * 2, 3, 0.2, 1.2);
    if (s) {
      s.brk = { breakSpeed: 3, slow: 0.1 };
      posts.push(s);
    }
  }
  for (let i = 0; i < 4; i++) place(g, 60 + i, 0);
  g.combat.detonateStickies(g.player.walker);
  steps(g, 2);
  if (posts.length) assert.equal(g.combat.lastMine.props, 5);
  else assert.equal(g.combat.lastMine.props, 0);
});

test('mines: still a paid weapon', () => {
  assert.ok(priceOf(weaponKey('sticky')) > 0 && !isFree(weaponKey('sticky')));
});
