// Drawn floors against the ground (D 2026-12-31: "solid surfaces are not
// solid... the dock sinks if you drive over it"). The third of the solid
// audits: scripts/wall-audit.mjs asks whether a drawn wall stops a car,
// scripts/solid-audit.mjs whether a solid has something drawn, this one
// whether a drawn floor carries what stands on it.
// The built game on South Beach is streamed in at a grid of spots STEP m
// apart; at each spot every drawn mesh marks, in 0.5 m ground cells, the
// highest face that looks up (a deck, a step, a plinth, a platform) between
// LOW and HIGH m. A cell is open when that face is more than SINK m above
// the ground the game stands a car on there (city.groundAt, and for a person
// the walkable landmark surfaces) and no solid shape stands in it at that
// height: a wheel or a foot goes down into what is drawn. Patches of at
// least AREA square m are counted by mesh group, with examples.
// A second table ("body" groups): a drawn thing at a car's body height (crossing
// 0.5 and 0.9 m up, not plant green, not see-through) where a car's corner
// meets no solid: a car drives into what is drawn (the lifeguard tower's ramp).
// Judged against a kept record of open area (see the end): never more.
//   node scripts/floor-audit.mjs [--json out.json] [--step 100] [--no-build] [--write-baseline]
//        [--x0 x --x1 x --z0 z --z1 z] [--map x,z]
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { buildGame, serve } from './build.mjs';

let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const STEP = +arg('--step', 100);
const MAP = arg('--map') ? arg('--map').split(',').map(Number) : null;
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
  g.cityMesh.userData.stream.reset();
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const b of g.city.buildings) { x0 = Math.min(x0, b.x0); x1 = Math.max(x1, b.x1); z0 = Math.min(z0, b.z0); z1 = Math.max(z1, b.z1); }
  for (const p of g.city.piers || []) { x0 = Math.min(x0, p.x0); x1 = Math.max(x1, p.x1); z0 = Math.min(z0, p.z0); z1 = Math.max(z1, p.z1); }
  if (box[0] !== null) [x0, x1, z0, z1] = box;
  const out = [];
  for (let x = Math.floor(x0 / STEP) * STEP; x <= x1 + STEP; x += STEP) for (let z = Math.floor(z0 / STEP) * STEP; z <= z1 + STEP; z += STEP) out.push([x, z]);
  return out;
}, [STEP, box]);
console.log('spots', spots.length);

