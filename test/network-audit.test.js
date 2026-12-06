// Q1 (long drive glitches): the drivable network is closed under the
// one-way rules and its bridge decks are road where they are driven.
// - Every node with a legal way in and none out (a one-way sink), per
//   region: at the crop line (a region's sea edge or the data box's own
//   edge) one is a region exit only when no inbound half of the same road
//   ends near it (world/miami.js crossCropPairs joins those); inside the
//   region the ones left are the pinned ends of flyovers the flat world
//   leaves out (each over PRUNE_MAX m of road back to a way on).
// - The three traps the long drive found have a way out now.
// - Every lane point of every bridge and causeway edge is road in the
//   ground (world/ground.js surfaceAt), inner decks of a junction too.
import test from 'node:test';
import assert from 'node:assert/strict';
import { REGION_IDS, regionCity } from './regionfixture.js';
import { canDrive } from '../src/world/citygen.js';
import { groundOf } from '../src/world/ground.js';
import { CROSS_MAX } from '../src/world/miami.js';
import { shortStreet } from '../src/core/route.js';
import { placeEvents, mainLegalEdges } from '../src/world/eventspots.js';

const ON = 4; // m from the crop line: a crop end
// Inside a region, the sinks left (each the end of a one-way that ran on
// as a flyover the flat world drops, over 250 m back to a way on).
const INNER_LEFT = {
  'miami-beach': ['Julia Tuttle Causeway', 'motorway_link'],
  'miami-downtown': ['Port Boulevard', 'MacArthur Causeway'],
  'miami-north': [],
  'miami-west': [],
  'miami-south': [],
  // A1c: the South Beach slice, measured: no sink inside.
  'south-beach': [],
};
// (A1c) The South Beach slice had no bridge or causeway: nothing to check.
// (2026-12-06: grown north to 46th Street it has the bridges over Collins
// Canal and Indian Creek, so it is checked as the big regions are.)
const NO_BRIDGES = new Set([]);

export function oneWaySinks(city) {
  const c = city.crop;
  const out = { crop: [], inner: [], sources: [] };
  for (const n of city.nodes) {
    if (!n.edges.length) continue;
    let inn = 0, outs = 0;
    for (const id of n.edges) {
      const e = city.edges[id];
      if (canDrive(e, n.id)) outs++;
      if (canDrive(e, e.a === n.id ? e.b : e.a)) inn++;
    }
    const onCrop = Math.abs(n.x - c.x0) < ON || Math.abs(n.x - c.x1) < ON || Math.abs(n.z - c.z0) < ON || Math.abs(n.z - c.z1) < ON;
    const name = city.edges[n.edges[0]].name || city.edges[n.edges[0]].cls;
    if (inn && !outs) (onCrop ? out.crop : out.inner).push({ id: n.id, x: n.x, z: n.z, name });
    else if (outs && !inn && onCrop) out.sources.push({ id: n.id, x: n.x, z: n.z, name });
  }
  return out;
}

for (const id of REGION_IDS) {
  test('network audit ' + id + ': no one-way sink but the region exits and the pinned flyover ends', () => {
    const city = regionCity(id);
    const s = oneWaySinks(city);
    // (Reported per region, as the package asks.)
    console.log(`${id}: one-way sinks at the crop ${s.crop.length} (region exits), inside ${s.inner.length}${s.inner.length ? ': ' + s.inner.map((n) => `${n.name} (${n.x.toFixed(0)}, ${n.z.toFixed(0)})`).join(', ') : ''}`);
    assert.deepEqual(s.inner.map((n) => n.name).sort(), INNER_LEFT[id].slice().sort(), 'one-way sinks inside the region');
    // A crop sink with the inbound half of its road ending on the same side within CROSS_MAX m: not joined.
    const names = (nid) => city.nodes[nid].edges.map((k) => city.edges[k].name).filter(Boolean);
    const same = (a, b) => { const p = names(a.id), q = names(b.id); return !p.length || !q.length || p.some((x) => q.includes(x)); };
    // (Not a hairpin, a turn over 120 degrees onto or off the join, where
    // the cut halves cross: those stay region edge dead ends.)
    const hairpin = (a, b) => {
      const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz);
      return city.nodes[a.id].edges.some((k) => { const e = city.edges[k]; return e.b === a.id && (e.ux * dx + e.uz * dz) / L < -0.5; })
        || city.nodes[b.id].edges.some((k) => { const e = city.edges[k]; return e.a === b.id && (e.ux * dx + e.uz * dz) / L < -0.5; });
    };
    const unjoined = s.crop.filter((a) => s.sources.some((b) => same(a, b) && Math.hypot(a.x - b.x, a.z - b.z) < CROSS_MAX && (Math.abs(a.x - b.x) < ON || Math.abs(a.z - b.z) < ON) && !hairpin(a, b)));
    assert.deepEqual(unjoined.map((n) => `${n.name} (${n.x.toFixed(0)}, ${n.z.toFixed(0)})`), [], 'crop ends of a divided road not joined to the other half');
  });
}

