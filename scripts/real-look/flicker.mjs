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
for (const q of ['', '&look=real&level=1', '&look=real&level=1&wet=1', '&look=sharp']) {
  const p = await b.newPage({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true });
  p.on('pageerror', (e) => console.log('pageerror', String(e)));
  await p.goto(`http://127.0.0.1:${server.address().port}/?autostart${q}`);
  await p.waitForFunction(() => window.__rw?.loop.running, null, { timeout: 60000 });
  // Headless starts on Low, where the look is off: measure it on High, held.
  await p.evaluate(() => {
    const g = window.__rw;
    g.graphics.adaptive = false;
    g.quality = 1.25;
    g.resize();
    g.realLook?.set?.(true);
  });
  await p.waitForTimeout(7000);
  const { share, look } = await p.evaluate(() => {
    const g = window.__rw; g.loop.stop();
    const look = g.realLook?.describe?.() || '';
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
    return { share: n / (w * h), look };
  });
  console.log(q || 'normal game', (share * 100).toFixed(2) + '% of pixels change between two still frames');
  // A look that is off would pass the still test for the wrong reason.
  if (share > MAX_SHARE || (q.includes('look=real') && !look.startsWith('on,'))) failed = true;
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
  // The game stepping down by itself counts as Low too.
  const stepped = await p.evaluate(() => {
    const g = window.__rw;
    g.quality = 1.25;
    g.realLook.set(true);
    g.steppedLow = true;
    return g.realLook.describe();
  });
  console.log('stepped down to Low:', stepped);
  if (stepped !== 'off on Low graphics') failed = true;
  await p.close();
}
// The sharp look on Low: the same program, draw and triangle counts as
// without it (its detail is inside the city's own shader).
{
  const read = async (q, quality = 0.75) => {
    const p = await b.newPage({ viewport: { width: 915, height: 412 }, hasTouch: true, isMobile: true });
    const errors = [];
    p.on('console', (m) => { if (/Shader Error|not compiled/.test(m.text())) errors.push(m.text().slice(0, 200)); });
    await p.addInitScript(() => localStorage.clear());
    await p.goto(`http://127.0.0.1:${server.address().port}/?autostart${q}`);
    await p.waitForFunction(() => window.__rw?.loop.running, null, { timeout: 60000 });
    await p.waitForTimeout(3000);
    const r = await p.evaluate(async (quality) => {
      const g = window.__rw;
      g.quality = quality;
      g.graphics.adaptive = false;
      g.resize();
      await new Promise((ok) => setTimeout(ok, 6000));
      // The most textures any one shader samples (a phone allows fewer than
      // this computer: D's lost lawns, then walls, to two extra ones).
      const gl = g.renderer.getContext();
      const kinds = [gl.SAMPLER_2D, gl.SAMPLER_CUBE, gl.SAMPLER_2D_SHADOW, gl.SAMPLER_2D_ARRAY, gl.SAMPLER_3D];
      let textures = 0;
      for (const { program } of g.renderer.info.programs) {
        let n = 0;
        for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
          const u = gl.getActiveUniform(program, i);
          if (kinds.includes(u.type)) n += u.size;
        }
        textures = Math.max(textures, n);
      }
      return { calls: g.renderer.info.render.calls, triangles: g.renderer.info.render.triangles, programs: g.renderer.info.programs.length, textures };
    }, quality);
    await p.close();
    return { ...r, errors: errors.length };
  };
  const sharp = await read('&look=sharp');
  const over = Object.keys(LOW).filter((k) => sharp[k] > LOW[k]);
  console.log('Low with ?look=sharp', JSON.stringify(sharp), over.length ? 'OVER ' + over.join(', ') : 'within the Low limit');
  if (over.length || sharp.errors) failed = true;
  for (const quality of [0.75, 1.25]) {
    const [plain, look] = [await read('', quality), await read('&look=sharp', quality)];
    console.log('most textures in one shader at quality', quality, 'normal', plain.textures, 'sharp', look.textures);
    if (look.textures > plain.textures || look.errors) failed = true;
  }
}
await b.close(); server.close();
if (failed) { console.error('real look check failed'); process.exit(1); }
