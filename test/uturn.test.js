// U-turns only where the turn fits (A1c, core/route.js uturnFits): the GPS
// router never plans a U-turn from one half of a divided road onto the
// other at a junction with no road wide enough for the traffic driver's
// keyhole turn (5th Street at Ocean Drive, South Beach); a dead end still
// turns round. And the slice's tiny one-way turning loop at the east end
// of 5th Street is left out (world/miami.js), so 5th Street ends there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { uturnFits, UTURN_R } from '../src/core/route.js';
import { regionCity } from './regionfixture.js';

const node = (id, x, z, edges) => ({ id, x, z, edges });
const edge = (id, a, b, N, width = 7) => {
  const l = Math.hypot(N[b].x - N[a].x, N[b].z - N[a].z);
  return { id, a, b, ux: (N[b].x - N[a].x) / l, uz: (N[b].z - N[a].z) / l, length: l, width, oneway: true };
};

test('uturnFits: a U-turn onto the other half fits only beside a road 2 R wide', () => {
  // Node 1 at the origin; the eastbound half comes in from the west (0 -> 1),
  // the westbound half leaves to the west (1 -> 2), a cross road goes north.
  const N = [node(0, -50, 4, [0]), node(1, 0, 0, [0, 1, 2]), node(2, -50, -4, [1]), node(3, 0, -60, [2])];
  const E = [edge(0, 0, 1, N), edge(1, 1, 2, N), edge(2, 1, 3, N, 9.6)];
  assert.equal(uturnFits(N, E, 0, 1, 1), false, 'no U-turn beside a 9.6 m street');
  E[2].width = 2 * UTURN_R;
  assert.equal(uturnFits(N, E, 0, 1, 1), true, 'a wide cross road holds the keyhole');
  assert.equal(uturnFits(N, E, 0, 2, 1), true, 'a left turn is no U-turn');
  // A dead end (one edge) turns round.
  const D = [node(0, -50, 0, [0]), node(1, 0, 0, [0])];
  const ED = [edge(0, 0, 1, D)];
  assert.equal(uturnFits(D, ED, 0, 0, 1), true);
});

test('South Beach: no planned U-turn at 5th Street and Ocean Drive; the turning loop is gone', () => {
  const c = regionCity('south-beach');
  // The node where both halves of 5th Street meet Ocean Drive.
  const n = c.nodes.find((q) => Math.hypot(q.x - 4814.2, q.z - 591.2) < 2);
  assert.ok(n, 'the junction');
  const halves = n.edges.map((id) => c.edges[id]).filter((e) => e.name === '5th Street' && e.oneway);
  assert.equal(halves.length, 2);
  const inbound = halves.find((e) => e.b === n.id), outbound = halves.find((e) => e.a === n.id);
  assert.equal(uturnFits(c.nodes, c.edges, inbound.id, outbound.id, n.id), false);
  // (core/route.js skips every expansion uturnFits refuses; the 10 km
  // South Beach drive, scripts/longdrive.mjs, shows no stuck car there.)
  // No one-way loop of short edges left at the east end of 5th Street.
  const near = c.edges.filter((e) => e.oneway && e.length < 15 && Math.hypot(c.nodes[e.a].x - 4890, c.nodes[e.a].z - 583) < 12);
  assert.equal(near.length, 0);
});

test('South Beach: every third edge routes to four goals across the slice (no street left without a legal route)', async () => {
  const { createRouter, createRoute } = await import('../src/core/route.js');
  const c = regionCity('south-beach');
  const R = createRouter(c);
  const route = createRoute();
  const goals = [[4959, -124], [4500, 500], [5200, -1300], [4400, -1000]];
  const bad = [];
  for (let i = 0; i < c.edges.length; i += 3) {
    const e = c.edges[i];
    const a = c.nodes[e.a], b = c.nodes[e.b];
    const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2, h = Math.atan2(e.uz, e.ux);
    for (const [tx, tz] of goals) if (!R.search(x, z, h, tx, tz, route, true)) bad.push(`${e.id} ${e.name}`);
  }
  assert.deepEqual(bad, []);
});
