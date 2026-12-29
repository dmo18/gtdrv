// How much the picture changes between two frames of a standing world
// (?look=real): what a player sees as shimmer. Software GL, loop stopped.
// usage: node scripts/real-look/flicker.mjs
import { createRequire } from 'node:module';
import { buildGame, serve } from '../build.mjs';
let chromium; try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
if (!process.env.NO_BUILD) await buildGame({ minify: false });
const server = await serve(0);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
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
  await p.close();
}
await b.close(); server.close();
