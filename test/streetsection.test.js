// One street, one cross section, second pass (0.15 roads R2, docs/STATUS.md
// "0.15 roads R2"): world/roadprofile.js harmonizeStreets and pairDivided
// and world/pairmerge.js collapsePairs on small hand-made graphs, then the
// regions' street audit (scripts/road-audit.mjs) against the R2 bounds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { collapsePairs } from '../src/world/pairmerge.js';
import { roadProfile, harmonizeStreets, pairDivided, PARK_W, MEDIAN_MIN, AVENUE_PARK } from '../src/world/roadprofile.js';
import { REGION_IDS, regionCity } from './regionfixture.js';
import { auditRoads } from '../scripts/road-audit.mjs';

// A graph builder with the edge fields of miami.js addEdge.
function graph() {
  const nodes = [], edges = [];
  const node = (x, z) => { const n = { id: nodes.length, x, z, edges: [] }; nodes.push(n); return n.id; };
  const edge = (a, b, way) => {
    const P = roadProfile(way), A = nodes[a], B = nodes[b];
    const dx = B.x - A.x, dz = B.z - A.z, length = Math.hypot(dx, dz);
    const e = {
      id: edges.length, a, b, horizontal: Math.abs(dx) >= Math.abs(dz), width: P.width, avenue: false, length,
      ux: dx / length, uz: dz / length, bridge: !!way.bridge, oneway: P.oneway, cls: way.class, name: way.name || '',
      lanesF: P.lanesF, lanesB: P.lanesB, laneW: P.laneW, parkL: P.parkL, parkR: P.parkR, median: 0, center: P.center,
      off: 0, sidewalk: P.sidewalk, ped: P.ped, divided: false, pair: -1, mph: 0, lanesTag: (way.lanes || 0),
    };
    edges.push(e);
    A.edges.push(e.id);
    B.edges.push(e.id);
    return e;
  };
  return { nodes, edges, node, edge };
}
// A straight street along x through nodes every `step` m, one edge a way.
function street(ways, step = 100) {
  const g = graph();
  const ids = [g.node(0, 0)];
  for (let i = 0; i < ways.length; i++) ids.push(g.node((i + 1) * step, 0));
  for (let i = 0; i < ways.length; i++) {
    g.edge(ids[i], ids[i + 1], ways[i]);
    // A cross street at every inner node: the joints are junctions.
    if (i > 0) { const s = g.node(i * step, 60); g.edge(ids[i], s, { class: 'residential', name: `Cross ${i}` }); }
  }
  return g;
}

test('a street takes one class along its length (within one tier of the class that covers most of it)', () => {
  const R = { class: 'residential', name: 'Main Street' }, T = { class: 'tertiary', name: 'Main Street' };
  const g = street([R, R, T, R, R]);
  harmonizeStreets(g.nodes, g.edges);
  const main = g.edges.filter((e) => e.name === 'Main Street');
  assert.ok(main.every((e) => e.cls === 'residential' && e.width === main[0].width), main.map((e) => `${e.cls} ${e.width}`).join(', '));
  // Three tiers apart (a primary street with a residential tail): kept.
  const h = street([{ class: 'primary', name: 'Far Road' }, { class: 'primary', name: 'Far Road' }, { class: 'residential', name: 'Far Road' }]);
  harmonizeStreets(h.nodes, h.edges);
  assert.deepEqual(h.edges.filter((e) => e.name === 'Far Road').map((e) => e.cls), ['primary', 'primary', 'residential']);
});

test('sections along a street: a turn bay every other block is one section; a long change in the tags changes once, at a junction', () => {
  const T4 = { class: 'secondary', name: 'Bay Avenue', lanes: 4 }, T5 = { class: 'secondary', name: 'Bay Avenue', lanes: 5 };
  // 2 + 2 blocks with a center turn lane tagged on every other block.
  const g = street([T4, T5, T4, T5, T4, T4]);
  harmonizeStreets(g.nodes, g.edges);
  const a = g.edges.filter((e) => e.name === 'Bay Avenue');
  assert.equal(new Set(a.map((e) => `${e.lanesF}+${e.lanesB}+${e.center}`)).size, 1, 'one section');
  // Four blocks tagged 4 lanes, then four tagged 2: two sections, one change.
  const W = { class: 'primary', name: 'Long Road', lanes: 4 }, N = { class: 'primary', name: 'Long Road', lanes: 2 };
  const h = street([W, W, W, W, N, N, N, N]);
  harmonizeStreets(h.nodes, h.edges);
  const b = h.edges.filter((e) => e.name === 'Long Road').map((e) => e.lanesF);
  assert.deepEqual(b, [2, 2, 2, 2, 1, 1, 1, 1]);
});

