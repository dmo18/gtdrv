import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createShards, addShard, stepShards, liveShards, shardScale, SHARD, SHARDS_MAX, SHARD_LIE, SHARD_FADE } from '../src/render/shards.js';
import { createRng } from '../src/core/rng.js';

const rng = createRng(7);
const rnd = () => rng.next();

test('shards fly, bounce, settle flat on the ground, then shrink away', () => {
  const P = createShards();
  const i = addShard(P, SHARD.paint, 0, 1, 0, 4, 3, 0, 0.3, 0.03, 0.2, 0xff5e5b, 0, false, rnd);
  let bounces = 0;
  for (let k = 0; k < 120; k++) stepShards(P, 1 / 60, () => bounces++);
  assert.ok(bounces >= 1, 'it bounced');
  assert.equal(P.rest[i], 1, 'lying still after 2 s');
  assert.ok(Math.abs(P.y[i] - 0.015) < 0.01, `flat on the ground (${P.y[i]})`);
  assert.ok(P.x[i] > 1, 'thrown along its way');
  assert.equal(shardScale(P, i), 1);
  for (let k = 0; k < Math.ceil((SHARD_LIE + SHARD_FADE) * 60); k++) stepShards(P, 1 / 60);
  assert.equal(liveShards(P), 0, 'gone after the lie and fade time');
});

test('shards over the sea are gone at the surface', () => {
  const P = createShards();
  let under = 0;
  addShard(P, SHARD.glass, 0, 1, 0, 1, 1, 0, 0.1, 0.02, 0.1, 0xd8f2f6, -0.6, true, rnd);
  for (let k = 0; k < 90; k++) stepShards(P, 1 / 60, (j, sp) => { if (sp < 0) under++; });
  assert.equal(under, 1);
  assert.equal(liveShards(P), 0);
});

test('the pool is a hard cap and the cap (quality tier) limits the slots used', () => {
  const P = createShards();
  for (let k = 0; k < SHARDS_MAX * 2; k++) addShard(P, SHARD.trim, 0, 1, 0, 0, 0, 0, 0.3, 0.05, 0.1, 0x222222, 0, false, rnd);
  assert.equal(liveShards(P), SHARDS_MAX);
  const L = createShards();
  L.cap = 12;
  for (let k = 0; k < 40; k++) addShard(L, SHARD.trim, 0, 1, 0, 0, 0, 0, 0.3, 0.05, 0.1, 0x222222, 0, false, rnd);
  assert.equal(liveShards(L), 12, 'Low keeps to its share');
});
