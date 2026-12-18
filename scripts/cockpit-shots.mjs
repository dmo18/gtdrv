// The driver, hands and cockpit (Agent 3, 0.58): one contact sheet per run
// of the starting car's Cockpit view (straight and steering), and close
// outside looks at the seated driver through the side window and the
// windshield, plus a JSON report of draw calls and triangles per view.
// node scripts/cockpit-shots.mjs [--out dir] [--no-build] [--sculpt] [--size 844x390] [--cars id,id]
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildGame, serve } from './build.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const shots = path.resolve(opt('--out', path.join(here, '..', 'dist', 'cockpit')));
const dist = path.resolve(opt('--dist', path.join(here, '..', 'dist', 'cockpit-build')));
const [W, H] = opt('--size', '844x390').split('x').map(Number);
const cars = opt('--cars', '').split(',').filter(Boolean);
fs.mkdirSync(shots, { recursive: true });
let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
if (!args.includes('--no-build')) await buildGame({ outDir: dist });
const srv = await serve(0, dist);
const base = `http://127.0.0.1:${srv.address().port}/`;
const br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failed = false;
const report = [];
try {
  const ctx = await br.newContext({ viewport: { width: W, height: H }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const pg = await ctx.newPage();
  if (args.includes('--sculpt')) await pg.addInitScript(() => { globalThis.__pjSculptHead = true; }); // lab: the sculpted head
  pg.on('pageerror', (e) => { failed = true; console.log('pageerror', e.message); });
  await pg.goto(`${base}?map=south-beach`);
  await pg.waitForFunction(() => window.__rw && document.getElementById('play') && !document.getElementById('play').disabled, null, { timeout: 150000 });
  await pg.waitForTimeout(800);
  await pg.evaluate(() => document.getElementById('play').click());
  await pg.waitForFunction(() => window.__rw.loop.running && window.__rw.player.vehicle, null, { timeout: 150000 });
  await pg.evaluate(() => {
    const g = window.__rw;
    g.loop.stop();
    if (g.graphics && 'adaptive' in g.graphics) { g.graphics.adaptive = false; g.resize(); }
    g.__gas = g.input.addSource({ steer: 0, throttle: 0, brake: 0 });
    g.__tick = (n) => { for (let i = 0; i < n; i++) { if (g.touch && g.touch.update) g.touch.update(1 / 60); g.step(1 / 60); if (g.hud.tick) g.hud.tick(1 / 60); g.draw(1, 1 / 60); } };
    g.__tick(120);
  });
  const shot = async (name) => { await pg.screenshot({ path: path.join(shots, name), timeout: 120000 }); };
  const runCar = async (label) => {
    // Cockpit: straight, then the wheel turned right.
    for (const [tag, steer] of [['straight', 0], ['turn', +opt('--steer', '0.7')]]) {
      const r = await pg.evaluate((s) => {
        const g = window.__rw;
        g.chase.setView('Cockpit');
        g.__gas.throttle = 0.3; g.__gas.steer = s;
        g.__tick(50);
        g.__gas.throttle = 0;
        g.__tick(1);
        const v = g.player.vehicle;
        return { car: v.spec && v.spec.id, view: g.chase.getView(), calls: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles };
      }, steer);
      report.push({ label, shot: `cockpit-${tag}`, ...r });
      await shot(`${label}-cockpit-${tag}.png`);
    }
    // Outside close looks at the seated driver (camera placed in car local space).
    for (const [tag, at, look] of [['side', [-0.3, 1.35, -2.6], [0.1, 1.05, -0.4]], ['front', [3.2, 1.55, -0.9], [0, 1.0, -0.4]], ['chase', [-6, 2.6, 0], [2, 1.0, 0]]]) {
      const r = await pg.evaluate(([a, l]) => {
        const g = window.__rw;
        g.chase.setView('Chase');
        g.__gas.steer = 0.4; g.__tick(30); g.__gas.steer = 0; g.__tick(2);
        const v = g.player.vehicle, m = v.mesh;
        m.updateMatrixWorld(true);
        const cam = g.camera, P = cam.position.constructor;
        const p = new P(a[0], a[1], a[2]).applyMatrix4(m.matrixWorld);
        const t = new P(l[0], l[1], l[2]).applyMatrix4(m.matrixWorld);
        cam.position.copy(p); cam.lookAt(t); cam.fov = 45; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
        g.renderer.render(g.scene, cam);
        // Where the seated driver's head lands on screen (NDC), and whether it is drawn.
        const sd = g.seatDriver, hp = new P();
        if (sd) { sd.mesh.updateMatrixWorld(true); sd.mesh.localToWorld(hp.set(0, 1.2, 0)); hp.project(cam); }
        const driver = sd ? { visible: sd.holder.visible && sd.mesh.visible, ndc: [+hp.x.toFixed(2), +hp.y.toFixed(2), +hp.z.toFixed(3)] } : null;
        return { car: v.spec && v.spec.id, driver, calls: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles };
      }, [at, look]);
      report.push({ label, shot: `outside-${tag}`, ...r });
      await shot(`${label}-outside-${tag}.png`);
      if (process.env.PROBE && tag === 'front') {
        await pg.evaluate(() => {
          const g = window.__rw;
          g.seatDriver.holder.traverse((o) => { if (o.material) [].concat(o.material).forEach((mm) => { if (mm.emissive) mm.emissive.setRGB(1, 0, 0); }); });
          g.player.vehicle.mesh.traverse((o) => { if (o.isMesh && o.material && [].concat(o.material).some((m) => m.transparent)) o.visible = false; });
          g.renderer.render(g.scene, g.camera);
        });
        await shot(`${label}-probe-front.png`);
      }
    }
    // The seated figure alone (the car hidden, the figure kept in its seat
    // and pose): side and front three-quarter, close.
    for (const [tag, at, look] of [['driver-side', [0.1, 1.15, -2.2], [0.1, 0.95, -0.4]], ['driver-front34', [1.6, 1.4, -1.6], [0.05, 0.95, -0.4]], ['driver-head', [1.1, 0.16, -0.5], null], ['driver-profile', [0, 0.1, -1.3], null]]) {
      await pg.evaluate(([a, l]) => {
        const g = window.__rw;
        const v = g.player.vehicle, m = v.mesh, sd = g.seatDriver;
        m.updateMatrixWorld(true);
        const hidden = [];
        m.traverse((o) => { if (o.isMesh && o.visible) { let p = o, own = false; while (p) { if (p === sd.holder) own = true; p = p.parent; } if (!own) { o.visible = false; hidden.push(o); } } });
        const cam = g.camera, P = cam.position.constructor;
        if (l) {
          cam.position.copy(new P(a[0], a[1], a[2]).applyMatrix4(m.matrixWorld)); cam.lookAt(new P(l[0], l[1], l[2]).applyMatrix4(m.matrixWorld));
        } else {
          // Close on the face: offsets from the head bone in the car's frame.
          let head = null;
          sd.holder.traverse((o) => { if (!head && o.isSkinnedMesh) head = o.skeleton.bones[2]; });
          const hp = new P(); head.getWorldPosition(hp);
          const off = new P(a[0], a[1], a[2]).transformDirection(m.matrixWorld).multiplyScalar(Math.hypot(a[0], a[1], a[2]));
          cam.position.copy(hp).add(off); cam.lookAt(hp.x, hp.y + 0.14, hp.z);
        }
        cam.fov = 30; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
        g.renderer.render(g.scene, cam);
        g.__hidden = hidden;
      }, [at, look]);
      await shot(`${label}-${tag}.png`);
      await pg.evaluate(() => { for (const o of window.__rw.__hidden) o.visible = true; });
    }
  };
  await runCar('start');
  for (const id of cars) {
    const ok = await pg.evaluate((cid) => {
      const g = window.__rw;
      const pv = g.player.vehicle;
      if (!g.debug || !g.debug.spawnCar || !pv) return false;
      const v = g.debug.spawnCar(cid, pv.x, pv.z, pv.heading);
      g.enterVehicle(v); pv.x += 40; g.__tick(30);
      return g.player.vehicle === v;
    }, id);
    if (ok) await runCar(id);
    else console.log('cannot spawn', id);
  }
} finally {
  await br.close();
  srv.close();
}
fs.writeFileSync(path.join(shots, 'report.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report));
if (failed) process.exit(1);