test('a local street that turns one-way keeps one width: one lane and both curbs one-way, one curb two-way', () => {
  const two = { class: 'residential', name: 'Elm Street' }, one = { class: 'residential', name: 'Elm Street', oneway: 1, lanes: 2 };
  const g = street([two, two, one, one]);
  harmonizeStreets(g.nodes, g.edges);
  const e = g.edges.filter((x) => x.name === 'Elm Street');
  for (const x of e.filter((y) => y.oneway)) assert.ok(x.lanesF === 1 && x.parkL === PARK_W && x.parkR === PARK_W && x.width === 8.7, `one-way ${x.lanesF} ${x.width}`);
  for (const x of e.filter((y) => !y.oneway)) assert.ok(x.lanesF === 1 && (x.parkL > 0) + (x.parkR > 0) === 1 && x.width === 9.6, `two-way ${x.width}`);
});

test('a short bridge keeps its street width as a shoulder; a long one and a one-way carriageway do not', () => {
  const R = { class: 'residential', name: 'Canal Street' }, B = { ...R, bridge: 1 };
  const g = street([R, B, R], 80);
  harmonizeStreets(g.nodes, g.edges);
  const e = g.edges.filter((x) => x.name === 'Canal Street');
  assert.ok(e.every((x) => x.width === e[0].width), e.map((x) => x.width).join(', '));
  const h = street([R, B, R], 400);
  harmonizeStreets(h.nodes, h.edges);
  const f = h.edges.filter((x) => x.name === 'Canal Street');
  assert.ok(f[1].parkL === 0 && f[1].parkR === 0 && f[1].width === 7.2);
});

test('Washington Avenue parking: an avenue on the list parks 2 + 2 on both curbs (the list is empty: see AVENUE_PARK)', () => {
  assert.equal(AVENUE_PARK.size, 0);
  AVENUE_PARK.add('Test Avenue');
  try {
    const p = roadProfile({ class: 'secondary', name: 'Test Avenue', lanes: 4 });
    assert.deepEqual([p.lanesF, p.lanesB, p.parkL, p.parkR, p.width], [2, 2, PARK_W, PARK_W, 18.6]);
  } finally {
    AVENUE_PARK.delete('Test Avenue');
  }
  const q = roadProfile({ class: 'secondary', name: 'Test Avenue', lanes: 4 });
  assert.equal(q.parkL + q.parkR, 0);
});

test('pairDivided: two halves that are each other\'s partner agree on median or one road', () => {
  // Halves converging: 14 m apart at the west end, 8.6 m at the east (7.2 m
  // halves: gaps 6.8 and 1.4 m at the ends). Each measured at its middle
  // alone, one half could be one road and the other a median.
  const P = roadProfile({ class: 'secondary', oneway: 1 });
  const nodes = [{ x: 0, z: 0 }, { x: 200, z: 0 }, { x: 200, z: -8.6 }, { x: 0, z: -14 }];
  const mk = (id, a, b) => {
    const A = nodes[a], B = nodes[b], L = Math.hypot(B.x - A.x, B.z - A.z);
    return { id, a, b, ux: (B.x - A.x) / L, uz: (B.z - A.z) / L, length: L, name: 'Fifth', ...P, off: 0, median: 0, pair: -1 };
  };
  const edges = [mk(0, 0, 1), mk(1, 2, 3)];
  pairDivided(nodes, edges, (x, z, r, out) => { out.length = 0; out.push(0, 1); return out; });
  assert.ok(edges[0].pair === 1 && edges[1].pair === 0);
  assert.equal(edges[0].median > 0, edges[1].median > 0, `${edges[0].median} ${edges[1].median}`);
  for (const e of edges) if (e.median > 0) assert.ok(e.median >= MEDIAN_MIN && e.off === 0);
});

