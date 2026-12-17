// What a draw fills in the lazy collision cells (the chase camera's rays, the
// city stream's warm-up of a tile's lots) must not change a game answer: draws
// come as fast as the machine allows. 0.58 getaway chase: a traffic spawn's
// "is that spot in sight" look (lineClearTry) counted cells the stream had
// filled during a draw, and two runs of the same inputs parted. The sight
// look and warmLine go by the cells the simulation itself has used.
// Pure: no three.js, no DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { regionFor } from '../src/world/regions.js';
import { createCollisionWorld, fillCollision, attachLotCollision } from '../src/world/collision.js';
import { createRng } from '../src/core/rng.js';

const data = JSON.parse(fs.readFileSync(new URL('../src/world/data/south-beach.json', import.meta.url), 'utf8'));
const city = createMiamiCity(data, { region: regionFor('south-beach') });
function world() {
  const collision = createCollisionWorld();
  fillCollision(city, collision);
  attachLotCollision(city, collision);
  if (collision.landmarkLayer) collision.landmarkLayer.warm();
  return collision;
}
const ns = new Set();
for (const e of city.edges) if (e.name === 'Collins Avenue') { ns.add(e.a); ns.add(e.b); }
const nodes = [...ns].map((i) => city.nodes[i]);

test('a draw filling collision cells changes no sight answer and no warmLine count', () => {
  const plain = world(), drawn = world();
  const rng = createRng(29), drawRng = createRng(5);
  const answers = [[], []];
  let unknown = 0;
  for (let k = 0; k < 160; k++) {
    const n = nodes[rng.int(0, nodes.length - 1)];
    const a = rng.next() * Math.PI * 2, r = 90 + rng.next() * 130;
    const x0 = n.x, z0 = n.z, x1 = x0 + Math.cos(a) * r, z1 = z0 + Math.sin(a) * r;
    // A draw on one world only: camera rays and a tile's lot warm-up near the line.
    drawn.setDrawing(true);
    for (let q = 0; q < 6; q++) {
      const da = drawRng.next() * Math.PI * 2;
      drawn.raycast(x0, z0, Math.cos(da), Math.sin(da), 60 + drawRng.next() * 120);
    }
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    drawn.lotLayer.prepare(mx - 40, mz - 40, mx + 40, mz + 40);
    drawn.setDrawing(false);
    for (const [i, col] of [plain, drawn].entries()) {
      const t = col.lineClearTry(x0, z0, x1, z1);
      if (i === 0 && t < 0) unknown++;
      const warmed = [];
      for (let s = 0; s < 3; s++) warmed.push(col.warmLine(x0, z0, x1, z1, 2));
      answers[i].push(t, ...warmed, col.lineClearTry(x0, z0, x1, z1));
      // A step's own physics near the start (a car resolving against the cells there).
      col.resolveCircle(x0, z0, 1.2);
    }
  }
  assert.ok(unknown > 10, `${unknown} lines over cells not used yet`);
  assert.deepEqual(answers[1], answers[0]);
});
