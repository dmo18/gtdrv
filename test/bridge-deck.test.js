// Q1 (long drive glitches 1 and 2): the drawn bridge decks agree with the
// ground. On every bridge and causeway edge of Downtown and the Beach, at
// each lane point the ground calls road, the street tiles (built as the
// game builds them, scripts/longdrive.mjs meshPass) draw an upward face
// within 8 cm of groundAt: no sea under a lane (the last 60 m of the bridge
// west of the Port Boulevard bridges, Downtown: its piece's middle fell in
// a tile the node line only clipped between two of the points the tile
// lists are made from), no deck missing where the ground is road (the
// inner decks of the MacArthur Causeway fork at Alton Road, Beach), no
// sidewalk drawn over a deck that crosses a street at grade.
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { buildWorld } from '../scripts/collision-sweep.mjs';
import { meshPass } from '../scripts/longdrive.mjs';
import { groundOf } from '../src/world/ground.js';

// The places (within 150 m; the whole sweep of every deck, 2 to 3 min,
// is scripts/longdrive.mjs --mesh): the long drive's two, and the decks
// over a street at grade (SW 1st Street over South River Drive, the
// MacArthur Causeway over Parrot Jungle Trail, South Miami Avenue).
const PLACES = {
  'miami-downtown': [[-180, 105], [-2141, 781], [125, -815], [-1343, 1247]],
  'miami-beach': [[3780, 632]],
};
for (const id of Object.keys(PLACES)) {
  test('bridge decks ' + id + ': drawn under every lane point the ground calls road', async () => {
    const W = buildWorld(id, regionCity(id));
    const city = W.city, G = groundOf(city);
    const samples = [];
    for (const e of city.edges) {
      if (!(e.bridge || e.causeway) || e.ped) continue;
      const a = city.nodes[e.a], rx = -e.uz, rz = e.ux, off = (e.off || 0) + (city.roadGeo.eoff[e.id] || 0);
      const n = Math.max(1, Math.floor(e.length / 4));
      for (let i = 1; i < n; i++) {
        const d = (e.length * i) / n;
        for (const o of [off, off - e.width / 2 + 1.2, off + e.width / 2 - 1.2]) {
          const x = a.x + e.ux * d + rx * o, z = a.z + e.uz * d + rz * o;
          if (!PLACES[id].some(([px, pz]) => Math.hypot(px - x, pz - z) < 150)) continue;
          if (G.surfaceAt(x, z) === 1) samples.push({ x, z, g: G.groundAt(x, z), surf: 1, step: 0, edge: e.id });
        }
      }
    }
    assert.ok(samples.length > 150, 'deck samples ' + samples.length);
    const bad = await meshPass(W, samples);
    assert.deepEqual(bad.slice(0, 5).map((b) => `edge ${b.edge} (${b.x.toFixed(1)}, ${b.z.toFixed(1)}) ${b.dy === null ? 'nothing drawn' : 'dy ' + b.dy}`), [], 'deck lane points with the drawn ground away from the physics');
  });
}
