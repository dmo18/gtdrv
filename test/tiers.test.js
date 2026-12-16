import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TIERS, TIER_NAMES, tierName, tierFor } from '../src/core/tiers.js';
import { PED_ACTS, PED_ACT_LIST, isPedAct } from '../src/core/pedpose.js';

const KEYS = ['calls', 'triangles', 'programs', 'shadows', 'bloom', 'neonGlow', 'trafficAlive', 'carsLod0', 'peopleAlive', 'peopleSkinned', 'litNeonSigns', 'textureCap', 'lotDress', 'lotShapes'];

test('tiers table has the same shape in every tier', () => {
  assert.deepEqual([...TIER_NAMES], ['Low', 'Normal', 'High']);
  for (const n of TIER_NAMES) assert.deepEqual(Object.keys(TIERS[n]).sort(), KEYS.slice().sort(), n);
});

test('tiers table matches DESIGN_SB 2.2 exactly', () => {
  assert.equal(TIERS.Low.calls, 130); assert.equal(TIERS.Low.triangles, 120000); assert.equal(TIERS.Low.programs, 48);
  assert.equal(TIERS.Normal.calls, 230); assert.equal(TIERS.Normal.triangles, 330000); assert.equal(TIERS.Normal.programs, 64);
  assert.equal(TIERS.High.calls, 300); assert.equal(TIERS.High.triangles, 470000); assert.equal(TIERS.High.programs, 64);
  assert.deepEqual([TIERS.Low.trafficAlive, TIERS.Normal.trafficAlive, TIERS.High.trafficAlive], [8, 14, 20]);
  assert.deepEqual([TIERS.Low.carsLod0, TIERS.Normal.carsLod0, TIERS.High.carsLod0], [1, 3, 5]);
  assert.deepEqual([TIERS.Low.peopleAlive, TIERS.Normal.peopleAlive, TIERS.High.peopleAlive], [12, 28, 40]);
  assert.deepEqual([TIERS.Low.peopleSkinned, TIERS.Normal.peopleSkinned, TIERS.High.peopleSkinned], [2, 6, 10]);
  assert.deepEqual([TIERS.Low.litNeonSigns, TIERS.Normal.litNeonSigns, TIERS.High.litNeonSigns], [12, 40, 80]);
  assert.deepEqual([TIERS.Low.textureCap, TIERS.Normal.textureCap, TIERS.High.textureCap], [512, 1024, 1024]);
  assert.deepEqual([TIERS.Low.shadows, TIERS.Normal.shadows, TIERS.High.shadows], ['blob', 'map1024', 'map2048soft']);
  assert.deepEqual([TIERS.Low.bloom, TIERS.Normal.bloom, TIERS.High.bloom], [false, true, true]);
});

test('Low is under Normal is under High for every budget', () => {
  for (const k of ['calls', 'triangles', 'trafficAlive', 'carsLod0', 'peopleAlive', 'peopleSkinned', 'litNeonSigns']) {
    assert.ok(TIERS.Low[k] < TIERS.Normal[k] && TIERS.Normal[k] < TIERS.High[k], k);
  }
  for (const k of ['programs', 'textureCap']) assert.ok(TIERS.Low[k] < TIERS.Normal[k] && TIERS.Normal[k] <= TIERS.High[k], k);
});

test('tier lookup by game.quality', () => {
  assert.equal(tierName(0.75), 'Low');
  assert.equal(tierName(1), 'Normal');
  assert.equal(tierName(1.25), 'High');
  assert.equal(tierFor(1.25), TIERS.High);
});

test('ped acts enum', () => {
  assert.deepEqual([...PED_ACT_LIST], ['walk', 'run', 'idle', 'wait', 'sit', 'chat', 'flee', 'down']);
  for (const a of PED_ACT_LIST) assert.equal(PED_ACTS[a], a);
  assert.ok(isPedAct('sit'));
  assert.ok(!isPedAct('toString'));
  assert.ok(!isPedAct('dance'));
});

test('Low drops the far detail sooner; Normal and High keep theirs', async () => {
  const { FAR_DETAIL, FAR_DETAIL_BY_TIER, NEAR_BY_TIER } = await import('../src/render/realcity.js');
  assert.equal(FAR_DETAIL_BY_TIER.length, 3);
  assert.equal(FAR_DETAIL_BY_TIER[1], FAR_DETAIL);
  assert.equal(FAR_DETAIL_BY_TIER[2], FAR_DETAIL);
  assert.ok(FAR_DETAIL_BY_TIER[0] < FAR_DETAIL);
  // Never under the near distance: a far tile next to the near ones keeps its small buildings.
  assert.ok(FAR_DETAIL_BY_TIER[0] >= NEAR_BY_TIER[0]);
});

test('marker glows share one program: white RGBA vertex colors on the plain shapes', async () => {
  const THREE = await import('three');
  const { whiteColors } = await import('../src/render/markers.js');
  const g = whiteColors(new THREE.RingGeometry(0.4, 1, 8));
  assert.equal(g.attributes.color.itemSize, 4);
  assert.ok(g.attributes.color.array.every((v) => v === 1));
});
