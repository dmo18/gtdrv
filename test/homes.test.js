// The real houses from the public laser scan (docs/REAL_BUILDINGS.md "The
// laser scan"): the packed table, what is drawn against what is solid, the
// fronts with their garages and driveways, and what a house may cost.
import test from 'node:test';
import assert from 'node:assert/strict';
import { homeTable, homesOf, homeFront, wingSides, openRuns, isHome, HOME_WEST, FLAT, GABLE_V } from '../src/world/homes.js';
import { drawHome, drawHomeFar } from '../src/render/homemesh.js';
import { clearWalkways, dressLot } from '../src/world/lots.js';
import { createCollisionWorld, fillCollision } from '../src/world/collision.js';
import { packRecord, USE_HOUSE, USE_HOTEL, USE_CONDO } from '../src/world/buildlook.js';
import { regionCity } from './regionfixture.js';

const city = regionCity('south-beach');
const homes = homesOf(city);

// A builder that only counts triangles and the lowest and highest point.
function counter() {
  const c = { tris: 0, hi: -Infinity };
  const see = (...ys) => { for (const y of ys) { assert.ok(Number.isFinite(y)); c.hi = Math.max(c.hi, y); } };
  c.B = {
    tri: (ax, ay, az, bx, by, bz, cx, cy) => { c.tris++; see(ay, by, cy); },
    quad: (ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy) => { c.tris += 2; see(ay, by, cy, dy); },
    quadUv: (ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy) => { c.tris += 2; see(ay, by, cy, dy); },
    wall: (x0, z0, x1, z1, y0, y1) => { c.tris += 2; see(y0, y1); },
    at() { return this; },
  };
  return c;
}
const R = new Proxy({}, { get: () => ({ u0: 0, v0: 0, u1: 1, v1: 1 }) });

test('the table reads back whole: every wing has a size, a wall height and a known roof', () => {
  const T = homeTable();
  assert.ok(T.size > 1700, `${T.size} houses`);
  let wings = 0, gone = 0;
  for (const [fp, H] of T) {
    if (!H.wings.length) { gone++; continue; } // bare ground in the scan
    assert.ok(fp >= 0 && H.a >= 0 && H.a < Math.PI / 2 && Math.abs(H.x) < 9000 && Math.abs(H.z) < 9000, String(fp));
    for (const w of H.wings) {
      wings++;
      assert.ok(w.u1 > w.u0 && w.v1 > w.v0 && w.eave >= 2 && w.eave <= 13.5 && w.rise >= 0 && w.rise < 9, `${fp} ${JSON.stringify(w)}`);
      assert.ok(w.roof >= FLAT && w.roof <= GABLE_V);
    }
  }
  assert.ok(gone > 0 && gone < T.size * 0.03, `${gone} torn down`);
  assert.ok(wings / T.size > 2, 'houses are more than one box');
});

test('a house stands where its map outline does', () => {
  let far = 0;
  for (const H of homes.list) if (H.real && Math.hypot(H.cx - (H.b.x0 + H.b.x1) / 2, H.cz - (H.b.z0 + H.b.z1) / 2) > 25) far++;
  assert.ok(far <= homes.list.length * 0.002, `${far} houses away from their outline`);
});

test('no house reaches into a road, over its sidewalk or a roadside parking spot', () => {
  for (const c of [city, regionCity('miami-beach')]) {
    for (const H of homesOf(c).list) {
      if (!H.real) continue;
      for (const w of H.wings) {
        for (const s of wingSides(w)) {
          for (let a = 0; a <= s.L; a += 1) {
            const u = s.u + s.tu * a + s.nu * 1.3, v = s.v + s.tv * a + s.nv * 1.3;
            assert.ok(!c.onRoad(H.x + u * H.ca - v * H.sa, H.z + u * H.sa + v * H.ca), `${H.fp} at a road`);
          }
        }
      }
    }
    for (const p of c.parkingSpots) {
      for (const H of homesOf(c).list) {
        if (Math.abs(H.cx - p.x) > 60 || Math.abs(H.cz - p.z) > 60) continue;
        const u = (p.x - H.x) * H.ca + (p.z - H.z) * H.sa, v = -(p.x - H.x) * H.sa + (p.z - H.z) * H.ca;
        for (const w of H.wings) assert.ok(u < w.u0 - 1.2 || u > w.u1 + 1.2 || v < w.v0 - 1.2 || v > w.v1 + 1.2, `${H.fp} on the parking spot ${p.x}, ${p.z}`);
      }
    }
  }
});

