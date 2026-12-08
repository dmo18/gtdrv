import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCombatFx, KO_MAX, KO_LIFE, DEBRIS_MAX } from '../src/render/combatfx.js';
import { createEvents } from '../src/core/events.js';

// With no scene (node) the effect system must still take every combat
// event without throwing and keep stepping.
test('combatfx survives every event without a scene', () => {
  const events = createEvents();
  const kicks = [];
  const game = {
    events, quality: 0.5, paused: false,
    player: { x: 0, z: 0 },
    chase: { kick: (s) => kicks.push(s) },
    combat: { decals: { x: new Float32Array(24), z: new Float32Array(24), r: new Float32Array(24), t: new Float32Array(24).fill(-1e9) }, projectiles: [] },
  };
  const fx = createCombatFx(game);
  const target = { x: 3, z: 0, hp: 10 };
  const craft = { x: 5, z: 0, spec: { length: 4 }, health: 10, burning: true, heading: 0 };
  const shot = { shooter: target, weapon: 'smg', x: 0, y: 1.4, z: 0, dx: 1, dy: 0, dz: 0, hx: 20, hy: 1, hz: 0, hitKind: 'wall' };
  for (const w of ['wrench', 'pistol', 'smg', 'scatter', 'lobber', 'fizz']) {
    events.emit('shot', { ...shot, weapon: w });
  }
  events.emit('hit', { target, source: null, amount: 5, kind: 'bullet', x: 3, y: 1, z: 0 });
  events.emit('hit', { target: craft, source: null, amount: 5, kind: 'bullet', x: 5, y: 1, z: 0 });
  events.emit('down', { target: { ...target, hp: 5 }, source: null, kind: 'bullet' }); // hurt, not out: no dizzy stars
  events.emit('out', { target, source: null });
  events.emit('burning', { craft, on: true });
  events.emit('explosion', { x: 10, y: 0, z: 0, radius: 8, source: null, depth: 0 });
  for (let i = 0; i < 120; i++) fx.fixedUpdate(1 / 60);
  fx.render();
  assert.ok(kicks.length === 1 && kicks[0] > 1.5, 'a nearby blast kicks the camera');
  assert.deepEqual(fx.counts(), { alpha: 0, additive: 0, decals: 0, dizzy: 0, debris: 0 }, 'nothing is left, and no blood ever');
  fx.dispose();
});

function fxGame() {
  const events = createEvents();
  const game = {
    events, quality: 1, paused: false, player: { x: 0, z: 0 },
    combat: { decals: { x: new Float32Array(24), z: new Float32Array(24), r: new Float32Array(24), t: new Float32Array(24).fill(-1e9) }, projectiles: [] },
  };
  const fx = createCombatFx(game);
  const run = (s) => { for (let i = 0; i < Math.round(s * 60); i++) fx.fixedUpdate(1 / 60); };
  return { events, game, fx, run };
}

// Teen rating: no blood. A knockout gets dizzy stars for as long as the
// person lies there, and they stop when the person gets up.
test('knockouts: dizzy stars while out cold, none from a plain hit, gone when up', () => {
  const { events, fx, run } = fxGame();
  const t = { x: 4, z: 1, y: 0, hp: 0, team: 'civ', life: 'down', fade: 0 };
  events.emit('hit', { target: t, source: null, amount: 25, kind: 'bullet', x: 4, y: 1.1, z: 1 });
  assert.equal(fx.counts().dizzy, 0, 'a hit only sparks');
  events.emit('down', { target: t, source: null, kind: 'bullet' });
  assert.equal(fx.counts().dizzy, 1, 'knocked out: stars');
  t.life = 'out';
  run(1);
  run(20);
  assert.equal(fx.counts().dizzy, 1, 'still seeing stars at 21 s');
  t.life = 'getup';
  run(0.5);
  assert.equal(fx.counts().dizzy, 0, 'up again: no stars');
  const u = { x: 5, z: 1, y: 0, hp: 0, team: 'civ', life: 'out', fade: 0 };
  events.emit('down', { target: u, source: null, kind: 'blast' });
  run(KO_LIFE + 0.5);
  assert.equal(fx.counts().dizzy, 0, 'stars end with the lie time');
});

