// Landmark buildings review (docs/STATUS.md B1): each landmark of
// world/landmarkshapes.js from the street (eye height) and from the air,
// one small image each, docs/preview/landmark-<id>-street.png and -air.png.
// usage: node scripts/landmark-shots.mjs [outDir] [--only=id,id] [--no-build]
// Prints the draw calls and triangles of each view as rendered here
// (the budget numbers are scripts/perf.mjs's, see docs/PERF.md).
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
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
const flag = (n) => process.argv.includes('--' + n);
const opt = (n) => { const a = process.argv.find((s) => s.startsWith('--' + n + '=')); return a ? a.slice(n.length + 3) : null; };
const out = args[0] || 'docs/preview';
const only = opt('only') ? opt('only').split(',') : null;
// id, region, the point looked at (x, y, z), the street eye (x, z) and
// the air eye (x, y, z).
const VIEWS = [
  ['kaseya-center', 'miami-downtown', [-840, 12, -165], [-922, -196], [-1000, 110, -330]],
  ['freedom-tower', 'miami-downtown', [-973, 38, -33], [-900, -110], [-860, 90, -150]],
  ['arsht-center', 'miami-downtown', [-915, 14, -850], [-916, -730], [-915, 150, -640]],
  ['perez-art-museum', 'miami-downtown', [-626, 10, -670], [-655, -565], [-500, 80, -560]],
  ['frost-museum', 'miami-downtown', [-790, 14, -600], [-800, -470], [-760, 110, -430]],
  ['brickell-city-ctr', 'miami-downtown', [-1330, 18, 1420], [-1338, 1540], [-1600, 150, 1560]],
  ['miami-tower', 'miami-downtown', [-1158, 100, 858], [-1010, 1040], [-1010, 150, 1130]],
  // M2 landmarks: South Beach, and Shaare Ezra on the Beach map.
  ['wolfsonian', 'south-beach', [4752, 13, -103], [4712, -78], [4690, 60, -40]],
  ['new-world-center', 'south-beach', [4675, 12, -1300], [4740, -1330], [4770, 70, -1210]],
  ['shaare-ezra', 'miami-beach', [4500, 6, -3726], [4526, -3690], [4545, 45, -3670]],
];
const priv = process.env.DRIVE_BUILD || join(tmpdir(), 'rustwater-landmark-build');
if (!flag('no-build')) await buildGame({ outDir: priv });
await mkdir(out, { recursive: true });
const server = await serve(0, priv);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
const W = 560, H = 315;
let page = null, region = '';
for (const [id, reg, look, street, air] of VIEWS) {
  if (only && !only.includes(id)) continue;
  if (reg !== region) {
    if (page) await page.close();
    region = reg;
    page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    page.setDefaultTimeout(300000);
    page.on('pageerror', (e) => errors.push(`${id}: ${String(e)}`));
    await page.goto(`http://127.0.0.1:${server.address().port}/?autostart&map=${reg}`);
    await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 150000 });
    await page.addStyleTag({ content: 'body > :not(canvas) { visibility: hidden !important; }' });
  }
  for (const view of ['street', 'air']) {
  const res = await page.evaluate(([look, street, air, W, H]) => {
    const g = window.__rw;
    g.loop.stop();
    for (const k of ['car', 'foot', 'boat', 'plane', 'heli', 'first']) g.progress.medals['hint_' + k] = 'bronze';
    g.daynight.setHour(15);
    const v = g.player.vehicle;
    const cam = g.camera, st = g.cityMesh.userData.stream;
    let pic = document.getElementById('lm-pic');
    if (!pic) {
      pic = document.createElement('canvas');
      pic.id = 'lm-pic';
      pic.width = W; pic.height = H;
      pic.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;visibility:visible !important';
      document.body.appendChild(pic);
    }
    const ctx = pic.getContext('2d');
    const stats = [];
    {
      const e = air ? air : [street[0], 2, street[1]];
      // The player stands at the eye, so the tiles round it are the near ones.
      if (v) { v.x = v.px = e[0]; v.z = v.pz = e[2]; v.vx = v.vz = 0; v.speed = 0; }
      g.player.x = e[0]; g.player.z = e[2];
      g.snapCam();
      for (let i = 0; i < 6; i++) g.step(1 / 60);
      g.draw(1, 1 / 60);
      cam.position.set(e[0], e[1], e[2]);
      cam.up.set(0, 1, 0);
      cam.lookAt(look[0], look[1], look[2]);
      cam.updateMatrixWorld();
      if (st) st.flush(cam);
      for (const s of g.systems) if (s.name === 'graphics' || s.name === 'daynight') s.render(1, 0);
      cam.position.set(e[0], e[1], e[2]);
      cam.lookAt(look[0], look[1], look[2]);
      cam.updateMatrixWorld();
      if (v && v.mesh) v.mesh.visible = false;
      g.renderer.info.reset();
      g.renderer.render(g.scene, cam);
      stats.push(g.renderer.info.render.calls, g.renderer.info.render.triangles);
      ctx.drawImage(g.renderer.domElement, 0, 0, W, H);
    }
    return stats;
  }, [look, street, view === 'air' ? air : null, W, H]);
  const f = `${out}/landmark-${id}-${view}.png`;
  const el = await page.$('#lm-pic');
  await writeFile(f, await el.screenshot({ type: 'png' }));
  console.log(f, `${res[0]} calls ${res[1]} tris`);
  }
}
if (errors.length) console.log('page errors:', errors.slice(0, 5));
await browser.close();
server.close();
process.exit(errors.length ? 1 : 0);