test('the house rule: houses, small low flats and unrecorded ones; never hotels, towers or the mainland', () => {
  assert.ok(isHome({ r: packRecord(USE_HOUSE, 2, 1930) }, 8, 900));
  assert.ok(isHome({ r: packRecord(USE_CONDO, 2, 1940) }, 7, 300));
  assert.ok(isHome(null, 5, 100));
  assert.ok(!isHome({ r: packRecord(USE_CONDO, 2, 1940) }, 7, 900));
  assert.ok(!isHome({ r: packRecord(USE_HOTEL, 2, 1940) }, 7, 300));
  assert.ok(!isHome({ r: packRecord(USE_HOUSE, 9, 1990) }, 30, 300));
  for (const b of homes.skip) assert.ok(b.x0 >= HOME_WEST && !b.landmark);
});

test('one house costs little, near and far, and no roof stands taller than its scan', () => {
  let near = 0, far = 0, n = 0, worst = 0;
  for (let k = 0; k < homes.list.length; k += 7) {
    const H = homes.list[k], c = counter(), f = counter();
    drawHome({ city, R, plain: c.B, detail: c.B, roofing: c.B }, H);
    drawHomeFar(f.B, f.B, city, H, 0);
    const top = Math.max(...H.wings.map((w) => w.eave + w.rise));
    assert.ok(c.hi <= top + 0.6 && f.hi <= top + 0.1, `${H.fp}: ${c.hi} over ${top}`);
    near += c.tris; far += f.tris; n++;
    worst = Math.max(worst, c.tris / H.wings.length);
  }
  assert.ok(near / n < 260, `${(near / n).toFixed(0)} triangles a house near`);
  assert.ok(far / n < 45, `${(far / n).toFixed(0)} triangles a house far`);
  assert.ok(worst < 420, `${worst.toFixed(0)} triangles in one wing`);
});

test('what is drawn is what is solid: the turned walls stop a car, the corners of the old square boxes do not', () => {
  const world = createCollisionWorld();
  fillCollision(city, world);
  const near = homes.list.filter((q) => q.real && q.cx > 3900 && q.cz < -1800);
  let walls = 0, open = 0, corners = 0, free = 0;
  for (let k = 0; k < near.length; k += 9) {
    const H = near[k];
    const over = (x, z, m) => near.some((q) => {
      const u = (x - q.x) * q.ca + (z - q.z) * q.sa, v = -(x - q.x) * q.sa + (z - q.z) * q.ca;
      return q.wings.some((w) => u > w.u0 - m && u < w.u1 + m && v > w.v0 - m && v < w.v1 + m);
    });
    for (const w of H.wings) {
      for (const s of wingSides(w)) {
        for (const [a0, a1, y0] of openRuns(H, w, s)) {
          if (y0) continue;
          for (let a = a0 + 0.4; a < a1 - 0.4; a += 1) {
            const u = s.u + s.tu * a - s.nu * 0.25, v = s.v + s.tv * a - s.nv * 0.25;
            walls++;
            if (world.heightAt(H.x + u * H.ca - v * H.sa, H.z + u * H.sa + v * H.ca) < 2) open++;
          }
        }
      }
    }
    const b = H.b;
    for (const [x, z] of [[b.x0 + 0.3, b.z0 + 0.3], [b.x1 - 0.3, b.z0 + 0.3], [b.x0 + 0.3, b.z1 - 0.3], [b.x1 - 0.3, b.z1 - 0.3]]) {
      if (over(x, z, 0.5)) continue;
      corners++;
      if (world.heightAt(x, z) < 2.6) free++;
    }
  }
  assert.ok(walls > 3000);
  assert.equal(open, 0, `${open} of ${walls} wall points let a car through`);
  assert.ok(corners > 20 && free > corners * 0.9, `${free} of ${corners} old box corners are open ground`);
});

test('most houses have a garage to the street, and nothing stands on its driveway', () => {
  const some = homes.list.filter((H) => H.real && H.x > 4000 && H.z < -1800);
  const withG = some.filter((H) => homeFront(city, H).garage);
  assert.ok(withG.length > some.length * 0.5, `${withG.length} of ${some.length}`);
  for (let k = 0; k < withG.length; k += 40) {
    const H = withG[k], g = H.front.garage, s = g.side;
    for (const lot of city.lots) {
      if (lot.x1 < H.cx - 40 || lot.x0 > H.cx + 40 || lot.z1 < H.cz - 40 || lot.z0 > H.cz + 40) continue;
      for (const f of clearWalkways(city, lot, dressLot(city, lot, []))) {
        if (!f.solid || f.kind === 'bay') continue;
        for (let t = -(f.l || 0) / 2; t <= (f.l || 0) / 2; t += 0.5) {
          const dx = f.x + Math.cos(f.heading || 0) * t - H.x, dz = f.z + Math.sin(f.heading || 0) * t - H.z;
          const u = dx * H.ca + dz * H.sa - s.u, v = -dx * H.sa + dz * H.ca - s.v;
          const along = u * s.tu + v * s.tv, o = u * s.nu + v * s.nv;
          assert.ok(!(Math.abs(along - g.at) < g.w / 2 && o > 0 && o < H.front.reach), `${f.kind} on the driveway of ${H.fp}`);
        }
      }
    }
  }
});