test('a long pair that is one road but for one wide spot is one road', () => {
  // Halves 8 m apart (center to center, 7.2 m wide: 0.8 m of gap) for
  // 600 m, then 26 m apart (18.8 m of gap) for the last 50 m.
  const H = { class: 'secondary', name: 'Spot Avenue', oneway: 1 }, A = { class: 'secondary', name: 'Spot Avenue' };
  const g = graph();
  const w = g.node(-100, 0), t0 = g.node(0, 0), t1 = g.node(700, 0), e = g.node(800, 0);
  const xs = [20, 170, 320, 470, 620, 650, 680];
  const S = xs.map((x) => g.node(x, x >= 650 ? 13 : 4)), N = xs.map((x) => g.node(x, x >= 650 ? -13 : -4));
  g.edge(w, t0, A); g.edge(t1, e, A);
  g.edge(t0, S[0], H);
  for (let i = 0; i + 1 < xs.length; i++) g.edge(S[i], S[i + 1], H);
  g.edge(S[xs.length - 1], t1, H);
  g.edge(t1, N[xs.length - 1], H);
  for (let i = xs.length - 1; i > 0; i--) g.edge(N[i], N[i - 1], H);
  g.edge(N[0], t0, H);
  const st = collapsePairs(g.nodes, g.edges);
  assert.equal(st.collapsed, 1);
  assert.ok(g.edges.every((x) => !x.oneway));
});

// The audit of the five regions (docs/ROADS.md metrics) against R2's
// bounds: the whole of each number, so a later change that brings back
// width jumps or fake divided streets fails here.
test('every region: R2 street audit bounds', () => {
  const tot = { w1: 0, cls: 0, park: 0, kindLanes: 0, med: 0 };
  for (const id of REGION_IDS) {
    // (2026-12-27: the slice's streets have their real widths; roadprofile.test.js
    // holds them to the measured curbs, and these bounds the joints that are not measured.)
    const a = auditRoads(regionCity(id), id === 'south-beach' ? { real: 0 } : {});
    if (id === 'south-beach') {
      // (A1c) The slice has its own pinned bounds (measured 15, 8, 1, 4, 1);
      // the totals below stay the five preview regions' as before.
      // (Mid-Beach, 2026-12-06: those bounds now hold inside the old crop,
      // where it measures 13, 8, 1, 4, 1 as before; the slice grown north to
      // 46th Street measures 33, 15, 1, 6, 9 in all, pinned there.
      // 2026-12-10: grown west to the bay shore, x0 3150, with West Avenue,
      // Alton Road's south end and the islands as the Beach preview draws
      // them: 51, 18, 1, 7, 11 in all, pinned there.
      // 2026-12-13: grown south to South Pointe and the MacArthur Causeway,
      // with the causeway's ramps, Alton Road's south end and Washington
      // Avenue's two-way south end as the data tags them: 53, 23, 1, 11, 20.)
      const o = auditRoads(regionCity(id), { real: 0, inside: (x, z) => x >= 4317 && x <= 5500 && z >= -1460 && z <= 690 });
      assert.ok(o.cont.w1 <= 15 && o.cont.cls <= 8 && o.cont.park <= 1 && (o.cont.kindLanes || 0) <= 4 && o.median.toggles <= 1, id + ' old crop ' + JSON.stringify(o.cont));
      assert.ok(a.cont.w1 <= 53 && a.cont.cls <= 23 && a.cont.park <= 1 && (a.cont.kindLanes || 0) <= 11 && a.median.toggles <= 20, id + ' ' + JSON.stringify(a.cont));
      // Where a measured block meets one the county has no curbs for.
      const m = auditRoads(regionCity(id), { real: 1 });
      assert.ok(m.cont.w1 <= 40 && m.cont.park <= 14, id + ' measured beside guessed ' + JSON.stringify(m.cont));
      continue;
    }
    tot.w1 += a.cont.w1;
    tot.cls += a.cont.cls;
    tot.park += a.cont.park;
    tot.kindLanes += a.cont.kindLanes || 0;
    tot.med += a.median.toggles;
  }
  console.log(`# R2 audit: ${JSON.stringify(tot)}`);
  // 0.15 integration: 302, 147, 69, 89, 85.
  // R2: 209, 77, 28, 51, 38.
  assert.ok(tot.w1 <= 215 && tot.cls <= 80 && tot.park <= 30 && tot.kindLanes <= 55 && tot.med <= 40, JSON.stringify(tot));
});