test('knockout stars are a hard-capped ring', () => {
  const { events, fx, run } = fxGame();
  for (let i = 0; i < 300; i++) {
    const t = { x: i, z: -i, y: 0, hp: 0, team: 'civ', life: 'out', fade: 0 };
    events.emit('hit', { target: t, source: null, amount: 25, kind: 'bullet', x: i, y: 1, z: -i });
    events.emit('down', { target: t, source: null, kind: i % 2 ? 'blast' : 'bullet' });
    if (i % 20 === 0) run(0.1);
    assert.ok(fx.counts().dizzy <= KO_MAX, `${fx.counts().dizzy} knockouts tracked`);
  }
  assert.equal(fx.counts().dizzy, KO_MAX, 'ring is full and reuses its slots');
});

// W6 slice 3 (REVAMP 6.7 layer 7): parts now lie 20 s (they vanished in
// 3.6 s) and a car throws 14 to 18 of them from a pool of 96 (was 6 to 10 of 48).
test('wreck parts: 14 to 18 per car, they land, lie 20 s and fade; the pool is a hard cap', () => {
  const { events, fx, run } = fxGame();
  const lands = [];
  events.on('partLand', (e) => lands.push(e.part));
  const car = { id: 7, kind: 'car', color: 0xc8402e, x: 5, z: 0, y: 0, spec: { length: 4.4, width: 1.8, height: 1.4 } };
  events.emit('explosion', { x: 5, y: 0.7, z: 0, radius: 10, scale: 1, source: null, depth: 0, size: 'huge', craft: car });
  const n = fx.counts().debris;
  assert.ok(n >= 14 && n <= 18, `${n} parts`);
  run(5);
  assert.equal(fx.counts().debris, n, 'all lying at 5 s');
  assert.ok(lands.length >= 1 && lands.length <= 4, `${lands.length} clatters (at most 4 per blast)`);
  run(14);
  assert.equal(fx.counts().debris, n, 'still lying at 19 s');
  run(2.5);
  assert.equal(fx.counts().debris, 0, 'faded after 21 s');
  for (let i = 0; i < 40; i++) {
    events.emit('explosion', { x: i, y: 0.7, z: 0, radius: 10, scale: 1, source: null, depth: 2, size: 'huge', craft: { ...car, id: i } });
    assert.ok(fx.counts().debris <= DEBRIS_MAX);
  }
  assert.equal(fx.counts().debris, DEBRIS_MAX);
  events.emit('explosion', { x: 1, y: 0.7, z: 0, radius: 8, source: null, depth: 0, size: 'small', craft: null });
  assert.equal(fx.counts().debris, DEBRIS_MAX, 'blasts without a craft add no parts');
});

test('blast shake scales with distance and size, and Reduce motion silences it', () => {
  const mk = (reduce) => {
    const events = createEvents();
    const kicks = [];
    const game = {
      events, quality: 1, paused: false, player: { x: 0, z: 0 },
      progress: { settings: { reduceMotion: reduce } },
      chase: { kick: (s) => kicks.push(s) },
      combat: { decals: { x: new Float32Array(24), z: new Float32Array(24), r: new Float32Array(24), t: new Float32Array(24).fill(-1e9) }, projectiles: [] },
    };
    createCombatFx(game);
    return { events, kicks };
  };
  const a = mk(false);
  a.events.emit('explosion', { x: 8, y: 0, z: 0, radius: 8, size: 'big', puff: false, craft: null });
  a.events.emit('explosion', { x: 40, y: 0, z: 0, radius: 8, size: 'big', puff: false, craft: null });
  a.events.emit('explosion', { x: 8, y: 0, z: 0, radius: 14, size: 'huge', puff: false, craft: null });
  a.events.emit('explosion', { x: 400, y: 0, z: 0, radius: 8, size: 'big', puff: false, craft: null });
  assert.ok(a.kicks.length >= 3);
  assert.ok(a.kicks[0] > a.kicks[1], 'nearer shakes more');
  assert.ok(a.kicks[2] > a.kicks[0], 'bigger shakes more');
  assert.equal(a.kicks.length, 3, 'too far: no shake');
  const b = mk(true);
  b.events.emit('explosion', { x: 8, y: 0, z: 0, radius: 14, size: 'huge', puff: false, craft: null });
  assert.equal(b.kicks.length, 0, 'Reduce motion: no shake');
});
