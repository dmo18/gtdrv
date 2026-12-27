// Junction islands, riders and crosswalks (0.15 R1, docs/STATUS.md "0.15
// R1 junctions"): the faces a junction's roads close are raised islands
// cut out of its asphalt (a traffic circle's middle, the triangle a slip
// lane cuts off, a median carried on to the crossing street), a link
// drawn inside an avenue is not drawn and is no junction's arm, and a
// street crossing a divided road without a signal gets crosswalks but no
// stop bar. Numbers from scripts/road-audit.mjs in the test names.
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity, REGION_IDS } from './regionfixture.js';
import { ringArea, inJunctionArea, inIsland, isSimple, pointInRing, ISLE_MIN, edgePaint, stopDistance } from '../src/world/junctions.js';
import { groundOf } from '../src/world/ground.js';

const junctionNear = (c, x, z, r = 12) => {
  let best = null, bd = r;
  for (const J of c.roadGeo.junctions) { const d = Math.hypot(J.x - x, J.z - z); if (d < bd) { bd = d; best = J; } }
  assert.ok(best, `a junction near ${x}, ${z}`);
  return best;
};
// A point well inside a ring (its triangles' middles, the deepest one).
function inner(ring) {
  let best = null, bd = -1;
  const n = ring.length / 2;
  for (let i = 0; i < n; i++) {
    const a = (i + 1) % n, b = (i + 2) % n;
    const x = (ring[2 * i] + ring[2 * a] + ring[2 * b]) / 3, z = (ring[2 * i + 1] + ring[2 * a + 1] + ring[2 * b + 1]) / 3;
    if (!pointInRing(ring, x, z)) continue;
    let d = Infinity;
    for (let k = 0; k < n; k++) d = Math.min(d, Math.hypot(ring[2 * k] - x, ring[2 * k + 1] - z));
    if (d > bd) { bd = d; best = [x, z]; }
  }
  return best;
}

test('islands: simple, at least ISLE_MIN m2, off the asphalt, raised in the ground', () => {
  let n = 0;
  for (const id of REGION_IDS) {
    const c = regionCity(id), G = groundOf(c);
    for (const J of c.roadGeo.junctions) {
      if (!J.islands) continue;
      for (const I of J.islands) {
        n++;
        assert.ok(isSimple(I.ring), `${id} island at ${Math.round(J.x)}, ${Math.round(J.z)}`);
        assert.ok(ringArea(I.ring) >= ISLE_MIN, `${id} island area`);
        assert.equal(I.fix.length, I.ring.length / 2);
        const p = inner(I.ring);
        if (!p) continue;
        assert.ok(inIsland(J, p[0], p[1]));
        assert.ok(!inJunctionArea(J, p[0], p[1]), `${id} island at ${p} is not the junction's asphalt`);
        // Raised (median kind) unless a strip runs there.
        const k = G.baseAt(p[0], p[1]);
        assert.ok(k === 3 || k === 1, `${id} ground ${k} on the island at ${p}`);
      }
    }
  }
  assert.ok(n > 250, `${n} islands`);
});

test('a traffic circle has its middle island (South, SW 3rd Ave at SW 13th St)', () => {
  const c = regionCity('miami-south'), J = junctionNear(c, -1920, 2054);
  assert.ok(J.islands && J.islands.some((I) => pointInRing(I.ring, -1915, 2055)), 'island in the circle');
});

test('5th Street at Alton Road: slip-lane triangles and the corner pocket are islands (3074 -> under 2700 m2)', () => {
  const c = regionCity('miami-beach'), J = junctionNear(c, 3941, 633);
  assert.ok(J.islands && J.islands.length >= 3, `${J.islands && J.islands.length} islands`);
  assert.ok(Math.abs(ringArea(J.ring)) < 2700, `${Math.abs(ringArea(J.ring))} m2`);
});

test('riders: North Miami Avenue at 31st Street is a plain crossing (1652 -> under 450 m2), the link is not drawn', () => {
  const c = regionCity('miami-north'), geo = c.roadGeo, J = junctionNear(c, -1519, -2870);
  assert.ok(Math.abs(ringArea(J.ring)) < 450, `${Math.abs(ringArea(J.ring))} m2`);
  assert.equal(J.nodes.length, 1);
  for (const q of J.arms) assert.ok(!/_link$/.test(c.edges[q >> 1].cls), 'no link arm');
  const links = c.edges.filter((e) => e.cls === 'secondary_link' && Math.abs(c.nodes[e.a].x + 1518) < 8 && c.nodes[e.a].z > -2960 && c.nodes[e.a].z < -2790);
  assert.ok(links.length >= 3);
  for (const e of links) assert.equal(geo.inner[e.id], 1, `link e${e.id} drawn`);
});

