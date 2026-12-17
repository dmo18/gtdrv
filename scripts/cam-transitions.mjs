// Camera transition audit: records the camera's position and look
// direction every drawn frame through each view change (the VIEW button
// through every car view, then out of the car and back in) on a parked
// car, and reports per change the biggest one-frame jump (m, degrees),
// the frames to settle, and whether the camera passed inside the car's
// box on the way (a third-person camera inside the body for a frame).
// Usage: node scripts/cam-transitions.mjs [--no-build] [--size=844x390]
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
const opt = (k) => (process.argv.find((a) => a.startsWith('--' + k + '=')) || '').split('=')[1];
const [CW, CH] = (opt('size') || '844x390').split('x').map(Number);
const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const { buildGame, serve } = await import('./build.mjs');
if (!process.argv.includes('--no-build')) await buildGame({ minify: false });
const server = await serve(0);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let rows;
try {
  const page = await browser.newPage({ viewport: { width: CW, height: CH }, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/?autostart`);
  await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 90000 });
  await page.waitForTimeout(3000);
  await page.evaluate(() => {
    const g = window.__rw;
    g.quality = 0.5;
    window.__cam = [];
    const c = g.camera, d = { x: 0, y: 0, z: 0 };
    const rec = () => {
      const e = c.matrixWorld.elements;
      d.x = -e[8]; d.y = -e[9]; d.z = -e[10];
      const v = g.player.vehicle;
      window.__cam.push([c.position.x, c.position.y, c.position.z, d.x, d.y, d.z, g.chase.getView(), v ? 1 : 0, v ? v.x : g.player.x, v ? v.z : g.player.z, v ? v.heading : 0, window.__mark || '', performance.now()]);
      window.__mark = '';
      requestAnimationFrame(rec);
    };
    requestAnimationFrame(rec);
  });
  const act = async (label, fn) => {
    await page.evaluate(([l, f]) => { window.__mark = l; (0, eval)(f)(window.__rw); }, [label, fn.toString()]);
    await page.waitForTimeout(2500);
  };
  const names = await page.evaluate(() => window.__rw.chase.viewNames());
  for (let i = 0; i < names.length; i++) await act('view', (g) => g.chase.cycleView());
  await act('exit', (g) => g.exitVehicle());
  await act('enter', (g) => { const v = g.vehicles.find((q) => q.kind === 'car' && Math.hypot(q.x - g.player.x, q.z - g.player.z) < 8); if (v) g.enterVehicle(v); });
  rows = await page.evaluate(() => window.__cam);
} finally {
  await browser.close();
  server.close();
}
// One segment per marked change, to the next mark.
const segs = [];
for (let i = 0; i < rows.length; i++) if (rows[i][11]) segs.push(i);
const report = [];
for (let s = 0; s < segs.length; s++) {
  const a = segs[s], b = s + 1 < segs.length ? segs[s + 1] : rows.length;
  const from = rows[a - 1] ? rows[a - 1][6] : '', to = rows[Math.min(b - 1, rows.length - 1)][6];
  let jump = 0, turn = 0, settle = 0, inside = 0, settleMs = 0, jumpMs = 0;
  for (let i = a; i < b; i++) {
    const p = rows[i - 1], q = rows[i];
    if (!p) continue;
    const dm = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    const dot = Math.max(-1, Math.min(1, (q[3] * p[3] + q[4] * p[4] + q[5] * p[5]) / (Math.hypot(q[3], q[4], q[5]) * Math.hypot(p[3], p[4], p[5]) || 1)));
    const dd = Math.acos(dot) * 180 / Math.PI;
    if (dm > jump) { jump = dm; jumpMs = q[12] - p[12]; }
    if (dd > turn) turn = dd;
    if (dm > 0.02 || dd > 0.2) { settle = i - a + 1; settleMs = q[12] - rows[a - 1][12]; }
    // Third person inside the car's box (4.8 x 2.0 x 1.5 m, car frame)?
    if (q[7] && !/hood|cockpit|bumper/i.test(q[6])) {
      const h = q[10], dx = q[0] - q[8], dz = q[2] - q[9];
      const lx = dx * Math.cos(h) + dz * Math.sin(h), lz = -dx * Math.sin(h) + dz * Math.cos(h);
      if (Math.abs(lx) < 2.4 && Math.abs(lz) < 1.0 && q[1] < 1.5) inside++;
    }
  }
  report.push({ change: rows[a][11], from, to, maxJumpM: +jump.toFixed(2), maxTurnDeg: +turn.toFixed(1), settleFrames: settle, settleMs: Math.round(settleMs), jumpFrameMs: Math.round(jumpMs), insideCarFrames: inside });
}
await mkdir(join(root, 'dist'), { recursive: true });
await writeFile(join(root, 'dist', 'cam-transitions.json'), JSON.stringify(report, null, 1));
for (const r of report) console.log(JSON.stringify(r));
