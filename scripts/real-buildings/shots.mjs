// Review pictures of the real buildings work (docs/REAL_BUILDINGS.md):
// the South Beach map from fixed spots, at street level across Ocean
// Drive and from the air over the other districts, to compare a build
// before and after a data or look change by eye.
// usage: node scripts/real-buildings/shots.mjs [--tier High] [--hour 16]
//        [--out shots/real-buildings] [--part 1/2] [spot ...]
// --part 1/2 takes every second spot or front (GitHub runs the parts side by side).
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { buildGame, serve } from '../build.mjs';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : d; };
const MAP = opt('--map', 'south-beach');
const TIER = opt('--tier', 'High');
const HOUR = Number(opt('--hour', '16'));
const OUT = opt('--out', 'shots/real-buildings');
const WAIT = opt('--wait', '4000');
const [PART, PARTS] = opt('--part', '1/1').split('/').map(Number);
const QUALITY = { Low: 0.75, Normal: 1, High: 1.25 };
// name: [x, z, heading, lift (0: chase camera), look distance]
const W = Math.PI; // looking west, at the fronts on the west side of Ocean Drive
const SPOTS = {
  'ocean-drive-06': [4862, 400, W, 9, 46],
  'ocean-drive-07': [4882, 300, W, 9, 46],
  'ocean-drive-09': [4940, -5, W, 9, 46],
  'ocean-drive-11': [4988, -245, W, 9, 46],
  'ocean-drive-12': [5018, -420, W, 9, 46],
  'ocean-drive-14': [5052, -695, W, 9, 46],
  'ocean-drive-air': [4950, 0, -1.45, 120, 300],
  'collins-air': [5080, -1500, -1.5, 170, 320],
  'flamingo-park-air': [4350, -350, -1.2, 150, 280],
  'lincoln-road-air': [4500, -1150, 0, 140, 260],
  'south-pointe-air': [4650, 1250, -1.9, 190, 340],
  'west-avenue-air': [3800, -600, -1.3, 170, 320],
  'bay-islands-air': [3700, -2300, -1.2, 150, 280],
  'mid-beach-homes-air': [4500, -3600, -1.3, 150, 280],
  // Parking garages, the beach, its walk and dunes, and Lummus Park.
  'pine-tree-drive': [5264, -3285, -1.45, 2.2, 60],
  'ocean-drive-street': [4928, 25, -1.38, 2.2, 60],
  'meridian-street': [4368, -521, -1.59, 2.2, 60],
  'garage-17th': [4440, -1225, -0.75, 3, 30],
  'garage-17th-air': [4400, -1180, -0.75, 45, 110],
  'garage-7th': [4775, 425, -2.6, 3, 40],
  'beach-air': [5150, -500, -1.2, 110, 220],
  'lummus-park-air': [5000, 150, -0.9, 60, 120],
  'beach-walk': [5230, -900, -1.4, 3, 40],
  'mid-beach-walk-air': [5560, -3300, -1.3, 70, 140],
  '41st-street-air': [4480, -3745, -1.3, 110, 210],
  '41st-street': [4470, -3762, 0, 0, 0],
  '41st-street-975-air': [4459, -3708, -1.3, 40, 85],
  // 945 West 41st Street: as a driver heading west sees the row, from across the street, and from over the street.
  '41st-street-945-drive': [4513, -3713, 2.727, 2.2, 60],
  '41st-street-945-front': [4504.2, -3708.4, -1.97, 3.2, 20],
  '41st-street-945-court': [4484.8, -3713.4, -1.94, 10, 20],
  // The corner as a player on foot in the street sees it, facing the lot and the front.
  '41st-street-945-corner': [4490.5, -3708.5, -2.12, 2.6, 17],
  '41st-street-945-air': [4500, -3722, -1.97, 45, 70],
  // The shops between the 945 row and Meridian Avenue, from across the street and from above.
  '41st-street-shops': [4578, -3752, -2.0, 4, 26],
  '41st-street-office': [4615, -3770, -2.0, 6, 40],
  '41st-street-shops-air': [4590, -3775, -2.0, 55, 90],
  // 41st Street as a driver heading west sees it, at the places of the 2017 street photos (frames 84, 87, 89, 91).
  '41st-street-drive-84': [4721.8, -3779.3, 3.142, 2.2, 60],
  '41st-street-drive-87': [4650.0, -3778.8, 3.142, 2.2, 60],
  '41st-street-drive-89': [4600.2, -3755.6, 2.796, 2.2, 60],
  '41st-street-drive-91': [4562.9, -3736.2, 2.727, 2.2, 60],
  // A real public parking lot, from the street beside it (37th Street and Alton Road).
  // Where the owner flagged the houses (2026-12-25), and two side streets.
  'homes-alton-20': [4107, -1925, -0.9, 0, 40],
  'homes-alton-24': [4192, -2289, -1.5, 0, 40],
  'homes-alton-30': [4208, -2958, -1.35, 0, 40],
  'homes-prairie': [4560, -3300, 1.57, 0, 40],
  'homes-w-37': [4300, -3380, 3.0, 5, 30],
  'homes-side-29': [4120, -2860, -2.2, 6, 34],
  'homes-air-alton': [4150, -2660, W, 34, 60],
  '37th-street-lot': [4505, -3500, -2.5, 3, 30],
  // The walls the tilted public photos show: from the west, over 15th Street and over 20th Street, and from the ocean side.
  'walls-ocean-15': [4855, -590, 0, 85, 105],
  'walls-collins-20': [4900, -1180, 0, 95, 120],
  'walls-washington-13': [4640, -400, 0, 60, 85],
  'walls-collins-street': [4905, -470, -1.35, 6, 40],
  'mid-beach-collins-air': [5650, -3900, -1.5, 190, 340],
};
// --fronts 20855,20778 (or `matched`, or `all`): one picture a front, the
// camera across the street from its door and the game's panels hidden, to
// lay beside a photo of the real building (photos.mjs).
const FRONTS = opt('--fronts', '');
const want = args.filter((a) => !a.startsWith('-'));
await buildGame({ minify: false });
const server = await serve(0);
await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true, deviceScaleFactor: Number(opt('--scale', '1')) });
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
if (FRONTS) {
  await page.addStyleTag({ content: 'body *:not(canvas) { visibility: hidden !important; } canvas { visibility: visible !important; }' });
  const list = await page.evaluate((sel) => window.__rw.city.fronts
    .filter((f) => (sel === 'all' ? true : sel === 'matched' ? f.matched : sel.split(',').includes(String(f.fp))))
    .map((f) => ({ fp: f.fp, x: f.door.x, z: f.door.z, nx: f.nx, nz: f.nz, w: f.w, h: f.h, gap: f.gap })), FRONTS);
  for (const [k, f] of list.entries()) {
    if (k % PARTS !== PART - 1) continue;
    await page.evaluate(async ([f, hour]) => {
      const g = window.__rw;
      if (g.graphics && 'adaptive' in g.graphics) { g.graphics.adaptive = false; g.resize(); }
      if (g.teleportPlayer) g.teleportPlayer(f.x + f.nx * (f.gap + 5), f.z + f.nz * (f.gap + 5));
      if (g.snapCam) g.snapCam();
      g.daynight.setWeather('clear', true);
      g.daynight.setHour(hour);
      await new Promise((r) => setTimeout(r, Number(window.__shotWait || 4000)));
      g.daynight.setHour(hour);
      g.loop.stop();
      g.graphics.refreshEnvironment();
      g.draw(1, 0);
      // Far enough to hold the whole face, a little south of square on.
      const fov = g.camera.fov;
      g.camera.fov = 34;
      g.camera.updateProjectionMatrix();
      const dist = Math.max(f.gap + 9, f.w * 0.8, (f.h + 7) * 1.55);
      g.camera.position.set(f.x + f.nx * dist + 3, 3.2, f.z + f.nz * dist + 6);
      g.camera.lookAt(f.x, (f.h + 4) * 0.5, f.z);
      g.camera.updateMatrixWorld();
      g.renderFrame(0);
      g.camera.fov = fov;
      g.camera.updateProjectionMatrix();
    }, [f, HOUR]);
    await page.screenshot({ path: `${OUT}/front-${f.fp}.png`, timeout: 180000 });
    // The street level: from the far sidewalk, south of the lot, at eye height.
    await page.evaluate((f) => {
      const g = window.__rw, fov = g.camera.fov;
      g.camera.fov = 50;
      g.camera.updateProjectionMatrix();
      const d = f.gap + 6, s = Math.min(f.w * 0.5 + 5, 13);
      g.camera.fov = 58;
      g.camera.updateProjectionMatrix();
      g.camera.position.set(f.x + f.nx * d - f.nz * s, 2.6, f.z + f.nz * d + f.nx * s);
      g.camera.lookAt(f.x + f.nx * f.gap * 0.3, 2.6, f.z + f.nz * f.gap * 0.3);
      g.camera.updateMatrixWorld();
      g.renderFrame(0);
      g.camera.fov = fov;
      g.camera.updateProjectionMatrix();
    }, f);
    await page.screenshot({ path: `${OUT}/street-${f.fp}.png`, timeout: 180000 });
    await page.evaluate(() => window.__rw.loop.start());
    console.log('front', f.fp);
  }
  await browser.close();
  server.close();
  process.exit(0);
}
// --walls 21021W,21483E: those sides of those buildings from outside and above, the way the tilted public photos see
// them (walls.py compare lays them side by side).
const WALLS = opt('--walls', '');
if (WALLS) {
  await page.addStyleTag({ content: 'body *:not(canvas) { visibility: hidden !important; } canvas { visibility: visible !important; }' });
  for (const w of WALLS.split(',')) {
    const ok = await page.evaluate(async ([fp, side, hour]) => {
      const g = window.__rw, bs = g.city.buildings.filter((b) => b.fp === fp);
      if (!bs.length) return false;
      const x0 = Math.min(...bs.map((b) => b.x0)), x1 = Math.max(...bs.map((b) => b.x1)), z0 = Math.min(...bs.map((b) => b.z0)), z1 = Math.max(...bs.map((b) => b.z1)), h = Math.max(...bs.map((b) => b.h));
      const [nx, nz] = { E: [1, 0], W: [-1, 0], N: [0, -1], S: [0, 1] }[side];
      const cx = nx > 0 ? x1 : nx < 0 ? x0 : (x0 + x1) / 2, cz = nz > 0 ? z1 : nz < 0 ? z0 : (z0 + z1) / 2;
      if (g.graphics && 'adaptive' in g.graphics) { g.graphics.adaptive = false; g.resize(); }
      g.teleportPlayer(cx + nx * 14, cz + nz * 14);
      if (g.snapCam) g.snapCam();
      g.daynight.setWeather('clear', true);
      g.daynight.setHour(hour);
      await new Promise((r) => setTimeout(r, Number(window.__shotWait || 4000)));
      g.daynight.setHour(hour);
      g.loop.stop();
      g.graphics.refreshEnvironment();
      g.draw(1, 0);
      const d = Math.max(nx ? z1 - z0 : x1 - x0, h * 1.6) * 1.25 + 8;
      const fov = g.camera.fov;
      g.camera.fov = 40;
      g.camera.updateProjectionMatrix();
      g.camera.position.set(cx + nx * d * 0.8, h * 0.5 + d * 0.6, cz + nz * d * 0.8);
      g.camera.lookAt(cx, h * 0.5, cz);
      g.camera.updateMatrixWorld();
      g.renderFrame(0);
      g.camera.fov = fov;
      g.camera.updateProjectionMatrix();
      return true;
    }, [parseInt(w, 10), w.slice(-1), w.endsWith('E') ? 9.5 : 15.5]);
    if (ok) await page.screenshot({ path: `${OUT}/wall-${w}.png`, timeout: 180000 });
    await page.evaluate(() => window.__rw.loop.start());
    console.log('wall', w, ok);
  }
  await browser.close();
  server.close();
  process.exit(0);
}
for (const [k, [name, [x, z, heading, lift, look]]] of Object.entries(SPOTS).entries()) {
  if (k % PARTS !== PART - 1) continue;
  if (want.length && !want.includes(name)) continue;
  const info = await page.evaluate(async ([x, z, heading, lift, look, hour]) => {
    const g = window.__rw;
    if (g.graphics && 'adaptive' in g.graphics) { g.graphics.adaptive = false; g.resize(); }
    if (!g.player.vehicle) {
      const v = g.vehicles.find((c) => c.kind === 'car' && !c.driver && !c.removed);
      if (v) g.enterVehicle(v);
    }
    // First 90 m short of the spot: cars fill parking bays only out of the player's sight, as when driving up.
    if (g.teleportPlayer && lift > 0) { g.teleportPlayer(x + Math.cos(heading) * -90, z + Math.sin(heading) * -90); await new Promise((r) => setTimeout(r, 6000)); }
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
  await page.screenshot({ path: `${OUT}/${name}.png`, timeout: 180000 }); // (a hosted runner draws High in software: slow)
  await page.evaluate(() => window.__rw.loop.start());
  console.log(name, JSON.stringify(info));
}
await browser.close();
server.close();