// The traps of the long drive (docs/LONGDRIVE.md, road helpers 3 and 4).
// (The Rickenbacker Causeway outbound at the box edge, South (440.9,
// 3851.0), is a hairpin and stays a region edge dead end that traffic
// keeps out of: see docs/STATUS.md "Q1".)
const TRAPS = [
  ['miami-beach', 4209.5, -3851.0, 'North Bay Road at the box edge'],
  ['miami-north', 1500.0, -3390.9, 'Julia Tuttle Causeway eastbound at the crop'],
  ['miami-beach', 4520.8, -1651.2, '19th Street at the Convention Center service loop'],
];
test('network audit: the long drive one-way traps have a way out', () => {
  for (const [id, x, z, what] of TRAPS) {
    const city = regionCity(id);
    let n = null, bd = 3;
    for (const m of city.nodes) { const d = Math.hypot(m.x - x, m.z - z); if (d < bd && m.edges.length) { bd = d; n = m; } }
    assert.ok(n, what + ': node found');
    assert.ok(n.edges.some((k) => canDrive(city.edges[k], n.id)), what + ': a legal way out of node ' + n.id);
  }
});

for (const id of REGION_IDS) {
  test('network audit ' + id + ': every bridge and causeway lane point is road in the ground', () => {
    const city = regionCity(id);
    const G = groundOf(city);
    const bad = [];
    let n = 0;
    for (const e of city.edges) {
      if (!(e.bridge || e.causeway) || e.ped) continue;
      const a = city.nodes[e.a], rx = -e.uz, rz = e.ux;
      const off = (e.off || 0) + (city.roadGeo && city.roadGeo.eoff ? city.roadGeo.eoff[e.id] || 0 : 0);
      const k = Math.max(1, Math.floor(e.length / 2));
      for (let i = 1; i < k; i++) {
        const d = (e.length * i) / k;
        for (const o of [off, off - e.width / 2 + 1.2, off + e.width / 2 - 1.2]) {
          n++;
          const x = a.x + e.ux * d + rx * o, zz = a.z + e.uz * d + rz * o;
          if (G.surfaceAt(x, zz) !== 1) bad.push(`${e.id} ${e.name || e.cls} (${x.toFixed(1)}, ${zz.toFixed(1)})`);
        }
      }
    }
    if (NO_BRIDGES.has(id)) assert.equal(n, 0, 'the slice has no bridge lane points');
    else assert.ok(n > 300, 'lane points checked ' + n);
    assert.deepEqual(bad.slice(0, 5), [], 'bridge lane points not road');
  });
}

// 0.15 review M1: an event gate sits only on roads the legal network reaches
// (the main strongly connected set), so the GPS and the player can get to it.
for (const id of REGION_IDS) {
  test('network audit ' + id + ': every event gate is on the main legal strongly connected set', () => {
    const city = regionCity(id);
    const main = mainLegalEdges(city);
    assert.ok(main.reduce((a, b) => a + b, 0) > city.edges.length / 2, 'the main set is most of the network');
    const evs = placeEvents(city);
    assert.ok(evs.length > 0);
    for (const ev of evs) {
      // the edge the gate stands on: the nearest strip center line along the gate's heading
      let best = null, bd = Infinity;
      for (const e of city.edges) {
        if (!e.name || shortStreet(e.name) !== ev.street) continue;
        if (Math.abs(e.ux * ev.dx + e.uz * ev.dz) < 0.9) continue;
        const a = city.nodes[e.a], o = e.off || 0;
        const t = Math.max(0, Math.min(e.length, (ev.x - a.x) * e.ux + (ev.z - a.z) * e.uz));
        const d = Math.hypot(a.x + e.ux * t - e.uz * o - ev.x, a.z + e.uz * t + e.ux * o - ev.z);
        if (d < bd) { bd = d; best = e; }
      }
      assert.ok(best && bd < 8, ev.id + ' has no edge under it');
      assert.equal(main[best.id], 1, ev.id + ' (' + ev.street + ') is on an edge outside the main legal set');
    }
  });
}
