// The Tidewater Arena plaza stair in the running game (docs/STATUS.md B1
// stair fix): the player steps out, walks from the Biscayne Boulevard
// side up the stair with the forward key held, turns round and walks
// back down the same way. Saves the view at the top and prints what happened.
// usage: node scripts/landmark-walk-shot.mjs [out.png] [--no-build]
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildGame, serve } from './build.mjs';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const out = args[0] || 'docs/preview/landmark-kaseya-center-steps.png';
const priv = process.env.DRIVE_BUILD || join(tmpdir(), 'rustwater-landmark-build');
if (!process.argv.includes('--no-build')) await buildGame({ outDir: priv });
const server = await serve(0, priv);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 780, height: 360 }, deviceScaleFactor: 1 });
page.setDefaultTimeout(300000);
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`http://127.0.0.1:${server.address().port}/?autostart&map=miami-downtown`);
await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 150000 });
await page.evaluate(() => {
  const g = window.__rw;
  g.loop.stop();
  for (const k of ['car', 'foot', 'boat', 'plane', 'heli', 'first']) g.progress.medals['hint_' + k] = 'bronze';
  g.daynight.setHour(15);
  // n fixed steps, drawing every fourth; returns the walker's track.
  g.__run = (n, until) => {
    const w = g.player.walker, track = [];
    for (let i = 0; i < n; i++) {
      g.step(1 / 60);
      if (i % 8 === 0) g.draw(1, 1 / 60);
      if (w && i % 30 === 0) track.push([+w.x.toFixed(1), +w.z.toFixed(1), +w.y.toFixed(2), w.up]);
      if (w && until === 'top' && w.up && w.y > 5.09 && w.x > -874) return { steps: i + 1, track };
      if (w && until === 'ground' && !w.up && w.x < -897) return { steps: i + 1, track };
    }
    return { steps: -1, track };
  };
});
const run = (n, until = '') => page.evaluate(([a, b]) => window.__rw.__run(a, b), [n, until]);
// Park by the boulevard and step out.
await page.evaluate(() => {
  const g = window.__rw, v = g.player.vehicle;
  v.x = v.px = -921; v.z = v.pz = -172; v.heading = v.pheading = 0; v.vx = v.vz = 0; v.speed = 0;
  g.snapCam();
});
await run(60);
await page.evaluate(() => window.__rw.input.press('enter'));
await run(60);
await page.evaluate(() => window.__rw.input.release('enter'));
const mode = await page.evaluate(() => {
  const g = window.__rw, w = g.player.walker;
  // On the sidewalk, facing the arena; the car out of the way.
  w.x = w.px = -918; w.z = w.pz = -176; w.heading = w.pheading = 0;
  for (const v of g.vehicles) if (Math.hypot(v.x + 921, v.z + 172) < 4) { v.x = v.px = -921; v.z = v.pz = -150; }
  g.snapCam();
  return g.player.mode;
});
await run(120);
const start = await page.evaluate(() => { const g = window.__rw, w = g.player.walker; return { x: w.x, z: w.z, y: w.y, cam: +g.camHeading.toFixed(2) }; });
await page.keyboard.down('KeyW');
const up = await run(60 * 40, 'top');
await page.keyboard.up('KeyW');
await run(40);
const top = await page.evaluate(() => { const g = window.__rw, w = g.player.walker; g.draw(1, 1 / 60); return { x: +w.x.toFixed(1), z: +w.z.toFixed(1), y: +w.y.toFixed(2), up: w.up, camY: +g.camera.position.y.toFixed(2), playerY: g.player.y }; });
await page.screenshot({ path: out });
// Turn round (the camera follows the walker's facing) and walk down.
await page.evaluate(() => { const g = window.__rw, w = g.player.walker; w.heading = w.pheading = Math.PI; g.snapCam(); });
await run(90);
await page.keyboard.down('KeyW');
const down = await run(60 * 40, 'ground');
await page.keyboard.up('KeyW');
const end = await page.evaluate(() => { const g = window.__rw, w = g.player.walker; return { x: +w.x.toFixed(1), z: +w.z.toFixed(1), y: +w.y.toFixed(2), up: w.up, camY: +g.camera.position.y.toFixed(2) }; });
console.log(JSON.stringify({ mode, start, upSeconds: up.steps / 60, top, downSeconds: down.steps / 60, downTrack: down.track, end }));
console.log(errors.length ? 'page errors: ' + errors.join('\n') : 'no page errors', out);
await browser.close();
server.close();
process.exit(errors.length || up.steps < 0 || down.steps < 0 ? 1 : 0);
