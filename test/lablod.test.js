import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clusterLod, lodTris } from '../src/render/lablod.js';

// A dense box-ish grid: two classes (paint top, glass band) plus a lamp part.
function sheet(nx, ny, cls, y0) {
  const pos = [], nor = [], col = [], k = [], idx = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const a = (i / nx) * Math.PI * 2;
    pos.push(Math.cos(a) * 2, y0 + j / ny, Math.sin(a) * 0.9);
    nor.push(Math.cos(a), 0, Math.sin(a)); col.push(1, 1, 1); k.push(cls);
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const v = j * (nx + 1) + i;
    idx.push(v, v + nx + 1, v + 1, v + 1, v + nx + 1, v + nx + 2);
  }
  return { position: Float32Array.from(pos), normal: Float32Array.from(nor), color: Float32Array.from(col), cls: Float32Array.from(k), index: Uint32Array.from(idx) };
}

test('clusterLod reaches its triangle band, keeps classes and is deterministic', () => {
  const parts = [sheet(240, 30, 0, 0), sheet(240, 10, 4, 1.02), { ...sheet(40, 4, 0, 0.2), lamps: true }];
  const a = clusterLod(parts, 1200), b = clusterLod(parts, 1200);
  const t = lodTris(a);
  assert.ok(t >= 1200 * 0.7 && t <= 1200 * 1.3, `tris ${t}`);
  assert.deepEqual(Array.from(a.index), Array.from(b.index));
  const cls = new Set(a.cls);
  assert.ok(cls.has(0) && cls.has(4) && cls.has(8), [...cls].join());
  for (let i = 0; i < a.normal.length; i += 3) assert.ok(Math.abs(Math.hypot(a.normal[i], a.normal[i + 1], a.normal[i + 2]) - 1) < 1e-3);
  for (let i = 0; i < a.index.length; i++) assert.ok(a.index[i] < a.cls.length);
});

test('clusterLod places copies (wheels) and mirrors the flipped ones', () => {
  const w = sheet(8, 2, 5, 0);
  const m = clusterLod([{ ...w, at: [{ x: 1, y: 0, z: 1 }, { x: 1, y: 0, z: -1, flip: true }] }], 1e6);
  let minZ = Infinity, maxZ = -Infinity;
  for (let i = 2; i < m.position.length; i += 3) { minZ = Math.min(minZ, m.position[i]); maxZ = Math.max(maxZ, m.position[i]); }
  assert.ok(minZ < -1.8 && maxZ > 1.8);
});