test('junctions over 800 m2 (0.15 integration 67) and over 1500 m2 (18) fall', () => {
  let o8 = 0, o15 = 0, s8 = 0, s15 = 0;
  // (Mid-Beach, 2026-12-06: South Beach grown north to 46th Street holds
  // four junctions over 800 m2 north of its old crop (Dade Boulevard at
  // Convention Center Drive, Pine Tree Drive at West 26th and at West 40th
  // Street, Indian Creek Drive at 42nd Street) that the Beach preview
  // counts already, at the same place and over 800 m2 there too: one
  // junction, counted once.)
  const beach = regionCity('miami-beach').roadGeo.junctions.filter((J) => Math.abs(ringArea(J.ring)) > 800);
  // (2026-12-10: the same for the slice grown west to the bay shore, west of its old x0 4317.)
  // (2026-12-13: and south of its old z1 690, grown to South Pointe.)
  const counted = (id, J) => id !== 'south-beach' || (J.z >= -1460 && J.x >= 4317 && J.z <= 690) || !beach.some((B) => Math.hypot(B.x - J.x, B.z - J.z) < 3);
  for (const id of REGION_IDS) {
    for (const J of regionCity(id).roadGeo.junctions) {
      if (!counted(id, J)) continue;
      const a = Math.abs(ringArea(J.ring));
      // (2026-12-27: the slice has the streets' measured widths, world/realstreets.js; its count is its own.)
      if (id === 'south-beach') { if (a > 800) s8++; if (a > 1500) s15++; continue; }
      if (a > 800) o8++;
      if (a > 1500) o15++;
    }
  }
  // (2026-12-10: + 1, Alton Road at West 43rd Street, 1293 m2, past the Beach
  // preview's north edge, newly in the slice grown west.)
  // (2026-12-13: + 1, South Pointe Drive at Washington Avenue, 831 m2, in the
  // slice grown south; 5th Street at Collins Avenue, 861 m2, now a whole
  // crossing with Collins running on south, the Beach preview's own.)
  assert.ok(o8 <= 54, `${o8} over 800`);
  assert.ok(o15 <= 8, `${o15} over 1500`);
  // Real ones are that big: 5th Street, Alton Road, 41st Street, Collins at Indian Creek.
  assert.ok(s8 <= 22 && s15 <= 3, `South Beach: ${s8} over 800, ${s15} over 1500`);
});

test('crosswalks alone: painted, no stop bar, traffic does not stop', () => {
  let n = 0;
  const out = [];
  for (const id of REGION_IDS) {
    const c = regionCity(id), geo = c.roadGeo;
    for (const e of c.edges) {
      for (let end = 0; end < 2; end++) {
        const q = 2 * e.id + end;
        if (!geo.cw[q] || geo.ctrl[q] || geo.inner[e.id]) continue;
        if (e.length - geo.trim[2 * e.id] - geo.trim[2 * e.id + 1] < 12) continue;
        n++;
        assert.equal(stopDistance(c, e.id, end ? e.b : e.a), -1);
        out.length = 0;
        const P = edgePaint(c, e, out) || out;
        // A crosswalk strip (paint kind 2) at its end; no stop bar (a
        // line across the road) there.
        const d0 = end ? e.length - geo.trim[q] : geo.trim[q];
        let strips = 0, across = 0;
        for (let k = 0; k + 5 < P.length; k += 6) {
          if (P[k + 5] === 2 && Math.min(Math.abs(P[k] - d0), Math.abs(P[k + 2] - d0)) < 4) strips++;
          if (P[k] === P[k + 2] && Math.abs(P[k] - d0) < 6) across++;
        }
        assert.ok(strips >= 1, `${id} e${e.id} crosswalk strips ${strips}`);
        assert.equal(across, 0, `${id} e${e.id} no stop bar`);
      }
    }
  }
  assert.ok(n > 100, `${n} crosswalk ends`);
});
