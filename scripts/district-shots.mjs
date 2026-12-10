// Developer helper (visuals track): screenshots of a region at a fixed
// hour and graphics tier, from a few named spots (street level behind the
// car, or from the air), to judge buildings, trees and light by eye.
// usage: node scripts/district-shots.mjs [--map miami-downtown] [--tier High]
//        [--hour 17] [--out shots/district] [spot ...]
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { buildGame, serve } from './build.mjs';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : d; };
const MAP = opt('--map', 'miami-downtown');
const TIER = opt('--tier', 'High');
const HOUR = Number(opt('--hour', '17'));
const OUT = opt('--out', 'shots/district');
const WAIT = opt('--wait', '4000');
const QUALITY = { Low: 0.75, Normal: 1, High: 1.25 };
// name: [x, z, heading, lift (0: chase camera), look distance]
const SPOTS = {
  'overtown-air': [-1900, -700, -0.6, 160, 260],
  'downtown-air': [-1000, 600, 0.4, 180, 320],
  'brickell-street': [-1180, 1700, -1.57, 0, 0],
  'flagler-street': [-1100, 780, 0, 0, 0],
  'wynwood-air': [-1500, -2400, 0.3, 150, 260],
  'park-trees': [-700, 300, 1.2, 0, 0],
  'tree-cluster': [-753, 673, 0, 0, 0],
};
const want = args.filter((a) => !a.startsWith('-'));
await buildGame({ minify: false });
const server = await serve(0);
await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('pageerror', String(e)));
await page.addInitScript(([w]) => { window.__shotWait = w; }, [WAIT]);
await page.addInitScript(([s]) => { try { localStorage.setItem('rustwater.save.v1', s); } catch { /* none */ } },
  [JSON.stringify({ version: 4, settings: { quality: QUALITY[TIER], qualityChosen: true, qualityBenchmarked: true, liveTime: false, timeOfDay: HOUR } })]);
await page.goto(`http://127.0.0.1:${server.address().port}/?autostart&map=${MAP}`);
// The adaptive controller is off from the first frame: the software
// renderer is far over budget and would shed the tier's shadows.
await page.waitForFunction(() => {
  const g = window.__rw;
  if (g && g.graphics && g.graphics.adaptive) g.graphics.adaptive = false;
  return g && g.loop.running;
}, null, { timeout: 120000, polling: 16 });
await page.waitForTimeout(3000);
for (const [name, [x, z, heading, lift, look]] of Object.entries(SPOTS)) {
  if (want.length && !want.includes(name)) continue;
  const info = await page.evaluate(async ([x, z, heading, lift, look, hour]) => {
    const g = window.__rw;
    if (g.graphics && 'adaptive' in g.graphics) { g.graphics.adaptive = false; g.resize(); }
    if (!g.player.vehicle) {
      const v = g.vehicles.find((c) => c.kind === 'car' && !c.driver && !c.removed);
      if (v) g.enterVehicle(v);
    }
    if (g.teleportPlayer) g.teleportPlayer(x, z);
    const v = g.player.vehicle;
    if (v && lift === 0) { v.heading = v.pheading = heading; v.vx = v.vz = 0; v.speed = 0; }
    if (g.snapCam) g.snapCam();
    g.daynight.setWeather('clear', true);
    g.daynight.setHour(hour);
    await new Promise((r) => setTimeout(r, Number(window.__shotWait || 4000)));
    g.daynight.setHour(hour);
    g.loop.stop();
    g.graphics.refreshEnvironment();
    g.draw(1, 0);
    if (lift > 0) {
      const px = g.player.x, pz = g.player.z;
      g.camera.position.set(px - Math.cos(heading) * look * 0.8, lift, pz - Math.sin(heading) * look * 0.8);
      g.camera.lookAt(px + Math.cos(heading) * look * 0.4, 0, pz + Math.sin(heading) * look * 0.4);
      g.camera.updateMatrixWorld();
      g.renderFrame(0);
    }
    let trees = 0;
    g.scene.traverse((o) => { if (o.isBatchedMesh && o.visible) trees += o._instanceInfo ? o._instanceInfo.filter((i) => i.active && i.visible).length : 0; });
    const out = { x: Math.round(g.player.x), z: Math.round(g.player.z), calls: g.graphics.calls, triangles: g.graphics.triangles, trees };
    return out;
  }, [x, z, heading, lift, look, HOUR]);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  await page.evaluate(() => window.__rw.loop.start());
  console.log(name, JSON.stringify(info));
}
await browser.close();
server.close();
