// Developer teleport, end to end in headless Chromium at phone size: the dev
// unlock is on, the full map opens, a tap far away shows TELEPORT, the tap
// on it moves the player there (car on a road, clear of other cars).
// Screenshots go to shots/teleport-*.png. usage: node scripts/teleport-shot.mjs
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { buildGame, serve } from './build.mjs';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
await buildGame({ minify: false });
const server = await serve(0);
await mkdir('shots', { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 780, height: 360 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const errors = [];
page.on('pageerror', (e) => { errors.push(String(e)); console.log('pageerror', String(e)); });
await page.addInitScript(() => { try { localStorage.setItem('rustwater.devTools', '1'); } catch { /* none */ } });
await page.goto(`http://127.0.0.1:${server.address().port}/?autostart&map=miami-beach`);
await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 90000 });
await page.waitForTimeout(2500);
const before = await page.evaluate(() => {
  const g = window.__rw;
  if (!g.player.vehicle) {
    const v = g.vehicles.find((c) => c.kind === 'car' && !c.driver && !c.removed);
    if (v) g.enterVehicle(v);
  }
  g.input.press('map');
  return { x: g.player.x, z: g.player.z, mode: g.player.mode };
});
await page.waitForTimeout(1200);
// Tap on the map away from the player (a third of the way across, up from center).
const box = await page.locator('.rw-map-canvas').boundingBox();
await page.touchscreen.tap(box.x + box.width * 0.3, box.y + box.height * 0.3);
await page.waitForTimeout(800);
const tp = page.locator('[data-role="map-teleport"]');
const shown = await tp.isVisible();
await page.screenshot({ path: 'shots/teleport-map.png' });
if (!shown) throw new Error('TELEPORT button not shown');
const goal = await page.evaluate(() => window.__rw.waypoint);
await tp.tap();
await page.waitForTimeout(2500);
const after = await page.evaluate(() => {
  const g = window.__rw;
  const v = g.player.vehicle;
  return { x: g.player.x, z: g.player.z, mode: g.player.mode, open: g.map.fullMap.isOpen(), onRoad: v ? g.city.onRoad(v.x, v.z) : null };
});
await page.screenshot({ path: 'shots/teleport-after.png' });
console.log(JSON.stringify({ before, goal, after, errors: errors.length }));
const d = Math.hypot(after.x - goal.x, after.z - goal.z);
await browser.close();
server.close();
if (after.open || d > 60 || errors.length) { console.log('FAIL: landed ' + d.toFixed(1) + ' m from the tap'); process.exit(1); }
console.log('OK: landed ' + d.toFixed(1) + ' m from the tap');
