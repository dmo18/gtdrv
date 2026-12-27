// The real walls (world/facades.js, docs/REAL_BUILDINGS.md "The walls").
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { FACADE_CODES, SIDE_CODES } from '../src/world/facades.gen.js';
import { facadeCount, facadeOf, layoutOf, layoutAt, layoutCount, ATLAS, ATLAS_W, atlasH, paintLayouts } from '../src/world/facades.js';

const city = createMiamiCity(JSON.parse(readFileSync(new URL('../src/world/data/miami.json', import.meta.url), 'utf8')));
const boxes = new Map();
for (const b of city.buildings) if (b.fp >= 0) (boxes.get(b.fp) || boxes.set(b.fp, []).get(b.fp)).push(b);

test('every measured wall belongs to a building of the map', () => {
  // (A number that outgrew its place in the code once moved every reading to another building.)
  let known = 0, sides = 0, off = 0;
  for (const [fp, bs] of boxes) {
    if (facadeOf(fp)) known++;
    for (const m of [1, 2, 4, 8]) {
      const row = layoutOf(fp, m);
      if (row < 0) continue;
      sides++;
      const l = layoutAt(row), z = m > 2;
      const lo = Math.min(...bs.map((b) => (z ? b.z0 : b.x0))), hi = Math.max(...bs.map((b) => (z ? b.z1 : b.x1)));
      if (Math.min(hi, l.lo + l.w) - Math.max(lo, l.lo) < 0.5 * (hi - lo)) off++;
    }
  }
  assert.ok(known > 0.97 * facadeCount(), `${known} of ${facadeCount()} readings find their building`);
  assert.ok(sides > 0.97 * layoutCount(), `${sides} of ${layoutCount()} window layouts find their building`);
  assert.ok(off < 0.03 * sides, `${off} of ${sides} layouts lie along another wall`);
});

test('windows are windows: on their wall, of a believable size', () => {
  for (let r = 0; r < layoutCount(); r++) {
    const l = layoutAt(r);
    assert.ok(l.w > 3 && l.w < 400 && l.s0 < l.s1 && l.s1 <= l.w + 0.01);
    for (let k = 0; k < l.wins.length; k += 4) {
      const [x, top, wide, high] = l.wins.slice(k, k + 4);
      assert.ok(x >= 0 && x + wide < l.w + 1.5 && top >= 0 && wide > 0 && high > 0.3 && high < 9.1, `${x} ${top} ${wide} ${high} on ${l.w}`);
    }
  }
});

test('the sheet holds every layout apart, within a phone texture', () => {
  assert.ok(atlasH() <= 4096, `${atlasH()} rows`);
  const d = paintLayouts(atlasH());
  const taken = new Uint8Array(ATLAS_W * atlasH());
  for (let r = 0; r < layoutCount(); r++) {
    const l = layoutAt(r);
    const w = Math.ceil(l.w * ATLAS), h = Math.ceil(l.h * ATLAS);
    assert.ok(l.u + w <= ATLAS_W && l.v + h <= atlasH());
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const at = (l.v + y) * ATLAS_W + l.u + x; assert.equal(taken[at], 0); taken[at] = 1; }
    // Its first window is glass on the sheet, and the texel row above the roof line is wall.
    if (l.wins.length) {
      const at = 2 * (Math.floor(l.v + (l.wins[1] + l.wins[3] / 2) * ATLAS) * ATLAS_W + Math.floor(l.u + (l.wins[0] + l.wins[2] / 2) * ATLAS));
      assert.ok(d[at] > 60 && d[at + 1] > 60);
    }
  }
});

test('the walls stay small in the download', () => {
  assert.ok(FACADE_CODES.length + SIDE_CODES.length < 500_000);
});
