// On-road GPS guidance (systems/roadroute.js), in headless Chromium at phone
// size: a GPS destination is set a few blocks off, then the same view is
// taken with "GPS arrows on road" off (before) and on (after), 24 m before
// the route's first turn. Fails on a page error or no marks drawn.
// Screenshots go to shots/roadroute-*.png. usage: node scripts/roadroute-shot.mjs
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
await page.goto(`http://127.0.0.1:${server.address().port}/?autostart&map=miami-beach`);
await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 90000 });
await page.waitForTimeout(2500);
const setup = await page.evaluate(() => {
  const g = window.__rw;
  if (!g.player.vehicle) {
    const v = g.vehicles.find((c) => c.kind === 'car' && !c.driver && !c.removed);
    if (v) g.enterVehicle(v);
  }
  const v = g.player.vehicle;
  // A long two-way street with no car on it: the car is put in its right-hand lane, facing along it.
  const c = g.city;
  const free = (x, z) => !g.vehicles.some((o) => o !== v && !o.removed && Math.hypot(o.x - x, o.z - z) < 70);
  let pick = null;
  for (const e of c.edges) {
    if (e.length < 160 || e.bridge || e.oneway || e.width < 9) continue;
    const a = c.nodes[e.a];
    const x = a.x + e.ux * 30 - e.uz * 2.6, z = a.z + e.uz * 30 + e.ux * 2.6;
    if (free(x, z) && free(x + e.ux * 60, z + e.uz * 60)) { pick = { e, x, z }; break; }
  }
  if (v && pick) {
    v.x = pick.x; v.z = pick.z; v.heading = Math.atan2(pick.e.uz, pick.e.ux); v.speed = 0;
    if (v.vx !== undefined) { v.vx = 0; v.vz = 0; }
    g.player.x = v.x; g.player.z = v.z;
  }
  // A destination 150 m ahead and 120 m to the right: a route with a turn in view.
  const h = v ? v.heading : 0;
  const dx = Math.cos(h), dz = Math.sin(h);
  g.waypoint = { x: g.player.x + dx * 150 - dz * 120, z: g.player.z + dz * 150 + dx * 120 };
  g.objective.refresh();
  return { mode: g.player.mode, routing: g.objective.routing, goal: g.objective.goalLabel(), remaining: Math.round(g.objective.tracker.remaining) };
});
await page.waitForTimeout(1500);
// Move the car along its route to 30 m before the route's first turn, so the bend is in view.
const atTurn = await page.evaluate(() => {
  const g = window.__rw, tr = g.objective.tracker, r = tr && tr.route, v = g.player.vehicle;
  if (!r || !r.ok || !v) return null;
  let t = null;
  for (let k = 0; k < r.turnCount; k++) if (r.turns[k].kind !== 'depart' && r.turns[k].at > 60) { t = r.turns[k]; break; }
  if (!t) return null;
  const s = t.at - 30;
  let i = 0;
  while (i < r.n - 2 && r.cum[i + 1] < s) i++;
  const f = (s - r.cum[i]) / Math.max(1e-6, r.cum[i + 1] - r.cum[i]);
  v.x = r.x[i] + (r.x[i + 1] - r.x[i]) * f; v.z = r.z[i] + (r.z[i + 1] - r.z[i]) * f;
  v.heading = Math.atan2(r.z[i + 1] - r.z[i], r.x[i + 1] - r.x[i]); v.speed = 0;
  g.player.x = v.x; g.player.z = v.z;
  g.objective.refresh();
  return { kind: t.kind, name: t.name };
});
await page.waitForTimeout(6000); // the streamed road and ground around the new spot
const shot = async (name, on) => {
  await page.evaluate((v) => { window.__rw.progress.settings.roadArrows = v; }, on);
  await page.waitForTimeout(700);
  await page.screenshot({ path: `shots/roadroute-${name}.png` });
  return page.evaluate(() => {
    const r = window.__rw.roadRoute;
    const L = r.layout, p = window.__rw.player, deg = [];
    for (let i = 0; i < L.count; i += 4) deg.push([Math.round(Math.hypot(L.x[i] - p.x, L.z[i] - p.z)), Math.round(L.yaw[i] * 57.3)]);
    const c = window.__rw.city;
    let onRoad = 0;
    for (let i = 0; i < L.count; i++) if (c.onRoad(L.x[i], L.z[i])) onRoad++;
    return { onRoad, carOnRoad: c.onRoad(p.x, p.z), pos: [Math.round(p.x), Math.round(p.z)], shown: r.shown, dots: r.view ? r.view.stats.dots : 0, arrows: r.view ? r.view.stats.arrows : 0, turns: r.view ? r.view.stats.turns : 0, deg: JSON.stringify(deg) };
  });
};
const before = await shot('before', false);
const after = await shot('after', true);
console.log(JSON.stringify({ setup, atTurn, before, after, errors: errors.length }));
await browser.close();
server.close();
if (errors.length || before.shown || !after.shown || after.dots + after.arrows < 5) { console.log('FAIL'); process.exit(1); }
console.log('OK');
