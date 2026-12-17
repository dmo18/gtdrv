// The Ocean Drive street fronts (world/sbfronts.js) are solid (0.58
// playtest P0: "the player can drive through buildings"). Each front is a
// drawn face laid up to a few meters in front of its building's boxes; only
// the boxes collided, so a car drove through the face into the room behind.
// world/collision.js fillFrontCollision fills the face's volume. Every
// front: the volume is solid, and a car driven straight at the face (slow,
// fast and at 80 m/s) and at an angle never gets 0.6 m behind it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { attachExplore } from '../src/world/adventures.js';
import { planFronts } from '../src/world/sbfronts.js';
import { createCollisionWorld, fillCollision, attachLotCollision } from '../src/world/collision.js';
import { createVehicle, stepVehicle } from '../src/entities/vehicle.js';

const data = JSON.parse(fs.readFileSync(new URL('../src/world/data/south-beach.json', import.meta.url), 'utf8'));
const city = createMiamiCity(data, { region: 'south-beach' });
attachExplore(city);
city.fronts = planFronts(city);
const collision = createCollisionWorld();
fillCollision(city, collision);
attachLotCollision(city, collision);
const world = { collision, waterCollision: createCollisionWorld(), city, time: 0, crafts: null };

test('South Beach has Ocean Drive fronts to check', () => {
  assert.ok(city.fronts.length >= 20, `${city.fronts.length} fronts`);
});

test('every street front is solid through its depth', () => {
  const holes = [];
  for (const f of city.fronts) {
    for (let a = 0.4; a < f.w - 0.3; a += 1) {
      for (const o of [-0.3, -f.depth / 2, -f.depth + 0.3]) {
        const x = f.ox + f.tx * a + f.nx * o, z = f.oz + f.tz * a + f.nz * o;
        if (!collision.resolveCircle(x, z, 0.2, 0.5).hit) holes.push([f.id, +x.toFixed(1), +z.toFixed(1)]);
      }
    }
  }
  assert.deepEqual(holes.slice(0, 10), [], `${holes.length} open points behind the faces`);
});

test('a car driven at every street front stops at its face (slow, fast, 80 m/s, angled)', () => {
  const through = [];
  const CTL = { steer: 0, throttle: 1, brake: 0 };
  for (const f of city.fronts) {
    for (const u of [8, 30, 80]) {
      for (const ang of [0, 0.5, -0.5]) {
        // From the curb side, straight in (heading -n) or angled.
        const a = f.w / 2, hd = Math.atan2(-f.nz, -f.nx) + ang;
        const back = 6 + u * 0.05;
        const x = f.ox + f.tx * a + f.nx * back - Math.cos(hd) * 0, z = f.oz + f.tz * a + f.nz * back;
        if (collision.resolveCircle(x, z, 1.2, 0.5).hit) continue;
        const v = createVehicle('sedan', x, z, hd);
        v.vx = Math.cos(hd) * u; v.vz = Math.sin(hd) * u;
        let worst = -Infinity;
        for (let k = 0; k < 90; k++) {
          stepVehicle(v, CTL, 1 / 60, world);
          // How far behind the face (n < 0) the car's middle went, within the face's span.
          const ta = (v.x - f.ox) * f.tx + (v.z - f.oz) * f.tz, n = (v.x - f.ox) * f.nx + (v.z - f.oz) * f.nz;
          if (ta > 0.5 && ta < f.w - 0.5) worst = Math.max(worst, -n);
        }
        if (worst > 0.6) through.push({ front: f.id, u, ang, behind: +worst.toFixed(2) });
      }
    }
  }
  assert.deepEqual(through.slice(0, 10), [], `${through.length} drives went through a front`);
});
