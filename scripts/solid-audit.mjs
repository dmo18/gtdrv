// Invisible obstacles (campaign 3, Agent 8): the collision world against
// what is drawn, the reverse of scripts/wall-audit.mjs. The built game on
// South Beach is streamed in at a grid of spots STEP m apart (Normal tier);
// at each spot every drawn mesh (shown, with its whole parent chain shown;
// instanced meshes by instance) marks the 0.5 m ground cells where its
// triangles cross 0.25, 0.5, 0.9 or 1.3 m up, the height a car body hits. Every solid
// shape (box, circle, capsule) whose middle is within CHECK m of the spot
// must then have a marked cell over its footprint (grown by GROW m):
// otherwise a car stops against something nobody can see.
// Parked bay cars (tag 'car') are left to the drive check (they are drawn
// by the parked system's field, nearest first, not by the tiles).
// No draw is made: a near tile's arrays are released once on the GPU.
//   node scripts/solid-audit.mjs [--json out.json] [--step 100] [--no-build]
//        [--x0 x --x1 x --z0 z --z1 z]
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { buildGame, serve } from './build.mjs';

let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const STEP = +arg('--step', 100);
const box = ['--x0', '--x1', '--z0', '--z1'].map((k) => (arg(k) === undefined ? null : +arg(k)));
if (!process.argv.includes('--no-build')) await buildGame({ minify: false });
const server = await serve(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/?autostart&map=south-beach`);
await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 240000 });

const spots = await page.evaluate(([STEP, box]) => {
  const g = window.__rw; g.loop.stop();
  // Tiles drawn at the start have given their arrays to the GPU: build again.
  g.cityMesh.userData.stream.reset();
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const b of g.city.buildings) { x0 = Math.min(x0, b.x0); x1 = Math.max(x1, b.x1); z0 = Math.min(z0, b.z0); z1 = Math.max(z1, b.z1); }
  if (box[0] !== null) [x0, x1, z0, z1] = box;
  // A spot only where some solid is near (no empty sea).
  const occ = new Set();
  const c = g.collision;
  const mark = (x, z) => occ.add(Math.round(x / STEP) * 100000 + Math.round(z / STEP));
  for (const s of c.boxes) mark((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2);
  for (const s of c.circles) mark(s.x, s.z);
  for (const s of c.segments) mark((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2);
  const out = [];
  for (let x = Math.ceil(x0 / STEP) * STEP; x <= x1; x += STEP) for (let z = Math.ceil(z0 / STEP) * STEP; z <= z1; z += STEP) {
    if (occ.has(Math.round(x / STEP) * 100000 + Math.round(z / STEP))) out.push([x, z]);
  }
  return out;
}, [STEP, box]);
console.log('spots', spots.length);

const CHECK = STEP / 2 + 2;
const total = {}; const examples = {}; const noArray = {};
const t0 = Date.now();
for (let si = 0; si < spots.length; si++) {
  const [sx, sz] = spots[si];
  const r = await page.evaluate(([sx, sz, CHECK]) => {
    const g = window.__rw;
    const LOW = 0.35, HIGH = 1.6, CELLM = 0.5, GROW = 0.5;
    const W = CHECK + 12, N = Math.ceil((2 * W) / CELLM);
    const grid = new Uint8Array(N * N);
    const ox = sx - W, oz = sz - W;
    const markPt = (x, z) => {
      const i = Math.floor((x - ox) / CELLM), j = Math.floor((z - oz) / CELLM);
      if (i >= 0 && j >= 0 && i < N && j < N) grid[j * N + i] = 1;
    };
    // A segment of a triangle in the band: marked every 0.25 m.
    const markSeg = (ax, az, bx, bz) => {
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.25));
      for (let k = 0; k <= n; k++) markPt(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n);
    };
    // The triangle cut at height Y: a segment across it (or nothing).
    const LEVELS = [0.25, 0.5, 0.9, 1.3];
    const P0 = [0, 0], P1 = [0, 0];
    const cut = (a, b, Y, out) => {
      if ((a[1] - Y) * (b[1] - Y) > 0 || a[1] === b[1]) return false;
      const t = (Y - a[1]) / (b[1] - a[1]);
      out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[2] + (b[2] - a[2]) * t;
      return true;
    };
    const slice = (a, b, c) => {
      for (const Y of LEVELS) {
        let n = 0;
        if (cut(a, b, Y, n ? P1 : P0)) n++;
        if (cut(b, c, Y, n ? P1 : P0)) n++;
        if (n < 2 && cut(c, a, Y, n ? P1 : P0)) n++;
        if (n === 2) markSeg(P0[0], P0[1], P1[0], P1[1]);
        else if (n === 1) markPt(P0[0], P0[1]);
      }
    };
    const A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0];
    const tri = (p, i, e, out) => {
      const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
      out[0] = e[0] * x + e[4] * y + e[8] * z + e[12];
      out[1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      out[2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    };
    const shown = (o) => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
    const M = new Float32Array(16), E = new Float32Array(16);
    const mul = (a, b, out) => { // out = a * b (column major)
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) out[j * 4 + i] = a[i] * b[j * 4] + a[4 + i] * b[j * 4 + 1] + a[8 + i] * b[j * 4 + 2] + a[12 + i] * b[j * 4 + 3];
    };
    // Stream in round the spot (every tile within the near distance), as play would at the spot.
    g.cityMesh.userData.stream.flush({ position: { x: sx, y: 2, z: sz }, isCamera: false });
    g.scene.updateMatrixWorld(true);
    const noArr = {};
    g.scene.traverse((o) => {
      if (!o.isMesh || o.isSkinnedMesh || !shown(o)) return;
      if (o.isBatchedMesh) {
        // Trees (treebatch.js): each live instance's trunk, wherever the
        // batch's per-frame cell culling would draw it.
        const info = o._instanceInfo, m4 = o.matrixWorld.clone();
        for (let i = 0; i < info.length; i++) {
          if (!info[i].active || !info[i].visible) continue;
          o.getMatrixAt(i, m4).premultiply(o.matrixWorld);
          const e = m4.elements;
          for (let q = -1; q <= 1; q++) for (let w = -1; w <= 1; w++) markPt(e[12] + q * 0.3, e[14] + w * 0.3);
        }
        return;
      }
      const nm = (o.parent && o.parent.name ? o.parent.name + '/' : '') + (o.name || 'mesh');
      if (/sky|cloud|rain|sea|water|fx-|cfx-|pools|reflection|glow|lamp-|player|vehicle|lotcars|curbcars|person|crowd|ped/i.test(nm)) return;
      const geo = o.geometry, pa = geo.attributes.position;
      if (!pa) return;
      if (!pa.array) { noArr[nm] = (noArr[nm] || 0) + 1; return; }
      if (!geo.boundingSphere) geo.computeBoundingSphere();
      const p = pa.array, st = pa.isInterleavedBufferAttribute ? null : pa.itemSize;
      if (!st || st !== 3) return;
      const idx = geo.index ? geo.index.array : null;
      if (geo.index && !idx) { noArr[nm] = (noArr[nm] || 0) + 1; return; }
      const nt = idx ? Math.min(idx.length, geo.drawRange.count === Infinity ? idx.length : geo.drawRange.start + geo.drawRange.count) / 3 : pa.count / 3;
      const t0 = idx ? geo.drawRange.start / 3 : 0;
      const nInst = o.isInstancedMesh ? o.count : 1;
      for (let k = 0; k < nInst; k++) {
        let e = o.matrixWorld.elements;
        if (o.isInstancedMesh) { const im = o.instanceMatrix.array; for (let q = 0; q < 16; q++) M[q] = im[k * 16 + q]; mul(o.matrixWorld.elements, M, E); e = E; }
        // Whole mesh (instance) away from the window: skip by its bounding sphere.
        const bs = geo.boundingSphere, cx = e[0] * bs.center.x + e[4] * bs.center.y + e[8] * bs.center.z + e[12];
        const cz = e[2] * bs.center.x + e[6] * bs.center.y + e[10] * bs.center.z + e[14];
        const sc = Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[8], e[9], e[10]));
        if (Math.abs(cx - sx) > W + bs.radius * sc || Math.abs(cz - sz) > W + bs.radius * sc) continue;
        for (let t = t0; t < nt; t++) {
          const a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
          tri(p, a, e, A); tri(p, b, e, B); tri(p, c, e, C);
          const ymin = Math.min(A[1], B[1], C[1]), ymax = Math.max(A[1], B[1], C[1]);
          if (ymax < LOW || ymin > HIGH) continue;
          const xmin = Math.min(A[0], B[0], C[0]), xmax = Math.max(A[0], B[0], C[0]);
          const zmin = Math.min(A[2], B[2], C[2]), zmax = Math.max(A[2], B[2], C[2]);
          if (xmax < ox || xmin > ox + 2 * W || zmax < oz || zmin > oz + 2 * W) continue;
          slice(A, B, C);
        }
      }
    });
    // Shapes near the spot, judged.
    const c = g.collision;
    const covered = (x0, z0, x1, z1) => {
      const i0 = Math.max(0, Math.floor((x0 - GROW - ox) / CELLM)), i1 = Math.min(N - 1, Math.floor((x1 + GROW - ox) / CELLM));
      const j0 = Math.max(0, Math.floor((z0 - GROW - oz) / CELLM)), j1 = Math.min(N - 1, Math.floor((z1 + GROW - oz) / CELLM));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (grid[j * N + i]) return true;
      return false;
    };
    // A point hidden inside drawn walls: drawn cells within ENC m on all
    // four sides (the inner rows of a deep shop front, a yard inside its
    // fence): a car meets the drawn wall first.
    const ENC = 25;
    const enclosed = (x, z) => {
      const i = Math.floor((x - ox) / CELLM), j = Math.floor((z - oz) / CELLM), n = ENC / CELLM;
      if (i < 0 || j < 0 || i >= N || j >= N) return false;
      const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      for (const [di, dj] of dirs) {
        let hit = false;
        for (let k = 0; k <= n && !hit; k++) { const a = i + di * k, b = j + dj * k; if (a < 0 || b < 0 || a >= N || b >= N) break; hit = grid[b * N + a] === 1; }
        if (!hit) return false;
      }
      return true;
    };
    const near = (x, z) => Math.abs(x - sx) <= CHECK && Math.abs(z - sz) <= CHECK;
    const res = {}; const ex = {};
    const judge = (kind, s, mx, mz, ok) => {
      const k = kind + ':' + (s.tag ?? 'none') + (s.h < 1 ? '<1m' : '');
      const R = res[k] || (res[k] = { n: 0, open: 0 });
      R.n++;
      if (!ok && !s.off) { R.open++; const L = ex[k] || (ex[k] = []); if (L.length < 4) L.push([+mx.toFixed(1), +mz.toFixed(1), +(s.h ?? 0).toFixed(1)]); }
    };
    for (const s of c.boxes) {
      if (s.tag === 'car' || s.off) continue;
      const mx = (s.x0 + s.x1) / 2, mz = (s.z0 + s.z1) / 2; if (!near(mx, mz)) continue;
      // Oriented boxes keep an axis-aligned bound in x0..z1 (shape.js).
      judge('box', s, mx, mz, covered(s.x0, s.z0, s.x1, s.z1) || enclosed(mx, mz));
    }
    for (const s of c.circles) {
      if (s.off || !near(s.x, s.z)) continue;
      judge('circle', s, s.x, s.z, covered(s.x - s.r, s.z - s.r, s.x + s.r, s.z + s.r) || enclosed(s.x, s.z));
    }
    for (const s of c.segments) {
      if (s.off) continue;
      const mx = (s.x0 + s.x1) / 2, mz = (s.z0 + s.z1) / 2; if (!near(mx, mz)) continue;
      // Every 2 m of the capsule must have something drawn.
      const n = Math.max(1, Math.ceil(Math.hypot(s.x1 - s.x0, s.z1 - s.z0) / 2));
      let ok = true;
      for (let k = 0; k <= n && ok; k++) { const x = s.x0 + ((s.x1 - s.x0) * k) / n, z = s.z0 + ((s.z1 - s.z0) * k) / n; ok = covered(x - s.r, z - s.r, x + s.r, z + s.r) || enclosed(x, z); }
      judge('segment', s, mx, mz, ok);
    }
    return { res, ex, noArr };
  }, [sx, sz, CHECK]);
  for (const [k, v] of Object.entries(r.res)) { const T = total[k] || (total[k] = { n: 0, open: 0 }); T.n += v.n; T.open += v.open; }
  for (const [k, v] of Object.entries(r.ex)) { const L = examples[k] || (examples[k] = []); for (const e of v) if (L.length < 8) L.push(e); }
  for (const [k, v] of Object.entries(r.noArr)) noArray[k] = (noArray[k] || 0) + v;
  if (si % 20 === 19) console.log(`${si + 1}/${spots.length} spots, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
const rows = Object.entries(total).sort((a, b) => b[1].open - a[1].open).map(([k, v]) => ({ kind: k, shapes: v.n, invisible: v.open, share: +(v.open / v.n).toFixed(3), examples: examples[k] || [] }));
for (const r of rows) console.log(JSON.stringify(r));
console.log('meshes without arrays (not judged):', JSON.stringify(noArray));
const open = rows.reduce((s, r) => s + r.invisible, 0);
const jsonOut = arg('--json');
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ spots: spots.length, step: STEP, rows, noArray, errors }, null, 1));
console.log(`solid shapes with nothing drawn: ${open} of ${rows.reduce((s, r) => s + r.shapes, 0)}; page errors ${errors.length}`);
await browser.close();
process.exit(0);
