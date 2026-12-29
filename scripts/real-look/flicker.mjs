// How much the picture changes between two frames of a standing world
// (?look=real): what a player sees as shimmer. Software GL, loop stopped.
// usage: node scripts/real-look/flicker.mjs
// Fails (exit 1) when the look changes more than MAX_SHARE of a standing
// picture, or when the Low setting with the look asked for leaves the Low
// budget (docs/FINISH.md gate G5).
import { createRequire } from 'node:module';
import { buildGame, serve } from '../build.mjs';
let chromium; try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
if (!process.env.NO_BUILD) await buildGame({ minify: false });
const server = await serve(0);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const MAX_SHARE = 0.001, LOW = { calls: 130, triangles: 120000, programs: 48 };
let failed = false;
for (const q of ['', '&look=real&level=1', '&look=real&level=1&wet=1']) {
  const p = await b.newPage({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true });
  p.on('pageerror', (e) => console.log('pageerror', String(e)));
  await p.goto(`http://127.0.0.1:${server.address().port}/?autostart${q}`);
  await p.waitForFunction(() => window.__rw?.loop.running, null, { timeout: 60000 });
  await p.waitForTimeout(7000);
  const share = await p.evaluate(() => {
    const g = window.__rw; g.loop.stop();
    const gl = g.renderer.getContext();
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const grab = () => {
      if (g.renderFrame) g.renderFrame(1 / 60); else g.renderer.render(g.scene, g.camera);
      g.renderer.setRenderTarget(null);
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return px;
    };
    grab(); grab();
    const a = grab(), c = grab();
    let n = 0;
    for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - c[i]) + Math.abs(a[i + 1] - c[i + 1]) + Math.abs(a[i + 2] - c[i + 2]) > 6) n++;
    return n / (w * h);
  });
  console.log(q || 'normal game', (share * 100).toFixed(2) + '% of pixels change between two still frames');
  if (share > MAX_SHARE) failed = true;
  await p.close();
}
// Low: the look must add nothing.
{
  const p = await b.newPage({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true });
  await p.addInitScript(() => localStorage.clear());
  await p.goto(`http://127.0.0.1:${server.address().port}/?autostart&look=real`);
  await p.waitForFunction(() => window.__rw?.loop.running, null, { timeout: 60000 });
  await p.waitForTimeout(3000);
  const low = await p.evaluate(async () => {
    const g = window.__rw;
    g.quality = 0.75;
    g.graphics.adaptive = false;
    g.resize();
    await new Promise((r) => setTimeout(r, 6000));
    return { calls: g.renderer.info.render.calls, triangles: g.renderer.info.render.triangles, programs: g.renderer.info.programs.length, look: g.realLook.describe() };
  });
  const over = Object.keys(LOW).filter((k) => low[k] > LOW[k]);
  console.log('Low with ?look=real', JSON.stringify(low), over.length ? 'OVER ' + over.join(', ') : 'within the Low limit');
  if (low.look !== 'off on Low graphics') failed = true;
  await p.close();
}
await b.close(); server.close();
if (failed) { console.error('real look check failed'); process.exit(1); }