const total = {}; const examples = {};
const t0 = Date.now();
for (let si = 0; si < spots.length; si++) {
  const [sx, sz] = spots[si];
  const r = await page.evaluate(([sx, sz, STEP, MAP]) => {
    const g = window.__rw;
    const LOW = 0.12, HIGH = 1.5, SINK = 0.12, CELLM = 0.5, AREA = 3, BODY_CELLS = 5;
    const W = STEP / 2 + 6, N = Math.ceil((2 * W) / CELLM);
    const top = new Float32Array(N * N), who = new Int16Array(N * N).fill(-1);
    const names = [];
    // Bodies: cells where something drawn crosses 0.5 m and 0.9 m up (what a car's body meets).
    const b5 = new Uint8Array(N * N), b9 = new Uint8Array(N * N), bwho = new Int16Array(N * N).fill(-1);
    const P0 = [0, 0], P1 = [0, 0];
    const cutAt = (a, b, Y, out) => {
      if ((a[1] - Y) * (b[1] - Y) > 0 || a[1] === b[1]) return false;
      const t = (Y - a[1]) / (b[1] - a[1]);
      out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[2] + (b[2] - a[2]) * t;
      return true;
    };
    const slice = (Y, grid, id) => {
      let n = 0;
      if (cutAt(A, B, Y, n ? P1 : P0)) n++;
      if (cutAt(B, C, Y, n ? P1 : P0)) n++;
      if (n < 2 && cutAt(C, A, Y, n ? P1 : P0)) n++;
      if (n < 2) return;
      const m = Math.max(1, Math.ceil(Math.hypot(P1[0] - P0[0], P1[1] - P0[1]) / 0.25));
      for (let k = 0; k <= m; k++) {
        const i = Math.floor((P0[0] + ((P1[0] - P0[0]) * k) / m - ox) / CELLM), j = Math.floor((P0[1] + ((P1[1] - P0[1]) * k) / m - oz) / CELLM);
        if (i >= 0 && j >= 0 && i < N && j < N) { grid[j * N + i] = 1; bwho[j * N + i] = id; }
      }
    };
    const ox = sx - W, oz = sz - W;
    const A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0];
    const tri = (p, i, e, out) => {
      const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
      out[0] = e[0] * x + e[4] * y + e[8] * z + e[12];
      out[1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      out[2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    };
    const shown = (o) => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
    const M = new Float32Array(16), E = new Float32Array(16);
    const mul = (a, b, out) => {
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) out[j * 4 + i] = a[i] * b[j * 4] + a[4 + i] * b[j * 4 + 1] + a[8 + i] * b[j * 4 + 2] + a[12 + i] * b[j * 4 + 3];
    };
    // The face over each cell middle inside the triangle: its height there.
    const raster = (id) => {
      const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, nl = Math.hypot(nx, ny, nz);
      if (!(nl > 1e-9) || Math.abs(ny) / nl < 0.8) return; // looks up (either winding: drawn double sided or from above)
      const den = ux * vz - uz * vx; if (Math.abs(den) < 1e-9) return;
      const i0 = Math.max(0, Math.floor((Math.min(A[0], B[0], C[0]) - ox) / CELLM)), i1 = Math.min(N - 1, Math.floor((Math.max(A[0], B[0], C[0]) - ox) / CELLM));
      const j0 = Math.max(0, Math.floor((Math.min(A[2], B[2], C[2]) - oz) / CELLM)), j1 = Math.min(N - 1, Math.floor((Math.max(A[2], B[2], C[2]) - oz) / CELLM));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = ox + (i + 0.5) * CELLM - A[0], pz = oz + (j + 0.5) * CELLM - A[2];
        const s = (px * vz - pz * vx) / den, t = (ux * pz - uz * px) / den;
        if (s < 0 || t < 0 || s + t > 1) continue;
        const y = A[1] + s * uy + t * vy;
        if (y < LOW || y > HIGH) continue;
        const k = j * N + i;
        if (y > top[k]) { top[k] = y; who[k] = id; }
      }
    };
    g.cityMesh.userData.stream.flush({ position: { x: sx, y: 2, z: sz }, isCamera: false });
    g.scene.updateMatrixWorld(true);
    // A car is a moving solid, not part of the drawn world: its meshes carry no name, so the
    // name list below missed them and the record moved with a car model (a parked Kestrel's
    // new door counted one more cell). Everything under a vehicle's own mesh is left out.
    const carRoots = new Set();
    for (const v of g.vehicles || []) if (v && v.mesh) carRoots.add(v.mesh);
    const ofCar = (o) => { for (let q = o; q; q = q.parent) if (carRoots.has(q)) return true; return false; };
    g.scene.traverse((o) => {
      if (!o.isMesh || o.isSkinnedMesh || o.isBatchedMesh || !shown(o) || ofCar(o)) return;
      const nm = (o.parent && o.parent.name ? o.parent.name + '/' : '') + (o.name || 'mesh');
      if (/sky|cloud|rain|sea|water|fx-|cfx-|pools|reflection|glow|lamp-|player|vehicle|lotcars|curbcars|person|crowd|ped|shadow|marker/i.test(nm)) return;
      // A see-through decal (the shade skirt round a building) is no floor.
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      if (mat && (mat.transparent || mat.depthWrite === false)) return;
      const geo = o.geometry, pa = geo.attributes.position;
      if (!pa || !pa.array || pa.isInterleavedBufferAttribute || pa.itemSize !== 3) return;
      if (!geo.boundingSphere) geo.computeBoundingSphere();
      const p = pa.array, idx = geo.index ? geo.index.array : null;
      const cat = geo.attributes.color, ca = cat && cat.array && !cat.isInterleavedBufferAttribute ? cat.array : null, cs = cat ? cat.itemSize : 3;
      if (geo.index && !idx) return;
      const nt = idx ? Math.min(idx.length, geo.drawRange.count === Infinity ? idx.length : geo.drawRange.start + geo.drawRange.count) / 3 : pa.count / 3;
      const tStart = idx ? geo.drawRange.start / 3 : 0;
      const nInst = o.isInstancedMesh ? o.count : 1;
      let id = names.indexOf(nm); if (id < 0) { id = names.length; names.push(nm); }
      for (let k = 0; k < nInst; k++) {
        let e = o.matrixWorld.elements;
        if (o.isInstancedMesh) { const im = o.instanceMatrix.array; for (let q = 0; q < 16; q++) M[q] = im[k * 16 + q]; mul(o.matrixWorld.elements, M, E); e = E; }
        const bs = geo.boundingSphere, cx = e[0] * bs.center.x + e[4] * bs.center.y + e[8] * bs.center.z + e[12];
        const cz = e[2] * bs.center.x + e[6] * bs.center.y + e[10] * bs.center.z + e[14];
        const sc = Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10]));
        if (Math.abs(cx - sx) > W + bs.radius * sc || Math.abs(cz - sz) > W + bs.radius * sc) continue;
        for (let t = tStart; t < nt; t++) {
          const a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
          tri(p, a, e, A); tri(p, b, e, B); tri(p, c, e, C);
          const ymax = Math.max(A[1], B[1], C[1]), ymin = Math.min(A[1], B[1], C[1]);
          if (ymax < LOW || ymin > HIGH) continue;
          raster(id);
          if (ymin <= 0.9 && ymax >= 0.5) {
            // A plant is soft by the owner's rule (world/propsolid.js): known here by its green.
            let green = false;
            if (ca) { const r = ca[a * cs] + ca[b * cs] + ca[c * cs], gg = ca[a * cs + 1] + ca[b * cs + 1] + ca[c * cs + 1], bl = ca[a * cs + 2] + ca[b * cs + 2] + ca[c * cs + 2]; green = gg > r * 1.12 && gg > bl * 1.12; }
            if (!green) { slice(0.5, b5, id); slice(0.9, b9, id); }
          }
        }
      }
    });
    // Judged: the cells of this spot's own square.
    const c = g.collision, city = g.city, walk = g.walkSurfaceAt || null;
    const open = new Uint8Array(N * N);
    const m0 = Math.round((W - STEP / 2) / CELLM), m1 = N - m0;
    for (let j = m0; j < m1; j++) for (let i = m0; i < m1; i++) {
      const k = j * N + i, h = top[k];
      if (!(h > 0)) continue;
      const x = ox + (i + 0.5) * CELLM, z = oz + (j + 0.5) * CELLM;
      let gy = city.groundAt(x, z);
      if (walk) { const s = walk(x, z); if (s > gy) gy = s; }
      if (h - gy <= SINK) continue;
      if (c.resolveCircle(x, z, 0.3, Math.max(0.05, h - 0.1)).hit) continue;
      open[k] = 1;
    }
    // Bodies with no solid: a drawn thing at body height (both levels in the cell or beside it) where a car's
    // corner (0.3 m) meets nothing at 0.5 m up. Open cells become 3 in `open`, counted apart from the floors.
    const res = {}, ex = {};
    const stack = [];
    const has = (g2, i, j) => g2[j * N + i] || (i > 0 && g2[j * N + i - 1]) || (i < N - 1 && g2[j * N + i + 1]) || (j > 0 && g2[j * N + i - N]) || (j < N - 1 && g2[j * N + i + N]);
    const body = new Uint8Array(N * N);
    for (let j = m0; j < m1; j++) for (let i = m0; i < m1; i++) {
      const k = j * N + i;
      if (!b5[k] || !has(b9, i, j)) continue;
      const x = ox + (i + 0.5) * CELLM, z = oz + (j + 0.5) * CELLM;
      if (c.resolveCircle(x, z, 0.3, 0.5).hit) continue;
      body[k] = 1;
    }
    for (let k0 = 0; k0 < N * N; k0++) {
      if (body[k0] !== 1) continue;
      stack.length = 0; stack.push(k0); body[k0] = 2;
      let n = 0, sxm = 0, szm = 0; const by = {};
      while (stack.length) {
        const k = stack.pop(), i = k % N, j = (k - i) / N;
        n++; sxm += ox + (i + 0.5) * CELLM; szm += oz + (j + 0.5) * CELLM; by[bwho[k]] = (by[bwho[k]] || 0) + 1;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const a2 = i + di, b2 = j + dj; if (a2 < 0 || b2 < 0 || a2 >= N || b2 >= N) continue;
          const q = b2 * N + a2; if (body[q] === 1) { body[q] = 2; stack.push(q); }
        }
      }
      if (n < BODY_CELLS) continue;
      let w = -1, wn = 0; for (const q in by) if (by[q] > wn) { wn = by[q]; w = +q; }
      const nm = 'body ' + (names[w] || '?');
      const R = res[nm] || (res[nm] = { patches: 0, area: 0 });
      R.patches++; R.area += n * CELLM * CELLM;
      const L = ex[nm] || (ex[nm] = []);
      if (L.length < 6) L.push([+(sxm / n).toFixed(1), +(szm / n).toFixed(1), n]);
    }
    for (let k0 = 0; k0 < N * N; k0++) {
      if (open[k0] !== 1) continue;
      stack.length = 0; stack.push(k0); open[k0] = 2;
      let n = 0, sxm = 0, szm = 0, hm = 0, gm = 0; const by = {};
      while (stack.length) {
        const k = stack.pop(), i = k % N, j = (k - i) / N;
        const x = ox + (i + 0.5) * CELLM, z = oz + (j + 0.5) * CELLM;
        n++; sxm += x; szm += z; hm += top[k]; gm += city.groundAt(x, z); by[who[k]] = (by[who[k]] || 0) + 1;
        if (i > 0 && open[k - 1] === 1) { open[k - 1] = 2; stack.push(k - 1); }
        if (i < N - 1 && open[k + 1] === 1) { open[k + 1] = 2; stack.push(k + 1); }
        if (j > 0 && open[k - N] === 1) { open[k - N] = 2; stack.push(k - N); }
        if (j < N - 1 && open[k + N] === 1) { open[k + N] = 2; stack.push(k + N); }
      }
      const area = n * CELLM * CELLM;
      if (area < AREA) continue;
      let w = -1, wn = 0; for (const q in by) if (by[q] > wn) { wn = by[q]; w = +q; }
      const nm = names[w] || '?';
      const R = res[nm] || (res[nm] = { patches: 0, area: 0 });
      R.patches++; R.area += area;
      const L = ex[nm] || (ex[nm] = []);
      if (L.length < 4) L.push([+(sxm / n).toFixed(1), +(szm / n).toFixed(1), +(hm / n).toFixed(2), +(gm / n).toFixed(2), +area.toFixed(1)]);
    }
    let map = null;
    if (MAP && Math.abs(MAP[0] - sx) <= STEP / 2 && Math.abs(MAP[1] - sz) <= STEP / 2) {
      // (--map x,z) The cells round a point, north up: a digit is an open cell's drawn height in tenths of a m,
      // # a drawn face a solid stands in, - one the ground reaches, . nothing drawn.
      map = [];
      const ci = Math.floor((MAP[0] - ox) / CELLM), cj = Math.floor((MAP[1] - oz) / CELLM);
      for (let j = cj - 24; j <= cj + 24; j++) {
        let row = '';
        for (let i = ci - 40; i <= ci + 40; i++) {
          const k = j * N + i;
          if (i < 0 || j < 0 || i >= N || j >= N || !(top[k] > 0)) { row += '.'; continue; }
          row += open[k] ? String(Math.min(9, Math.round(top[k] * 10))) : top[k] - city.groundAt(ox + (i + 0.5) * CELLM, oz + (j + 0.5) * CELLM) <= SINK ? '-' : '#';
        }
        map.push(row);
      }
    }
    return { res, ex, map };
  }, [sx, sz, STEP, MAP]);
  if (r.map) console.log(r.map.join('\n'));
  for (const [k, v] of Object.entries(r.res)) { const T = total[k] || (total[k] = { patches: 0, area: 0 }); T.patches += v.patches; T.area += v.area; }
  for (const [k, v] of Object.entries(r.ex)) { const L = examples[k] || (examples[k] = []); for (const e of v) if (L.length < 8) L.push(e); }
  if (si % 20 === 19) console.log(`${si + 1}/${spots.length} spots, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
// Judged against the kept record (scripts/floor-audit.baseline.json: open
// square m by group, first written at 0.58.121): the floors together and the
// bodies together may never be more than their record. (By area and by the
// two sums, not by patch or group: a new solid in the middle of an open
// patch splits it in two, and a patch is named after the mesh most of it
// lies in.) The record only ever goes down (--write-baseline after a fix;
// never raise it to pass).
const BASE = new URL('./floor-audit.baseline.json', import.meta.url);
const base = fs.existsSync(BASE) ? JSON.parse(fs.readFileSync(BASE, 'utf8')) : null;
const rows = Object.entries(total).sort((a, b) => b[1].area - a[1].area).map(([k, v]) => ({ group: k, patches: v.patches, area: +v.area.toFixed(1), record: base ? base[k] ?? 0 : null, examples: examples[k] || [] }));
for (const r of rows) console.log(JSON.stringify(r));
const sums = (o) => { let floors = 0, bodies = 0; for (const [k, n] of Object.entries(o)) { if (k.startsWith('body ')) bodies += n; else floors += n; } return { floors: +floors.toFixed(1), bodies: +bodies.toFixed(1) }; };
const now = sums(Object.fromEntries(rows.map((r) => [r.group, r.area]))), rec = base ? sums(base) : null;
const whole = box[0] === null && STEP === 100;
const bad = [];
if (whole && rec) {
  if (now.floors > rec.floors) bad.push(`floors ${now.floors} square m (record ${rec.floors})`);
  if (now.bodies > rec.bodies) bad.push(`bodies ${now.bodies} square m (record ${rec.bodies})`);
}
if (process.argv.includes('--write-baseline') && whole && !bad.length) {
  fs.writeFileSync(BASE, JSON.stringify(Object.fromEntries(rows.map((r) => [r.group, r.area])), null, 1) + '\n');
  console.log('record written');
}
const jsonOut = arg('--json');
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ spots: spots.length, step: STEP, rows, errors, fail: bad.length > 0 }, null, 1));
console.log('groups: a drawn floor nothing stands on (by mesh), and "body": drawn at car height with nothing solid');
console.log(bad.length ? `FAIL: more open than the record: ${bad.join(', ')}` : !whole ? 'part of the map: not judged' : rec ? `not over the record: floors ${now.floors} square m (record ${rec.floors}), bodies ${now.bodies} square m (record ${rec.bodies})` : 'no record yet');
console.log(`open patches ${rows.reduce((n, r) => n + r.patches, 0)}; examples are [x, z, drawn height, ground height, square m] or [x, z, cells]; page errors ${errors.length}`);
await browser.close();
process.exit(bad.length || errors.length ? 1 : 0);
