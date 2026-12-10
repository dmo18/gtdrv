// The hidden Shaare Ezra spot in the running game (world/hiddenspots.js):
// the player steps out of the car on West 41st Street, walks up to the door,
// takes the ENTER prompt, plays a moment of Forshay Minyan Rush in its frame
// and leaves back to the street. Saves pictures and prints what happened.
// usage: node scripts/minyan-shot.mjs [outDir] [--no-build]
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { buildGame, serve } from './build.mjs';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const out = args[0] || 'docs/preview/hidden-spot';
mkdirSync(out, { recursive: true });
const priv = process.env.DRIVE_BUILD || join(tmpdir(), 'rustwater-minyan-build');
if (!process.argv.includes('--no-build')) await buildGame({ outDir: priv });
const server = await serve(0, priv);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const W0 = Number(process.env.SHOT_W || 915), H0 = Number(process.env.SHOT_H || 412);
const page = await browser.newPage({ viewport: { width: W0, height: H0 }, deviceScaleFactor: 1, hasTouch: true });
page.setDefaultTimeout(300000);
const errors = [];
const requests = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('request', (r) => { if (!r.url().startsWith('http://127.0.0.1')) requests.push(r.url()); });
await page.goto(`http://127.0.0.1:${server.address().port}/?autostart&map=miami-beach`);
await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 150000 });
await page.evaluate(() => {
  const g = window.__rw;
  g.loop.stop();
  for (const k of ['car', 'foot', 'boat', 'plane', 'heli', 'first']) g.progress.medals['hint_' + k] = 'bronze';
  g.daynight.setHour(10);
  g.__run = (n) => { for (let i = 0; i < n; i++) { g.step(1 / 60); if (i % 8 === 0) g.draw(1, 1 / 60); } };
});
const run = (n) => page.evaluate((a) => window.__rw.__run(a), n);
const door = await page.evaluate(() => { const s = window.__rw.hiddenSpots.spots[0]; return { x: s.x, z: s.z, heading: s.heading }; });
// Park on 41st Street and step out.
await page.evaluate((d) => {
  const g = window.__rw, v = g.player.vehicle;
  v.x = v.px = d.x + 2; v.z = v.pz = d.z + 12; v.heading = v.pheading = 0; v.vx = v.vz = 0; v.speed = 0;
  g.snapCam();
}, door);
await run(60);
await page.evaluate(() => window.__rw.input.press('enter'));
await run(30);
await page.evaluate(() => window.__rw.input.release('enter'));
// The front from across 41st Street.
await page.evaluate((d) => {
  const g = window.__rw, w = g.player.walker;
  w.x = w.px = d.x - Math.cos(d.heading) * 16; w.z = w.pz = d.z - Math.sin(d.heading) * 16; w.heading = w.pheading = d.heading;
  g.snapCam();
}, door);
await run(30);
await page.evaluate(() => window.__rw.draw(1, 1 / 60));
await page.screenshot({ path: join(out, '0-front-from-41st.png') });
await page.evaluate((d) => {
  const g = window.__rw, w = g.player.walker;
  w.x = w.px = d.x - Math.cos(d.heading) * 1.5; w.z = w.pz = d.z - Math.sin(d.heading) * 1.5; w.heading = w.pheading = d.heading;
  g.snapCam();
}, door);
await run(60);
const before = await page.evaluate(() => ({ prompt: window.__rw.hiddenSpots.prompt, mode: window.__rw.player.mode }));
await page.evaluate(() => window.__rw.draw(1, 1 / 60));
await page.screenshot({ path: join(out, '1-door-prompt.png') });
await page.evaluate(() => window.__rw.input.press('enter'));
await run(2);
await page.evaluate(() => window.__rw.input.release('enter'));
const opened = await page.evaluate(() => ({ open: window.__rw.hiddenSpots.isOpen(), paused: window.__rw.paused, running: window.__rw.loop.running, menu: !!document.querySelector('.rw-menu-open') }));
console.log(JSON.stringify({ door, before, opened }));
const frame = page.frameLocator('.rw-minigame iframe');
await frame.locator('#leaveBtn').waitFor({ timeout: 20000 });
await page.waitForTimeout(600);
await page.screenshot({ path: join(out, '2-minigame-map.png') });
await page.keyboard.press('KeyE'); // the campus map's action: the VIP lot
await page.waitForTimeout(800);
// Drive with the floating stick: press on the left, drag up and right, hold.
const vp = page.viewportSize();
const sx = Math.round(vp.width * 0.16), sy = Math.round(vp.height * 0.7);
await page.mouse.move(sx, sy);
await page.mouse.down();
await page.mouse.move(sx + 30, sy - 30, { steps: 4 });
await page.waitForTimeout(900);
await page.screenshot({ path: join(out, '3-minigame-lot.png') });
await page.mouse.up();
await page.setViewportSize({ width: 568, height: 320 });
await page.waitForTimeout(500);
await page.screenshot({ path: join(out, '4-minigame-568x320.png') });
await page.setViewportSize({ width: W0, height: H0 });
await frame.locator('#leaveBtn').click();
await page.waitForTimeout(300);
const after = await page.evaluate(() => ({ open: window.__rw.hiddenSpots.isOpen(), paused: window.__rw.paused, running: window.__rw.loop.running, frames: document.querySelectorAll('.rw-minigame').length, found: window.__rw.hiddenSpots.found(), menu: !!document.querySelector('.rw-menu-open') }));
await page.waitForTimeout(500);
await page.screenshot({ path: join(out, '5-back-on-41st.png') });
console.log(JSON.stringify({ door, before, opened, after, requests }));
console.log(errors.length ? 'page errors: ' + errors.join('\n') : 'no page errors', out);
await browser.close();
server.close();
process.exit(errors.length || requests.length || !opened.open || after.open || !after.running ? 1 : 0);
