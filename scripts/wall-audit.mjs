// Drawn walls against the collision world (0.58 playtest P0, driving
// through buildings). In the built game, South Beach is streamed in at a
// grid of spots 300 m apart; every drawn wall face (near vertical, at least
// 2.5 m wide, reaching from under 0.9 m to over 2.2 m, so a car would hit
// it) is probed 0.6 m behind its face for a solid. Counts by mesh group,
// with examples. Fails when a building face (the street fronts, shop
// facades) has nothing solid behind it. Yard hedges and fences are soft by
// the owner's rule and are reported, not judged.
//   node scripts/wall-audit.mjs [out.json]
import fs from 'node:fs';
import { buildGame, serve } from './build.mjs';
import { chromium } from 'playwright';
await buildGame({ minify: false });
const server = await serve(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
page.on('pageerror', (e) => console.log('ERR', e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/?autostart&map=south-beach`);
await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 180000 });
const spots = await page.evaluate(() => {
  const g = window.__rw; g.loop.stop();
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const b of g.city.buildings) { x0 = Math.min(x0, b.x0); x1 = Math.max(x1, b.x1); z0 = Math.min(z0, b.z0); z1 = Math.max(z1, b.z1); }
  const out = [];
  for (let x = x0 + 150; x < x1 + 150; x += 300) for (let z = z0 + 150; z < z1 + 150; z += 300) {
    let near = false; for (const b of g.city.buildings) if (Math.abs((b.x0 + b.x1) / 2 - x) < 150 && Math.abs((b.z0 + b.z1) / 2 - z) < 150) { near = true; break; }
    if (near) out.push([x, z]);
  }
  return out;
});
console.log('spots', spots.length);
const all = {};
for (const [sx, sz] of spots) {
const r = await page.evaluate(([sx, sz]) => {
  const g = window.__rw;
  const p = { x: sx, z: sz };
  g.cityMesh.userData.stream.flush({ position: { x: p.x, y: 2, z: p.z } }, 250);
  g.camera.position.set(p.x, 30, p.z);
  g.draw(1, 1 / 60);
  g.scene.updateMatrixWorld(true);
  const stats = {}; const ex = {};
  g.scene.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh) return;
    const geo = o.geometry, pos = geo.attributes.position, nor = geo.attributes.normal;
    if (!pos || !nor || !pos.array || !nor.array) return;
    const e = o.matrixWorld.elements;
    let nm = (o.parent && o.parent.name ? o.parent.name + '/' : '') + (o.name || 'mesh');
    if (/sea|sky|vehicle|car|person|ped|player/i.test(nm)) return;
    const st = stats[nm] || (stats[nm] = { faces: 0, miss: 0 });
    const idx = geo.index ? geo.index.array : null, nt = idx ? idx.length / 3 : pos.count / 3;
    for (let t = 0; t < nt; t += 1) {
      const a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2;
      // centroid in world
      let lx = 0, ly = 0, lz = 0;
      for (const k of [a, b, c]) { lx += pos.getX(k); ly += pos.getY(k); lz += pos.getZ(k); }
      lx /= 3; ly /= 3; lz /= 3;
      const wx = e[0] * lx + e[4] * ly + e[8] * lz + e[12], wy = e[1] * lx + e[5] * ly + e[9] * lz + e[13], wz = e[2] * lx + e[6] * ly + e[10] * lz + e[14];
      let ymin = 1e9, ymax = -1e9;
      for (const k of [a, b, c]) { const yy = e[1] * pos.getX(k) + e[5] * pos.getY(k) + e[9] * pos.getZ(k) + e[13]; ymin = Math.min(ymin, yy); ymax = Math.max(ymax, yy); }
      if (ymin > 0.9 || ymax < 1.3) continue;
      if (Math.abs(wx - p.x) > 150 || Math.abs(wz - p.z) > 150) continue;
      let nx = nor.getX(a), ny = nor.getY(a), nz = nor.getZ(a);
      const qx = e[0] * nx + e[4] * ny + e[8] * nz, qy = e[1] * nx + e[5] * ny + e[9] * nz, qz = e[2] * nx + e[6] * ny + e[10] * nz;
      const l = Math.hypot(qx, qy, qz) || 1;
      if (Math.abs(qy / l) > 0.3) continue; // only walls
      // triangle size: skip tiny details
      const dx = pos.getX(b) - pos.getX(a), dz = pos.getZ(b) - pos.getZ(a), dx2 = pos.getX(c) - pos.getX(a), dz2 = pos.getZ(c) - pos.getZ(a);
      if (Math.max(Math.hypot(dx, dz), Math.hypot(dx2, dz2)) < 2.5) continue;
      st.faces++;
      const ix = wx - (qx / l) * 0.6, iz = wz - (qz / l) * 0.6;
      const h = g.collision.resolveCircle(ix, iz, 0.25, 0.5);
      if (!h.hit && ymax > 2.2) { st.miss++; const L = ex[nm] || (ex[nm] = []); if (L.length < 6) L.push([+wx.toFixed(1), +wz.toFixed(1), +wy.toFixed(1)]); }
    }
  });
  return { stats, ex };
}, [sx, sz]);
for (const [k, s] of Object.entries(r.stats)) { const A = all[k] || (all[k] = { faces: 0, miss: 0, ex: [] }); A.faces += s.faces; A.miss += s.miss; if (A.ex.length < 8 && r.ex[k]) A.ex.push(...r.ex[k].slice(0, 2)); }
}
const rows = Object.entries(all).sort((a, b) => b[1].miss - a[1].miss).filter(([, s]) => s.faces).map(([k, s]) => ({ group: k, faces: s.faces, open: s.miss, examples: s.ex.slice(0, 8) }));
for (const r of rows) console.log(JSON.stringify(r));
const MUST = /street-front|facade/;
const bad = rows.filter((r) => MUST.test(r.group) && r.open > 0);
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify({ spots: spots.length, rows, fail: bad.length > 0 }, null, 1));
console.log(bad.length ? `FAIL: building faces with nothing solid behind: ${bad.map((r) => r.group + ' ' + r.open).join(', ')}` : 'building faces: all solid');
await browser.close(); process.exit(bad.length ? 1 : 0);
