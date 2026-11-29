// The first shot, kill and blast of the effects are rehearsed in the later
// queue (render/combatfx.js warmCombatFx), counted in work units, not ms:
// the rehearsal takes every handler once, in small jobs, and leaves the real
// game (events, dice, pools) as it was.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCombatFx, warmCombatFx } from '../src/render/combatfx.js';
import { fxSeed } from '../src/render/effects.js';
import { createEvents } from '../src/core/events.js';

test('warmCombatFx: five small jobs, every handler taken once, nothing of the game touched', () => {
  // A fake atlas lets the stand-in make its pools in node (no canvas here).
  const jobs = warmCombatFx(null, 10, 20, {});
  assert.equal(jobs.length, 5, 'five jobs, one a drawn frame');
  // A real fx beside it (no scene, as the node tests make it).
  const events = createEvents();
  let seen = 0;
  for (const n of ['shot', 'hit', 'down', 'out', 'explosion', 'burning']) events.on(n, () => seen++);
  const decals = { x: new Float32Array(24), z: new Float32Array(24), r: new Float32Array(24), t: new Float32Array(24).fill(-1e9) };
  const real = createCombatFx({ events, quality: 1, paused: false, player: { x: 10, z: 20 }, combat: { decals, projectiles: [] } });
  const before = JSON.stringify(real.counts());
  const seed = fxSeed();
  let freed = 0;
  const realDispose = THREE.BufferGeometry.prototype.dispose;
  THREE.BufferGeometry.prototype.dispose = function wrapped() { freed++; return realDispose.call(this); };
  let stepsPerJob = 0;
  try {
    for (const j of jobs) {
      const s0 = jobs.stats.steps;
      j();
      stepsPerJob = Math.max(stepsPerJob, jobs.stats.steps - s0);
      assert.equal(fxSeed(), seed, 'the visual dice are put back after each job');
    }
  } finally {
    THREE.BufferGeometry.prototype.dispose = realDispose;
  }
  const st = jobs.stats;
  assert.equal(st.jobs, 5);
  assert.equal(st.events, 11, 'three shots, two hits, a down, an out, two burning, two blasts');
  assert.equal(st.steps, 128, 'the same steps every time');
  assert.ok(stepsPerJob <= 70, `no job steps more than 70 times (${stepsPerJob})`);
  assert.ok(st.particles > 40, `the blast and shots made particles on the stand-in pools (${st.particles})`);
  assert.ok(freed > 0, 'the stand-in pools are given back');
  assert.equal(seen, 0, 'no event reached the real bus');
  assert.equal(JSON.stringify(real.counts()), before, 'the real fx is as it was');
});
